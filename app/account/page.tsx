import Link from "next/link";
import { redirect } from "next/navigation";
import { Header, Footer } from "../chrome";
import { createClient } from "../../lib/supabase/server";
import { AccountSignOut } from "./AccountSignOut";

export const dynamic = "force-dynamic";

type ProgrammeCode = "AICIC" | "AJIC";
type RoleRow = { programme_code: ProgrammeCode; role: string; track_id: string | null };
type SubmissionRow = {
  id: string;
  reference: string;
  programme_code: ProgrammeCode;
  category: string;
  title: string;
  stage: string;
  updated_at: string;
};

const programmeNames: Record<ProgrammeCode, string> = {
  AICIC: "AICIC 2027 Conference",
  AJIC: "AJIC Journal",
};

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Lagos",
  }).format(new Date(value));
}

export default async function AccountPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth/sign-in?next=%2Faccount");

  const [{ data: profile }, { data: roleRows }, { data: authorLinks }, { data: invitations }] = await Promise.all([
    supabase.from("profiles").select("display_name, affiliation, country, orcid").eq("user_id", user.id).maybeSingle(),
    supabase.from("programme_roles").select("programme_code, role, track_id").eq("user_id", user.id),
    supabase.from("submission_authors").select("submission_id").eq("user_id", user.id),
    supabase.from("reviewer_assignments").select("id, response").eq("reviewer_id", user.id),
  ]);

  const roles = (roleRows || []) as RoleRow[];
  const submissionIds = (authorLinks || []).map((link: { submission_id: string }) => link.submission_id);
  let submissions: SubmissionRow[] = [];
  if (submissionIds.length) {
    const { data } = await supabase.from("submissions")
      .select("id, reference, programme_code, category, title, stage, updated_at")
      .in("id", submissionIds)
      .order("updated_at", { ascending: false });
    submissions = (data || []) as SubmissionRow[];
  }

  const displayName = profile?.display_name?.trim() || user.email?.split("@")[0] || "Researcher";
  const reviewerInvitationCount = (invitations || []).filter((item: { response: string }) => ["Invited", "Accepted"].includes(item.response)).length;
  const hasStaffRole = roles.some((item) => ["chair", "editor", "admin"].includes(item.role));
  const authorRoles = roles.filter((item) => item.role === "author");
  const programmes = (["AICIC", "AJIC"] as const).filter((code) =>
    authorRoles.some((item) => item.programme_code === code)
    || roles.some((item) => item.programme_code === code && ["chair", "editor", "admin"].includes(item.role))
    || (code === "AJIC" && roles.some((item) => item.role === "editor"))
  );

  return <><Header /><main className="account-main account-dashboard">
    <section className="account-welcome">
      <div className="account-identity">
        <div className="overline">RESEARCHER PORTAL</div>
        <h1>Welcome back, {displayName}</h1>
        <p><span className="account-avatar" aria-hidden="true">{displayName.slice(0, 1).toUpperCase()}</span><span><strong>{user.email}</strong><small>{user.email_confirmed_at ? "Verified account" : "Email confirmation pending"}</small></span></p>
      </div>
      <AccountSignOut />
    </section>

    <section className="account-overview" aria-label="Account overview">
      <article className="account-stat"><span>My submissions</span><strong>{submissions.length}</strong><small>Across your AICIC and AJIC accounts</small></article>
      <article className="account-stat"><span>Reviewer assignments</span><strong>{reviewerInvitationCount}</strong><small>{reviewerInvitationCount ? <Link href="/workspace/reviewer" className="account-text-link">Open reviewer workspace →</Link> : "No current invitations"}</small></article>
      <article className="account-stat"><span>Staff access</span><strong>{hasStaffRole ? "Enabled" : "—"}</strong><small>{hasStaffRole ? "Your assigned committee workspace is available" : "Granted by programme administrators"}</small></article>
    </section>

    <section className="account-section account-programmes-section">
      <div className="account-section-heading"><div><div className="overline">YOUR PROGRAMMES</div><h2>Choose a workspace</h2><p>Each workspace shows information available to your account.</p></div></div>
      <div className="account-programme-grid">
        {programmes.map((code) => {
          const programmeRoles = roles.filter((item) => item.programme_code === code);
          const activeRoles = programmeRoles.filter((item) => item.role !== "reviewer");
          const authoredCount = submissions.filter((item) => item.programme_code === code).length;
          return <article className={`account-programme-card ${code.toLowerCase()}`} key={code}>
            <div className="account-card-heading"><span className={`account-programme ${code === "AJIC" ? "journal" : ""}`}>{code}</span><span className="account-card-mark" aria-hidden="true">↗</span></div>
            <h3>{programmeNames[code]}</h3>
            <div className="account-role-line"><span>Your access</span><strong>{activeRoles.map((item) => item.role === "chair" ? "Track Chair" : item.role === "editor" ? "Journal Editor" : item.role === "admin" ? "Administrator" : "Author").join(" · ") || "No active role"}</strong></div>
            <div className="account-role-line"><span>Author submissions</span><strong>{authoredCount}</strong></div>
            <Link className="button outline" href={`/workspace/author?programme=${code}`}>Open {code} workspace <span aria-hidden="true">→</span></Link>
          </article>;
        })}
        {!programmes.length && <div className="account-empty-state"><strong>No programme access has been assigned yet.</strong><p>Contact the portal administrator if you expect an author or committee workspace here.</p></div>}
      </div>
    </section>

    {hasStaffRole && <section className="account-section account-staff-section"><div className="account-section-heading"><div><div className="overline">COMMITTEE ACCESS</div><h2>Staff workspaces</h2><p>Only roles assigned by an administrator appear here.</p></div></div><div className="account-staff-links">{roles.filter((item) => ["chair", "editor", "admin"].includes(item.role)).map((item, index) => <Link className="account-staff-link" href={`/workspace/${item.role}`} key={`${item.programme_code}-${item.role}-${index}`}><span><small>{item.programme_code}{item.track_id ? " · Assigned track" : ""}</small><strong>{item.role === "chair" ? "Track Chair" : item.role === "editor" ? "Journal Editor" : "Administrator"}</strong></span><b aria-hidden="true">→</b></Link>)}</div></section>}

    <section className="account-section account-submissions-section">
      <div className="account-section-heading account-section-heading-row"><div><div className="overline">AUTHOR ACTIVITY</div><h2>Your submissions</h2><p>Submission details are read from your account records.</p></div>{authorRoles.length > 0 && <Link href="/workspace/author" className="account-text-link">Open author workspace →</Link>}</div>
      {submissions.length ? <div className="account-submissions-table-wrap"><table className="account-submissions-table"><thead><tr><th>Reference and title</th><th>Programme</th><th>Category</th><th>Status</th><th>Updated</th></tr></thead><tbody>{submissions.map((item) => <tr key={item.id}><td><strong>{item.reference}</strong><small>{item.title}</small></td><td>{item.programme_code}</td><td>{item.category}</td><td><span className="account-stage">{item.stage}</span></td><td>{dateLabel(item.updated_at)}</td></tr>)}</tbody></table></div>
      : <div className="account-empty-state"><span className="account-empty-icon" aria-hidden="true">▤</span><strong>No submissions are linked to this account yet.</strong><p>Your records will appear here after a submission is received by the portal.</p><Link href="/aicic" className="account-text-link">Review the current AICIC instructions →</Link></div>}
    </section>

    <section className="account-intake-status"><div className="account-status-dot" /><div><strong>Live manuscript intake is not open yet</strong><p>Account sign-in and role-scoped record viewing are connected. New paper uploads will become available after the submission workflow and programme settings are enabled.</p></div></section>
    <section className="account-security-note"><span className="account-security-icon" aria-hidden="true">✓</span><div><strong>Programme access is role-based</strong><p>Reviewer and staff workspaces are limited by programme assignment. AICIC conference decisions and the AJIC journal process remain separate.</p></div></section>
  </main><Footer /></>;
}
