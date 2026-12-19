"use client";
import { ConnectBanner } from "@/components/Health";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Download, Loader2, Search, Send } from "lucide-react";
import VehicleTable, { type VehiclePage } from "@/components/VehicleTable";
import RetryFailedCard from "@/components/RetryFailedCard";
import { api, fmtNum } from "@/lib/ui";

// days = window size: 0 = expiring today, 2 = today .. +2 days, etc.
const WINDOWS = [
  { days: 0, label: "Today" },
  { days: 2, label: "2 days" },
  { days: 4, label: "4 days" },
  { days: 6, label: "6 days" },
];

// Same business timezone as the server's lists, whatever the device clock says
function rangeText(days: number) {
  const f = (d: Date) => d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "Asia/Kolkata" });
  const a = new Date(); const b = new Date(a.getTime() + days * 86400000);
  return days === 0 ? `Expiring today, ${f(a)}` : `Expiring ${f(a)} – ${f(b)}`;
}

export default function TodayPage() {
  const router = useRouter();
  const [days, setDays] = useState(0);
  const [q, setQ] = useState("");
  const [debQ, setDebQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<VehiclePage | null>(null);
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const s = Number(sessionStorage.getItem("todayWindow"));
    if (WINDOWS.some((w) => w.days === s)) setDays(s);
  }, []);
  useEffect(() => { const t = setTimeout(() => setDebQ(q), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setPage(1); }, [days, debQ]);

  // Count for every button so the user sees numbers before clicking
  useEffect(() => {
    Promise.all(WINDOWS.map((w) =>
      api<VehiclePage>(`/api/vehicles?bucket=urgent&urgentDays=${w.days}&pageSize=10`).then((r) => [w.days, r.total] as const)
    )).then((e) => setCounts(Object.fromEntries(e))).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const p = new URLSearchParams({ bucket: "urgent", urgentDays: String(days), q: debQ, page: String(page) });
    api<VehiclePage>(`/api/vehicles?${p}`).then(setData).catch((e) => alert(e.message)).finally(() => setLoading(false));
  }, [days, debQ, page]);

  function pick(d: number) { setDays(d); sessionStorage.setItem("todayWindow", String(d)); }

  async function send() {
    if (!confirm(`Send WhatsApp reminders to ${fmtNum(data?.total)} vehicles (${rangeText(days).toLowerCase()})?\nNumbers not on WhatsApp and anyone reminded in the last 3 days are skipped.`)) return;
    setSending(true);
    try {
      const r = await api<{ total: number }>("/api/campaigns", {
        method: "POST",
        body: JSON.stringify({ name: `${WINDOWS.find((w) => w.days === days)?.label} · ${new Date().toLocaleDateString("en-IN")}`, buckets: ["urgent"], urgentDays: days, skipRemindedWithinDays: 3 }),
      });
      alert(`${fmtNum(r.total)} reminders queued.`);
      router.push("/campaigns");
    } catch (e) { alert((e as Error).message); } finally { setSending(false); }
  }

  const exportUrl = `/api/vehicles/export?${new URLSearchParams({ bucket: "urgent", urgentDays: String(days), q: debQ })}`;

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm font-medium text-stone-500">Today</p>
        <h1 className="text-xl font-bold md:text-2xl">Expiring soon</h1>
      </div>

      <ConnectBanner />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {WINDOWS.map((w) => (
          <button key={w.days} onClick={() => pick(w.days)}
            className={`card p-4 text-left transition ${days === w.days ? "border-brand-500 bg-brand-50 ring-2 ring-brand-500/20" : "hover:border-stone-300"}`}>
            <div className={`text-sm font-semibold ${days === w.days ? "text-brand-700" : "text-stone-600"}`}>{w.label}</div>
            <div className="mt-1 text-2xl font-bold tabular-nums">{counts[w.days] === undefined ? "—" : fmtNum(counts[w.days])}</div>
            <div className="text-xs text-stone-500">vehicles</div>
          </button>
        ))}
      </div>

      <div className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-md bg-orange-100 text-orange-600"><CalendarClock size={18} /></div>
          <div>
            <div className="font-semibold">{rangeText(days)}</div>
            <div className="text-sm text-stone-500">{data ? `${fmtNum(data.total)} vehicles` : "Loading…"}</div>
          </div>
        </div>
        <div className="flex gap-2">
          <a href={exportUrl} className="btn-ghost flex-1 sm:flex-none"><Download size={16} /> Export</a>
          <button className="btn-success flex-1 sm:flex-none" disabled={sending || !data?.total} onClick={send}>
            {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Send reminders
          </button>
        </div>
      </div>

      <RetryFailedCard />

      <div className="relative">
        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" />
        <input className="input pl-10" placeholder="Search vehicle no., name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
        {loading && <Loader2 size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 animate-spin text-stone-400" />}
      </div>

      <VehicleTable data={data} page={page} setPage={setPage} urgentDays={days} />
    </div>
  );
}
