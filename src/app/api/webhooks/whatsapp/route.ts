import { NextResponse } from "next/server";
import { MsgStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getWaConfig } from "@/lib/settings";
import { INVALID_RECIPIENT, backoffMs, isRetryableCode, verifySignature } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

// Meta webhook verification handshake
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const cfg = await getWaConfig(true);
  if (sp.get("hub.mode") === "subscribe" && sp.get("hub.verify_token") === cfg.verifyToken) {
    return new Response(sp.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

type StatusEvt = {
  id: string; status: "sent" | "delivered" | "read" | "failed"; timestamp?: string;
  errors?: { code?: number; title?: string; message?: string }[];
};
type InboundMsg = { from: string; type: string; text?: { body?: string }; button?: { text?: string } };

// Never move a message "backwards" (e.g. late 'delivered' after 'read')
const ALLOWED_FROM: Record<string, MsgStatus[]> = {
  sent: ["SENDING", "SENT"],
  delivered: ["SENDING", "SENT"],
  read: ["SENDING", "SENT", "DELIVERED"],
  failed: ["SENDING", "SENT", "DELIVERED"],
};

const STOP_WORDS = new Set(["STOP", "UNSUBSCRIBE", "STOP ALL", "OPT OUT", "OPTOUT", "BAND", "BAND KARO", "CANCEL"]);
const START_WORDS = new Set(["START", "SUBSCRIBE", "OPT IN", "OPTIN"]);

export async function POST(req: Request) {
  const raw = await req.text();
  const cfg = await getWaConfig();
  if (!verifySignature(cfg.appSecret, raw, req.headers.get("x-hub-signature-256"))) {
    return new Response("bad signature", { status: 401 });
  }
  let body: { entry?: { changes?: { value?: { statuses?: StatusEvt[]; messages?: InboundMsg[] } }[] }[] };
  try { body = JSON.parse(raw); } catch { return new Response("ok"); }
  const prisma = await db();
  const values = body.entry?.flatMap((e) => e.changes?.map((c) => c.value ?? {}) ?? []) ?? [];

  // Customer replies: honour STOP / START (required by WhatsApp policy)
  for (const m of values.flatMap((v) => v.messages ?? [])) {
    const word = (m.text?.body ?? m.button?.text ?? "").trim().toUpperCase().replace(/[^A-Z ]/g, "");
    try {
      if (STOP_WORDS.has(word)) {
        await prisma.vehicle.updateMany({ where: { phone: m.from }, data: { optedOut: true } });
        await prisma.$executeRaw`
          UPDATE "Message" SET status = 'CANCELLED', "lastError" = 'Customer opted out', "updatedAt" = now()
          WHERE phone = ${m.from} AND status IN ('QUEUED', 'RETRY')`;
      } else if (START_WORDS.has(word)) {
        await prisma.vehicle.updateMany({ where: { phone: m.from }, data: { optedOut: false } });
      }
    } catch (e) {
      console.error("webhook inbound error", e);
    }
  }

  for (const s of values.flatMap((v) => v.statuses ?? [])) {
    try {
      const at = s.timestamp ? new Date(Number(s.timestamp) * 1000) : new Date();
      const where = { waMessageId: s.id, status: { in: ALLOWED_FROM[s.status] ?? [] } };
      if (s.status === "delivered" || s.status === "read") {
        await prisma.message.updateMany({
          where,
          data: s.status === "read" ? { status: "READ", readAt: at } : { status: "DELIVERED", deliveredAt: at },
        });
        const msg = await prisma.message.findUnique({ where: { waMessageId: s.id }, select: { vehicleId: true } });
        if (msg) await prisma.vehicle.update({ where: { id: msg.vehicleId }, data: { waStatus: "VALID" } });
      } else if (s.status === "failed") {
        const err = s.errors?.[0];
        const code = err?.code;
        const msg = await prisma.message.findUnique({ where: { waMessageId: s.id } });
        if (!msg) continue;
        const errorText = `${code ?? ""} ${err?.title ?? ""} ${err?.message ?? ""}`.trim().slice(0, 500);
        if (code !== undefined && INVALID_RECIPIENT.has(code)) {
          await prisma.$transaction([
            prisma.message.updateMany({ where, data: { status: "FAILED", lastError: errorText } }),
            prisma.vehicle.update({ where: { id: msg.vehicleId }, data: { waStatus: "INVALID" } }),
          ]);
        } else if (isRetryableCode(code) && msg.attempts < Number(process.env.MAX_ATTEMPTS || 8)) {
          await prisma.message.updateMany({
            where,
            data: { status: "RETRY", waMessageId: null, lastError: errorText, nextAttemptAt: new Date(Date.now() + backoffMs(msg.attempts)) },
          });
        } else {
          await prisma.message.updateMany({ where, data: { status: "FAILED", lastError: errorText } });
        }
      }
    } catch (e) {
      console.error("webhook status error", s.id, e);
    }
  }
  // Always 200 so Meta doesn't disable the webhook
  return NextResponse.json({ ok: true });
}
