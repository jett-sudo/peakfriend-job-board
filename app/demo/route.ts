import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db/server";
import { DEMO } from "@/lib/demo";

/** Enters the open demo as staff (default) or, with ?as=installer, as the demo installer. */
export async function GET(request: NextRequest) {
  if (!DEMO) return NextResponse.redirect(new URL("/login", request.url));
  const as = request.nextUrl.searchParams.get("as") === "installer" ? "installer" : "staff";
  const home = new URL(as === "installer" ? "/jobs" : "/contracts", request.url);
  const supabase = await db();

  let { data: { user } } = await supabase.auth.getUser();
  if (user && !user.is_anonymous) return NextResponse.redirect(home); // a real account keeps its own access
  if (!user) {
    const { data, error } = await supabase.auth.signInAnonymously();
    if (error) return unavailable();
    user = data.user;
  }
  const { error } = await supabase.rpc("enter_demo", { p_as: as });
  if (error) return unavailable();
  return NextResponse.redirect(home);
}

const unavailable = () =>
  new NextResponse("The demo isn’t available right now. Try again in a minute.", {
    status: 503,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
