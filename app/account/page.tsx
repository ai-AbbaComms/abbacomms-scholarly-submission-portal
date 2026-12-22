import Link from "next/link";
import { redirect } from "next/navigation";
import { Header, Footer } from "../chrome";
import { createClient } from "../../lib/supabase/server";
import { AccountSignOut } from "./AccountSignOut";
import { ProfileEditor } from "./ProfileEditor";
import { formatShortDate, stageTone, type ProgrammeCode } from "../../lib/portal-types";

export const dynamic = "force-dynamic";

type RoleRow = { programme_code: ProgrammeCode; role: string; track_id: string | null };
type SubmissionSummary = {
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
  let submissions: SubmissionSummary[] = [];
  if (submissionIds.length) {
    const { data } = await supabase
      .from("submissions")
      .select("id, reference, programme_code, category, title, stage, updated_at")
      .in("id", submissionIds)
      .order("updated_at", { ascending: false });
    submissions = (data || []) as SubmissionSummary[];
  }

  const displayName = profile?.display_name?.trim() || user.email?.split("@")[0] || "Researcher";
  const pendingInvitations = (invitations || []).filter((item: { response: string }) => item.response === "Invited").length;
  const activeReviewCount = (invitations || []).filter((item: { response: string }) => ["Invited", "Accepted"].includes(item.response)).length;
  const staffRoles = roles.filter((item) => ["chair", "editor", "admin"].includes(item.role));
  const hasStaffRole = staffRoles.length > 0;
  const authorRoles = roles.filter((item) => item.role === "author");
  const programmes = (["AICIC", "AJIC"] as const).filter(
    (code) =>
      authorRoles.some((item) => item.programme_code === code) ||
      staffRoles.some((item) => item.programme_code === code)
  );

  return (
    <>
      <Header initialUserEmail={user.email} />
      <main className="account-main account-dashboard">
        <section className="account-welcome">
          <div className="account-identity">
            <div className="overline">RESEARCHER PORTAL</div>
            <h1>Welcome back, {displayName}</h1>
            <p>
              <span className="account-avatar" aria-hidden="true">{displayName.slice(0, 1).toUpperCase()}</span>
              <span>
                <strong>{user.email}</strong>
                <small>
                  {user.email_confirmed_at ? "Verified account" : "Email confirmation pending"}
                  {profile?.affiliation ? ` · ${profile.affiliation}` : ""}
                </small>
              </span>
            </p>
          </div>
          <div className="account-welcome-actions">
            <Link className="button primary" href="/workspace/author?new=1">+ New submission</Link>
            <AccountSignOut />
          </div>
        </section>

        <section className="account-overview" aria-label="Account overview">
          <article className="account-stat">
            <span>My submissions</span>
            <strong>{submissions.length}</strong>
            <small><Link href="/workspace/author" className="account-text-link">Open author workspace →</Link></small>
          </article>
          <article className="account-stat">
            <span>Reviewer assignments</span>
            <strong>{activeReviewCount}</strong>
            <small>
              <Link href="/workspace/reviewer" className="account-text-link">
                {pendingInvitations > 0 ? `${pendingInvitations} invitation(s) awaiting response →` : "Open reviewer workspace →"}
              </Link>
            </small>
          </article>
          <article className="account-stat">
            <span>Committee &amp; staff roles</span>
            <strong>{staffRoles.length || "—"}</strong>
            <small>{hasStaffRole ? "Assigned editorial/committee access active" : "Granted by programme administrators"}</small>
          </article>
        </section>

        <section className="account-section account-programmes-section">
          <div className="account-section-heading">
            <div>
              <div className="overline">YOUR PROGRAMMES</div>
              <h2>Choose a workspace</h2>
              <p>Submit manuscripts, track peer review, or switch into your assigned committee workspace.</p>
            </div>
          </div>
          <div className="account-programme-grid">
            {programmes.map((code) => {
              const programmeRoles = roles.filter((item) => item.programme_code === code);
              const authoredCount = submissions.filter((item) => item.programme_code === code).length;
              return (
                <article className={`account-programme-card ${code.toLowerCase()}`} key={code}>
                  <div className="account-card-heading">
                    <span className={`account-programme ${code === "AJIC" ? "journal" : ""}`}>{code}</span>
                    <span className="account-card-mark" aria-hidden="true">↗</span>
                  </div>
                  <h3>{programmeNames[code]}</h3>
                  <div className="account-role-line">
                    <span>Your roles</span>
                    <strong>
                      {Array.from(
                        new Set(
                          programmeRoles.map((item) =>
                            item.role === "chair"
                              ? "Track Chair"
                              : item.role === "editor"
                                ? "Journal Editor"
                                : item.role === "admin"
                                  ? "Administrator"
                                  : item.role === "reviewer"
                                    ? "Reviewer"
                                    : "Author"
                          )
                        )
                      ).join(" · ")}
                    </strong>
                  </div>
                  <div className="account-role-line">
                    <span>Author submissions</span>
                    <strong>{authoredCount}</strong>
                  </div>
                  <div className="account-card-actions">
                    <Link className="button primary" href={`/workspace/author?new=1&programme=${code}`}>
                      Submit to {code}
                    </Link>
                    <Link className="button outline" href={`/workspace/author?programme=${code}`}>
                      View workspace →
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {hasStaffRole && (
          <section className="account-section account-staff-section">
            <div className="account-section-heading">
              <div>
                <div className="overline">COMMITTEE &amp; EDITORIAL ACCESS</div>
                <h2>Staff workspaces</h2>
                <p>Manage track screening, reviewer allocation, recommendations, decisions, and portal configuration.</p>
              </div>
            </div>
            <div className="account-staff-links">
              {Array.from(new Set(staffRoles.map((r) => r.role))).map((roleKey) => {
                const matching = staffRoles.filter((r) => r.role === roleKey);
                const progs = Array.from(new Set(matching.map((m) => m.programme_code))).join(" + ");
                return (
                  <Link className="account-staff-link" href={`/workspace/${roleKey}`} key={roleKey}>
                    <span>
                      <small>{progs}</small>
                      <strong>
                        {roleKey === "chair" ? "Track Chair workspace" : roleKey === "editor" ? "Journal Editor workspace" : "Portal Administration"}
                      </strong>
                    </span>
                    <b aria-hidden="true">→</b>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        <section className="account-section account-submissions-section">
          <div className="account-section-heading account-section-heading-row">
            <div>
              <div className="overline">AUTHOR ACTIVITY</div>
              <h2>Your submissions</h2>
              <p>Open any submission to view peer-review progress, download files, or submit revisions.</p>
            </div>
            <Link href="/workspace/author" className="account-text-link">All submissions →</Link>
          </div>
          {submissions.length ? (
            <div className="account-submissions-table-wrap">
              <table className="account-submissions-table">
                <thead>
                  <tr>
                    <th>Reference &amp; title</th>
                    <th>Programme</th>
                    <th>Category</th>
                    <th>Status</th>
                    <th>Updated</th>
                    <th><span className="sr-only">Action</span></th>
                  </tr>
                </thead>
                <tbody>
                  {submissions.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.reference}</strong>
                        <small>{item.title}</small>
                      </td>
                      <td>{item.programme_code}</td>
                      <td>{item.category}</td>
                      <td><span className={`status-pill ${stageTone(item.stage)}`}>{item.stage}</span></td>
                      <td>{formatShortDate(item.updated_at)}</td>
                      <td>
                        <Link href={`/workspace/author/submissions/${item.id}`} className="account-text-link">
                          Open →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="account-empty-state">
              <span className="account-empty-icon" aria-hidden="true">▤</span>
              <strong>No submissions yet</strong>
              <p>Ready to submit your conference paper or journal manuscript? Start a new submission below.</p>
              <Link href="/workspace/author?new=1" className="button primary">+ Start new submission →</Link>
            </div>
          )}
        </section>

        <section className="account-section">
          <div className="account-section-heading">
            <div>
              <div className="overline">ACADEMIC IDENTITY</div>
              <h2>Researcher profile</h2>
              <p>Your display name, affiliation, and ORCID are attached to your submissions and author records.</p>
            </div>
          </div>
          <ProfileEditor
            initial={{
              display_name: profile?.display_name || displayName,
              affiliation: profile?.affiliation || "",
              country: profile?.country || "",
              orcid: profile?.orcid || "",
            }}
          />
        </section>

        <section className="account-security-note">
          <span className="account-security-icon" aria-hidden="true">✓</span>
          <div>
            <strong>Role-scoped confidentiality</strong>
            <p>Manuscript files are stored in a private encrypted bucket with short-lived signed access. AICIC conference decisions and the AJIC journal process remain independent.</p>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
