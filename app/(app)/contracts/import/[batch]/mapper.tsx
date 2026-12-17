"use client";

import { useActionState, useMemo, useState } from "react";
import {
  FIELDS, autoMap, distinctStages, mapRows, missingRequired, suggestStageMap, suggestStatus, summarise,
  type FieldKey, type Mapping, type RawRow, type StageMap, type StageTarget,
} from "@/lib/contracts/mapping";
import type { ExistingClient } from "@/lib/contracts/matching";
import { money } from "@/lib/ui/format";
import { commitImport, type CommitState } from "../actions";

type Template = { id: string; name: string; mapping: Partial<Record<FieldKey, string[]>>; stage_map: Record<string, string> };

const TARGET_LABEL: Record<StageTarget, string> = {
  skip: "Don’t import", draft: "Draft (awaiting deposit)", active: "Active", on_hold: "On hold",
  completed: "Completed", cancelled: "Cancelled",
};
const ACTION_CLASS = { create: "bg-brand-soft text-brand", update: "bg-amber-50 text-warn", skip: "bg-gray-100 text-muted", error: "bg-red-50 text-bad" };
const ACTION_LABEL = { create: "New", update: "Update", skip: "Skip", error: "Error" };

function detectTemplate(headers: string[], templates: Template[]) {
  let best: { t: Template; hits: number } | null = null;
  for (const t of templates) {
    const aliases = Object.values(t.mapping).flat().map((a) => a.toLowerCase());
    const hits = headers.filter((h) => aliases.includes(h.toLowerCase())).length;
    if (hits >= 3 && (!best || hits > best.hits)) best = { t, hits };
  }
  return best?.t ?? null;
}

export function ImportMapper(props: {
  batchId: string; headers: string[]; rows: RawRow[]; clients: ExistingClient[];
  templates: Template[]; existingIds: Record<string, string[]>;
}) {
  const { batchId, headers, rows, clients, templates, existingIds } = props;
  const template = useMemo(() => detectTemplate(headers, templates), [headers, templates]);
  const isHubSpot = !!template && /hubspot/i.test(template.name);
  const externalSource = isHubSpot ? "hubspot" : "csv";

  const [mapping, setMapping] = useState<Mapping>(() => autoMap(headers, template?.mapping));
  const [stageMap, setStageMap] = useState<StageMap>(() => suggestStageMap(rows, autoMap(headers, template?.mapping)));
  const [filter, setFilter] = useState<"all" | "create" | "update" | "skip" | "error">("all");
  const [state, action, pending] = useActionState<CommitState, FormData>(commitImport, {});

  const stages = useMemo(() => distinctStages(rows, mapping), [rows, mapping]);
  // Keep the stage map in step with the mapped columns.
  const effectiveStageMap = useMemo(() => {
    const out: StageMap = {};
    for (const { key } of stages) out[key] = stageMap[key] ?? suggestStatus(key);
    return out;
  }, [stages, stageMap]);

  const results = useMemo(
    () => mapRows(rows, {
      mapping, stageMap: effectiveStageMap, clients,
      existingExternalIds: new Set(existingIds[externalSource] ?? []),
    }),
    [rows, mapping, effectiveStageMap, clients, existingIds, externalSource],
  );
  const summary = summarise(results);
  const missing = missingRequired(mapping);
  const kind = (r: (typeof results)[number]) => (r.action !== "skip" && r.errors.length ? "error" : r.action);
  const shown = results.filter((r) => filter === "all" || kind(r) === filter).slice(0, 300);
  const toImport = summary.create + summary.update;

  return (
    <div className="flex flex-col gap-6">
      {template && (
        <p className="rounded-lg bg-brand-soft px-4 py-3 text-sm">
          Recognised as a <strong>{template.name}</strong>. Columns are matched for you; check them below.
        </p>
      )}

      <section className="card flex flex-col gap-4 p-6">
        <h2 className="font-semibold">1. Match columns</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(Object.keys(FIELDS) as FieldKey[]).map((key) => {
            const f = FIELDS[key];
            const required = "required" in f && f.required;
            return (
              <label key={key} className="field">
                <span>
                  {f.label} {required ? <small className="text-bad">required</small> : <small className="font-normal text-muted">optional</small>}
                </span>
                <select className="input" id={`map-${key}`} value={mapping[key] ?? ""}
                  onChange={(e) => setMapping({ ...mapping, [key]: e.target.value || null })}>
                  <option value="">— Not in this file —</option>
                  {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
                {"hint" in f && <small className="text-muted">{f.hint}</small>}
              </label>
            );
          })}
        </div>
        {missing.length > 0 && (
          <p className="error">Match a column for: {missing.map((k) => FIELDS[k].label).join(", ")}.</p>
        )}
      </section>

      {stages.length > 0 && (
        <section className="card flex flex-col gap-4 p-6">
          <div>
            <h2 className="font-semibold">2. Choose which stages to import</h2>
            <p className="text-sm text-muted">Anything set to “Don’t import” is left out. Unrecognised stages start as “Don’t import”.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-line">
                {stages.map(({ key, count }) => (
                  <tr key={key}>
                    <td className="py-2 pr-4">{key}</td>
                    <td className="py-2 pr-4 tabular-nums text-muted">{count} {count === 1 ? "row" : "rows"}</td>
                    <td className="py-2">
                      <select className="input min-w-52" aria-label={`Status for ${key}`} value={effectiveStageMap[key]}
                        onChange={(e) => setStageMap({ ...effectiveStageMap, [key]: e.target.value as StageTarget })}>
                        {(Object.keys(TARGET_LABEL) as StageTarget[]).map((t) => <option key={t} value={t}>{TARGET_LABEL[t]}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">{stages.length ? "3" : "2"}. Preview</h2>
          <div className="flex flex-wrap gap-2 text-xs" role="group" aria-label="Filter rows">
            {(["all", "create", "update", "skip", "error"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
                className={`rounded-full border px-3 py-1 ${filter === k ? "border-ink bg-ink text-white" : "border-line bg-white"}`}>
                {k === "all" ? `All ${summary.total}` : `${ACTION_LABEL[k]} ${k === "error" ? summary.error : summary[k]}`}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="py-2 pr-3 font-medium">Row</th>
                <th className="py-2 pr-3 font-medium">Result</th>
                <th className="py-2 pr-3 font-medium">Contract</th>
                <th className="py-2 pr-3 font-medium">Client</th>
                <th className="py-2 pr-3 text-right font-medium">Value</th>
                <th className="py-2 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map((r) => {
                const k = kind(r);
                return (
                  <tr key={r.row_no} className="align-top">
                    <td className="py-2 pr-3 tabular-nums text-muted">{r.row_no}</td>
                    <td className="py-2 pr-3"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ACTION_CLASS[k]}`}>{ACTION_LABEL[k]}</span></td>
                    <td className="py-2 pr-3">{r.mapped?.title || <span className="text-muted">—</span>}</td>
                    <td className="py-2 pr-3">
                      {r.mapped?.client.name || "—"}
                      {r.mapped?.client.match_id && <span className="block text-xs text-muted">Existing client (same {r.mapped.client.match_by})</span>}
                      {r.mapped && !r.mapped.client.match_id && r.mapped.client.name && <span className="block text-xs text-muted">New client</span>}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{money(r.mapped?.client_value_ex_gst)}</td>
                    <td className="py-2 text-xs">
                      {r.errors.length ? <span className="text-bad">{r.errors.join(" · ")}</span> : r.skip_reason ? <span className="text-muted">{r.skip_reason}</span> : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {results.filter((r) => filter === "all" || kind(r) === filter).length > shown.length && (
            <p className="pt-3 text-xs text-muted">Showing the first 300 rows.</p>
          )}
        </div>
      </section>

      <form action={action} className="flex flex-col gap-3">
        <input type="hidden" name="batch_id" value={batchId} />
        <input type="hidden" name="mapping" value={JSON.stringify(mapping)} />
        <input type="hidden" name="stage_map" value={JSON.stringify(effectiveStageMap)} />
        <input type="hidden" name="external_source" value={externalSource} />
        <input type="hidden" name="expected" value={JSON.stringify(summary)} />
        {summary.error > 0 && (
          <p className="text-sm text-warn">{summary.error} {summary.error === 1 ? "row has" : "rows have"} errors and will be left out. Fix them in the file and import again to bring them in.</p>
        )}
        {state.error && <p className="error text-sm" role="alert">{state.error}</p>}
        <button className="btn-primary self-start" disabled={pending || missing.length > 0 || toImport === 0}>
          {pending ? "Importing…" : `Import ${toImport} ${toImport === 1 ? "contract" : "contracts"}`}
        </button>
        <p className="text-xs text-muted">{summary.create} new, {summary.update} updated. All rows are saved together; if anything fails, nothing is saved.</p>
      </form>
    </div>
  );
}
