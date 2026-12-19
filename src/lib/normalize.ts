// Shared by browser (upload preview) and server (re-validation). No server imports here.

export function normalizeVehicle(raw: unknown): string | null {
  const v = String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return v.length >= 4 && v.length <= 15 ? v : null;
}

/** Returns E.164 digits without "+", defaulting to India (91). */
export function normalizePhone(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  let d = String(raw).split(/[,/;]/)[0].replace(/\D/g, ""); // first number if several
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (d.length === 10) d = "91" + d;
  if (d.length < 11 || d.length > 15) return null;
  if (d.length === 12 && d.startsWith("91") && !/^91[6-9]/.test(d)) return null;
  return d;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function ymd(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null; // 31-Feb etc.
  return dt.toISOString().slice(0, 10);
}

/** Parses Indian-style dates (DD-MM-YYYY first), ISO, "12-Jan-2025", and Excel serials. */
export function parseDate(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const n = Math.floor(Number(s));
    if (n > 20000 && n < 80000) return new Date(Date.UTC(1899, 11, 30) + n * 86400000).toISOString().slice(0, 10);
  }
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/);
  if (m) return ymd(+m[3], +m[2], +m[1]);
  m = s.match(/^(\d{1,2})[-\s]([A-Za-z]{3})[A-Za-z]*[-\s,]+(\d{2,4})/);
  if (m && MONTHS[m[2].toLowerCase()]) return ymd(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
  return null;
}

export type ImportRow = {
  vehicleNumber: string;
  ownerName: string | null;
  phone: string | null;
  insurer: string | null;
  policyNumber: string | null;
  expiryDate: string | null; // YYYY-MM-DD
};

export function cleanText(v: unknown, max = 120): string | null {
  const s = String(v ?? "").trim().replace(/\s+/g, " ");
  return s ? s.slice(0, max) : null;
}
