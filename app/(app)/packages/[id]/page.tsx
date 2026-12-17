import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/server";
import type { BidRow, WorkPackageRow } from "@/lib/db/rows";
import { clientPrice } from "@/lib/bids/schemas";
import { BID_STATUS, closesLabel, date, money, moneyCents, PACKAGE_STATUS } from "@/lib/ui/format";
import { Pill } from "@/lib/ui/status-pill";
import { decideBid, setPackageStatus } from "../actions";

type JobInfo = { id: string; title: string; contract_id: string; contracts: { reference: string; title: string; fee_pct: string } | null };
type StaffBid = BidRow & { contractors: { company_name: string; licence_no: string | null } | null };

const NOTICES: Record<string, string> = {
  "saved-draft": "Saved as a draft. Set a closing date in the future, then publish.",
};

function StatusButton({ id, status, label, primary }: { id: string; status: string; label: string; primary?: boolean }) {
  return (
    <form action={setPackageStatus}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <button className={primary ? "btn-primary" : "btn-ghost"}>{label}</button>
    </form>
  );
}

export default async function PackagePage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const { id } = await params;
  const { error, notice } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await db();

  const { data: wp } = await supabase.from("work_packages").select("*").eq("id", id).maybeSingle<WorkPackageRow>();
  if (!wp) notFound();

  const [{ data: job }, { data: bidRows }] = await Promise.all([
    supabase.from("jobs").select("id, title, contract_id, contracts(reference, title, fee_pct)").eq("id", wp.job_id).maybeSingle<JobInfo>(),
    supabase
      .from("bids")
      .select("*, contractors(company_name, licence_no)")
      .eq("work_package_id", id)
      .order("total_ex_gst")
      .returns<StaffBid[]>(),
  ]);
  const feePct = job?.contracts?.fee_pct ?? "15";
  const bids = (bidRows ?? []).filter((b) => b.status !== "withdrawn");
  const withdrawn = (bidRows ?? []).length - bids.length;
  const canDecide = wp.status === "open" || wp.status === "closed";

  return (
    <div className="flex flex-col gap-6">
      <Link href="/packages" className="text-sm text-muted hover:text-ink">← Job board</Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm tabular-nums text-muted">{wp.reference}</p>
          <h1 className="text-2xl font-semibold">{wp.title}</h1>
          {job?.contracts && (
            <p className="text-sm text-muted">
              For <Link href={`/contracts/${job.contract_id}`} className="underline hover:text-ink">{job.contracts.reference} · {job.contracts.title}</Link>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Pill {...PACKAGE_STATUS[wp.status]} />
          {wp.status === "draft" && <StatusButton id={wp.id} status="open" label="Publish to installers" primary />}
          {wp.status === "open" && <StatusButton id={wp.id} status="closed" label="Close bidding" />}
          {wp.status === "closed" && <StatusButton id={wp.id} status="open" label="Reopen" />}
        </div>
      </div>

      {error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-bad" role="alert">{error}</p>}
      {notice && NOTICES[notice] && <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-warn">{NOTICES[notice]}</p>}

      <dl className="card grid gap-4 p-6 text-sm sm:grid-cols-4">
        <div><dt className="text-muted">Location</dt><dd className="text-lg">{wp.suburb ? `${wp.suburb}, ${wp.state}` : wp.state}</dd></div>
        <div>
          <dt className="text-muted">Bids close</dt>
          <dd className="text-lg tabular-nums">{date(wp.bids_due_on)}</dd>
          {wp.status === "open" && <dd className="text-xs text-muted">{closesLabel(wp.bids_due_on)}</dd>}
        </div>
        <div><dt className="text-muted">Start from</dt><dd className="text-lg tabular-nums">{date(wp.start_from)}</dd></div>
        <div><dt className="text-muted">Finish by</dt><dd className="text-lg tabular-nums">{date(wp.finish_by)}</dd></div>
        {wp.trades.length > 0 && <div className="sm:col-span-4"><dt className="text-muted">Trades</dt><dd>{wp.trades.join(" · ")}</dd></div>}
        <div className="sm:col-span-4"><dt className="text-muted">Scope of work</dt><dd className="whitespace-pre-wrap">{wp.brief}</dd></div>
        {wp.site_visit && <div className="sm:col-span-4"><dt className="text-muted">Site inspection</dt><dd>{wp.site_visit}</dd></div>}
      </dl>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="font-semibold">Bids ({bids.length})</h2>
          <p className="text-xs text-muted">Lowest price first. Client price adds your {Number(feePct)}% admin &amp; project management fee. All ex GST.</p>
        </div>

        {!bids.length ? (
          <div className="card p-8 text-sm text-muted">
            {wp.status === "draft"
              ? "Publish this listing and it appears on every active installer’s board."
              : "No bids submitted yet. Drafts stay private to the installer until they submit."}
          </div>
        ) : (
          bids.map((b) => {
            const price = clientPrice(b.total_ex_gst, feePct);
            return (
              <article key={b.id} className={`card flex flex-col gap-4 p-6 text-sm ${b.status === "awarded" ? "border-ok" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold">{b.contractors?.company_name ?? "Installer"}</h3>
                    <p className="text-muted">
                      {b.contractors?.licence_no ? `Licence ${b.contractors.licence_no} · ` : ""}
                      Submitted {date(b.submitted_at)} · valid {b.validity_days} days
                    </p>
                  </div>
                  <Pill {...BID_STATUS[b.status]} />
                </div>

                <dl className="grid gap-4 rounded-lg bg-canvas p-4 sm:grid-cols-5">
                  <div><dt className="text-muted">Labour</dt><dd className="tabular-nums">{money(b.labour_ex_gst)}</dd></div>
                  <div><dt className="text-muted">Materials</dt><dd className="tabular-nums">{money(b.materials_ex_gst)}</dd></div>
                  <div><dt className="text-muted">Other</dt><dd className="tabular-nums">{money(b.other_ex_gst)}</dd></div>
                  <div><dt className="text-muted">Installer price</dt><dd className="text-lg font-semibold tabular-nums">{moneyCents(price.bid)}</dd></div>
                  <div>
                    <dt className="text-muted">Client price</dt>
                    <dd className="text-lg font-semibold tabular-nums text-brand">{moneyCents(price.client)}</dd>
                    <dd className="text-xs text-muted">incl. {moneyCents(price.fee)} fee</dd>
                  </div>
                </dl>

                <dl className="grid gap-4 sm:grid-cols-3">
                  <div><dt className="text-muted">Can start</dt><dd className="tabular-nums">{date(b.start_date)}</dd></div>
                  <div><dt className="text-muted">Duration</dt><dd>{b.duration_days ? `${b.duration_days} day${b.duration_days === 1 ? "" : "s"}` : "—"}</dd></div>
                  <div><dt className="text-muted">Crew on site</dt><dd>{b.crew_size ?? "—"}</dd></div>
                </dl>

                <details className="rounded-lg border border-line">
                  <summary className="cursor-pointer px-4 py-3 font-medium">Scope and plan</summary>
                  <div className="flex flex-col gap-4 border-t border-line px-4 py-4">
                    <div><h4 className="text-muted">Included</h4><p className="whitespace-pre-wrap">{b.inclusions ?? "—"}</p></div>
                    {b.exclusions && <div><h4 className="text-muted">Excluded</h4><p className="whitespace-pre-wrap">{b.exclusions}</p></div>}
                    {b.assumptions && <div><h4 className="text-muted">Assumptions</h4><p className="whitespace-pre-wrap">{b.assumptions}</p></div>}
                    {b.methodology && <div><h4 className="text-muted">Approach</h4><p className="whitespace-pre-wrap">{b.methodology}</p></div>}
                    {b.plan.length > 0 && (
                      <div>
                        <h4 className="text-muted">Plan</h4>
                        <ol className="mt-1 divide-y divide-line rounded-lg border border-line">
                          {b.plan.map((s, i) => (
                            <li key={i} className="flex justify-between gap-4 px-3 py-2">
                              <span><span className="font-medium">{i + 1}. {s.title}</span>{s.detail ? <span className="text-muted"> — {s.detail}</span> : null}</span>
                              <span className="whitespace-nowrap tabular-nums text-muted">{s.days} day{s.days === 1 ? "" : "s"}</span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </div>
                </details>

                {b.decision_note && <p className="text-muted">Note to installer: {b.decision_note}</p>}

                {canDecide && b.status === "submitted" && (
                  <form action={decideBid} className="flex flex-wrap items-end gap-2 border-t border-line pt-4">
                    <input type="hidden" name="package_id" value={wp.id} />
                    <input type="hidden" name="bid_id" value={b.id} />
                    <label className="field min-w-56 flex-1">
                      <span>Note to installer <small className="font-normal text-muted">(optional)</small></span>
                      <input className="input" id={`note-${b.id}`} name="note" placeholder="A reason helps them bid better next time" />
                    </label>
                    <button className="btn-primary" name="decision" value="award">Award job</button>
                    <button className="btn-ghost" name="decision" value="decline">Decline</button>
                  </form>
                )}
              </article>
            );
          })
        )}
        {withdrawn > 0 && <p className="text-xs text-muted">{withdrawn} bid{withdrawn === 1 ? " was" : "s were"} withdrawn by the installer.</p>}
        {canDecide && bids.some((b) => b.status === "submitted") && (
          <p className="text-xs text-muted">Awarding a bid declines the others and closes the listing. It can’t be undone here.</p>
        )}
      </section>
    </div>
  );
}
