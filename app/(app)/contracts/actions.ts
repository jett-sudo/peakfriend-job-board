"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, requireStaff } from "@/lib/db/server";
import { createContractSchema } from "@/lib/contracts/schemas";

export type CreateState = { errors?: Record<string, string>; formError?: string };

export async function createContract(_: CreateState, form: FormData): Promise<CreateState> {
  await requireStaff();
  let input: unknown;
  try {
    input = JSON.parse(String(form.get("payload") ?? "{}"));
  } catch {
    return { formError: "The form couldn’t be read. Refresh and try again." };
  }

  const parsed = createContractSchema.safeParse(input);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".");
      errors[key] ??= issue.message;
    }
    return { errors };
  }

  const supabase = await db();
  const { data, error } = await supabase.rpc("create_contract", { payload: parsed.data });
  if (error) {
    // Postgres messages from the RPC are written for people; others are not.
    const known = ["P0002", "23514", "22023", "42501"].includes(error.code ?? "");
    return { formError: known ? error.message : "The contract couldn’t be saved. Nothing was created — try again." };
  }

  revalidatePath("/contracts");
  redirect(`/contracts/${data}`);
}
