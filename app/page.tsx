import Link from "next/link";
import { Header, Footer } from "./chrome";

function StudyObject({kind}:{kind:"conference"|"journal"}) {
  return <div className={"study-object "+kind} aria-hidden="true">
    <div className="object-back"/><div className="object-front">
      <span className="object-heading"/>
      <i/><i/><i/>
    </div>
  </div>;
}
export default function Home() {
  return <><Header/><main>
    <section className="hero">
      <div className="hero-inner">
        <div className="hero-copy">
          <div className="kicker"><span/> ABBACOMMS SCHOLARLY PORTAL</div>
          <h1>Research deserves<br className="desktop-break"/> a clear path.</h1>
          <p>Discover the right submission pathway for your conference paper or journal manuscript, and follow your work through review.</p>
          <a className="button primary" href="#pathways">Explore pathways <span aria-hidden="true">→</span></a>
          <div className="hero-caption"><span className="caption-line"/> AICIC Conference <b>·</b> AJIC Journal</div>
        </div>
        <div className="hero-visual">
          <div className="photo-frame"><img src="/research-collaboration.jpg" alt="Colleagues reviewing documents together at a desk" /></div>
          <div className="photo-tag"><span><strong>Scholarly collaboration</strong><small>From submission to review</small></span></div>
          <div className="hero-orbit" aria-hidden="true"/>
        </div>
      </div>
    </section>
    <section id="pathways" className="section">
      <div className="section-heading"><div className="overline">SUBMISSION PATHWAYS</div>
        <h2>Where would you like to submit?</h2>
        <p>Choose the programme that matches your work. Each follows its own review process.</p>
      </div>
      <div className="path-grid">
        {([["conference","01","Conference","AICIC Conference","Submit conference papers for track-based review and final proceedings collection.","/aicic"],["journal","02","Journal","AJIC Journal","Submit a journal manuscript for editorial assessment, independent review and revisions.","/ajic"]] as const).map(([kind,n,badge,title,desc,href])=>
          <article className={"path-card "+kind} key={kind}>
            <div className="card-top"><span className={"badge "+(kind==="journal"?"gold":"")}>{badge}</span><span className="card-index">{n}</span></div>
            <div className="path-art"><StudyObject kind={kind}/>{kind==="conference"?<img className="path-logo" src="/aicic-2027.jpeg" alt="AICIC 2027"/>:<span className="path-journal-mark" aria-hidden="true">AJIC</span>}</div>
            <h3>{title}</h3><p>{desc}</p>
            <Link className="button outline" href={href}>Explore {kind==="conference"?"AICIC":"AJIC"} <span aria-hidden="true">→</span></Link>
          </article>)}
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
  </main><Footer/></>;
}
