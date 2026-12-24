import Link from "next/link";
import { Header, Footer } from "../chrome";
import { createClient } from "../../lib/supabase/server";

export const dynamic = "force-dynamic";

const PRIVACY_SECTIONS = [
  {
    id: "controller",
    num: "01",
    title: "Data Controller & Scope",
    body: "AbbaComms Scholarly Portal (ASP) is operated by Abba Communications & Innovation Limited to manage conference submissions for AICIC 2027 and journal submissions for the AbbaComms Journal of Innovation & Communication (AJIC). This notice explains how researcher accounts, manuscript files, peer-review records, and operational logs are protected.",
  },
  {
    id: "data-collected",
    num: "02",
    title: "Information We Collect",
    body: "We collect only the information necessary to run scholarly submission and peer review: your name, email address, institutional affiliation, country, optional ORCID iD (authenticated via ORCID or self-reported), manuscript metadata and uploaded files, conflict-of-interest and ethics declarations, review assessments, editorial decisions, and support inquiries.",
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
    body: "You may review and update your display name, affiliation, country, and ORCID iD at any time from your Profile & ORCID page. For data-protection questions, correction requests, or confidentiality concerns, contact Programme Administration through the portal Support Desk or review our full Publication Ethics & Policies.",
  },
] as const;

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
      <main className="section policies-page">
        <Link className="back-link" href="/">← Back to AbbaComms Scholarly Portal (ASP)</Link>
        <div className="overline">PRIVACY &amp; CONFIDENTIALITY</div>
        <h1>Privacy, Data Protection &amp; Manuscript Confidentiality</h1>
        <p className="lead">
          How Abba Communications &amp; Innovation Limited protects researcher personal data, confidential manuscripts, and double-anonymous peer-review records across AICIC 2027 and AJIC.
        </p>

        <nav className="policy-toc" aria-label="Privacy sections">
          {PRIVACY_SECTIONS.map((s) => (
            <a key={s.id} href={`#${s.id}`}>
              <span>{s.num}</span> {s.title}
            </a>
          ))}
        </nav>

        <div className="policy-sections">
          {PRIVACY_SECTIONS.map((s) => (
            <section id={s.id} key={s.id} className="policy-card">
              <div className="policy-card-head">
                <span className="policy-num">{s.num}</span>
                <h2>{s.title}</h2>
              </div>
              <p>{s.body}</p>
            </section>
          ))}
        </div>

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
