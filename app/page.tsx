import Link from "next/link";
import { Header, Footer } from "./chrome";

export default function Home() {
  return <><Header /><main>
    <section className="hero">
      <div className="hero-inner">
        <div className="hero-copy">
          <div className="kicker"><span /> ABBACOMMS SCHOLARLY COMMUNITY</div>
          <h1>Share your research with the world.</h1>
          <p>Explore the AICIC conference and AJIC journal submission pathways. Find the right route for your work and follow its progress in one place.</p>
          <a className="button primary" href="#pathways">Explore submission pathways <span aria-hidden="true">→</span></a>
        </div>
        <div className="hero-art"><img src="/research-collaboration.svg" alt="Illustration of researchers discussing a manuscript together" /></div>
      </div>
    </section>
    <section id="pathways" className="section">
      <div className="section-heading"><div className="overline">SUBMISSION PATHWAYS</div>
        <h2>Where would you like to submit?</h2>
        <p>Choose the programme that matches your work. Each has its own guidelines and review process.</p>
      </div>
      <div className="path-grid">
        <article className="path-card">
          <div className="card-top"><span className="badge">Conference</span><span className="card-index">01</span></div>
          <img className="programme-logo" src="/aicic-2027.jpeg" alt="AICIC 2027" />
          <h3>AICIC Conference</h3>
          <p>For conference papers, track-based peer review, decisions and final proceedings files.</p>
          <Link className="button outline" href="/aicic">Explore AICIC <span aria-hidden="true">→</span></Link>
        </article>
        <article className="path-card">
          <div className="card-top"><span className="badge gold">Journal</span><span className="card-index">02</span></div>
          <div className="journal-mark" aria-hidden="true">AJIC</div>
          <h3>AJIC Journal</h3>
          <p>For journal manuscripts, editorial assessment, independent review and revisions.</p>
          <Link className="button outline" href="/ajic">Explore AJIC <span aria-hidden="true">→</span></Link>
        </article>
      </div>
    </section>
    <section className="guide"><div className="section">
      <div className="overline">GETTING STARTED</div><h2>How the portal works</h2>
      <div className="guide-grid">
        {[["01","Choose a pathway","Read the conference or journal guidelines."],["02","Prepare your manuscript","Gather your paper details and required files."],["03","Follow the review","Track decisions and respond to revision requests."]].map(([n,t,d])=>
          <div className="guide-item" key={n}><span>{n}</span><h3>{t}</h3><p>{d}</p></div>)}
      </div>
      <p className="note">Conference acceptance does not guarantee AJIC publication or indexing. Journal decisions follow the journal’s own editorial process.</p>
    </div></section>
  </main><Footer /></>;
}
