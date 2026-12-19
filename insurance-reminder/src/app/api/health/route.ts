import { NextResponse } from "next/server";
import { databaseUrl, db } from "@/lib/db";
import { getWaConfig, readiness } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** Never throws: tells the UI whether a database is attached and WhatsApp is connected. */
export async function GET() {
  if (!databaseUrl()) return NextResponse.json({ db: { ok: false, code: "NO_DB" } });
  try {
    await db();
    const cfg = await getWaConfig();
    const r = readiness(cfg);
    return NextResponse.json({
      db: { ok: true },
      whatsapp: { connected: !!(cfg.token && cfg.phoneNumberId), template: cfg.templateName, dryRun: cfg.dryRun, ready: r.ready, reason: r.reason },
    });
  } catch (e) {
    return NextResponse.json({ db: { ok: false, code: "DB_ERROR", error: (e as Error).message.slice(0, 300) } });
  }
}
