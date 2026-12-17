import type { ContractStatus } from "@/lib/db/rows";

const aud = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });

const audCents = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", minimumFractionDigits: 2 });

/** Whole dollars read cleaner; cents are shown only when there are some. */
export const moneyCents = (c: number) => (c % 100 === 0 ? aud : audCents).format(c / 100);

export const money = (v: string | number | null | undefined) =>
  v === null || v === undefined || v === "" ? "—" : moneyCents(Math.round(Number(v) * 100));

export const date = (iso: string | null | undefined) => {
  if (!iso) return "—";
  // Timestamps are stored in UTC; show the day it was in Melbourne.
  const local = iso.length > 10 ? new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Melbourne" }).format(new Date(iso)) : iso;
  const [y, m, d] = local.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
};

export const STATUS_LABEL: Record<ContractStatus, string> = {
  draft: "Draft",
  active: "Active",
  on_hold: "On hold",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const STATUS_CLASS: Record<ContractStatus, string> = {
  draft: "bg-gray-100 text-gray-700",
  active: "bg-brand-soft text-brand",
  on_hold: "bg-amber-50 text-warn",
  completed: "bg-green-50 text-ok",
  cancelled: "bg-red-50 text-bad",
};



export type Tone = "neutral" | "brand" | "ok" | "warn" | "bad";
export const TONE_CLASS: Record<Tone, string> = {
  neutral: "bg-gray-100 text-gray-700",
  brand: "bg-brand-soft text-brand",
  ok: "bg-green-50 text-ok",
  warn: "bg-amber-50 text-warn",
  bad: "bg-red-50 text-bad",
};

export const PACKAGE_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "neutral" },
  open: { label: "Open for bids", tone: "brand" },
  closed: { label: "Closed", tone: "warn" },
  awarded: { label: "Awarded", tone: "ok" },
  cancelled: { label: "Cancelled", tone: "bad" },
};

export const BID_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "neutral" },
  submitted: { label: "Submitted", tone: "brand" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
  awarded: { label: "Awarded", tone: "ok" },
  declined: { label: "Not this time", tone: "warn" },
};

export const INSTALLER_STATUS: Record<string, { label: string; tone: Tone }> = {
  invited: { label: "Invited", tone: "warn" },
  active: { label: "Active", tone: "ok" },
  suspended: { label: "Suspended", tone: "bad" },
};

/** Days until bids close (5pm Melbourne on the closing date). Negative once closed. */
export function daysLeft(dueOn: string, now = new Date()): number {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Melbourne" }).format(now);
  const ms = Date.parse(`${dueOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`);
  const days = Math.round(ms / 86400000);
  if (days !== 0) return days;
  const hour = Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Melbourne", hour: "numeric", hour12: false }).format(now));
  return hour >= 17 ? -1 : 0;
}

export function closesLabel(dueOn: string, now = new Date()): string {
  const d = daysLeft(dueOn, now);
  if (d < 0) return "Bidding closed";
  if (d === 0) return "Closes 5pm today";
  if (d === 1) return "Closes 5pm tomorrow";
  return `Closes in ${d} days`;
}
