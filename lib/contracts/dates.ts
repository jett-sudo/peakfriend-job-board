import type { Parsed } from "./money";

const pad = (n: number) => String(n).padStart(2, "0");

function valid(y: number, m: number, d: number): boolean {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * Parse a date cell into ISO "YYYY-MM-DD".
 * Accepts ISO (2026-11-24, 2026-11-24T01:42:03Z), Australian day-first (24/11/2026, 24-11-26),
 * and Excel serial numbers. US month-first is never assumed.
 */
export function parseDate(input: unknown): Parsed<string | null> {
  if (input === null || input === undefined) return { ok: true, value: null };
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return { ok: false, error: "Invalid date" };
    return { ok: true, value: `${input.getUTCFullYear()}-${pad(input.getUTCMonth() + 1)}-${pad(input.getUTCDate())}` };
  }
  if (typeof input === "number") {
    // Excel serial date (days since 1899-12-30)
    if (input > 20000 && input < 80000) {
      const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(input) * 86400000);
      return parseDate(d);
    }
    return { ok: false, error: `“${input}” isn’t a date` };
  }
  const raw = String(input).trim();
  if (raw === "") return { ok: true, value: null };

  let m = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
  if (m) {
    const [y, mo, d] = [+m[1], +m[2], +m[3]];
    return valid(y, mo, d) ? { ok: true, value: `${y}-${pad(mo)}-${pad(d)}` } : { ok: false, error: `“${raw}” isn’t a real date` };
  }
  m = raw.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:\s.*)?$/);
  if (m) {
    const d = +m[1], mo = +m[2];
    let y = +m[3];
    if (m[3].length === 2) y += 2000;
    return valid(y, mo, d)
      ? { ok: true, value: `${y}-${pad(mo)}-${pad(d)}` }
      : { ok: false, error: `“${raw}” isn’t a real date. Dates are read day first (DD/MM/YYYY)` };
  }
  return { ok: false, error: `“${raw}” isn’t a date we can read. Use DD/MM/YYYY or YYYY-MM-DD` };
}
