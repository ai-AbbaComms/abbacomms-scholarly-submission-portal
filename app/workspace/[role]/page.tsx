import type { Metadata } from "next";
import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { createClient } from "../../../lib/supabase/server";
import { AppShell } from "../../components/AppShell";
import { DeadlineDisplay } from "../../components/DeadlineDisplay";
import { LiveSubmissionWizard } from "../LiveSubmissionWizard";
import { LiveReviewerInvitations } from "../LiveReviewerInvitations";
import { LiveSubmissionsTable, type TableSubmissionItem } from "../LiveSubmissionsTable";
import { LiveAdminPanel, type AdminSupportTicket } from "../LiveAdminPanel";
import { ScopusReadinessPanel, type ScopusMetrics } from "../ScopusReadinessPanel";
import { AppealsPanel, type EditorialAppealRow } from "../AppealsPanel";
import { EditionsManagerPanel, type EligibleEditionSubmission } from "../EditionsManagerPanel";
import {
  isTestSubmission,
  OFFICIAL_AICIC_TRACKS,
  OFFICIAL_AJIC_SECTIONS,
  type EditionItemRecord,
  type PortalRole,
  type PortalUserRecord,
  type ProgrammeCode,
  type ProgrammeEditionRecord,
  type PublicProgrammeInfo,
  type ReviewerCoiPreview,
  type ReviewPolicyConfig,
} from "../../../lib/portal-types";

export const dynamic = "force-dynamic";

const VALID_ROLES = new Set<PortalRole>(["author", "reviewer", "chair", "editor", "committee", "production", "admin"]);

const FALLBACK_PROGRAMMES: Record<ProgrammeCode, PublicProgrammeInfo> = {
  AICIC: {
    code: "AICIC",
    name: "AICIC 2027 Conference",
    timezone: "Africa/Lagos",
    deadline_at: "2027-03-31T23:59:00+01:00",
    categories: ["Full paper", "Short paper", "Extended abstract"],
    review_policy: {
      target: 2,
      thirdReview: "chair-requested",
      anonymity: "Double-anonymous",
      criteria: ["Originality", "Relevance", "Methodology", "Clarity", "Contribution"],
    },
    tracks: OFFICIAL_AICIC_TRACKS.map((name, i) => ({ id: `aicic-track-${i + 1}`, name })),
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
      anonymity: "Double-anonymous",
      criteria: ["Originality", "Relevance", "Methodology", "Clarity", "Contribution"],
    },
    tracks: OFFICIAL_AJIC_SECTIONS.map((name, i) => ({ id: `ajic-section-${i + 1}`, name })),
  },
};

function resolveSection(role: PortalRole, rawSection?: string, isNew?: string): string {
  if (role === "author") return rawSection === "new" || isNew === "1" ? "new" : "submissions";
  if (role === "reviewer") return rawSection === "assigned" || rawSection === "history" ? rawSection : "invitations";
  if (role === "chair") return rawSection === "ready" || rawSection === "overdue" ? rawSection : "queue";
  if (role === "editor") return rawSection === "ready" || rawSection === "appeals" || rawSection === "scopus" || rawSection === "editions" ? rawSection : "queue";
  if (role === "committee") return rawSection === "decisions" || rawSection === "final" || rawSection === "editions" ? rawSection : "overview";
  if (role === "production") return rawSection === "aicic" || rawSection === "published" ? rawSection : "ajic";
  if (role === "admin") {
    if (rawSection === "editions" || rawSection === "people" || rawSection === "tracks" || rawSection === "settings" || rawSection === "audit" || rawSection === "support" || rawSection === "scopus") {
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
    if (section === "history") return { breadcrumb: "Reviewer / Review History", title: "Completed review history" };
    return section === "assigned"
      ? { breadcrumb: "Reviewer / Assigned Manuscripts", title: "Assigned manuscripts" }
      : { breadcrumb: "Reviewer / Invitations & COI", title: "Review invitations" };
  }
  if (role === "chair") {
    if (section === "overdue") return { breadcrumb: "Track Chair / Overdue Reviews", title: "Overdue reviewer assignments" };
    return section === "ready"
      ? { breadcrumb: "Track Chair / Recommendations", title: "Awaiting recommendation" }
      : { breadcrumb: "Track Chair / Track Queue", title: "Track submissions" };
  }
  if (role === "editor") {
    if (section === "editions") return { breadcrumb: "Journal Editor / Issues & Volumes", title: "AJIC issues & volumes" };
    if (section === "appeals") return { breadcrumb: "Journal Editor / Appeals & Ethics", title: "Appeals, corrections & retractions" };
    if (section === "scopus") return { breadcrumb: "Journal Editor / Scopus Readiness", title: "Scopus editorial evidence" };
    return section === "ready"
      ? { breadcrumb: "Journal Editor / Decisions", title: "Awaiting editorial decision" }
      : { breadcrumb: "Journal Editor / Editorial Queue", title: "Journal manuscripts" };
  }
  if (role === "committee") {
    if (section === "editions") return { breadcrumb: "Scientific Committee / Proceedings Editions", title: "AICIC proceedings editions" };
    if (section === "decisions") return { breadcrumb: "Scientific Committee / Decisions", title: "Awaiting committee decision" };
    if (section === "final") return { breadcrumb: "Scientific Committee / Proceedings", title: "Proceedings readiness" };
    return { breadcrumb: "Scientific Committee / Overview", title: "AICIC 2027 conference overview" };
  }
  if (role === "production") {
    if (section === "aicic") return { breadcrumb: "Production / AICIC Proceedings", title: "AICIC 2027 proceedings production" };
    if (section === "published") return { breadcrumb: "Production / Archive", title: "Published archive" };
    return { breadcrumb: "Production / AJIC Journal", title: "AJIC journal production" };
  }
  const adminTitles: Record<string, { breadcrumb: string; title: string }> = {
    submissions: { breadcrumb: "Administration / Submissions", title: "Portal submissions" },
    editions: { breadcrumb: "Administration / Editions & Volumes", title: "Editions, volumes & proceedings" },
    support: { breadcrumb: "Administration / Support Tickets", title: "Human support tickets" },
    people: { breadcrumb: "Administration / People & Roles", title: "People & role assignments" },
    tracks: { breadcrumb: "Administration / Tracks & Categories", title: "Tracks & subject areas" },
    settings: { breadcrumb: "Administration / Deadlines & Policy", title: "Deadlines & review policies" },
    scopus: { breadcrumb: "Administration / Scopus Readiness", title: "Scopus editorial evidence" },
    audit: { breadcrumb: "Administration / Reports & Audit", title: "Reports, outbox & audit log" },
  };
  return adminTitles[section] || adminTitles.submissions;
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ role: string }>;
  searchParams: Promise<{ section?: string; new?: string }>;
}): Promise<Metadata> {
  const { role: rawRole } = await params;
  const query = await searchParams;
  if (!VALID_ROLES.has(rawRole as PortalRole)) {
    return { title: "Workspace" };
  }
  const role = rawRole as PortalRole;
  const section = resolveSection(role, query.section, query.new);
  const meta = sectionMeta(role, section);
  return {
    title: `${meta.breadcrumb} — ${meta.title}`,
    description: `AbbaComms Scholarly Portal (ASP) ${meta.breadcrumb} workspace.`,
  };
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
  const rawSectionParam = query.section?.trim() || "";
  const unknownSectionNotice = rawSectionParam && rawSectionParam !== section ? rawSectionParam : null;
  const programme = query.programme === "AICIC" || query.programme === "AJIC" ? query.programme : null;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect(`/auth/sign-in?next=${encodeURIComponent(`/workspace/${role}`)}`);
  }

  const [{ data: allRoles }, { data: profile }] = await Promise.all([
    supabase.from("programme_roles").select("programme_code, role, track_id, suspended_at").eq("user_id", user.id),
    supabase.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
  ]);

  const userRoles = ((allRoles || []) as { programme_code: ProgrammeCode; role: PortalRole; track_id: string | null; suspended_at?: string | null }[])
    .filter((r) => !r.suspended_at);
  if (!userRoles.some((r) => r.role === role)) redirect("/account");

  const availableRoles = Array.from(new Set(userRoles.map((r) => r.role)));
  const displayName = profile?.display_name?.trim() || user.email?.split("@")[0] || "Researcher";

  let allTracks: { id: string; programme_code: ProgrammeCode; name: string; active: boolean; display_order?: number }[] = [];
  const tracksWithOrderRes = await supabase
    .from("tracks")
    .select("id, programme_code, name, active, display_order")
    .order("display_order", { ascending: true })
    .order("name", { ascending: true });
  if (!tracksWithOrderRes.error && Array.isArray(tracksWithOrderRes.data)) {
    allTracks = tracksWithOrderRes.data as typeof allTracks;
  } else {
    const fallbackRes = await supabase.from("tracks").select("id, programme_code, name, active").order("name");
    allTracks = (fallbackRes.data as typeof allTracks) || [];
  }

  // Enforce A8 single source of truth:
  // Non-official tracks are treated as paused legacy (never active in submission or assignment selectors)
  const officialAicicSet = new Set<string>(OFFICIAL_AICIC_TRACKS);
  const officialAjicSet = new Set<string>(OFFICIAL_AJIC_SECTIONS);
  const aicicOrderMap = new Map<string, number>(OFFICIAL_AICIC_TRACKS.map((name, i) => [name, (i + 1) * 10]));
  const ajicOrderMap = new Map<string, number>(OFFICIAL_AJIC_SECTIONS.map((name, i) => [name, (i + 1) * 10]));
  allTracks = allTracks.map((t, idx) => {
    const isOfficial =
      t.programme_code === "AICIC" ? officialAicicSet.has(t.name) : officialAjicSet.has(t.name);
    const active = isOfficial ? t.active : false;
    let order = t.display_order;
    if (order === undefined || order === null || order === 0) {
      if (t.programme_code === "AICIC") {
        const canonical = aicicOrderMap.get(t.name);
        order = canonical !== undefined ? canonical : 100 + idx;
      } else {
        const canonical = ajicOrderMap.get(t.name);
        order = canonical !== undefined ? canonical : 100 + idx;
      }
    }
    return { ...t, active, display_order: order };
  });

  // Ensure all official tracks exist in allTracks (using DB IDs when available, synthetic fallbacks when not)
  for (let i = 0; i < OFFICIAL_AICIC_TRACKS.length; i++) {
    const name = OFFICIAL_AICIC_TRACKS[i];
    if (!allTracks.some((t) => t.programme_code === "AICIC" && t.name === name)) {
      allTracks.push({
        id: `aicic-track-${i + 1}`,
        programme_code: "AICIC",
        name,
        active: true,
        display_order: (i + 1) * 10,
      });
    }
  }
  for (let i = 0; i < OFFICIAL_AJIC_SECTIONS.length; i++) {
    const name = OFFICIAL_AJIC_SECTIONS[i];
    if (!allTracks.some((t) => t.programme_code === "AJIC" && t.name === name)) {
      allTracks.push({
        id: `ajic-section-${i + 1}`,
        programme_code: "AJIC",
        name,
        active: true,
        display_order: (i + 1) * 10,
      });
    }
  }

  const trackMap = new Map<string, string>((allTracks || []).map((t) => [t.id, t.name]));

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

      if (section === "assigned" || section === "history") {
        const { data: papers } = await supabase
          .from("submissions")
          .select("id, reference, programme_code, track_id, category, title, stage, current_round, updated_at")
          .in("id", accepted.map((a) => a.submission_id))
          .order("updated_at", { ascending: false });
        submissions = (papers || []).map((row) => ({ ...row, track_name: trackMap.get(row.track_id) || "" })) as TableSubmissionItem[];
      }
    }
  } else if (role === "chair" || role === "editor" || role === "committee" || role === "production" || (role === "admin" && (section === "submissions" || section === "editions"))) {
    const chairTrackIds =
      role === "chair"
        ? Array.from(
            new Set(
              userRoles
                .filter((r) => r.role === "chair" && r.programme_code === "AICIC" && r.track_id)
                .map((r) => r.track_id as string),
            ),
          )
        : [];

    if (role === "chair" && chairTrackIds.length === 0) {
      // Fail closed: a Track Chair without an assigned track_id sees no unassigned/other-track papers
      submissions = [];
    } else {
      let q = supabase
        .from("submissions")
        .select("id, reference, programme_code, track_id, category, title, stage, current_round, updated_at")
        .order("updated_at", { ascending: false })
        .limit(200);
      if (role === "chair") {
        q = q.eq("programme_code", "AICIC").in("track_id", chairTrackIds);
      } else if (role === "committee") {
        q = q.eq("programme_code", "AICIC");
      }
      if (role === "editor") q = q.eq("programme_code", "AJIC");
      if (role === "production") {
        q = q.in("stage", ["Accepted", "Final files received"]);
        if (section === "ajic") q = q.eq("programme_code", "AJIC");
        if (section === "aicic") q = q.eq("programme_code", "AICIC");
      }
      const { data } = await q;
      submissions = (data || []).map((row) => ({ ...row, track_name: trackMap.get(row.track_id) || "" })) as TableSubmissionItem[];
      if ((role === "chair" || role === "editor") && section === "ready") {
        submissions = submissions.filter((s) => s.stage === "Recommendation");
      }
      if (role === "chair" && section === "overdue") {
        submissions = submissions.filter((s) => s.stage === "In review");
      }
      if (role === "committee" && section === "decisions") {
        submissions = submissions.filter((s) => s.stage === "Decision recorded");
      }
      if (role === "committee" && section === "final") {
        submissions = submissions.filter((s) => ["Accepted", "Final files received"].includes(s.stage));
      }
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
  let auditEvents: {
    id: number;
    actor_id?: string | null;
    actor_name?: string | null;
    programme_code: string | null;
    action: string;
    details: Record<string, unknown>;
    created_at: string;
  }[] = [];
  let outboxRows: { id: string; programme_code: string; recipient: string; template_key: string; status: string; created_at: string; sent_at?: string | null; failure_code?: string | null }[] = [];
  let supportTickets: AdminSupportTicket[] = [];
  let scopusMetrics: ScopusMetrics | null = null;
  let appealsList: EditorialAppealRow[] = [];
  let editionsList: ProgrammeEditionRecord[] = [];
  const editionItemsByEdition: Record<string, EditionItemRecord[]> = {};
  let eligibleEditionSubmissions: EligibleEditionSubmission[] = [];
  let allowedEditionProgrammes: ProgrammeCode[] = [];
  let exportableSubmissionsCount = submissions.length;
  const adminEditionProgrammes: ProgrammeCode[] = Array.from(
    new Set(userRoles.filter((r) => r.role === "admin").map((r) => r.programme_code)),
  );

  if ((role === "editor" || role === "admin") && section === "scopus") {
    const { data } = await supabase.rpc("get_scopus_readiness_metrics");
    scopusMetrics = (data as ScopusMetrics) || null;
  }
  if (role === "editor" && section === "appeals") {
    const { data } = await supabase
      .from("editorial_appeals")
      .select("*")
      .eq("programme_code", "AJIC")
      .order("created_at", { ascending: false });
    appealsList = (data as EditorialAppealRow[]) || [];
  }
  if ((role === "editor" || role === "committee" || role === "admin") && section === "editions") {
    if (role === "editor") {
      allowedEditionProgrammes = ["AJIC"];
    } else if (role === "committee") {
      allowedEditionProgrammes = ["AICIC"];
    } else {
      allowedEditionProgrammes = adminEditionProgrammes.length ? adminEditionProgrammes : ["AJIC", "AICIC"];
    }

    const [editionsRes, itemsRes, prodRes] = await Promise.all([
      supabase
        .from("programme_editions")
        .select("*")
        .in("programme_code", allowedEditionProgrammes)
        .order("publication_year", { ascending: false })
        .order("publication_month", { ascending: false, nullsFirst: false })
        .order("volume_number", { ascending: false, nullsFirst: false })
        .order("issue_number", { ascending: false, nullsFirst: false }),
      supabase
        .from("edition_items")
        .select("*")
        .in("programme_code", allowedEditionProgrammes)
        .order("item_order", { ascending: true }),
      supabase
        .from("production_records")
        .select("submission_id, production_stage")
        .in("programme_code", allowedEditionProgrammes),
    ]);

    editionsList = (editionsRes.data as ProgrammeEditionRecord[]) || [];
    const prodStageBySub = new Map<string, string>();
    for (const row of (prodRes.data as { submission_id: string; production_stage: string }[]) || []) {
      prodStageBySub.set(row.submission_id, row.production_stage);
    }
    const subById = new Map(submissions.map((s) => [s.id, s]));

    for (const rawItem of (itemsRes.data as EditionItemRecord[]) || []) {
      const sub = subById.get(rawItem.submission_id);
      const enriched: EditionItemRecord = {
        ...rawItem,
        submission_reference: sub?.reference,
        submission_title: sub?.title,
        submission_category: sub?.category,
        submission_stage: sub?.stage,
        production_stage: prodStageBySub.get(rawItem.submission_id) ?? null,
      };
      if (!editionItemsByEdition[rawItem.edition_id]) {
        editionItemsByEdition[rawItem.edition_id] = [];
      }
      editionItemsByEdition[rawItem.edition_id].push(enriched);
    }

    eligibleEditionSubmissions = submissions
      .filter(
        (s) =>
          allowedEditionProgrammes.includes(s.programme_code) &&
          (s.stage === "Accepted" || s.stage === "Final files received"),
      )
      .map((s) => ({
        id: s.id,
        reference: s.reference,
        programme_code: s.programme_code,
        title: s.title,
        category: s.category,
        stage: s.stage,
        production_stage: prodStageBySub.get(s.id) ?? null,
      }));
  }

  if (role === "admin" && section !== "submissions" && section !== "editions" && section !== "scopus") {
    const [usersRes, settingsRes, auditRes, outboxRes, ticketsRes, rolesStatusRes, totalSubCountRes] = await Promise.all([
      section === "people" ? supabase.rpc("list_portal_users") : Promise.resolve({ data: [] }),
      section === "settings"
        ? (async () => {
            const rpcRes = await supabase.rpc("get_admin_programme_settings");
            if (!rpcRes.error && Array.isArray(rpcRes.data) && rpcRes.data.length > 0) {
              return rpcRes;
            }
            const directRes = await supabase
              .from("programme_settings")
              .select("programme_code, deadline_at, categories, review_policy, notification_templates");
            return directRes;
          })()
        : Promise.resolve({ data: [] }),
      section === "audit"
        ? supabase.from("audit_events").select("id, actor_id, programme_code, action, details, created_at").order("created_at", { ascending: false }).limit(150)
        : Promise.resolve({ data: [] }),
      section === "audit"
        ? supabase.from("notification_outbox").select("id, programme_code, recipient, template_key, status, created_at, sent_at, failure_code").order("created_at", { ascending: false }).limit(50)
        : Promise.resolve({ data: [] }),
      section === "support"
        ? supabase.from("support_tickets").select("*").order("created_at", { ascending: false }).limit(50)
        : Promise.resolve({ data: [] }),
      section === "people"
        ? supabase.from("programme_roles").select("id, suspended_at")
        : Promise.resolve({ data: [] }),
      section === "audit"
        ? supabase.from("submissions").select("id", { count: "exact", head: true })
        : Promise.resolve({ count: null }),
    ]);

    if (section === "audit" && typeof totalSubCountRes?.count === "number") {
      exportableSubmissionsCount = totalSubCountRes.count;
    }

    const suspendedRoleMap = new Map<string, boolean>();
    if (Array.isArray(rolesStatusRes?.data)) {
      for (const r of rolesStatusRes.data as { id: string; suspended_at: string | null }[]) {
        if (r && r.id) {
          suspendedRoleMap.set(r.id, r.suspended_at !== null);
        }
      }
    }

    portalUsers = ((usersRes.data as PortalUserRecord[]) || []).map((u) => ({
      ...u,
      roles: (u.roles || []).map((r) => ({
        ...r,
        suspended: r.suspended !== undefined ? r.suspended : suspendedRoleMap.get(r.id) ?? false,
      })),
    }));
    settingsRows = (settingsRes.data as typeof settingsRows) || [];
    const rawAuditEvents = (auditRes.data as typeof auditEvents) || [];
    if (section === "audit" && rawAuditEvents.length > 0) {
      const actorIds = Array.from(
        new Set(rawAuditEvents.map((ev) => ev.actor_id).filter((id): id is string => Boolean(id))),
      );
      const actorNameMap = new Map<string, string>();
      if (actorIds.length > 0) {
        const { data: actorProfiles } = await supabase
          .from("profiles")
          .select("user_id, display_name")
          .in("user_id", actorIds);
        for (const p of (actorProfiles as { user_id: string; display_name: string | null }[]) || []) {
          const cleanName = (p.display_name || "").trim();
          if (cleanName && !cleanName.includes("@")) {
            actorNameMap.set(p.user_id, cleanName);
          }
        }
      }
      auditEvents = rawAuditEvents.map((ev) => ({
        ...ev,
        actor_name: ev.actor_id ? actorNameMap.get(ev.actor_id) || "Portal staff" : "System",
      }));
    } else {
      auditEvents = rawAuditEvents;
    }
    outboxRows = (outboxRes.data as typeof outboxRows) || [];
    supportTickets = (ticketsRes.data as AdminSupportTicket[]) || [];
  }

  const productionSubmissions = submissions.filter((item) => !isTestSubmission(item.reference, item.title));
  const activeCount = productionSubmissions.filter((item) => !["Accepted", "Rejected", "Final files received"].includes(item.stage)).length;
  const actionNeededCount =
    role === "author"
      ? productionSubmissions.filter((item) =>
          ["Corrections requested", "Revision requested", "Accepted"].includes(item.stage)
        ).length
      : productionSubmissions.filter((item) =>
          ["Screening", "Corrections requested", "Recommendation", "Decision recorded", "Revision requested"].includes(item.stage)
        ).length;

  const meta = sectionMeta(role, section);
  const showCsvExport =
    (role === "admin" && (section === "submissions" || section === "audit")) || role === "committee" || role === "chair";
  const headerAction =
    role === "author" && section === "submissions" ? (
      <Link href="/workspace/author?section=new" className="button primary">+ New submission</Link>
    ) : showCsvExport ? (
      exportableSubmissionsCount > 0 ? (
        <a
          href={`/api/reports/csv${role === "chair" || role === "committee" ? "?programme=AICIC" : ""}`}
          className="button outline"
        >
          Export CSV ↓
        </a>
      ) : (
        <button
          type="button"
          className="button outline"
          disabled
          title="No submissions available to export"
        >
          Export CSV ↓
        </button>
      )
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
      {unknownSectionNotice && (
        <div className="bad-section-notice" role="status">
          <span>
            Section <code>{unknownSectionNotice}</code> is not available in this workspace. Showing the default view.
          </span>
          <Link href={`/workspace/${role}`} className="btn-subtle">
            Dismiss
          </Link>
        </div>
      )}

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

          <DeadlineDisplay
            iso="2027-03-31T23:59:00+01:00"
            opensIso="2027-01-16T00:00:00+01:00"
            label="AICIC 2027 submission deadline · AJIC intake open year-round"
          />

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
              allowedProgrammes={["AICIC", "AJIC"]}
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
          ) : section === "history" ? (
            <section className="app-card">
              <div className="app-card-head">
                <div>
                  <h2>Completed review history ({reviewCount})</h2>
                  <p>Archived record of all submitted peer-review assessments and recommendations.</p>
                </div>
              </div>
              <LiveSubmissionsTable
                role="reviewer"
                items={submissions.filter((item) => !["In review", "Screening"].includes(item.stage))}
                allowedProgrammes={["AICIC", "AJIC"]}
                emptyTitle="No completed reviews yet"
                emptyDescription="Completed and submitted peer reviews will appear in your review history archive."
              />
            </section>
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
                allowedProgrammes={["AICIC", "AJIC"]}
                emptyTitle="No accepted assignments yet"
                emptyDescription="Accept a review invitation to unlock the manuscript file and review form."
              />
            </section>
          )}
        </>
      )}

      {(role === "chair" || role === "editor") && section !== "appeals" && section !== "scopus" && section !== "editions" && (
        <>
          <section className="app-kpi-grid" aria-label="Queue summary">
            <article className="app-kpi"><span>{section === "ready" ? "Ready for action" : "In queue"}</span><strong>{productionSubmissions.length}</strong><small>{role === "chair" ? "AICIC 2027 track" : "AJIC journal"}</small></article>
            <article className="app-kpi"><span>In screening / review</span><strong>{activeCount}</strong><small>Currently active</small></article>
            <article className="app-kpi"><span>Requiring attention</span><strong>{actionNeededCount}</strong><small>Screening or ready for decision</small></article>
          </section>

          <section className="app-card">
            <div className="app-card-head">
              <div>
                <h2>
                  {section === "ready"
                    ? "Ready for recommendation / decision"
                    : section === "overdue"
                      ? "Active peer reviews to monitor"
                      : "Manuscript queue"} ({submissions.length})
                </h2>
                <p>Open any manuscript to review originality flags, assign reviewers, compare reports, or record a decision.</p>
              </div>
            </div>
            <LiveSubmissionsTable
              role={role}
              items={submissions}
              allowedProgrammes={role === "chair" ? ["AICIC"] : ["AJIC"]}
              emptyTitle={section === "ready" ? "No manuscripts awaiting decision" : "No submissions in your queue"}
              emptyDescription="Submissions matching your assigned programme and track will appear here automatically."
            />
          </section>
        </>
      )}

      {role === "editor" && section === "appeals" && (
        <AppealsPanel
          programme="AJIC"
          appeals={appealsList}
          submissions={submissions.map((s) => ({ id: s.id, reference: s.reference, title: s.title }))}
        />
      )}

      {(role === "editor" || role === "admin") && section === "scopus" && (
        <ScopusReadinessPanel metrics={scopusMetrics} />
      )}

      {(role === "editor" || role === "committee" || role === "admin") && section === "editions" && (
        <EditionsManagerPanel
          role={role}
          allowedProgrammes={allowedEditionProgrammes}
          adminProgrammes={adminEditionProgrammes}
          editions={editionsList}
          itemsByEdition={editionItemsByEdition}
          eligibleSubmissions={eligibleEditionSubmissions}
        />
      )}

      {role === "committee" && section !== "editions" && (
        <>
          <section className="app-kpi-grid" aria-label="Committee summary">
            <article className="app-kpi"><span>AICIC 2027 Submissions</span><strong>{productionSubmissions.length}</strong><small>Across all 4 official tracks</small></article>
            <article className="app-kpi"><span>Awaiting Committee Decision</span><strong>{productionSubmissions.filter((s) => s.stage === "Decision recorded").length}</strong><small>With Track Chair recommendation</small></article>
            <article className="app-kpi"><span>Accepted / Final Ready</span><strong>{productionSubmissions.filter((s) => ["Accepted", "Final files received"].includes(s.stage)).length}</strong><small>For AICIC 2027 proceedings</small></article>
          </section>

          {section === "overview" && (
            <section className="app-card">
              <div className="app-card-head">
                <div>
                  <h2>Submission totals by track &amp; category</h2>
                  <p>Consolidated AICIC 2027 distribution across all 4 official academic tracks and paper categories.</p>
                </div>
              </div>
              <div className="disclosure-summary">
                <div>
                  <span>By Official Academic Track (All 4 Tracks)</span>
                  {Object.entries(
                    submissions.reduce<Record<string, number>>(
                      (acc, s) => {
                        const key = s.track_name || "Unassigned";
                        acc[key] = (acc[key] || 0) + 1;
                        return acc;
                      },
                      Object.fromEntries(OFFICIAL_AICIC_TRACKS.map((name) => [name, 0])),
                    ),
                  ).map(([trackName, count]) => (
                    <strong key={trackName}>{trackName}: {count}</strong>
                  ))}
                </div>
                <div>
                  <span>By Category</span>
                  {submissions.length > 0 ? (
                    Object.entries(
                      submissions.reduce<Record<string, number>>((acc, s) => {
                        acc[s.category] = (acc[s.category] || 0) + 1;
                        return acc;
                      }, {}),
                    ).map(([cat, count]) => (
                      <strong key={cat}>{cat}: {count}</strong>
                    ))
                  ) : (
                    <strong className="muted-note">No submissions recorded yet (0)</strong>
                  )}
                </div>
              </div>
            </section>
          )}

          <section className="app-card">
            <div className="app-card-head">
              <div>
                <h2>{meta.title} ({submissions.length})</h2>
                <p>Review Track Chair recommendations, originality findings, and record formal Scientific &amp; Technical Committee decisions.</p>
              </div>
            </div>
            <LiveSubmissionsTable
              role="committee"
              items={submissions}
              allowedProgrammes={["AICIC"]}
              emptyTitle="No AICIC 2027 submissions in this view"
              emptyDescription="Submissions across all four official AICIC 2027 tracks appear here."
            />
          </section>
        </>
      )}

      {role === "production" && (
        <section className="app-card">
          <div className="app-card-head">
            <div>
              <h2>{meta.title} ({submissions.length})</h2>
              <p>Open any accepted manuscript to verify final files, metadata, author proof approval, DOI, citations, and the mandatory final duplicate-publication gate.</p>
            </div>
          </div>
          <LiveSubmissionsTable
            role="production"
            items={submissions}
            allowedProgrammes={section === "ajic" ? ["AJIC"] : section === "aicic" ? ["AICIC"] : ["AICIC", "AJIC"]}
            emptyTitle="No accepted manuscripts in this production queue"
            emptyDescription="Accepted AICIC 2027 papers and AJIC articles enter production automatically upon formal acceptance."
          />
        </section>
      )}

      {role === "admin" && section === "submissions" && (
        <>
          <section className="app-kpi-grid" aria-label="Administration summary">
            <article className="app-kpi"><span>Total submissions</span><strong>{productionSubmissions.length}</strong><small>AICIC 2027 &amp; AJIC</small></article>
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
              allowedProgrammes={["AICIC", "AJIC"]}
              emptyTitle="No submissions yet"
              emptyDescription="Manuscripts submitted to AICIC 2027 or AJIC will appear here."
            />
          </section>
        </>
      )}

      {role === "admin" && section !== "submissions" && section !== "scopus" && section !== "editions" && (
        <LiveAdminPanel
          section={section as "people" | "tracks" | "settings" | "audit" | "support"}
          currentUserId={user.id}
          users={portalUsers}
          tracks={(allTracks || []) as any}
          settings={settingsRows}
          auditEvents={auditEvents}
          outbox={outboxRows}
          supportTickets={supportTickets}
        />
      )}
    </AppShell>
  );
}
