"use client";
import { useCallback, useState } from "react";
import { useVisibleInterval } from "@/lib/useVisibleInterval";
import { Loader2, RotateCcw, AlertTriangle } from "lucide-react";
import { api, fmtNum } from "@/lib/ui";

type Info = { retryable: number; not_on_whatsapp: number; reasons: { reason: string; n: number }[] };

/** Shows failed WhatsApp messages and re-queues all of them in one click. */
export default function RetryFailedCard({ onDone }: { onDone?: () => void }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<Info>("/api/messages/retry-failed").then(setInfo).catch(() => {}), []);
  useVisibleInterval(load, 15000);

  async function retry() {
    if (!confirm(`Retry ${fmtNum(info?.retryable)} failed messages?`)) return;
    setBusy(true);
    try {
      const r = await api<{ requeued: number }>("/api/messages/retry-failed", { method: "POST" });
      alert(`${fmtNum(r.requeued)} messages re-queued. They will be sent within a minute.`);
      await load(); onDone?.();
    } catch (e) { alert((e as Error).message); } finally { setBusy(false); }
  }

  const n = info?.retryable ?? 0;
  return (
    <div className={`card p-5 ${n ? "border-rose-200 bg-rose-50/40" : ""}`}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-md ${n ? "bg-rose-100 text-rose-600" : "bg-emerald-100 text-emerald-600"}`}>
            <AlertTriangle size={18} />
          </div>
          <div>
            <div className="font-semibold">{n ? `${fmtNum(n)} failed messages` : "No failed messages"}</div>
            <div className="text-sm text-stone-500">
              {fmtNum(info?.not_on_whatsapp)} more are not on WhatsApp and won’t be retried
            </div>
          </div>
        </div>
        <button className="btn-danger" disabled={!n || busy} onClick={retry}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <RotateCcw size={16} />} Retry all failed
        </button>
      </div>
      {n > 0 && info && info.reasons.length > 0 && (
        <ul className="mt-4 space-y-1 border-t border-rose-100 pt-3 text-xs text-stone-600">
          {info.reasons.map((r) => (
            <li key={r.reason} className="flex justify-between gap-3"><span className="truncate">{r.reason}</span><b className="tabular-nums">{fmtNum(r.n)}</b></li>
          ))}
        </ul>
      )}
    </div>
  );
}
