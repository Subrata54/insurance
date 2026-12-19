import { Prisma } from "@prisma/client";

export const BUCKETS = ["all", "expired", "urgent", "soon", "active", "unknown", "no_whatsapp"] as const;
export type Bucket = (typeof BUCKETS)[number];

export const TZ = process.env.APP_TIMEZONE || "Asia/Kolkata";

export function parseBucket(v: string | null | undefined): Bucket {
  return (BUCKETS as readonly string[]).includes(v ?? "") ? (v as Bucket) : "all";
}

export function parseUrgentDays(v: string | number | null | undefined): number {
  const n = Number(v ?? process.env.URGENT_DAYS ?? 4);
  return Number.isFinite(n) ? Math.max(0, Math.min(60, Math.floor(n))) : 4;
}

/** "today" in the business timezone (not server UTC). */
export function today(): Prisma.Sql {
  return Prisma.sql`((now() AT TIME ZONE ${TZ})::date)`;
}

export function bucketWhere(b: Bucket, urgentDays: number): Prisma.Sql {
  const t = today();
  const d = parseUrgentDays(urgentDays);
  const e = Prisma.sql`"Vehicle"."expiryDate"`;
  switch (b) {
    case "expired":
      return Prisma.sql`${e} < ${t}`;
    case "urgent":
      return Prisma.sql`(${e} >= ${t} AND ${e} <= ${t} + ${d}::int)`;
    case "soon":
      return Prisma.sql`(${e} > ${t} + ${d}::int AND ${e} <= ${t} + 30)`;
    case "active":
      return Prisma.sql`${e} > ${t} + 30`;
    case "unknown":
      return Prisma.sql`${e} IS NULL`;
    case "no_whatsapp":
      return Prisma.sql`"Vehicle"."waStatus" = 'INVALID'`;
    default:
      return Prisma.sql`TRUE`;
  }
}

export function searchWhere(q: string | null): Prisma.Sql {
  const s = (q ?? "").trim();
  if (!s) return Prisma.sql`TRUE`;
  const compact = s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const digits = s.replace(/\D/g, "");
  const parts: Prisma.Sql[] = [Prisma.sql`"Vehicle"."ownerName" ILIKE ${"%" + s + "%"}`];
  if (compact) parts.push(Prisma.sql`"Vehicle"."vehicleNumber" LIKE ${"%" + compact + "%"}`);
  if (digits.length >= 4) parts.push(Prisma.sql`"Vehicle"."phone" LIKE ${"%" + digits + "%"}`);
  return Prisma.sql`(${Prisma.join(parts, " OR ")})`;
}
