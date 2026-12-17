import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { signInPath } from "@/lib/demo";

/** Supabase client acting as the signed-in user. RLS applies to every query. */
export async function db() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Called from a Server Component: the middleware refreshes the session instead.
        }
      },
    },
  });
}

export type Staff = { userId: string; orgId: string; role: "admin" | "pm"; name: string | null };

/** The signed-in staff member, or a redirect to /login. Contractors and clients are turned away. */
export async function requireStaff(): Promise<Staff> {
  const supabase = await db();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(signInPath());
  const { data: profile } = await supabase
    .from("profiles")
    .select("org_id, role, full_name")
    .eq("user_id", user.id)
    .single();
  if (!profile || (profile.role !== "admin" && profile.role !== "pm")) redirect(signInPath("no-access"));
  return { userId: user.id, orgId: profile.org_id, role: profile.role, name: profile.full_name };
}

export type Installer = { userId: string; orgId: string; contractorId: string; name: string | null; company: string };

/** The signed-in installer and their company, or a redirect. Staff are sent to their own workspace. */
export async function requireInstaller(): Promise<Installer> {
  const supabase = await db();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(signInPath());
  const { data: profile } = await supabase
    .from("profiles")
    .select("org_id, role, full_name, contractor_id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (profile && (profile.role === "admin" || profile.role === "pm")) redirect("/contracts");
  if (!profile || profile.role !== "contractor" || !profile.contractor_id) redirect(signInPath("no-access"));
  // RLS only returns the company while it is active, so a suspended installer gets nothing.
  const { data: company } = await supabase
    .from("contractors")
    .select("company_name")
    .eq("id", profile.contractor_id)
    .maybeSingle();
  if (!company) redirect(signInPath("no-access"));
  return { userId: user.id, orgId: profile.org_id, contractorId: profile.contractor_id, name: profile.full_name, company: company.company_name };
}

/** Where a signed-in user belongs. Links an invited installer's account on first sign-in. */
export async function homePath(): Promise<string> {
  const supabase = await db();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return signInPath();
  let { data: profile } = await supabase.from("profiles").select("role").eq("user_id", user.id).maybeSingle();
  if (!profile) {
    const { data: claimed } = await supabase.rpc("claim_contractor_invite");
    if (claimed) profile = { role: "contractor" };
  }
  if (profile?.role === "admin" || profile?.role === "pm") return "/contracts";
  if (profile?.role === "contractor") return "/jobs";
  return signInPath("no-access");
}
