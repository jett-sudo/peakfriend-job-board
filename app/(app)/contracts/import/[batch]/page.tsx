import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/server";
import type { ExistingClient } from "@/lib/contracts/matching";
import type { FieldKey, RawRow } from "@/lib/contracts/mapping";
import { ImportMapper } from "./mapper";

type Template = { id: string; name: string; mapping: Partial<Record<FieldKey, string[]>>; stage_map: Record<string, string> };

export default async function ImportBatchPage({ params }: { params: Promise<{ batch: string }> }) {
  const { batch: id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await db();

  const { data: batch } = await supabase
    .from("import_batches")
    .select("id, filename, status, headers, counts")
    .eq("id", id)
    .maybeSingle<{ id: string; filename: string; status: string; headers: string[]; counts: Record<string, number> }>();
  if (!batch) notFound();

  if (batch.status === "committed") {
    return (
      <div className="flex flex-col gap-4">
        <Link href="/contracts/import" className="text-sm text-muted hover:text-ink">← Import</Link>
        <h1 className="text-2xl font-semibold">{batch.filename}</h1>
        <p className="card p-6 text-sm">
          Imported: {batch.counts.created ?? 0} created, {batch.counts.updated ?? 0} updated, {batch.counts.skipped ?? 0} skipped.{" "}
          <Link href="/contracts" className="text-brand underline">View contracts</Link>
        </p>
      </div>
    );
  }

  const [{ data: rows }, { data: clients }, { data: templates }, { data: existing }] = await Promise.all([
    supabase.from("import_rows").select("raw").eq("batch_id", id).order("row_no").returns<{ raw: RawRow }[]>(),
    supabase.from("clients").select("id, name, abn, email").returns<ExistingClient[]>(),
    supabase.from("import_templates").select("id, name, mapping, stage_map").returns<Template[]>(),
    supabase.from("contracts").select("external_source, external_id").not("external_id", "is", null)
      .returns<{ external_source: string; external_id: string }[]>(),
  ]);

  const existingIds: Record<string, string[]> = {};
  for (const e of existing ?? []) (existingIds[e.external_source] ??= []).push(e.external_id);

  return (
    <div className="flex flex-col gap-6">
      <Link href="/contracts/import" className="text-sm text-muted hover:text-ink">← Import</Link>
      <div>
        <h1 className="text-2xl font-semibold">{batch.filename}</h1>
        <p className="text-sm text-muted">{rows?.length ?? 0} rows. Match the columns, choose which stages to bring in, then check the preview.</p>
      </div>
      <ImportMapper
        batchId={batch.id}
        headers={batch.headers}
        rows={(rows ?? []).map((r) => r.raw)}
        clients={clients ?? []}
        templates={templates ?? []}
        existingIds={existingIds}
      />
    </div>
  );
}
