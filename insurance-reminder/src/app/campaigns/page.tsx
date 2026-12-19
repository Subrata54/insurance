"use client";
import { ConnectBanner } from "@/components/Health";
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Play, Plus, RotateCcw, Square, X, Ban } from "lucide-react";
import { BUCKET_META, MSG_META, api, fmtNum } from "@/lib/ui";
import { useUrgentDays } from "@/components/UrgentPicker";
import RetryFailedCard from "@/components/RetryFailedCard";
import { useVisibleInterval } from "@/lib/useVisibleInterval";

type Campaign = { id: number; name: string; buckets: string[]; total: number; createdAt: string; counts: Record<string, number> };

export default function CampaignsPage() {
  const [list, setList] = useState<Campaign[] | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState("");
  const stop = useRef(false);

  const load = useCallback(() => api<{ campaigns: Campaign[] }>("/api/campaigns").then((r) => setList(r.campaigns)).catch(() => {}), []);
  useVisibleInterval(load, 8000);

  const pending = (list ?? []).reduce((a, c) => a + (c.counts.QUEUED ?? 0) + (c.counts.RETRY ?? 0) + (c.counts.SENDING ?? 0), 0);

  // Browser-driven sender: keeps calling the worker while this tab is open.
  // Safe alongside the cron (rows are locked), so there are never duplicates.
  async function runNow() {
    setRunning(true); stop.current = false;
    let total = 0;
    try {
      while (!stop.current) {
        const r = await api<{ claimed: number; sent: number; throttled: boolean }>("/api/cron/process?budgetMs=25000", { method: "POST" });
        total += r.sent;
        setLog(`Sent ${fmtNum(total)} this session${r.throttled ? " · WhatsApp rate limit hit, pausing 60s" : ""}`);
        await load();
        if (r.throttled) await new Promise((res) => setTimeout(res, 60000));
        else if (r.claimed === 0) { setLog(`Queue empty · sent ${fmtNum(total)} this session (retries wait for their backoff time)`); break; }
      }
    } catch (e) { setLog(`Stopped: ${(e as Error).message}`); }
    setRunning(false);
  }

  async function act(id: number, action: string) {
    if (action === "cancel" && !confirm("Cancel all unsent messages in this campaign?")) return;
    if (action === "delete" && !confirm("Delete this campaign and its history?")) return;
    const r = await api<Record<string, number>>(`/api/campaigns/${id}`, { method: "POST", body: JSON.stringify({ action }) });
    if (action === "retry_failed") alert(`${fmtNum(r.requeued)} messages re-queued.`);
    load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-stone-500">WhatsApp</p>
          <h1 className="text-xl font-bold md:text-2xl">Reminders</h1>
        </div>
        <button className="btn-primary" onClick={() => setShowNew(true)}><Plus size={16} /> New reminder</button>
      </div>

      <ConnectBanner />

      <div className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-sm text-stone-500">Waiting in queue</div>
          <div className="text-3xl font-bold tabular-nums">{fmtNum(pending)}</div>
          <div className="mt-1 text-xs text-stone-500">{log || "Sent automatically every minute by the scheduler. Use “Send now” to push faster."}</div>
        </div>
        {running ? (
          <button className="btn-danger" onClick={() => (stop.current = true)}><Square size={16} /> Stop</button>
        ) : (
          <button className="btn-success" disabled={!pending} onClick={runNow}><Play size={16} /> Send now</button>
        )}
      </div>

      <RetryFailedCard onDone={load} />

      {list === null ? (
        <div className="flex justify-center p-10"><Loader2 className="animate-spin text-stone-400" /></div>
      ) : list.length === 0 ? (
        <div className="card p-10 text-center text-sm text-stone-500">No reminders yet. Create one to message expired / expiring customers.</div>
      ) : (
        <div className="space-y-3">
          {list.map((c) => {
            const total = Math.max(1, Object.values(c.counts).reduce((a, b) => a + b, 0));
            const done = (c.counts.SENT ?? 0) + (c.counts.DELIVERED ?? 0) + (c.counts.READ ?? 0);
            return (
              <div key={c.id} className="card p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{c.name}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-stone-500">
                      {c.buckets.map((b) => <span key={b} className={`rounded px-2 py-0.5 font-medium ${BUCKET_META[b]?.tone}`}>{BUCKET_META[b]?.short ?? b}</span>)}
                      <span>· {new Date(c.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>
                    </div>
                  </div>
                  <div className="text-left sm:text-right">
                    <div className="text-xl font-bold tabular-nums">{fmtNum(done)} <span className="text-sm font-medium text-stone-400">/ {fmtNum(c.total)}</span></div>
                    <div className="text-xs text-stone-500">sent</div>
                  </div>
                </div>
                <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-stone-100">
                  {Object.keys(MSG_META).map((s) => c.counts[s] ? <div key={s} className={MSG_META[s].color} style={{ width: `${(c.counts[s] / total) * 100}%` }} /> : null)}
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                  {Object.keys(MSG_META).filter((s) => c.counts[s]).map((s) => (
                    <span key={s} className="flex items-center gap-1.5 text-stone-600">
                      <span className={`h-2 w-2 rounded-full ${MSG_META[s].color}`} /> {MSG_META[s].label} <b className="tabular-nums">{fmtNum(c.counts[s])}</b>
                    </span>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {!!c.counts.FAILED && <button className="btn-ghost py-2 text-xs" onClick={() => act(c.id, "retry_failed")}><RotateCcw size={14} /> Retry failed</button>}
                  {!!((c.counts.QUEUED ?? 0) + (c.counts.RETRY ?? 0)) && <button className="btn-ghost py-2 text-xs" onClick={() => act(c.id, "cancel")}><Ban size={14} /> Cancel unsent</button>}
                  <button className="btn-ghost py-2 text-xs text-stone-500" onClick={() => act(c.id, "delete")}><X size={14} /> Delete</button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showNew && <NewCampaign onClose={() => setShowNew(false)} onCreated={() => { setShowNew(false); load(); }} />}
    </div>
  );
}

function NewCampaign({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [urgentDays] = useUrgentDays();
  const [days, setDays] = useState(urgentDays);
  const [buckets, setBuckets] = useState<string[]>(["expired", "urgent"]);
  const [skip, setSkip] = useState(3);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => setDays(urgentDays), [urgentDays]);

  const toggle = (b: string) => setBuckets(buckets.includes(b) ? buckets.filter((x) => x !== b) : [...buckets, b]);

  async function create() {
    setBusy(true);
    try {
      const r = await api<{ total: number }>("/api/campaigns", { method: "POST", body: JSON.stringify({ name, buckets, urgentDays: days, skipRemindedWithinDays: skip }) });
      alert(`${fmtNum(r.total)} reminders queued.`);
      onCreated();
    } catch (e) { alert((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/30 sm:items-center" onClick={onClose}>
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-lg bg-white p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:rounded-lg" onClick={(e) => e.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-bold">New WhatsApp reminder</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-stone-100"><X size={18} /></button>
        </div>
        <label className="label">Send to</label>
        <div className="grid grid-cols-2 gap-2">
          {["expired", "urgent", "soon", "active"].map((b) => (
            <button key={b} onClick={() => toggle(b)}
              className={`rounded-md border p-3 text-left text-sm transition ${buckets.includes(b) ? "border-brand-500 bg-brand-50 text-brand-700 ring-2 ring-brand-500/20" : "border-stone-200 hover:border-stone-300"}`}>
              <div className="font-semibold">{b === "urgent" ? `Expiring ≤ ${days}d` : BUCKET_META[b].label}</div>
              <div className={`text-xs ${"text-stone-500"}`}>{BUCKET_META[b].hint}</div>
            </button>
          ))}
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <div>
            <label className="label">Urgent window (days)</label>
            <input type="number" min={0} max={60} className="input" value={days} onChange={(e) => setDays(Number(e.target.value))} />
          </div>
          <div>
            <label className="label">Skip if reminded within</label>
            <input type="number" min={0} max={365} className="input" value={skip} onChange={(e) => setSkip(Number(e.target.value))} />
          </div>
        </div>
        <div className="mt-4">
          <label className="label">Name (optional)</label>
          <input className="input" placeholder="e.g. December renewals" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <p className="mt-4 text-xs text-stone-500">Numbers confirmed “not on WhatsApp”, rows without a phone, and vehicles already in the queue are skipped automatically.</p>
        <button className="btn-primary mt-5 w-full" disabled={busy || !buckets.length} onClick={create}>
          {busy && <Loader2 size={16} className="animate-spin" />} Queue reminders
        </button>
      </div>
    </div>
  );
}
