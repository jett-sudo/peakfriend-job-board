"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { db, homePath } from "@/lib/db/server";

export type LoginState = { error?: string; sent?: boolean };

export async function signIn(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!email) return { error: "Enter your email" };
  const supabase = await db();

  if (!password) {
    const origin = (await headers()).get("origin") ?? "";
    const { error } = await supabase.auth.signInWithOtp({
      email,
      // Invited installers have no account until their first link, so one is created here.
      // An account with no team or installer record behind it can't see anything.
      options: { shouldCreateUser: true, emailRedirectTo: `${origin}/auth/callback` },
    });
    // Same message whether or not the account exists, so emails can't be probed.
    if (error && error.status !== 400 && error.status !== 422) return { error: "Couldn’t send the link. Try again in a minute." };
    return { sent: true };
  }

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "That email and password don’t match" };
  redirect(await homePath());
}
