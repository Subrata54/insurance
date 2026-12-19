import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { normalizePhone } from "@/lib/normalize";
import { templateValues } from "@/lib/queue";
import { PARAM_FIELDS, SETTING_KEYS as K, getWaConfig, mask, readiness, setSettings, type ParamField, type WaConfig } from "@/lib/settings";
import { describeTemplate, graphGet, sendTemplate, type MetaTemplate, type TemplateInfo } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const clean = (v: unknown) => (typeof v === "string" ? v.trim() : "");

async function fetchTemplates(cfg: Pick<WaConfig, "token" | "apiVersion" | "wabaId">): Promise<TemplateInfo[]> {
  if (!cfg.token || !cfg.wabaId) return [];
  const r = await graphGet<{ data: MetaTemplate[] }>(
    cfg.token, cfg.apiVersion,
    `${encodeURIComponent(cfg.wabaId)}/message_templates?fields=name,language,status,category,components&limit=200`
  );
  return (r.data ?? []).filter((t) => t.status === "APPROVED").map(describeTemplate);
}

function publicView(cfg: WaConfig, extra: Record<string, unknown> = {}) {
  return {
    connected: !!(cfg.token && cfg.phoneNumberId),
    tokenMasked: mask(cfg.token),
    phoneNumberId: cfg.phoneNumberId,
    wabaId: cfg.wabaId,
    appSecretSet: !!cfg.appSecret,
    verifyToken: cfg.verifyToken,
    apiVersion: cfg.apiVersion,
    account: cfg.account,
    template: cfg.templateName ? { name: cfg.templateName, language: cfg.templateLang, category: cfg.templateCategory, params: cfg.params } : null,
    dryRun: cfg.dryRun,
    sendRate: cfg.sendRate,
    cronSecretRequired: !!process.env.CRON_SECRET,
    ...readiness(cfg),
    ...extra,
  };
}

export async function GET() {
  const cfg = await getWaConfig(true);
  const prisma = await db();
  const [{ opted_out }] = await prisma.$queryRaw<{ opted_out: number }[]>`SELECT COUNT(*) FILTER (WHERE "optedOut")::int AS opted_out FROM "Vehicle"`;
  return NextResponse.json(publicView(cfg, { optedOut: opted_out }));
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const cfg = await getWaConfig(true);

  switch (body.action) {
    case "connect": {
      const token = clean(body.token) || cfg.token || "";
      const phoneNumberId = clean(body.phoneNumberId);
      const wabaId = clean(body.wabaId);
      const appSecret = clean(body.appSecret);
      const apiVersion = /^v\d+\.\d+$/.test(clean(body.apiVersion)) ? clean(body.apiVersion) : cfg.apiVersion;
      if (!token) return bad("Enter your access token.");
      if (!/^\d{6,20}$/.test(phoneNumberId)) return bad("Phone Number ID should be the long number from Meta → WhatsApp → API Setup (not your phone number).");
      if (!/^\d{6,20}$/.test(wabaId)) return bad("WhatsApp Business Account ID should be the long number from Meta → WhatsApp → API Setup.");

      let account: { displayPhoneNumber?: string; verifiedName?: string; qualityRating?: string };
      try {
        const p = await graphGet<{ display_phone_number?: string; verified_name?: string; quality_rating?: string }>(
          token, apiVersion, `${phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`
        );
        account = { displayPhoneNumber: p.display_phone_number, verifiedName: p.verified_name, qualityRating: p.quality_rating };
      } catch (e) {
        return bad(`Phone Number ID / token check failed: ${(e as Error).message}`);
      }
      let templates: TemplateInfo[];
      try {
        templates = await fetchTemplates({ token, apiVersion, wabaId });
      } catch (e) {
        return bad(`Business Account ID check failed: ${(e as Error).message}`);
      }
      await setSettings({
        [K.token]: token,
        [K.phoneNumberId]: phoneNumberId,
        [K.wabaId]: wabaId,
        [K.apiVersion]: apiVersion,
        [K.account]: JSON.stringify(account),
        ...(appSecret ? { [K.appSecret]: appSecret } : {}),
      });
      return NextResponse.json({ ...publicView(await getWaConfig(true)), templates });
    }

    case "templates": {
      try {
        return NextResponse.json({ templates: await fetchTemplates(cfg) });
      } catch (e) {
        return bad((e as Error).message, 502);
      }
    }

    case "template": {
      const name = clean(body.name);
      const language = clean(body.language);
      const params = Array.isArray(body.params) ? (body.params as string[]) : [];
      let list: TemplateInfo[];
      try { list = await fetchTemplates(cfg); } catch (e) { return bad((e as Error).message, 502); }
      const t = list.find((x) => x.name === name && x.language === language);
      if (!t) return bad("Template not found or not approved yet.");
      if (!t.supported) return bad(t.problem ?? "This template is not supported.");
      if (params.length !== t.variables.length) return bad(`This template has ${t.variables.length} variable(s); choose a value for each.`);
      if (!params.every((p) => (PARAM_FIELDS as readonly string[]).includes(p))) return bad("Unknown value selected.");
      await setSettings({
        [K.templateName]: t.name,
        [K.templateLang]: t.language,
        [K.templateCategory]: t.category,
        [K.params]: JSON.stringify(params as ParamField[]),
        [K.paramNames]: t.named ? JSON.stringify(t.variables) : null,
      });
      return NextResponse.json(publicView(await getWaConfig(true)));
    }

    case "test": {
      const phone = normalizePhone(body.phone);
      if (!phone) return bad("Enter a valid mobile number.");
      const r = readiness(cfg);
      if (!r.ready) return bad(r.reason!);
      const expiry = new Date();
      expiry.setUTCHours(0, 0, 0, 0);
      expiry.setUTCDate(expiry.getUTCDate() + 3);
      const values = templateValues(cfg, { vehicleNumber: "MH12AB1234", ownerName: "Test Customer", insurer: "Sample Insurance", policyNumber: "POL123456", expiryDate: expiry });
      const res = await sendTemplate(cfg, phone, values);
      if (!res.ok) return bad(`WhatsApp rejected the message: ${res.error}`, 502);
      return NextResponse.json({ ok: true, id: res.id, dryRun: cfg.dryRun, values });
    }

    case "options": {
      const patch: Record<string, string> = {};
      if (typeof body.dryRun === "boolean") patch[K.dryRun] = String(body.dryRun);
      if (body.sendRate !== undefined) {
        const n = Number(body.sendRate);
        if (!Number.isFinite(n) || n < 1 || n > 80) return bad("Speed must be 1–80 messages per second.");
        patch[K.sendRate] = String(Math.floor(n));
      }
      await setSettings(patch);
      return NextResponse.json(publicView(await getWaConfig(true)));
    }

    case "disconnect": {
      await setSettings({
        [K.token]: null, [K.phoneNumberId]: null, [K.wabaId]: null, [K.appSecret]: null, [K.account]: null,
        [K.templateName]: null, [K.templateLang]: null, [K.templateCategory]: null, [K.params]: null, [K.paramNames]: null,
      });
      return NextResponse.json(publicView(await getWaConfig(true)));
    }
  }
  return bad("Unknown action");
}
