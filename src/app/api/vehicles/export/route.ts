import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { bucketWhere, parseBucket, parseUrgentDays, searchWhere, today } from "@/lib/buckets";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Row = {
  id: number; vehicleNumber: string; ownerName: string | null; phone: string | null; insurer: string | null;
  policyNumber: string | null; expiryDate: string | null; daysLeft: number | null; waStatus: string;
};

const esc = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function GET(req: Request) {
  const prisma = await db();
  const sp = new URL(req.url).searchParams;
  const bucket = parseBucket(sp.get("bucket"));
  const urgentDays = parseUrgentDays(sp.get("urgentDays"));
  const filter = Prisma.sql`${bucketWhere(bucket, urgentDays)} AND ${searchWhere(sp.get("q"))}`;
  const enc = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      controller.enqueue(enc.encode("﻿vehicle_number,owner_name,phone,insurer,policy_number,expiry_date,days_left,whatsapp\n"));
      let lastId = 0;
      try {
        for (;;) {
          const rows = await prisma.$queryRaw<Row[]>`
            SELECT id, "vehicleNumber", "ownerName", phone, insurer, "policyNumber",
                   to_char("expiryDate", 'YYYY-MM-DD') AS "expiryDate",
                   ("expiryDate" - ${today()})::int AS "daysLeft", "waStatus"
            FROM "Vehicle" WHERE id > ${lastId} AND ${filter}
            ORDER BY id LIMIT 5000`;
          if (rows.length === 0) break;
          lastId = rows[rows.length - 1].id;
          controller.enqueue(enc.encode(rows.map((r) =>
            [r.vehicleNumber, r.ownerName, r.phone, r.insurer, r.policyNumber, r.expiryDate, r.daysLeft, r.waStatus].map(esc).join(",")
          ).join("\n") + "\n"));
        }
        controller.close();
      } catch (e) {
        controller.error(e);
      }
    },
  });
  const date = new Date().toISOString().slice(0, 10);
  return new Response(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="vehicles-${bucket}-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
