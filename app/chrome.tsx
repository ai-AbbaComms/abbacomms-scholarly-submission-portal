"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

export function Header() {
  const path = usePathname();
  const [expanded, setExpanded] = useState(false);
  return <header className="site-header">
    <div className="header-inner">
      <Link href="/" className="wordmark" aria-label="AbbaComms Scholarly Portal home" onClick={()=>setExpanded(false)}>
        <img src="/abbacomms.jpeg" alt="AbbaComms" />
        <span className="brand-divider" /><span className="brand-label">Scholarly<br/>Portal</span>
      </Link>
      <button className="site-menu-toggle" aria-expanded={expanded} aria-controls="public-nav" onClick={()=>setExpanded(!expanded)}>{expanded?"Close":"Menu"} <span aria-hidden="true">{expanded?"×":"☰"}</span></button>
      <nav id="public-nav" className={expanded?"expanded":""} aria-label="Main navigation">
        {[["/","Home"],["/aicic","AICIC Conference"],["/ajic","AJIC Journal"]].map(([href,label])=>
          <Link key={href} href={href} aria-current={path===href?"page":undefined} onClick={()=>setExpanded(false)}>{label}</Link>)}
        <Link href="/workspace/author" onClick={()=>setExpanded(false)}>Sample workspace</Link>
        <Link href="/auth/sign-in" onClick={()=>setExpanded(false)}>Sign in</Link>
        <Link href="/auth/sign-up" className="workspace-entry" onClick={()=>setExpanded(false)}>Create account <span aria-hidden="true">→</span></Link>
      </nav>
    </div>
  </header>;
}
export function Footer() {
  return <footer className="site-footer"><div className="footer-inner">
    <div><strong>AbbaComms Scholarly Portal</strong><p>Conference and journal submission pathways</p></div>
    <div className="footer-links"><a href="https://www.pexels.com/photo/busy-diverse-colleagues-working-with-documents-5273643/">Photo credit ↗</a><a href="https://abbacomms.com/">Visit AbbaComms ↗</a></div>
  </div></footer>;
}
