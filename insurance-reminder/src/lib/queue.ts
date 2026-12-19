import type { PrismaClient } from "@prisma/client";
import { db } from "@/lib/db";
import { getWaConfig, readiness, type ParamField, type WaConfig } from "@/lib/settings";
import { backoffMs, sendTemplate } from "@/lib/whatsapp";
import { TZ } from "@/lib/buckets";

type Claimed = {
  id: number;
  phone: string;
  attempts: number;
  vehicleId: number;
  vehicleNumber: string;
  ownerName: string | null;
  insurer: string | null;
  policyNumber: string | null;
  expiryDate: Date | null;
};

const MAX_ATTEMPTS = () => Math.max(1, Number(process.env.MAX_ATTEMPTS || 8));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function fmtDate(d: Date | null): string {
  if (!d) return "-";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

export function fmtVehicle(v: string) {
  const m = v.match(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{1,4})$/);
  return m ? [m[1], m[2], m[3], m[4]].filter(Boolean).join(" ") : v;
}

function daysLeft(d: Date | null): string {
  if (!d) return "-";
  const today = new Date(new Date().toLocaleDateString("en-CA", { timeZone: TZ }) + "T00:00:00Z");
  const n = Math.round((d.getTime() - today.getTime()) / 86400000);
  return String(n);
}

/** Values for the template variables, in the order chosen on the Settings screen. */
export function templateValues(cfg: WaConfig, v: Omit<Claimed, "id" | "phone" | "attempts" | "vehicleId">): string[] {
  const pick: Record<ParamField, string> = {
    ownerName: v.ownerName || "Customer",
    vehicleNumber: fmtVehicle(v.vehicleNumber),
    expiryDate: fmtDate(v.expiryDate),
    daysLeft: daysLeft(v.expiryDate),
    insurer: v.insurer || "-",
    policyNumber: v.policyNumber || "-",
  };
  return cfg.params.map((p) => pick[p]);
}

/**
 * Drains the queue for up to `budgetMs`. Safe to run concurrently
 * (rows are claimed with FOR UPDATE SKIP LOCKED), so cron + "Send now" never double-send.
 */
export async function processQueue(budgetMs = 50_000) {
  const start = Date.now();
  const stats = { claimed: 0, sent: 0, retry: 0, failed: 0, invalid: 0, throttled: false, notReady: undefined as string | undefined };
  const prisma = await db();
  const cfg = await getWaConfig(true);
  const ready = readiness(cfg);
  if (!ready.ready) return { ...stats, notReady: ready.reason, ms: Date.now() - start };

  // Recover rows stuck in SENDING (function crashed / timed out mid-batch)
  await prisma.$executeRaw`
    UPDATE "Message" SET status = 'RETRY', "lockedAt" = NULL, "nextAttemptAt" = now()
    WHERE status = 'SENDING' AND "lockedAt" < now() - interval '5 minutes'`;

  const rate = cfg.sendRate;
  const batchSize = rate * 5;

  while (Date.now() - start < budgetMs - 8_000 && !stats.throttled) {
    const batch = await prisma.$queryRaw<Claimed[]>`
      UPDATE "Message" m
      SET status = 'SENDING', "lockedAt" = now(), attempts = m.attempts + 1, "updatedAt" = now()
      FROM "Vehicle" v
      WHERE v.id = m."vehicleId" AND m.id IN (
        SELECT id FROM "Message"
        WHERE status IN ('QUEUED', 'RETRY') AND "nextAttemptAt" <= now()
        ORDER BY "nextAttemptAt", id
        LIMIT ${batchSize}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING m.id, m.phone, m.attempts, m."vehicleId", v."vehicleNumber", v."ownerName",
                v.insurer, v."policyNumber", v."expiryDate", v."optedOut"`;
    if (batch.length === 0) break;
    stats.claimed += batch.length;

    for (let i = 0; i < batch.length; i += rate) {
      const chunk = batch.slice(i, i + rate);
      const outOfTime = Date.now() - start > budgetMs - 5_000;
      if (stats.throttled || outOfTime) {
        // Give unsent rows back without burning an attempt
        await prisma.message.updateMany({
          where: { id: { in: batch.slice(i).map((m) => m.id) }, status: "SENDING" },
          data: {
            status: "RETRY",
            lockedAt: null,
            attempts: { decrement: 1 },
            nextAttemptAt: new Date(Date.now() + (stats.throttled ? 60_000 : 0)),
          },
        });
        break;
      }
      const t0 = Date.now();
      await Promise.all(chunk.map((m) => handleOne(prisma, cfg, m as Claimed & { optedOut: boolean }, stats)));
      const spent = Date.now() - t0;
      if (spent < 1000) await sleep(1000 - spent); // respect messages/second
    }
  }
  return { ...stats, ms: Date.now() - start };
}

async function handleOne(
  prisma: PrismaClient,
  cfg: WaConfig,
  m: Claimed & { optedOut: boolean },
  stats: { sent: number; retry: number; failed: number; invalid: number; throttled: boolean }
) {
  try {
    if (m.optedOut) {
      // Customer replied STOP after this was queued
      await prisma.message.update({ where: { id: m.id }, data: { status: "CANCELLED", lockedAt: null, lastError: "Customer opted out" } });
      return;
    }
    const res = await sendTemplate(cfg, m.phone, templateValues(cfg, m));
    if (res.ok) {
      stats.sent++;
      await prisma.$transaction([
        prisma.message.update({
          where: { id: m.id },
          data: { status: "SENT", waMessageId: res.id, sentAt: new Date(), lockedAt: null, lastError: null },
        }),
        prisma.vehicle.update({ where: { id: m.vehicleId }, data: { lastRemindedAt: new Date() } }),
      ]);
      return;
    }
    if (res.throttled) stats.throttled = true;
    if (res.invalidRecipient) {
      stats.invalid++;
      await prisma.$transaction([
        prisma.message.update({ where: { id: m.id }, data: { status: "FAILED", lockedAt: null, lastError: res.error } }),
        prisma.vehicle.update({ where: { id: m.vehicleId }, data: { waStatus: "INVALID" } }),
      ]);
      return;
    }
    if (res.retryable && m.attempts < MAX_ATTEMPTS()) {
      stats.retry++;
      await prisma.message.update({
        where: { id: m.id },
        data: {
          status: "RETRY",
          lockedAt: null,
          lastError: res.error,
          nextAttemptAt: new Date(Date.now() + (res.throttled ? 60_000 : backoffMs(m.attempts))),
          ...(res.throttled ? { attempts: { decrement: 1 } } : {}),
        },
      });
      return;
    }
    stats.failed++;
    await prisma.message.update({ where: { id: m.id }, data: { status: "FAILED", lockedAt: null, lastError: res.error } });
  } catch (e) {
    // DB write failed; row stays SENDING and is recovered after 5 min
    console.error("queue: failed to record result", m.id, e);
  }
}
