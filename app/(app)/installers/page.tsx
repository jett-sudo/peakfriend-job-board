import { db } from "@/lib/db/server";
import type { ContractorRow } from "@/lib/db/rows";
import { INSTALLER_STATUS } from "@/lib/ui/format";
import { Pill } from "@/lib/ui/status-pill";
import { setInstallerStatus } from "../packages/actions";
import { AddInstallerForm } from "./form";

export default async function InstallersPage() {
  const supabase = await db();
  const { data, error } = await supabase
    .from("contractors")
    .select("id, company_name, contact_name, email, phone, abn, licence_no, trades, status, created_at")
    .order("company_name")
    .returns<ContractorRow[]>();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Installers</h1>
        <p className="text-sm text-muted">Everyone here sees every open job. Add an installer and they sign in with their email — no password to set up.</p>
      </div>

      <AddInstallerForm />

      {error ? (
        <p className="error">Installers couldn’t load: {error.message}</p>
      ) : !data?.length ? (
        <div className="card p-8 text-sm text-muted">No installers yet. Add your first one above.</div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Company</th>
                <th className="px-4 py-3 font-medium">Contact</th>
                <th className="px-4 py-3 font-medium">Licence</th>
                <th className="px-4 py-3 font-medium">Trades</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {data.map((c) => (
                <tr key={c.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3 font-medium">{c.company_name}</td>
                  <td className="px-4 py-3">
                    {c.contact_name && <span className="block">{c.contact_name}</span>}
                    <span className="text-muted">{c.email}</span>
                  </td>
                  <td className="px-4 py-3 tabular-nums">{c.licence_no ?? "—"}</td>
                  <td className="px-4 py-3">{c.trades.length ? c.trades.join(" · ") : "—"}</td>
                  <td className="px-4 py-3"><Pill {...INSTALLER_STATUS[c.status]} /></td>
                  <td className="px-4 py-3 text-right">
                    <form action={setInstallerStatus}>
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="status" value={c.status === "suspended" ? "active" : "suspended"} />
                      <button className="text-xs text-muted underline hover:text-ink">
                        {c.status === "suspended" ? "Restore access" : "Suspend"}
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
