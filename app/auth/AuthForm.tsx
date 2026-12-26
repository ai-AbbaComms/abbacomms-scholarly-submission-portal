"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { createClient } from "../../lib/supabase/client";
import { evaluatePassword, friendlyAuthError } from "../../lib/password-policy";
import { isValidOrcid } from "../../lib/privacy";
import { describeAuthPathway } from "../../lib/auth-next";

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
  const [orcid, setOrcid] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [message, setMessage] = useState(
    bannerMessage === "confirmation-failed"
      ? "That confirmation or recovery link has expired (links expire after 1 hour and are single-use). Please sign in or request a fresh link."
      : bannerMessage === "password-updated"
        ? "Your password has been updated. Sign in with your new password."
        : ""
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [sentState, setSentState] = useState<"signup" | "reset" | null>(null);
  const [canResend, setCanResend] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [recoveryReady, setRecoveryReady] = useState(mode !== "reset-password");
  const [privacyConsent, setPrivacyConsent] = useState(false);

  const signingUp = mode === "sign-up";
  const forgot = mode === "forgot-password";
  const resetting = mode === "reset-password";
  const enforcePolicy = signingUp || resetting;
  const cooldownStorageKey =
    forgot || sentState === "reset"
      ? "asp-auth-cooldown-reset"
      : signingUp || sentState === "signup"
        ? "asp-auth-cooldown-signup"
        : null;

  function startCooldown(seconds = 60, explicitKey?: string | null) {
    const secs = Math.max(1, Math.round(seconds));
    setResendCooldown(secs);
    const key = explicitKey !== undefined ? explicitKey : cooldownStorageKey;
    if (!key) return;
    try {
      sessionStorage.setItem(key, String(Date.now() + secs * 1000));
    } catch {
      // Ignore storage restrictions
    }
  }

  const pathwayContext = useMemo(() => describeAuthPathway(nextPath), [nextPath]);
  const hasCustomNext = nextPath !== "/workspace/author";
  const nextQuery = hasCustomNext ? `?next=${encodeURIComponent(nextPath)}` : "";

  const pwCheck = evaluatePassword(password);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;
  const trimmedOrcid = orcid.trim();
  const orcidValid = trimmedOrcid.length === 0 || isValidOrcid(trimmedOrcid);

  // Field-level inline validation (untouched fields are never marked invalid)
  const nameError =
    signingUp && (touched.name || submitted) && name.trim().length < 2
      ? "Please enter your full name (at least 2 characters)."
      : "";
  const emailError =
    !resetting && (touched.email || submitted) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
      ? "Please enter a valid email address."
      : "";
  const orcidError =
    signingUp && (touched.orcid || submitted) && trimmedOrcid.length > 0 && !orcidValid
      ? "Invalid ORCID iD or check digit. Use 0000-0002-1825-0097 format or leave blank."
      : "";
  const passwordError =
    !forgot && (touched.password || submitted)
      ? password.length === 0
        ? "Please enter your password."
        : enforcePolicy && !pwCheck.passed
          ? "Password must be at least 8 characters with uppercase, lowercase, a number, and a symbol."
          : ""
      : "";
  const confirmError =
    enforcePolicy && (touched.confirm || submitted) && (confirmPassword.length === 0 || password !== confirmPassword)
      ? "Passwords do not match. Re-enter the same password."
      : "";
  const consentError =
    signingUp && submitted && !privacyConsent
      ? "Please confirm that you have read and agree to the Privacy Policy and Publication Ethics."
      : "";

  // Restore any active 60s cooldown if a hurried user refreshes or clicks Back right after requesting a link
  useEffect(() => {
    if (!cooldownStorageKey) return;
    try {
      const rawUntil = sessionStorage.getItem(cooldownStorageKey);
      if (!rawUntil) return;
      const remaining = Math.ceil((Number(rawUntil) - Date.now()) / 1000);
      if (remaining > 0 && remaining <= 300) {
        setResendCooldown(remaining);
      } else {
        sessionStorage.removeItem(cooldownStorageKey);
      }
    } catch {
      // Ignore storage restrictions
    }
  }, [cooldownStorageKey]);

  useEffect(() => {
    if (resendCooldown <= 0) {
      if (cooldownStorageKey) {
        try {
          sessionStorage.removeItem(cooldownStorageKey);
        } catch {
          // Ignore storage restrictions
        }
      }
      return;
    }
    const timer = setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown, cooldownStorageKey]);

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
        setError("Your password reset link is missing or has expired (links expire after 1 hour). Please request a new reset link.");
      }
    });
    return () => {
      active = false;
    };
  }, [resetting]);

  async function handleResend() {
    if (!email.trim() || resending || resendCooldown > 0) return;
    setError("");
    setResending(true);
    try {
      const supabase = createClient();
      if (sentState === "reset") {
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/auth/reset-password")}`,
        });
        if (resetErr) throw resetErr;
        setMessage(`A fresh password reset link has been sent to ${email.trim()}. Check spam/junk if it does not arrive within 2 minutes.`);
        startCooldown(60, "asp-auth-cooldown-reset");
      } else {
        const { error: resendErr } = await supabase.auth.resend({
          type: "signup",
          email: email.trim(),
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
          },
        });
        if (resendErr) throw resendErr;
        setMessage(`A fresh confirmation email has been sent to ${email.trim()}.`);
        startCooldown(60, "asp-auth-cooldown-signup");
      }
    } catch (caught) {
      const mapped = friendlyAuthError(caught instanceof Error ? caught.message : "");
      setError(mapped.message);
      if (mapped.rateLimited) {
        startCooldown(mapped.retryAfterSeconds || 60);
      }
    } finally {
      setResending(false);
    }
  }

  function focusInvalidField(fieldId: string) {
    requestAnimationFrame(() => {
      const el = document.getElementById(fieldId);
      if (el instanceof HTMLElement) {
        el.focus();
      }
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    setError("");
    setMessage("");

    if (signingUp && name.trim().length < 2) {
      setError("Please enter your full name.");
      focusInvalidField("auth-name");
      return;
    }
    if (!resetting && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Please enter a valid email address.");
      focusInvalidField("auth-email");
      return;
    }
    if (signingUp && trimmedOrcid.length > 0 && !isValidOrcid(trimmedOrcid)) {
      setError("Please enter a valid 16-digit ORCID iD (e.g. 0000-0002-1825-0097) or leave the optional ORCID field blank.");
      focusInvalidField("auth-orcid");
      return;
    }
    if (!forgot && password.length === 0) {
      setError("Please enter your password.");
      focusInvalidField("auth-password");
      return;
    }
    if (enforcePolicy) {
      if (!pwCheck.passed) {
        setError("Password must be at least 8 characters and include uppercase, lowercase, a number, and a symbol.");
        focusInvalidField("auth-password");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match. Please re-enter your confirmation password.");
        focusInvalidField("auth-confirm");
        return;
      }
    }
    if (signingUp && !privacyConsent) {
      setError("Please confirm that you have read and agree to the Privacy Policy & Manuscript Confidentiality notice.");
      focusInvalidField("auth-privacy-consent");
      return;
    }

    setBusy(true);
    try {
      const supabase = createClient();
      if (signingUp) {
        const cleanName = name.trim();
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              display_name: cleanName,
              privacy_consent_at: new Date().toISOString(),
              ...(trimmedOrcid ? { orcid: trimmedOrcid.toUpperCase() } : {}),
            },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
          },
        });
        if (signUpError) throw signUpError;
        if (data.session) {
          router.replace(nextPath);
          router.refresh();
        } else {
          setSentState("signup");
          startCooldown(60, "asp-auth-cooldown-signup");
        }
      } else if (forgot) {
        if (resendCooldown > 0) {
          setError(`A reset link was already sent. Please check your inbox (and spam/junk folder) or wait ${resendCooldown} seconds before requesting another.`);
          return;
        }
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/auth/reset-password")}`,
        });
        if (resetError) throw resetError;
        setSentState("reset");
        startCooldown(60, "asp-auth-cooldown-reset");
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
      if (mapped.rateLimited) {
        startCooldown(mapped.retryAfterSeconds || 60);
      }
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
              <strong>Confirm Email Address</strong> to activate your account
              {pathwayContext ? ` and continue to ${pathwayContext.label}` : ""}.
            </>
          ) : (
            <>
              If an account exists for <strong>{email.trim()}</strong>, we have sent a single-use password reset link from{" "}
              <strong>AbbaComms Scholarly Portal (ASP)</strong>.
            </>
          )}
        </p>

        <div className="auth-sent-guidance">
          <p>
            <strong>Helpful guidance:</strong> Check your <strong>spam or junk folder</strong> if the message does not arrive within 2 minutes. Confirmation and recovery links <strong>expire after 1 hour</strong> and can be used once.
          </p>
          {resendCooldown > 0 && (
            <p aria-live="polite" style={{ marginTop: 8 }}>
              To keep delivery fast and avoid duplicate links, you can request another email in <strong>{resendCooldown}s</strong>.
            </p>
          )}
        </div>

        {error && <p className="auth-alert error" role="alert">{error}</p>}
        {message && <p className="auth-alert success" role="status">{message}</p>}

        <div className="auth-sent-actions">
          <Link href={`/auth/sign-in${nextQuery}`} className="auth-submit auth-btn-link">
            Proceed to Sign In
          </Link>
          <button
            type="button"
            className="auth-secondary-btn"
            disabled={resending || resendCooldown > 0}
            onClick={handleResend}
          >
            {resending
              ? "Sending…"
              : resendCooldown > 0
                ? `Resend email in ${resendCooldown}s`
                : "Resend email"}
          </button>
        </div>
      </section>
    );
  }

  const alternatePathwayHref =
    pathwayContext?.programme === "AICIC"
      ? `${signingUp ? "/auth/sign-up" : "/auth/sign-in"}?next=${encodeURIComponent("/workspace/author?section=new&programme=AJIC")}`
      : pathwayContext?.programme === "AJIC"
        ? `${signingUp ? "/auth/sign-up" : "/auth/sign-in"}?next=${encodeURIComponent("/workspace/author?section=new&programme=AICIC")}`
        : "/#pathways";

  return (
    <section className="auth-card">
      <Link href="/" className="auth-top-back">
        ← Back to AbbaComms Scholarly Portal
      </Link>

      {(mode === "sign-in" || mode === "sign-up") && pathwayContext && (
        <div className="auth-context-banner" role="region" aria-label="Selected submission pathway">
          <div className="auth-context-head">
            <span className="auth-context-pill">Selected pathway</span>
            <Link href={alternatePathwayHref} className="auth-change-pathway">
              {pathwayContext.programme === "AICIC"
                ? "Switch to AJIC"
                : pathwayContext.programme === "AJIC"
                  ? "Switch to AICIC"
                  : "Change pathway"}
            </Link>
          </div>
          <strong>{pathwayContext.label}</strong>
          <small>{pathwayContext.sublabel}</small>
          <small className="auth-context-storage">
            Your pathway is preserved in this link through sign-in or account creation.{" "}
            <Link href="/#pathways">Compare all pathways</Link>
          </small>
        </div>
      )}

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
          ? "Register once for AICIC 2027 and AJIC drafts, submissions, and peer reviews. Editorial and committee roles are assigned by administrators."
          : forgot
            ? "Enter the email address linked to your account and we will send a single-use recovery link (valid for 1 hour; check spam/junk if needed)."
            : resetting
              ? "Create a strong new password meeting all security requirements below."
              : "Sign in to manage your drafts and submissions, complete peer reviews, or access your editorial workspace."}
      </p>

      <form onSubmit={submit} noValidate>
        {signingUp && (
          <div className="auth-field">
            <label htmlFor="auth-name">
              Full name <span className="req-star" aria-hidden="true">*</span>
            </label>
            <input
              id="auth-name"
              autoComplete="name"
              required
              minLength={2}
              maxLength={120}
              placeholder="e.g. Dr. Amina Bello"
              value={name}
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameError ? "auth-name-err" : undefined}
              onBlur={() => setTouched((t) => ({ ...t, name: true }))}
              onChange={(e) => setName(e.target.value)}
            />
            {nameError && <span id="auth-name-err" className="field-inline-error" role="alert">{nameError}</span>}
          </div>
        )}

        {!resetting && (
          <div className="auth-field">
            <label htmlFor="auth-email">
              Email address <span className="req-star" aria-hidden="true">*</span>
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              required
              placeholder="researcher@university.edu"
              value={email}
              aria-invalid={Boolean(emailError)}
              aria-describedby={emailError ? "auth-email-err" : undefined}
              onBlur={() => setTouched((t) => ({ ...t, email: true }))}
              onChange={(e) => setEmail(e.target.value)}
            />
            {emailError && <span id="auth-email-err" className="field-inline-error" role="alert">{emailError}</span>}
          </div>
        )}

        {signingUp && (
          <div className="auth-field">
            <label htmlFor="auth-orcid">ORCID iD <span className="auth-optional">(optional)</span></label>
            <input
              id="auth-orcid"
              type="text"
              inputMode="text"
              maxLength={25}
              placeholder="0000-0002-1825-0097"
              value={orcid}
              aria-invalid={Boolean(orcidError)}
              aria-describedby="auth-orcid-help"
              onBlur={() => setTouched((t) => ({ ...t, orcid: true }))}
              onChange={(e) => setOrcid(e.target.value)}
            />
            {orcidError ? (
              <span id="auth-orcid-help" className="field-inline-error" role="alert">{orcidError}</span>
            ) : (
              <span id="auth-orcid-help" className="auth-field-hint">
                {trimmedOrcid && orcidValid
                  ? "✓ Valid ORCID format & check digit (you can also authenticate via ORCID in Profile & ORCID after sign-in)."
                  : "Optional — add now or link via authenticated ORCID iD in Profile & ORCID after sign-in."}
              </span>
            )}
          </div>
        )}

        {!forgot && (
          <div className="auth-field">
            <div className="auth-label-row">
              <label htmlFor="auth-password">
                {resetting ? "New password" : "Password"} <span className="req-star" aria-hidden="true">*</span>
              </label>
              {mode === "sign-in" && (
                <Link href={`/auth/forgot-password${nextQuery}`} className="auth-forgot-link">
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
                aria-invalid={Boolean(passwordError)}
                aria-describedby={passwordError ? "auth-password-err" : undefined}
                onBlur={() => setTouched((t) => ({ ...t, password: true }))}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="auth-eye-btn"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((v) => !v)}
              >
                <EyeIcon visible={showPassword} />
              </button>
            </div>
            {passwordError && <span id="auth-password-err" className="field-inline-error" role="alert">{passwordError}</span>}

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
            <label htmlFor="auth-confirm">
              Confirm password <span className="req-star" aria-hidden="true">*</span>
            </label>
            <div className="auth-input-wrap">
              <input
                id="auth-confirm"
                type={showConfirm ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={8}
                placeholder="Re-enter your password"
                value={confirmPassword}
                aria-invalid={Boolean(confirmError)}
                aria-describedby={confirmError ? "auth-confirm-err" : undefined}
                onBlur={() => setTouched((t) => ({ ...t, confirm: true }))}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
              <button
                type="button"
                className="auth-eye-btn"
                aria-label={showConfirm ? "Hide confirmation password" : "Show confirmation password"}
                aria-pressed={showConfirm}
                onClick={() => setShowConfirm((v) => !v)}
              >
                <EyeIcon visible={showConfirm} />
              </button>
            </div>
            {confirmPassword.length > 0 && (
              <span
                id={!passwordsMatch ? "auth-confirm-err" : undefined}
                className={`pw-match ${passwordsMatch ? "ok" : "bad"}`}
                role={!passwordsMatch ? "alert" : "status"}
              >
                {passwordsMatch ? "✓ Passwords match" : "Passwords do not match"}
              </span>
            )}
            {confirmError && confirmPassword.length === 0 && (
              <span id="auth-confirm-err" className="field-inline-error" role="alert">{confirmError}</span>
            )}
          </div>
        )}

        {signingUp && (
          <div className="auth-field">
            <label className="auth-consent-field" htmlFor="auth-privacy-consent">
              <input
                id="auth-privacy-consent"
                type="checkbox"
                required
                checked={privacyConsent}
                aria-invalid={Boolean(consentError)}
                aria-describedby={consentError ? "auth-consent-err" : undefined}
                onChange={(e) => setPrivacyConsent(e.target.checked)}
              />
              <span>
                I have read and agree to the{" "}
                <Link href="/privacy" target="_blank" rel="noreferrer">
                  Privacy Policy &amp; Manuscript Confidentiality
                </Link>{" "}
                and{" "}
                <Link href="/policies" target="_blank" rel="noreferrer">
                  Publication Ethics &amp; Policies
                </Link>
                . <span className="req-star" aria-hidden="true">*</span><span className="sr-only"> (required)</span>
              </span>
            </label>
            {consentError && <span id="auth-consent-err" className="field-inline-error" role="alert">{consentError}</span>}
          </div>
        )}

        {forgot && resendCooldown > 0 && !error && (
          <p className="auth-alert success" role="status" aria-live="polite">
            A password reset link was recently sent. Please check your inbox (and spam/junk folder), or wait <strong>{resendCooldown}s</strong> before requesting another.
          </p>
        )}

        {error && <p className="auth-alert error" role="alert">{error}</p>}
        {message && <p className="auth-alert success" role="status">{message}</p>}

        {canResend && email.trim() && (
          <div className="auth-resend-box">
            <span>Need a fresh confirmation link?</span>
            <button
              type="button"
              className="auth-resend-btn"
              disabled={resending || resendCooldown > 0}
              onClick={handleResend}
            >
              {resending ? "Sending…" : resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend email"}
            </button>
          </div>
        )}

        <button
          className="auth-submit"
          type="submit"
          disabled={busy || (resetting && !recoveryReady) || (forgot && resendCooldown > 0)}
        >
          {busy
            ? "Please wait…"
            : signingUp
              ? "Create account"
              : forgot
                ? resendCooldown > 0
                  ? `Wait ${resendCooldown}s to send another link`
                  : "Send password reset link"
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
            <Link href={`${signingUp || forgot ? "/auth/sign-in" : "/auth/sign-up"}${nextQuery}`}>
              {signingUp || forgot ? "Sign in" : "Create an account"}
            </Link>
          </span>
        )}
      </div>
    </section>
  );
}
