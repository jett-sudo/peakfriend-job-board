import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db/server";
import { signInPath } from "@/lib/demo";

export async function POST(request: NextRequest) {
  const supabase = await db();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL(signInPath(), request.url), { status: 303 });
}
