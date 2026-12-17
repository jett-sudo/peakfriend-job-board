"use client";

import { useActionState, useState } from "react";
import { STATES } from "@/lib/contracts/schemas";
import { TRADES } from "@/lib/bids/schemas";
import { createWorkPackage, type FormState } from "../actions";

export type JobOption = {
  id: string; label: string; title: string; scope: string; trades: string[]; suburb: string; state: string; finishBy: string;
};

const knownTrades = (list: string[]) => list.filter((t) => (TRADES as readonly string[]).includes(t));

export function NewPackageForm({ jobs, initialJobId }: { jobs: JobOption[]; initialJobId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createWorkPackage, {});
  const err = (k: string) => state.errors?.[k];

  const from = (id: string) => {
    const j = jobs.find((x) => x.id === id);
    return {
      job_id: id, title: j?.title ?? "", brief: j?.scope ?? "", suburb: j?.suburb ?? "", state: j?.state ?? "VIC",
      trades: knownTrades(j?.trades ?? []), site_visit: "", bids_due_on: "", start_from: "", finish_by: j?.finishBy ?? "",
    };
  };
  const [v, setV] = useState(() => from(initialJobId));
  const set = (patch: Partial<typeof v>) => setV((cur) => ({ ...cur, ...patch }));
  const toggleTrade = (t: string) =>
    set({ trades: v.trades.includes(t) ? v.trades.filter((x) => x !== t) : [...v.trades, t] });

  return (
    <form action={action} className="flex flex-col gap-6">
      <input type="hidden" name="payload" value={JSON.stringify(v)} />

      <section className="card flex flex-col gap-4 p-6">
        <h2 className="font-semibold">1. The job</h2>
        <label className="field max-w-xl">
          <span>Job</span>
          <select className="input" id="job" value={v.job_id} onChange={(e) => setV(from(e.target.value))}>
            <option value="">Choose a job…</option>
            {jobs.map((j) => <option key={j.id} value={j.id}>{j.label}</option>)}
          </select>
          {err("job_id") && <span className="error">{err("job_id")}</span>}
        </label>
        <label className="field">
          <span>Listing title</span>
          <input className="input" id="title" placeholder="e.g. 16-camera CCTV install — warehouse" value={v.title}
            onChange={(e) => set({ title: e.target.value })} />
          <small className="text-muted">Leave out the client’s name and anything that identifies the site.</small>
          {err("title") && <span className="error">{err("title")}</span>}
        </label>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="field sm:col-span-2">
            <span>Suburb</span>
            <input className="input" id="suburb" value={v.suburb} onChange={(e) => set({ suburb: e.target.value })} />
          </label>
          <label className="field">
            <span>State</span>
            <select className="input" id="state" value={v.state} onChange={(e) => set({ state: e.target.value })}>
              {STATES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
        </div>
        <fieldset className="flex flex-col gap-2 text-sm">
          <legend className="mb-1 font-medium">Trades needed</legend>
          <div className="flex flex-wrap gap-2">
            {TRADES.map((t) => (
              <button key={t} type="button" aria-pressed={v.trades.includes(t)} onClick={() => toggleTrade(t)}
                className={`rounded-full border px-3 py-1 text-sm transition ${v.trades.includes(t) ? "border-brand bg-brand-soft text-brand" : "border-line bg-white hover:bg-canvas"}`}>
                {t}
              </button>
            ))}
          </div>
        </fieldset>
      </section>

      <section className="card flex flex-col gap-4 p-6">
        <div>
          <h2 className="font-semibold">2. The brief</h2>
          <p className="text-sm text-muted">A clear brief gets you bids you can compare. Say what’s needed, what’s supplied and what standard applies.</p>
        </div>
        <label className="field">
          <span>Scope of work</span>
          <textarea className="input min-h-40" id="brief" value={v.brief} onChange={(e) => set({ brief: e.target.value })}
            placeholder={"What needs installing, how many, and where.\nWhat you’re supplying and what the installer supplies.\nCommissioning, handover and any site conditions."} />
          {err("brief") && <span className="error">{err("brief")}</span>}
        </label>
        <label className="field">
          <span>Site inspection <small className="font-normal text-muted">(optional)</small></span>
          <input className="input" id="site-visit" placeholder="e.g. Inspections by appointment — call your PeakFriend contact" value={v.site_visit}
            onChange={(e) => set({ site_visit: e.target.value })} />
        </label>
      </section>

      <section className="card flex flex-col gap-4 p-6">
        <h2 className="font-semibold">3. Dates</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="field">
            <span>Bids close</span>
            <input className="input" id="bids-due" type="date" value={v.bids_due_on} onChange={(e) => set({ bids_due_on: e.target.value })} />
            <small className="text-muted">5pm Melbourne time on this day.</small>
            {err("bids_due_on") && <span className="error">{err("bids_due_on")}</span>}
          </label>
          <label className="field">
            <span>Work can start from <small className="font-normal text-muted">(optional)</small></span>
            <input className="input" id="start-from" type="date" value={v.start_from} onChange={(e) => set({ start_from: e.target.value })} />
          </label>
          <label className="field">
            <span>Finish by <small className="font-normal text-muted">(optional)</small></span>
            <input className="input" id="finish-by" type="date" value={v.finish_by} onChange={(e) => set({ finish_by: e.target.value })} />
            {err("finish_by") && <span className="error">{err("finish_by")}</span>}
          </label>
        </div>
      </section>

      {state.formError && <p className="error text-sm" role="alert">{state.formError}</p>}
      {state.errors && !state.formError && <p className="error text-sm" role="alert">Fix the highlighted fields and try again.</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" name="intent" value="publish" disabled={pending}>{pending ? "Saving…" : "Publish to installers"}</button>
        <button className="btn-ghost" name="intent" value="draft" disabled={pending}>Save as draft</button>
      </div>
    </form>
  );
}
