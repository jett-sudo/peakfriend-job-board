import Link from "next/link";
import { db } from "@/lib/db/server";
import type { ContractStatus } from "@/lib/db/rows";
import { date, money, STATUS_LABEL } from "@/lib/ui/format";
import { StatusPill } from "@/lib/ui/status-pill";

type Row = {
  id: string; reference: string; title: string; status: ContractStatus;
  client_value_ex_gst: string | null; target_date: string | null; source: string;
  clients: { name: string } | null;
};

export default async function ContractsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; imported?: string; created?: string }>;
}) {
  const { status, q, imported } = await searchParams;
  const supabase = await db();
  let query = supabase
    .from("contracts")
    .select("id, reference, title, status, client_value_ex_gst, target_date, source, clients(name)")
    .order("created_at", { ascending: false })
    .limit(500);
  if (status && status in STATUS_LABEL) query = query.eq("status", status);
  if (q) query = query.or(`title.ilike.%${q.replace(/[%,()]/g, "")}%,reference.ilike.%${q.replace(/[%,()]/g, "")}%`);
  const { data, error } = await query.returns<Row[]>();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Contracts</h1>
          <p className="text-sm text-muted">Every client contract and its jobs.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/contracts/import" className="btn-ghost">Import</Link>
          <Link href="/contracts/new" className="btn-primary">New contract</Link>
        </div>
      </div>

      {imported && <p className="rounded-lg bg-green-50 px-4 py-3 text-sm text-ok">Import complete.</p>}

      <form className="flex flex-wrap gap-2">
        <input className="input max-w-xs" id="q" name="q" defaultValue={q} placeholder="Search title or reference" />
        <select className="input max-w-44" id="status" name="status" defaultValue={status ?? ""}>
          <option value="">All statuses</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className="btn-ghost">Filter</button>
      </form>

      {error ? (
        <p className="error">Contracts couldn’t load: {error.message}</p>
      ) : !data?.length ? (
        <div className="card flex flex-col items-start gap-3 p-8">
          <h2 className="font-medium">No contracts yet</h2>
          <p className="text-sm text-muted">Import your current jobs from a HubSpot export, or add one by hand.</p>
          <div className="flex gap-2">
            <Link href="/contracts/import" className="btn-primary">Import from spreadsheet</Link>
            <Link href="/contracts/new" className="btn-ghost">New contract</Link>
          </div>
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Ref</th>
                <th className="px-4 py-3 font-medium">Contract</th>
                <th className="px-4 py-3 font-medium">Client</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Value ex GST</th>
                <th className="px-4 py-3 font-medium">Target</th>
              </tr>
            </thead>
            <tbody>
              {data.map((c) => (
                <tr key={c.id} className="border-b border-line last:border-0 hover:bg-canvas">
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted">{c.reference}</td>
                  <td className="px-4 py-3">
                    <Link href={`/contracts/${c.id}`} className="font-medium hover:text-brand">{c.title}</Link>
                  </td>
                  <td className="px-4 py-3">{c.clients?.name ?? "—"}</td>
                  <td className="px-4 py-3"><StatusPill status={c.status} /></td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{money(c.client_value_ex_gst)}</td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums">{date(c.target_date)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
