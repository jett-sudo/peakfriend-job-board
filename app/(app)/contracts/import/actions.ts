"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, requireStaff } from "@/lib/db/server";
import { parseSheet } from "@/lib/contracts/parse-file";
import { mapRows, missingRequired, summarise, type Mapping, type RawRow, type StageMap, type StageTarget } from "@/lib/contracts/mapping";
import type { ExistingClient } from "@/lib/contracts/matching";

export type UploadState = { error?: string };

export async function uploadImport(_: UploadState, form: FormData): Promise<UploadState> {
  const staff = await requireStaff();
  const file = form.get("file");
  if (!(file instanceof File) || !file.name) return { error: "Choose a file to upload" };

  let sheet;
  try {
    sheet = await parseSheet(file);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "That file couldn’t be read" };
  }

  const supabase = await db();
  const safeName = file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 120);
  const path = `${staff.orgId}/${crypto.randomUUID()}/${safeName}`;
  const { error: upErr } = await supabase.storage.from("imports").upload(path, file, { contentType: file.type || undefined });
  if (upErr) return { error: "The file couldn’t be stored. Try again." };

  const { data: batch, error: bErr } = await supabase
    .from("import_batches")
    .insert({ filename: file.name, storage_path: path, headers: sheet.headers })
    .select("id")
    .single();
  if (bErr || !batch) return { error: "The import couldn’t be started. Try again." };

  for (let i = 0; i < sheet.rows.length; i += 500) {
    const chunk = sheet.rows.slice(i, i + 500).map((raw, j) => ({ batch_id: batch.id, row_no: i + j + 1, raw }));
    const { error } = await supabase.from("import_rows").insert(chunk);
    if (error) {
      await supabase.from("import_batches").delete().eq("id", batch.id);
      return { error: "The rows couldn’t be saved. Nothing was imported — try again." };
    }
  }

  redirect(`/contracts/import/${batch.id}`);
}

export type CommitState = { error?: string };

const TARGETS: StageTarget[] = ["draft", "active", "on_hold", "completed", "cancelled", "skip"];

export async function commitImport(_: CommitState, form: FormData): Promise<CommitState> {
  await requireStaff();
  const batchId = String(form.get("batch_id") ?? "");
  let mapping: Mapping, stageMap: StageMap, expected: ReturnType<typeof summarise>;
  try {
    mapping = JSON.parse(String(form.get("mapping")));
    stageMap = JSON.parse(String(form.get("stage_map")));
    expected = JSON.parse(String(form.get("expected")));
  } catch {
    return { error: "The import settings couldn’t be read. Refresh and try again." };
  }
  const externalSource = form.get("external_source") === "hubspot" ? "hubspot" : "csv";
  if (Object.values(stageMap).some((t) => !TARGETS.includes(t))) return { error: "Unknown stage setting" };
  const missing = missingRequired(mapping);
  if (missing.length) return { error: "Map the required columns first" };

  const supabase = await db();
  const [{ data: batch }, { data: rows }, { data: clients }, { data: existing }] = await Promise.all([
    supabase.from("import_batches").select("id, headers, status").eq("id", batchId).single(),
    supabase.from("import_rows").select("row_no, raw").eq("batch_id", batchId).order("row_no").returns<{ row_no: number; raw: RawRow }[]>(),
    supabase.from("clients").select("id, name, abn, email").returns<ExistingClient[]>(),
    supabase.from("contracts").select("external_id").eq("external_source", externalSource).returns<{ external_id: string }[]>(),
  ]);
  if (!batch || !rows) return { error: "This import no longer exists" };
  if (batch.status === "committed") return { error: "This import has already been committed" };
  const headers = new Set<string>(batch.headers);
  if (Object.values(mapping).some((h) => h && !headers.has(h))) return { error: "A mapped column isn’t in the file" };

  // Recompute on the server: the browser preview is never trusted.
  const results = mapRows(rows.map((r) => r.raw), {
    mapping,
    stageMap,
    clients: clients ?? [],
    existingExternalIds: new Set((existing ?? []).map((e) => e.external_id)),
  });
  const actual = summarise(results);
  if (actual.create !== expected.create || actual.update !== expected.update) {
    return { error: "Your contracts changed since this preview was made. Review the new preview and import again." };
  }

  const { error: stageErr } = await supabase.rpc("stage_import", {
    p_batch: batchId,
    p_mapping: mapping,
    p_stage_map: stageMap,
    p_external_source: externalSource,
    p_rows: results.map((r) => ({ row_no: r.row_no, mapped: r.mapped, errors: r.errors, action: r.action })),
  });
  if (stageErr) return { error: `The import couldn’t be checked: ${stageErr.message}` };

  const { error: commitErr } = await supabase.rpc("commit_import", { p_batch: batchId });
  if (commitErr) return { error: `Nothing was imported. ${commitErr.message}` };

  revalidatePath("/contracts");
  redirect(`/contracts?imported=${batchId}`);
}
