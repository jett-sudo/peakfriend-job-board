import { db } from "@/lib/db/server";
import type { ClientRow, SiteRow } from "@/lib/db/rows";
import { NewContractForm } from "./form";

export default async function NewContractPage() {
  const supabase = await db();
  const [{ data: clients }, { data: sites }] = await Promise.all([
    supabase.from("clients").select("id, name, type, abn, email, phone").order("name").returns<ClientRow[]>(),
    supabase.from("sites").select("id, client_id, label, street, suburb, state, postcode, access_notes").returns<SiteRow[]>(),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">New contract</h1>
        <p className="text-sm text-muted">Client, site and the agreed work. Everything is saved together or not at all.</p>
      </div>
      <NewContractForm clients={clients ?? []} sites={sites ?? []} />
    </div>
  );
}
