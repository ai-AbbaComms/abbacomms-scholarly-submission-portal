"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createClient } from "../../lib/supabase/client";
import type { PortalRole } from "../../lib/portal-types";

type NavItem = {
  key: string;
  label: string;
  href: string;
  icon: "list" | "plus" | "inbox" | "check" | "users" | "layers" | "sliders" | "chart" | "user" | "support";
};

const ROLE_NAMES: Record<PortalRole, string> = {
  author: "Author",
  reviewer: "Reviewer",
  chair: "Track Chair",
  editor: "Journal Editor",
  committee: "Scientific Committee",
  production: "Production Desk",
  admin: "Administrator",
};

const ROLE_NAV: Record<PortalRole, NavItem[]> = {
  author: [
    { key: "submissions", label: "My Submissions", href: "/workspace/author", icon: "list" },
    { key: "new", label: "New Submission", href: "/workspace/author?section=new", icon: "plus" },
  ],
  reviewer: [
    { key: "invitations", label: "Invitations & COI", href: "/workspace/reviewer", icon: "inbox" },
    { key: "assigned", label: "Assigned Manuscripts", href: "/workspace/reviewer?section=assigned", icon: "list" },
    { key: "history", label: "Review History", href: "/workspace/reviewer?section=history", icon: "check" },
  ],
  chair: [
    { key: "queue", label: "Track Queue", href: "/workspace/chair", icon: "list" },
    { key: "ready", label: "Awaiting Recommendation", href: "/workspace/chair?section=ready", icon: "check" },
    { key: "overdue", label: "Overdue Reviews", href: "/workspace/chair?section=overdue", icon: "inbox" },
  ],
  editor: [
    { key: "queue", label: "Editorial Queue", href: "/workspace/editor", icon: "list" },
    { key: "ready", label: "Awaiting Decision", href: "/workspace/editor?section=ready", icon: "check" },
    { key: "editions", label: "Issues & Volumes", href: "/workspace/editor?section=editions", icon: "layers" },
    { key: "appeals", label: "Appeals & Ethics", href: "/workspace/editor?section=appeals", icon: "support" },
    { key: "scopus", label: "Scopus Readiness", href: "/workspace/editor?section=scopus", icon: "chart" },
  ],
  committee: [
    { key: "overview", label: "Conference Overview", href: "/workspace/committee", icon: "list" },
    { key: "decisions", label: "Awaiting Decision", href: "/workspace/committee?section=decisions", icon: "check" },
    { key: "final", label: "Proceedings Readiness", href: "/workspace/committee?section=final", icon: "layers" },
    { key: "editions", label: "Proceedings Editions", href: "/workspace/committee?section=editions", icon: "layers" },
  ],
  production: [
    { key: "ajic", label: "AJIC Production", href: "/workspace/production", icon: "layers" },
    { key: "aicic", label: "AICIC Proceedings", href: "/workspace/production?section=aicic", icon: "list" },
    { key: "published", label: "Published Archive", href: "/workspace/production?section=published", icon: "check" },
  ],
  admin: [
    { key: "submissions", label: "Submissions", href: "/workspace/admin", icon: "list" },
    { key: "editions", label: "Editions & Volumes", href: "/workspace/admin?section=editions", icon: "layers" },
    { key: "support", label: "Support Tickets", href: "/workspace/admin?section=support", icon: "support" },
    { key: "people", label: "People & Roles", href: "/workspace/admin?section=people", icon: "users" },
    { key: "tracks", label: "Tracks & Categories", href: "/workspace/admin?section=tracks", icon: "layers" },
    { key: "settings", label: "Deadlines & Policy", href: "/workspace/admin?section=settings", icon: "sliders" },
    { key: "scopus", label: "Scopus Readiness", href: "/workspace/admin?section=scopus", icon: "chart" },
    { key: "audit", label: "Reports & Audit", href: "/workspace/admin?section=audit", icon: "check" },
  ],
};

const ICON_PATHS: Record<NavItem["icon"], string> = {
  list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  plus: "M12 5v14M5 12h14",
  inbox: "M22 12h-6l-2 3h-4l-2-3H2M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z",
  check: "M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11",
  users: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 7a4 4 0 1 0 0-8 4 4 0 0 0 0 8M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  layers: "M12 2 2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5",
  sliders: "M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6",
  chart: "M18 20V10M12 20V4M6 20v-6",
  user: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 7a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
  support: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
};

function NavIcon({ name }: { name: NavItem["icon"] }) {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

export function AppShell({
  activeRole,
  availableRoles,
  activeSection,
  pageTitle,
  breadcrumb,
  userName,
  userEmail,
  headerAction,
  children,
}: {
  activeRole: PortalRole | "account";
  availableRoles: PortalRole[];
  activeSection: string;
  pageTitle: string;
  breadcrumb: string;
  userName: string;
  userEmail: string;
  headerAction?: ReactNode;
  children: ReactNode;
}) {
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const closeSidebarRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setPendingHref(null);
  }, [activeRole, activeSection]);

  function closeMobileNav() {
    setMobileOpen(false);
    requestAnimationFrame(() => menuBtnRef.current?.focus());
  }

  useEffect(() => {
    if (!mobileOpen) return;
    requestAnimationFrame(() => closeSidebarRef.current?.focus());
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeMobileNav();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const selectedRole: PortalRole = activeRole === "account" ? availableRoles[0] || "author" : activeRole;
  const navItems = ROLE_NAV[selectedRole] || ROLE_NAV.author;
  const initials = userName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "U";

  async function handleSignOut() {
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } finally {
      router.replace("/auth/sign-in");
      router.refresh();
    }
  }

  return (
    <div className="app-shell">
      {mobileOpen && <div className="app-backdrop" onClick={closeMobileNav} aria-hidden="true" />}

      <aside
        className={`app-sidebar ${mobileOpen ? "open" : ""}`}
        aria-label="Workspace navigation"
        role={mobileOpen ? "dialog" : undefined}
        aria-modal={mobileOpen ? true : undefined}
      >
        <div className="app-brand">
          <Link href={`/workspace/${selectedRole}`} className="app-brand-link" onClick={() => setMobileOpen(false)}>
            <img src="/abbacomms.jpeg" alt="AbbaComms" />
            <span className="app-brand-sub">Scholarly Portal (ASP)</span>
          </Link>
          <button
            ref={closeSidebarRef}
            type="button"
            className="app-sidebar-close"
            aria-label="Close navigation"
            onClick={closeMobileNav}
          >
            ×
          </button>
        </div>

        {availableRoles.length > 1 && (
          <div className="app-role-block">
            <label htmlFor="workspace-role-select" className="app-nav-heading">WORKSPACE ROLE</label>
            <select
              id="workspace-role-select"
              className="app-role-select"
              value={selectedRole}
              disabled={pendingHref === "role-switch"}
              onChange={(e) => {
                const target = `/workspace/${e.target.value}`;
                setPendingHref("role-switch");
                setMobileOpen(false);
                router.push(target);
              }}
            >
              {availableRoles.map((r) => (
                <option key={r} value={r}>
                  {ROLE_NAMES[r]}
                </option>
              ))}
            </select>
          </div>
        )}

        <nav className="app-nav-group" aria-label={`${ROLE_NAMES[selectedRole]} sections`}>
          <div className="app-nav-heading">{ROLE_NAMES[selectedRole].toUpperCase()}</div>
          {navItems.map((item) => {
            const isCurrent = activeRole !== "account" && activeSection === item.key;
            const isPending = pendingHref === item.href && !isCurrent;
            return (
              <Link
                key={item.key}
                href={item.href}
                className={`app-nav-item ${isCurrent ? "active" : ""} ${isPending ? "is-pending" : ""}`}
                aria-current={isCurrent ? "page" : undefined}
                aria-busy={isPending || undefined}
                onClick={() => {
                  if (!isCurrent) setPendingHref(item.href);
                  setMobileOpen(false);
                }}
              >
                <NavIcon name={item.icon} />
                <span>{item.label}{isPending ? " …" : ""}</span>
              </Link>
            );
          })}
        </nav>

        <nav className="app-nav-group" aria-label="Account navigation">
          <div className="app-nav-heading">ACCOUNT</div>
          <Link
            href="/account"
            className={`app-nav-item ${activeRole === "account" ? "active" : ""} ${pendingHref === "/account" && activeRole !== "account" ? "is-pending" : ""}`}
            aria-current={activeRole === "account" ? "page" : undefined}
            aria-busy={pendingHref === "/account" && activeRole !== "account" ? true : undefined}
            onClick={() => {
              if (activeRole !== "account") setPendingHref("/account");
              setMobileOpen(false);
            }}
          >
            <NavIcon name="user" />
            <span>Profile &amp; ORCID{pendingHref === "/account" && activeRole !== "account" ? " …" : ""}</span>
          </Link>
        </nav>

        <div className="app-user-footer">
          <div className="app-user-card">
            <span className="app-user-avatar" aria-hidden="true">{initials}</span>
            <div className="app-user-meta">
              <strong>{userName}</strong>
              <small>{userEmail}</small>
            </div>
          </div>
          <button type="button" className="app-signout-btn" disabled={signingOut} onClick={handleSignOut}>
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
        </div>
      </aside>

      <div className="app-main">
        <header className="app-topbar">
          <div className="app-topbar-left">
            <button
              ref={menuBtnRef}
              type="button"
              className="app-menu-btn"
              aria-label="Open navigation"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(true)}
            >
              ☰
            </button>
            <div className="app-topbar-titles">
              <span className="app-breadcrumb">{breadcrumb}</span>
              <h1>{pageTitle}</h1>
            </div>
          </div>
          {headerAction && <div className="app-topbar-action">{headerAction}</div>}
        </header>

        <main id="main-content" tabIndex={-1} className="app-content">
          {children}
          <footer className="app-content-footer">
            <span>AbbaComms Scholarly Portal (ASP) · AICIC 2027 Conference &amp; AJIC Journal</span>
            <span>All dates displayed in West Africa Time (WAT, UTC+1)</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
