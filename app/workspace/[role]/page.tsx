import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { Header, Footer } from "../../chrome";
import { createClient } from "../../../lib/supabase/server";

export const dynamic = "force-dynamic";

const roleLabels: Record<string, string> = {
  author: "Author workspace",
  reviewer: "Reviewer workspace",
  chair: "Track Chair workspace",
  editor: "Journal Editor workspace",
  admin: "Portal administration",
};

type Submission = {
  id: string;
  reference: string;
  programme_code: "AICIC" | "AJIC";
  category: string;
  title: string;
  stage: string;
  updated_at: string;
};
type Assignment = { id: string; response: string; round: number; due_at: string | null; submission_id: string };

function dateLabel(value: string | null) {
  if (!value) return "Not set";
  return `${new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" }).format(new Date(value))} WAT (UTC+1)`;
}

export default async function WorkspacePage({ params, searchParams }: {
  params: Promise<{ role: string }>;
  searchParams: Promise<{ programme?: string }>;
}) {
  const { role } = await params;
  const query = await searchParams;
  if (!roleLabels[role]) notFound();
  const programme = query.programme === "AICIC" || query.programme === "AJIC" ? query.programme : null;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/auth/sign-in?next=${encodeURIComponent(`/workspace/${role}${programme ? `?programme=${programme}` : ""}`)}`);

  const { data: roleRows } = await supabase.from("programme_roles")
    .select("programme_code, role, track_id")
    .eq("user_id", user.id)
    .eq("role", role);
  if (!roleRows?.length) redirect("/account");
  const visibleRoleRows = roleRows as { programme_code: "AICIC" | "AJIC"; role: string; track_id: string | null }[];

  let submissions: Submission[] = [];
  let assignments: Assignment[] = [];
  let reviewCount = 0;
  let queryError = false;
  if (role === "author") {
    const { data: links, error: authorError } = await supabase.from("submission_authors").select("submission_id").eq("user_id", user.id);
    if (authorError) queryError = true;
    const ids = (links || []).map((row: { submission_id: string }) => row.submission_id);
    if (ids.length) {
      const result = await supabase.from("submissions").select("id, reference, programme_code, category, title, stage, updated_at")
        .in("id", ids).order("updated_at", { ascending: false });
      if (result.error) queryError = true;
      submissions = (result.data || []) as Submission[];
    }
  } else if (role === "reviewer") {
    const result = await supabase.from("reviewer_assignments")
      .select("id, response, round, due_at, submission_id")
      .eq("reviewer_id", user.id)
      .order("invited_at", { ascending: false });
    if (result.error) queryError = true;
    assignments = (result.data || []) as Assignment[];
    const acceptedAssignments = assignments.filter((row) => row.response === "Accepted");
    const acceptedIds = acceptedAssignments.map((row) => row.submission_id);
    if (acceptedAssignments.length) {
      const reviews = await supabase.from("reviews").select("id", { count: "exact", head: true })
        .in("assignment_id", acceptedAssignments.map((row) => row.id));
      if (reviews.error) queryError = true;
      reviewCount = reviews.count || 0;
    }
    if (acceptedIds.length) {
      const papers = await supabase.from("submissions").select("id, reference, programme_code, category, title, stage, updated_at")
        .in("id", acceptedIds).order("updated_at", { ascending: false });
      if (papers.error) queryError = true;
      submissions = (papers.data || []) as Submission[];
    }
  } else {
    const result = await supabase.from("submissions").select("id, reference, programme_code, category, title, stage, updated_at")
      .order("updated_at", { ascending: false }).limit(100);
    if (result.error) queryError = true;
    submissions = (result.data || []) as Submission[];
  }

  if (programme) submissions = submissions.filter((item) => item.programme_code === programme);
  const invitationCount = assignments.filter((item) => item.response === "Invited").length;
  const acceptedCount = assignments.filter((item) => item.response === "Accepted").length;
  const activeCount = submissions.filter((item) => !["Accepted", "Rejected", "Final files received"].includes(item.stage)).length;
  const label = roleLabels[role];

  return <><Header /><main className="live-workspace">
    <div className="live-workspace-top"><Link href="/account" className="live-back">← My portal</Link><span className="live-environment"><i /> Secure account workspace</span></div>
    <section className="live-welcome"><div><div className="overline">{programme || "AICIC + AJIC"} · ACCOUNT WORKSPACE</div><h1>{label}</h1><p>Signed in as <strong>{user.email}</strong>. Workspace records are scoped to your assigned programme permissions.</p></div><Link className="button outline" href="/account">Account overview</Link></section>

    {queryError && <div className="live-alert" role="status"><strong>Some account records could not be loaded.</strong><span>Refresh this page. If the issue continues, contact the portal administrator.</span></div>}
    <section className="live-metrics" aria-label="Workspace summary">
      {role === "reviewer" ? <>
        <article><span>Invitations awaiting response</span><strong>{invitationCount}</strong><small>Paper details remain hidden until the invitation is accepted.</small></article>
        <article><span>Accepted assignments</span><strong>{acceptedCount}</strong><small>Only assigned manuscripts are available here.</small></article>
        <article><span>Reviews submitted</span><strong>{reviewCount}</strong><small>Submitted reviews linked to your accepted assignments</small></article>
      </> : <>
        <article><span>{role === "author" ? "Your submissions" : "Visible submissions"}</span><strong>{submissions.length}</strong><small>Records permitted by your account role</small></article>
        <article><span>Active records</span><strong>{activeCount}</strong><small>Not yet at a final decision or file stage</small></article>
        <article><span>Programmes in scope</span><strong>{programme ? "1" : new Set(submissions.map((item) => item.programme_code)).size || visibleRoleRows.length}</strong><small>{programme || "Based on your assigned roles"}</small></article>
      </>}
    </section>

    {role === "author" && <section className="live-notice"><div className="live-notice-mark" aria-hidden="true">i</div><div><strong>Submission intake is not open in this portal yet.</strong><p>Committee-approved submission categories, deadlines and secure upload actions must be configured before authors can send manuscripts here. Your existing submissions remain available below.</p></div><Link href={programme === "AJIC" ? "/ajic" : "/aicic"} className="live-text-link">View current programme instructions →</Link></section>}
    {role === "reviewer" && <section className="live-notice"><div className="live-notice-mark" aria-hidden="true">i</div><div><strong>Reviewer files are protected by assignment.</strong><p>Invitation response, conflict declaration and review submission are being connected to the secure workflow. An invited manuscript stays hidden until you accept and clear the conflict check.</p></div></section>}
    {(role === "chair" || role === "editor" || role === "admin") && <section className="live-notice"><div className="live-notice-mark" aria-hidden="true">i</div><div><strong>Academic decisions remain human-led.</strong><p>This view contains records visible to your programme role. Reviewer allocation, recommendations and committee decisions will be written to the audit history when their secure workflow actions are enabled.</p></div></section>}

    {role === "reviewer" && assignments.length > 0 && <section className="live-panel"><div className="live-panel-heading"><div><div className="overline">ASSIGNMENT ACCESS</div><h2>Your review assignments</h2><p>Pending invitations show only the minimum information needed for a conflict check.</p></div></div><div className="live-assignment-list">{assignments.map((item) => {
      const paper = submissions.find((entry) => entry.id === item.submission_id);
      return <article className="live-assignment" key={item.id}><div><span className={`live-chip ${item.response.toLowerCase()}`}>{item.response}</span><h3>{paper?.title || (item.response === "Accepted" ? "Assigned manuscript" : "Manuscript details hidden until acceptance")}</h3><p>{paper ? `${paper.reference} · ${paper.programme_code} · Review round ${item.round}` : `Assignment invitation · Round ${item.round}`}</p></div><div className="live-due"><span>Review due</span><strong>{dateLabel(item.due_at)}</strong></div></article>;
    })}</div></section>}

    <section className="live-panel"><div className="live-panel-heading"><div><div className="overline">{role === "author" ? "SUBMISSION RECORDS" : role === "admin" ? "PORTAL RECORDS" : "PROGRAMME QUEUE"}</div><h2>{role === "author" ? "Your submissions" : role === "reviewer" ? "Accepted assignments" : role === "chair" ? "Track submissions" : role === "editor" ? "Journal submissions" : "Submissions visible to your role"}</h2><p>Live records from the portal database. No demo manuscripts are displayed.</p></div>
      {!programme && visibleRoleRows.length > 1 && <div className="live-filters"><Link href={`/workspace/${role}`}>All</Link>{Array.from(new Set(visibleRoleRows.map((row) => row.programme_code))).map((code) => <Link href={`/workspace/${role}?programme=${code}`} key={code}>{code}</Link>)}</div>}
    </div>
      {submissions.length ? <div className="live-table-wrap"><table className="live-table"><thead><tr><th>Reference</th><th>Manuscript</th><th>Programme</th><th>Status</th><th>Updated</th></tr></thead><tbody>{submissions.map((item) => <tr key={item.id}><td><strong>{item.reference}</strong></td><td><strong>{item.title}</strong><small>{item.category}</small></td><td>{item.programme_code}</td><td><span className="account-stage">{item.stage}</span></td><td>{dateLabel(item.updated_at)}</td></tr>)}</tbody></table></div>
      : <div className="live-empty"><span className="live-empty-icon" aria-hidden="true">▤</span><strong>{role === "author" ? "No submission records yet" : role === "reviewer" ? "No accepted manuscripts are assigned to you" : "No records in this workspace yet"}</strong><p>{role === "reviewer" ? "New invitations will appear here after a Track Chair or Editor assigns a manuscript to you." : role === "author" ? "When a manuscript is received through the live portal, its reference number, status and review history will appear here." : "Records will appear when submissions are registered for this programme."}</p>{role === "author" && <Link className="live-text-link" href={programme === "AJIC" ? "/ajic" : "/aicic"}>Check current submission instructions →</Link>}</div>}
    </section>
    <p className="live-timezone">Dates and deadlines are displayed in West Africa Time (WAT, UTC+1).</p>
  </main><Footer /></>;
}
