import { parseDate } from "./dates";
import { parseMoney } from "./money";
import { matchClient, normaliseAbn, normaliseName, type ExistingClient } from "./matching";

export const CONTRACT_STATUSES = ["draft", "active", "on_hold", "completed", "cancelled"] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];
export type StageTarget = ContractStatus | "skip";

export const FIELDS = {
  external_id: { label: "Record ID", hint: "Unique ID from the source system. Stops duplicates on re-import." },
  title: { label: "Contract title", required: true },
  client_name: { label: "Client (company) name", required: true },
  client_value_ex_gst: { label: "Value (ex GST)" },
  pipeline: { label: "Pipeline" },
  stage: { label: "Stage" },
  start_date: { label: "Start date" },
  target_date: { label: "Target / close date" },
  contact_name: { label: "Contact name" },
  client_email: { label: "Client email" },
  client_phone: { label: "Client phone" },
  client_abn: { label: "Client ABN" },
  notes: { label: "Notes" },
} as const satisfies Record<string, { label: string; required?: boolean; hint?: string }>;

export type FieldKey = keyof typeof FIELDS;
export type Mapping = Partial<Record<FieldKey, string | null>>;
export type StageMap = Record<string, StageTarget>;
export type RawRow = Record<string, unknown>;

/** Header aliases used when no template matches. */
const ALIASES: Record<FieldKey, string[]> = {
  external_id: ["record id", "deal id", "id", "contract id", "job number", "reference"],
  title: ["deal name", "contract", "contract name", "job", "job name", "title", "project"],
  client_name: ["associated company", "company", "company name", "client", "client name", "customer"],
  client_value_ex_gst: ["amount", "value", "contract value", "price", "total ex gst", "amount ex gst"],
  pipeline: ["pipeline"],
  stage: ["deal stage", "stage", "status"],
  start_date: ["create date", "start date", "start"],
  target_date: ["close date", "target date", "due date", "completion date", "end date"],
  contact_name: ["associated contact", "contact", "contact name"],
  client_email: ["email", "client email", "contact email"],
  client_phone: ["phone", "phone number", "mobile", "client phone"],
  client_abn: ["abn", "client abn"],
  notes: ["description", "deal description", "notes"],
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Suggest a column for each field: template aliases first, then built-in aliases. Each header is used once. */
export function autoMap(headers: string[], template?: Partial<Record<FieldKey, string[]>>): Mapping {
  const used = new Set<string>();
  const out: Mapping = {};
  const byNorm = new Map(headers.map((h) => [norm(h), h]));
  const pick = (cands: string[] | undefined) => {
    for (const c of cands ?? []) {
      const h = byNorm.get(norm(c));
      if (h && !used.has(h)) return h;
    }
    return null;
  };
  for (const key of Object.keys(FIELDS) as FieldKey[]) {
    const h = pick(template?.[key]) ?? pick(ALIASES[key]);
    if (h) { out[key] = h; used.add(h); }
  }
  return out;
}

const cell = (row: RawRow, header: string | null | undefined): string => {
  if (!header) return "";
  const v = row[header];
  return v === null || v === undefined ? "" : String(v).trim();
};

/** Key that identifies a row's stage for the stage map: "Pipeline › Stage", or just the stage. */
export function stageKey(row: RawRow, mapping: Mapping): string {
  const stage = cell(row, mapping.stage);
  const pipeline = cell(row, mapping.pipeline);
  if (!stage && !pipeline) return "";
  return pipeline ? `${pipeline} › ${stage || "(no stage)"}` : stage;
}

export function distinctStages(rows: RawRow[], mapping: Mapping): { key: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const k = stageKey(r, mapping);
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts].map(([key, count]) => ({ key, count })).sort((a, b) => a.key.localeCompare(b.key));
}

/** Default status for a stage label. Anything unrecognised is skipped, so nothing comes in by accident. */
export function suggestStatus(key: string): StageTarget {
  const k = key.toLowerCase();
  if (/acquisition/.test(k)) return "skip";
  if (/\b(lost|cancel+ed|cancel)\b/.test(k)) return "skip";
  if (/(won|payment received|complete(d)?\b(?! call)|paid)/.test(k)) return "completed";
  if (/(ongoing|in progress|schedule call|procurement|complete call|invoice sent|active)/.test(k)) return "active";
  if (/(awaiting deposit|deposit)/.test(k)) return "draft";
  if (/on hold/.test(k)) return "on_hold";
  return "skip";
}

export function suggestStageMap(rows: RawRow[], mapping: Mapping, saved: StageMap = {}): StageMap {
  const out: StageMap = {};
  for (const { key } of distinctStages(rows, mapping)) out[key] = saved[key] ?? suggestStatus(key);
  return out;
}

export type MappedRow = {
  external_id: string;
  title: string;
  status: ContractStatus;
  client_value_ex_gst: string | null;
  start_date: string | null;
  target_date: string | null;
  notes: string | null;
  contact_name: string | null;
  client: {
    match_id: string | null;
    match_by: "abn" | "email" | "name" | null;
    name: string;
    email: string | null;
    phone: string | null;
    abn: string | null;
    type: "commercial" | "residential";
  };
  stage_key: string;
};

export type RowResult = {
  row_no: number;
  mapped: MappedRow | null;
  errors: string[];
  action: "create" | "update" | "skip";
  skip_reason?: string;
};

export type MapContext = {
  mapping: Mapping;
  stageMap: StageMap;
  clients: ExistingClient[];
  existingExternalIds: Set<string>;
};

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function mapRow(raw: RawRow, rowNo: number, ctx: MapContext): RowResult {
  const { mapping } = ctx;
  const errors: string[] = [];
  const key = stageKey(raw, mapping);

  let status: ContractStatus = "active";
  if (mapping.stage || mapping.pipeline) {
    const target = key ? ctx.stageMap[key] : undefined;
    if (!target || target === "skip") {
      return { row_no: rowNo, mapped: null, errors: [], action: "skip", skip_reason: key ? `Stage “${key}” is skipped` : "No stage" };
    }
    status = target;
  }

  const title = cell(raw, mapping.title);
  if (!title) errors.push("Missing contract title");

  const contact = cell(raw, mapping.contact_name) || null;
  const clientName = cell(raw, mapping.client_name) || contact || "";
  if (!clientName) errors.push("Missing client name");

  const value = parseMoney(mapping.client_value_ex_gst ? raw[mapping.client_value_ex_gst] : null);
  if (!value.ok) errors.push(`Value: ${value.error}`);
  const start = parseDate(mapping.start_date ? raw[mapping.start_date] : null);
  if (!start.ok) errors.push(`Start date: ${start.error}`);
  const target = parseDate(mapping.target_date ? raw[mapping.target_date] : null);
  if (!target.ok) errors.push(`Target date: ${target.error}`);
  if (start.ok && target.ok && start.value && target.value && target.value < start.value) {
    errors.push("Target date is before the start date");
  }

  const emailRaw = cell(raw, mapping.client_email).toLowerCase();
  const email = emailRaw && EMAIL.test(emailRaw) ? emailRaw : null;
  if (emailRaw && !email) errors.push(`Email: “${emailRaw}” isn’t a valid email address`);
  const abnRaw = cell(raw, mapping.client_abn);
  const abn = normaliseAbn(abnRaw);
  if (abnRaw && !abn) errors.push(`ABN: “${abnRaw}” must be 11 digits`);

  const externalId =
    cell(raw, mapping.external_id) || `row:${normaliseName(clientName)}|${normaliseName(title)}`;

  const match = clientName ? matchClient({ name: clientName, abn, email }, ctx.clients) : null;

  const mapped: MappedRow = {
    external_id: externalId,
    title,
    status,
    client_value_ex_gst: value.ok ? value.value : null,
    start_date: start.ok ? start.value : null,
    target_date: target.ok ? target.value : null,
    notes: cell(raw, mapping.notes) || null,
    contact_name: contact,
    client: {
      match_id: match?.id ?? null,
      match_by: match?.by ?? null,
      name: clientName,
      email,
      phone: cell(raw, mapping.client_phone) || null,
      abn,
      type: cell(raw, mapping.client_name) ? "commercial" : "residential",
    },
    stage_key: key,
  };

  return {
    row_no: rowNo,
    mapped,
    errors,
    action: ctx.existingExternalIds.has(externalId) ? "update" : "create",
  };
}

/** Map every row, then flag repeated IDs within the file. */
export function mapRows(rows: RawRow[], ctx: MapContext): RowResult[] {
  const results = rows.map((r, i) => mapRow(r, i + 1, ctx));
  const seen = new Map<string, number>();
  for (const r of results) {
    if (!r.mapped || r.action === "skip") continue;
    const first = seen.get(r.mapped.external_id);
    if (first !== undefined) r.errors.push(`Same record ID as row ${first}`);
    else seen.set(r.mapped.external_id, r.row_no);
  }
  return results;
}

export function summarise(results: RowResult[]) {
  return {
    create: results.filter((r) => r.action === "create" && !r.errors.length).length,
    update: results.filter((r) => r.action === "update" && !r.errors.length).length,
    skip: results.filter((r) => r.action === "skip").length,
    error: results.filter((r) => r.action !== "skip" && r.errors.length).length,
    total: results.length,
  };
}

/** Required fields that have no column mapped. */
export function missingRequired(mapping: Mapping): FieldKey[] {
  return (Object.keys(FIELDS) as FieldKey[]).filter(
    (k) => "required" in FIELDS[k] && FIELDS[k].required && !mapping[k] && !(k === "client_name" && mapping.contact_name),
  );
}
