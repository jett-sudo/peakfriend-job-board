"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, requireInstaller } from "@/lib/db/server";
import { bidDraftSchema, bidSubmitSchema, flattenErrors } from "@/lib/bids/schemas";

export type BidState = { errors?: Record<string, string>; formError?: string; saved?: boolean };

const KNOWN = ["P0002", "22023", "42501", "55000"];

export async function saveBid(_: BidState, form: FormData): Promise<BidState> {
  await requireInstaller();
  const packageId = String(form.get("package_id") ?? "");
  const submit = form.get("intent") === "submit";
  let input: unknown;
  try {
    input = JSON.parse(String(form.get("payload") ?? "{}"));
  } catch {
    return { formError: "The form couldn’t be read. Refresh and try again." };
  }

  const parsed = (submit ? bidSubmitSchema : bidDraftSchema).safeParse(input);
  if (!parsed.success) return { errors: flattenErrors(parsed.error) };

  const supabase = await db();
  const { error } = await supabase.rpc("save_bid", { p_work_package: packageId, p_bid: parsed.data, p_submit: submit });
  if (error) {
    return { formError: KNOWN.includes(error.code ?? "") ? error.message : "Your bid couldn’t be saved. Nothing was changed — try again." };
  }

  revalidatePath("/jobs");
  revalidatePath("/my-bids");
  revalidatePath(`/jobs/${packageId}`);
  if (submit) redirect(`/jobs/${packageId}?submitted=1`);
  return { saved: true };
}

export async function withdrawBid(form: FormData): Promise<void> {
  await requireInstaller();
  const packageId = String(form.get("package_id") ?? "");
  const supabase = await db();
  await supabase.rpc("withdraw_bid", { p_bid: String(form.get("bid_id") ?? "") });
  revalidatePath("/jobs");
  revalidatePath("/my-bids");
  redirect(`/jobs/${packageId}`);
}
