"use client";

import { useActionState, useState } from "react";
import type { BidRow } from "@/lib/db/rows";
import { bidTotalCents, planDays } from "@/lib/bids/schemas";
import { parseMoney } from "@/lib/contracts/money";
import { moneyCents } from "@/lib/ui/format";
import { saveBid, type BidState } from "../../actions";

type Stage = { title: string; detail: string; days: string };
const blankStage = (): Stage => ({ title: "", detail: "", days: "" });
const str = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v));
const amount = (v: string) => { const p = parseMoney(v); return p.ok ? p.value : null; };

export function BidForm({ packageId, bid, startFrom }: { packageId: string; bid: BidRow | null; startFrom: string | null }) {
  const [state, action, pending] = useActionState<BidState, FormData>(saveBid, {});
  const err = (k: string) => state.errors?.[k];

  const [v, setV] = useState({
    inclusions: bid?.inclusions ?? "",
    exclusions: bid?.exclusions ?? "",
    assumptions: bid?.assumptions ?? "",
    methodology: bid?.methodology ?? "",
    crew_size: bid?.crew_size ? String(bid.crew_size) : "",
    start_date: bid?.start_date ?? "",
    labour_ex_gst: str(bid?.labour_ex_gst),
    materials_ex_gst: str(bid?.materials_ex_gst),
    other_ex_gst: str(bid?.other_ex_gst),
    validity_days: String(bid?.validity_days ?? 30),
  });
  const [plan, setPlan] = useState<Stage[]>(
    bid?.plan?.length ? bid.plan.map((s) => ({ title: s.title, detail: s.detail ?? "", days: String(s.days) })) : [blankStage()],
  );
  const set = (patch: Partial<typeof v>) => setV((cur) => ({ ...cur, ...patch }));
  const setStage = (i: number, patch: Partial<Stage>) => setPlan((list) => list.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  // Blank rows are dropped so an untouched stage never blocks a draft.
  const filled = plan.filter((s) => s.title.trim() || s.days.trim() || s.detail.trim());
  const payload = JSON.stringify({ ...v, plan: filled });
  const total = bidTotalCents({ labour_ex_gst: amount(v.labour_ex_gst), materials_ex_gst: amount(v.materials_ex_gst), other_ex_gst: amount(v.other_ex_gst) });
  const days = planDays(filled.map((s) => ({ days: Number(s.days) })));
  const submitted = bid?.status === "submitted";
  // Errors are keyed by position in the filtered list the server saw.
  const stageErr = (i: number, field: string) => { const at = filled.indexOf(plan[i]); return at >= 0 ? err(`plan.${at}.${field}`) : undefined; };

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="package_id" value={packageId} />
      <input type="hidden" name="payload" value={payload} />

      <div>
        <h2 className="text-lg font-semibold">{submitted ? "Update your bid" : "Your bid"}</h2>
        <p className="text-sm text-muted">Three parts: what you’ll do, how you’ll do it, and your price. Save a draft and come back any time before bidding closes.</p>
      </div>

      <section className="card flex flex-col gap-4 p-5 sm:p-6">
        <h3 className="font-semibold">1. Your scope</h3>
        <label className="field">
          <span>What’s included</span>
          <textarea className="input min-h-28" id="inclusions" value={v.inclusions} onChange={(e) => set({ inclusions: e.target.value })}
            placeholder="Supply, install, cabling, programming, commissioning, handover…" />
          {err("inclusions") && <span className="error">{err("inclusions")}</span>}
        </label>
        <label className="field">
          <span>What’s not included <small className="font-normal text-muted">(optional)</small></span>
          <textarea className="input min-h-20" id="exclusions" value={v.exclusions} onChange={(e) => set({ exclusions: e.target.value })}
            placeholder="Electrical work, patching and painting, after-hours access…" />
        </label>
        <label className="field">
          <span>Assumptions <small className="font-normal text-muted">(optional)</small></span>
          <textarea className="input min-h-20" id="assumptions" value={v.assumptions} onChange={(e) => set({ assumptions: e.target.value })}
            placeholder="Clear ceiling access, power at each location, one site visit…" />
        </label>
      </section>

      <section className="card flex flex-col gap-4 p-5 sm:p-6">
        <div>
          <h3 className="font-semibold">2. Your plan</h3>
          <p className="text-sm text-muted">Break the job into stages so the project manager can see how it runs.</p>
        </div>
        {plan.map((s, i) => (
          <div key={i} className="grid gap-3 rounded-lg border border-line p-4 sm:grid-cols-6">
            <label className="field sm:col-span-4">
              <span>Stage {i + 1}</span>
              <input className="input" id={`stage-title-${i}`} placeholder="e.g. First fix cabling" value={s.title} onChange={(e) => setStage(i, { title: e.target.value })} />
              {stageErr(i, "title") && <span className="error">{stageErr(i, "title")}</span>}
            </label>
            <label className="field sm:col-span-2">
              <span>Days on site</span>
              <input className="input" id={`stage-days-${i}`} inputMode="numeric" value={s.days} onChange={(e) => setStage(i, { days: e.target.value })} />
              {stageErr(i, "days") && <span className="error">{stageErr(i, "days")}</span>}
            </label>
            <label className="field sm:col-span-6">
              <span>What happens <small className="font-normal text-muted">(optional)</small></span>
              <input className="input" id={`stage-detail-${i}`} value={s.detail} onChange={(e) => setStage(i, { detail: e.target.value })} />
            </label>
            {plan.length > 1 && (
              <button type="button" className="text-left text-xs text-bad sm:col-span-6" onClick={() => setPlan((l) => l.filter((_, j) => j !== i))}>
                Remove this stage
              </button>
            )}
          </div>
        ))}
        {err("plan") && <span className="error">{err("plan")}</span>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" className="btn-ghost" onClick={() => setPlan((l) => [...l, blankStage()])}>Add a stage</button>
          <p className="text-sm text-muted">Total: <span className="font-medium text-ink tabular-nums">{days} day{days === 1 ? "" : "s"}</span> on site</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="field">
            <span>Earliest start</span>
            <input className="input" id="start-date" type="date" min={startFrom ?? undefined} value={v.start_date} onChange={(e) => set({ start_date: e.target.value })} />
            {err("start_date") && <span className="error">{err("start_date")}</span>}
          </label>
          <label className="field">
            <span>Crew on site</span>
            <input className="input" id="crew-size" inputMode="numeric" placeholder="e.g. 2" value={v.crew_size} onChange={(e) => set({ crew_size: e.target.value })} />
            {err("crew_size") && <span className="error">{err("crew_size")}</span>}
          </label>
        </div>
        <label className="field">
          <span>Your approach <small className="font-normal text-muted">(optional)</small></span>
          <textarea className="input min-h-20" id="methodology" value={v.methodology} onChange={(e) => set({ methodology: e.target.value })}
            placeholder="How you’ll run the job, keep the site working and hand it over." />
        </label>
      </section>

      <section className="card flex flex-col gap-4 p-5 sm:p-6">
        <div>
          <h3 className="font-semibold">3. Your price</h3>
          <p className="text-sm text-muted">All amounts ex GST.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="field">
            <span>Labour</span>
            <input className="input" id="labour" inputMode="decimal" placeholder="$0.00" value={v.labour_ex_gst} onChange={(e) => set({ labour_ex_gst: e.target.value })} />
            {err("labour_ex_gst") && <span className="error">{err("labour_ex_gst")}</span>}
          </label>
          <label className="field">
            <span>Materials</span>
            <input className="input" id="materials" inputMode="decimal" placeholder="$0.00" value={v.materials_ex_gst} onChange={(e) => set({ materials_ex_gst: e.target.value })} />
            {err("materials_ex_gst") && <span className="error">{err("materials_ex_gst")}</span>}
          </label>
          <label className="field">
            <span>Other <small className="font-normal text-muted">(optional)</small></span>
            <input className="input" id="other" inputMode="decimal" placeholder="Hire, travel, permits" value={v.other_ex_gst} onChange={(e) => set({ other_ex_gst: e.target.value })} />
            {err("other_ex_gst") && <span className="error">{err("other_ex_gst")}</span>}
          </label>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg bg-canvas p-4">
          <div>
            <p className="text-sm text-muted">Total ex GST</p>
            <p className="text-2xl font-semibold tabular-nums">{moneyCents(total)}</p>
          </div>
          <label className="field w-40">
            <span>Price valid for (days)</span>
            <input className="input" id="validity" inputMode="numeric" value={v.validity_days} onChange={(e) => set({ validity_days: e.target.value })} />
            {err("validity_days") && <span className="error">{err("validity_days")}</span>}
          </label>
        </div>
      </section>

      {state.formError && <p className="error text-sm" role="alert">{state.formError}</p>}
      {state.errors && !state.formError && <p className="error text-sm" role="alert">A few details are missing. Fix the highlighted fields and try again.</p>}
      {state.saved && <p className="rounded-lg bg-green-50 px-4 py-3 text-sm text-ok" role="status">{submitted ? "Changes saved." : "Draft saved. It stays private until you submit."}</p>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <button className="btn-primary" name="intent" value="submit" disabled={pending}>{pending ? "Saving…" : submitted ? "Resubmit bid" : "Submit bid"}</button>
        {!submitted && <button className="btn-ghost" name="intent" value="draft" disabled={pending}>Save draft</button>}
      </div>
    </form>
  );
}
