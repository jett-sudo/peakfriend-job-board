/** Parse an AUD amount from a spreadsheet cell. Returns cents-safe string ("30000.00") or an error. */
export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

export function parseMoney(input: unknown): Parsed<string | null> {
  if (input === null || input === undefined) return { ok: true, value: null };
  if (typeof input === "number") {
    if (!Number.isFinite(input) || input < 0) return { ok: false, error: `“${input}” isn’t a valid amount` };
    return { ok: true, value: input.toFixed(2) };
  }
  const raw = String(input).trim();
  if (raw === "") return { ok: true, value: null };
  // Strip currency labels, $ and thousands separators. Anything else (k, m, ranges) is rejected.
  const cleaned = raw.replace(/^(AUD|A\$|\$)\s*/i, "").replace(/\s*(AUD)$/i, "").replace(/,/g, "").replace(/\s+/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return { ok: false, error: `“${raw}” isn’t a plain amount. Use a number like 30000 or $30,000.00` };
  }
  const [whole, frac = ""] = cleaned.split(".");
  if (whole.replace(/^0+/, "").length > 10) return { ok: false, error: `“${raw}” is too large` };
  return { ok: true, value: `${BigInt(whole).toString()}.${frac.padEnd(2, "0")}` };
}
