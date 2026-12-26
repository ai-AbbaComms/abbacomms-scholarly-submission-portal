"use client";

import Link from "next/link";
import { Header, Footer } from "./chrome";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <>
      <Header />
      <main id="main-content" tabIndex={-1} className="status-page">
        <div className="status-card">
          <span className="status-code">Notice</span>
          <h1>Something went wrong</h1>
          <p>
            We encountered a temporary issue loading this page. Your saved data is safe. Please try refreshing or return to your portal.
          </p>
          <div className="status-actions">
            <button type="button" className="button primary" onClick={() => reset()}>
              Try again
            </button>
            <Link href="/" className="button outline">Return to Home</Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
