import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const prisma = await db();
  const id = Number(params.id);
  const { action } = (await req.json().catch(() => ({}))) as { action?: string };
  if (!Number.isInteger(id)) return NextResponse.json({ error: "bad id" }, { status: 400 });

  if (action === "retry_failed") {
    // Re-queue failures, but never numbers confirmed as not on WhatsApp
    const n = await prisma.$executeRaw`
      UPDATE "Message" m SET status = 'RETRY', attempts = 0, "nextAttemptAt" = now(), "updatedAt" = now()
      FROM "Vehicle" v
      WHERE m."campaignId" = ${id} AND m.status = 'FAILED' AND v.id = m."vehicleId" AND v."waStatus" <> 'INVALID' AND NOT v."optedOut"`;
    return NextResponse.json({ requeued: n });
  }
  if (action === "cancel") {
    const r = await prisma.message.updateMany({
      where: { campaignId: id, status: { in: ["QUEUED", "RETRY"] } },
      data: { status: "CANCELLED" },
    });
    return NextResponse.json({ cancelled: r.count });
  }
  if (action === "delete") {
    await prisma.campaign.delete({ where: { id } });
    return NextResponse.json({ deleted: true });
  }
  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
