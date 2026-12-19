"use client";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import Papa from "papaparse";
import { CheckCircle2, FileSpreadsheet, Loader2, UploadCloud, AlertTriangle } from "lucide-react";
import { normalizePhone, normalizeVehicle, parseDate } from "@/lib/normalize";
import { fmtNum } from "@/lib/ui";

const FIELDS = [
  { key: "vehicleNumber", label: "Vehicle number", required: true, guess: /(vehicle|veh|reg|registration|rc|number\s*plate|car|bike)/i },
  { key: "phone", label: "Mobile / WhatsApp", required: true, guess: /(mobile|phone|whats|contact|cell|mob)/i },
  { key: "expiryDate", label: "Insurance expiry date", required: true, guess: /(expir|exp|valid|end|due|renew|upto|till)/i },
  { key: "ownerName", label: "Owner name", required: false, guess: /(name|owner|customer|insured)/i },
  { key: "insurer", label: "Insurance company", required: false, guess: /(insurer|company|insurance\s*co|provider)/i },
  { key: "policyNumber", label: "Policy number", required: false, guess: /(policy)/i },
] as const;
type FieldKey = (typeof FIELDS)[number]["key"];

const CHUNK = 2000;
const PARALLEL = 3;

export default function UploadPage() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [rowCount, setRowCount] = useState(0);
  const [map, setMap] = useState<Record<FieldKey, string>>({} as Record<FieldKey, string>);
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; inserted: number; updated: number; invalid: number; retries: number } | null>(null);
  const [status, setStatus] = useState<"idle" | "parsing" | "ready" | "uploading" | "done" | "error">("idle");
  const [error, setError] = useState("");

  function load(f: File) {
    if (!/\.(csv|txt)$/i.test(f.name)) { setError("Please upload a .csv file (in Excel: File → Save As → CSV UTF-8)."); setStatus("error"); return; }
    setFile(f); setStatus("parsing"); setError(""); setProgress(null);
    Papa.parse<Record<string, string>>(f, {
      header: true, skipEmptyLines: "greedy", worker: true,
      transformHeader: (h) => h.trim(),
      complete: (res) => {
        const hs = (res.meta.fields ?? []).filter(Boolean);
        const used = new Set<string>();
        const m = {} as Record<FieldKey, string>;
        for (const fld of FIELDS) {
          const hit = hs.find((h) => !used.has(h) && fld.guess.test(h));
          if (hit) { m[fld.key] = hit; used.add(hit); }
        }
        setHeaders(hs); setRows(res.data); setRowCount(res.data.length); setMap(m); setStatus("ready");
      },
      error: (e) => { setError(e.message); setStatus("error"); },
    });
  }

  const sample = rows.slice(0, 5);
  const ok = FIELDS.filter((f) => f.required).every((f) => map[f.key]);
  // Counted once per mapping change, not on every render (2 lakh rows)
  const validCount = useMemo(() => {
    if (!ok) return 0;
    let n = 0;
    for (const r of rows) if (normalizeVehicle(r[map.vehicleNumber])) n++;
    return n;
  }, [ok, rows, map.vehicleNumber]);
  const badDates = ok ? sample.filter((r) => r[map.expiryDate] && !parseDate(r[map.expiryDate])).length : 0;

  async function postChunk(body: unknown, onRetry: () => void) {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch("/api/vehicles/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (res.ok) return (await res.json()) as { inserted: number; updated: number; invalid: number };
        if (res.status >= 400 && res.status < 500 && res.status !== 429) throw new Error((await res.json()).error ?? `HTTP ${res.status}`);
      } catch (e) {
        if (attempt >= 6) throw e;
      }
      onRetry();
      await new Promise((r) => setTimeout(r, Math.min(30000, 1000 * 2 ** attempt)));
    }
  }

  async function upload() {
    setStatus("uploading"); setError("");
    // Build each 2,000-row chunk only when it is sent, instead of copying all rows up front
    const source = rows;
    const nChunks = Math.ceil(source.length / CHUNK);
    const chunkAt = (k: number) =>
      source.slice(k * CHUNK, (k + 1) * CHUNK).map((r) => {
        const o: Record<string, string | null> = {};
        for (const f of FIELDS) o[f.key] = map[f.key] ? (r[map[f.key]] ?? null) : null;
        return o;
      });
    const p = { done: 0, total: source.length, inserted: 0, updated: 0, invalid: 0, retries: 0 };
    setProgress({ ...p });
    let next = 0;
    try {
      await Promise.all(Array.from({ length: PARALLEL }, async () => {
        while (next < nChunks) {
          const c = chunkAt(next++);
          const r = await postChunk({ rows: c }, () => { p.retries++; setProgress({ ...p }); });
          p.done += c.length; p.inserted += r.inserted; p.updated += r.updated; p.invalid += r.invalid;
          setProgress({ ...p });
        }
      }));
      setStatus("done");
      setRows([]); // release the parsed file from memory
    } catch (e) { setError((e as Error).message); setStatus("error"); }
  }

  const pct = progress ? Math.round((progress.done / Math.max(1, progress.total)) * 100) : 0;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-stone-500">Import</p>
        <h1 className="text-xl font-bold md:text-2xl">Upload vehicle list</h1>
        <p className="mt-1 text-sm text-stone-500">CSV with up to 2 lakh+ rows. Existing vehicle numbers are updated, not duplicated.</p>
      </div>

      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) load(f); }}
        onClick={() => input.current?.click()}
        className={`card flex cursor-pointer flex-col items-center justify-center border-2 border-dashed px-6 py-12 text-center transition ${drag ? "border-brand-500 bg-brand-50" : "border-stone-200 hover:border-stone-300"}`}>
        <input ref={input} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} />
        {file ? <FileSpreadsheet className="mb-3 text-emerald-600" size={36} /> : <UploadCloud className="mb-3 text-stone-400" size={36} />}
        <p className="font-semibold">{file ? file.name : "Drop your CSV here or tap to choose"}</p>
        <p className="mt-1 text-sm text-stone-500">
          {status === "parsing" ? "Reading file…" : file ? `${fmtNum(rowCount)} rows found` : "Columns: vehicle no., mobile, expiry date (+ name, insurer, policy no.)"}
        </p>
      </div>

      {error && <div className="card flex items-start gap-3 border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"><AlertTriangle size={18} className="shrink-0" />{error}</div>}

      {(status === "ready" || status === "uploading" || status === "done") && (
        <div className="card p-5 md:p-6">
          <h2 className="mb-1 font-semibold">Match your columns</h2>
          <p className="mb-5 text-sm text-stone-500">We guessed these automatically — fix any that are wrong.</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FIELDS.map((f) => (
              <div key={f.key}>
                <label className="label">{f.label}{f.required && <span className="text-rose-500"> *</span>}</label>
                <select className="input" value={map[f.key] ?? ""} disabled={status !== "ready"}
                  onChange={(e) => setMap({ ...map, [f.key]: e.target.value })}>
                  <option value="">— not in file —</option>
                  {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </div>
            ))}
          </div>

          {ok && (
            <div className="mt-6 overflow-x-auto rounded-md border border-stone-100">
              <table className="w-full text-sm">
                <thead className="bg-stone-50 text-left text-xs uppercase text-stone-500">
                  <tr><th className="px-3 py-2">Vehicle</th><th className="px-3 py-2">Phone</th><th className="px-3 py-2">Expiry</th><th className="px-3 py-2">Name</th></tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {sample.map((r, i) => {
                    const v = normalizeVehicle(r[map.vehicleNumber]); const p = normalizePhone(r[map.phone]); const d = parseDate(r[map.expiryDate]);
                    return (
                      <tr key={i}>
                        <td className={`px-3 py-2 font-mono ${v ? "" : "text-rose-600"}`}>{v ?? `✗ ${r[map.vehicleNumber] ?? ""}`}</td>
                        <td className={`px-3 py-2 tabular-nums ${p ? "" : "text-amber-600"}`}>{p ? `+${p}` : `✗ ${r[map.phone] ?? ""}`}</td>
                        <td className={`px-3 py-2 tabular-nums ${d ? "" : "text-amber-600"}`}>{d ?? `✗ ${r[map.expiryDate] ?? ""}`}</td>
                        <td className="px-3 py-2">{map.ownerName ? r[map.ownerName] : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {badDates > 0 && <p className="mt-3 text-sm text-amber-700">Some dates in the preview could not be read. Use DD-MM-YYYY or YYYY-MM-DD.</p>}

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-stone-500">{status === "done" ? "Import finished." : ok ? `${fmtNum(validCount)} of ${fmtNum(rowCount)} rows have a valid vehicle number` : "Map the 3 required columns to continue"}</p>
            <button className="btn-primary" disabled={!ok || status !== "ready"} onClick={upload}>
              {status === "uploading" && <Loader2 size={16} className="animate-spin" />} Import {fmtNum(rowCount)} rows
            </button>
          </div>
        </div>
      )}

      {progress && (
        <div className="card p-5 md:p-6">
          <div className="mb-2 flex items-center justify-between text-sm">
            <span className="font-semibold">{status === "done" ? "Import complete" : "Importing…"}</span>
            <span className="tabular-nums text-stone-500">{pct}%</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-stone-100">
            <div className={`h-full rounded-full transition-all ${status === "done" ? "bg-emerald-500" : "bg-brand-500"}`} style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <Stat label="Processed" v={progress.done} />
            <Stat label="New" v={progress.inserted} />
            <Stat label="Updated" v={progress.updated} />
            <Stat label="Skipped (bad no.)" v={progress.invalid} />
          </div>
          {progress.retries > 0 && <p className="mt-3 text-xs text-stone-500">Network hiccups auto-retried {progress.retries}×.</p>}
          {status === "done" && (
            <div className="mt-5 flex items-center gap-3">
              <CheckCircle2 className="text-emerald-600" />
              <Link href="/" className="btn-primary">Go to dashboard</Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Stat({ label, v }: { label: string; v: number }) {
  return (
    <div className="rounded-md bg-stone-50 p-3">
      <div className="text-xs text-stone-500">{label}</div>
      <div className="text-lg font-bold tabular-nums">{fmtNum(v)}</div>
    </div>
  );
}
