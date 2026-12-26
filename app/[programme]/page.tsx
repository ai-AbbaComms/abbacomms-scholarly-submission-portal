import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Header, Footer } from "../chrome";
import { createClient } from "../../lib/supabase/server";
import { DeadlineDisplay } from "../components/DeadlineDisplay";
import { SupportTriggerButton } from "../components/SupportTriggerButton";
import {
  AICIC_OFFICIAL_OPENS_AT_ISO,
  formatEditionPublicationLabel,
  formatLongWatDateTime,
  isProgrammeIntakeOpen,
  OFFICIAL_AICIC_TRACKS,
  OFFICIAL_AJIC_CATEGORIES,
  OFFICIAL_AJIC_SECTIONS,
  type ProgrammeCode,
  type PublicCatalogueEdition,
  type PublicProgrammeInfo,
} from "../../lib/portal-types";

export const dynamic = "force-dynamic";

const AICIC_OPENS_AT_ISO = "2027-01-16T00:00:00+01:00";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ programme: string }>;
}): Promise<Metadata> {
  const { programme } = await params;
  if (programme === "aicic") {
    return {
      title: "AICIC 2027 Conference — Call for Papers & Schedule",
      description:
        "Submit conference papers to AICIC 2027 (14–15 August 2027, fully virtual). Four official academic tracks, double-anonymous peer review, and proceedings ISBNs.",
      openGraph: {
        title: "AICIC 2027 Conference | AbbaComms Scholarly Portal (ASP)",
        description:
          "Official AICIC 2027 conference submission guidelines, tracks, schedule (opens 16 Jan 2027, deadline 31 Mar 2027 WAT), and proceedings facts.",
        url: "https://scholarly.abbacomms.com/aicic",
      },
    };
  }
  if (programme === "ajic") {
    return {
      title: "AJIC Journal — Focus Areas, Guidelines & Open Access",
      description:
        "AbbaComms Journal of Innovation & Communication (AJIC): peer-reviewed open-access journal (CC BY 4.0, Print ISSN 3115-6274, Online ISSN 3115-6282), published April & October.",
      openGraph: {
        title: "AJIC Journal | AbbaComms Scholarly Portal (ASP)",
        description:
          "Seven official focus areas, double-anonymous peer review, CC BY 4.0 licensing, APC USD 150 after acceptance only, and pre-submission waiver guidance.",
        url: "https://scholarly.abbacomms.com/ajic",
      },
    };
  }
  return { title: "Page Not Found" };
}

const AICIC_SCHEDULE = [
  { label: "Submission opens", date: "16 January 2027 (00:00 WAT)" },
  { label: "Submission deadline", date: "31 March 2027, 23:59 WAT (UTC+1)" },
  { label: "Decision notifications", date: "30 April 2027" },
  { label: "Final manuscript deadline", date: "31 May 2027" },
  { label: "Registration & payments close", date: "30 June 2027" },
  { label: "Conference (Fully Virtual)", date: "14–15 August 2027" },
];

const PROGRAMME_CONTENT = {
  aicic: {
    code: "AICIC" as ProgrammeCode,
    label: "Conference Pathway · 14–15 August 2027 · Fully Virtual",
    logoSrc: "/aicic-2027.jpeg",
    logoWebp: "/aicic-2027.webp",
    logoWidth: 1600,
    logoHeight: 524,
    logoAlt: "AICIC 2027 — AbbaComms International Conference on Innovation & Communication",
    title: "AICIC 2027 Conference",
    subtitle: "How conference submission & review work",
    description:
      "Submit original papers for AICIC 2027 (14–15 August 2027, fully virtual). Submissions undergo Track Chair completeness and originality screening, independent double-anonymous peer review, and formal Scientific & Technical Committee decision.",
    steps: [
      "Create or sign in to your AbbaComms researcher account.",
      "Select one of the four official AICIC 2027 academic tracks and your paper category.",
      "Upload an anonymised manuscript (PDF, DOC, or DOCX up to 25 MB) and complete originality, funding, COI, and AI-use declarations.",
      "Follow screening, peer review, committee decisions, revisions, and camera-ready final files in your Author workspace.",
    ],
    externalUrl: "https://abbacomms.com/aicic2027/",
    externalLabel: "Official AICIC 2027 website",
    fallbackTracks: [...OFFICIAL_AICIC_TRACKS],
    fallbackCategories: ["Full paper", "Short paper", "Extended abstract"],
  },
  ajic: {
    code: "AJIC" as ProgrammeCode,
    label: "Peer-Reviewed Open-Access Journal · April Issue & October Issue",
    logoSrc: "/ajic-logo-white.png",
    logoWebp: "/ajic-logo-white.webp",
    logoWidth: 1396,
    logoHeight: 751,
    logoAlt: "AJIC — AbbaComms Journal of Innovation & Communication",
    title: "AbbaComms Journal of Innovation & Communication (AJIC)",
    subtitle: "How journal submission & editorial review work",
    description:
      "AJIC is a peer-reviewed, open-access scholarly journal published twice annually (April Issue & October Issue) by Abba Communications & Innovation Limited. All manuscripts undergo independent double-anonymous peer review and editorial board decision.",
    steps: [
      "Review the official AJIC author guidelines (abbacomms.com/ajic/guidelines/) and Publication Ethics & Policies. Submit any fee waiver request before submitting your manuscript.",
      "Select one of the seven official AJIC focus areas (with Education and Sustainability welcomed as cross-cutting themes) and your article type (Research article, Review paper, Case study, Policy brief, Commentary, or Summit and special report).",
      "Prepare an anonymised editable Microsoft Word manuscript (.doc or .docx, up to 25 MB; separate title page per official AJIC guidelines) with full originality, related-work, and funding declarations.",
      "Track editorial screening, independent double-anonymous peer review, revision rounds, proof approval, and April Issue or October Issue publication in your workspace.",
    ],
    externalUrl: "https://abbacomms.com/ajic/guidelines/",
    externalLabel: "Official AJIC author guidelines",
    fallbackTracks: [...OFFICIAL_AJIC_SECTIONS],
    fallbackCategories: [...OFFICIAL_AJIC_CATEGORIES],
  },
} as const;

export default async function ProgrammePage({ params }: { params: Promise<{ programme: string }> }) {
  const { programme } = await params;
  if (programme !== "aicic" && programme !== "ajic") notFound();

  const item = PROGRAMME_CONTENT[programme];
  let userEmail: string | null = null;
  let info: PublicProgrammeInfo | null = null;
  let publishedEditions: PublicCatalogueEdition[] = [];

  try {
    const supabase = await createClient();
    const [{ data: { user } }, { data: rpcInfo }, { data: rpcEditions }] = await Promise.all([
      supabase.auth.getUser(),
      supabase.rpc("get_public_programme_info", { p_programme: item.code }),
      supabase.rpc("public_published_catalogue", { p_programme: item.code }),
    ]);
    userEmail = user?.email ?? null;
    info = (rpcInfo as PublicProgrammeInfo) || null;
    if (Array.isArray(rpcEditions)) {
      publishedEditions = rpcEditions as PublicCatalogueEdition[];
    }
  } catch {
    // Fallback to static defaults
  }

  const tracks = info?.tracks?.length ? info.tracks.map((t) => t.name) : [...item.fallbackTracks];
  const rawCategories = Array.isArray(info?.categories)
    ? info.categories.map((c) => String(c || "").trim()).filter((c) => c.length >= 3)
    : [];
  const categories =
    item.code === "AJIC"
      ? Array.from(new Set([...(rawCategories.length ? rawCategories : []), ...OFFICIAL_AJIC_CATEGORIES]))
      : rawCategories.length
        ? rawCategories
        : [...item.fallbackCategories];
  const policy = info?.review_policy;
  const liveDeadlineAt = info ? info.deadline_at : (item.code === "AICIC" ? "2027-03-31T23:59:00+01:00" : null);
  const intakeOpenNow = isProgrammeIntakeOpen(item.code, info?.review_policy, liveDeadlineAt);

  const schedule = AICIC_SCHEDULE.map((m) =>
    m.label === "Submission deadline"
      ? { ...m, date: liveDeadlineAt ? formatLongWatDateTime(liveDeadlineAt) : "Rolling intake" }
      : m
  );

  return (
    <>
      <Header initialUserEmail={userEmail} />
      <main id="main-content" tabIndex={-1} className="section programme-page">
        <nav className="page-breadcrumb" aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{item.code === "AICIC" ? "AICIC 2027 Conference" : "AJIC Journal"}</span>
        </nav>
        <div className="programme-hero-grid">
          <div className="programme-hero-main">
            <div className="programme-logo-row">
              <div className="programme-logo-wrap">
                <picture>
                  <source srcSet={item.logoWebp} type="image/webp" />
                  <img
                    className="programme-logo img-skeleton"
                    src={item.logoSrc}
                    alt={item.logoAlt}
                    width={item.logoWidth}
                    height={item.logoHeight}
                  />
                </picture>
              </div>
            </div>
            <div className="overline">{item.label}</div>
            <h1>{item.title}</h1>
            <p className="lead">{item.description}</p>

            {item.code === "AICIC" && !intakeOpenNow && (
              <div className="callout-box intake-notice-amber">
                <strong>AICIC 2027 Submissions Closed — Opens 16 January 2027</strong>
                <p>
                  Formal manuscript submission for the AbbaComms International Conference on Innovation and Communication (AICIC 2027) opens on <strong>16 January 2027 (00:00 WAT)</strong> and closes <strong>31 March 2027, 23:59 WAT</strong>. Prepare and save your draft now using <strong>Prepare AICIC Draft</strong>.
                </p>
              </div>
            )}

            {item.code === "AJIC" && !intakeOpenNow && (
              <div className="callout-box intake-notice-amber">
                <strong>AJIC Call for Papers — Draft Preparation Open Ahead of Portal Launch</strong>
                <p>
                  The AbbaComms Journal of Innovation and Communication (AJIC) Call for Papers for the <strong>April Issue &amp; October Issue</strong> is live below. Online submission intake is currently in pre-launch verification — prepare and save your draft now using <strong>Prepare AJIC Draft</strong>.
                </p>
              </div>
            )}

            <div className="programme-cta-bar">
              <Link className="button primary" href={`/workspace/author?section=new&programme=${item.code}`}>
                {item.code === "AICIC"
                  ? (intakeOpenNow ? "Submit to AICIC 2027" : "Prepare AICIC Draft")
                  : (intakeOpenNow ? "Submit to AJIC" : "Prepare AJIC Draft")}{" "}
                <span aria-hidden="true">→</span>
              </Link>
              <a className="button outline" href={item.externalUrl} target="_blank" rel="noreferrer">
                {item.externalLabel} ↗
              </a>
              {item.code === "AJIC" && (
                <SupportTriggerButton
                  label="Request fee waiver (before submitting)"
                  className="button outline"
                  tab="ticket"
                  category="Payment & Billing"
                  subject="AJIC Pre-Submission Fee Waiver Request"
                />
              )}
              <Link className="button outline" href="/policies">
                Publication Ethics &amp; Policies
              </Link>
            </div>
            {!userEmail && !intakeOpenNow && (
              <p className="note" style={{ marginTop: 10 }}>
                Selecting <strong>{item.code === "AICIC" ? "Prepare AICIC Draft" : "Prepare AJIC Draft"}</strong> takes you to Sign In / Create Account so your private draft is saved securely in your Author workspace.
              </p>
            )}
          </div>

          {item.code === "AJIC" ? (
            <aside className="programme-trust-card" aria-label="AJIC Publisher, Editorial Office and Archive overview">
              <div className="overline">JOURNAL MASTHEAD &amp; TRUST</div>
              <dl className="trust-mini-dl">
                <div>
                  <dt>Publisher</dt>
                  <dd>Abba Communications &amp; Innovation Limited (Nigeria)</dd>
                </div>
                <div>
                  <dt>ISSNs</dt>
                  <dd>Print <span className="nowrap-id">3115&#8209;6274</span> · Online <span className="nowrap-id">3115&#8209;6282</span></dd>
                </div>
                <div>
                  <dt>Editorial Office &amp; Contact</dt>
                  <dd>
                    Reach the AJIC Editorial Desk via the portal Support Desk (response target: within 2 working days, WAT) or view{" "}
                    <a href="https://abbacomms.com/ajic/guidelines/" target="_blank" rel="noreferrer" className="inline-text-link">
                      official AJIC guidelines ↗
                    </a>.
                  </dd>
                </div>
                <div>
                  <dt>Board &amp; Issue Archive</dt>
                  <dd>
                    Inaugural Volume 1, Issue 1 (October 2026) ·{" "}
                    <a href="#editorial-archive" className="inline-text-link">View board &amp; archive details ↓</a>
                  </dd>
                </div>
              </dl>
              <div className="trust-card-actions">
                <SupportTriggerButton
                  label="Contact AJIC Editorial Desk"
                  className="button outline"
                  tab="ticket"
                  category="General Inquiry"
                  subject="AJIC Editorial Office Enquiry"
                />
              </div>
            </aside>
          ) : (
            <aside className="programme-trust-card" aria-label="AICIC 2027 Conference Masthead and Key Facts">
              <div className="overline">CONFERENCE MASTHEAD &amp; TRUST</div>
              <dl className="trust-mini-dl">
                <div>
                  <dt>Organiser</dt>
                  <dd>Abba Communications &amp; Innovation Limited (Nigeria)</dd>
                </div>
                <div>
                  <dt>Conference Dates &amp; Format</dt>
                  <dd>14–15 August 2027 · Fully Virtual</dd>
                </div>
                <div>
                  <dt>Proceedings ISBNs</dt>
                  <dd>Digital <span className="nowrap-id">978&#8209;978&#8209;64444&#8209;7&#8209;5</span> · Print <span className="nowrap-id">978&#8209;978&#8209;64444&#8209;8&#8209;2</span></dd>
                </div>
                <div>
                  <dt>Registration Fees</dt>
                  <dd>
                    Registration fees will be announced.{" "}
                    <a href="#key-facts" className="inline-text-link">View full schedule ↓</a>
                  </dd>
                </div>
              </dl>
              <div className="trust-card-actions">
                <SupportTriggerButton
                  label="Contact AICIC Conference Desk"
                  className="button outline"
                  tab="ticket"
                  category="General Inquiry"
                  subject="AICIC 2027 Conference Enquiry"
                />
              </div>
            </aside>
          )}
        </div>

        <DeadlineDisplay
          iso={liveDeadlineAt}
          opensIso={item.code === "AICIC" ? AICIC_OPENS_AT_ISO : null}
          label={item.code === "AICIC" ? "AICIC 2027 submission deadline" : "AJIC intake & issue schedule"}
          programme={item.code}
        />

        {item.code === "AICIC" ? (
          <section className="programme-panel programme-panel-full" id="key-facts">
            <h2>Official AICIC 2027 Facts &amp; Schedule</h2>
            <div className="schedule-grid">
              {schedule.map((milestone) => (
                <div className="schedule-item" key={milestone.label}>
                  <span>{milestone.label}</span>
                  <strong>{milestone.date}</strong>
                </div>
              ))}
            </div>
            <div className="facts-table-wrap">
              <table className="facts-table">
                <tbody>
                  <tr>
                    <th scope="row">Proceedings ISBNs</th>
                    <td>Digital <span className="nowrap-id">978&#8209;978&#8209;64444&#8209;7&#8209;5</span> · Print <span className="nowrap-id">978&#8209;978&#8209;64444&#8209;8&#8209;2</span></td>
                  </tr>
                  <tr>
                    <th scope="row">Conference fees</th>
                    <td>Registration fees will be announced. Registration &amp; payments close 30 June 2027.</td>
                  </tr>
                  <tr>
                    <th scope="row">Proceedings licensing</th>
                    <td>Separate from AJIC&apos;s CC BY 4.0 journal licence; proceedings licensing terms are not yet published pending formal approval.</td>
                  </tr>
                  <tr>
                    <th scope="row">Journal separation</th>
                    <td>AICIC conference acceptance never guarantees AJIC journal publication or indexing.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        ) : (
          <section className="programme-panel programme-panel-full" id="journal-facts">
            <h2>Official AJIC Journal Facts</h2>
            <div className="facts-table-wrap">
              <table className="facts-table">
                <tbody>
                  <tr>
                    <th scope="row">Publication schedule</th>
                    <td>Twice annually · April Issue &amp; October Issue ({intakeOpenNow ? "rolling year-round intake" : "rolling intake once portal launch opens"})</td>
                  </tr>
                  <tr>
                    <th scope="row">ISSNs</th>
                    <td>Print ISSN <span className="nowrap-id">3115&#8209;6274</span> · Online ISSN <span className="nowrap-id">3115&#8209;6282</span></td>
                  </tr>
                  <tr>
                    <th scope="row">Open access &amp; licence</th>
                    <td>Peer-reviewed open-access · CC BY 4.0 (authors retain copyright)</td>
                  </tr>
                  <tr>
                    <th scope="row">Article Processing Charge (APC)</th>
                    <td>
                      USD 150 payable after acceptance only (no submission fee).{" "}
                      <Link href="/policies#charges-waivers" className="inline-text-link">Request waivers before submitting</Link>.
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">DOIs &amp; indexing</th>
                    <td>No DOIs are assigned currently; indexing is not guaranteed.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        )}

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
            <ul className="programme-category-list">
              {categories.map((c) => <li key={c}>{c}</li>)}
            </ul>
          </section>

          <section className="programme-panel">
            <h2>Peer Review &amp; Integrity Standards</h2>
            <dl className="policy-dl">
              <div><dt>Review model</dt><dd>{policy?.anonymity || "Double-anonymous"}</dd></div>
              <div><dt>Independent reviews</dt><dd>At least {policy?.target || 2} per manuscript (+ 3rd review when assessments disagree)</dd></div>
              <div><dt>Originality check</dt><dd>Mandatory cross-programme duplicate &amp; overlap screening</dd></div>
              <div><dt>Evaluation criteria</dt><dd>{(policy?.criteria?.length ? policy.criteria : ["Originality", "Relevance", "Methodology", "Clarity", "Contribution"]).join(" · ")}</dd></div>
              <div>
                <dt>Accepted formats</dt>
                <dd>
                  {item.code === "AJIC"
                    ? "Editable Microsoft Word (.doc, .docx) required per official AJIC guidelines (max 25 MB, magic-byte & SHA-256 verified; PDF for supplementary/final files)"
                    : "PDF, DOC, or DOCX (max 25 MB, magic-byte & SHA-256 verified)"}
                </dd>
              </div>
              <div><dt>Governance</dt><dd>COPE-aligned ethics · <Link href="/policies" className="inline-text-link">Read all 10 published policies</Link></dd></div>
            </dl>
          </section>
        </div>

        {item.code === "AJIC" && (
          <section className="programme-panel programme-panel-full" id="editorial-archive">
            <h2>Editorial Governance, Issues &amp; Forthcoming Archive</h2>
            <div className="archive-info-grid">
              <div className="archive-info-box">
                <h3>Editorial Board &amp; Independence</h3>
                <p>
                  Editorial decisions rest solely with the AJIC Editorial Board, independent of sponsorship or commercial operations. For editorial enquiries, board governance questions, or pre-submission waiver requests, contact the AJIC Editorial Office via the portal Support Desk.
                </p>
                <div className="archive-links">
                  <Link href="/policies#editorial-independence" className="inline-text-link">Editorial Independence Policy</Link>
                  <Link href="/policies#complaints-appeals" className="inline-text-link">Complaints &amp; Appeals</Link>
                </div>
              </div>
              <div className="archive-info-box">
                <h3>Current &amp; Published Issues</h3>
                <p>
                  AJIC publishes twice annually in <strong>April</strong> and <strong>October</strong>, beginning with <strong>Volume 1, Issue 1 (October 2026)</strong>. Browse published issues in the portal catalogue or review author guidelines on the official AJIC website.
                </p>
                {publishedEditions.length > 0 && (
                  <ul className="archive-published-mini">
                    {publishedEditions.slice(0, 4).map((ed) => (
                      <li key={ed.id}>
                        <strong>{ed.title}</strong> — {formatEditionPublicationLabel(ed)}
                        {Array.isArray(ed.items) && ed.items.length > 0 ? ` (${ed.items.length} published article${ed.items.length === 1 ? "" : "s"})` : ""}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="archive-links">
                  <Link href="/catalogue?programme=AJIC" className="inline-text-link">
                    Browse Published Catalogue →
                  </Link>
                  <a href="https://abbacomms.com/ajic/guidelines/" target="_blank" rel="noreferrer" className="inline-text-link">
                    Official AJIC Guidelines ↗
                  </a>
                  <Link href="/workspace/author?section=new&programme=AJIC" className="inline-text-link">
                    {intakeOpenNow ? "Submit a Manuscript →" : "Prepare AJIC Draft →"}
                  </Link>
                </div>
              </div>
            </div>
          </section>
        )}

        <section className="programme-panel programme-panel-full">
          <h2>{item.subtitle}</h2>
          <ol>{item.steps.map((step) => <li key={step}>{step}</li>)}</ol>
        </section>

        <p className="note">
          {item.code === "AICIC"
            ? "AICIC 2027 conference acceptance never automatically guarantees AJIC journal publication or indexing. Extended journal submissions must contain a substantive scholarly extension and undergo independent AJIC peer review."
            : "AJIC maintains an independent editorial workflow and publication schedule. Publication charges (APC USD 150 after acceptance only) and fee waivers remain subject to official AJIC policy."}
        </p>
      </main>
      <Footer />
    </>
  );
}
