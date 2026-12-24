import Link from "next/link";
import { notFound } from "next/navigation";
import { Header, Footer } from "../chrome";
import { createClient } from "../../lib/supabase/server";
import { DeadlineDisplay } from "../components/DeadlineDisplay";
import type { ProgrammeCode, PublicProgrammeInfo } from "../../lib/portal-types";

export const dynamic = "force-dynamic";

const AICIC_SCHEDULE = [
  { label: "Submission opens", date: "16 January 2027" },
  { label: "Submission deadline", date: "31 March 2027" },
  { label: "Decision notifications", date: "30 April 2027" },
  { label: "Final manuscript deadline", date: "31 May 2027" },
  { label: "Registration closes", date: "30 June 2027" },
  { label: "Conference (Fully Virtual)", date: "14–15 August 2027" },
];

const AJIC_SCHEDULE = [
  { label: "Manuscript intake", date: "Open year-round (rolling)" },
  { label: "Spring issue publication", date: "April (Annual)" },
  { label: "Autumn issue publication", date: "October (Annual)" },
  { label: "Peer-review model", date: "Double-anonymous (2+ reviewers)" },
];

const PROGRAMME_CONTENT = {
  aicic: {
    code: "AICIC" as ProgrammeCode,
    label: "Conference pathway · Fully Virtual",
    logoSrc: "/aicic-2027.jpeg",
    logoAlt: "AICIC 2027 — AbbaComms International Conference on Innovation & Communication",
    title: "AICIC 2027 Conference",
    subtitle: "Conference paper submission, track review & proceedings",
    description:
      "Submit original conference papers for AICIC 2027 (14–15 August 2027, fully virtual). Papers undergo completeness and originality screening by a Track Chair, independent double-anonymous peer review, and formal Scientific & Technical Committee decision.",
    steps: [
      "Create or sign in to your AbbaComms researcher account.",
      "Select one of the four official AICIC 2027 academic tracks and your paper category.",
      "Upload an anonymized manuscript (PDF, DOC, or DOCX up to 25 MB) and complete originality, funding, COI, and AI-use declarations.",
      "Follow screening, peer review, committee decisions, revisions, and camera-ready final files in your Author workspace.",
    ],
    externalUrl: "https://abbacomms.com/aicic2027/",
    externalLabel: "Official AICIC 2027 website",
    fallbackTracks: [
      "Innovation, Technology & Society",
      "Strategic Communication & Policy",
      "Digital Inclusion & Emerging Technologies",
      "AI, Sustainability, Education & Global Development",
    ],
    fallbackCategories: ["Full paper (4,000–6,000 words)", "Short paper (2,000–3,500 words)", "Extended abstract (800–1,500 words)"],
  },
  ajic: {
    code: "AJIC" as ProgrammeCode,
    label: "Journal pathway · Year-Round Intake",
    logoSrc: "/ajic-logo-white.png",
    logoAlt: "AJIC — AbbaComms Journal of Innovation & Communication",
    title: "AbbaComms Journal of Innovation & Communication (AJIC)",
    subtitle: "Independent journal manuscript submission & double-anonymous review",
    description:
      "Submit original scholarship to AJIC throughout the year. Manuscripts are screened for scope and originality by the Editorial Board and evaluated via double-anonymous peer review ahead of our April and October issues.",
    steps: [
      "Review the official AJIC author guidelines and Publication Ethics & Transparency policies.",
      "Select your AJIC subject area and article category (Research article, Review paper, Case study, or Policy brief).",
      "Upload an anonymized manuscript (PDF, DOC, or DOCX up to 25 MB) with full originality, related-work, and funding declarations.",
      "Track editorial screening, independent peer review, revision rounds, proof approval, and publication in your workspace.",
    ],
    externalUrl: "https://abbacomms.com/ajic/guidelines/",
    externalLabel: "Official AJIC author guidelines",
    fallbackTracks: [
      "Artificial Intelligence & Society",
      "Digital Inclusion & Transformation",
      "Media Integrity & Journalism",
      "Responsible Innovation",
      "Strategic Communication & Policy",
    ],
    fallbackCategories: ["Research article (5,000–8,000 words)", "Review paper (6,000–9,000 words)", "Case study (3,500–5,500 words)", "Policy brief (2,000–3,500 words)"],
  },
} as const;

export default async function ProgrammePage({ params }: { params: Promise<{ programme: string }> }) {
  const { programme } = await params;
  if (programme !== "aicic" && programme !== "ajic") notFound();

  const item = PROGRAMME_CONTENT[programme];
  let userEmail: string | null = null;
  let info: PublicProgrammeInfo | null = null;

  try {
    const supabase = await createClient();
    const [{ data: { user } }, { data: rpcInfo }] = await Promise.all([
      supabase.auth.getUser(),
      supabase.rpc("get_public_programme_info", { p_programme: item.code }),
    ]);
    userEmail = user?.email ?? null;
    info = (rpcInfo as PublicProgrammeInfo) || null;
  } catch {
    // Fallback to static defaults
  }

  const tracks = info?.tracks?.length ? info.tracks.map((t) => t.name) : [...item.fallbackTracks];
  const categories = info?.categories?.length ? info.categories : [...item.fallbackCategories];
  const policy = info?.review_policy;
  const schedule = item.code === "AICIC" ? AICIC_SCHEDULE : AJIC_SCHEDULE;

  return (
    <>
      <Header initialUserEmail={userEmail} />
      <main className="section programme-page">
        <Link className="back-link" href="/">← All submission pathways</Link>
        <div className="programme-logo-row">
          <div className="programme-logo-wrap">
            <img
              className={`programme-logo${item.code === "AJIC" ? " ajic" : ""}`}
              src={item.logoSrc}
              alt={item.logoAlt}
            />
          </div>
        </div>
        <div className="overline">{item.label}</div>
        <h1>{item.title}</h1>
        <p className="lead">{item.description}</p>

        <div className="programme-cta-bar">
          <Link className="button primary" href={`/workspace/author?section=new&programme=${item.code}`}>
            Submit to {item.code} <span aria-hidden="true">→</span>
          </Link>
          <a className="button outline" href={item.externalUrl} target="_blank" rel="noreferrer">
            {item.externalLabel} ↗
          </a>
          <Link className="button outline" href="/policies">
            Publication Ethics &amp; Policies
          </Link>
        </div>

        <DeadlineDisplay
          iso={info?.deadline_at ?? (item.code === "AICIC" ? "2027-03-31T23:59:00+01:00" : null)}
          label={item.code === "AICIC" ? "AICIC 2027 submission deadline" : "AJIC intake schedule"}
        />

        <section className="programme-panel" style={{ maxWidth: "100%" }}>
          <h2>{item.code === "AICIC" ? "Approved AICIC 2027 Schedule" : "AJIC Publication Schedule"}</h2>
          <div className="schedule-grid">
            {schedule.map((milestone) => (
              <div className="schedule-item" key={milestone.label}>
                <span>{milestone.label}</span>
                <strong>{milestone.date}</strong>
              </div>
            ))}
          </div>
        </section>

        <div className="programme-grid">
          <section className="programme-panel">
            <h2>{item.code === "AICIC" ? "Official Academic Tracks" : "Journal Focus Areas"}</h2>
            <ul className="programme-tag-list">
              {tracks.map((t) => <li key={t}>{t}</li>)}
            </ul>
            <h3>Accepted Categories</h3>
            <div className="programme-pill-row">
              {categories.map((c) => <span className="badge" key={c}>{c}</span>)}
            </div>
          </section>

          <section className="programme-panel">
            <h2>Peer Review &amp; Integrity Standards</h2>
            <dl className="policy-dl">
              <div><dt>Review model</dt><dd>{policy?.anonymity || "Double anonymous"}</dd></div>
              <div><dt>Independent reviews</dt><dd>At least {policy?.target || 2} per manuscript (+ 3rd review when assessments disagree)</dd></div>
              <div><dt>Originality check</dt><dd>Mandatory cross-programme duplicate &amp; overlap screening</dd></div>
              <div><dt>Evaluation criteria</dt><dd>{(policy?.criteria?.length ? policy.criteria : ["Originality", "Relevance", "Methodology", "Clarity", "Contribution"]).join(" · ")}</dd></div>
              <div><dt>Accepted formats</dt><dd>PDF, DOC, DOCX (max 25 MB, magic-byte &amp; SHA-256 verified)</dd></div>
            </dl>
          </section>
        </div>

        <section className="programme-panel" style={{ maxWidth: "100%" }}>
          <h2>{item.subtitle}</h2>
          <ol>{item.steps.map((step) => <li key={step}>{step}</li>)}</ol>
        </section>

        <p className="note">
          {item.code === "AICIC"
            ? "AICIC 2027 conference acceptance never automatically guarantees AJIC journal publication or indexing. Extended journal submissions must contain a substantive scholarly extension and undergo independent AJIC peer review."
            : "AJIC maintains an independent editorial workflow and publication schedule. Publication charges and fee waivers remain subject to official AJIC policy."}
        </p>
      </main>
      <Footer />
    </>
  );
}
