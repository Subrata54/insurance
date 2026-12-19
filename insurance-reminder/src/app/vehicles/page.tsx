"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Download, Search, Send, Loader2 } from "lucide-react";
import VehicleTable, { type VehiclePage } from "@/components/VehicleTable";
import UrgentPicker, { useUrgentDays } from "@/components/UrgentPicker";
import { BUCKET_META, api, fmtNum } from "@/lib/ui";

const TABS = ["all", "expired", "urgent", "soon", "active", "unknown", "no_whatsapp"];
const SENDABLE = ["expired", "urgent", "soon", "active"];


function VehiclesInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const bucket = sp.get("bucket") || "all";
  const [urgentDays, setUrgentDays] = useUrgentDays();
  const [q, setQ] = useState(sp.get("q") || "");
  const [debQ, setDebQ] = useState(q);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<VehiclePage | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => { const t = setTimeout(() => setDebQ(q), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setPage(1); }, [bucket, debQ, urgentDays]);
  useEffect(() => {
    setLoading(true);
    const p = new URLSearchParams({ bucket, q: debQ, page: String(page), urgentDays: String(urgentDays) });
    api<VehiclePage>(`/api/vehicles?${p}`)
      .then(setData).catch((e) => alert(e.message)).finally(() => setLoading(false));
  }, [bucket, debQ, page, urgentDays]);

  const exportUrl = `/api/vehicles/export?${new URLSearchParams({ bucket, q: debQ, urgentDays: String(urgentDays) })}`;

  async function sendList() {
    if (!confirm(`Queue WhatsApp reminders for "${BUCKET_META[bucket].label}"?\nNumbers not on WhatsApp and those reminded in the last 3 days are skipped.`)) return;
    setSending(true);
    try {
      const r = await api<{ total: number }>("/api/campaigns", { method: "POST", body: JSON.stringify({ buckets: [bucket], urgentDays, skipRemindedWithinDays: 3 }) });
      alert(`${fmtNum(r.total)} reminders queued.`);
      router.push("/campaigns");
    } catch (e) { alert((e as Error).message); } finally { setSending(false); }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-stone-500">Vehicles</p>
          <h1 className="text-xl font-bold md:text-2xl">
            {bucket === "urgent" ? `Expiring within ${urgentDays} days` : BUCKET_META[bucket].label}
          </h1>
        </div>
        <UrgentPicker value={urgentDays} onChange={setUrgentDays} />
      </div>

      {/* Tabs: horizontal scroll on mobile */}
      <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
        <div className="flex w-max gap-2">
          {TABS.map((t) => (
            <button key={t} onClick={() => router.replace(`/vehicles?bucket=${t}`)}
              className={`flex items-center gap-2 whitespace-nowrap rounded-md border px-3.5 py-1.5 text-sm font-medium transition ${bucket === t ? "border-brand-500 bg-brand-50 text-brand-700" : "border-stone-200 bg-white text-stone-600 hover:border-stone-300"}`}>
              <span className={`h-2 w-2 rounded-full ${BUCKET_META[t].dot}`} /> {t === "urgent" ? `≤ ${urgentDays}d` : BUCKET_META[t].short}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" />
          <input className="input pl-10" placeholder="Search vehicle no., name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="flex gap-2">
          <a href={exportUrl} className="btn-ghost flex-1 sm:flex-none"><Download size={16} /> Export CSV</a>
          {SENDABLE.includes(bucket) && (
            <button onClick={sendList} disabled={sending || !data?.total} className="btn-success flex-1 sm:flex-none">
              {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Send reminders
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between text-sm text-stone-500">
        <span>{data ? `${fmtNum(data.total)} vehicles` : "Loading…"}</span>
        {loading && <Loader2 size={16} className="animate-spin" />}
      </div>

      <VehicleTable data={data} page={page} setPage={setPage} urgentDays={urgentDays} />
    </div>
  );
}

export default function VehiclesPage() {
  return <Suspense fallback={null}><VehiclesInner /></Suspense>;
}
