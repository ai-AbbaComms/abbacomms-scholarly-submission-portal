import type { Metadata } from "next";
import Link from "next/link";
import { Header, Footer } from "../chrome";
import { PolicyNavigator, type PolicySectionItem } from "../components/PolicyNavigator";
import { createClient } from "../../lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Privacy Policy & Manuscript Confidentiality",
  description:
    "How Abba Communications & Innovation Limited protects researcher personal data, private manuscript files, and double-anonymous peer-review records on ASP.",
  openGraph: {
    title: "Privacy Policy & Manuscript Confidentiality | AbbaComms Scholarly Portal (ASP)",
    description:
      "Data minimisation, private manuscript storage, double-anonymous identity isolation, and researcher rights across AICIC 2027 and AJIC.",
    url: "https://scholarly.abbacomms.com/privacy",
  },
};

const PRIVACY_SECTIONS: readonly PolicySectionItem[] = [
  {
    id: "controller",
    num: "01",
    title: "Data Controller & Scope",
    body: "AbbaComms Scholarly Portal (ASP) is operated by Abba Communications & Innovation Limited to manage conference submissions for AICIC 2027 and journal submissions for the AbbaComms Journal of Innovation & Communication (AJIC). This Privacy Policy explains how researcher accounts, manuscript files, peer-review records, and operational logs are protected.",
  },
  {
    id: "data-collected",
    num: "02",
    title: "Information We Collect",
    body: "We collect only the information necessary to run scholarly submission and peer review: your name, email address, institutional affiliation, country, optional ORCID iD (authenticated via ORCID or self-reported), manuscript metadata and uploaded files, conflict-of-interest and ethics declarations, review assessments, editorial decisions, and support enquiries.",
  },
  {
    id: "manuscript-confidentiality",
    num: "03",
    title: "Manuscript Confidentiality & Double-Anonymous Protection",
    body: "All submitted manuscripts and revision files are stored privately outside public webroots and are delivered only through role-verified, short-lived signed download links. Author identities are strictly concealed from assigned reviewers throughout double-anonymous review. Reviewers, chairs, editors, and committee members must treat every manuscript as strictly confidential and must never upload confidential manuscripts to public generative AI tools.",
  },
  {
    id: "how-we-use-data",
    num: "04",
    title: "How We Use Personal Data",
    body: "Personal data is used solely for account authentication, manuscript intake, cross-programme originality and duplicate-submission screening, double-anonymous peer-review coordination, formal editorial and committee decisions, status notifications, fee/waiver administration, and maintaining accurate published scholarly records.",
  },
  {
    id: "minimisation-logs",
    num: "05",
    title: "Data Minimisation, Audit Logs & Retention",
    body: "Operational audit logs and email outbox views minimise personal data: recipient email addresses are masked in administrative views, and plain-text manuscript filenames are omitted from normal audit summaries. Core editorial, peer-review, and publication records are retained as needed for scholarly accountability, COPE-aligned ethics verification, and published record integrity.",
  },
  {
    id: "service-providers",
    num: "06",
    title: "Trusted Infrastructure & Service Providers",
    body: "ASP uses dedicated cloud infrastructure for database and authentication services, transactional email delivery, Paystack payment processing (where applicable), and optional ORCID Public API authentication. Each provider receives only the minimum data required to perform its specific function.",
  },
  {
    id: "researcher-rights",
    num: "07",
    title: "Your Rights & Contact",
    body: "You may review and update your display name, affiliation, country, and ORCID iD at any time from your Profile & ORCID page. For data-protection questions, correction requests, or confidentiality concerns, contact Programme Administration through the portal Support Desk (typical response within 2 working days, WAT) or review our full Publication Ethics & Policies.",
  },
];

export default async function PrivacyPage() {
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
          <span aria-current="page">Privacy Policy &amp; Confidentiality</span>
        </nav>
        <div className="overline">PRIVACY POLICY &amp; CONFIDENTIALITY</div>
        <h1>Privacy Policy &amp; Manuscript Confidentiality</h1>
        <p className="lead">
          How Abba Communications &amp; Innovation Limited protects researcher personal data, confidential manuscripts, and double-anonymous peer-review records across the AbbaComms International Conference on Innovation and Communication (AICIC 2027) and the AbbaComms Journal of Innovation and Communication (AJIC).
        </p>
        <p className="policy-dates-meta">
          <strong>Policy Version:</strong> 1.0 · <strong>Effective date:</strong> 24 December 2026 · <strong>Last reviewed:</strong> 26 December 2026 (West Africa Time, WAT · Africa/Lagos) · <strong>Data Controller:</strong> Abba Communications &amp; Innovation Limited
        </p>

        <PolicyNavigator
          sections={PRIVACY_SECTIONS}
          navLabel="Privacy policy sections"
          searchPlaceholder="Filter privacy (e.g. ORCID, AI, data)…"
        />

        <section className="policy-cta-box">
          <div>
            <strong>Related Governance &amp; Policies</strong>
            <p>Review our full peer-review, ethics, duplicate-prevention, and licensing standards before submitting.</p>
          </div>
          <div className="form-actions">
            <Link href="/policies" className="button outline">Publication Ethics &amp; Policies</Link>
            <Link href="/auth/sign-up" className="button primary">Create Researcher Account →</Link>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
