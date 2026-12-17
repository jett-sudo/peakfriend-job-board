import { redirect } from "next/navigation";
import { DEMO } from "@/lib/demo";
import { LoginForm } from "./form";

const NOTICES: Record<string, string> = {
  "no-access": "This account isn’t set up yet. Ask your PeakFriend contact to add this email, then sign in again.",
  "link-expired": "That sign-in link has expired. Request a new one below.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (DEMO) redirect("/demo");
  const { error } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="card w-full max-w-sm p-8">
        <h1 className="mb-1 text-xl font-semibold">Sign in</h1>
        <p className="mb-6 text-sm text-muted">For the PeakFriend team and approved installers.</p>
        <LoginForm notice={error ? NOTICES[error] : undefined} />
      </div>
    </main>
  );
}
