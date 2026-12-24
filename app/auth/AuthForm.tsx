"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { createClient } from "../../lib/supabase/client";
import { evaluatePassword, friendlyAuthError } from "../../lib/password-policy";

type Mode = "sign-in" | "sign-up" | "forgot-password" | "reset-password";

function EyeIcon({ visible }: { visible: boolean }) {
  return visible ? (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24M1 1l22 22" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function MailSentIcon() {
  return (
    <div className="auth-sent-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
        <polyline points="22,6 12,13 2,6" />
      </svg>
    </div>
  );
}

export function AuthForm({
  mode,
  nextPath = "/workspace/author",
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
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [message, setMessage] = useState(
    bannerMessage === "confirmation-failed"
      ? "That confirmation or recovery link has expired. Please sign in or request a fresh link."
      : bannerMessage === "password-updated"
        ? "Your password has been updated. Sign in with your new password."
        : ""
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentState, setSentState] = useState<"signup" | "reset" | null>(null);
  const [canResend, setCanResend] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [recoveryReady, setRecoveryReady] = useState(mode !== "reset-password");
  const [privacyConsent, setPrivacyConsent] = useState(false);

  const signingUp = mode === "sign-up";
  const forgot = mode === "forgot-password";
  const resetting = mode === "reset-password";
  const enforcePolicy = signingUp || resetting;

  const pwCheck = evaluatePassword(password);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (!resetting) return;
    let active = true;
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      if (data.user) {
        setRecoveryReady(true);
      } else {
        setRecoveryReady(false);
        setError("Your password reset link is missing or has expired. Please request a new reset link.");
      }
    });
    return () => {
      active = false;
    };
  }, [resetting]);

  async function handleResend() {
    if (!email.trim() || resendCooldown > 0) return;
    setError("");
    try {
      const supabase = createClient();
      if (sentState === "reset") {
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/auth/reset-password")}`,
        });
        if (resetErr) throw resetErr;
        setMessage(`A new password reset link has been sent to ${email.trim()}.`);
      } else {
        const { error: resendErr } = await supabase.auth.resend({
          type: "signup",
          email: email.trim(),
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/workspace/author")}`,
          },
        });
        if (resendErr) throw resendErr;
        setMessage(`A fresh confirmation email has been sent to ${email.trim()}.`);
      }
      setResendCooldown(60);
    } catch (caught) {
      const mapped = friendlyAuthError(caught instanceof Error ? caught.message : "");
      setError(mapped.message);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    if (enforcePolicy) {
      if (!pwCheck.passed) {
        setError("Password must be at least 8 characters and include uppercase, lowercase, a number, and a symbol.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match. Please re-enter your confirmation password.");
        return;
      }
    }

    setBusy(true);
    try {
      const supabase = createClient();
      if (signingUp) {
        const cleanName = name.trim();
        if (cleanName.length < 2) {
          throw new Error("Please enter your full name.");
        }
        if (!privacyConsent) {
          throw new Error("Please confirm that you have read and agree to the Privacy, Data Protection & Manuscript Confidentiality notice.");
        }
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              display_name: cleanName,
              privacy_consent_at: new Date().toISOString(),
            },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/workspace/author")}`,
          },
        });
        if (signUpError) throw signUpError;
        if (data.session) {
          router.replace("/workspace/author");
          router.refresh();
        } else {
          setSentState("signup");
          setResendCooldown(60);
        }
      } else if (forgot) {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/auth/reset-password")}`,
        });
        if (resetError) throw resetError;
        setSentState("reset");
        setResendCooldown(60);
      } else if (resetting) {
        const { error: updateError } = await supabase.auth.updateUser({ password });
        if (updateError) throw updateError;
        await supabase.auth.signOut();
        router.replace("/auth/sign-in?message=password-updated");
        router.refresh();
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) throw signInError;
        router.replace(nextPath);
        router.refresh();
      }
    } catch (caught) {
      const mapped = friendlyAuthError(caught instanceof Error ? caught.message : "");
      setError(mapped.message);
      if (mapped.unconfirmedEmail) setCanResend(true);
    } finally {
      setBusy(false);
    }
  }

  // Dedicated, zero-clutter "Check your inbox" screen after Sign Up or Forgot Password
  if (sentState) {
    return (
      <section className="auth-card auth-sent-card">
        <MailSentIcon />
        <div className="auth-kicker">
          {sentState === "signup" ? "EMAIL VERIFICATION" : "PASSWORD RECOVERY"}
        </div>
        <h1>{sentState === "signup" ? "Check your inbox" : "Reset link sent"}</h1>
        <p className="auth-sent-copy">
          {sentState === "signup" ? (
            <>
              We have sent an activation link to <strong>{email.trim()}</strong>. Open the email and select{" "}
              <strong>Confirm Email Address</strong> to activate your account.
            </>
          ) : (
            <>
              If an account exists for <strong>{email.trim()}</strong>, we have sent a secure password reset link. Check your inbox and spam folder.
            </>
          )}
        </p>

        {error && <p className="auth-alert error" role="alert">{error}</p>}
        {message && <p className="auth-alert success" role="status">{message}</p>}

        <div className="auth-sent-actions">
          <Link href="/auth/sign-in" className="auth-submit auth-btn-link">
            Proceed to Sign In
          </Link>
          <button
            type="button"
            className="auth-secondary-btn"
            disabled={resendCooldown > 0}
            onClick={handleResend}
          >
            {resendCooldown > 0 ? `Resend email in ${resendCooldown}s` : "Resend email"}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="auth-card">
      <div className="auth-kicker">
        {signingUp
          ? "RESEARCHER REGISTRATION"
          : forgot
            ? "ACCOUNT RECOVERY"
            : resetting
              ? "PASSWORD UPDATE"
              : "SCHOLARLY PORTAL ACCESS"}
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
          ? "Register once for AICIC 2027 and AJIC submissions and peer reviews. Committee roles are assigned by administrators."
          : forgot
            ? "Enter the email address linked to your account and we will send you a secure recovery link."
            : resetting
              ? "Create a strong new password meeting all security requirements below."
              : "Sign in to manage your manuscripts, complete peer reviews, or access your committee workspace."}
      </p>

      <form onSubmit={submit}>
        {signingUp && (
          <div className="auth-field">
            <label htmlFor="auth-name">Full name</label>
            <input
              id="auth-name"
              autoComplete="name"
              required
              minLength={2}
              maxLength={120}
              placeholder="e.g. Dr. Amina Bello"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
        )}

        {!resetting && (
          <div className="auth-field">
            <label htmlFor="auth-email">Email address</label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              required
              placeholder="researcher@university.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        )}

        {!forgot && (
          <div className="auth-field">
            <div className="auth-label-row">
              <label htmlFor="auth-password">{resetting ? "New password" : "Password"}</label>
              {mode === "sign-in" && (
                <Link href="/auth/forgot-password" className="auth-forgot-link">
                  Forgot password?
                </Link>
              )}
            </div>
            <div className="auth-input-wrap">
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                autoComplete={enforcePolicy ? "new-password" : "current-password"}
                required
                minLength={enforcePolicy ? 8 : undefined}
                placeholder={enforcePolicy ? "Min. 8 chars with A-Z, a-z, 0-9 & symbol" : "Enter your password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="auth-eye-btn"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((v) => !v)}
              >
                <EyeIcon visible={showPassword} />
              </button>
            </div>

            {enforcePolicy && (
              <div className="pw-meter" aria-live="polite">
                <div className="pw-meter-top">
                  <span>Password strength</span>
                  {password.length > 0 && (
                    <strong className={`s${pwCheck.score}`}>{pwCheck.label}</strong>
                  )}
                </div>
                <div className="pw-bars" aria-hidden="true">
                  {[1, 2, 3, 4].map((lvl) => (
                    <span key={lvl} className={pwCheck.score >= lvl ? `on s${pwCheck.score}` : ""} />
                  ))}
                </div>
                <ul className="pw-checks">
                  <li className={pwCheck.minLength ? "ok" : ""}><i>{pwCheck.minLength ? "✓" : "•"}</i>8+ characters</li>
                  <li className={pwCheck.hasUpper ? "ok" : ""}><i>{pwCheck.hasUpper ? "✓" : "•"}</i>Uppercase (A–Z)</li>
                  <li className={pwCheck.hasLower ? "ok" : ""}><i>{pwCheck.hasLower ? "✓" : "•"}</i>Lowercase (a–z)</li>
                  <li className={pwCheck.hasNumber ? "ok" : ""}><i>{pwCheck.hasNumber ? "✓" : "•"}</i>Number (0–9)</li>
                  <li className={pwCheck.hasSymbol ? "ok" : ""}><i>{pwCheck.hasSymbol ? "✓" : "•"}</i>Symbol (!@#$…)</li>
                </ul>
              </div>
            )}
          </div>
        )}

        {enforcePolicy && (
          <div className="auth-field">
            <label htmlFor="auth-confirm">Confirm password</label>
            <div className="auth-input-wrap">
              <input
                id="auth-confirm"
                type={showConfirm ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={8}
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
              <button
                type="button"
                className="auth-eye-btn"
                aria-label={showConfirm ? "Hide confirmation password" : "Show confirmation password"}
                onClick={() => setShowConfirm((v) => !v)}
              >
                <EyeIcon visible={showConfirm} />
              </button>
            </div>
            {confirmPassword.length > 0 && (
              <span className={`pw-match ${passwordsMatch ? "ok" : "bad"}`}>
                {passwordsMatch ? "✓ Passwords match" : "Passwords do not match"}
              </span>
            )}
          </div>
        )}

        {signingUp && (
          <label className="auth-consent-field" htmlFor="auth-privacy-consent">
            <input
              id="auth-privacy-consent"
              type="checkbox"
              required
              checked={privacyConsent}
              onChange={(e) => setPrivacyConsent(e.target.checked)}
            />
            <span>
              I have read and agree to the{" "}
              <Link href="/privacy" target="_blank" rel="noreferrer">
                Privacy, Data Protection &amp; Manuscript Confidentiality
              </Link>{" "}
              notice and{" "}
              <Link href="/policies" target="_blank" rel="noreferrer">
                Publication Ethics &amp; Policies
              </Link>
              .
            </span>
          </label>
        )}

        {error && <p className="auth-alert error" role="alert">{error}</p>}
        {message && <p className="auth-alert success" role="status">{message}</p>}

        {canResend && email.trim() && (
          <div className="auth-resend-box">
            <span>Need a fresh confirmation link?</span>
            <button
              type="button"
              className="auth-resend-btn"
              disabled={resendCooldown > 0}
              onClick={handleResend}
            >
              {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend email"}
            </button>
          </div>
        )}

        <button
          className="auth-submit"
          type="submit"
          disabled={busy || (resetting && !recoveryReady)}
        >
          {busy
            ? "Please wait…"
            : signingUp
              ? "Create account"
              : forgot
                ? "Send password reset link"
                : resetting
                  ? "Update password"
                  : "Sign in"}
        </button>
      </form>

      <div className="auth-footer-links">
        {resetting ? (
          <Link href="/auth/forgot-password">Request a new reset link</Link>
        ) : (
          <span>
            {signingUp || forgot ? "Already have an account?" : "New to the portal?"}{" "}
            <Link href={signingUp || forgot ? "/auth/sign-in" : "/auth/sign-up"}>
              {signingUp || forgot ? "Sign in" : "Create an account"}
            </Link>
          </span>
        )}
      </div>
    </section>
  );
}
