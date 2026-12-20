import Link from "next/link";

export function Header() {
  return <header className="site-header">
    <div className="header-inner">
      <Link href="/" className="wordmark" aria-label="AbbaComms Scholarly Portal home">
        <img src="/abbacomms.jpeg" alt="AbbaComms" />
        <span className="brand-divider" />
        <span className="brand-label">Scholarly<br />Portal</span>
      </Link>
      <nav aria-label="Main navigation">
        <Link href="/">Home</Link>
        <Link href="/aicic">AICIC Conference</Link>
        <Link href="/ajic">AJIC Journal</Link>
        <Link href="/workspace/author" className="workspace-entry">Explore sample workspaces →</Link>
      </nav>
    </div>
  </header>;
}

export function Footer() {
  return <footer className="site-footer"><div className="footer-inner">
    <div><strong>AbbaComms Scholarly Portal</strong><p>Research. Innovation. Communication. Impact.</p></div>
    <a href="https://abbacomms.com/">Visit AbbaComms ↗</a>
  </div></footer>;
}
