import { PrismaClient } from "@prisma/client";

/**
 * Finds the database URL under any name Vercel's Storage integrations use
 * (Neon sets DATABASE_URL, Supabase/Vercel Postgres set POSTGRES_PRISMA_URL / POSTGRES_URL).
 */
export function databaseUrl(): string | null {
  const raw =
    process.env.DATABASE_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL ||
    process.env.NEON_DATABASE_URL ||
    null;
  if (!raw) return null;
  try {
    const u = new URL(raw);
    // Connection poolers (Neon "-pooler", Supabase "pooler") need prepared statements off
    if (u.hostname.includes("pooler") && !u.searchParams.has("pgbouncer")) u.searchParams.set("pgbouncer", "true");
    if (!u.searchParams.has("connection_limit")) u.searchParams.set("connection_limit", "5");
    if (!u.searchParams.has("connect_timeout")) u.searchParams.set("connect_timeout", "15");
    return u.toString();
  } catch {
    return raw;
  }
}

export class DbNotConfigured extends Error {
  code = "NO_DB";
}

const g = globalThis as unknown as { prisma?: PrismaClient; schemaReady?: Promise<void> };

function client(): PrismaClient {
  if (!g.prisma) {
    const url = databaseUrl();
    if (!url) throw new DbNotConfigured("No database connected");
    g.prisma = new PrismaClient({ datasourceUrl: url, log: ["error"] });
  }
  return g.prisma;
}

/** Returns a ready client. Creates/updates tables on first use, so no migration step is needed at build time. */
export async function db(): Promise<PrismaClient> {
  const p = client();
  if (!g.schemaReady) {
    g.schemaReady = ensureSchema(p).catch((e) => {
      g.schemaReady = undefined;
      throw e;
    });
  }
  await g.schemaReady;
  return p;
}

const SCHEMA_VERSION = "2";

// Idempotent: safe to run on a new database, on the v1 schema, or concurrently (advisory lock).
const STATEMENTS = [
  `DO $$ BEGIN CREATE TYPE "WaStatus" AS ENUM ('UNKNOWN', 'VALID', 'INVALID'); EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  `DO $$ BEGIN CREATE TYPE "MsgStatus" AS ENUM ('QUEUED', 'SENDING', 'RETRY', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'CANCELLED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  `CREATE TABLE IF NOT EXISTS "Vehicle" (
    "id" SERIAL NOT NULL,
    "vehicleNumber" TEXT NOT NULL,
    "ownerName" TEXT,
    "phone" TEXT,
    "insurer" TEXT,
    "policyNumber" TEXT,
    "expiryDate" DATE,
    "waStatus" "WaStatus" NOT NULL DEFAULT 'UNKNOWN',
    "optedOut" BOOLEAN NOT NULL DEFAULT false,
    "lastRemindedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Vehicle_pkey" PRIMARY KEY ("id"))`,
  `ALTER TABLE "Vehicle" ADD COLUMN IF NOT EXISTS "optedOut" BOOLEAN NOT NULL DEFAULT false`,
  `CREATE TABLE IF NOT EXISTS "Campaign" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "buckets" TEXT[],
    "total" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id"))`,
  `CREATE TABLE IF NOT EXISTS "Message" (
    "id" SERIAL NOT NULL,
    "campaignId" INTEGER NOT NULL,
    "vehicleId" INTEGER NOT NULL,
    "phone" TEXT NOT NULL,
    "status" "MsgStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMP(3),
    "waMessageId" TEXT,
    "lastError" TEXT,
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Message_pkey" PRIMARY KEY ("id"))`,
  `CREATE TABLE IF NOT EXISTS "Setting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Setting_pkey" PRIMARY KEY ("key"))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Vehicle_vehicleNumber_key" ON "Vehicle"("vehicleNumber")`,
  `CREATE INDEX IF NOT EXISTS "Vehicle_expiryDate_idx" ON "Vehicle"("expiryDate")`,
  `CREATE INDEX IF NOT EXISTS "Vehicle_phone_idx" ON "Vehicle"("phone")`,
  `CREATE INDEX IF NOT EXISTS "Vehicle_waStatus_idx" ON "Vehicle"("waStatus")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Message_waMessageId_key" ON "Message"("waMessageId")`,
  `CREATE INDEX IF NOT EXISTS "Message_status_nextAttemptAt_idx" ON "Message"("status", "nextAttemptAt")`,
  `CREATE INDEX IF NOT EXISTS "Message_vehicleId_status_idx" ON "Message"("vehicleId", "status")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Message_campaignId_vehicleId_key" ON "Message"("campaignId", "vehicleId")`,
  `DO $$ BEGIN ALTER TABLE "Message" ADD CONSTRAINT "Message_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  `DO $$ BEGIN ALTER TABLE "Message" ADD CONSTRAINT "Message_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
];

async function ensureSchema(p: PrismaClient) {
  const [{ exists }] = await p.$queryRawUnsafe<{ exists: boolean }[]>(
    `SELECT to_regclass('public."Setting"') IS NOT NULL AS "exists"`
  );
  if (exists) {
    const v = await p.$queryRawUnsafe<{ value: string }[]>(`SELECT value FROM "Setting" WHERE key = 'schema_version'`);
    if (v[0]?.value === SCHEMA_VERSION) return;
  }
  await p.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(724001)`);
      for (const s of STATEMENTS) await tx.$executeRawUnsafe(s);
      await tx.$executeRawUnsafe(
        `INSERT INTO "Setting" (key, value) VALUES ('schema_version', '${SCHEMA_VERSION}')
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, "updatedAt" = now()`
      );
    },
    { maxWait: 20_000, timeout: 60_000 }
  );
}
