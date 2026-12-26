import "./auth.css";
import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-split">
      <aside className="auth-aside" aria-label="AbbaComms Scholarly Portal overview">
        <div className="auth-aside-inner">
          <Link href="/" className="auth-aside-brand">
            <span className="auth-logo-pill">
              <picture>
                <source srcSet="/abbacomms.webp" type="image/webp" />
                <img src="/abbacomms.jpeg" alt="AbbaComms" width={84} height={28} />
              </picture>
            </span>
            <span className="auth-aside-kicker">SCHOLARLY PORTAL</span>
          </Link>

          <div className="auth-aside-copy">
            <div className="auth-gold-rule" aria-hidden="true" />
            <h2>Independent peer review for AICIC 2027 &amp; AJIC.</h2>
            <p>
              One secure researcher account for conference paper submissions, journal manuscripts,
              peer-review assignments, and committee decisions.
            </p>
          </div>

          <ul className="auth-trust-list">
            <li>
              <strong>Double-anonymous peer review</strong>
              <span>Author identities are strictly isolated from assigned reviewers.</span>
            </li>
            <li>
              <strong>Encrypted manuscript storage</strong>
              <span>Files are stored privately with short-lived, role-verified access.</span>
            </li>
            <li>
              <strong>Human-led academic decisions</strong>
              <span>Every recommendation and decision is recorded with full audit history.</span>
            </li>
          </ul>

          <div className="auth-aside-footer">
            <span>© {new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone: "Africa/Lagos" }).format(new Date())} Abba Communications &amp; Innovation Limited</span>
            <nav className="auth-aside-legal" aria-label="Legal and ethics policies">
              <Link href="/privacy">Privacy Policy</Link>
              <span aria-hidden="true">·</span>
              <Link href="/policies">Ethics &amp; Policies</Link>
            </nav>
          </div>
        </div>
      </aside>

      <main id="main-content" tabIndex={-1} className="auth-stage">
        <div className="auth-mobile-brand">
          <Link href="/">
            <picture>
              <source srcSet="/abbacomms.webp" type="image/webp" />
              <img src="/abbacomms.jpeg" alt="AbbaComms" width={78} height={26} />
            </picture>
            <span>Scholarly Portal (ASP)</span>
          </Link>
        </div>
        <div className="auth-stage-inner">{children}</div>
        <footer className="auth-stage-footer" aria-label="Portal legal links">
          <Link href="/privacy">Privacy Policy &amp; Confidentiality</Link>
          <span aria-hidden="true">·</span>
          <Link href="/policies">Publication Ethics &amp; Policies</Link>
        </footer>
      </main>
    </div>
  );
}
