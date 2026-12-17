import Link from "next/link";
import { db } from "@/lib/db/server";
import { date } from "@/lib/ui/format";
import { UploadForm } from "./upload-form";

type Batch = { id: string; filename: string; status: string; counts: Record<string, number>; created_at: string };

export default async function ImportPage() {
  const supabase = await db();
  const { data: batches } = await supabase
    .from("import_batches")
    .select("id, filename, status, counts, created_at")
    .order("created_at", { ascending: false })
    .limit(10)
    .returns<Batch[]>();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Import contracts</h1>
        <p className="max-w-2xl text-sm text-muted">
          Upload a CSV or Excel file. A HubSpot deals export is recognised automatically. You’ll check every row
          before anything is saved, and importing the same file again updates contracts instead of duplicating them.
        </p>
      </div>
      <UploadForm />
      <details className="card p-6 text-sm">
        <summary className="cursor-pointer font-medium">How to export deals from HubSpot</summary>
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-muted">
          <li>In HubSpot, open CRM → Deals and choose the Installation or Servicing pipeline (or all deals).</li>
          <li>Add the columns Pipeline, Deal Stage, Amount, Close Date, Create Date and Associated Company.</li>
          <li>Choose Export, pick CSV, and include all properties in the view.</li>
        </ol>
      </details>

      {!!batches?.length && (
        <section className="flex flex-col gap-3">
          <h2 className="font-semibold">Recent imports</h2>
          <ul className="card divide-y divide-line text-sm">
            {batches.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3">
                <Link href={`/contracts/import/${b.id}`} className="font-medium hover:text-brand">{b.filename}</Link>
                <span className="text-muted">
                  {b.status === "committed"
                    ? `${b.counts.created ?? 0} created · ${b.counts.updated ?? 0} updated · ${b.counts.skipped ?? 0} skipped`
                    : "Not imported yet"}{" "}
                  · {date(b.created_at)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
