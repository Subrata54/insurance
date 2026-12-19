"use client";
import { ConnectBanner } from "@/components/Health";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Send, Upload, RefreshCw } from "lucide-react";
import UrgentPicker, { useUrgentDays } from "@/components/UrgentPicker";
import { BUCKET_META, MSG_META, api, fmtNum } from "@/lib/ui";

type Stats = { vehicles: Record<string, number>; messages: Record<string, number> };

export default function Dashboard() {
  const [urgentDays, setUrgentDays] = useUrgentDays();
  const [stats, setStats] = useState<Stats | null>(null);
  const [err, setErr] = useState("");
  const [sending, setSending] = useState(false);
  const router = useRouter();

  const load = useCallback(() => {
    api<Stats>(`/api/stats?urgentDays=${urgentDays}`).then(setStats).catch((e) => setErr(e.message));
  }, [urgentDays]);
  useEffect(() => { load(); }, [load]);

  const v = stats?.vehicles ?? {};
  const m = stats?.messages ?? {};
  const msgTotal = Object.values(m).reduce((a, b) => a + b, 0);
  const actionable = (v.expired ?? 0) + (v.urgent ?? 0);

  async function quickSend() {
    if (!confirm(`Queue WhatsApp reminders for Expired + Expiring in ${urgentDays} days?\n(Already-reminded in the last 3 days are skipped.)`)) return;
    setSending(true);
    try {
      const r = await api<{ total: number }>("/api/campaigns", {
        method: "POST",
        body: JSON.stringify({ buckets: ["expired", "urgent"], urgentDays, skipRemindedWithinDays: 3 }),
      });
      alert(`${fmtNum(r.total)} reminders queued.`);
      router.push("/campaigns");
    } catch (e) { alert((e as Error).message); } finally { setSending(false); }
  }

  const cards = ["expired", "urgent", "soon", "active", "unknown", "no_whatsapp"] as const;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-stone-500">Overview</p>
          <h1 className="text-xl font-bold md:text-2xl">Renewal dashboard</h1>
        </div>
        <div className="flex items-center gap-2">
          <UrgentPicker value={urgentDays} onChange={setUrgentDays} />
          <button onClick={load} className="btn-ghost px-3" aria-label="Refresh"><RefreshCw size={16} /></button>
        </div>
      </div>

      <ConnectBanner />

      {err && <div className="card border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{err}</div>}

      {/* Hero action */}
      <div className="card overflow-hidden border-l-4 border-l-brand-500 p-5 md:p-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-sm font-medium text-stone-500">Need a reminder today</p>
            <p className="mt-1 text-4xl font-bold tabular-nums text-stone-900">{stats ? fmtNum(actionable) : "—"}</p>
            <p className="mt-2 text-sm text-stone-500">
              {fmtNum(v.expired)} expired · {fmtNum(v.urgent)} expiring within {urgentDays} days · of {fmtNum(v.all)} vehicles
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button onClick={quickSend} disabled={sending || !actionable} className="btn-success">
              {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Send WhatsApp reminders
            </button>
            <Link href="/upload" className="btn-ghost"><Upload size={16} /> Upload list</Link>
          </div>
        </div>
      </div>

      {/* Buckets */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
        {cards.map((k) => {
          const meta = BUCKET_META[k];
          const label = k === "urgent" ? `Expiring ≤ ${urgentDays} days` : meta.label;
          return (
            <Link key={k} href={`/vehicles?bucket=${k}`} className="card group p-4 transition-colors hover:border-edge hover:bg-panel md:p-5">
              <div className="flex items-center gap-2">
                <span className={`h-2.5 w-2.5 rounded-full ${meta.dot}`} />
                <span className="truncate text-xs font-semibold uppercase tracking-wide text-stone-500">{label}</span>
              </div>
              <div className="mt-3 text-2xl font-bold tabular-nums md:text-3xl">{stats ? fmtNum(v[k]) : <span className="text-stone-300">—</span>}</div>
              <div className="mt-1 flex items-center justify-between text-xs text-stone-400">
                <span className="truncate">{meta.hint}</span>
                <ArrowRight size={14} className="shrink-0 transition group-hover:translate-x-0.5 group-hover:text-stone-700" />
              </div>
            </Link>
          );
        })}
      </div>

      {/* Messages */}
      <div className="card p-5 md:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold">WhatsApp delivery</h2>
          <Link href="/campaigns" className="text-sm font-medium text-brand-600 hover:underline">View reminders</Link>
        </div>
        {msgTotal === 0 ? (
          <p className="text-sm text-stone-500">No reminders sent yet.</p>
        ) : (
          <>
            <div className="flex h-3 overflow-hidden rounded-full bg-stone-100">
              {Object.keys(MSG_META).map((s) => m[s] ? (
                <div key={s} className={MSG_META[s].color} style={{ width: `${(m[s] / msgTotal) * 100}%` }} title={`${MSG_META[s].label}: ${m[s]}`} />
              ) : null)}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Object.keys(MSG_META).filter((s) => m[s]).map((s) => (
                <div key={s} className="flex items-center gap-2 text-sm">
                  <span className={`h-2.5 w-2.5 rounded-full ${MSG_META[s].color}`} />
                  <span className="text-stone-500">{MSG_META[s].label}</span>
                  <span className="ml-auto font-semibold tabular-nums">{fmtNum(m[s])}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
