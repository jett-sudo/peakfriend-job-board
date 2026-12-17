"use client";

import { useActionState } from "react";
import { signIn, type LoginState } from "./actions";

export function LoginForm({ notice }: { notice?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {});
  if (state.sent) {
    return <p className="text-sm">Check your email for a sign-in link. It expires in an hour.</p>;
  }
  return (
    <form action={action} className="flex flex-col gap-4">
      {notice && <p className="rounded-lg bg-brand-soft px-3 py-2 text-sm">{notice}</p>}
      <label className="field">
        <span>Email</span>
        <input className="input" id="email" name="email" type="email" autoComplete="email" required />
      </label>
      <label className="field">
        <span>Password</span>
        <input className="input" id="password" name="password" type="password" autoComplete="current-password" />
        <small className="text-muted">Leave blank to get a sign-in link by email.</small>
      </label>
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
