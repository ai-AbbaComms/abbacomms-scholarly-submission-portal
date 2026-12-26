"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "./supabase/server";
import { dispatchPortalEmail } from "./email";
import { isValidOrcid } from "./privacy";
import type { AcademicDecision, EditionStatus, PortalRole, ProgrammeCode, ReviewPolicyConfig } from "./portal-types";
import {
  AICIC_OFFICIAL_OPENS_AT_ISO,
  computeWordCount,
  getCategoryWordCountLimit,
  isTestProfile,
  isTestSubmission,
  isValidDoi,
  monthNameFromNumber,
  normalizeAicicCategory,
  normalizeEditionKindAndSpecial,
  resolveProgrammeIntakeMode,
} from "./portal-types";

export type ActionResult<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };

function friendlyWorkflowError(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const lower = raw.toLowerCase();
  // Never expose raw PostgreSQL / schema internals (column names, relation names, SQL syntax) to end users
  if (
    lower.includes("column ") ||
    lower.includes("relation ") ||
    lower.includes("does not exist") ||
    lower.includes("violates ") ||
    lower.includes("syntax error") ||
    lower.includes("pgrst") ||
    lower.includes("permission denied for")
  ) {
    console.error("[ASP workflow DB error]", raw);
    return fallback;
  }
  return raw;
}

function revalidatePortal(submissionId?: string) {
  revalidatePath("/");
  revalidatePath("/aicic");
  revalidatePath("/ajic");
  revalidatePath("/catalogue");
  revalidatePath("/account");
  revalidatePath("/workspace/author");
  revalidatePath("/workspace/reviewer");
  revalidatePath("/workspace/chair");
  revalidatePath("/workspace/editor");
  revalidatePath("/workspace/committee");
  revalidatePath("/workspace/production");
  revalidatePath("/workspace/admin");
  if (submissionId) {
    revalidatePath(`/workspace/author/submissions/${submissionId}`);
    revalidatePath(`/workspace/reviewer/submissions/${submissionId}`);
    revalidatePath(`/workspace/chair/submissions/${submissionId}`);
    revalidatePath(`/workspace/editor/submissions/${submissionId}`);
    revalidatePath(`/workspace/committee/submissions/${submissionId}`);
    revalidatePath(`/workspace/production/submissions/${submissionId}`);
    revalidatePath(`/workspace/admin/submissions/${submissionId}`);
  }
}

export async function updateProfileAction(input: {
  display_name: string;
  affiliation: string;
  country: string;
  orcid: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const displayName = input.display_name.trim();
  if (displayName.length < 2) return { ok: false, error: "Display name must be at least 2 characters." };

  const rawOrcid = input.orcid.trim();
  if (rawOrcid && !isValidOrcid(rawOrcid)) {
    return { ok: false, error: "Invalid ORCID format or check digit. Expected format: 0000-0000-0000-000X." };
  }

  const payload = {
    display_name: displayName.slice(0, 120),
    affiliation: input.affiliation.trim().slice(0, 200) || null,
    country: input.country.trim().slice(0, 100) || null,
    orcid: rawOrcid.slice(0, 40) || null,
  };

  // Update existing profile first (column-level UPDATE grant includes updated_at)
  const { data: updated, error: updateError } = await supabase
    .from("profiles")
    .update({ ...payload, updated_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .select("user_id");

  if (updateError) return { ok: false, error: updateError.message };

  // Fallback insert if profile row does not exist yet (column-level INSERT grant excludes updated_at)
  if (!updated?.length) {
    const { error: insertError } = await supabase
      .from("profiles")
      .insert({ user_id: user.id, ...payload });
    if (insertError) return { ok: false, error: insertError.message };
  }
  revalidatePortal();
  return { ok: true, message: "Profile updated." };
}

export async function createSubmissionAction(input: {
  programme: ProgrammeCode;
  trackId: string;
  category: string;
  title: string;
  abstract: string;
  keywords: string;
  wordCount: number;
  originalityDeclared: boolean;
  coauthors: { display_name: string; email: string; affiliation: string }[];
  sourceSubmissionId?: string | null;
  fundingStatement?: string;
  coiDeclaration?: string;
  aiUseDisclosure?: string;
  relatedPublicationsDisclosed?: boolean;
  relatedPublicationsNote?: string;
  extensionExplanation?: string;
}): Promise<ActionResult<{ id: string; reference: string }>> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  // 1. Intake gating (fail closed: query error or missing row blocks submission)
  // Tolerate missing opens_at column before migration 007 runs so AJIC rolling intake is never blocked by code 42703
  let progSetting: { opens_at?: string | null; deadline_at?: string | null; review_policy?: ReviewPolicyConfig | null } | null = null;
  const { data: fullSetting, error: settingErr } = await (supabase as any)
    .from("programme_settings")
    .select("opens_at, deadline_at, review_policy")
    .eq("programme_code", input.programme)
    .maybeSingle();

  if (settingErr) {
    // If opens_at column does not exist yet (pre-migration 007), fall back to selecting deadline_at & review_policy
    if (settingErr.code === "42703" || settingErr.message?.includes("opens_at")) {
      const { data: legacySetting, error: legacyErr } = await (supabase as any)
        .from("programme_settings")
        .select("deadline_at, review_policy")
        .eq("programme_code", input.programme)
        .maybeSingle();
      if (legacyErr || !legacySetting) {
        return {
          ok: false,
          error: `Unable to verify intake status for ${input.programme}; manuscript intake is currently closed.`,
        };
      }
      // For AICIC, if opens_at column is missing from DB, default to official opening date
      progSetting = {
        opens_at: input.programme === "AICIC" ? "2027-01-16T00:00:00+01:00" : null,
        deadline_at: legacySetting.deadline_at,
        review_policy: legacySetting.review_policy || null,
      };
    } else {
      return {
        ok: false,
        error: `Unable to verify intake status for ${input.programme}; manuscript intake is currently closed.`,
      };
    }
  } else if (!fullSetting) {
    return {
      ok: false,
      error: `Unable to verify intake status for ${input.programme}; manuscript intake is currently closed.`,
    };
  } else {
    progSetting = fullSetting;
  }

  if (!progSetting) {
    return {
      ok: false,
      error: `Unable to verify intake status for ${input.programme}; manuscript intake is currently closed.`,
    };
  }

  const intakeMode = resolveProgrammeIntakeMode(input.programme, progSetting.review_policy);
  if (intakeMode === "closed_draft") {
    return {
      ok: false,
      error: `Formal manuscript submissions for ${input.programme} are currently closed ahead of launch. You may prepare and save your draft in your workspace.`,
    };
  }

  const now = Date.now();
  const effectiveOpensAt =
    progSetting.opens_at ||
    (input.programme === "AICIC" && intakeMode === "scheduled" ? AICIC_OFFICIAL_OPENS_AT_ISO : null);
  if (effectiveOpensAt) {
    const openTime = new Date(effectiveOpensAt).getTime();
    if (Number.isNaN(openTime)) {
      return {
        ok: false,
        error: `Invalid intake opening date configuration for ${input.programme}; intake is currently unavailable.`,
      };
    }
    if (now < openTime) {
      return {
        ok: false,
        error: `Manuscript intake for ${input.programme} is not yet open (opens ${effectiveOpensAt}).`,
      };
    }
  }

  if (progSetting.deadline_at) {
    const deadlineTime = new Date(progSetting.deadline_at).getTime();
    if (Number.isNaN(deadlineTime)) {
      return {
        ok: false,
        error: `Invalid intake deadline configuration for ${input.programme}; intake is currently unavailable.`,
      };
    }
    if (now > deadlineTime) {
      return {
        ok: false,
        error: `Manuscript intake for ${input.programme} has closed (deadline was ${progSetting.deadline_at}).`,
      };
    }
  }

  // 2. Word count and category validation
  // Compute word count directly on abstract text
  const abstractWords = computeWordCount(input.abstract);
  if (abstractWords < 20) {
    return {
      ok: false,
      error: "Please provide a complete abstract (minimum 20 words).",
    };
  }

  // Strict null / undefined / NaN / non-finite / non-positive validation across all programmes
  if (
    input.wordCount === null ||
    input.wordCount === undefined ||
    typeof input.wordCount !== "number" ||
    Number.isNaN(input.wordCount) ||
    !Number.isFinite(input.wordCount) ||
    input.wordCount <= 0
  ) {
    return {
      ok: false,
      error: "Please provide a valid numeric declared word count.",
    };
  }

  let canonicalCategory = (input.category || "").trim();

  if (input.programme === "AICIC") {
    const matchedCategory = normalizeAicicCategory(input.category);
    if (!matchedCategory) {
      return {
        ok: false,
        error: `Unrecognised manuscript category for AICIC: "${input.category}". Official categories are: Full paper, Short paper, Extended abstract.`,
      };
    }
    canonicalCategory = matchedCategory;

    const wordLimit = getCategoryWordCountLimit("AICIC", canonicalCategory);
    // Enforce stated minimums as declared-count check for manuscript estimate
    if (wordLimit.min && input.wordCount < wordLimit.min) {
      return {
        ok: false,
        error: `Declared word count (${input.wordCount}) is below the official minimum limit for ${canonicalCategory} (${wordLimit.label}; source: ${wordLimit.source}).`,
      };
    }
    // Enforce stated maximums
    if (wordLimit.max && input.wordCount > wordLimit.max) {
      return {
        ok: false,
        error: `Declared word count (${input.wordCount}) exceeds the official maximum limit for ${canonicalCategory} (${wordLimit.label}; source: ${wordLimit.source}).`,
      };
    }
    // Extended abstract text limit (1,500 words) verified directly from abstract content
    if (canonicalCategory === "Extended abstract" && abstractWords > 1500) {
      return {
        ok: false,
        error: `Extended abstract text (${abstractWords} words) exceeds the official 1,500 word limit.`,
      };
    }
  } else {
    // AJIC: manuscript estimate minimum check
    if (input.wordCount < 100) {
      return {
        ok: false,
        error: "Please provide a valid estimated word count (minimum 100 words).",
      };
    }
  }

  const { data, error } = await supabase.rpc("create_submission", {
    p_programme: input.programme,
    p_track_id: input.trackId,
    p_category: canonicalCategory,
    p_title: input.title,
    p_abstract: input.abstract,
    p_keywords: input.keywords,
    p_word_count: input.wordCount,
    p_originality_declared: input.originalityDeclared,
    p_coauthors: input.coauthors,
    p_source_submission_id: input.sourceSubmissionId || null,
    p_funding_statement: input.fundingStatement || null,
    p_coi_declaration: input.coiDeclaration || null,
    p_ai_use_disclosure: input.aiUseDisclosure || null,
    p_related_publications_disclosed: Boolean(input.relatedPublicationsDisclosed),
    p_related_publications_note: input.relatedPublicationsNote || null,
    p_extension_explanation: input.extensionExplanation || null,
  });

  if (error || !data) {
    return {
      ok: false,
      error: friendlyWorkflowError(
        error?.message,
        "We could not complete your submission right now. Your details are still preserved—please try again or contact the Support Desk."
      ),
    };
  }

  const result = data as { id: string; reference: string };
  if (user.email) {
    const emailRes = await dispatchPortalEmail({
      to: user.email,
      programme: input.programme,
      templateKey: "submission_received",
      reference: result.reference,
      title: input.title,
    }).catch(() => ({ sent: false, error: "Email dispatch failed" }));

    if (emailRes.sent) {
      await supabase.rpc("record_outbox_delivery", {
        p_submission_id: result.id,
        p_template_key: "submission_received",
        p_status: "sent",
        p_failure_code: null,
      }).then(() => {}, () => {});
    } else if (!("skipped" in emailRes && emailRes.skipped)) {
      await supabase.rpc("record_outbox_delivery", {
        p_submission_id: result.id,
        p_template_key: "submission_received",
        p_status: "failed",
        p_failure_code: emailRes.error || "delivery_failed",
      }).then(() => {}, () => {});
    }
  }

  revalidatePortal(result.id);
  return { ok: true, data: result, message: `Submission ${result.reference} recorded.` };
}

export async function cancelUnattachedSubmissionAction(submissionId: string): Promise<void> {
  try {
    const supabase = await createClient();
    await supabase.rpc("cancel_unattached_submission", { p_submission_id: submissionId });
    revalidatePortal();
  } catch {
    // Best-effort cleanup
  }
}

export async function respondToInvitationAction(input: {
  assignmentId: string;
  response: "Accepted" | "Declined" | "Conflict";
  conflictNote?: string;
}): Promise<ActionResult<{ response: string; stage: string }>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("respond_to_reviewer_invitation", {
    p_assignment_id: input.assignmentId,
    p_response: input.response,
    p_conflict_note: input.conflictNote || null,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePortal();
  return { ok: true, data: data as { response: string; stage: string }, message: `Invitation ${input.response.toLowerCase()}.` };
}

export async function saveReviewDraftAction(input: {
  assignmentId: string;
  scores: Record<string, number>;
  authorComments: string;
  chairComments: string;
  recommendation: AcademicDecision;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_review_draft", {
    p_assignment_id: input.assignmentId,
    p_scores: input.scores,
    p_author_comments: input.authorComments,
    p_chair_comments: input.chairComments,
    p_recommendation: input.recommendation,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, message: "Review draft saved." };
}

export async function submitReviewAction(input: {
  assignmentId: string;
  submissionId: string;
  scores: Record<string, number>;
  authorComments: string;
  chairComments: string;
  recommendation: AcademicDecision;
}): Promise<ActionResult<{ review_id: string; stage: string }>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_review", {
    p_assignment_id: input.assignmentId,
    p_scores: input.scores,
    p_author_comments: input.authorComments,
    p_chair_comments: input.chairComments,
    p_recommendation: input.recommendation,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePortal(input.submissionId);
  return { ok: true, data: data as { review_id: string; stage: string }, message: "Structured review submitted." };
}

async function assertTrackChairScope(
  supabase: Awaited<ReturnType<typeof createClient>>,
  submissionId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const [{ data: sub }, { data: rolesData }] = await Promise.all([
    supabase.from("submissions").select("programme_code, track_id").eq("id", submissionId).maybeSingle(),
    supabase
      .from("programme_roles")
      .select("programme_code, role, track_id, suspended_at")
      .eq("user_id", user.id),
  ]);

  if (!sub) return { ok: false, error: "Submission not found or access denied." };
  const activeRoles = ((rolesData || []) as {
    programme_code: ProgrammeCode;
    role: PortalRole;
    track_id: string | null;
    suspended_at?: string | null;
  }[]).filter((r) => !r.suspended_at);

  // Programme-wide authorised staff for this submission's programme
  if (activeRoles.some((r) => r.role === "admin" && r.programme_code === sub.programme_code)) {
    return { ok: true };
  }
  if (sub.programme_code === "AJIC" && activeRoles.some((r) => r.role === "editor" && r.programme_code === "AJIC")) {
    return { ok: true };
  }
  if (sub.programme_code === "AICIC" && activeRoles.some((r) => r.role === "committee" && r.programme_code === "AICIC")) {
    return { ok: true };
  }

  // Track Chairs are strictly scoped to their assigned AICIC track(s)
  const chairTrackIds = activeRoles
    .filter((r) => r.role === "chair" && r.programme_code === "AICIC" && Boolean(r.track_id))
    .map((r) => r.track_id as string);

  if (sub.programme_code === "AICIC" && chairTrackIds.includes(sub.track_id)) {
    return { ok: true };
  }

  return { ok: false, error: "Access restricted: Track Chairs can only manage submissions within their assigned AICIC track." };
}

async function assertNoPendingSimilarityFlags(
  supabase: Awaited<ReturnType<typeof createClient>>,
  submissionId: string,
  actionLabel: string,
): Promise<ActionResult> {
  const { data: blockingFlags, error: flagErr } = await supabase
    .from("similarity_flags")
    .select("id, status")
    .eq("submission_id", submissionId)
    .in("status", ["Pending review", "Rejected as duplicate"]);

  if (flagErr) {
    return { ok: false, error: friendlyWorkflowError(flagErr.message, `Could not verify originality flags before ${actionLabel}.`) };
  }
  if (Array.isArray(blockingFlags) && blockingFlags.length > 0) {
    const pendingCount = blockingFlags.filter((f) => f.status === "Pending review").length;
    const rejectedCount = blockingFlags.filter((f) => f.status === "Rejected as duplicate").length;
    const detail = pendingCount > 0
      ? `${pendingCount} unresolved overlap flag(s) remain pending review`
      : `${rejectedCount} overlap flag(s) are marked Rejected as duplicate`;
    return {
      ok: false,
      error: `Cannot ${actionLabel} while ${detail}. Record an editorial disposition with explanation first.`,
    };
  }
  return { ok: true };
}

export async function recordScreeningAction(input: {
  submissionId: string;
  outcome: "Complete and in scope" | "Return for correction" | "Clarify scope with author";
  note: string;
}): Promise<ActionResult<string>> {
  const supabase = await createClient();
  const scopeCheck = await assertTrackChairScope(supabase, input.submissionId);
  if (!scopeCheck.ok) return scopeCheck;

  const cleanNote = (input.note || "").trim();
  if (input.outcome !== "Complete and in scope" && cleanNote.length < 5) {
    return { ok: false, error: "Feedback to the author (at least 5 characters) is required when returning or clarifying a submission." };
  }

  // Block advancing screening to peer review whenever unresolved or duplicate-rejected overlap flags exist
  if (input.outcome === "Complete and in scope") {
    const overlapCheck = await assertNoPendingSimilarityFlags(supabase, input.submissionId, "advance screening");
    if (!overlapCheck.ok) return overlapCheck;
  }

  const { data, error } = await supabase.rpc("record_screening", {
    p_submission_id: input.submissionId,
    p_outcome: input.outcome,
    p_note: cleanNote,
  });
  if (error) return { ok: false, error: friendlyWorkflowError(error.message, "Could not record screening outcome.") };
  revalidatePortal(input.submissionId);
  return { ok: true, data: String(data), message: `Screening recorded: ${input.outcome}.` };
}

export async function inviteReviewerAction(input: {
  submissionId: string;
  reviewerId: string;
  reviewerEmail?: string;
  programme: ProgrammeCode;
  reference: string;
  title: string;
  note: string;
  dueAt?: string;
}): Promise<ActionResult<string>> {
  const supabase = await createClient();
  const scopeCheck = await assertTrackChairScope(supabase, input.submissionId);
  if (!scopeCheck.ok) return scopeCheck;

  const { data, error } = await supabase.rpc("invite_reviewer", {
    p_submission_id: input.submissionId,
    p_reviewer_id: input.reviewerId,
    p_note: input.note || null,
    p_due_at: input.dueAt || null,
  });
  if (error) return { ok: false, error: friendlyWorkflowError(error.message, "Could not invite reviewer.") };

  if (input.reviewerEmail) {
    await dispatchPortalEmail({
      to: input.reviewerEmail,
      programme: input.programme,
      templateKey: "reviewer_invited",
      reference: input.reference,
      title: input.title,
    }).catch(() => {});
  }

  revalidatePortal(input.submissionId);
  return { ok: true, data: String(data), message: "Reviewer invitation recorded." };
}

export async function recordChairRecommendationAction(input: {
  submissionId: string;
  recommendation: AcademicDecision;
  rationale: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const scopeCheck = await assertTrackChairScope(supabase, input.submissionId);
  if (!scopeCheck.ok) return scopeCheck;

  const cleanRationale = (input.rationale || "").trim();
  if (cleanRationale.length < 10) {
    return { ok: false, error: "Reasoned rationale (at least 10 characters) is required for a Track Chair recommendation." };
  }

  if (input.recommendation !== "Reject") {
    const overlapCheck = await assertNoPendingSimilarityFlags(supabase, input.submissionId, "record a non-rejection chair recommendation");
    if (!overlapCheck.ok) return overlapCheck;
  }

  const { error } = await supabase.rpc("record_chair_recommendation", {
    p_submission_id: input.submissionId,
    p_recommendation: input.recommendation,
    p_rationale: cleanRationale,
  });
  if (error) return { ok: false, error: friendlyWorkflowError(error.message, "Could not record recommendation.") };
  revalidatePortal(input.submissionId);
  return { ok: true, message: "Track Chair recommendation recorded for committee review." };
}

export async function recordFinalDecisionAction(input: {
  submissionId: string;
  programme: ProgrammeCode;
  reference: string;
  title: string;
  authorEmail?: string;
  decision: AcademicDecision;
  message: string;
}): Promise<ActionResult<string>> {
  const supabase = await createClient();
  if (input.decision === "Accept") {
    const overlapCheck = await assertNoPendingSimilarityFlags(supabase, input.submissionId, "accept this submission");
    if (!overlapCheck.ok) return overlapCheck;
  }
  const { data, error } = await supabase.rpc("record_final_decision", {
    p_submission_id: input.submissionId,
    p_decision: input.decision,
    p_message: input.message,
  });
  if (error) return { ok: false, error: error.message };

  if (input.authorEmail) {
    await dispatchPortalEmail({
      to: input.authorEmail,
      programme: input.programme,
      templateKey: "decision_published",
      reference: input.reference,
      title: input.title,
      customMessage: input.message,
    }).catch(() => {});
  }

  revalidatePortal(input.submissionId);
  return { ok: true, data: String(data), message: `Decision recorded: ${input.decision}.` };
}

export async function submitAuthorFollowupAction(input: {
  submissionId: string;
  message: string;
  fileId?: string | null;
}): Promise<ActionResult<string>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_author_followup", {
    p_submission_id: input.submissionId,
    p_message: input.message,
    p_file_id: input.fileId || null,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePortal(input.submissionId);
  return { ok: true, data: String(data), message: "Follow-up submitted successfully." };
}

export async function inviteToAjicAction(input: {
  submissionId: string;
  note: string;
  authorEmail?: string;
  reference: string;
  title: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const scopeCheck = await assertTrackChairScope(supabase, input.submissionId);
  if (!scopeCheck.ok) return scopeCheck;

  const { error } = await supabase.rpc("invite_to_ajic", {
    p_submission_id: input.submissionId,
    p_note: input.note,
  });
  if (error) return { ok: false, error: error.message };

  if (input.authorEmail) {
    await dispatchPortalEmail({
      to: input.authorEmail,
      programme: "AJIC",
      templateKey: "ajic_invitation",
      reference: input.reference,
      title: input.title,
      customMessage: input.note,
    }).catch(() => {});
  }

  revalidatePortal(input.submissionId);
  return { ok: true, message: "Optional AJIC journal invitation recorded." };
}

export async function grantRoleAction(input: {
  targetUserId: string;
  programme: ProgrammeCode;
  role: PortalRole;
  trackId?: string | null;
}): Promise<ActionResult> {
  const supabase = await createClient();
  let resolvedTrackId = input.role === "chair" || input.role === "editor" ? input.trackId || null : null;
  if (resolvedTrackId && !/^[0-9a-f-]{36}$/i.test(resolvedTrackId)) {
    const { data: matchedTrack } = await supabase
      .from("tracks")
      .select("id")
      .eq("programme_code", input.programme)
      .eq("name", resolvedTrackId)
      .maybeSingle();
    resolvedTrackId = matchedTrack?.id || null;
  }
  const { error } = await supabase.rpc("grant_programme_role", {
    p_target_user_id: input.targetUserId,
    p_programme: input.programme,
    p_role: input.role,
    p_track_id: resolvedTrackId,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePortal();
  return { ok: true, message: `Granted ${input.role} role for ${input.programme}.` };
}

export async function toggleSuspendRoleAction(input: {
  roleId: string;
  suspend: boolean;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (user) {
    const { data: targetRole } = await (supabase as any)
      .from("programme_roles")
      .select("user_id, role, programme_code, suspended_at")
      .eq("id", input.roleId)
      .maybeSingle();

    if (targetRole) {
      const { data: callerAdmin } = await (supabase as any)
        .from("programme_roles")
        .select("id")
        .eq("programme_code", targetRole.programme_code)
        .eq("user_id", user.id)
        .eq("role", "admin")
        .is("suspended_at", null)
        .maybeSingle();

      if (!callerAdmin) {
        return { ok: false, error: `Administrator role for ${targetRole.programme_code} is required.` };
      }

      if (input.suspend) {
        if (targetRole.user_id === user.id && targetRole.role === "admin") {
          return { ok: false, error: "Administrators cannot suspend their own admin role." };
        }

        if (targetRole.role === "admin" && targetRole.suspended_at === null) {
          const { count } = await (supabase as any)
            .from("programme_roles")
            .select("id", { count: "exact", head: true })
            .eq("programme_code", targetRole.programme_code)
            .eq("role", "admin")
            .is("suspended_at", null);

          if (count !== null && count <= 1) {
            return { ok: false, error: `Cannot suspend the last active administrator for ${targetRole.programme_code}.` };
          }
        }
      }
    }
  }

  const { error } = await supabase.rpc("suspend_programme_role", {
    p_role_id: input.roleId,
    p_suspend: input.suspend,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePortal();
  return { ok: true, message: input.suspend ? "Role assignment suspended." : "Role assignment resumed." };
}

export async function inviteUserByEmailAction(input: {
  email: string;
  programme: ProgrammeCode;
  role: PortalRole;
  trackId?: string | null;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const email = input.email.trim().toLowerCase();
  if (!email || !email.includes("@")) {
    return { ok: false, error: "Please enter a valid email address." };
  }

  let resolvedTrackId = input.role === "chair" || input.role === "editor" ? input.trackId || null : null;
  if (resolvedTrackId && !/^[0-9a-f-]{36}$/i.test(resolvedTrackId)) {
    const { data: matchedTrack } = await supabase
      .from("tracks")
      .select("id")
      .eq("programme_code", input.programme)
      .eq("name", resolvedTrackId)
      .maybeSingle();
    resolvedTrackId = matchedTrack?.id || null;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("user_id, display_name")
    .eq("email", email)
    .maybeSingle();

  if (profile) {
    const { error } = await supabase.rpc("grant_programme_role", {
      p_target_user_id: profile.user_id,
      p_programme: input.programme,
      p_role: input.role,
      p_track_id: resolvedTrackId,
    });
    if (error) return { ok: false, error: error.message };
  }

  await dispatchPortalEmail({
    to: email,
    programme: input.programme,
    templateKey: input.role === "reviewer" ? "reviewer_invited" : "submission_received",
    customMessage: `You have been assigned the ${input.role} role for ${input.programme === "AICIC" ? "AICIC 2027" : "AJIC Journal"}. Sign in with this email to access your workspace.`,
  });

  revalidatePortal();
  return {
    ok: true,
    message: profile
      ? `Role granted to registered account ${email} and notification email sent.`
      : `Invitation sent to ${email}. When they create an account, their ${input.role} role will be linked.`,
  };
}

export async function revokeRoleAction(roleId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (user) {
    const { data: targetRole } = await (supabase as any)
      .from("programme_roles")
      .select("user_id, role, programme_code, suspended_at")
      .eq("id", roleId)
      .maybeSingle();

    if (targetRole) {
      const { data: callerAdmin } = await (supabase as any)
        .from("programme_roles")
        .select("id")
        .eq("programme_code", targetRole.programme_code)
        .eq("user_id", user.id)
        .eq("role", "admin")
        .is("suspended_at", null)
        .maybeSingle();

      if (!callerAdmin) {
        return { ok: false, error: `Administrator role for ${targetRole.programme_code} is required.` };
      }

      if (targetRole.user_id === user.id && targetRole.role === "admin") {
        return { ok: false, error: "Administrators cannot revoke their own admin role." };
      }

      if (targetRole.role === "admin" && targetRole.suspended_at === null) {
        const { count } = await (supabase as any)
          .from("programme_roles")
          .select("id", { count: "exact", head: true })
          .eq("programme_code", targetRole.programme_code)
          .eq("role", "admin")
          .is("suspended_at", null);

        if (count !== null && count <= 1) {
          return { ok: false, error: `Cannot revoke the last active administrator for ${targetRole.programme_code}.` };
        }
      }
    }
  }

  const { error } = await supabase.rpc("revoke_programme_role", { p_role_id: roleId });
  if (error) return { ok: false, error: error.message };
  revalidatePortal();
  return { ok: true, message: "Role assignment revoked." };
}

export async function upsertTrackAction(input: {
  programme: ProgrammeCode;
  name: string;
  active: boolean;
  trackId?: string | null;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("upsert_track", {
    p_programme: input.programme,
    p_name: input.name,
    p_active: input.active,
    p_track_id: input.trackId || null,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePortal();
  return { ok: true, message: `${input.programme} track saved.` };
}

export async function reorderTrackAction(input: {
  trackId: string;
  direction: "up" | "down";
}): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("reorder_track", {
    p_track_id: input.trackId,
    p_direction: input.direction,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePortal();
  return { ok: true, message: "Track priority updated." };
}

export async function updateProgrammeSettingsAction(input: {
  programme: ProgrammeCode;
  deadlineAt: string | null;
  categories: string[];
  reviewPolicy: ReviewPolicyConfig;
  notificationTemplates: Record<string, string>;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_programme_settings", {
    p_programme: input.programme,
    p_deadline_at: input.deadlineAt,
    p_categories: input.categories,
    p_review_policy: input.reviewPolicy,
    p_notification_templates: input.notificationTemplates,
  });
  if (error) return { ok: false, error: friendlyWorkflowError(error.message, "Could not save programme settings. Please try again.") };
  revalidatePortal();
  return { ok: true, message: `${input.programme} settings updated.` };
}

export async function respondSupportTicketAction(input: {
  ticketId: string;
  reference: string;
  requesterEmail: string;
  subject: string;
  status: "Open" | "In Progress" | "Resolved" | "Closed";
  adminResponse: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("respond_support_ticket", {
    p_ticket_id: input.ticketId,
    p_status: input.status,
    p_admin_response: input.adminResponse,
  });
  if (error) return { ok: false, error: error.message };

  if (input.requesterEmail && input.adminResponse.trim()) {
    await dispatchPortalEmail({
      to: input.requesterEmail,
      programme: "AICIC",
      templateKey: "decision_published",
      reference: input.reference,
      title: `Support Ticket Update: ${input.subject}`,
      customMessage: `Status: ${input.status}\n\nAdministrator response:\n${input.adminResponse.trim()}`,
    }).catch(() => {});
  }

  revalidatePath("/workspace/admin");
  return { ok: true, message: `Ticket ${input.reference} updated (${input.status}).` };
}

export async function grantFeeWaiverAction(input: {
  submissionId: string;
  reason: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("grant_fee_waiver", {
    p_submission_id: input.submissionId,
    p_reason: input.reason,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePortal(input.submissionId);
  return { ok: true, message: "Fee waiver recorded." };
}

export async function updateProgrammeFeeAction(input: {
  programme: ProgrammeCode;
  feeRequired: boolean;
  amountMajor: number;
  currency: "NGN" | "USD";
}): Promise<ActionResult> {
  if (input.programme === "AICIC") {
    return { ok: false, error: "AICIC 2027 conference fee amount is currently held pending formal approval." };
  }
  if (input.programme === "AJIC") {
    if (input.currency !== "USD" || Number(input.amountMajor) !== 150) {
      return { ok: false, error: "AJIC Article Processing Charge (APC) is fixed by policy at USD 150 (payable after acceptance only)." };
    }
  }
  if (input.feeRequired && input.amountMajor <= 0) {
    return { ok: false, error: "Fee amount must be greater than zero when payment is required." };
  }
  const supabase = await createClient();
  const amountKobo = Math.max(0, Math.round(input.amountMajor * 100));
  const { error } = await supabase.rpc("update_programme_fee", {
    p_programme: input.programme,
    p_fee_required: input.feeRequired,
    p_submission_fee_kobo: amountKobo,
    p_currency: input.currency,
  });
  if (error) return { ok: false, error: friendlyWorkflowError(error.message, "Could not save fee settings. Please try again.") };
  revalidatePortal();
  return { ok: true, message: `${input.programme} Paystack fee settings updated.` };
}

export async function runOriginalityCheckAction(submissionId: string): Promise<ActionResult<{ flags_found: number }>> {
  const supabase = await createClient();
  const scopeCheck = await assertTrackChairScope(supabase, submissionId);
  if (!scopeCheck.ok) return scopeCheck;

  const { data: sub } = await supabase
    .from("submissions")
    .select("reference, title")
    .eq("id", submissionId)
    .maybeSingle();

  const isTest = sub ? isTestSubmission(sub.reference, sub.title) : false;

  const { data, error } = await supabase.rpc("run_originality_check", {
    p_submission_id: submissionId,
  });
  if (error) return { ok: false, error: friendlyWorkflowError(error.message, "Could not run originality check.") };
  revalidatePortal(submissionId);
  const count = (data as { flags_found?: number } | null)?.flags_found ?? 0;
  return {
    ok: true,
    data: { flags_found: count },
    message: isTest
      ? `Originality check complete [Sandbox/Test]: ${count} flag(s) isolated from official Scopus metrics.`
      : count > 0
        ? `Originality check complete: ${count} overlap flag(s) identified.`
        : "Originality check complete: no overlaps detected.",
  };
}

export async function resolveSimilarityFlagAction(input: {
  flagId: string;
  submissionId: string;
  status: "Pending review" | "Cleared" | "Extension verified" | "Rejected as duplicate";
  editorialNote: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const scopeCheck = await assertTrackChairScope(supabase, input.submissionId);
  if (!scopeCheck.ok) return scopeCheck;

  const cleanNote = (input.editorialNote || "").trim();
  if (cleanNote.length < 10) {
    return { ok: false, error: "An editorial explanation of at least 10 characters is required to record an overlap disposition." };
  }

  const { error } = await supabase.rpc("resolve_similarity_flag", {
    p_flag_id: input.flagId,
    p_status: input.status,
    p_editorial_note: cleanNote,
  });
  if (error) return { ok: false, error: friendlyWorkflowError(error.message, "Could not record overlap disposition.") };
  revalidatePortal(input.submissionId);
  return { ok: true, message: `Overlap flag marked as "${input.status}".` };
}

export async function upsertProductionRecordAction(input: {
  submissionId: string;
  productionStage: string;
  finalFilesVerified: boolean;
  metadataVerified: boolean;
  duplicateGatePassed: boolean;
  volume?: string;
  issue?: string;
  articleIdentifier?: string;
  doi?: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  if (input.productionStage === "Ready to publish" || input.productionStage === "Published") {
    const overlapCheck = await assertNoPendingSimilarityFlags(supabase, input.submissionId, `mark production as ${input.productionStage}`);
    if (!overlapCheck.ok) return overlapCheck;
  }
  const { error } = await supabase.rpc("upsert_production_record", {
    p_submission_id: input.submissionId,
    p_production_stage: input.productionStage,
    p_final_files_verified: input.finalFilesVerified,
    p_metadata_verified: input.metadataVerified,
    p_duplicate_gate_passed: input.duplicateGatePassed,
    p_volume: input.volume || null,
    p_issue: input.issue || null,
    p_article_identifier: input.articleIdentifier || null,
    p_doi: input.doi || null,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePortal(input.submissionId);
  revalidatePath("/workspace/production");
  return { ok: true, message: `Production status updated (${input.productionStage}).` };
}

export async function createEditorialAppealAction(input: {
  programme: ProgrammeCode;
  submissionId?: string | null;
  recordType: "Appeal" | "Correction" | "Retraction";
  summary: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_editorial_appeal", {
    p_programme: input.programme,
    p_submission_id: input.submissionId || null,
    p_record_type: input.recordType,
    p_summary: input.summary,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePortal();
  return { ok: true, message: `${input.recordType} logged.` };
}

export async function resolveEditorialAppealAction(input: {
  appealId: string;
  status: "Open" | "Under review" | "Resolved" | "Closed";
  resolution: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("resolve_editorial_appeal", {
    p_appeal_id: input.appealId,
    p_status: input.status,
    p_resolution: input.resolution,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePortal();
  return { ok: true, message: `Record updated (${input.status}).` };
}

export async function retryOutboxNotificationAction(outboxId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const { data: row, error: fetchError } = await supabase
    .from("notification_outbox")
    .select("id, programme_code, submission_id, recipient, template_key")
    .eq("id", outboxId)
    .maybeSingle();

  if (fetchError || !row) {
    return { ok: false, error: "Outbox record not found or access denied." };
  }

  let reference: string | undefined;
  let title: string | undefined;
  if (row.submission_id) {
    const { data: sub } = await supabase
      .from("submissions")
      .select("reference, title")
      .eq("id", row.submission_id)
      .maybeSingle();
    if (sub) {
      reference = sub.reference;
      title = sub.title;
    }
  }

  const emailRes = await dispatchPortalEmail({
    to: row.recipient,
    programme: row.programme_code as ProgrammeCode,
    templateKey: row.template_key,
    reference,
    title,
  });

  if (emailRes.sent) {
    const { error: updErr } = await supabase.rpc("update_outbox_row_status", {
      p_outbox_id: outboxId,
      p_status: "sent",
      p_failure_code: null,
    });
    if (updErr) return { ok: false, error: updErr.message };
    revalidatePath("/workspace/admin");
    return { ok: true, message: `Email delivered to ${row.recipient} (status: sent).` };
  }

  const reason =
    emailRes.skipped
      ? "RESEND_API_KEY is not configured in environment variables."
      : emailRes.error || "Email delivery failed.";

  await supabase.rpc("update_outbox_row_status", {
    p_outbox_id: outboxId,
    p_status: "failed",
    p_failure_code: reason,
  }).then(() => {}, () => {});

  revalidatePath("/workspace/admin");
  return { ok: false, error: reason };
}

// ============================================================================
// A13 v8 Edition Management Actions (strictly via approved v8 RPCs)
// ============================================================================

function friendlyEditionError(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const lower = raw.toLowerCase();
  if (lower.includes("programme_editions_ajic_vol_issue_idx")) {
    return "An AJIC edition with this volume, issue number, and issue type already exists.";
  }
  if (lower.includes("programme_editions_aicic_year_idx")) {
    return "An AICIC proceedings edition for this publication year already exists.";
  }
  if (lower.includes("edition_items_submission_id_key")) {
    return "This manuscript is already bound to an edition.";
  }
  return friendlyWorkflowError(raw, fallback);
}

export async function createProgrammeEditionAction(input: {
  programme: ProgrammeCode;
  isSpecialIssue?: boolean;
  title: string;
  publicationYear: number;
  publicationMonth?: number | null;
  volumeNumber?: number | null;
  issueNumber?: number | null;
  digitalIsbn?: string | null;
  printIsbn?: string | null;
  conferenceDates?: string | null;
  conferenceFormat?: string | null;
}): Promise<ActionResult<{ editionId: string }>> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const title = input.title.trim();
  if (title.length < 5) return { ok: false, error: "Edition title must be at least 5 characters." };
  if (!Number.isInteger(input.publicationYear) || input.publicationYear < 2020 || input.publicationYear > 2040) {
    return { ok: false, error: "Valid publication year between 2020 and 2040 is required." };
  }

  const { kind, is_special_issue } = normalizeEditionKindAndSpecial(input.programme, Boolean(input.isSpecialIssue));
  const issueMonth = input.programme === "AJIC" ? monthNameFromNumber(input.publicationMonth) : null;

  if (input.programme === "AJIC") {
    if (!input.volumeNumber || input.volumeNumber <= 0) {
      return { ok: false, error: "AJIC editions require a positive volume number." };
    }
    if (!input.issueNumber || input.issueNumber <= 0) {
      return { ok: false, error: "AJIC editions require a positive issue number." };
    }
    if (!issueMonth || !input.publicationMonth) {
      return { ok: false, error: "AJIC editions require a valid publication month (1–12)." };
    }
    if (!is_special_issue && input.publicationMonth !== 4 && input.publicationMonth !== 10) {
      return { ok: false, error: "Standard AJIC issues must be published in April (4) or October (10)." };
    }
  }

  const { data, error } = await supabase.rpc("create_programme_edition", {
    p_programme: input.programme,
    p_kind: kind,
    p_title: title,
    p_publication_year: input.publicationYear,
    p_publication_month: input.programme === "AJIC" ? input.publicationMonth ?? null : null,
    p_volume_number: input.programme === "AJIC" ? input.volumeNumber ?? null : null,
    p_issue_number: input.programme === "AJIC" ? input.issueNumber ?? null : null,
    p_issue_month: issueMonth,
    p_is_special_issue: is_special_issue,
    p_digital_isbn: input.programme === "AICIC" ? (input.digitalIsbn?.trim() || null) : null,
    p_print_isbn: input.programme === "AICIC" ? (input.printIsbn?.trim() || null) : null,
    p_conference_dates: input.programme === "AICIC" ? (input.conferenceDates?.trim() || null) : null,
    p_conference_format: input.programme === "AICIC" ? (input.conferenceFormat?.trim() || null) : null,
  });

  if (error) return { ok: false, error: friendlyEditionError(error.message, "Could not create edition.") };
  revalidatePortal();
  return { ok: true, data: { editionId: String(data) }, message: `Edition created: ${title}.` };
}

export async function updateEditionMetadataAction(input: {
  editionId: string;
  programme: ProgrammeCode;
  title?: string | null;
  publicationYear?: number | null;
  publicationMonth?: number | null;
  volumeNumber?: number | null;
  issueNumber?: number | null;
  isSpecialIssue?: boolean | null;
  digitalIsbn?: string | null;
  printIsbn?: string | null;
  conferenceDates?: string | null;
  conferenceFormat?: string | null;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const cleanTitle = input.title?.trim() || null;
  if (cleanTitle !== null && cleanTitle.length < 5) {
    return { ok: false, error: "Edition title must be at least 5 characters." };
  }

  const issueMonth =
    input.programme === "AJIC" && input.publicationMonth
      ? monthNameFromNumber(input.publicationMonth)
      : null;

  const { error } = await supabase.rpc("update_edition_metadata", {
    p_edition_id: input.editionId,
    p_title: cleanTitle,
    p_publication_year: input.publicationYear ?? null,
    p_publication_month: input.programme === "AJIC" ? input.publicationMonth ?? null : null,
    p_volume_number: input.programme === "AJIC" ? input.volumeNumber ?? null : null,
    p_issue_number: input.programme === "AJIC" ? input.issueNumber ?? null : null,
    p_issue_month: issueMonth,
    p_is_special_issue: input.programme === "AJIC" ? input.isSpecialIssue ?? null : false,
    p_digital_isbn: input.programme === "AICIC" ? (input.digitalIsbn?.trim() || null) : null,
    p_print_isbn: input.programme === "AICIC" ? (input.printIsbn?.trim() || null) : null,
    p_conference_dates: input.programme === "AICIC" ? (input.conferenceDates?.trim() || null) : null,
    p_conference_format: input.programme === "AICIC" ? (input.conferenceFormat?.trim() || null) : null,
  });

  if (error) return { ok: false, error: friendlyEditionError(error.message, "Could not update edition metadata.") };
  revalidatePortal();
  return { ok: true, message: "Edition metadata updated." };
}

export async function bindSubmissionToEditionAction(input: {
  editionId: string;
  submissionId: string;
  pageRange?: string | null;
  doi?: string | null;
}): Promise<ActionResult<{ itemId: string }>> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const cleanDoi = input.doi?.trim() || null;
  if (cleanDoi && !isValidDoi(cleanDoi)) {
    return { ok: false, error: "Invalid DOI format. Expected format: 10.xxxx/..." };
  }

  const { data, error } = await supabase.rpc("bind_submission_to_edition", {
    p_edition_id: input.editionId,
    p_submission_id: input.submissionId,
    p_page_range: input.pageRange?.trim() || null,
    p_doi: cleanDoi,
  });

  if (error) return { ok: false, error: friendlyEditionError(error.message, "Could not bind submission to edition.") };
  revalidatePortal(input.submissionId);
  return { ok: true, data: { itemId: String(data) }, message: "Submission bound to edition." };
}

export async function unbindSubmissionFromEditionAction(input: {
  editionId: string;
  submissionId: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const { error } = await supabase.rpc("unbind_submission_from_edition", {
    p_edition_id: input.editionId,
    p_submission_id: input.submissionId,
  });

  if (error) return { ok: false, error: friendlyEditionError(error.message, "Could not unbind submission.") };
  revalidatePortal(input.submissionId);
  return { ok: true, message: "Submission unbound and item order recompacted." };
}

export async function swapEditionItemOrderAction(input: {
  editionId: string;
  itemId: string;
  direction: "up" | "down";
}): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const { error } = await supabase.rpc("swap_edition_item_order", {
    p_edition_id: input.editionId,
    p_item_a_id: input.itemId,
    p_direction: input.direction,
  });

  if (error) return { ok: false, error: friendlyEditionError(error.message, "Could not reorder item.") };
  revalidatePortal();
  return { ok: true, message: "Edition item order updated." };
}

export async function updateEditionItemMetadataAction(input: {
  itemId: string;
  articleNumber?: string | null;
  pageRange?: string | null;
  doi?: string | null;
  updateDoi?: boolean;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const cleanDoi = input.doi?.trim() || null;
  if (input.updateDoi && cleanDoi && !isValidDoi(cleanDoi)) {
    return { ok: false, error: "Invalid DOI format. Expected format: 10.xxxx/..." };
  }

  const { error } = await supabase.rpc("update_edition_item_metadata", {
    p_item_id: input.itemId,
    p_article_number: input.articleNumber?.trim() || null,
    p_page_range: input.pageRange?.trim() || null,
    p_doi: cleanDoi,
    p_update_doi: Boolean(input.updateDoi),
  });

  if (error) return { ok: false, error: friendlyEditionError(error.message, "Could not update item metadata.") };
  revalidatePortal();
  return { ok: true, message: "Edition item metadata updated." };
}

export async function transitionEditionStatusAction(input: {
  editionId: string;
  targetStatus: EditionStatus;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const { error } = await supabase.rpc("transition_edition_status", {
    p_edition_id: input.editionId,
    p_target_status: input.targetStatus,
  });

  if (error) return { ok: false, error: friendlyEditionError(error.message, "Could not transition edition status.") };
  revalidatePortal();
  return { ok: true, message: `Edition status updated to ${input.targetStatus.replace("_", " ")}.` };
}

export async function adminOverrideEditionAction(input: {
  editionId: string;
  action: "update_metadata" | "emergency_unbind" | "reopen_to_in_production";
  params?: Record<string, unknown>;
  reason: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 10) {
    return { ok: false, error: "Detailed justification reason (at least 10 characters) is required for administrative override." };
  }

  const { error } = await supabase.rpc("admin_override_edition_action", {
    p_edition_id: input.editionId,
    p_action: input.action,
    p_params: input.params ?? {},
    p_reason: cleanReason,
  });

  if (error) return { ok: false, error: friendlyEditionError(error.message, "Could not complete administrative override.") };
  revalidatePortal();
  return { ok: true, message: "Administrative override completed and logged to audit trail." };
}
