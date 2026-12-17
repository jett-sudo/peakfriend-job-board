import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/server";
import type { ClientRow, ContractRow, JobRow, SiteRow } from "@/lib/db/rows";
import { date, money } from "@/lib/ui/format";
import { StatusPill } from "@/lib/ui/status-pill";

type AuditRow = { id: number; table_name: string; action: string; at: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null };

const JOB_STATUS: Record<string, string> = {
  not_started: "Not started", scoping: "Scoping", out_to_bid: "Out to bid",
  awarded: "Awarded", in_progress: "In progress", complete: "Complete",
};

function describe(a: AuditRow): string {
  const thing = a.table_name === "contracts" ? "Contract" : a.table_name === "jobs" ? "Job" : a.table_name;
  if (a.action === "INSERT") return `${thing} created`;
  if (a.action === "DELETE") return `${thing} deleted`;
  const changed = Object.keys(a.after ?? {}).filter(
    (k) => k !== "updated_at" && JSON.stringify(a.after?.[k]) !== JSON.stringify(a.before?.[k]),
  );
  return changed.length ? `${thing} updated: ${changed.join(", ").replace(/_/g, " ")}` : `${thing} updated`;
}

export default async function ContractPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await db();

  const { data: contract } = await supabase.from("contracts").select("*").eq("id", id).maybeSingle<ContractRow>();
  if (!contract) notFound();

  const [{ data: client }, { data: jobs }, { data: audit }] = await Promise.all([
    supabase.from("clients").select("id, name, type, abn, email, phone").eq("id", contract.client_id).single<ClientRow>(),
    supabase.from("jobs").select("id, contract_id, site_id, title, status, target_date").eq("contract_id", id).order("created_at").returns<JobRow[]>(),
    supabase.from("audit_log").select("id, table_name, action, at, before, after").eq("row_id", id).order("at", { ascending: false }).limit(50).returns<AuditRow[]>(),
  ]);
  const siteIds = (jobs ?? []).map((j) => j.site_id).filter((s): s is string => !!s);
  const { data: sites } = siteIds.length
    ? await supabase.from("sites").select("id, client_id, label, street, suburb, state, postcode, access_notes").in("id", siteIds).returns<SiteRow[]>()
    : { data: [] as SiteRow[] };
  const siteById = new Map((sites ?? []).map((s) => [s.id, s]));

  return (
    <div className="flex flex-col gap-6">
      <Link href="/contracts" className="text-sm text-muted hover:text-ink">← Contracts</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm tabular-nums text-muted">{contract.reference}</p>
          <h1 className="text-2xl font-semibold">{contract.title}</h1>
          <p className="text-sm text-muted">{client?.name}</p>
        </div>
        <StatusPill status={contract.status} />
      </div>

      <dl className="card grid gap-4 p-6 text-sm sm:grid-cols-4">
        <div><dt className="text-muted">Value ex GST</dt><dd className="text-lg tabular-nums">{money(contract.client_value_ex_gst)}</dd></div>
        <div><dt className="text-muted">Admin &amp; PM fee</dt><dd className="text-lg tabular-nums">{Number(contract.fee_pct)}%</dd></div>
        <div><dt className="text-muted">Start</dt><dd className="text-lg tabular-nums">{date(contract.start_date)}</dd></div>
        <div><dt className="text-muted">Target</dt><dd className="text-lg tabular-nums">{date(contract.target_date)}</dd></div>
        {contract.notes && <div className="sm:col-span-4"><dt className="text-muted">Notes</dt><dd className="whitespace-pre-wrap">{contract.notes}</dd></div>}
        {contract.external_id && !contract.external_id.startsWith("row:") && (
          <div className="sm:col-span-4"><dt className="text-muted">Imported from</dt><dd>{contract.external_source} record {contract.external_id}</dd></div>
        )}
      </dl>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">Jobs</h2>
        <div className="card divide-y divide-line">
          {(jobs ?? []).map((j) => {
            const s = j.site_id ? siteById.get(j.site_id) : null;
            return (
              <div key={j.id} className="flex flex-wrap items-center justify-between gap-2 px-6 py-4 text-sm">
                <div>
                  <p className="font-medium">{j.title}</p>
                  <p className="text-muted">{s ? `${s.street}, ${s.suburb} ${s.state} ${s.postcode ?? ""}` : "No site address yet"}</p>
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-muted">{JOB_STATUS[j.status] ?? j.status}</span>
                  {["not_started", "scoping"].includes(j.status) && (
                    <Link href={`/packages/new?job=${j.id}`} className="font-medium text-brand hover:underline">Put out to bid</Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">History</h2>
        <ol className="card divide-y divide-line text-sm">
          {(audit ?? []).map((a) => (
            <li key={a.id} className="flex justify-between gap-4 px-6 py-3">
              <span>{describe(a)}</span>
              <time className="whitespace-nowrap tabular-nums text-muted" dateTime={a.at}>
                {new Date(a.at).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short", timeZone: "Australia/Melbourne" })}
              </time>
            </li>
          ))}
          {!audit?.length && <li className="px-6 py-3 text-muted">No history yet.</li>}
        </ol>
      </section>
    </div>
  );
}
