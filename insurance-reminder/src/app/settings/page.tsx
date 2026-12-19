"use client";
import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2, Copy, Loader2, PlugZap, RefreshCw, Send, ShieldCheck, Unplug, Webhook, Clock, FlaskConical, AlertTriangle, Scale,
} from "lucide-react";
import { useHealth } from "@/components/Health";
import { api, fmtNum } from "@/lib/ui";

type Template = { name: string; language: string; category: string; body: string; variables: string[]; named: boolean; supported: boolean; problem?: string };
type View = {
  connected: boolean; tokenMasked: string | null; phoneNumberId: string | null; wabaId: string | null; appSecretSet: boolean;
  verifyToken: string; apiVersion: string;
  account: { displayPhoneNumber?: string; verifiedName?: string; qualityRating?: string } | null;
  template: { name: string; language: string; category: string | null; params: string[] } | null;
  dryRun: boolean; sendRate: number; ready: boolean; reason?: string; optedOut?: number; cronSecretRequired: boolean;
  templates?: Template[];
};

const FIELD_LABELS: Record<string, string> = {
  ownerName: "Owner name",
  vehicleNumber: "Vehicle number",
  expiryDate: "Expiry date",
  daysLeft: "Days left",
  insurer: "Insurance company",
  policyNumber: "Policy number",
};
const DEFAULT_ORDER = ["ownerName", "vehicleNumber", "expiryDate", "daysLeft", "insurer", "policyNumber"];

function CopyField({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div>
      <label className="label">{label}</label>
      <div className="flex gap-2">
        <input readOnly className="input font-mono text-xs" value={value} onFocus={(e) => e.target.select()} />
        <button type="button" className="btn-ghost shrink-0 px-3" aria-label={`Copy ${label}`}
          onClick={() => { navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); }}>
          {done ? <CheckCircle2 size={16} className="text-emerald-600" /> : <Copy size={16} />}
        </button>
      </div>
    </div>
  );
}

function Section({ icon: Icon, title, step, children, tone = "" }: { icon: typeof PlugZap; title: string; step?: number; children: React.ReactNode; tone?: string }) {
  return (
    <section className={`card p-5 md:p-6 ${tone}`}>
      <div className="mb-4 flex items-center gap-3">
        <div className="grid h-9 w-9 place-items-center rounded-md bg-brand-50 text-brand-600"><Icon size={18} /></div>
        <h2 className="font-semibold">{step ? <span className="text-stone-400">Step {step} · </span> : null}{title}</h2>
      </div>
      {children}
    </section>
  );
}

export default function SettingsPage() {
  const { refresh: refreshHealth } = useHealth();
  const [view, setView] = useState<View | null>(null);
  const [origin, setOrigin] = useState("");
  const [err, setErr] = useState("");

  // connect form
  const [token, setToken] = useState("");
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [wabaId, setWabaId] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [editing, setEditing] = useState(false);
  const [connecting, setConnecting] = useState(false);

  // template
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [loadingTpl, setLoadingTpl] = useState(false);
  const [selected, setSelected] = useState("");
  const [params, setParams] = useState<string[]>([]);
  const [savingTpl, setSavingTpl] = useState(false);

  // test
  const [testPhone, setTestPhone] = useState("");
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState("");

  const apply = useCallback((v: View) => {
    setView(v);
    setPhoneNumberId(v.phoneNumberId ?? "");
    setWabaId(v.wabaId ?? "");
    if (v.template) {
      setSelected(`${v.template.name}|${v.template.language}`);
      setParams(v.template.params);
    }
    refreshHealth();
  }, [refreshHealth]);

  const loadTemplates = useCallback(async () => {
    setLoadingTpl(true);
    try { setTemplates((await api<{ templates: Template[] }>("/api/settings", { method: "POST", body: JSON.stringify({ action: "templates" }) })).templates); }
    catch (e) { setErr((e as Error).message); }
    finally { setLoadingTpl(false); }
  }, []);

  useEffect(() => {
    setOrigin(window.location.origin);
    api<View>("/api/settings").then((v) => { apply(v); if (v.connected) loadTemplates(); }).catch((e) => setErr(e.message));
  }, [apply, loadTemplates]);

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setConnecting(true); setErr("");
    try {
      const v = await api<View>("/api/settings", {
        method: "POST",
        body: JSON.stringify({ action: "connect", token, phoneNumberId, wabaId, appSecret }),
      });
      apply(v); setTemplates(v.templates ?? []); setToken(""); setAppSecret(""); setEditing(false);
    } catch (e) { setErr((e as Error).message); }
    finally { setConnecting(false); }
  }

  async function disconnect() {
    if (!confirm("Disconnect WhatsApp? Saved token, IDs and template choice will be removed.")) return;
    apply(await api<View>("/api/settings", { method: "POST", body: JSON.stringify({ action: "disconnect" }) }));
    setTemplates(null); setSelected(""); setParams([]);
  }

  const tpl = templates?.find((t) => `${t.name}|${t.language}` === selected) ?? null;
  function chooseTemplate(key: string) {
    setSelected(key);
    const t = templates?.find((x) => `${x.name}|${x.language}` === key);
    setParams(t ? t.variables.map((_, i) => DEFAULT_ORDER[i] ?? "ownerName") : []);
  }

  async function saveTemplate() {
    if (!tpl) return;
    setSavingTpl(true); setErr("");
    try { apply(await api<View>("/api/settings", { method: "POST", body: JSON.stringify({ action: "template", name: tpl.name, language: tpl.language, params }) })); }
    catch (e) { setErr((e as Error).message); }
    finally { setSavingTpl(false); }
  }

  async function sendTest() {
    setTesting(true); setTestMsg(""); setErr("");
    try {
      const r = await api<{ dryRun: boolean; values: string[] }>("/api/settings", { method: "POST", body: JSON.stringify({ action: "test", phone: testPhone }) });
      setTestMsg(r.dryRun ? "Test mode is on, so nothing was really sent. Turn test mode off below to send for real." : `Sent! Check WhatsApp on ${testPhone}. Values used: ${r.values.join(" · ")}`);
    } catch (e) { setErr((e as Error).message); }
    finally { setTesting(false); }
  }

  async function setOption(patch: { dryRun?: boolean; sendRate?: number }) {
    try { apply(await api<View>("/api/settings", { method: "POST", body: JSON.stringify({ action: "options", ...patch }) })); }
    catch (e) { setErr((e as Error).message); }
  }

  if (!view) {
    return <div className="flex justify-center p-10">{err ? <p className="text-sm text-rose-600">{err}</p> : <Loader2 className="animate-spin text-stone-400" />}</div>;
  }

  const showForm = !view.connected || editing;
  const renderBody = (t: Template) =>
    t.body.split(/(\{\{\s*[A-Za-z0-9_]+\s*\}\})/g).map((part, i) => {
      const m = part.match(/^\{\{\s*([A-Za-z0-9_]+)\s*\}\}$/);
      if (!m) return <span key={i}>{part}</span>;
      const idx = t.variables.indexOf(m[1]);
      return <span key={i} className="rounded bg-brand-100 px-1 font-semibold text-brand-700">{params[idx] ? FIELD_LABELS[params[idx]] : part}</span>;
    });

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm font-medium text-stone-500">Settings</p>
        <h1 className="text-xl font-bold md:text-2xl">Connect WhatsApp</h1>
        <p className="mt-1 text-sm text-stone-500">Enter your own WhatsApp Business (Meta Cloud API) details. Nothing needs to be set in Vercel.</p>
      </div>

      <div className={`card flex items-center gap-3 p-4 text-sm ${view.ready ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
        {view.ready ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
        <span>{view.ready ? (view.dryRun ? "Ready (test mode: messages are simulated)." : "Ready to send WhatsApp reminders.") : view.reason}</span>
      </div>

      {err && (
        <div className="card flex items-start gap-3 border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <AlertTriangle size={18} className="shrink-0" /><span className="break-words">{err}</span>
        </div>
      )}

      {/* Step 1: connect */}
      <Section icon={PlugZap} title="WhatsApp Business account" step={1}>
        {view.connected && !editing && (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">Connected</span>
                {view.account?.qualityRating && (
                  <span className={`rounded px-2.5 py-0.5 text-xs font-semibold ${view.account.qualityRating === "GREEN" ? "bg-emerald-100 text-emerald-700" : view.account.qualityRating === "YELLOW" ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-700"}`}>
                    Quality: {view.account.qualityRating}
                  </span>
                )}
              </div>
              <div className="mt-2 text-lg font-bold">{view.account?.verifiedName ?? "WhatsApp number"}</div>
              <div className="text-sm text-stone-500">{view.account?.displayPhoneNumber} · token {view.tokenMasked}</div>
            </div>
            <div className="flex gap-2">
              <button className="btn-ghost" onClick={() => setEditing(true)}><RefreshCw size={16} /> Change</button>
              <button className="btn-danger" onClick={disconnect}><Unplug size={16} /> Disconnect</button>
            </div>
          </div>
        )}

        {showForm && (
          <form onSubmit={connect} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="label" htmlFor="tok">Access token</label>
                <input id="tok" type="password" autoComplete="off" className="input font-mono"
                  placeholder={view.tokenMasked ? `Saved (${view.tokenMasked}). Leave empty to keep it` : "EAAG…"}
                  value={token} onChange={(e) => setToken(e.target.value)} />
                <p className="mt-1 text-xs text-stone-500">Use a <b>permanent System User token</b> (Meta Business Settings → System users → Generate token, with whatsapp_business_messaging and whatsapp_business_management). The temporary token on the API Setup page expires in 24 hours.</p>
              </div>
              <div>
                <label className="label" htmlFor="pnid">Phone Number ID</label>
                <input id="pnid" inputMode="numeric" className="input font-mono" placeholder="e.g. 106540352242922" value={phoneNumberId} onChange={(e) => setPhoneNumberId(e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="waba">WhatsApp Business Account ID</label>
                <input id="waba" inputMode="numeric" className="input font-mono" placeholder="e.g. 102290129340398" value={wabaId} onChange={(e) => setWabaId(e.target.value)} />
              </div>
              <div className="sm:col-span-2">
                <label className="label" htmlFor="sec">App secret <span className="normal-case text-stone-400">(recommended)</span></label>
                <input id="sec" type="password" autoComplete="off" className="input font-mono"
                  placeholder={view.appSecretSet ? "Saved. Leave empty to keep it" : "Meta app → App settings → Basic → App secret"}
                  value={appSecret} onChange={(e) => setAppSecret(e.target.value)} />
                <p className="mt-1 text-xs text-stone-500">Used to check that delivery reports really come from Meta.</p>
              </div>
            </div>
            <p className="text-xs text-stone-500">Find both IDs in <b>developers.facebook.com → your app → WhatsApp → API Setup</b>.</p>
            <div className="flex gap-2">
              <button className="btn-primary" disabled={connecting || !phoneNumberId || !wabaId || (!token && !view.tokenMasked)}>
                {connecting ? <Loader2 size={16} className="animate-spin" /> : <PlugZap size={16} />} Connect
              </button>
              {editing && <button type="button" className="btn-ghost" onClick={() => setEditing(false)}>Cancel</button>}
            </div>
          </form>
        )}
      </Section>

      {/* Step 2: template */}
      <Section icon={Send} title="Message template" step={2}>
        {!view.connected ? (
          <p className="text-sm text-stone-500">Connect your account first.</p>
        ) : (
          <div className="space-y-4">
            <div className="flex gap-2">
              <select className="input" value={selected} onChange={(e) => chooseTemplate(e.target.value)} disabled={!templates}>
                <option value="">{templates ? (templates.length ? "Choose an approved template" : "No approved templates found") : "Loading templates…"}</option>
                {templates?.map((t) => (
                  <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>
                    {t.name} · {t.language} · {t.category}{t.supported ? "" : " (not supported)"}
                  </option>
                ))}
              </select>
              <button className="btn-ghost shrink-0 px-3" onClick={loadTemplates} aria-label="Reload templates" disabled={loadingTpl}>
                {loadingTpl ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
              </button>
            </div>
            {templates && templates.length === 0 && (
              <p className="text-sm text-stone-500">Create one in Meta Business Manager → WhatsApp Manager → Message templates (category <b>Utility</b>), wait for approval, then press reload.</p>
            )}

            {tpl && (
              <>
                <div className="rounded-md bg-[#e7f6e7] p-4 text-sm leading-relaxed text-stone-800 whitespace-pre-wrap">{renderBody(tpl)}</div>
                {tpl.category === "MARKETING" && (
                  <p className="flex gap-2 text-sm text-amber-700"><AlertTriangle size={16} className="mt-0.5 shrink-0" />This is a Marketing template. Meta charges about 6× more per message than Utility in India.</p>
                )}
                {!tpl.supported ? (
                  <p className="flex gap-2 text-sm text-rose-700"><AlertTriangle size={16} className="mt-0.5 shrink-0" />{tpl.problem}</p>
                ) : (
                  <>
                    {tpl.variables.length > 0 && (
                      <div className="grid gap-3 sm:grid-cols-2">
                        {tpl.variables.map((v, i) => (
                          <div key={v}>
                            <label className="label">{`{{${v}}}`} is filled with</label>
                            <select className="input" value={params[i] ?? ""} onChange={(e) => setParams(params.map((p, j) => (j === i ? e.target.value : p)))}>
                              {Object.entries(FIELD_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                            </select>
                          </div>
                        ))}
                      </div>
                    )}
                    <button className="btn-primary" disabled={savingTpl} onClick={saveTemplate}>
                      {savingTpl && <Loader2 size={16} className="animate-spin" />} Use this template
                    </button>
                    {view.template && view.template.name === tpl.name && view.template.language === tpl.language && (
                      <span className="ml-3 text-sm text-emerald-700">✓ In use</span>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        )}
      </Section>

      {/* Step 3: webhook */}
      <Section icon={Webhook} title="Delivery reports (webhook)" step={3}>
        <p className="mb-4 text-sm text-stone-500">
          In <b>developers.facebook.com → your app → WhatsApp → Configuration → Webhook</b>, click Edit, paste these two values, Verify and save, then subscribe to the <b>messages</b> field.
          This lets the app show delivered and read ticks, find numbers that aren&apos;t on WhatsApp, and stop messaging customers who reply STOP.
        </p>
        <div className="grid gap-4">
          <CopyField label="Callback URL" value={`${origin}/api/webhooks/whatsapp`} />
          <CopyField label="Verify token" value={view.verifyToken} />
        </div>
        {!view.appSecretSet && view.connected && (
          <p className="mt-3 flex gap-2 text-xs text-amber-700"><AlertTriangle size={14} className="mt-0.5 shrink-0" />Add your App secret in step 1 so fake delivery reports are rejected.</p>
        )}
      </Section>

      {/* Step 4: test */}
      <Section icon={FlaskConical} title="Send a test message" step={4}>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input className="input" inputMode="tel" placeholder="Your WhatsApp number, e.g. 98765 43210" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} />
          <button className="btn-success shrink-0" disabled={testing || !testPhone || !view.ready} onClick={sendTest}>
            {testing ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Send test
          </button>
        </div>
        {testMsg && <p className="mt-3 text-sm text-emerald-700">{testMsg}</p>}
      </Section>

      {/* Options */}
      <Section icon={Clock} title="Sending">
        <div className="space-y-5">
          <label className="flex cursor-pointer items-start justify-between gap-4">
            <span>
              <span className="block text-sm font-semibold">Test mode</span>
              <span className="block text-sm text-stone-500">Simulate sending without contacting WhatsApp. Good for trying the app with your real list.</span>
            </span>
            <input type="checkbox" className="mt-1 h-5 w-5 accent-brand-500" checked={view.dryRun} onChange={(e) => setOption({ dryRun: e.target.checked })} />
          </label>
          <div className="flex items-center justify-between gap-4">
            <span>
              <span className="block text-sm font-semibold">Speed</span>
              <span className="block text-sm text-stone-500">Messages per second. Meta allows up to 80 for most numbers.</span>
            </span>
            <select className="input w-28" value={view.sendRate} onChange={(e) => setOption({ sendRate: Number(e.target.value) })}>
              {[5, 10, 20, 40, 80].map((n) => <option key={n} value={n}>{n}/sec</option>)}
            </select>
          </div>
          <div className="rounded-md bg-stone-50 p-4 text-sm text-stone-600">
            <div className="mb-1 font-semibold text-stone-800">Automatic sending</div>
            Queued reminders are sent: (1) while the <b>Send now</b> button runs on the Reminders page, and (2) once a day around 9–10 AM by Vercel&apos;s built-in scheduler (about 4,000 per run).
            To send automatically all day, create a free job at <b>cron-job.org</b> that opens this URL every minute:
            <div className="mt-3"><CopyField label="Auto-send URL" value={`${origin}/api/cron/process?budgetMs=25000`} /></div>
            {view.cronSecretRequired && <p className="mt-2 text-xs text-amber-700">CRON_SECRET is set in Vercel, so add the header <code>Authorization: Bearer &lt;CRON_SECRET&gt;</code> to that job.</p>}
          </div>
        </div>
      </Section>

      {/* Compliance */}
      <Section icon={Scale} title="Before you send: legal checklist" tone="border-stone-200">
        <ul className="space-y-2 text-sm text-stone-600">
          <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-brand-600" />
            <span><b>IRDAI licence:</b> asking people to renew or buy insurance counts as soliciting insurance. Send these reminders only as (or on behalf of) an IRDAI-licensed insurer, agent, POSP, broker or corporate agent, and only to your own customers.</span></li>
          <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-brand-600" />
            <span><b>WhatsApp opt-in:</b> WhatsApp only allows messages to people who agreed to hear from your business on WhatsApp. Collect that consent (form, policy proposal, or a WhatsApp chat).</span></li>
          <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-brand-600" />
            <span><b>Opt-out:</b> end your template with &quot;Reply STOP to stop reminders&quot;. Replies of STOP are honoured automatically{typeof view.optedOut === "number" ? ` (${fmtNum(view.optedOut)} opted out so far)` : ""}.</span></li>
          <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-brand-600" />
            <span><b>Data source:</b> use only your own customer records. Bought or scraped vehicle-owner lists (for example from VAHAN) are not a lawful source.</span></li>
        </ul>
      </Section>
    </div>
  );
}
