import Link from "next/link";
import { Header, Footer } from "./chrome";
import { HeroSubmitCta } from "./components/HeroSubmitCta";
import { createClient } from "../lib/supabase/server";
import { formatWatDateTime, type PublicProgrammeInfo } from "../lib/portal-types";

export const dynamic = "force-dynamic";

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
              <div className="kicker"><span /> ABBACOMMS SCHOLARLY PORTAL (ASP)</div>
              <h1>Research deserves<br className="desktop-break" /> a clear path.</h1>
              <div className="hero-tagline">Connecting Research. Advancing Knowledge.</div>
              <p>Submit conference papers to AICIC 2027 or original manuscripts to AJIC, and follow every stage of independent peer review from one secure workspace.</p>
              <HeroSubmitCta isSignedIn={Boolean(userEmail)} />
              <div className="hero-caption">
                <span className="caption-line" /> Born in Africa. Built for the World. <b>·</b> AICIC 2027 <b>·</b> AJIC Journal
              </div>
            </div>
            <div className="hero-visual">
              <div className="photo-frame">
                <img src="/research-collaboration.jpg" alt="Colleagues reviewing documents together at a desk" />
              </div>
            </div>
          </div>
        </section>

        <section className="trust-strip" aria-label="Portal highlights">
          <div className="trust-strip-inner">
            <div><strong>AICIC 2027</strong><span>14–15 Aug 2027 · Fully Virtual · {aicic?.deadline_at ? `Deadline ${formatWatDateTime(aicic.deadline_at)}` : "Call Open"}</span></div>
            <div><strong>AJIC Journal</strong><span>April Issue &amp; October Issue · ISSN 3115-6274</span></div>
            <div><strong>Double-Anonymous</strong><span>Independent Peer Review &amp; COI Checks</span></div>
            <div><strong>COPE-Aligned</strong><span>Cross-Programme Originality Screening</span></div>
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
                <img
                  className="path-logo"
                  src="/aicic-2027.jpeg"
                  alt="AICIC 2027 — AbbaComms International Conference on Innovation & Communication"
                />
              </div>
              <h3>AICIC 2027 Conference</h3>
              <p>Fully virtual conference on 14–15 August 2027. Submit full papers, short papers, or extended abstracts across 4 official tracks for double-anonymous peer review and proceedings (ISBN Digital 978-978-64444-7-5 · Print 978-978-64444-8-2). Registration fees will be announced.</p>
              <div className="path-meta">
                <span><strong>{aicic?.tracks?.length ?? 4}</strong> official tracks</span>
                <span><strong>{aicic?.deadline_at ? `Deadline: ${formatWatDateTime(aicic.deadline_at)}` : "Rolling intake"}</strong></span>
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
                <img
                  className="path-logo ajic"
                  src="/ajic-logo-white.png"
                  alt="AJIC — AbbaComms Journal of Innovation & Communication"
                />
              </div>
              <h3>AJIC Journal</h3>
              <p>Peer-reviewed, open-access journal published twice annually (April Issue &amp; October Issue). Submit original research articles, review papers, case studies, or policy briefs for double-anonymous peer review. CC BY 4.0 (authors retain copyright) · Print ISSN 3115-6274 · Online ISSN 3115-6282.</p>
              <div className="path-meta">
                <span><strong>{ajic?.tracks?.length ?? 7}</strong> official focus areas</span>
                <span><strong>{ajic?.deadline_at ? `Deadline: ${formatWatDateTime(ajic.deadline_at)}` : "APC USD 150 (after acceptance only)"}</strong></span>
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
            <div className="guide-header">
              <div>
                <div className="overline">PUBLICATION WORKFLOW</div>
                <h2>Transparent from submission to final files</h2>
                <p>Every manuscript follows a structured, auditable scholarly workflow with clear status tracking at every stage.</p>
              </div>
              <Link className="button primary" href={userEmail ? "/workspace/author?section=new" : "/auth/sign-up"}>
                {userEmail ? "Start a submission" : "Get started"} <span aria-hidden="true">→</span>
              </Link>
            </div>

            <div className="guide-grid">
              {[
                {
                  num: "01",
                  tag: "Intake",
                  title: "Submit & receive a reference",
                  desc: "Choose AICIC 2027 or AJIC, select your track and category, upload your PDF or DOCX manuscript, and receive an official reference number immediately.",
                  icon: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M12 18v-6M9 15h6",
                },
                {
                  num: "02",
                  tag: "Assessment",
                  title: "Independent peer review",
                  desc: "Track Chairs and Editors verify completeness and scope, enforce conflict-of-interest checks, and collect structured double-anonymous reviewer reports.",
                  icon: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 7a4 4 0 1 0 0-8 4 4 0 0 0 0 8M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
                },
                {
                  num: "03",
                  tag: "Outcome",
                  title: "Decisions, revisions & final files",
                  desc: "Review formal committee or editorial feedback in your workspace, respond with revised rounds when requested, and submit camera-ready final files.",
                  icon: "M22 11.08V12a10 10 0 1 1-5.93-9.14M22 4 12 14.01l-3-3",
                },
              ].map((step) => (
                <article className="guide-item" key={step.num}>
                  <div className="guide-item-top">
                    <span className="guide-icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d={step.icon} />
                      </svg>
                    </span>
                    <span className="guide-step-pill">{step.num} · {step.tag}</span>
                  </div>
                  <h3>{step.title}</h3>
                  <p>{step.desc}</p>
                </article>
              ))}
            </div>

            <div className="governance-card">
              <div className="governance-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <path d="M9 12l2 2 4-4" />
                </svg>
              </div>
              <div>
                <strong>Editorial Independence &amp; Academic Integrity</strong>
                <p>
                  Sponsorship has no influence on academic review, reviewer assignments, or decisions. AICIC conference proceedings and the AJIC journal pathway remain strictly separate; conference acceptance does not guarantee journal publication or indexing.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
