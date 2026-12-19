"use client";
import { useEffect, useState } from "react";

export default function UrgentPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="inline-flex items-center rounded-md border border-edge bg-panel p-0.5 text-[13px]">
      <span className="hidden px-2 text-stone-500 sm:inline">Urgent</span>
      {[2, 4, 6].map((d) => (
        <button key={d} onClick={() => onChange(d)}
          className={`rounded px-3 py-1 font-semibold transition-colors ${value === d ? "border border-line bg-white text-stone-900 shadow-[0_1px_0_#d6d7ce]" : "border border-transparent text-stone-500 hover:text-stone-900"}`}>
          {d}d
        </button>
      ))}
    </div>
  );
}

/** Urgent-window preference, remembered in localStorage. */
export function useUrgentDays(): [number, (n: number) => void] {
  const [v, setV] = useState(4);
  useEffect(() => {
    const s = Number(localStorage.getItem("urgentDays"));
    if (s) setV(s);
  }, []);
  return [v, (n: number) => { setV(n); localStorage.setItem("urgentDays", String(n)); }];
}
