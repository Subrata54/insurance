import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { bucketWhere, parseUrgentDays } from "@/lib/buckets";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const prisma = await db();
  const urgentDays = parseUrgentDays(new URL(req.url).searchParams.get("urgentDays"));
  const b = (x: Parameters<typeof bucketWhere>[0]) => bucketWhere(x, urgentDays);
  const [v, m] = await Promise.all([
    prisma.$queryRaw<Record<string, number>[]>`
      SELECT COUNT(*)::int AS "all",
        COUNT(*) FILTER (WHERE ${b("expired")})::int AS expired,
        COUNT(*) FILTER (WHERE ${b("urgent")})::int AS urgent,
        COUNT(*) FILTER (WHERE ${b("soon")})::int AS soon,
        COUNT(*) FILTER (WHERE ${b("active")})::int AS active,
        COUNT(*) FILTER (WHERE ${b("unknown")})::int AS unknown,
        COUNT(*) FILTER (WHERE ${b("no_whatsapp")})::int AS no_whatsapp,
        COUNT(*) FILTER (WHERE phone IS NULL)::int AS no_phone,
        COUNT(*) FILTER (WHERE "optedOut")::int AS opted_out
      FROM "Vehicle"`,
    prisma.message.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  const messages: Record<string, number> = {};
  for (const r of m) messages[r.status] = r._count._all;
  return NextResponse.json({ urgentDays, vehicles: v[0], messages });
}
