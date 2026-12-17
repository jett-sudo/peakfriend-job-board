import Link from "next/link";
import { notFound } from "next/navigation";
import { db, requireInstaller } from "@/lib/db/server";
import type { BidRow, WorkPackageRow } from "@/lib/db/rows";
import { BID_STATUS, closesLabel, date, daysLeft, money } from "@/lib/ui/format";
import { Pill } from "@/lib/ui/status-pill";
import { withdrawBid } from "../../actions";
import { BidForm } from "./bid-form";

const WP_COLUMNS = "id, reference, title, brief, suburb, state, trades, site_visit, bids_due_on, start_from, finish_by, status";
type Wp = Pick<WorkPackageRow, "id" | "reference" | "title" | "brief" | "suburb" | "state" | "trades" | "site_visit" | "bids_due_on" | "start_from" | "finish_by" | "status">;

function BidSummary({ bid }: { bid: BidRow }) {
  return (
    <div className="flex flex-col gap-4 text-sm">
      <dl className="grid grid-cols-2 gap-4 rounded-lg bg-canvas p-4 sm:grid-cols-4">
        <div><dt className="text-muted">Your price ex GST</dt><dd className="text-lg font-semibold tabular-nums">{money(bid.total_ex_gst)}</dd></div>
        <div><dt className="text-muted">Can start</dt><dd className="tabular-nums">{date(bid.start_date)}</dd></div>
        <div><dt className="text-muted">Duration</dt><dd>{bid.duration_days ? `${bid.duration_days} day${bid.duration_days === 1 ? "" : "s"}` : "—"}</dd></div>
        <div><dt className="text-muted">Crew on site</dt><dd>{bid.crew_size ?? "—"}</dd></div>
      </dl>
      <div><h3 className="text-muted">Included</h3><p className="whitespace-pre-wrap">{bid.inclusions ?? "—"}</p></div>
      {bid.exclusions && <div><h3 className="text-muted">Excluded</h3><p className="whitespace-pre-wrap">{bid.exclusions}</p></div>}
      {bid.plan.length > 0 && (
        <ol className="divide-y divide-line rounded-lg border border-line">
          {bid.plan.map((s, i) => (
            <li key={i} className="flex justify-between gap-4 px-3 py-2">
              <span className="font-medium">{i + 1}. {s.title}</span>
              <span className="whitespace-nowrap tabular-nums text-muted">{s.days} day{s.days === 1 ? "" : "s"}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export default async function JobPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ submitted?: string }>;
}) {
  await requireInstaller();
  const { id } = await params;
  const { submitted } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await db();

  const [{ data: wp }, { data: bid }] = await Promise.all([
    supabase.from("work_packages").select(WP_COLUMNS).eq("id", id).maybeSingle<Wp>(),
    supabase.from("bids").select("*").eq("work_package_id", id).maybeSingle<BidRow>(),
  ]);
  if (!wp) notFound();

  const biddingOpen = wp.status === "open" && daysLeft(wp.bids_due_on) >= 0;
  const decided = bid?.status === "awarded" || bid?.status === "declined";
  const canEdit = biddingOpen && !decided;

  return (
    <div className="flex flex-col gap-6">
      <Link href="/jobs" className="text-sm text-muted hover:text-ink">← Open jobs</Link>

      <div className="flex flex-col gap-1">
        <p className="text-sm tabular-nums text-muted">{wp.reference}</p>
        <h1 className="text-2xl font-semibold">{wp.title}</h1>
        <p className="text-sm text-muted">{wp.suburb ? `${wp.suburb}, ${wp.state}` : wp.state}</p>
      </div>

      {submitted && bid?.status === "submitted" && (
        <p className="rounded-lg bg-green-50 px-4 py-3 text-sm text-ok" role="status">
          Bid submitted. You can update it any time before bidding closes.
        </p>
      )}

      <section className="card flex flex-col gap-4 p-5 text-sm sm:p-6">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-muted">Bids close</dt>
            <dd className="font-medium tabular-nums">5pm, {date(wp.bids_due_on)}</dd>
            <dd className={`text-xs ${biddingOpen ? "text-warn" : "text-muted"}`}>{wp.status === "open" ? closesLabel(wp.bids_due_on) : "Bidding closed"}</dd>
          </div>
          <div><dt className="text-muted">Start from</dt><dd className="font-medium tabular-nums">{date(wp.start_from)}</dd></div>
          <div><dt className="text-muted">Finish by</dt><dd className="font-medium tabular-nums">{date(wp.finish_by)}</dd></div>
        </dl>
        {wp.trades.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {wp.trades.map((t) => <span key={t} className="rounded-full bg-canvas px-2.5 py-0.5 text-xs">{t}</span>)}
          </div>
        )}
        <div>
          <h2 className="font-semibold">Scope of work</h2>
          <p className="mt-1 whitespace-pre-wrap">{wp.brief}</p>
        </div>
        {wp.site_visit && (
          <div>
            <h2 className="font-semibold">Site inspection</h2>
            <p className="mt-1">{wp.site_visit}</p>
          </div>
        )}
        <p className="text-xs text-muted">The full site address is shared once the job is awarded.</p>
      </section>

      {bid && bid.status !== "draft" && bid.status !== "withdrawn" && (
        <section className="card flex flex-col gap-4 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold">Your bid</h2>
            <Pill {...BID_STATUS[bid.status]} />
          </div>
          {bid.status === "awarded" && <p className="rounded-lg bg-green-50 px-4 py-3 text-sm text-ok">This job is yours. Your PeakFriend project manager will be in touch with site details and next steps.</p>}
          {bid.status === "declined" && <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-warn">This one went to another installer. Thanks for pricing it.</p>}
          {bid.decision_note && <p className="text-sm"><span className="text-muted">Note from PeakFriend: </span>{bid.decision_note}</p>}
          <BidSummary bid={bid} />
        </section>
      )}

      {canEdit ? (
        <>
          <BidForm packageId={wp.id} bid={bid ?? null} startFrom={wp.start_from} />
          {bid && bid.status === "submitted" && (
            <form action={withdrawBid} className="text-sm">
              <input type="hidden" name="package_id" value={wp.id} />
              <input type="hidden" name="bid_id" value={bid.id} />
              <button className="text-muted underline hover:text-bad">Withdraw my bid</button>
            </form>
          )}
        </>
      ) : !bid || bid.status === "draft" || bid.status === "withdrawn" ? (
        <div className="card p-6 text-sm text-muted">Bidding has closed for this job.</div>
      ) : null}
    </div>
  );
}
