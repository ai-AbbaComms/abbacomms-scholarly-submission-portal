import Link from "next/link";
import { notFound } from "next/navigation";
import { Header, Footer } from "../chrome";
import { createClient } from "../../lib/supabase/server";
import { DeadlineDisplay } from "../components/DeadlineDisplay";
import type { ProgrammeCode, PublicProgrammeInfo } from "../../lib/portal-types";

export const dynamic = "force-dynamic";

const PROGRAMME_CONTENT = {
  aicic: {
    code: "AICIC" as ProgrammeCode,
    label: "Conference pathway",
    title: "AICIC 2027 Conference",
    subtitle: "Conference paper submission, track review & proceedings",
    description:
      "Submit original conference papers for AICIC 2027. Papers undergo completeness and scope screening by a Track Chair, independent peer review, and formal Scientific & Technical Committee decision.",
    steps: [
      "Create or sign in to your AbbaComms researcher account.",
      "Select your AICIC 2027 track and paper category (Full paper, Short paper, or Extended abstract).",
      "Upload your manuscript (PDF, DOC, or DOCX up to 25 MB) and confirm the originality declaration.",
      "Track screening, peer review, committee decision, revisions, and camera-ready final files in your Author workspace.",
    ],
    externalUrl: "https://abbacomms.com/aicic2026/",
    externalLabel: "Visit main AICIC website",
    fallbackTracks: [
      "Digital Inclusion & Connectivity",
      "Innovation for Sustainable Development",
      "AI, Data & Emerging Technologies",
      "Strategic & Corporate Communication",
    ],
    fallbackCategories: ["Full paper", "Short paper", "Extended abstract"],
  },
  ajic: {
    code: "AJIC" as ProgrammeCode,
    label: "Journal pathway",
    title: "AbbaComms Journal of Innovation & Communication (AJIC)",
    subtitle: "Year-round journal manuscript submission & double-blind review",
    description:
      "Submit original scholarship to AJIC throughout the year. Manuscripts are screened by the editorial team and evaluated through independent double-anonymous peer review ahead of our April and October issues.",
    steps: [
      "Create or sign in to your AbbaComms researcher account.",
      "Select your AJIC subject area and article category (Research article, Review paper, Case study, or Policy brief).",
      "Upload an anonymized manuscript (PDF, DOC, or DOCX up to 25 MB) and confirm originality.",
      "Follow editorial screening, multi-round peer review, revision requests, and final production files in your workspace.",
    ],
    externalUrl: "https://abbacomms.com/ajic/guidelines/",
    externalLabel: "Read full AJIC author guidelines",
    fallbackTracks: [
      "Strategic Communication",
      "AI and Society",
      "Media, Journalism & Public Policy",
      "Innovation & Communication Systems",
    ],
    fallbackCategories: ["Research article", "Review paper", "Case study", "Policy brief"],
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
    // Fallback to static defaults if RPC is not yet migrated
  }

  const tracks = info?.tracks?.length ? info.tracks.map((t) => t.name) : [...item.fallbackTracks];
  const categories = info?.categories?.length ? info.categories : [...item.fallbackCategories];
  const policy = info?.review_policy;

  return (
    <>
      <Header initialUserEmail={userEmail} />
      <main className="section programme-page">
        <Link className="back-link" href="/">← All submission pathways</Link>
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
        </div>

        <DeadlineDisplay
          iso={info?.deadline_at ?? (item.code === "AICIC" ? "2027-06-18T17:00:00+01:00" : null)}
          label={item.code === "AICIC" ? "AICIC 2027 submission deadline" : "AJIC intake schedule"}
        />

        <div className="programme-grid">
          <section className="programme-panel">
            <h2>{item.code === "AICIC" ? "Conference tracks" : "Journal subject areas"}</h2>
            <ul className="programme-tag-list">
              {tracks.map((t) => <li key={t}>{t}</li>)}
            </ul>
            <h3>Accepted categories</h3>
            <div className="programme-pill-row">
              {categories.map((c) => <span className="badge" key={c}>{c}</span>)}
            </div>
          </section>

          <section className="programme-panel">
            <h2>Peer review standards</h2>
            <dl className="policy-dl">
              <div><dt>Review model</dt><dd>{policy?.anonymity || "Double anonymous"}</dd></div>
              <div><dt>Independent reviews</dt><dd>At least {policy?.target || 2} per manuscript (+ additional review if assessments disagree)</dd></div>
              <div><dt>Evaluation criteria</dt><dd>{(policy?.criteria?.length ? policy.criteria : ["Originality", "Relevance", "Methodology", "Clarity", "Contribution"]).join(" · ")}</dd></div>
              <div><dt>Accepted formats</dt><dd>PDF, DOC, DOCX (max 25 MB)</dd></div>
            </dl>
          </section>
        </div>

        <section className="programme-panel" style={{ maxWidth: "100%" }}>
          <h2>{item.subtitle}</h2>
          <ol>{item.steps.map((step) => <li key={step}>{step}</li>)}</ol>
        </section>

        <p className="note">
          {item.code === "AICIC"
            ? "AICIC conference acceptance does not guarantee AJIC journal publication or indexing. Invited papers follow a separate AJIC editorial review."
            : "AJIC operates an independent editorial process. Publication charges and waivers remain subject to AJIC policy."}
        </p>
      </main>
      <Footer />
    </>
  );
}
