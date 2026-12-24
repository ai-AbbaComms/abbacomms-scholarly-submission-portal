"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export function HeroSubmitCta({ isSignedIn }: { isSignedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    function onClickOutside(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, [open]);

  return (
    <div className="hero-cta-wrap" ref={wrapRef}>
      <div className="hero-cta-row">
        <button
          type="button"
          className="button primary"
          aria-expanded={open}
          aria-controls="hero-pathway-chooser"
          onClick={() => setOpen((prev) => !prev)}
        >
          Submit Your Paper <span aria-hidden="true">{open ? "▴" : "▾"}</span>
        </button>

        {isSignedIn ? (
          <Link className="button hero-secondary" href="/workspace/author">
            My Workspace
          </Link>
        ) : (
          <>
            <Link className="button hero-secondary" href="/auth/sign-in">
              Sign In
            </Link>
            <Link className="hero-tertiary-link" href="/auth/sign-up">
              Create account
            </Link>
          </>
        )}
      </div>

      {open && (
        <div
          id="hero-pathway-chooser"
          className="hero-pathway-chooser"
          role="region"
          aria-label="Choose your submission pathway"
        >
          <div className="hero-pathway-chooser-head">
            <span>Select a submission pathway</span>
            <small>{isSignedIn ? "Opens your submission form directly" : "Sign in or create an account next — your chosen pathway is saved"}</small>
          </div>
          <div className="hero-pathway-options">
            <Link
              className="hero-pathway-option"
              href="/workspace/author?section=new&programme=AICIC"
              onClick={() => setOpen(false)}
            >
              <strong>AICIC 2027 Conference</strong>
              <span>Conference papers · 14–15 Aug 2027 (virtual)</span>
            </Link>
            <Link
              className="hero-pathway-option"
              href="/workspace/author?section=new&programme=AJIC"
              onClick={() => setOpen(false)}
            >
              <strong>AJIC Journal</strong>
              <span>Original manuscripts · April &amp; October issues</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
