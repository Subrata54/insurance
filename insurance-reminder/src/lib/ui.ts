export const BUCKET_META: Record<string, { label: string; short: string; tone: string; dot: string; hint: string }> = {
  all:         { label: "All vehicles",        short: "All",          tone: "bg-stone-100 text-stone-700",   dot: "bg-stone-400",   hint: "Everything uploaded" },
  expired:     { label: "Expired",             short: "Expired",      tone: "bg-rose-100 text-rose-700",     dot: "bg-rose-500",    hint: "Policy already lapsed" },
  urgent:      { label: "Expiring very soon",  short: "Urgent",       tone: "bg-orange-100 text-orange-700", dot: "bg-orange-500",  hint: "Within the next few days" },
  soon:        { label: "Expiring this month", short: "≤ 30 days",    tone: "bg-amber-100 text-amber-800",   dot: "bg-amber-400",   hint: "Up to 30 days left" },
  active:      { label: "Active",              short: "Active",       tone: "bg-emerald-100 text-emerald-700", dot: "bg-emerald-500", hint: "More than 30 days left" },
  unknown:     { label: "No expiry date",      short: "No date",      tone: "bg-stone-100 text-stone-600",   dot: "bg-stone-300",   hint: "Needs data" },
  no_whatsapp: { label: "Not on WhatsApp",     short: "No WhatsApp",  tone: "bg-violet-100 text-violet-700", dot: "bg-violet-500",  hint: "Call or SMS these" },
};

export const MSG_META: Record<string, { label: string; color: string }> = {
  QUEUED: { label: "Queued", color: "bg-stone-300" },
  SENDING: { label: "Sending", color: "bg-sky-400" },
  RETRY: { label: "Retrying", color: "bg-amber-400" },
  SENT: { label: "Sent", color: "bg-blue-500" },
  DELIVERED: { label: "Delivered", color: "bg-emerald-500" },
  READ: { label: "Read", color: "bg-emerald-700" },
  FAILED: { label: "Failed", color: "bg-rose-500" },
  CANCELLED: { label: "Cancelled", color: "bg-stone-200" },
};

export const fmtNum = (n: number | undefined | null) => (n ?? 0).toLocaleString("en-IN");

export function daysLabel(d: number | null | undefined) {
  if (d === null || d === undefined) return "No date";
  if (d < 0) return `Expired ${Math.abs(d)}d ago`;
  if (d === 0) return "Expires today";
  if (d === 1) return "Tomorrow";
  return `${d} days left`;
}

export function daysTone(d: number | null | undefined, urgent = 4) {
  if (d === null || d === undefined) return "bg-stone-100 text-stone-600";
  if (d < 0) return "bg-rose-100 text-rose-700";
  if (d <= urgent) return "bg-orange-100 text-orange-700";
  if (d <= 30) return "bg-amber-100 text-amber-800";
  return "bg-emerald-100 text-emerald-700";
}

export async function api<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as { error?: string }).error || `Request failed (${res.status})`);
  return json as T;
}
