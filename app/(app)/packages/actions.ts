"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, requireStaff } from "@/lib/db/server";
import { contractorSchema, flattenErrors, workPackageSchema } from "@/lib/bids/schemas";

export type FormState = { errors?: Record<string, string>; formError?: string; ok?: string };

// Messages raised by our own database functions are written for people.
const KNOWN = ["P0002", "23514", "22023", "42501", "55000"];
const friendly = (error: { code?: string; message: string }, fallback: string) =>
  KNOWN.includes(error.code ?? "") ? error.message : fallback;

function readPayload(form: FormData): unknown | null {
  try {
    return JSON.parse(String(form.get("payload") ?? "{}"));
  } catch {
    return null;
  }
}

export async function createWorkPackage(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const input = readPayload(form);
  if (!input) return { formError: "The form couldn’t be read. Refresh and try again." };
  const parsed = workPackageSchema.safeParse(input);
  if (!parsed.success) return { errors: flattenErrors(parsed.error) };

  const supabase = await db();
  const { data, error } = await supabase.from("work_packages").insert(parsed.data).select("id").single();
  if (error) return { formError: friendly(error, "The listing couldn’t be saved. Nothing was created — try again.") };

  if (form.get("intent") === "publish") {
    const { error: publishError } = await supabase.rpc("set_work_package_status", { p_id: data.id, p_status: "open" });
    if (publishError) {
      revalidatePath("/packages");
      redirect(`/packages/${data.id}?notice=saved-draft`);
    }
  }
  revalidatePath("/packages");
  redirect(`/packages/${data.id}`);
}

export async function setPackageStatus(form: FormData): Promise<void> {
  await requireStaff();
  const id = String(form.get("id") ?? "");
  const status = String(form.get("status") ?? "");
  const supabase = await db();
  const { error } = await supabase.rpc("set_work_package_status", { p_id: id, p_status: status });
  revalidatePath("/packages");
  revalidatePath(`/packages/${id}`);
  redirect(`/packages/${id}${error ? `?error=${encodeURIComponent(friendly(error, "That change couldn’t be made. Try again."))}` : ""}`);
}

export async function decideBid(form: FormData): Promise<void> {
  await requireStaff();
  const packageId = String(form.get("package_id") ?? "");
  const bidId = String(form.get("bid_id") ?? "");
  const note = String(form.get("note") ?? "");
  const award = form.get("decision") === "award";
  const supabase = await db();
  const { error } = await supabase.rpc(award ? "award_bid" : "decline_bid", { p_bid: bidId, p_note: note });
  revalidatePath("/packages");
  revalidatePath(`/packages/${packageId}`);
  redirect(`/packages/${packageId}${error ? `?error=${encodeURIComponent(friendly(error, "That decision couldn’t be saved. Try again."))}` : ""}`);
}

export async function addInstaller(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const input = readPayload(form);
  if (!input) return { formError: "The form couldn’t be read. Refresh and try again." };
  const parsed = contractorSchema.safeParse(input);
  if (!parsed.success) return { errors: flattenErrors(parsed.error) };

  const supabase = await db();
  const { error } = await supabase.from("contractors").insert(parsed.data);
  if (error) {
    if (error.code === "23505") return { errors: { email: "An installer with this email is already on your list" } };
    return { formError: friendly(error, "The installer couldn’t be added. Try again.") };
  }
  revalidatePath("/installers");
  return { ok: `${parsed.data.company_name} added. They can now sign in with ${parsed.data.email}.` };
}

export async function setInstallerStatus(form: FormData): Promise<void> {
  await requireStaff();
  const id = String(form.get("id") ?? "");
  const status = form.get("status") === "suspended" ? "suspended" : "active";
  const supabase = await db();
  await supabase.from("contractors").update({ status }).eq("id", id);
  revalidatePath("/installers");
}
