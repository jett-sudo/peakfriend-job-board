"use client";

import { useActionState, useMemo, useState } from "react";
import type { ClientRow, SiteRow } from "@/lib/db/rows";
import { STATES } from "@/lib/contracts/schemas";
import { matchClient } from "@/lib/contracts/matching";
import { createContract, type CreateState } from "../actions";

type NewSite = { label: string; street: string; suburb: string; state: string; postcode: string; access_notes: string };
const blankSite = (): NewSite => ({ label: "", street: "", suburb: "", state: "VIC", postcode: "", access_notes: "" });

export function NewContractForm({ clients, sites }: { clients: ClientRow[]; sites: SiteRow[] }) {
  const [state, action, pending] = useActionState<CreateState, FormData>(createContract, {});
  const err = (k: string) => state.errors?.[k];

  const [mode, setMode] = useState<"new" | "existing">(clients.length ? "existing" : "new");
  const [clientId, setClientId] = useState("");
  const [client, setClient] = useState({ name: "", type: "commercial", abn: "", email: "", phone: "" });
  const [pickedSites, setPickedSites] = useState<string[]>([]);
  const [newSites, setNewSites] = useState<NewSite[]>([blankSite()]);
  const [contract, setContract] = useState({
    title: "", status: "active", client_value_ex_gst: "", fee_pct: "15", start_date: "", target_date: "", notes: "",
  });

  const clientSites = useMemo(() => sites.filter((s) => s.client_id === clientId), [sites, clientId]);
  const duplicate = mode === "new" && client.name.trim()
    ? matchClient({ name: client.name, abn: client.abn, email: client.email }, clients)
    : null;

  const payload = JSON.stringify({
    client: mode === "existing" ? { id: clientId } : client,
    sites: [
      ...(mode === "existing" ? pickedSites.map((id) => ({ id })) : []),
      ...newSites.filter((s) => s.street.trim() || s.suburb.trim()),
    ],
    contract,
  });

  const setSite = (i: number, patch: Partial<NewSite>) =>
    setNewSites((list) => list.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  return (
    <form action={action} className="flex flex-col gap-6">
      <input type="hidden" name="payload" value={payload} />

      <section className="card flex flex-col gap-4 p-6">
        <h2 className="font-semibold">1. Client</h2>
        {clients.length > 0 && (
          <div className="flex gap-2 text-sm" role="radiogroup" aria-label="Client">
            <button type="button" aria-pressed={mode === "existing"} onClick={() => setMode("existing")}
              className={mode === "existing" ? "btn-primary" : "btn-ghost"}>Existing client</button>
            <button type="button" aria-pressed={mode === "new"} onClick={() => setMode("new")}
              className={mode === "new" ? "btn-primary" : "btn-ghost"}>New client</button>
          </div>
        )}
        {mode === "existing" ? (
          <label className="field max-w-md">
            <span>Client</span>
            <select className="input" id="client-id" value={clientId} onChange={(e) => { setClientId(e.target.value); setPickedSites([]); }}>
              <option value="">Choose a client…</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {(err("client.id") || err("client")) && <span className="error">Choose a client</span>}
          </label>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="field sm:col-span-2">
              <span>Client name</span>
              <input className="input" id="client-name" value={client.name} onChange={(e) => setClient({ ...client, name: e.target.value })} />
              {err("client.name") && <span className="error">{err("client.name")}</span>}
              {duplicate && (
                <span className="text-xs text-warn">
                  Looks like {duplicate.name} already exists (same {duplicate.by}).{" "}
                  <button type="button" className="underline" onClick={() => { setMode("existing"); setClientId(duplicate.id); }}>Use that client</button>
                </span>
              )}
            </label>
            <label className="field">
              <span>Type</span>
              <select className="input" id="client-type" value={client.type} onChange={(e) => setClient({ ...client, type: e.target.value })}>
                <option value="commercial">Commercial</option>
                <option value="residential">Residential</option>
              </select>
            </label>
            <label className="field">
              <span>ABN <small className="font-normal text-muted">(optional)</small></span>
              <input className="input" id="client-abn" inputMode="numeric" value={client.abn} onChange={(e) => setClient({ ...client, abn: e.target.value })} />
              {err("client.abn") && <span className="error">{err("client.abn")}</span>}
            </label>
            <label className="field">
              <span>Email <small className="font-normal text-muted">(optional)</small></span>
              <input className="input" id="client-email" type="email" value={client.email} onChange={(e) => setClient({ ...client, email: e.target.value })} />
              {err("client.email") && <span className="error">{err("client.email")}</span>}
            </label>
            <label className="field">
              <span>Phone <small className="font-normal text-muted">(optional)</small></span>
              <input className="input" id="client-phone" type="tel" value={client.phone} onChange={(e) => setClient({ ...client, phone: e.target.value })} />
            </label>
          </div>
        )}
      </section>

      <section className="card flex flex-col gap-4 p-6">
        <div>
          <h2 className="font-semibold">2. Sites</h2>
          <p className="text-sm text-muted">Each site becomes its own job. Leave blank if the address isn’t known yet.</p>
        </div>
        {mode === "existing" && clientSites.length > 0 && (
          <fieldset className="flex flex-col gap-2 text-sm">
            <legend className="mb-1 font-medium">This client’s sites</legend>
            {clientSites.map((s) => (
              <label key={s.id} className="flex items-center gap-2">
                <input type="checkbox" id={`site-${s.id}`} checked={pickedSites.includes(s.id)}
                  onChange={(e) => setPickedSites((p) => (e.target.checked ? [...p, s.id] : p.filter((x) => x !== s.id)))} />
                {s.label ? `${s.label} — ` : ""}{s.street}, {s.suburb} {s.state}
              </label>
            ))}
          </fieldset>
        )}
        {newSites.map((s, i) => (
          <div key={i} className="grid gap-4 rounded-lg border border-line p-4 sm:grid-cols-6">
            <label className="field sm:col-span-3">
              <span>Street address</span>
              <input className="input" id={`site-street-${i}`} value={s.street} onChange={(e) => setSite(i, { street: e.target.value })} />
              {err(`sites.${i + pickedSites.length}.street`) && <span className="error">{err(`sites.${i + pickedSites.length}.street`)}</span>}
            </label>
            <label className="field sm:col-span-3">
              <span>Suburb</span>
              <input className="input" id={`site-suburb-${i}`} value={s.suburb} onChange={(e) => setSite(i, { suburb: e.target.value })} />
              {err(`sites.${i + pickedSites.length}.suburb`) && <span className="error">{err(`sites.${i + pickedSites.length}.suburb`)}</span>}
            </label>
            <label className="field sm:col-span-2">
              <span>State</span>
              <select className="input" id={`site-state-${i}`} value={s.state} onChange={(e) => setSite(i, { state: e.target.value })}>
                {STATES.map((st) => <option key={st}>{st}</option>)}
              </select>
            </label>
            <label className="field sm:col-span-2">
              <span>Postcode</span>
              <input className="input" id={`site-postcode-${i}`} inputMode="numeric" value={s.postcode} onChange={(e) => setSite(i, { postcode: e.target.value })} />
              {err(`sites.${i + pickedSites.length}.postcode`) && <span className="error">{err(`sites.${i + pickedSites.length}.postcode`)}</span>}
            </label>
            <label className="field sm:col-span-2">
              <span>Label <small className="font-normal text-muted">(optional)</small></span>
              <input className="input" id={`site-label-${i}`} placeholder="e.g. Warehouse" value={s.label} onChange={(e) => setSite(i, { label: e.target.value })} />
            </label>
            <label className="field sm:col-span-6">
              <span>Access notes <small className="font-normal text-muted">(optional)</small></span>
              <input className="input" id={`site-access-${i}`} placeholder="Keys, parking, induction…" value={s.access_notes} onChange={(e) => setSite(i, { access_notes: e.target.value })} />
            </label>
            {newSites.length > 1 && (
              <button type="button" className="text-left text-xs text-bad sm:col-span-6"
                onClick={() => setNewSites((l) => l.filter((_, j) => j !== i))}>Remove this site</button>
            )}
          </div>
        ))}
        <button type="button" className="btn-ghost self-start" onClick={() => setNewSites((l) => [...l, blankSite()])}>Add another site</button>
      </section>

      <section className="card flex flex-col gap-4 p-6">
        <h2 className="font-semibold">3. Contract</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="field sm:col-span-2">
            <span>Title</span>
            <input className="input" id="contract-title" placeholder="e.g. Access control replacement — Cubitt St" value={contract.title}
              onChange={(e) => setContract({ ...contract, title: e.target.value })} />
            {err("contract.title") && <span className="error">{err("contract.title")}</span>}
          </label>
          <label className="field">
            <span>Value agreed with the client (ex GST)</span>
            <input className="input" id="contract-value" inputMode="decimal" placeholder="$0.00" value={contract.client_value_ex_gst}
              onChange={(e) => setContract({ ...contract, client_value_ex_gst: e.target.value })} />
            {err("contract.client_value_ex_gst") && <span className="error">{err("contract.client_value_ex_gst")}</span>}
          </label>
          <label className="field">
            <span>Admin &amp; project management fee (%)</span>
            <input className="input" id="contract-fee" inputMode="decimal" value={contract.fee_pct}
              onChange={(e) => setContract({ ...contract, fee_pct: e.target.value })} />
            {err("contract.fee_pct") && <span className="error">{err("contract.fee_pct")}</span>}
          </label>
          <label className="field">
            <span>Start date</span>
            <input className="input" id="contract-start" type="date" value={contract.start_date}
              onChange={(e) => setContract({ ...contract, start_date: e.target.value })} />
          </label>
          <label className="field">
            <span>Target completion</span>
            <input className="input" id="contract-target" type="date" value={contract.target_date}
              onChange={(e) => setContract({ ...contract, target_date: e.target.value })} />
            {err("contract.target_date") && <span className="error">{err("contract.target_date")}</span>}
          </label>
          <label className="field">
            <span>Status</span>
            <select className="input" id="contract-status" value={contract.status} onChange={(e) => setContract({ ...contract, status: e.target.value })}>
              <option value="draft">Draft — awaiting deposit</option>
              <option value="active">Active</option>
              <option value="on_hold">On hold</option>
            </select>
          </label>
          <label className="field sm:col-span-2">
            <span>Notes <small className="font-normal text-muted">(optional)</small></span>
            <textarea className="input min-h-20" id="contract-notes" value={contract.notes}
              onChange={(e) => setContract({ ...contract, notes: e.target.value })} />
          </label>
        </div>
      </section>

      {state.formError && <p className="error text-sm" role="alert">{state.formError}</p>}
      {state.errors && !state.formError && <p className="error text-sm" role="alert">Fix the highlighted fields and try again.</p>}
      <div className="flex gap-2">
        <button className="btn-primary" disabled={pending}>{pending ? "Creating…" : "Create contract"}</button>
      </div>
    </form>
  );
}
