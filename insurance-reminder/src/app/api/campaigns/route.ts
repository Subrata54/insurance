import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { BUCKETS, bucketWhere, parseUrgentDays, type Bucket } from "@/lib/buckets";
import { getWaConfig, readiness } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  const prisma = await db();
  const [campaigns, counts] = await Promise.all([
    prisma.campaign.findMany({ orderBy: { id: "desc" }, take: 50 }),
    prisma.message.groupBy({ by: ["campaignId", "status"], _count: { _all: true } }),
  ]);
  return NextResponse.json({
    campaigns: campaigns.map((c) => ({
      ...c,
      counts: Object.fromEntries(counts.filter((x) => x.campaignId === c.id).map((x) => [x.status, x._count._all])),
    })),
  });
}

const SENDABLE: Bucket[] = ["expired", "urgent", "soon", "active"];

export async function POST(req: Request) {
  const prisma = await db();
  const body = (await req.json().catch(() => ({}))) as {
    name?: string; buckets?: string[]; urgentDays?: number; skipRemindedWithinDays?: number;
  };
  const buckets = (body.buckets ?? []).filter((b): b is Bucket => (BUCKETS as readonly string[]).includes(b) && SENDABLE.includes(b as Bucket));
  if (buckets.length === 0) return NextResponse.json({ error: "Pick at least one list" }, { status: 400 });
  const urgentDays = parseUrgentDays(body.urgentDays);
  const skipDays = Math.max(0, Math.min(365, Math.floor(Number(body.skipRemindedWithinDays ?? 3))));
  const name = (body.name || `Reminder ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}`).slice(0, 100);

  const ready = readiness(await getWaConfig(true));
  if (!ready.ready) return NextResponse.json({ error: ready.reason }, { status: 409 });

  const campaign = await prisma.campaign.create({ data: { name, buckets } });
  const bucketSql = Prisma.join(buckets.map((b) => bucketWhere(b, urgentDays)), " OR ");

  // One set-based INSERT: handles 2 lakh rows in seconds
  const total = await prisma.$executeRaw`
    INSERT INTO "Message" ("campaignId", "vehicleId", "phone", "updatedAt")
    SELECT ${campaign.id}, "Vehicle".id, "Vehicle".phone, now()
    FROM "Vehicle"
    WHERE (${bucketSql})
      AND "Vehicle".phone IS NOT NULL
      AND "Vehicle"."waStatus" <> 'INVALID'
      AND NOT "Vehicle"."optedOut"
      AND ("Vehicle"."lastRemindedAt" IS NULL OR "Vehicle"."lastRemindedAt" < now() - make_interval(days => ${skipDays}::int))
      AND NOT EXISTS (
        SELECT 1 FROM "Message" m
        WHERE m."vehicleId" = "Vehicle".id AND m.status IN ('QUEUED', 'SENDING', 'RETRY')
      )
    ON CONFLICT DO NOTHING`;

  await prisma.campaign.update({ where: { id: campaign.id }, data: { total } });
  return NextResponse.json({ id: campaign.id, total });
}
