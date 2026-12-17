import Link from "next/link";
import { DEMO } from "@/lib/demo";
import { DemoBar } from "@/lib/ui/demo-bar";
import { requireStaff } from "@/lib/db/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  return (
    <div className="min-h-screen">
      <DemoBar view="staff" />
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/contracts" className="font-semibold text-brand">PeakFriend</Link>
          <nav className="flex gap-4 text-sm">
            <Link href="/contracts" className="hover:text-brand">Contracts</Link>
            <Link href="/packages" className="hover:text-brand">Job board</Link>
            <Link href="/installers" className="hover:text-brand">Installers</Link>
            <Link href="/contracts/import" className="hover:text-brand">Import</Link>
          </nav>
          <form action="/auth/signout" method="post" className="ml-auto flex items-center gap-3 text-sm text-muted">
            <span>{staff.name ?? "Signed in"}</span>
            {!DEMO && <button className="hover:text-ink">Sign out</button>}
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
