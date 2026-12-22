import Link from "next/link";
import { Header, Footer } from "./chrome";

export default function NotFound() {
  return (
    <>
      <Header />
      <main className="status-page">
        <div className="status-card">
          <span className="status-code">404</span>
          <h1>Page not found</h1>
          <p>
            The manuscript record, workspace route, or page you requested could not be found or you may not have permission to view it.
          </p>
          <div className="status-actions">
            <Link href="/workspace/author" className="button primary">Open Scholarly Portal →</Link>
            <Link href="/" className="button outline">Return to Home</Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
