import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { createClient } from "../../../lib/supabase/server";
import { AppShell } from "../../components/AppShell";
import { LiveSubmissionWizard } from "../LiveSubmissionWizard";
import { LiveReviewerInvitations } from "../LiveReviewerInvitations";
import { LiveSubmissionsTable, type TableSubmissionItem } from "../LiveSubmissionsTable";
import { LiveAdminPanel, type AdminSupportTicket } from "../LiveAdminPanel";
import type {
  PortalRole,
  PortalUserRecord,
  ProgrammeCode,
  PublicProgrammeInfo,
  ReviewerCoiPreview,
  ReviewPolicyConfig,
} from "../../../lib/portal-types";

export const dynamic = "force-dynamic";

const VALID_ROLES = new Set<PortalRole>(["author", "reviewer", "chair", "editor", "admin"]);

const FALLBACK_PROGRAMMES: Record<ProgrammeCode, PublicProgrammeInfo> = {
  AICIC: {
    code: "AICIC",
    name: "AICIC 2027 Conference",
    timezone: "Africa/Lagos",
    deadline_at: "2027-06-18T17:00:00+01:00",
    categories: ["Full paper", "Short paper", "Extended abstract"],
    review_policy: {
      target: 2,
      thirdReview: "chair-requested",
      anonymity: "Double anonymous",
      criteria: ["Originality", "Relevance", "Methodology", "Clarity", "Contribution"],
    },
    tracks: [],
  },
  AJIC: {
    code: "AJIC",
    name: "AJIC Journal",
    timezone: "Africa/Lagos",
    deadline_at: null,
    categories: ["Research article", "Review paper", "Case study", "Policy brief"],
    review_policy: {
      target: 2,
      thirdReview: "editor-requested",
      anonymity: "Double anonymous",
      criteria: ["Originality", "Relevance", "Methodology", "Clarity", "Contribution"],
    },
    tracks: [],
  },
};

function resolveSection(role: PortalRole, rawSection?: string, isNew?: string): string {
  if (role === "author") return rawSection === "new" || isNew === "1" ? "new" : "submissions";
  if (role === "reviewer") return rawSection === "assigned" ? "assigned" : "invitations";
  if (role === "chair" || role === "editor") return rawSection === "ready" ? "ready" : "queue";
  if (role === "admin") {
    if (rawSection === "people" || rawSection === "tracks" || rawSection === "settings" || rawSection === "audit" || rawSection === "support") {
      return rawSection;
    }
    return "submissions";
  }
  return "submissions";
}

function sectionMeta(role: PortalRole, section: string): { breadcrumb: string; title: string } {
  if (role === "author") {
    return section === "new"
      ? { breadcrumb: "Author / New Submission", title: "Submit a manuscript" }
      : { breadcrumb: "Author / My Submissions", title: "My submissions" };
  }
  if (role === "reviewer") {
    return section === "assigned"
      ? { breadcrumb: "Reviewer / Assigned Manuscripts", title: "Assigned manuscripts" }
      : { breadcrumb: "Reviewer / Invitations & COI", title: "Review invitations" };
  }
  if (role === "chair") {
    return section === "ready"
      ? { breadcrumb: "Track Chair / Recommendations", title: "Awaiting recommendation" }
      : { breadcrumb: "Track Chair / Track Queue", title: "Track submissions" };
  }
  if (role === "editor") {
    return section === "ready"
      ? { breadcrumb: "Journal Editor / Decisions", title: "Awaiting editorial decision" }
      : { breadcrumb: "Journal Editor / Editorial Queue", title: "Journal manuscripts" };
  }
  const adminTitles: Record<string, { breadcrumb: string; title: string }> = {
    submissions: { breadcrumb: "Administration / Submissions", title: "Portal submissions" },
    support: { breadcrumb: "Administration / Support Tickets", title: "Human support tickets" },
    people: { breadcrumb: "Administration / People & Roles", title: "People & role assignments" },
    tracks: { breadcrumb: "Administration / Tracks & Categories", title: "Tracks & subject areas" },
    settings: { breadcrumb: "Administration / Deadlines & Policy", title: "Deadlines & review policies" },
    audit: { breadcrumb: "Administration / Reports & Audit", title: "Reports, outbox & audit log" },
  };
  return adminTitles[section] || adminTitles.submissions;
}

export default async function WorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ role: string }>;
  searchParams: Promise<{ programme?: string; new?: string; section?: string; from?: string }>;
}) {
  const { role: rawRole } = await params;
  const query = await searchParams;
  if (!VALID_ROLES.has(rawRole as PortalRole)) notFound();
  const role = rawRole as PortalRole;
  const section = resolveSection(role, query.section, query.new);
  const programme = query.programme === "AICIC" || query.programme === "AJIC" ? query.programme : null;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect(`/auth/sign-in?next=${encodeURIComponent(`/workspace/${role}`)}`);
  }

  const [{ data: allRoles }, { data: profile }] = await Promise.all([
    supabase.from("programme_roles").select("programme_code, role, track_id").eq("user_id", user.id),
    supabase.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
  ]);

  const userRoles = (allRoles || []) as { programme_code: ProgrammeCode; role: PortalRole; track_id: string | null }[];
  if (!userRoles.some((r) => r.role === role)) redirect("/account");

  const availableRoles = Array.from(new Set(userRoles.map((r) => r.role)));
  const displayName = profile?.display_name?.trim() || user.email?.split("@")[0] || "Researcher";

  const { data: allTracks } = await supabase.from("tracks").select("id, programme_code, name, active").order("name");
  const trackMap = new Map<string, string>((allTracks || []).map((t: { id: string; name: string }) => [t.id, t.name]));

  let submissions: TableSubmissionItem[] = [];
  let coiPreviews: ReviewerCoiPreview[] = [];
  let reviewCount = 0;
  let acceptedCount = 0;
  let invitationCount = 0;

  if (role === "author" && section === "submissions") {
    const { data: links } = await supabase.from("submission_authors").select("submission_id").eq("user_id", user.id);
    const ids = (links || []).map((row: { submission_id: string }) => row.submission_id);
    if (ids.length) {
      const { data } = await supabase
        .from("submissions")
        .select("id, reference, programme_code, track_id, category, title, stage, current_round, updated_at")
        .in("id", ids)
        .order("updated_at", { ascending: false });
      submissions = (data || []).map((row) => ({ ...row, track_name: trackMap.get(row.track_id) || "" })) as TableSubmissionItem[];
    }
  } else if (role === "reviewer") {
    const { data: assignments } = await supabase
      .from("reviewer_assignments")
      .select("id, response, round, due_at, submission_id")
      .eq("reviewer_id", user.id)
      .order("invited_at", { ascending: false });

    const list = (assignments || []) as { id: string; response: string; round: number; due_at: string | null; submission_id: string }[];
    const invited = list.filter((a) => a.response === "Invited");
    const accepted = list.filter((a) => a.response === "Accepted");
    invitationCount = invited.length;
    acceptedCount = accepted.length;

    if (invited.length && section === "invitations") {
      const previews = await Promise.all(
        invited.map(async (inv) => {
          const { data } = await supabase.rpc("get_reviewer_coi_preview", { p_assignment_id: inv.id });
          return data as ReviewerCoiPreview | null;
        })
      );
      coiPreviews = previews.filter((p): p is ReviewerCoiPreview => !!p);
    }

    if (accepted.length) {
      const { count } = await supabase
        .from("reviews")
        .select("id", { count: "exact", head: true })
        .in("assignment_id", accepted.map((a) => a.id));
      reviewCount = count || 0;

      if (section === "assigned") {
        const { data: papers } = await supabase
          .from("submissions")
          .select("id, reference, programme_code, track_id, category, title, stage, current_round, updated_at")
          .in("id", accepted.map((a) => a.submission_id))
          .order("updated_at", { ascending: false });
        submissions = (papers || []).map((row) => ({ ...row, track_name: trackMap.get(row.track_id) || "" })) as TableSubmissionItem[];
      }
    }
  } else if (role === "chair" || role === "editor" || (role === "admin" && section === "submissions")) {
    let q = supabase
      .from("submissions")
      .select("id, reference, programme_code, track_id, category, title, stage, current_round, updated_at")
      .order("updated_at", { ascending: false })
      .limit(200);
    if (role === "chair") q = q.eq("programme_code", "AICIC");
    if (role === "editor") q = q.eq("programme_code", "AJIC");
    const { data } = await q;
    submissions = (data || []).map((row) => ({ ...row, track_name: trackMap.get(row.track_id) || "" })) as TableSubmissionItem[];
    if ((role === "chair" || role === "editor") && section === "ready") {
      submissions = submissions.filter((s) => s.stage === "Recommendation");
    }
  }

  if (programme) {
    submissions = submissions.filter((s) => s.programme_code === programme);
  }

  // Author new-submission wizard data
  let programmeInfos: Record<ProgrammeCode, PublicProgrammeInfo> = { ...FALLBACK_PROGRAMMES };
  let sourceSubmission: { id: string; reference: string; title: string; abstract: string; keywords: string } | null = null;
  if (role === "author" && section === "new") {
    const [{ data: aicicInfo }, { data: ajicInfo }] = await Promise.all([
      supabase.rpc("get_public_programme_info", { p_programme: "AICIC" }),
      supabase.rpc("get_public_programme_info", { p_programme: "AJIC" }),
    ]);
    programmeInfos = {
      AICIC: (aicicInfo as PublicProgrammeInfo) || FALLBACK_PROGRAMMES.AICIC,
      AJIC: (ajicInfo as PublicProgrammeInfo) || FALLBACK_PROGRAMMES.AJIC,
    };
    if (query.from && /^[0-9a-f-]{36}$/i.test(query.from)) {
      const { data: src } = await supabase
        .from("submissions")
        .select("id, reference, title, abstract, keywords")
        .eq("id", query.from)
        .maybeSingle();
      if (src) sourceSubmission = src;
    }
  }

  // Admin section-specific data
  let portalUsers: PortalUserRecord[] = [];
  let settingsRows: {
    programme_code: ProgrammeCode;
    deadline_at: string | null;
    categories: string[];
    review_policy: ReviewPolicyConfig;
    notification_templates: Record<string, string>;
  }[] = [];
  let auditEvents: { id: number; programme_code: string | null; action: string; details: Record<string, unknown>; created_at: string }[] = [];
  let outboxRows: { id: string; programme_code: string; recipient: string; template_key: string; status: string; created_at: string }[] = [];
  let supportTickets: AdminSupportTicket[] = [];

  if (role === "admin" && section !== "submissions") {
    const [usersRes, settingsRes, auditRes, outboxRes, ticketsRes] = await Promise.all([
      section === "people" ? supabase.rpc("list_portal_users") : Promise.resolve({ data: [] }),
      section === "settings"
        ? supabase.from("programme_settings").select("programme_code, deadline_at, categories, review_policy, notification_templates, fee_required, submission_fee_kobo, currency")
        : Promise.resolve({ data: [] }),
      section === "audit"
        ? supabase.from("audit_events").select("id, programme_code, action, details, created_at").order("created_at", { ascending: false }).limit(50)
        : Promise.resolve({ data: [] }),
      section === "audit"
        ? supabase.from("notification_outbox").select("id, programme_code, recipient, template_key, status, created_at").order("created_at", { ascending: false }).limit(30)
        : Promise.resolve({ data: [] }),
      section === "support"
        ? supabase.from("support_tickets").select("*").order("created_at", { ascending: false }).limit(50)
        : Promise.resolve({ data: [] }),
    ]);
    portalUsers = (usersRes.data as PortalUserRecord[]) || [];
    settingsRows = (settingsRes.data as typeof settingsRows) || [];
    auditEvents = (auditRes.data as typeof auditEvents) || [];
    outboxRows = (outboxRes.data as typeof outboxRows) || [];
    supportTickets = (ticketsRes.data as AdminSupportTicket[]) || [];
  }

  const activeCount = submissions.filter((item) => !["Accepted", "Rejected", "Final files received"].includes(item.stage)).length;
  const actionNeededCount = submissions.filter((item) =>
    ["Screening", "Corrections requested", "Recommendation", "Decision recorded", "Revision requested", "Accepted"].includes(item.stage)
  ).length;

  const meta = sectionMeta(role, section);
  const headerAction =
    role === "author" && section === "submissions" ? (
      <Link href="/workspace/author?section=new" className="button primary">+ New submission</Link>
    ) : role === "admin" && (section === "submissions" || section === "audit") ? (
      <a href="/api/reports/csv" className="button outline">Export CSV ↓</a>
    ) : undefined;

  return (
    <AppShell
      activeRole={role}
      availableRoles={availableRoles}
      activeSection={section}
      pageTitle={meta.title}
      breadcrumb={meta.breadcrumb}
      userName={displayName}
      userEmail={user.email || ""}
      headerAction={headerAction}
    >
      {role === "author" && section === "new" && (
        <LiveSubmissionWizard
          defaultProgramme={programme || "AICIC"}
          programmes={programmeInfos}
          authorName={displayName}
          authorEmail={user.email || ""}
          sourceSubmission={sourceSubmission}
        />
      )}

      {role === "author" && section === "submissions" && (
        <>
          <section className="app-kpi-grid" aria-label="Summary">
            <article className="app-kpi"><span>Total submissions</span><strong>{submissions.length}</strong><small>AICIC 2027 &amp; AJIC</small></article>
            <article className="app-kpi"><span>Under review</span><strong>{activeCount}</strong><small>Active in editorial pipeline</small></article>
            <article className="app-kpi"><span>Action required</span><strong>{actionNeededCount}</strong><small>Corrections, revisions, or final files</small></article>
          </section>

          <section className="app-card">
            <div className="app-card-head">
              <div>
                <h2>Manuscripts ({submissions.length})</h2>
                <p>Select any submission to track review progress, download files, or submit revisions.</p>
              </div>
            </div>
            <LiveSubmissionsTable
              role="author"
              items={submissions}
              emptyTitle="No submissions yet"
              emptyDescription="Use the + New submission button above to submit a paper to AICIC 2027 or AJIC."
            />
          </section>
        </>
      )}

      {role === "reviewer" && (
        <>
          <section className="app-kpi-grid" aria-label="Reviewer summary">
            <article className="app-kpi"><span>Pending invitations</span><strong>{invitationCount}</strong><small>Awaiting COI check</small></article>
            <article className="app-kpi"><span>Accepted assignments</span><strong>{acceptedCount}</strong><small>Manuscripts unlocked</small></article>
            <article className="app-kpi"><span>Completed reviews</span><strong>{reviewCount}</strong><small>Submitted reports</small></article>
          </section>

          {section === "invitations" ? (
            coiPreviews.length ? (
              <LiveReviewerInvitations previews={coiPreviews} />
            ) : (
              <section className="app-card">
                <div className="live-empty">
                  <strong>No pending review invitations</strong>
                  <p>When a Track Chair or Journal Editor invites you to review a manuscript, the abstract and conflict-of-interest check will appear here.</p>
                </div>
              </section>
            )
          ) : (
            <section className="app-card">
              <div className="app-card-head">
                <div>
                  <h2>Assigned manuscripts ({submissions.length})</h2>
                  <p>Open any manuscript to download the blinded file and submit your structured review.</p>
                </div>
              </div>
              <LiveSubmissionsTable
                role="reviewer"
                items={submissions}
                emptyTitle="No accepted assignments yet"
                emptyDescription="Accept a review invitation to unlock the manuscript file and review form."
              />
            </section>
          )}
        </>
      )}

      {(role === "chair" || role === "editor") && (
        <>
          <section className="app-kpi-grid" aria-label="Queue summary">
            <article className="app-kpi"><span>{section === "ready" ? "Ready for action" : "In queue"}</span><strong>{submissions.length}</strong><small>{role === "chair" ? "AICIC 2027 track" : "AJIC journal"}</small></article>
            <article className="app-kpi"><span>In screening / review</span><strong>{activeCount}</strong><small>Currently active</small></article>
            <article className="app-kpi"><span>Requiring attention</span><strong>{actionNeededCount}</strong><small>Screening or ready for decision</small></article>
          </section>

          <section className="app-card">
            <div className="app-card-head">
              <div>
                <h2>{section === "ready" ? "Ready for recommendation / decision" : "Manuscript queue"} ({submissions.length})</h2>
                <p>Open any manuscript to screen scope, assign reviewers, compare reports, or record a decision.</p>
              </div>
            </div>
            <LiveSubmissionsTable
              role={role}
              items={submissions}
              emptyTitle={section === "ready" ? "No manuscripts awaiting decision" : "No submissions in your queue"}
              emptyDescription="Submissions matching your assigned programme and track will appear here automatically."
            />
          </section>
        </>
      )}

      {role === "admin" && section === "submissions" && (
        <>
          <section className="app-kpi-grid" aria-label="Administration summary">
            <article className="app-kpi"><span>Total submissions</span><strong>{submissions.length}</strong><small>AICIC 2027 &amp; AJIC</small></article>
            <article className="app-kpi"><span>In pipeline</span><strong>{activeCount}</strong><small>Screening, review, or revision</small></article>
            <article className="app-kpi"><span>Awaiting action</span><strong>{actionNeededCount}</strong><small>Includes committee decisions</small></article>
          </section>

          <section className="app-card">
            <div className="app-card-head">
              <div>
                <h2>All submissions ({submissions.length})</h2>
                <p>Open submissions marked <strong>Decision recorded</strong> to publish formal AICIC Committee decisions.</p>
              </div>
            </div>
            <LiveSubmissionsTable
              role="admin"
              items={submissions}
              emptyTitle="No submissions yet"
              emptyDescription="Manuscripts submitted to AICIC 2027 or AJIC will appear here."
            />
          </section>
        </>
      )}

      {role === "admin" && section !== "submissions" && (
        <LiveAdminPanel
          section={section as "people" | "tracks" | "settings" | "audit" | "support"}
          users={portalUsers}
          tracks={(allTracks || []) as { id: string; programme_code: ProgrammeCode; name: string; active: boolean }[]}
          settings={settingsRows}
          auditEvents={auditEvents}
          outbox={outboxRows}
          supportTickets={supportTickets}
        />
      )}
    </AppShell>
  );
}
