"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createClient } from "../lib/supabase/client";

export function Header({ initialUserEmail }: { initialUserEmail?: string | null } = {}) {
  const path = usePathname();
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const menuToggleRef = useRef<HTMLButtonElement>(null);
  const [userEmail, setUserEmail] = useState<string | null>(initialUserEmail ?? null);
  const [checked, setChecked] = useState(initialUserEmail !== undefined);

  useEffect(() => {
    let active = true;
    try {
      const supabase = createClient();
      supabase.auth.getUser().then(({ data }) => {
        if (!active) return;
        setUserEmail(data.user?.email ?? null);
        setChecked(true);
      }).catch(() => {
        if (active) setChecked(true);
      });
      const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
        if (!active) return;
        setUserEmail(session?.user?.email ?? null);
        setChecked(true);
      });
      return () => {
        active = false;
        sub.subscription.unsubscribe();
      };
    } catch {
      setChecked(true);
      return undefined;
    }
  }, []);

  useEffect(() => {
    if (!expanded) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setExpanded(false);
        requestAnimationFrame(() => menuToggleRef.current?.focus());
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [expanded]);

  async function signOut() {
    setExpanded(false);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } finally {
      setUserEmail(null);
      router.replace("/");
      router.refresh();
    }
  }

  return (
    <header className="site-header">
      {expanded && (
        <div
          className="header-menu-backdrop"
          aria-hidden="true"
          onClick={() => setExpanded(false)}
        />
      )}
      <div className="header-inner">
        <Link href="/" className="wordmark" aria-label="AbbaComms Scholarly Portal (ASP) home" onClick={() => setExpanded(false)}>
          <picture>
            <source srcSet="/abbacomms.webp" type="image/webp" />
            <img src="/abbacomms.jpeg" alt="AbbaComms" width={166} height={55} className="img-skeleton" />
          </picture>
          <span className="brand-divider" />
          <span className="brand-label">Scholarly<br />Portal (ASP)</span>
        </Link>
        <button
          ref={menuToggleRef}
          type="button"
          className="site-menu-toggle"
          aria-expanded={expanded}
          aria-controls="public-nav"
          aria-label={expanded ? "Close main menu" : "Open main menu"}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Close" : "Menu"} <span aria-hidden="true">{expanded ? "×" : "☰"}</span>
        </button>
        <nav id="public-nav" className={expanded ? "expanded" : ""} aria-label="Main navigation">
          {([
            ["/", "Home"],
            ["/aicic", "AICIC 2027"],
            ["/ajic", "AJIC Journal"],
            ["/catalogue", "Catalogue"],
            ["/policies", "Policies"],
          ] as const).map(([href, label]) => (
            <Link key={href} href={href} aria-current={path === href ? "page" : undefined} onClick={() => setExpanded(false)}>
              {label}
            </Link>
          ))}
          {checked && userEmail ? (
            <>
              <Link
                href="/workspace/author"
                className="workspace-entry"
                onClick={() => setExpanded(false)}
              >
                Open Portal <span aria-hidden="true">→</span>
              </Link>
              <button type="button" className="nav-signout-btn" onClick={signOut}>
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link href="/auth/sign-in" onClick={() => setExpanded(false)}>Sign in</Link>
              <Link href="/auth/sign-up" className="workspace-entry" onClick={() => setExpanded(false)}>
                Create account <span aria-hidden="true">→</span>
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

export function Footer() {
  const copyrightYear = new Intl.DateTimeFormat("en-GB", {
    year: "numeric",
    timeZone: "Africa/Lagos",
  }).format(new Date());

  return (
    <footer className="site-footer">
      <div className="footer-main">
        <div className="footer-brand-col">
          <Link href="/" className="footer-logo-wrap" aria-label="AbbaComms Scholarly Portal (ASP)">
            <span className="footer-logo-mark">
              <picture>
                <source srcSet="/abbacomms.webp" type="image/webp" />
                <img src="/abbacomms.jpeg" alt="AbbaComms" width={72} height={24} loading="lazy" />
              </picture>
            </span>
          </Link>
          <div className="footer-brand-name">AbbaComms Scholarly Portal (ASP)</div>
          <div className="footer-tagline">Connecting Research. Advancing Knowledge.</div>
          <p className="footer-desc">
            The unified scholarly publishing and independent peer-review platform for the AbbaComms International Conference on Innovation and Communication (AICIC 2027) and the AbbaComms Journal of Innovation and Communication (AJIC).
          </p>
          <div className="footer-promise">Born in Africa. Built for the World.</div>
        </div>

        <div className="footer-col">
          <h4>Pathways</h4>
          <ul>
            <li><Link href="/aicic">AICIC 2027 Conference</Link></li>
            <li><Link href="/ajic">AJIC Journal</Link></li>
            <li><Link href="/catalogue">Published Catalogue</Link></li>
            <li><Link href="/workspace/author?section=new">Prepare a Draft</Link></li>
            <li><Link href="/policies#charges-waivers">Fee Waivers &amp; APC Policy</Link></li>
          </ul>
        </div>

        <div className="footer-col">
          <h4>Researcher Access</h4>
          <ul>
            <li><Link href="/auth/sign-in">Sign In</Link></li>
            <li><Link href="/auth/sign-up">Create Account</Link></li>
            <li><Link href="/auth/forgot-password">Password Recovery</Link></li>
            <li><Link href="/account">Profile &amp; ORCID</Link></li>
          </ul>
        </div>

        <div className="footer-col">
          <h4>Standards &amp; Ethics</h4>
          <ul>
            <li><Link href="/policies">Publication Ethics &amp; Policies</Link></li>
            <li><Link href="/privacy">Privacy Policy &amp; Confidentiality</Link></li>
            <li><Link href="/policies#duplicate-publication">Duplicate Prevention Policy</Link></li>
            <li><a href="https://abbacomms.com/aicic2027/" target="_blank" rel="noreferrer">AICIC 2027 Website ↗</a></li>
            <li><a href="https://abbacomms.com/ajic/guidelines/" target="_blank" rel="noreferrer">AJIC Guidelines ↗</a></li>
          </ul>
        </div>
      </div>

      <div className="footer-bottom">
        <div className="footer-bottom-inner">
          <span>© {copyrightYear} Abba Communications &amp; Innovation Limited. All rights reserved.</span>
          <span>AbbaComms Scholarly Portal (ASP) · AICIC 2027 Conference · AJIC Journal</span>
        </div>
      </div>
    </footer>
  );
}
