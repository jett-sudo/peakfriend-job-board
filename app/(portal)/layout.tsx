import Link from "next/link";
import { DEMO } from "@/lib/demo";
import { DemoBar } from "@/lib/ui/demo-bar";
import { requireInstaller } from "@/lib/db/server";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const installer = await requireInstaller();
  return (
    <div className="min-h-screen">
      <DemoBar view="installer" />
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/jobs" className="font-semibold text-brand">PeakFriend</Link>
          <nav className="flex gap-4 text-sm">
            <Link href="/jobs" className="hover:text-brand">Open jobs</Link>
            <Link href="/my-bids" className="hover:text-brand">My bids</Link>
          </nav>
          <form action="/auth/signout" method="post" className="ml-auto flex items-center gap-3 text-sm text-muted">
            <span className="hidden sm:inline">{installer.company}</span>
            {!DEMO && <button className="hover:text-ink">Sign out</button>}
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6 sm:py-8">{children}</main>
    </div>
  );
}
