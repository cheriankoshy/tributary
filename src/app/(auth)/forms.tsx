"use client";
import { useActionState } from "react";
import Link from "next/link";
import { login, signup } from "./actions";

function Err({ msg }: { msg?: string }) {
  return msg ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{msg}</p> : null;
}

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <label className="block"><span className="label">Email</span><input className="input" name="email" type="email" autoComplete="email" required /></label>
      <label className="block"><span className="label">Password</span><input className="input" name="password" type="password" autoComplete="current-password" required /></label>
      <Err msg={state?.error} />
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Logging in…" : "Log in"}</button>
      <p className="text-center text-sm text-stone-500">New here? <Link className="link" href="/signup">Create a free account</Link></p>
    </form>
  );
}

export function SignupForm({ invite, email, orgName }: { invite?: string; email?: string; orgName?: string }) {
  const [state, action, pending] = useActionState(signup, undefined);
  return (
    <form action={action} className="space-y-4">
      {invite && <input type="hidden" name="invite" value={invite} />}
      <label className="block"><span className="label">Your name</span><input className="input" name="name" autoComplete="name" required /></label>
      <label className="block"><span className="label">Work email</span><input className="input" name="email" type="email" autoComplete="email" defaultValue={email} required /></label>
      <label className="block"><span className="label">Password</span><input className="input" name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
      {invite ? (
        <p className="text-sm text-stone-600">You&apos;ll join <strong>{orgName}</strong>.</p>
      ) : (
        <label className="block"><span className="label">Organization name</span><input className="input" name="orgName" placeholder="e.g. Riverside Literacy Project" required /></label>
      )}
      <Err msg={state?.error} />
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Creating…" : "Create free account"}</button>
      <p className="text-center text-xs text-stone-500">Free forever for small teams. No credit card.</p>
      <p className="text-center text-sm text-stone-500">Already have an account? <Link className="link" href={invite ? `/login?next=/invite/${invite}` : "/login"}>Log in</Link></p>
    </form>
  );
}
