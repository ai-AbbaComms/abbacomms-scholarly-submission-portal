import type { Metadata } from "next";
import Link from "next/link";
import { Header, Footer } from "./chrome";
import { HeroSubmitCta } from "./components/HeroSubmitCta";
import { createClient } from "../lib/supabase/server";
import {
  formatLongWatDateTime,
  isProgrammeIntakeOpen,
  type PublicProgrammeInfo,
} from "../lib/portal-types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "AbbaComms Scholarly Portal (ASP) — AICIC 2027 & AJIC",
  description:
    "Prepare drafts and review official guidelines for the AbbaComms International Conference on Innovation and Communication (AICIC 2027, 14–15 August 2027, virtual) and the AbbaComms Journal of Innovation and Communication (AJIC) with double-anonymous peer review.",
  openGraph: {
    title: "AbbaComms Scholarly Portal (ASP) — AICIC 2027 & AJIC",
    description:
      "Connecting Research. Advancing Knowledge. Born in Africa. Built for the World. Official scholarly portal for AICIC 2027 and AJIC.",
    url: "https://scholarly.abbacomms.com/",
  },
};

const AICIC_OPENS_AT_ISO = "2027-01-16T00:00:00+01:00";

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

  const aicicOpenNow = isProgrammeIntakeOpen("AICIC", aicic?.review_policy, aicic?.deadline_at);
  const ajicOpenNow = isProgrammeIntakeOpen("AJIC", ajic?.review_policy, ajic?.deadline_at);
  const anyIntakeOpen = aicicOpenNow || ajicOpenNow;

  return (
    <>
      <Header initialUserEmail={userEmail} />
      <main id="main-content" tabIndex={-1}>
        <section className="hero">
          <div className="hero-inner">
            <div className="hero-copy">
              <div className="kicker"><span /> ABBACOMMS SCHOLARLY PORTAL (ASP)</div>
              <h1>Research deserves<br className="desktop-break" /> a clear path.</h1>
              <div className="hero-tagline">Connecting Research. Advancing Knowledge.</div>
              <p>
                {anyIntakeOpen
                  ? "Prepare and submit conference papers to the AbbaComms International Conference on Innovation and Communication (AICIC 2027) or manuscripts to the AbbaComms Journal of Innovation and Communication (AJIC), and follow double-anonymous peer review from one secure workspace."
                  : "Submissions are currently closed for both programmes (draft-only mode). Prepare your AICIC 2027 or AJIC draft for the AbbaComms International Conference on Innovation and Communication (AICIC 2027) or the AbbaComms Journal of Innovation and Communication (AJIC) ahead of official launch."}
              </p>
              <HeroSubmitCta
                isSignedIn={Boolean(userEmail)}
                aicicOpenNow={aicicOpenNow}
                ajicOpenNow={ajicOpenNow}
              />
              <div className="hero-caption">
                <span className="caption-line" /> Born in Africa. Built for the World. <b>·</b> AICIC 2027 <b>·</b> AJIC Journal
              </div>
            </div>
            <div className="hero-visual">
              <div className="photo-frame">
                <picture>
                  <source srcSet="/research-collaboration.webp" type="image/webp" />
                  <img
                    src="/research-collaboration.jpg"
                    alt="Colleagues reviewing scholarly documents together at a desk"
                    width={1600}
                    height={1067}
                    className="img-skeleton"
                  />
                </picture>
              </div>
            </div>
          </div>
        </section>

        <section className="trust-strip" aria-label="Portal highlights">
          <div className="trust-strip-inner">
            <div>
              <strong>AICIC 2027</strong>
              <span>14–15 August 2027 · Fully Virtual · {aicic?.deadline_at ? `Deadline ${formatLongWatDateTime(aicic.deadline_at)}` : "Opens 16 January 2027"}</span>
            </div>
            <div>
              <strong>AJIC Journal</strong>
              <span>Call for Papers · April Issue &amp; October Issue · Print ISSN <span className="nowrap-id">3115&#8209;6274</span></span>
            </div>
            <div>
              <strong>Double-Anonymous</strong>
              <span>Independent Peer Review &amp; Conflict of Interest (COI) Checks</span>
            </div>
            <div>
              <strong>COPE-Aligned</strong>
              <span>Committee on Publication Ethics Standards &amp; Originality Screening</span>
            </div>
          </div>
        </section>

        <section id="pathways" className="section">
          <div className="section-heading">
            <div className="overline">{anyIntakeOpen ? "SUBMISSION PATHWAYS" : "SCHOLARLY PATHWAYS · SUBMISSIONS CURRENTLY CLOSED"}</div>
            <h2>{anyIntakeOpen ? "Where would you like to submit?" : "Choose a pathway to prepare your draft"}</h2>
            <p>Choose the programme that matches your work. Each maintains its own editorial standards, review criteria, and decision authority.</p>
          </div>
          <div className="path-grid">
            <article className="path-card conference">
              <div className="card-top">
                <span className="card-kicker">Conference · 01</span>
                <span className="status-pill gold">{aicicOpenNow ? "Intake open" : "Drafts open"}</span>
              </div>
              <div className="path-art">
                <picture>
                  <source srcSet="/aicic-2027.webp" type="image/webp" />
                  <img
                    className="path-logo img-skeleton"
                    src="/aicic-2027.jpeg"
                    alt="AICIC 2027 — AbbaComms International Conference on Innovation and Communication"
                    width={1600}
                    height={524}
                    loading="lazy"
                  />
                </picture>
              </div>
              <h3>AICIC 2027 Conference</h3>
              <p>
                Fully virtual conference on 14–15 August 2027 across {aicic?.tracks?.length ?? 4} official tracks (Full paper, Short paper, Extended abstract) with double-anonymous peer review.
              </p>
              <dl className="path-facts">
                <div>
                  <dt>Intake</dt>
                  <dd>Opens 16 January 2027 · Deadline {aicic?.deadline_at ? formatLongWatDateTime(aicic.deadline_at) : "31 March 2027, 23:59 WAT (UTC+1)"}</dd>
                </div>
                <div>
                  <dt>Proceedings ISBNs</dt>
                  <dd>Digital <span className="nowrap-id">978&#8209;978&#8209;64444&#8209;7&#8209;5</span> · Print <span className="nowrap-id">978&#8209;978&#8209;64444&#8209;8&#8209;2</span></dd>
                </div>
                <div>
                  <dt>Fees</dt>
                  <dd>Registration fees will be announced.</dd>
                </div>
              </dl>
              <div className="path-actions">
                <Link className="button primary" href="/workspace/author?section=new&programme=AICIC">
                  {aicicOpenNow ? "Submit to AICIC" : "Prepare AICIC Draft"} <span aria-hidden="true">→</span>
                </Link>
                <Link className="button outline" href="/aicic">Guidelines &amp; tracks</Link>
              </div>
            </article>

            <article className="path-card journal">
              <div className="card-top">
                <span className="card-kicker">Journal · 02</span>
                <span className={`status-pill ${ajicOpenNow ? "green" : "gold"}`}>{ajicOpenNow ? "Intake open" : "Call for Papers · Drafts open"}</span>
              </div>
              <div className="path-art">
                <picture>
                  <source srcSet="/ajic-logo-white.webp" type="image/webp" />
                  <img
                    className="path-logo img-skeleton"
                    src="/ajic-logo-white.png"
                    alt="AJIC — AbbaComms Journal of Innovation and Communication"
                    width={1396}
                    height={751}
                    loading="lazy"
                  />
                </picture>
              </div>
              <h3>AJIC Journal</h3>
              <p>
                Peer-reviewed, open-access journal with an active Call for Papers for its April Issue &amp; October Issue across {ajic?.tracks?.length ?? 7} official focus areas with double-anonymous peer review.
              </p>
              <dl className="path-facts">
                <div>
                  <dt>ISSNs</dt>
                  <dd>Print <span className="nowrap-id">3115&#8209;6274</span> · Online <span className="nowrap-id">3115&#8209;6282</span></dd>
                </div>
                <div>
                  <dt>Licence</dt>
                  <dd>Creative Commons Attribution 4.0 (CC BY 4.0) — authors retain copyright</dd>
                </div>
                <div>
                  <dt>Article Processing Charge (APC) &amp; Waivers</dt>
                  <dd>USD 150 (after acceptance only) · <Link href="/policies#charges-waivers" className="inline-text-link">Waiver policy</Link></dd>
                </div>
              </dl>
              <div className="path-actions">
                <Link className="button primary" href="/workspace/author?section=new&programme=AJIC">
                  {ajicOpenNow ? "Submit to AJIC" : "Prepare AJIC Draft"} <span aria-hidden="true">→</span>
                </Link>
                <Link className="button outline" href="/ajic">Call for Papers &amp; policy</Link>
              </div>
            </article>
          </div>
        </section>

        <section className="guide">
          <div className="section">
            <div className="guide-header">
              <div>
                <div className="overline">PUBLICATION WORKFLOW</div>
                <h2>Transparent from draft to final files</h2>
                <p>Every manuscript follows a structured, auditable scholarly workflow with clear status tracking at every stage.</p>
              </div>
              <Link className="button primary" href={userEmail ? "/workspace/author?section=new" : "#pathways"}>
                {userEmail ? (anyIntakeOpen ? "Start a submission" : "Prepare a draft") : "Choose a pathway"} <span aria-hidden="true">→</span>
              </Link>
            </div>

            <div className="guide-grid">
              {[
                {
                  num: "01",
                  tag: "Intake",
                  title: "Prepare draft & receive a reference",
                  desc: "Choose AICIC 2027 or AJIC, select your track and category, upload your anonymised manuscript (editable Word .doc/.docx for AJIC; PDF, DOC, or DOCX for AICIC 2027), and receive an official reference number once intake opens.",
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
