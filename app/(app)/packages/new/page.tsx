import Link from "next/link";
import { db } from "@/lib/db/server";
import { NewPackageForm, type JobOption } from "./form";

type JobQueryRow = {
  id: string; title: string; scope_summary: string | null; trades: string[]; target_date: string | null; status: string;
  contracts: { reference: string; title: string; status: string } | null;
  sites: { suburb: string; state: string } | null;
};

export default async function NewPackagePage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  const { job } = await searchParams;
  const supabase = await db();
  const { data } = await supabase
    .from("jobs")
    .select("id, title, scope_summary, trades, target_date, status, contracts(reference, title, status), sites(suburb, state)")
    .in("status", ["not_started", "scoping", "out_to_bid"])
    .order("created_at", { ascending: false })
    .limit(500)
    .returns<JobQueryRow[]>();

  const jobs: JobOption[] = (data ?? [])
    .filter((j) => j.contracts && !["completed", "cancelled"].includes(j.contracts.status))
    .map((j) => ({
      id: j.id,
      label: `${j.contracts!.reference} · ${j.title}`,
      title: j.title,
      scope: j.scope_summary ?? "",
      trades: j.trades ?? [],
      suburb: j.sites?.suburb ?? "",
      state: j.sites?.state ?? "VIC",
      finishBy: j.target_date ?? "",
    }));

  return (
    <div className="flex flex-col gap-6">
      <Link href="/packages" className="text-sm text-muted hover:text-ink">← Job board</Link>
      <div>
        <h1 className="text-2xl font-semibold">List a job</h1>
        <p className="text-sm text-muted">Installers see only what you write here — never the client’s name or the street address.</p>
      </div>
      {jobs.length ? (
        <NewPackageForm jobs={jobs} initialJobId={jobs.some((j) => j.id === job) ? job! : ""} />
      ) : (
        <div className="card flex flex-col items-start gap-3 p-8">
          <h2 className="font-medium">No jobs ready to list</h2>
          <p className="text-sm text-muted">A listing is built from a job on one of your contracts. Add a contract first.</p>
          <Link href="/contracts/new" className="btn-primary">New contract</Link>
        </div>
      )}
    </div>
  );
}
