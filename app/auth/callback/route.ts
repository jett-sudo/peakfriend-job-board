import { NextResponse, type NextRequest } from "next/server";
import { db, homePath } from "@/lib/db/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  if (code) {
    const supabase = await db();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(await homePath(), request.url));
  }
  return NextResponse.redirect(new URL("/login?error=link-expired", request.url));
}
