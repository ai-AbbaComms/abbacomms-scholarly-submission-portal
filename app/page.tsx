import Link from "next/link";
import { Header, Footer } from "./chrome";
import { createClient } from "../lib/supabase/server";
import { formatWatDateTime, type PublicProgrammeInfo } from "../lib/portal-types";

export const dynamic = "force-dynamic";

function StudyObject({ kind }: { kind: "conference" | "journal" }) {
  return (
    <div className={"study-object " + kind} aria-hidden="true">
      <div className="object-back" />
      <div className="object-front">
        <span className="object-heading" />
        <i /><i /><i />
      </div>
    </div>
  );
}

async function fetchProgrammeSummary(code: "AICIC" | "AJIC"): Promise<PublicProgrammeInfo | null> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.rpc("get_public_programme_info", { p_programme: code });
    return (data as PublicProgrammeInfo) || null;
  } catch {
    return null;
  }
}

export default async function Home() {
  let userEmail: string | null = null;
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    userEmail = user?.email ?? null;
  } catch {
    userEmail = null;
  }

  const [aicic, ajic] = await Promise.all([
    fetchProgrammeSummary("AICIC"),
    fetchProgrammeSummary("AJIC"),
  ]);

  return (
    <>
      <Header initialUserEmail={userEmail} />
      <main>
        <section className="hero">
          <div className="hero-inner">
            <div className="hero-copy">
              <div className="kicker"><span /> ABBACOMMS SCHOLARLY PORTAL</div>
              <h1>Research deserves<br className="desktop-break" /> a clear path.</h1>
              <p>Submit conference papers to AICIC 2027 or original manuscripts to AJIC, and follow every stage of independent peer review from one secure workspace.</p>
              <div className="hero-cta-row">
                <Link className="button primary" href={userEmail ? "/workspace/author?section=new" : "/auth/sign-up"}>
                  {userEmail ? "Submit a manuscript" : "Create researcher account"} <span aria-hidden="true">→</span>
                </Link>
                <a className="button hero-secondary" href="#pathways">Explore pathways</a>
              </div>
              <div className="hero-caption">
                <span className="caption-line" /> AICIC 2027 Conference <b>·</b> AJIC Journal <b>·</b> Double-Anonymous Peer Review
              </div>
            </div>
            <div className="hero-visual">
              <div className="photo-frame">
                <img src="/research-collaboration.jpg" alt="Colleagues reviewing documents together at a desk" />
              </div>
              <div className="photo-tag">
                <span>
                  <strong>Scholarly collaboration</strong>
                  <small>Structured review · Human-led decisions</small>
                </span>
              </div>
              <div className="hero-orbit" aria-hidden="true" />
            </div>
          </div>
        </section>

        <section id="pathways" className="section">
          <div className="section-heading">
            <div className="overline">SUBMISSION PATHWAYS</div>
            <h2>Where would you like to submit?</h2>
            <p>Choose the programme that matches your work. Each maintains its own editorial standards, review criteria, and decision authority.</p>
          </div>
          <div className="path-grid">
            <article className="path-card conference">
              <div className="card-top">
                <span className="badge">Conference</span>
                <span className="card-index">01 · AICIC 2027</span>
              </div>
              <div className="path-art">
                <StudyObject kind="conference" />
                <img className="path-logo" src="/aicic-2027.jpeg" alt="AICIC 2027" />
              </div>
              <h3>AICIC 2027 Conference</h3>
              <p>Submit full papers, short papers, or extended abstracts for track-based review, committee decisions, and proceedings collection.</p>
              <div className="path-meta">
                <span><strong>{aicic?.tracks?.length || 4}</strong> active tracks</span>
                <span><strong>{aicic?.deadline_at ? formatWatDateTime(aicic.deadline_at) : "2027 Call Open"}</strong></span>
              </div>
              <div className="path-actions">
                <Link className="button primary" href="/workspace/author?section=new&programme=AICIC">Submit to AICIC <span aria-hidden="true">→</span></Link>
                <Link className="button outline" href="/aicic">Guidelines &amp; tracks</Link>
              </div>
            </article>

            <article className="path-card journal">
              <div className="card-top">
                <span className="badge gold">Journal</span>
                <span className="card-index">02 · AJIC</span>
              </div>
              <div className="path-art">
                <StudyObject kind="journal" />
                <span className="path-journal-mark" aria-hidden="true">AJIC</span>
              </div>
              <h3>AJIC Journal</h3>
              <p>Submit original research articles, review papers, case studies, or policy briefs for double-blind peer review. Published April &amp; October.</p>
              <div className="path-meta">
                <span><strong>{ajic?.tracks?.length || 4}</strong> subject areas</span>
                <span><strong>Year-round rolling intake</strong></span>
              </div>
              <div className="path-actions">
                <Link className="button primary" href="/workspace/author?section=new&programme=AJIC">Submit to AJIC <span aria-hidden="true">→</span></Link>
                <Link className="button outline" href="/ajic">Editorial policy</Link>
              </div>
            </article>
          </div>
        </section>

        <section className="guide">
          <div className="section">
            <div className="overline">HOW IT WORKS</div>
            <h2>Transparent from submission to final files</h2>
            <div className="guide-grid">
              {[
                ["01", "Submit & receive a reference", "Choose your programme, track, and category, upload your PDF or DOCX manuscript, and get an official reference number immediately."],
                ["02", "Independent peer review", "Track Chairs and Editors screen submissions for scope, manage conflict-of-interest checks, and collect structured reviewer reports."],
                ["03", "Human-led decisions & revisions", "Read formal committee or editorial feedback, respond with revised versions, and upload camera-ready final files after acceptance."],
              ].map(([n, t, d]) => (
                <div className="guide-item" key={n}>
                  <span>{n}</span>
                  <h3>{t}</h3>
                  <p>{d}</p>
                </div>
              ))}
            </div>
            <p className="note">
              Sponsorship has no influence on academic review or decisions. AICIC conference proceedings and the AJIC journal pathway remain strictly separate; conference acceptance does not guarantee journal publication or indexing.
            </p>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
