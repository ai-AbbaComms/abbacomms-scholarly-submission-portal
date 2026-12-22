"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { createClient } from "../../lib/supabase/client";

type Mode = "sign-in" | "sign-up" | "forgot-password" | "reset-password";

export function AuthForm({
  mode,
  nextPath = "/account",
  bannerMessage,
}: {
  mode: Mode;
  nextPath?: string;
  bannerMessage?: string;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState(
    bannerMessage === "confirmation-failed"
      ? "That confirmation or reset link has expired. Please sign in or request a new link."
      : bannerMessage === "password-updated"
        ? "Your password has been updated. You can sign in now."
        : ""
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const signingUp = mode === "sign-up";
  const forgot = mode === "forgot-password";
  const resetting = mode === "reset-password";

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
      } else if (forgot) {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/auth/reset-password")}`,
        });
        if (resetError) throw resetError;
        setMessage("If an account exists for that email, a password reset link has been sent.");
      } else if (resetting) {
        if (password !== confirmPassword) {
          throw new Error("Passwords do not match.");
        }
        const { error: updateError } = await supabase.auth.updateUser({ password });
        if (updateError) throw updateError;
        router.replace("/auth/sign-in?message=password-updated");
        router.refresh();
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

  return (
    <section className="auth-card">
      <div className="auth-kicker">
        {signingUp
          ? "AUTHOR & REVIEWER ACCOUNT"
          : forgot
            ? "ACCOUNT RECOVERY"
            : resetting
              ? "SET NEW PASSWORD"
              : "WELCOME BACK"}
      </div>
      <h1>
        {signingUp
          ? "Create your account"
          : forgot
            ? "Reset your password"
            : resetting
              ? "Choose a new password"
              : "Sign in"}
      </h1>
      <p className="auth-intro">
        {signingUp
          ? "Use one account for your AICIC 2027 and AJIC activity. Track Chair, Editor and Administrator access is granted separately."
          : forgot
            ? "Enter the email address associated with your portal account and we will send you a secure reset link."
            : resetting
              ? "Enter a strong new password of at least 12 characters for your portal account."
              : "Sign in to submit manuscripts, complete reviews, or manage programme tracks."}
      </p>
      <form onSubmit={submit}>
        {signingUp && (
          <label>
            Full name
            <input autoComplete="name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        {!resetting && (
          <label>
            Email address
            <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
        )}
        {!forgot && (
          <label>
            {resetting ? "New password" : "Password"}
            <input
              type="password"
              autoComplete={signingUp || resetting ? "new-password" : "current-password"}
              required
              minLength={signingUp || resetting ? 12 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {(signingUp || resetting) && <small>Use at least 12 characters.</small>}
          </label>
        )}
        {resetting && (
          <label>
            Confirm new password
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </label>
        )}
        {error && <p className="auth-alert error" role="alert">{error}</p>}
        {message && <p className="auth-alert success" role="status">{message}</p>}
        <button className="auth-submit" type="submit" disabled={busy}>
          {busy
            ? "Please wait…"
            : signingUp
              ? "Create account"
              : forgot
                ? "Send reset link"
                : resetting
                  ? "Update password"
                  : "Sign in"}
        </button>
      </form>
      {mode === "sign-in" && (
        <p className="auth-switch">
          <Link href="/auth/forgot-password">Forgot your password?</Link>
        </p>
      )}
      {!resetting && (
        <p className="auth-switch">
          {signingUp || forgot ? "Remembered your account?" : "New to the portal?"}{" "}
          <Link href={signingUp || forgot ? "/auth/sign-in" : "/auth/sign-up"}>
            {signingUp || forgot ? "Sign in" : "Create an account"}
          </Link>
        </p>
      )}
      <Link className="auth-back" href="/">← Back to the portal</Link>
    </section>
  );
}
