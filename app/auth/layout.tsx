import "./auth.css";
import Link from "next/link";
import { Header } from "../chrome";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-page-shell">
      <Header />
      <div className="auth-split">
        <aside className="auth-aside" aria-label="AbbaComms Scholarly Portal overview">
          <div className="auth-aside-inner">
            <div className="auth-aside-photo-card">
              <picture>
                <source srcSet="/auth-researchers.webp" type="image/webp" />
                <img
                  src="/auth-researchers.jpg"
                  alt="Two researchers collaborating on a laptop in an office"
                  width={1200}
                  height={800}
                  className="auth-aside-photo img-skeleton"
                />
              </picture>
              <div className="auth-aside-photo-caption">
                <span>AICIC 2027 Conference · AJIC Journal</span>
              </div>
            </div>

            <div className="auth-aside-copy">
              <div className="auth-aside-kicker">ABBACOMMS SCHOLARLY PORTAL (ASP)</div>
              <div className="auth-gold-rule" aria-hidden="true" />
              <h2>Independent peer review for AICIC 2027 &amp; AJIC.</h2>
              <p>
                One secure researcher account for the AbbaComms International Conference on Innovation and Communication (AICIC 2027) and the AbbaComms Journal of Innovation and Communication (AJIC).
              </p>
              <p className="auth-aside-promise">Born in Africa. Built for the World.</p>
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
          <div className="auth-mobile-photo-strip" aria-hidden="true">
            <picture>
              <source srcSet="/auth-researchers.webp" type="image/webp" />
              <img
                src="/auth-researchers.jpg"
                alt=""
                width={1200}
                height={800}
                className="auth-mobile-photo"
              />
            </picture>
          </div>
          <div className="auth-stage-inner">{children}</div>
          <footer className="auth-stage-footer" aria-label="Portal legal links">
            <Link href="/privacy">Privacy Policy &amp; Confidentiality</Link>
            <span aria-hidden="true">·</span>
            <Link href="/policies">Publication Ethics &amp; Policies</Link>
          </footer>
        </main>
      </div>
    </div>
  );
}
