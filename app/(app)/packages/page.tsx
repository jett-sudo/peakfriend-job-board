import Link from "next/link";
import { db } from "@/lib/db/server";
import type { WorkPackageRow } from "@/lib/db/rows";
import { closesLabel, date, PACKAGE_STATUS } from "@/lib/ui/format";
import { Pill } from "@/lib/ui/status-pill";

type Row = Pick<WorkPackageRow, "id" | "reference" | "title" | "suburb" | "state" | "bids_due_on" | "status">;

export default async function PackagesPage() {
  const supabase = await db();
  const [{ data: packages, error }, { data: bids }] = await Promise.all([
    supabase
      .from("work_packages")
      .select("id, reference, title, suburb, state, bids_due_on, status")
      .order("created_at", { ascending: false })
      .limit(500)
      .returns<Row[]>(),
    supabase.from("bids").select("work_package_id").eq("status", "submitted").returns<{ work_package_id: string }[]>(),
  ]);
  const bidCount = new Map<string, number>();
  for (const b of bids ?? []) bidCount.set(b.work_package_id, (bidCount.get(b.work_package_id) ?? 0) + 1);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Job board</h1>
          <p className="text-sm text-muted">Jobs you’ve put out to installers, and the bids coming back.</p>
        </div>
        <Link href="/packages/new" className="btn-primary">List a job</Link>
      </div>

      {error ? (
        <p className="error">The job board couldn’t load: {error.message}</p>
      ) : !packages?.length ? (
        <div className="card flex flex-col items-start gap-3 p-8">
          <h2 className="font-medium">Nothing out to bid yet</h2>
          <p className="text-sm text-muted">Pick a job from one of your contracts, write the brief, and every active installer can bid on it.</p>
          <Link href="/packages/new" className="btn-primary">List your first job</Link>
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Ref</th>
                <th className="px-4 py-3 font-medium">Job</th>
                <th className="px-4 py-3 font-medium">Location</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Bids in</th>
                <th className="px-4 py-3 font-medium">Bids close</th>
              </tr>
            </thead>
            <tbody>
              {packages.map((p) => (
                <tr key={p.id} className="border-b border-line last:border-0 hover:bg-canvas">
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted">{p.reference}</td>
                  <td className="px-4 py-3">
                    <Link href={`/packages/${p.id}`} className="font-medium hover:text-brand">{p.title}</Link>
                  </td>
                  <td className="px-4 py-3">{p.suburb ? `${p.suburb}, ${p.state}` : p.state}</td>
                  <td className="px-4 py-3"><Pill {...PACKAGE_STATUS[p.status]} /></td>
                  <td className="px-4 py-3 text-right tabular-nums">{bidCount.get(p.id) ?? 0}</td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                    {date(p.bids_due_on)}
                    {p.status === "open" && <span className="ml-2 text-xs text-muted">{closesLabel(p.bids_due_on)}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
