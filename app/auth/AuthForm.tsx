"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { createClient } from "../../lib/supabase/client";

type Mode = "sign-in" | "sign-up";

export function AuthForm({ mode, nextPath = "/account" }: { mode: Mode; nextPath?: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signingUp = mode === "sign-up";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const supabase = createClient();
      if (signingUp) {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { display_name: name.trim() },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/account")}`,
          },
        });
        if (signUpError) throw signUpError;
        if (data.session) {
          router.replace("/account");
          router.refresh();
        } else {
          setMessage("Check your inbox for a confirmation link. After confirming your email, sign in to continue.");
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (signInError) throw signInError;
        router.replace(nextPath);
        router.refresh();
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "We couldn’t complete that request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="auth-card">
    <div className="auth-kicker">{signingUp ? "AUTHOR & REVIEWER ACCOUNT" : "WELCOME BACK"}</div>
    <h1>{signingUp ? "Create your account" : "Sign in"}</h1>
    <p className="auth-intro">{signingUp
      ? "Use one account for your AICIC and AJIC activity. Track Chair, Editor and Administrator access is granted separately."
      : "Sign in to access your account and assigned work."}</p>
    <form onSubmit={submit}>
      {signingUp && <label>Full name<input autoComplete="name" required maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>}
      <label>Email address<input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label>Password<input type="password" autoComplete={signingUp ? "new-password" : "current-password"} required minLength={signingUp ? 12 : undefined} value={password} onChange={e => setPassword(e.target.value)} />{signingUp && <small>Use at least 12 characters.</small>}</label>
      {error && <p className="auth-alert error" role="alert">{error}</p>}
      {message && <p className="auth-alert success" role="status">{message}</p>}
      <button className="auth-submit" type="submit" disabled={busy}>{busy ? "Please wait…" : signingUp ? "Create account" : "Sign in"}</button>
    </form>
    <p className="auth-switch">{signingUp ? "Already registered?" : "New to the portal?"} <Link href={signingUp ? "/auth/sign-in" : "/auth/sign-up"}>{signingUp ? "Sign in" : "Create an account"}</Link></p>
    <Link className="auth-back" href="/">← Back to the portal</Link>
  </section>;
}
