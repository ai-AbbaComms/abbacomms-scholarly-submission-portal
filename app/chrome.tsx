"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";

export function Header({ initialUserEmail }: { initialUserEmail?: string | null } = {}) {
  const path = usePathname();
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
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
      <div className="header-inner">
        <Link href="/" className="wordmark" aria-label="AbbaComms Scholarly Portal home" onClick={() => setExpanded(false)}>
          <img src="/abbacomms.jpeg" alt="AbbaComms" />
          <span className="brand-divider" />
          <span className="brand-label">Scholarly<br />Portal</span>
        </Link>
        <button
          className="site-menu-toggle"
          aria-expanded={expanded}
          aria-controls="public-nav"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Close" : "Menu"} <span aria-hidden="true">{expanded ? "×" : "☰"}</span>
        </button>
        <nav id="public-nav" className={expanded ? "expanded" : ""} aria-label="Main navigation">
          {([
            ["/", "Home"],
            ["/aicic", "AICIC 2027"],
            ["/ajic", "AJIC Journal"],
          ] as const).map(([href, label]) => (
            <Link key={href} href={href} aria-current={path === href ? "page" : undefined} onClick={() => setExpanded(false)}>
              {label}
            </Link>
          ))}
          {checked && userEmail ? (
            <>
              <Link
                href="/account"
                aria-current={path.startsWith("/account") ? "page" : undefined}
                onClick={() => setExpanded(false)}
              >
                My portal
              </Link>
              <Link
                href="/workspace/author?new=1"
                className="workspace-entry"
                onClick={() => setExpanded(false)}
              >
                Submit paper <span aria-hidden="true">→</span>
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
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div>
          <strong>AbbaComms Scholarly Portal</strong>
          <p>AICIC 2027 Conference &amp; AJIC Journal — Independent Peer-Reviewed Pathways</p>
        </div>
        <div className="footer-links">
          <Link href="/aicic">AICIC 2027</Link>
          <Link href="/ajic">AJIC Journal</Link>
          <a href="https://abbacomms.com/" target="_blank" rel="noreferrer">Visit AbbaComms ↗</a>
          <a href="https://www.pexels.com/photo/busy-diverse-colleagues-working-with-documents-5273643/" target="_blank" rel="noreferrer">Photo credit ↗</a>
        </div>
      </div>
    </footer>
  );
}
