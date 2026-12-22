import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { Header, Footer } from "../../chrome";
import { createClient } from "../../../lib/supabase/server";
import { AuthorWorkspaceClient } from "../AuthorWorkspaceClient";
import { LiveReviewerInvitations } from "../LiveReviewerInvitations";
import { LiveSubmissionsTable, type TableSubmissionItem } from "../LiveSubmissionsTable";
import { LiveAdminPanel } from "../LiveAdminPanel";
import type {
  PortalRole,
  PortalUserRecord,
  ProgrammeCode,
  PublicProgrammeInfo,
  ReviewerCoiPreview,
  ReviewPolicyConfig,
} from "../../../lib/portal-types";

export const dynamic = "force-dynamic";

const ROLE_LABELS: Record<PortalRole, string> = {
  author: "Author workspace",
  reviewer: "Reviewer workspace",
  chair: "Track Chair workspace",
  editor: "Journal Editor workspace",
  admin: "Portal administration",
};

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

export default async function WorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ role: string }>;
  searchParams: Promise<{ programme?: string; new?: string; from?: string }>;
}) {
  const { role: rawRole } = await params;
  const query = await searchParams;
  if (!(rawRole in ROLE_LABELS)) notFound();
  const role = rawRole as PortalRole;
  const programme = query.programme === "AICIC" || query.programme === "AJIC" ? query.programme : null;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect(`/auth/sign-in?next=${encodeURIComponent(`/workspace/${role}${programme ? `?programme=${programme}` : ""}`)}`);
  }

  const [{ data: allRoles }, { data: profile }] = await Promise.all([
    supabase.from("programme_roles").select("programme_code, role, track_id").eq("user_id", user.id),
    supabase.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
  ]);

  const userRoles = (allRoles || []) as { programme_code: ProgrammeCode; role: PortalRole; track_id: string | null }[];
  const matchingRoleRows = userRoles.filter((r) => r.role === role);
  if (!matchingRoleRows.length) redirect("/account");

  const availableRoleKeys = Array.from(new Set(userRoles.map((r) => r.role)));
  const displayName = profile?.display_name?.trim() || user.email?.split("@")[0] || "Researcher";

  // Load tracks lookup for display
  const { data: allTracks } = await supabase.from("tracks").select("id, programme_code, name, active").order("name");
  const trackMap = new Map<string, string>((allTracks || []).map((t: { id: string; name: string }) => [t.id, t.name]));

  let submissions: TableSubmissionItem[] = [];
  let coiPreviews: ReviewerCoiPreview[] = [];
  let reviewCount = 0;
  let acceptedCount = 0;
  let invitationCount = 0;

  if (role === "author") {
    const { data: links } = await supabase.from("submission_authors").select("submission_id").eq("user_id", user.id);
    const ids = (links || []).map((row: { submission_id: string }) => row.submission_id);
    if (ids.length) {
      const { data } = await supabase
        .from("submissions")
        .select("id, reference, programme_code, track_id, category, title, stage, current_round, updated_at")
        .in("id", ids)
        .order("updated_at", { ascending: false });
      submissions = (data || []).map((row) => ({
        ...row,
        track_name: trackMap.get(row.track_id) || "",
      })) as TableSubmissionItem[];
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

    if (invited.length) {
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

      const { data: papers } = await supabase
        .from("submissions")
        .select("id, reference, programme_code, track_id, category, title, stage, current_round, updated_at")
        .in("id", accepted.map((a) => a.submission_id))
        .order("updated_at", { ascending: false });
      submissions = (papers || []).map((row) => ({
        ...row,
        track_name: trackMap.get(row.track_id) || "",
      })) as TableSubmissionItem[];
    }
  } else {
    let q = supabase
      .from("submissions")
      .select("id, reference, programme_code, track_id, category, title, stage, current_round, updated_at")
      .order("updated_at", { ascending: false })
      .limit(200);
    if (role === "chair") q = q.eq("programme_code", "AICIC");
    if (role === "editor") q = q.eq("programme_code", "AJIC");
    const { data } = await q;
    submissions = (data || []).map((row) => ({
      ...row,
      track_name: trackMap.get(row.track_id) || "",
    })) as TableSubmissionItem[];
  }

  if (programme) {
    submissions = submissions.filter((s) => s.programme_code === programme);
  }

  // Load programme configs for Author wizard
  let programmeInfos: Record<ProgrammeCode, PublicProgrammeInfo> = { ...FALLBACK_PROGRAMMES };
  let sourceSubmission: { id: string; reference: string; title: string; abstract: string; keywords: string } | null = null;
  if (role === "author") {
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

  // Load Admin data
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

  if (role === "admin") {
    const [usersRes, settingsRes, auditRes, outboxRes] = await Promise.all([
      supabase.rpc("list_portal_users"),
      supabase.from("programme_settings").select("programme_code, deadline_at, categories, review_policy, notification_templates"),
      supabase.from("audit_events").select("id, programme_code, action, details, created_at").order("created_at", { ascending: false }).limit(50),
      supabase.from("notification_outbox").select("id, programme_code, recipient, template_key, status, created_at").order("created_at", { ascending: false }).limit(30),
    ]);
    portalUsers = (usersRes.data as PortalUserRecord[]) || [];
    settingsRows = (settingsRes.data as typeof settingsRows) || [];
    auditEvents = (auditRes.data as typeof auditEvents) || [];
    outboxRows = (outboxRes.data as typeof outboxRows) || [];
  }

  const activeCount = submissions.filter((item) => !["Accepted", "Rejected", "Final files received"].includes(item.stage)).length;
  const actionNeededCount = submissions.filter((item) =>
    ["Screening", "Corrections requested", "Recommendation", "Decision recorded", "Revision requested", "Accepted"].includes(item.stage)
  ).length;

  return (
    <>
      <Header initialUserEmail={user.email} />
      <main className="live-workspace">
        <div className="live-workspace-top">
          <Link href="/account" className="live-back">← My portal</Link>
          <div className="role-switcher-pills" aria-label="Switch workspace role">
            {availableRoleKeys.map((rKey) => (
              <Link
                key={rKey}
                href={`/workspace/${rKey}`}
                className={rKey === role ? "active" : ""}
              >
                {rKey === "chair" ? "Track Chair" : rKey === "editor" ? "Editor" : rKey.charAt(0).toUpperCase() + rKey.slice(1)}
              </Link>
            ))}
          </div>
        </div>

        <section className="live-welcome">
          <div>
            <div className="overline">{programme || "AICIC 2027 + AJIC"} · LIVE WORKSPACE</div>
            <h1>{ROLE_LABELS[role]}</h1>
            <p>
              Signed in as <strong>{displayName}</strong> ({user.email}). All records and actions are enforced by Supabase Row Level Security.
            </p>
          </div>
          <Link className="button outline" href="/account">Account &amp; profile</Link>
        </section>

        <section className="live-metrics" aria-label="Workspace summary">
          {role === "reviewer" ? (
            <>
              <article><span>Invitations awaiting COI check</span><strong>{invitationCount}</strong><small>Abstract shown; authors stay hidden</small></article>
              <article><span>Accepted assignments</span><strong>{acceptedCount}</strong><small>Manuscript downloads unlocked</small></article>
              <article><span>Reviews submitted</span><strong>{reviewCount}</strong><small>Recorded in peer review history</small></article>
            </>
          ) : (
            <>
              <article><span>{role === "author" ? "Your submissions" : "Submissions in scope"}</span><strong>{submissions.length}</strong><small>Live database records</small></article>
              <article><span>Active in pipeline</span><strong>{activeCount}</strong><small>Currently under screening or review</small></article>
              <article><span>Requiring attention</span><strong>{actionNeededCount}</strong><small>Pending screening, revision, or decision</small></article>
            </>
          )}
        </section>

        {role === "author" && (
          <AuthorWorkspaceClient
            initialNew={query.new === "1"}
            defaultProgramme={programme || "AICIC"}
            programmes={programmeInfos}
            authorName={displayName}
            authorEmail={user.email || ""}
            sourceSubmission={sourceSubmission}
            submissions={submissions}
          />
        )}

        {role === "reviewer" && (
          <>
            <LiveReviewerInvitations previews={coiPreviews} />
            <section className="live-panel">
              <div className="live-panel-heading">
                <div>
                  <div className="overline">ACCEPTED ASSIGNMENTS</div>
                  <h2>Manuscripts assigned to you ({submissions.length})</h2>
                  <p>Open any accepted manuscript to download the blinded file and submit your structured review.</p>
                </div>
              </div>
              <LiveSubmissionsTable
                role="reviewer"
                items={submissions}
                emptyTitle="No accepted manuscripts yet"
                emptyDescription="Accept an invitation above to unlock the manuscript file and structured review form."
              />
            </section>
          </>
        )}

        {(role === "chair" || role === "editor") && (
          <section className="live-panel">
            <div className="live-panel-heading">
              <div>
                <div className="overline">{role === "chair" ? "AICIC TRACK QUEUE" : "AJIC EDITORIAL QUEUE"}</div>
                <h2>{role === "chair" ? "Track submissions" : "Journal manuscripts"} ({submissions.length})</h2>
                <p>Open any submission to perform screening, invite independent reviewers, compare reports, and record recommendations or decisions.</p>
              </div>
            </div>
            <LiveSubmissionsTable
              role={role}
              items={submissions}
              emptyTitle="No submissions in your queue yet"
              emptyDescription="New manuscripts assigned to your track or journal will appear here automatically."
            />
          </section>
        )}

        {role === "admin" && (
          <>
            <section className="live-panel">
              <div className="live-panel-heading">
                <div>
                  <div className="overline">ALL SUBMISSIONS</div>
                  <h2>Portal submission queue ({submissions.length})</h2>
                  <p>Open submissions in <strong>Decision recorded</strong> to publish formal AICIC Committee decisions.</p>
                </div>
              </div>
              <LiveSubmissionsTable
                role="admin"
                items={submissions}
                emptyTitle="No submissions recorded yet"
                emptyDescription="Submissions across AICIC 2027 and AJIC will appear here as authors submit."
              />
            </section>

            <LiveAdminPanel
              users={portalUsers}
              tracks={(allTracks || []) as { id: string; programme_code: ProgrammeCode; name: string; active: boolean }[]}
              settings={settingsRows}
              auditEvents={auditEvents}
              outbox={outboxRows}
            />
          </>
        )}

        <p className="live-timezone">All timestamps are stored in UTC and displayed in West Africa Time (WAT, UTC+1).</p>
      </main>
      <Footer />
    </>
  );
}
