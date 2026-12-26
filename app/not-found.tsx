import type { Metadata } from "next";
import Link from "next/link";
import { Header, Footer } from "./chrome";

export const metadata: Metadata = {
  title: "Page Not Found",
  description: "The requested page or manuscript route could not be found on the AbbaComms Scholarly Portal (ASP).",
};

const DESTINATIONS = [
  { href: "/aicic", label: "AICIC 2027 Conference", desc: "Call for Papers, official tracks, and schedule" },
  { href: "/ajic", label: "AJIC Journal", desc: "Seven focus areas, open-access facts, and guidelines" },
  { href: "/catalogue", label: "Published Catalogue", desc: "Official published issues and proceedings records" },
  { href: "/policies", label: "Publication Ethics & Policies", desc: "Peer review, fee waivers, and licensing standards" },
] as const;

export default function NotFound() {
  return (
    <>
      <Header />
      <main id="main-content" tabIndex={-1} className="status-page">
        <div className="status-card status-card-wide">
          <span className="status-code">Error 404</span>
          <h1>Page not found</h1>
          <p>
            The page, manuscript record, or workspace route you requested does not exist, may have moved, or requires you to sign in first.
          </p>
          <div className="status-actions" style={{ marginBottom: 20 }}>
            <Link href="/" className="button primary">Return to Portal Home</Link>
          </div>
          <div className="status-destinations" aria-label="Suggested portal destinations">
            {DESTINATIONS.map((dest) => (
              <Link key={dest.href} href={dest.href} className="status-dest-link">
                <strong>{dest.label} →</strong>
                <span>{dest.desc}</span>
              </Link>
            ))}
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
