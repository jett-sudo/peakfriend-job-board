import { z } from "zod";
import { parseMoney } from "@/lib/contracts/money";
import { STATES } from "@/lib/contracts/schemas";

export const TRADES = ["CCTV", "Intruder alarm", "Access control", "Intercom", "Cabling", "Networking", "Electrical"] as const;

const optionalText = (max = 4000) =>
  z.string().trim().max(max, `Keep this under ${max} characters`).optional().transform((v) => (v ? v : undefined));

const isoDate = (message: string) => z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, message);
const optionalDate = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine((v) => v === undefined || /^\d{4}-\d{2}-\d{2}$/.test(v), "Use a valid date");

const money = z
  .string()
  .optional()
  .transform((v, ctx) => {
    const p = parseMoney(v ?? "");
    if (!p.ok) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: p.error });
      return z.NEVER;
    }
    return p.value ?? undefined;
  });

const optionalInt = (min: number, max: number, message: string) =>
  z
    .union([z.string(), z.number()])
    .optional()
    .transform((v) => (v === undefined || String(v).trim() === "" ? undefined : Number(v)))
    .refine((v) => v === undefined || (Number.isInteger(v) && v >= min && v <= max), message);

const trades = z.array(z.enum(TRADES)).max(TRADES.length).default([]);

// ── Installer (contractor company) ─────────────────────────────────────────
export const contractorSchema = z.object({
  company_name: z.string().trim().min(1, "Enter the company name").max(200),
  contact_name: optionalText(200),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  phone: optionalText(50),
  abn: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v.replace(/\s/g, "") : undefined))
    .refine((v) => v === undefined || /^\d{11}$/.test(v), "ABN must be 11 digits"),
  licence_no: optionalText(100),
  trades,
});
export type ContractorPayload = z.output<typeof contractorSchema>;

// ── Work package (job listing) ─────────────────────────────────────────────
export const workPackageSchema = z
  .object({
    job_id: z.string().uuid("Choose a job"),
    title: z.string().trim().min(1, "Give the listing a title").max(200),
    brief: z.string().trim().min(1, "Describe the work installers will price").max(8000),
    suburb: optionalText(100),
    state: z.enum(STATES).default("VIC"),
    trades,
    site_visit: optionalText(1000),
    bids_due_on: isoDate("Choose a closing date"),
    start_from: optionalDate,
    finish_by: optionalDate,
  })
  .refine((v) => !v.start_from || !v.finish_by || v.finish_by >= v.start_from, {
    message: "Finish date can’t be before the start date",
    path: ["finish_by"],
  });
export type WorkPackagePayload = z.output<typeof workPackageSchema>;

// ── Bid ────────────────────────────────────────────────────────────────────
export const stageSchema = z.object({
  title: z.string().trim().min(1, "Name this stage").max(120),
  detail: optionalText(1000),
  days: z.coerce.number({ invalid_type_error: "Enter the days" }).int("Whole days only").min(1, "At least 1 day").max(365, "Keep a stage under a year"),
});

/** Lenient shape: anything may be blank while the bid is a draft. */
export const bidDraftSchema = z.object({
  inclusions: optionalText(),
  exclusions: optionalText(),
  assumptions: optionalText(),
  methodology: optionalText(),
  plan: z.array(stageSchema).max(30, "Keep the plan to 30 stages").default([]),
  crew_size: optionalInt(1, 200, "Enter a crew size between 1 and 200"),
  start_date: optionalDate,
  labour_ex_gst: money,
  materials_ex_gst: money,
  other_ex_gst: money,
  validity_days: optionalInt(1, 365, "Enter 1 to 365 days").transform((v) => v ?? 30),
});
export type BidPayload = z.output<typeof bidDraftSchema>;

/** Strict shape: what an installer must give before a bid can be submitted. */
export const bidSubmitSchema = bidDraftSchema.superRefine((v, ctx) => {
  const need = (path: string, message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
  if (!v.inclusions) need("inclusions", "Describe what your scope includes");
  if (!v.plan.length) need("plan", "Add at least one stage to your plan");
  if (!v.start_date) need("start_date", "Say when you can start");
  if (!v.crew_size) need("crew_size", "Say how many people will be on site");
  if (bidTotalCents(v) <= 0) need("labour_ex_gst", "Enter your price");
});

const cents = (v: string | number | null | undefined) => (v === null || v === undefined || v === "" ? 0 : Math.round(Number(v) * 100));

export function bidTotalCents(b: { labour_ex_gst?: string | number | null; materials_ex_gst?: string | number | null; other_ex_gst?: string | number | null }): number {
  return cents(b.labour_ex_gst) + cents(b.materials_ex_gst) + cents(b.other_ex_gst);
}

export const planDays = (plan: { days: number }[]) => plan.reduce((n, s) => n + (Number(s.days) || 0), 0);

/**
 * What the client pays for a bid: the installer's price plus the admin & project
 * management fee, shown as its own line. All amounts in cents, ex GST.
 */
export function clientPrice(bidTotal: string | number | null | undefined, feePct: string | number): { bid: number; fee: number; client: number } {
  const bid = cents(bidTotal);
  const fee = Math.round((bid * Math.round(Number(feePct) * 100)) / 10000);
  return { bid, fee, client: bid + fee };
}

export function flattenErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) out[issue.path.join(".")] ??= issue.message;
  return out;
}
