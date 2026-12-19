import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** How many failed messages can be retried (excludes numbers not on WhatsApp), and why they failed. */
export async function GET() {
  const prisma = await db();
  const [counts, reasons] = await Promise.all([
    prisma.$queryRaw<{ retryable: number; not_on_whatsapp: number }[]>`
      SELECT COUNT(*) FILTER (WHERE v."waStatus" <> 'INVALID')::int AS retryable,
             COUNT(*) FILTER (WHERE v."waStatus" = 'INVALID')::int AS not_on_whatsapp
      FROM "Message" m JOIN "Vehicle" v ON v.id = m."vehicleId"
      WHERE m.status = 'FAILED'`,
    prisma.$queryRaw<{ reason: string; n: number }[]>`
      SELECT COALESCE(left(m."lastError", 80), 'Unknown') AS reason, COUNT(*)::int AS n
      FROM "Message" m JOIN "Vehicle" v ON v.id = m."vehicleId"
      WHERE m.status = 'FAILED' AND v."waStatus" <> 'INVALID'
      GROUP BY 1 ORDER BY 2 DESC LIMIT 5`,
  ]);
  return NextResponse.json({ ...counts[0], reasons });
}

/** Re-queue every failed message across all campaigns (never numbers not on WhatsApp). */
export async function POST() {
  const prisma = await db();
  const requeued = await prisma.$executeRaw`
    UPDATE "Message" m
    SET status = 'RETRY', attempts = 0, "nextAttemptAt" = now(), "lockedAt" = NULL, "updatedAt" = now()
    FROM "Vehicle" v
    WHERE m.status = 'FAILED' AND v.id = m."vehicleId" AND v."waStatus" <> 'INVALID' AND NOT v."optedOut"
      AND NOT EXISTS (
        SELECT 1 FROM "Message" o
        WHERE o."vehicleId" = m."vehicleId" AND o.id <> m.id AND o.status IN ('QUEUED', 'SENDING', 'RETRY', 'SENT', 'DELIVERED', 'READ')
          AND o."createdAt" > m."createdAt"
      )`;
  return NextResponse.json({ requeued });
}
