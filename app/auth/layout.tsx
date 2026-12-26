import "./auth.css";
import Link from "next/link";
import { Header } from "../chrome";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const year = new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone: "Africa/Lagos" }).format(new Date());

  return (
    <div className="auth-page-shell">
      <Header />
      <div className="auth-split">
        <aside className="auth-aside" aria-label="AbbaComms Scholarly Portal overview">
          <picture className="auth-aside-bg-picture">
            <source srcSet="/auth-researchers.webp" type="image/webp" />
            <img
              src="/auth-researchers.jpg"
              alt="Two researchers collaborating on a laptop in an office"
              width={1200}
              height={800}
              className="auth-aside-photo"
            />
          </picture>
          <div className="auth-aside-scrim" aria-hidden="true" />

          <div className="auth-aside-inner">
            <div className="auth-aside-top-tag">
              <span className="auth-aside-kicker">ABBACOMMS SCHOLARLY PORTAL (ASP)</span>
            </div>

            <div className="auth-aside-bottom">
              <div className="auth-aside-copy">
                <div className="auth-gold-rule" aria-hidden="true" />
                <h2>Independent peer review for AICIC 2027 &amp; AJIC.</h2>
                <p>
                  One secure researcher account for the AbbaComms International Conference on Innovation and Communication (AICIC 2027) and the AbbaComms Journal of Innovation and Communication (AJIC).
                </p>
                <p className="auth-aside-promise">Born in Africa. Built for the World.</p>
              </div>

              <div className="auth-aside-highlights" aria-label="Portal safeguards">
                <span>Double-anonymous review</span>
                <span aria-hidden="true">·</span>
                <span>Private encrypted files</span>
                <span aria-hidden="true">·</span>
                <span>Human-led decisions</span>
              </div>

              <div className="auth-aside-footer">
                <span>© {year} Abba Communications &amp; Innovation Limited</span>
                <nav className="auth-aside-legal" aria-label="Legal and ethics policies">
                  <Link href="/privacy">Privacy Policy</Link>
                  <span aria-hidden="true">·</span>
                  <Link href="/policies">Ethics &amp; Policies</Link>
                </nav>
              </div>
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
            <div className="auth-mobile-photo-scrim" />
            <div className="auth-mobile-photo-badge">
              <span>ABBACOMMS SCHOLARLY PORTAL (ASP)</span>
            </div>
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
