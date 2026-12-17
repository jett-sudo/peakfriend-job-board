import Link from "next/link";
import { db, requireInstaller } from "@/lib/db/server";
import type { BidStatus, WorkPackageRow } from "@/lib/db/rows";
import { BID_STATUS, closesLabel, date, daysLeft } from "@/lib/ui/format";
import { Pill } from "@/lib/ui/status-pill";

type Row = Pick<WorkPackageRow, "id" | "reference" | "title" | "brief" | "suburb" | "state" | "trades" | "bids_due_on" | "start_from" | "finish_by">;

export default async function OpenJobsPage() {
  const installer = await requireInstaller();
  const supabase = await db();
  const [{ data: jobs, error }, { data: mine }] = await Promise.all([
    supabase
      .from("work_packages")
      .select("id, reference, title, brief, suburb, state, trades, bids_due_on, start_from, finish_by")
      .eq("status", "open")
      .order("bids_due_on")
      .returns<Row[]>(),
    supabase.from("bids").select("work_package_id, status").returns<{ work_package_id: string; status: BidStatus }[]>(),
  ]);
  const myBid = new Map((mine ?? []).map((b) => [b.work_package_id, b.status]));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Open jobs</h1>
        <p className="text-sm text-muted">
          {installer.name ? `${installer.name.split(" ")[0]}, these` : "These"} jobs are ready to price. Send your scope, plan and price before bidding closes.
        </p>
      </div>

      {error ? (
        <p className="error">Jobs couldn’t load. Refresh to try again.</p>
      ) : !jobs?.length ? (
        <div className="card p-8">
          <h2 className="font-medium">No open jobs right now</h2>
          <p className="mt-1 text-sm text-muted">New jobs appear here as soon as they’re listed. Check back soon.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {jobs.map((j) => {
            const status = myBid.get(j.id);
            const closed = daysLeft(j.bids_due_on) < 0;
            return (
              <li key={j.id}>
                <Link href={`/jobs/${j.id}`} className="card flex flex-col gap-3 p-5 transition hover:border-brand">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-semibold">{j.title}</h2>
                      <p className="text-sm text-muted">{j.suburb ? `${j.suburb}, ${j.state}` : j.state} · {j.reference}</p>
                    </div>
                    {status ? <Pill {...BID_STATUS[status]} /> : null}
                  </div>
                  <p className="line-clamp-2 text-sm">{j.brief}</p>
                  {j.trades.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {j.trades.map((t) => <span key={t} className="rounded-full bg-canvas px-2.5 py-0.5 text-xs">{t}</span>)}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-sm">
                    <span className={closed ? "text-muted" : "font-medium text-warn"}>{closesLabel(j.bids_due_on)}</span>
                    <span className="text-muted">
                      {j.start_from ? `Start from ${date(j.start_from)}` : j.finish_by ? `Finish by ${date(j.finish_by)}` : "Dates flexible"}
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
