import Link from "next/link";
import { DEMO } from "@/lib/demo";

/** A slim notice above the header while the open demo is on, with a switch between the two views. */
export function DemoBar({ view }: { view: "staff" | "installer" }) {
  if (!DEMO) return null;
  const other = view === "staff" ? { as: "installer", label: "See the installer view" } : { as: "staff", label: "See the PeakFriend view" };
  return (
    <div className="bg-brand px-4 py-2 text-center text-sm text-white">
      Demo with test data — anyone with this link can see and change it.{" "}
      <Link href={`/demo?as=${other.as}`} prefetch={false} className="font-medium underline underline-offset-2">
        {other.label} →
      </Link>
    </div>
  );
}
