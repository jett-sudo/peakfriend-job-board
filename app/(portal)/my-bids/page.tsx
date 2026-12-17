import Link from "next/link";
import { db, requireInstaller } from "@/lib/db/server";
import type { BidStatus } from "@/lib/db/rows";
import { BID_STATUS, date, money } from "@/lib/ui/format";
import { Pill } from "@/lib/ui/status-pill";

type Row = {
  id: string; status: BidStatus; total_ex_gst: string; submitted_at: string | null; updated_at: string; work_package_id: string;
  work_packages: { reference: string; title: string; bids_due_on: string } | null;
};

export default async function MyBidsPage() {
  await requireInstaller();
  const supabase = await db();
  const { data, error } = await supabase
    .from("bids")
    .select("id, status, total_ex_gst, submitted_at, updated_at, work_package_id, work_packages!bids_org_id_work_package_id_fkey(reference, title, bids_due_on)")
    .order("updated_at", { ascending: false })
    .returns<Row[]>();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">My bids</h1>
        <p className="text-sm text-muted">Every job you’ve priced, and where each one stands.</p>
      </div>

      {error ? (
        <p className="error">Your bids couldn’t load. Refresh to try again.</p>
      ) : !data?.length ? (
        <div className="card flex flex-col items-start gap-3 p-8">
          <h2 className="font-medium">No bids yet</h2>
          <p className="text-sm text-muted">Pick an open job and send your scope, plan and price.</p>
          <Link href="/jobs" className="btn-primary">See open jobs</Link>
        </div>
      ) : (
        <ul className="card divide-y divide-line">
          {data.map((b) => (
            <li key={b.id}>
              <Link href={`/jobs/${b.work_package_id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm hover:bg-canvas">
                <div>
                  <p className="font-medium">{b.work_packages?.title ?? "Job no longer listed"}</p>
                  <p className="text-muted">
                    {b.work_packages?.reference}
                    {b.status === "draft" ? ` · bids close ${date(b.work_packages?.bids_due_on)}` : b.submitted_at ? ` · submitted ${date(b.submitted_at)}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="tabular-nums">{Number(b.total_ex_gst) > 0 ? money(b.total_ex_gst) : "—"}</span>
                  <Pill {...BID_STATUS[b.status]} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
