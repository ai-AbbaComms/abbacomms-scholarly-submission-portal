import Link from "next/link";
import { notFound } from "next/navigation";
import { Header, Footer } from "../chrome";
import { createClient } from "../../lib/supabase/server";
import { DeadlineDisplay } from "../components/DeadlineDisplay";
import { formatWatDateTime, type ProgrammeCode, type PublicProgrammeInfo } from "../../lib/portal-types";

export const dynamic = "force-dynamic";

const AICIC_SCHEDULE = [
  { label: "Submission opens", date: "16 January 2027" },
  { label: "Submission deadline", date: "31 March 2027, 23:59 WAT (UTC+1)" },
  { label: "Decision notifications", date: "30 April 2027" },
  { label: "Final manuscript deadline", date: "31 May 2027" },
  { label: "Registration & payments close", date: "30 June 2027" },
  { label: "Conference (Fully Virtual)", date: "14–15 August 2027" },
];

const AJIC_SCHEDULE = [
  { label: "Publication schedule", date: "Twice annually · April Issue & October Issue" },
  { label: "Manuscript intake", date: "Open year-round (rolling)" },
  { label: "Print & Online ISSN", date: "Print 3115-6274 · Online 3115-6282" },
  { label: "Open access & licence", date: "Peer-reviewed open-access · CC BY 4.0 (authors retain copyright)" },
  { label: "Article Processing Charge", date: "USD 150 after acceptance only · Request waivers before submitting" },
  { label: "Identifiers & indexing", date: "No DOIs assigned currently · Indexing is not guaranteed" },
];

const PROGRAMME_CONTENT = {
  aicic: {
    code: "AICIC" as ProgrammeCode,
    label: "Conference Pathway · 14–15 August 2027 · Fully Virtual",
    logoSrc: "/aicic-2027.jpeg",
    logoAlt: "AICIC 2027 — AbbaComms International Conference on Innovation & Communication",
    title: "AICIC 2027 Conference",
    subtitle: "Conference paper submission, track review & proceedings",
    description:
      "Submit original conference papers for AICIC 2027 (14–15 August 2027, fully virtual). Papers undergo Track Chair completeness and originality screening, independent double-anonymous peer review, and formal Scientific & Technical Committee decision. Proceedings ISBNs: Digital 978-978-64444-7-5 · Print 978-978-64444-8-2. Registration fees will be announced.",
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
    label: "Peer-Reviewed Open-Access Journal · April Issue & October Issue",
    logoSrc: "/ajic-logo-white.png",
    logoAlt: "AJIC — AbbaComms Journal of Innovation & Communication",
    title: "AbbaComms Journal of Innovation & Communication (AJIC)",
    subtitle: "Independent journal manuscript submission & double-anonymous review",
    description:
      "AJIC is a peer-reviewed, open-access journal (Print ISSN 3115-6274 · Online ISSN 3115-6282) published twice annually in an April Issue and an October Issue. Articles are published under CC BY 4.0 with authors retaining copyright. An APC of USD 150 applies after acceptance only, and waiver requests must be submitted before submitting a manuscript. No DOIs are assigned currently, and indexing is not guaranteed.",
    steps: [
      "Review the official AJIC author guidelines (abbacomms.com/ajic/guidelines/) and Publication Ethics & Policies. Submit any fee waiver request before submitting your manuscript.",
      "Select one of the seven official AJIC focus areas (with Education and Sustainability welcomed as cross-cutting themes) and your article category.",
      "Upload an anonymized manuscript (PDF, DOC, or DOCX up to 25 MB) with full originality, related-work, and funding declarations.",
      "Track editorial screening, independent double-anonymous peer review, revision rounds, proof approval, and April Issue or October Issue publication in your workspace.",
    ],
    externalUrl: "https://abbacomms.com/ajic/guidelines/",
    externalLabel: "Official AJIC author guidelines",
    fallbackTracks: [
      "Strategic Communication",
      "AI and Society",
      "Digital Inclusion",
      "Innovation for Development",
      "Media and Storytelling",
      "Policy, Governance and Impact",
      "Emerging Technologies",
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
  const rawCategories = Array.isArray(info?.categories)
    ? info.categories.map((c) => String(c || "").trim()).filter((c) => c.length >= 3)
    : [];
  const categories = rawCategories.length ? rawCategories : [...item.fallbackCategories];
  const policy = info?.review_policy;
  const liveDeadlineAt = info ? info.deadline_at : (item.code === "AICIC" ? "2027-03-31T23:59:00+01:00" : null);
  const schedule = item.code === "AICIC"
    ? AICIC_SCHEDULE.map((m) =>
        m.label === "Submission deadline"
          ? { ...m, date: liveDeadlineAt ? formatWatDateTime(liveDeadlineAt) : "Rolling intake" }
          : m
      )
    : AJIC_SCHEDULE;

  return (
    <>
      <Header initialUserEmail={userEmail} />
      <main className="section programme-page">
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

        {item.code === "AICIC" && (
          <div className="callout-box" style={{ background: "#fef3c7", borderColor: "#f59e0b", color: "#92400e", margin: "16px 0 24px" }}>
            <strong>AICIC 2027 Manuscript Intake Schedule Notice</strong>
            <p style={{ margin: "4px 0 0" }}>
              Formal manuscript submission for AICIC 2027 opens on <strong>16 January 2027</strong>. Authors may prepare drafts now in their workspace using <strong>&ldquo;Save draft&rdquo;</strong> (submission deadline: 31 March 2027, 23:59 WAT).
            </p>
          </div>
        )}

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
          iso={liveDeadlineAt}
          label={item.code === "AICIC" ? "AICIC 2027 submission deadline" : "AJIC intake schedule"}
        />

        <section className="programme-panel" style={{ maxWidth: "100%" }}>
          <h2>{item.code === "AICIC" ? "Approved AICIC 2027 Schedule" : "Official AJIC Publication Facts & Schedule"}</h2>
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
            <h2>{item.code === "AICIC" ? `Official Academic Tracks (${tracks.length})` : `Official Focus Areas (${tracks.length})`}</h2>
            <ul className="programme-tag-list">
              {tracks.map((t) => <li key={t}>{t}</li>)}
            </ul>
            {item.code === "AJIC" && (
              <p className="note" style={{ marginTop: 12 }}>
                <strong>Cross-cutting themes:</strong> Education and Sustainability are welcomed across all seven AJIC focus areas.
              </p>
            )}
            <h3>Accepted Categories</h3>
            <div className="programme-pill-row">
              {categories.map((c) => <span className="badge" key={c}>{c}</span>)}
            </div>
          </section>

          <section className="programme-panel">
            <h2>Peer Review &amp; Integrity Standards</h2>
            <dl className="policy-dl">
              <div><dt>Review model</dt><dd>{policy?.anonymity || "Double-anonymous"}</dd></div>
              <div><dt>Independent reviews</dt><dd>At least {policy?.target || 2} per manuscript (+ 3rd review when assessments disagree)</dd></div>
              <div><dt>Originality check</dt><dd>Mandatory cross-programme duplicate &amp; overlap screening</dd></div>
              <div><dt>Evaluation criteria</dt><dd>{(policy?.criteria?.length ? policy.criteria : ["Originality", "Relevance", "Methodology", "Clarity", "Contribution"]).join(" · ")}</dd></div>
              <div><dt>Accepted formats</dt><dd>PDF, DOC, DOCX (max 25 MB, magic-byte &amp; SHA-256 verified)</dd></div>
              {item.code === "AICIC" && (
                <>
                  <div><dt>Proceedings ISBNs</dt><dd>Digital 978-978-64444-7-5 · Print 978-978-64444-8-2</dd></div>
                  <div><dt>Conference fees</dt><dd>Registration fees will be announced. Registration closes 30 June 2027.</dd></div>
                  <div><dt>Proceedings licensing</dt><dd>Separate from AJIC&apos;s CC BY 4.0 journal licence; proceedings licensing terms are not yet published pending formal approval.</dd></div>
                  <div><dt>Journal separation</dt><dd>Conference acceptance never guarantees AJIC publication or indexing.</dd></div>
                </>
              )}
              {item.code === "AJIC" && (
                <>
                  <div><dt>ISSNs</dt><dd>Print ISSN 3115-6274 · Online ISSN 3115-6282</dd></div>
                  <div><dt>Access &amp; copyright</dt><dd>Peer-reviewed open-access · CC BY 4.0 (authors retain copyright)</dd></div>
                  <div><dt>APC &amp; waivers</dt><dd>USD 150 payable after acceptance only; request waivers before submitting</dd></div>
                  <div><dt>DOIs &amp; indexing</dt><dd>No DOIs are assigned currently; indexing is not guaranteed</dd></div>
                </>
              )}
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
