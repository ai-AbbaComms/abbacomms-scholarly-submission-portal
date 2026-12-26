import type { Metadata } from "next";
import Link from "next/link";
import { Header, Footer } from "../chrome";
import { PolicyNavigator, type PolicySectionItem } from "../components/PolicyNavigator";
import { createClient } from "../../lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Publication Ethics & Policies",
  description:
    "Ten published governance policies for AICIC 2027 and AJIC: double-anonymous peer review, editorial independence, COPE ethics, duplicate prevention, fee waivers, and licensing.",
  openGraph: {
    title: "Publication Ethics & Policies | AbbaComms Scholarly Portal (ASP)",
    description:
      "Published peer-review, ethics, originality, APC/waiver, and copyright policies governing AICIC 2027 and AJIC.",
    url: "https://scholarly.abbacomms.com/policies",
  },
};

const POLICIES: readonly PolicySectionItem[] = [
  {
    id: "peer-review",
    num: "01",
    title: "Peer-Review Procedures",
    body: "All research manuscripts submitted to AICIC 2027 and AJIC undergo initial editorial screening for scope, completeness, and formatting, followed by independent double-anonymous peer review by at least two qualified reviewers. Where assessments materially disagree, the Track Chair or Journal Editor commissions a third independent review. Author identities are strictly concealed from reviewers throughout the assessment.",
  },
  {
    id: "editorial-independence",
    num: "02",
    title: "Editorial Independence",
    body: "Academic decisions for AICIC 2027 rest solely with the Scientific & Technical Committee, and editorial decisions for AJIC (peer-reviewed, open-access; Print ISSN 3115-6274, Online ISSN 3115-6282; published twice annually in an April Issue and an October Issue) rest solely with the AJIC Editorial Board. Sponsorship, commercial partnerships, and administrative operations have zero influence on reviewer selection, recommendations, or publication decisions. AICIC conference acceptance never automatically guarantees AJIC journal publication or indexing. No DOIs are assigned currently, and indexing is not guaranteed.",
  },
  {
    id: "publication-ethics",
    num: "03",
    title: "Research & Publication Ethics",
    body: "AbbaComms adheres to international standards of scholarly integrity aligned with the Committee on Publication Ethics (COPE). Manuscripts involving human participants, personal data, or institutional studies must confirm appropriate ethical approval and informed consent. Fabrication, falsification, citation manipulation, and undisclosed authorship are strictly prohibited.",
  },
  {
    id: "duplicate-publication",
    num: "04",
    title: "Duplicate & Overlapping Publication",
    body: "Authors must submit original work that is not simultaneously under consideration elsewhere. Every submission is checked for overlap against existing AICIC submissions, AJIC manuscripts, and published records. An accepted AICIC conference paper may only be considered for AJIC when it presents a substantive scholarly extension, explicitly cites the conference version, discloses the relationship upon submission, and complies with copyright permissions.",
  },
  {
    id: "conflicts-of-interest",
    num: "05",
    title: "Conflicts of Interest",
    body: "Authors must declare any financial, institutional, or personal relationships that could influence their work. Reviewers must complete a formal Conflict-of-Interest (COI) declaration before accessing a manuscript and decline any assignment involving close collaborators, recent co-authors, or same-department colleagues. Editors and Chairs recuse themselves from handling submissions where a conflict exists.",
  },
  {
    id: "generative-ai",
    num: "06",
    title: "Generative AI Use & Disclosure",
    body: "Generative AI tools cannot be listed as authors because they cannot take responsibility for scholarly accuracy or integrity. Any use of AI tools for language editing, coding assistance, or data preparation must be transparently disclosed in the submission declaration. Reviewers must never upload confidential manuscripts into public generative AI services.",
  },
  {
    id: "corrections-retractions",
    num: "07",
    title: "Corrections & Retractions",
    body: "When significant errors, ethical concerns, or duplicate publications are identified after acceptance or publication, the Editorial Board investigates in accordance with COPE flowcharts. Formal Corrigenda, Expressions of Concern, or Retraction Notices are published transparently, linked permanently to the affected record, and preserved in the version history.",
  },
  {
    id: "complaints-appeals",
    num: "08",
    title: "Complaints & Appeals",
    body: "Authors who believe a rejection or editorial action involved a procedural error or factual misunderstanding may submit a reasoned appeal through the portal or Support Desk. Appeals are reviewed independently by a senior editor or committee member not involved in the original decision. All appeals and resolutions are logged in the confidential editorial record.",
  },
  {
    id: "charges-waivers",
    aliasAnchor: "waiver-policy",
    num: "09",
    title: "Publication Charges & Waivers",
    body: "For AJIC, an Article Processing Charge (APC) of USD 150 is payable after acceptance only — there is no submission fee. Authors requesting a fee waiver must submit their waiver request before submitting their manuscript. Editorial and peer-review decisions are strictly independent of payment or ability to pay. For AICIC 2027, registration fees will be announced (registration and payments close 30 June 2027). Applicable payments are processed securely via Paystack.",
    waiverAction: true,
  },
  {
    id: "copyright-licensing",
    num: "10",
    title: "Copyright & Licensing",
    body: "AJIC is an open-access journal published under the Creative Commons Attribution 4.0 International Licence (CC BY 4.0), and authors retain copyright to their published articles. Authors must confirm that all figures, tables, and third-party materials carry proper permissions. AICIC 2027 proceedings (Digital ISBN 978-978-64444-7-5; Print ISBN 978-978-64444-8-2) licensing remains separate from AJIC's CC BY 4.0 journal licence and proceedings licensing terms are not yet published pending formal approval.",
  },
];

export default async function PoliciesPage() {
  let userEmail: string | null = null;
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    userEmail = user?.email ?? null;
  } catch {
    userEmail = null;
  }

  return (
    <>
      <Header initialUserEmail={userEmail} />
      <main id="main-content" tabIndex={-1} className="section policies-page">
        <nav className="page-breadcrumb" aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Publication Ethics &amp; Policies</span>
        </nav>
        <div className="overline">GOVERNANCE &amp; TRANSPARENCY</div>
        <h1>Publication Ethics &amp; Policies</h1>
        <p className="lead">
          These policies govern all drafts, submissions, peer reviews, editorial decisions, and published records across the AbbaComms International Conference on Innovation and Communication (AICIC 2027) and the AbbaComms Journal of Innovation and Communication (AJIC).
        </p>
        <p className="policy-dates-meta">
          <strong>Policy Version:</strong> 1.0 · <strong>Effective date:</strong> 24 December 2026 · <strong>Last reviewed:</strong> 26 December 2026 (West Africa Time, WAT · Africa/Lagos) · <strong>Operator:</strong> Abba Communications &amp; Innovation Limited
        </p>

        <PolicyNavigator
          sections={POLICIES}
          navLabel="Policy sections"
          searchPlaceholder="Filter policies (e.g. waiver, AI, ISBN)…"
        />

        <section className="policy-cta-box">
          <div>
            <strong>Ready to prepare your draft or submission?</strong>
            <p>Confirm your pathway guidelines and start your submission with full ethics and originality declarations.</p>
          </div>
          <div className="form-actions">
            <a href="https://abbacomms.com/aicic2027/" target="_blank" rel="noreferrer" className="button outline">Official AICIC 2027 Website ↗</a>
            <a href="https://abbacomms.com/ajic/guidelines/" target="_blank" rel="noreferrer" className="button outline">Official AJIC Guidelines ↗</a>
            <Link href="/workspace/author?section=new" className="button primary">Start Draft / Submission →</Link>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
