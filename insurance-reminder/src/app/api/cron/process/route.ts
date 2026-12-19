import { NextResponse } from "next/server";
import { processQueue } from "@/lib/queue";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function budget(req: Request, dflt: number) {
  const n = Number(new URL(req.url).searchParams.get("budgetMs"));
  return Math.max(5_000, Math.min(55_000, n || dflt));
}

// GET = Vercel Cron (daily) or an external cron service (e.g. every minute).
// If CRON_SECRET is set in Vercel, Vercel Cron sends it automatically and other callers must send it too.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await processQueue(budget(req, 50_000)));
}

// POST = "Send now" button. Safe alongside cron: rows are row-locked, so nothing is sent twice.
export async function POST(req: Request) {
  return NextResponse.json(await processQueue(budget(req, 25_000)));
}
