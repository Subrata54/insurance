"use client";
import { ChevronLeft, ChevronRight, MessageCircleOff } from "lucide-react";
import { daysLabel, daysTone, fmtNum } from "@/lib/ui";

export type VehicleRow = {
  id: number; vehicleNumber: string; ownerName: string | null; phone: string | null; insurer: string | null;
  expiryDate: string | null; daysLeft: number | null; waStatus: string; lastRemindedAt: string | null;
};
export type VehiclePage = { rows: VehicleRow[]; total: number; pageSize: number };

export function fmtVehicle(v: string) {
  const m = v.match(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{1,4})$/);
  return m ? [m[1], m[2], m[3], m[4]].filter(Boolean).join(" ") : v;
}
export function fmtDate(s: string | null) {
  return s ? new Date(s + "T00:00:00Z").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : "—";
}
export function fmtPhone(p: string | null) {
  return p ? (p.startsWith("91") && p.length === 12 ? `+91 ${p.slice(2, 7)} ${p.slice(7)}` : `+${p}`) : "—";
}

/** Desktop table + mobile cards + pagination, shared by Vehicles and Today pages. */
export default function VehicleTable({ data, page, setPage, urgentDays }: {
  data: VehiclePage | null; page: number; setPage: (n: number) => void; urgentDays: number;
}) {
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return (
    <>
      {/* Desktop table */}
      <div className="card hidden overflow-hidden md:block">
        <table className="w-full text-sm">
          <thead className="bg-panel text-left text-xs uppercase tracking-wide text-stone-500">
            <tr>
              <th className="px-4 py-3 font-semibold">Vehicle</th>
              <th className="px-4 py-3 font-semibold">Owner</th>
              <th className="px-4 py-3 font-semibold">Phone</th>
              <th className="px-4 py-3 font-semibold">Insurer</th>
              <th className="px-4 py-3 font-semibold">Expiry</th>
              <th className="px-4 py-3 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {data?.rows.map((r) => (
              <tr key={r.id} className="hover:bg-stone-50/60">
                <td className="px-4 py-3 font-mono font-semibold tracking-wide">{fmtVehicle(r.vehicleNumber)}</td>
                <td className="px-4 py-3">{r.ownerName ?? "—"}</td>
                <td className="px-4 py-3 tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    {fmtPhone(r.phone)}
                    {r.waStatus === "INVALID" && <MessageCircleOff size={14} className="text-violet-500" aria-label="Not on WhatsApp" />}
                  </span>
                </td>
                <td className="px-4 py-3 text-stone-500">{r.insurer ?? "—"}</td>
                <td className="px-4 py-3 tabular-nums">{fmtDate(r.expiryDate)}</td>
                <td className="px-4 py-3">
                  <span className={`rounded px-2.5 py-1 text-xs font-semibold ${daysTone(r.daysLeft, urgentDays)}`}>{daysLabel(r.daysLeft)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.rows.length === 0 && <p className="p-10 text-center text-sm text-stone-500">No vehicles in this list.</p>}
      </div>

      {/* Mobile cards */}
      <div className="space-y-2.5 md:hidden">
        {data?.rows.map((r) => (
          <div key={r.id} className="card p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-mono text-base font-bold tracking-wide">{fmtVehicle(r.vehicleNumber)}</div>
                <div className="truncate text-sm text-stone-600">{r.ownerName ?? "—"}</div>
              </div>
              <span className={`shrink-0 rounded px-2.5 py-1 text-xs font-semibold ${daysTone(r.daysLeft, urgentDays)}`}>{daysLabel(r.daysLeft)}</span>
            </div>
            <div className="mt-3 flex items-center justify-between text-sm text-stone-500">
              <a href={r.phone ? `tel:+${r.phone}` : undefined} className="inline-flex items-center gap-1.5 tabular-nums">
                {fmtPhone(r.phone)} {r.waStatus === "INVALID" && <MessageCircleOff size={14} className="text-violet-500" />}
              </a>
              <span className="tabular-nums">{fmtDate(r.expiryDate)}</span>
            </div>
          </div>
        ))}
        {data?.rows.length === 0 && <p className="card p-8 text-center text-sm text-stone-500">No vehicles in this list.</p>}
      </div>

      {data && data.total > data.pageSize && (
        <div className="flex items-center justify-between">
          <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /> Prev</button>
          <span className="text-sm text-stone-500">Page {page} of {fmtNum(pages)}</span>
          <button className="btn-ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next <ChevronRight size={16} /></button>
        </div>
      )}
    </>
  );
}
