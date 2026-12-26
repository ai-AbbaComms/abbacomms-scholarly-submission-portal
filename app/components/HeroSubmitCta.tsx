"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const AICIC_OPENS_AT_MS = new Date("2027-01-16T00:00:00+01:00").getTime();

export function HeroSubmitCta({
  isSignedIn,
  aicicOpenNow,
  ajicOpenNow,
}: {
  isSignedIn: boolean;
  aicicOpenNow?: boolean;
  ajicOpenNow?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const isAicicOpen = Boolean(aicicOpenNow);
  const isAjicOpen = Boolean(ajicOpenNow);
  const anyIntakeOpen = isAicicOpen || isAjicOpen;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  function closeChooser() {
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  }

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => closeBtnRef.current?.focus());

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeChooser();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <div className="hero-cta-wrap">
      <div className="hero-cta-row">
        <button
          ref={triggerRef}
          type="button"
          className="button primary hero-chooser-trigger"
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-controls="hero-pathway-chooser"
          onClick={() => setOpen((prev) => !prev)}
        >
          <span>{anyIntakeOpen ? "Submit Your Paper" : "Prepare Your Draft"}</span>
          <span className="trigger-caret" aria-hidden="true">{open ? "▴" : "▾"}</span>
        </button>

        {isSignedIn ? (
          <Link className="button hero-secondary" href="/workspace/author">
            My Workspace
          </Link>
        ) : (
          <Link className="button hero-secondary" href="/auth/sign-in">
            Sign In
          </Link>
        )}
      </div>

      {open && (
        <>
          <div
            className="chooser-backdrop"
            aria-hidden="true"
            onClick={closeChooser}
          />
          <div
            ref={dialogRef}
            id="hero-pathway-chooser"
            className="hero-pathway-chooser overlay"
            role="dialog"
            aria-modal="true"
            aria-labelledby="chooser-title"
          >
            <div className="hero-pathway-chooser-head">
              <div>
                <span id="chooser-title">
                  {anyIntakeOpen ? "Select a submission pathway" : "Choose a pathway to prepare a draft"}
                </span>
                <small>
                  {!anyIntakeOpen
                    ? "Submissions are currently closed for both programmes (draft-only mode). Select a pathway to prepare your draft ahead of official launch."
                    : isSignedIn
                      ? "Opens your selected pathway directly in your Author workspace."
                      : "Your chosen pathway is carried in the link through sign-in or account creation so you land straight in the right form."}
                </small>
              </div>
              <button
                ref={closeBtnRef}
                type="button"
                className="chooser-close-btn"
                aria-label="Close pathway chooser"
                onClick={closeChooser}
              >
                ×
              </button>
            </div>

            <div className="hero-pathway-options">
              <div className="hero-pathway-card">
                <div className="hero-pathway-card-top">
                  <strong>AICIC 2027 Conference</strong>
                  <span className="status-pill gold">
                    {isAicicOpen ? "Intake open" : "Drafts open · 16 January 2027"}
                  </span>
                </div>
                <p>
                  14–15 August 2027 (Fully Virtual) · Deadline 31 March 2027, 23:59 WAT. Registration fees will be announced (registration closes 30 June 2027).
                </p>
                <div className="hero-pathway-card-actions">
                  <Link
                    className="button primary chooser-action"
                    href="/workspace/author?section=new&programme=AICIC"
                    onClick={() => setOpen(false)}
                  >
                    {isAicicOpen ? "Submit to AICIC 2027 →" : "Prepare AICIC Draft →"}
                  </Link>
                  <Link className="chooser-verify-link" href="/aicic" onClick={() => setOpen(false)}>
                    Review tracks &amp; dates first
                  </Link>
                </div>
              </div>

              <div className="hero-pathway-card">
                <div className="hero-pathway-card-top">
                  <strong>AJIC Journal</strong>
                  <span className={`status-pill ${isAjicOpen ? "green" : "gold"}`}>
                    {isAjicOpen ? "Rolling intake" : "Call for Papers · Drafts open"}
                  </span>
                </div>
                <p>
                  April Issue &amp; October Issue · Open-access CC BY 4.0. APC USD 150 applies after acceptance only (request waivers before submitting).
                </p>
                <div className="hero-pathway-card-actions">
                  <Link
                    className="button primary chooser-action"
                    href="/workspace/author?section=new&programme=AJIC"
                    onClick={() => setOpen(false)}
                  >
                    {isAjicOpen ? "Submit to AJIC →" : "Prepare AJIC Draft →"}
                  </Link>
                  <Link className="chooser-verify-link" href="/ajic" onClick={() => setOpen(false)}>
                    Review Call for Papers &amp; fees first
                  </Link>
                </div>
              </div>
            </div>

            <div className="chooser-footer-links">
              <Link href="/policies" onClick={() => setOpen(false)}>
                Publication Ethics &amp; Policies
              </Link>
              <Link href="/policies#charges-waivers" onClick={() => setOpen(false)}>
                Fee Waiver Guidance
              </Link>
              <Link href="/privacy" onClick={() => setOpen(false)}>
                Privacy Policy
              </Link>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
