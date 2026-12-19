import crypto from "node:crypto";
import type { WaConfig } from "@/lib/settings";

export type SendResult =
  | { ok: true; id: string }
  | { ok: false; retryable: boolean; invalidRecipient: boolean; throttled: boolean; code?: number; error: string };

// Meta error codes that are temporary -> retry with backoff
const RETRYABLE = new Set([1, 2, 4, 17, 341, 80007, 130429, 131000, 131016, 131048, 131056, 133004, 135000]);
const THROTTLE = new Set([4, 17, 80007, 130429, 131048]);
// Recipient is not a WhatsApp user / number can't receive
export const INVALID_RECIPIENT = new Set([131026, 131021, 131030]);

export function isRetryableCode(code?: number) {
  return code !== undefined && RETRYABLE.has(code);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type GraphError = { error?: { code?: number; message?: string; error_user_msg?: string; error_data?: { details?: string } } };

/** GET a Graph API path with the given token. Throws a readable error. */
export async function graphGet<T>(token: string, apiVersion: string, path: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`https://graph.facebook.com/${apiVersion}/${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });
  } catch (e) {
    throw new Error(`Could not reach WhatsApp (Meta) servers: ${(e as Error).message}`);
  }
  const json = (await res.json().catch(() => ({}))) as T & GraphError;
  if (!res.ok) {
    const e = json.error;
    throw new Error(e?.error_user_msg || e?.message || `Meta returned HTTP ${res.status}`);
  }
  return json;
}

export async function sendTemplate(cfg: WaConfig, to: string, values: string[]): Promise<SendResult> {
  if (cfg.dryRun) {
    await sleep(30);
    // Optional chaos for testing retries: WA_DRY_RUN_FAIL_RATE=0.2
    const fail = Number(process.env.WA_DRY_RUN_FAIL_RATE || 0);
    const r = Math.random();
    if (r < fail / 4) return { ok: false, retryable: false, invalidRecipient: true, throttled: false, code: 131026, error: "test mode: not on WhatsApp" };
    if (r < fail) return { ok: false, retryable: true, invalidRecipient: false, throttled: false, code: 131000, error: "test mode: temporary error" };
    return { ok: true, id: `test_${crypto.randomUUID()}` };
  }
  if (!cfg.token || !cfg.phoneNumberId || !cfg.templateName) {
    return { ok: false, retryable: true, invalidRecipient: false, throttled: true, error: "WhatsApp not connected" };
  }

  const parameters = values.map((v, i) => {
    const text = (v || "-").replace(/[\n\t]+/g, " ").replace(/ {4,}/g, "   ").slice(0, 200);
    return cfg.paramNames?.[i] ? { type: "text", parameter_name: cfg.paramNames[i], text } : { type: "text", text };
  });
  const payload = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "template",
    template: {
      name: cfg.templateName,
      language: { code: cfg.templateLang },
      ...(parameters.length ? { components: [{ type: "body", parameters }] } : {}),
    },
  };
  let res: Response;
  try {
    res = await fetch(`https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });
  } catch (e) {
    return { ok: false, retryable: true, invalidRecipient: false, throttled: false, error: `network: ${(e as Error).message}` };
  }
  const json = (await res.json().catch(() => ({}))) as { messages?: { id: string }[] } & GraphError;
  const id = json.messages?.[0]?.id;
  if (res.ok && id) return { ok: true, id };

  const code = json.error?.code;
  const msg = `${res.status} ${code ?? ""} ${json.error?.message ?? ""} ${json.error?.error_data?.details ?? ""}`.trim();
  const invalidRecipient = code !== undefined && INVALID_RECIPIENT.has(code);
  const throttled = res.status === 429 || (code !== undefined && THROTTLE.has(code));
  const retryable = !invalidRecipient && (res.status === 429 || res.status >= 500 || isRetryableCode(code));
  return { ok: false, retryable, invalidRecipient, throttled, code, error: msg.slice(0, 500) };
}

/** Exponential backoff: 1m, 2m, 4m, 8m ... capped at 6h, ±20% jitter. */
export function backoffMs(attempt: number): number {
  const base = Math.min(60_000 * 2 ** Math.max(0, attempt - 1), 6 * 3600_000);
  return Math.round(base * (0.8 + Math.random() * 0.4));
}

export function verifySignature(appSecret: string | null, rawBody: string, header: string | null): boolean {
  if (!appSecret) return true; // not configured -> accept (UI warns to set it)
  if (!header?.startsWith("sha256=")) return false;
  const expected = crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------- Templates ----------

export type TemplateComponent = {
  type: string; // HEADER | BODY | FOOTER | BUTTONS
  format?: string; // TEXT | IMAGE | VIDEO | DOCUMENT | LOCATION
  text?: string;
  buttons?: { type: string; text?: string; url?: string }[];
};
export type MetaTemplate = { name: string; language: string; status: string; category: string; components: TemplateComponent[] };

export type TemplateInfo = {
  name: string;
  language: string;
  category: string;
  body: string;
  variables: string[]; // "1","2"... or named ones, in order
  named: boolean;
  supported: boolean;
  problem?: string;
};

const VAR_RE = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

export function describeTemplate(t: MetaTemplate): TemplateInfo {
  const body = t.components.find((c) => c.type === "BODY")?.text ?? "";
  const seen: string[] = [];
  for (const m of body.matchAll(VAR_RE)) if (!seen.includes(m[1])) seen.push(m[1]);
  const named = seen.some((v) => !/^\d+$/.test(v));
  const variables = named ? seen : [...seen].sort((a, b) => Number(a) - Number(b));

  let problem: string | undefined;
  const header = t.components.find((c) => c.type === "HEADER");
  if (header && header.format && header.format !== "TEXT") problem = `Header has a ${header.format.toLowerCase()} — use a template with a text-only header.`;
  else if (header?.text && /\{\{/.test(header.text)) problem = "Header has a variable — use a template whose header is plain text.";
  const buttons = t.components.find((c) => c.type === "BUTTONS")?.buttons ?? [];
  if (!problem && buttons.some((b) => b.url && b.url.includes("{{"))) problem = "A button has a dynamic URL — use a fixed URL button.";
  if (!problem && buttons.some((b) => ["FLOW", "OTP", "CATALOG", "MPM", "COPY_CODE"].includes(b.type))) problem = "This button type is not supported here.";

  return { name: t.name, language: t.language, category: t.category, body, variables, named, supported: !problem, problem };
}
