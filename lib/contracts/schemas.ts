import { z } from "zod";
import { CONTRACT_STATUSES } from "./mapping";
import { parseMoney } from "./money";

const optionalText = z.string().trim().max(2000).optional().transform((v) => (v ? v : undefined));
const isoDate = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine((v) => v === undefined || /^\d{4}-\d{2}-\d{2}$/.test(v), "Use a valid date");

export const STATES = ["VIC", "NSW", "QLD", "SA", "WA", "TAS", "ACT", "NT"] as const;

export const newClientSchema = z.object({
  name: z.string().trim().min(1, "Enter the client’s name").max(200),
  type: z.enum(["commercial", "residential"]).default("commercial"),
  abn: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v.replace(/\s/g, "") : undefined))
    .refine((v) => v === undefined || /^\d{11}$/.test(v), "ABN must be 11 digits"),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => v === undefined || z.string().email().safeParse(v).success, "Enter a valid email"),
  phone: optionalText,
});

export const siteSchema = z.object({
  label: optionalText,
  street: z.string().trim().min(1, "Enter the street address"),
  suburb: z.string().trim().min(1, "Enter the suburb"),
  state: z.enum(STATES).default("VIC"),
  postcode: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => v === undefined || /^\d{4}$/.test(v), "Postcode is 4 digits"),
  access_notes: optionalText,
});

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

export const createContractSchema = z
  .object({
    client: z.union([z.object({ id: z.string().uuid() }), newClientSchema]),
    sites: z.array(z.union([z.object({ id: z.string().uuid() }), siteSchema])).max(50).default([]),
    contract: z.object({
      title: z.string().trim().min(1, "Give the contract a title").max(200),
      status: z.enum(CONTRACT_STATUSES).default("draft"),
      client_value_ex_gst: money,
      fee_pct: z.coerce.number().min(0, "Fee can’t be negative").max(100, "Fee can’t exceed 100%").default(15),
      start_date: isoDate,
      target_date: isoDate,
      notes: optionalText,
    }),
  })
  .refine(
    (v) => !v.contract.start_date || !v.contract.target_date || v.contract.target_date >= v.contract.start_date,
    { message: "Target date can’t be before the start date", path: ["contract", "target_date"] },
  );

export type CreateContractInput = z.input<typeof createContractSchema>;
export type CreateContractPayload = z.output<typeof createContractSchema>;
