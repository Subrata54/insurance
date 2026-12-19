import crypto from "node:crypto";
import { db } from "@/lib/db";

/** Fields from a vehicle row that can fill a template variable. */
export const PARAM_FIELDS = ["ownerName", "vehicleNumber", "expiryDate", "daysLeft", "insurer", "policyNumber"] as const;
export type ParamField = (typeof PARAM_FIELDS)[number];

export type WaConfig = {
  token: string | null;
  phoneNumberId: string | null;
  wabaId: string | null;
  appSecret: string | null;
  verifyToken: string;
  apiVersion: string;
  templateName: string | null;
  templateLang: string;
  templateCategory: string | null;
  params: ParamField[]; // which vehicle field fills {{1}}, {{2}} ... (or each named variable)
  paramNames: string[] | null; // set when the template uses named variables like {{customer_name}}
  account: { displayPhoneNumber?: string; verifiedName?: string; qualityRating?: string } | null;
  dryRun: boolean;
  sendRate: number;
};

const K = {
  token: "wa_token",
  phoneNumberId: "wa_phone_number_id",
  wabaId: "wa_waba_id",
  appSecret: "wa_app_secret",
  verifyToken: "wa_verify_token",
  apiVersion: "wa_api_version",
  templateName: "wa_template_name",
  templateLang: "wa_template_lang",
  templateCategory: "wa_template_category",
  params: "wa_template_params",
  paramNames: "wa_template_param_names",
  account: "wa_account",
  dryRun: "dry_run",
  sendRate: "send_rate",
} as const;
export const SETTING_KEYS = K;

let cache: { at: number; cfg: WaConfig } | null = null;

export async function setSettings(values: Record<string, string | null>) {
  const prisma = await db();
  await prisma.$transaction(
    Object.entries(values).map(([key, value]) =>
      value === null
        ? prisma.setting.deleteMany({ where: { key } })
        : prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } })
    )
  );
  cache = null;
}

function parseJson<T>(v: string | undefined, fallback: T): T {
  if (!v) return fallback;
  try { return JSON.parse(v) as T; } catch { return fallback; }
}

/** Settings saved from the Connect screen; environment variables are used as a fallback. */
export async function getWaConfig(fresh = false): Promise<WaConfig> {
  if (!fresh && cache && Date.now() - cache.at < 15_000) return cache.cfg;
  const prisma = await db();
  const rows = await prisma.setting.findMany({ where: { key: { in: Object.values(K) } } });
  const s: Record<string, string> = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const env = process.env;

  let verifyToken = s[K.verifyToken] || env.WA_VERIFY_TOKEN || "";
  if (!verifyToken) {
    verifyToken = crypto.randomBytes(16).toString("hex");
    await prisma.setting.upsert({ where: { key: K.verifyToken }, create: { key: K.verifyToken, value: verifyToken }, update: {} });
  }
  const envParams = env.WA_TEMPLATE_NAME && !s[K.templateName] ? ["ownerName", "vehicleNumber", "expiryDate"] : [];
  const cfg: WaConfig = {
    token: s[K.token] || env.WA_ACCESS_TOKEN || null,
    phoneNumberId: s[K.phoneNumberId] || env.WA_PHONE_NUMBER_ID || null,
    wabaId: s[K.wabaId] || env.WA_WABA_ID || null,
    appSecret: s[K.appSecret] || env.WA_APP_SECRET || null,
    verifyToken,
    apiVersion: s[K.apiVersion] || env.WA_API_VERSION || "v21.0",
    templateName: s[K.templateName] || env.WA_TEMPLATE_NAME || null,
    templateLang: s[K.templateLang] || env.WA_TEMPLATE_LANG || "en",
    templateCategory: s[K.templateCategory] || null,
    params: parseJson<ParamField[]>(s[K.params], envParams as ParamField[]).filter((p) => (PARAM_FIELDS as readonly string[]).includes(p)),
    paramNames: parseJson<string[] | null>(s[K.paramNames], null),
    account: parseJson(s[K.account], null),
    dryRun: (s[K.dryRun] ?? env.WA_DRY_RUN ?? "false") === "true",
    sendRate: Math.max(1, Math.min(80, Number(s[K.sendRate] || env.SEND_RATE_PER_SEC || 20))),
  };
  cache = { at: Date.now(), cfg };
  return cfg;
}

/** Ready to send real messages? Returns the reason when not. */
export function readiness(cfg: WaConfig): { ready: boolean; reason?: string } {
  if (cfg.dryRun) return { ready: true };
  if (!cfg.token || !cfg.phoneNumberId) return { ready: false, reason: "WhatsApp is not connected. Open Settings → Connect." };
  if (!cfg.templateName) return { ready: false, reason: "No message template chosen. Open Settings → Template." };
  return { ready: true };
}

export function mask(v: string | null): string | null {
  if (!v) return null;
  return v.length <= 8 ? "••••" : `••••••${v.slice(-4)}`;
}
