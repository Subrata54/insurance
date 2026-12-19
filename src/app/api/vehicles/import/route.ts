import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { cleanText, normalizePhone, normalizeVehicle, parseDate, type ImportRow } from "@/lib/normalize";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const MAX_ROWS = 2000;

export async function POST(req: Request) {
  const prisma = await db();
  const body = (await req.json().catch(() => null)) as { rows?: Partial<ImportRow>[] } | null;
  if (!body?.rows || !Array.isArray(body.rows)) return NextResponse.json({ error: "rows[] required" }, { status: 400 });
  if (body.rows.length > MAX_ROWS) return NextResponse.json({ error: `max ${MAX_ROWS} rows per request` }, { status: 413 });

  // Re-validate on server; last occurrence of a vehicle number in the chunk wins
  const map = new Map<string, ImportRow>();
  let invalid = 0;
  for (const r of body.rows) {
    const vehicleNumber = normalizeVehicle(r.vehicleNumber);
    if (!vehicleNumber) { invalid++; continue; }
    map.set(vehicleNumber, {
      vehicleNumber,
      ownerName: cleanText(r.ownerName),
      phone: normalizePhone(r.phone),
      insurer: cleanText(r.insurer),
      policyNumber: cleanText(r.policyNumber, 60),
      expiryDate: parseDate(r.expiryDate),
    });
  }
  const rows = [...map.values()];
  if (rows.length === 0) return NextResponse.json({ inserted: 0, updated: 0, invalid });

  const values = rows.map(
    (r) => Prisma.sql`(${r.vehicleNumber}, ${r.ownerName}, ${r.phone}, ${r.insurer}, ${r.policyNumber}, ${r.expiryDate}::date, now())`
  );
  const result = await prisma.$queryRaw<{ inserted: boolean }[]>`
    INSERT INTO "Vehicle" ("vehicleNumber", "ownerName", "phone", "insurer", "policyNumber", "expiryDate", "updatedAt")
    VALUES ${Prisma.join(values)}
    ON CONFLICT ("vehicleNumber") DO UPDATE SET
      "ownerName"    = COALESCE(EXCLUDED."ownerName", "Vehicle"."ownerName"),
      "phone"        = COALESCE(EXCLUDED."phone", "Vehicle"."phone"),
      "insurer"      = COALESCE(EXCLUDED."insurer", "Vehicle"."insurer"),
      "policyNumber" = COALESCE(EXCLUDED."policyNumber", "Vehicle"."policyNumber"),
      "expiryDate"   = COALESCE(EXCLUDED."expiryDate", "Vehicle"."expiryDate"),
      "waStatus"     = CASE WHEN EXCLUDED."phone" IS NOT NULL AND EXCLUDED."phone" IS DISTINCT FROM "Vehicle"."phone"
                            THEN 'UNKNOWN'::"WaStatus" ELSE "Vehicle"."waStatus" END,
      "updatedAt"    = now()
    RETURNING (xmax = 0) AS inserted`;
  const inserted = result.filter((r) => r.inserted).length;
  return NextResponse.json({ inserted, updated: result.length - inserted, invalid, duplicatesInChunk: body.rows.length - invalid - rows.length });
}
