"use client";

import { useActionState, useEffect, useState } from "react";
import { TRADES } from "@/lib/bids/schemas";
import { addInstaller, type FormState } from "../packages/actions";

const blank = { company_name: "", contact_name: "", email: "", phone: "", abn: "", licence_no: "", trades: [] as string[] };

export function AddInstallerForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(addInstaller, {});
  const err = (k: string) => state.errors?.[k];
  const [v, setV] = useState(blank);
  const set = (patch: Partial<typeof v>) => setV((cur) => ({ ...cur, ...patch }));
  useEffect(() => { if (state.ok) setV(blank); }, [state.ok]);

  return (
    <form action={action} className="card flex flex-col gap-4 p-6">
      <input type="hidden" name="payload" value={JSON.stringify(v)} />
      <h2 className="font-semibold">Add an installer</h2>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="field">
          <span>Company</span>
          <input className="input" id="company" value={v.company_name} onChange={(e) => set({ company_name: e.target.value })} />
          {err("company_name") && <span className="error">{err("company_name")}</span>}
        </label>
        <label className="field">
          <span>Contact name <small className="font-normal text-muted">(optional)</small></span>
          <input className="input" id="contact" value={v.contact_name} onChange={(e) => set({ contact_name: e.target.value })} />
        </label>
        <label className="field">
          <span>Sign-in email</span>
          <input className="input" id="installer-email" type="email" value={v.email} onChange={(e) => set({ email: e.target.value })} />
          {err("email") && <span className="error">{err("email")}</span>}
        </label>
        <label className="field">
          <span>Phone <small className="font-normal text-muted">(optional)</small></span>
          <input className="input" id="installer-phone" type="tel" value={v.phone} onChange={(e) => set({ phone: e.target.value })} />
        </label>
        <label className="field">
          <span>ABN <small className="font-normal text-muted">(optional)</small></span>
          <input className="input" id="installer-abn" inputMode="numeric" value={v.abn} onChange={(e) => set({ abn: e.target.value })} />
          {err("abn") && <span className="error">{err("abn")}</span>}
        </label>
        <label className="field">
          <span>Security licence no. <small className="font-normal text-muted">(optional)</small></span>
          <input className="input" id="installer-licence" value={v.licence_no} onChange={(e) => set({ licence_no: e.target.value })} />
        </label>
      </div>
      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1 font-medium">Trades</legend>
        <div className="flex flex-wrap gap-2">
          {TRADES.map((t) => (
            <button key={t} type="button" aria-pressed={v.trades.includes(t)}
              onClick={() => set({ trades: v.trades.includes(t) ? v.trades.filter((x) => x !== t) : [...v.trades, t] })}
              className={`rounded-full border px-3 py-1 text-sm transition ${v.trades.includes(t) ? "border-brand bg-brand-soft text-brand" : "border-line bg-white hover:bg-canvas"}`}>
              {t}
            </button>
          ))}
        </div>
      </fieldset>
      {state.formError && <p className="error text-sm" role="alert">{state.formError}</p>}
      {state.ok && <p className="rounded-lg bg-green-50 px-4 py-3 text-sm text-ok" role="status">{state.ok}</p>}
      <button className="btn-primary self-start" disabled={pending}>{pending ? "Adding…" : "Add installer"}</button>
    </form>
  );
}
