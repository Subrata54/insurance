"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, CalendarClock, Car, Upload, Send, ShieldCheck, Settings } from "lucide-react";
import { HealthProvider } from "@/components/Health";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/today", label: "Today", icon: CalendarClock },
  { href: "/vehicles", label: "Vehicles", icon: Car },
  { href: "/upload", label: "Upload", icon: Upload },
  { href: "/campaigns", label: "Reminders", icon: Send },
];

const item = (on: boolean) =>
  `flex items-center gap-2.5 rounded-md border px-2.5 py-1.5 text-[13px] transition-colors ${
    on ? "border-line bg-white font-semibold text-stone-900 shadow-[0_1px_0_#d6d7ce]" : "border-transparent font-medium text-stone-600 hover:bg-white/70 hover:text-stone-900"
  }`;

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const active = (h: string) => (h === "/" ? path === "/" : path.startsWith(h));

  return (
    <div className="min-h-dvh md:flex">
      {/* Solid backgrounds only (no backdrop blur) to keep GPU/RAM use low */}
      <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r border-line bg-panel px-3 py-4 md:flex">
        <div className="mb-5 flex items-center gap-2 px-1.5">
          <div className="grid h-7 w-7 place-items-center rounded-md border border-[#8a300a] bg-brand-600 text-white shadow-[0_2px_0_#8a300a]">
            <ShieldCheck size={15} />
          </div>
          <div className="text-[15px] font-bold tracking-tight">RenewDesk</div>
        </div>
        <div className="mb-1 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400">Workspace</div>
        <nav className="flex flex-1 flex-col gap-0.5">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className={item(active(href))}>
              <Icon size={16} strokeWidth={active(href) ? 2.2 : 1.8} className={active(href) ? "text-brand-600" : ""} /> {label}
            </Link>
          ))}
        </nav>
        <Link href="/settings" className={item(active("/settings"))}>
          <Settings size={16} className={active("/settings") ? "text-brand-600" : ""} /> Settings
        </Link>
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-panel px-4 py-2.5 md:hidden">
        <div className="flex items-center gap-2">
          <div className="grid h-7 w-7 place-items-center rounded-md border border-[#8a300a] bg-brand-600 text-white shadow-[0_2px_0_#8a300a]">
            <ShieldCheck size={15} />
          </div>
          <span className="text-[15px] font-bold tracking-tight">RenewDesk</span>
        </div>
        <Link href="/settings" aria-label="Settings"
          className={`rounded-md border p-1.5 ${active("/settings") ? "border-line bg-white text-brand-600" : "border-transparent text-stone-500"}`}>
          <Settings size={19} />
        </Link>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-4 md:px-8 md:pb-10 md:pt-6">
        <HealthProvider>{children}</HealthProvider>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] md:hidden">
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href}
            className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${active(href) ? "font-semibold text-brand-600" : "font-medium text-stone-500"}`}>
            <Icon size={19} strokeWidth={active(href) ? 2.3 : 1.8} /> {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
