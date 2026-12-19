"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { Database, Loader2, RefreshCw, PlugZap } from "lucide-react";

export type Health = {
  db: { ok: boolean; code?: string; error?: string };
  whatsapp?: { connected: boolean; template: string | null; dryRun: boolean; ready: boolean; reason?: string };
};

const Ctx = createContext<{ health: Health | null; refresh: () => void }>({ health: null, refresh: () => {} });
export const useHealth = () => useContext(Ctx);

export function HealthProvider({ children }: { children: React.ReactNode }) {
  const [health, setHealth] = useState<Health | null>(null);
  const refresh = useCallback(() => {
    fetch("/api/health", { cache: "no-store" })
      .then((r) => r.json())
      .then(setHealth)
      .catch(() => setHealth({ db: { ok: false, code: "DB_ERROR", error: "Server not reachable" } }));
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  if (!health) {
    return <div className="grid min-h-[60vh] place-items-center"><Loader2 className="animate-spin text-stone-400" /></div>;
  }
  if (!health.db.ok) return <DatabaseSetup health={health} retry={refresh} />;
  return <Ctx.Provider value={{ health, refresh }}>{children}</Ctx.Provider>;
}

/** Shown in place of the app until a database is attached in Vercel. */
function DatabaseSetup({ health, retry }: { health: Health; retry: () => void }) {
  const noDb = health.db.code === "NO_DB";
  return (
    <div className="mx-auto max-w-2xl space-y-5 py-4">
      <div className="card p-6 md:p-8">
        <div className="mb-4 grid h-12 w-12 place-items-center rounded-md bg-brand-50 text-brand-600"><Database /></div>
        <h1 className="text-2xl font-bold">{noDb ? "Connect a database" : "Database connection failed"}</h1>
        <p className="mt-2 text-sm text-stone-500">
          {noDb
            ? "The app is deployed. It needs a free database to store vehicles and reminders. This is a one-time, 2-minute setup in Vercel."
            : "A database is attached but the app couldn't connect to it."}
        </p>
        {!noDb && health.db.error && <pre className="mt-4 whitespace-pre-wrap rounded-md bg-rose-50 p-3 text-xs text-rose-700">{health.db.error}</pre>}

        <ol className="mt-6 space-y-4 text-sm">
          {[
            ["Open your project in Vercel", "vercel.com → your project → the Storage tab."],
            ["Create a database", "Click Create Database → choose Neon (Serverless Postgres) → region Mumbai or Singapore → free plan → Create."],
            ["Connect it to this project", "Keep all environments ticked and click Connect. Vercel adds the database address automatically."],
            ["Redeploy", "Deployments tab → ⋯ on the latest one → Redeploy. Then reload this page."],
          ].map(([t, d], i) => (
            <li key={t} className="flex gap-3">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-stone-100 text-xs font-bold text-stone-700">{i + 1}</span>
              <div><div className="font-semibold">{t}</div><div className="text-stone-500">{d}</div></div>
            </li>
          ))}
        </ol>
        <p className="mt-5 text-xs text-stone-500">
          Tables are created automatically on first use. Already have a Postgres database? Add its connection string as <code className="rounded bg-stone-100 px-1">DATABASE_URL</code> in Vercel → Settings → Environment Variables, then redeploy.
        </p>
        <button onClick={retry} className="btn-primary mt-6"><RefreshCw size={16} /> Check again</button>
      </div>
    </div>
  );
}

/** Amber banner shown on pages while WhatsApp sending isn't set up. */
export function ConnectBanner() {
  const { health } = useHealth();
  const wa = health?.whatsapp;
  if (!wa || wa.ready) {
    return wa?.dryRun ? (
      <div className="card flex items-center justify-between gap-3 border-sky-200 bg-sky-50 p-4 text-sm text-sky-800">
        <span><b>Test mode is on.</b> Messages are simulated, not really sent.</span>
        <Link href="/settings" className="font-semibold underline">Settings</Link>
      </div>
    ) : null;
  }
  return (
    <div className="card flex flex-col gap-3 border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3 text-sm text-amber-900">
        <PlugZap size={18} className="mt-0.5 shrink-0" />
        <span>{wa.reason}</span>
      </div>
      <Link href="/settings" className="btn-primary shrink-0"><PlugZap size={16} /> Connect WhatsApp</Link>
    </div>
  );
}
