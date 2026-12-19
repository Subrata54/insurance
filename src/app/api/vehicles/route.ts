import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { bucketWhere, parseBucket, parseUrgentDays, searchWhere, today } from "@/lib/buckets";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const prisma = await db();
  const sp = new URL(req.url).searchParams;
  const bucket = parseBucket(sp.get("bucket"));
  const urgentDays = parseUrgentDays(sp.get("urgentDays"));
  const page = Math.max(1, Number(sp.get("page")) || 1);
  const pageSize = Math.min(100, Math.max(10, Number(sp.get("pageSize")) || 25));
  const where = Prisma.sql`WHERE ${bucketWhere(bucket, urgentDays)} AND ${searchWhere(sp.get("q"))}`;
  const order = bucket === "expired" ? Prisma.sql`"expiryDate" DESC` : Prisma.sql`"expiryDate" ASC NULLS LAST, id`;

  const [rows, count] = await Promise.all([
    prisma.$queryRaw<Record<string, unknown>[]>`
      SELECT id, "vehicleNumber", "ownerName", phone, insurer, "policyNumber",
             to_char("expiryDate", 'YYYY-MM-DD') AS "expiryDate",
             ("expiryDate" - ${today()})::int AS "daysLeft",
             "waStatus", "lastRemindedAt"
      FROM "Vehicle" ${where}
      ORDER BY ${order}
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
    prisma.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM "Vehicle" ${where}`,
  ]);
  return NextResponse.json({ rows, total: count[0]?.n ?? 0, page, pageSize });
}
