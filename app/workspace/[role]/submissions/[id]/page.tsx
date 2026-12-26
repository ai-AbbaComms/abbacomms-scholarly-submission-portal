import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "../../../../../lib/supabase/server";
import { AppShell } from "../../../../components/AppShell";
import { CopyReferenceButton } from "../../../../components/CopyReferenceButton";
import { PaymentCard, type PaymentRecord } from "../../../PaymentCard";
import { OriginalityPanel, type SimilarityFlagRow } from "../../../OriginalityPanel";
import { ProductionPanel, type ProductionRecordRow } from "../../../ProductionPanel";
import {
  AjicInvitationBanner,
  AuthorFollowupPanel,
  ReviewerReviewForm,
  StaffWorkflowPanels,
} from "../../../SubmissionDetailActions";
import {
  authorProgressSteps,
  DEFAULT_CRITERIA,
  formatBytes,
  formatWatDateTime,
  stageTone,
  type AcademicDecision,
  type AuthorResponseRow,
  type DecisionRow,
  type PortalRole,
  type ProgrammeCode,
  type ReviewerAssignmentRow,
  type ReviewerDirectoryItem,
  type ReviewChairNoteRow,
  type ReviewRow,
  type SubmissionAuthorRow,
  type SubmissionFileRow,
  type SubmissionRow,
} from "../../../../../lib/portal-types";

export const dynamic = "force-dynamic";

const ROLE_TITLE_LABELS: Record<string, string> = {
  author: "Author Workspace",
  reviewer: "Reviewer Workspace",
  chair: "Track Chair Workspace",
  editor: "Journal Editor Workspace",
  committee: "Scientific Committee Workspace",
  production: "Production Desk",
  admin: "Administration",
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ role: string }>;
}): Promise<Metadata> {
  const { role } = await params;
  const label = ROLE_TITLE_LABELS[role] || "Workspace";
  return {
    title: `Submission Detail — ${label}`,
    description: `Inspect manuscript metadata, peer-review status, and authorised workflow actions in ${label}.`,
  };
}

const VALID_ROLES = new Set<PortalRole>(["author", "reviewer", "chair", "editor", "committee", "production", "admin"]);

export default async function SubmissionDetailPage({
  params,
}: {
  params: Promise<{ role: string; id: string }>;
}) {
  const { role: rawRole, id } = await params;
  if (!VALID_ROLES.has(rawRole as PortalRole) || !/^[0-9a-f-]{36}$/i.test(id)) {
    notFound();
  }
  const role = rawRole as PortalRole;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect(`/auth/sign-in?next=${encodeURIComponent(`/workspace/${role}/submissions/${id}`)}`);
  }

  const [{ data: submissionData }, { data: allRoles }, { data: profile }] = await Promise.all([
    supabase.from("submissions").select("*").eq("id", id).maybeSingle(),
    supabase.from("programme_roles").select("programme_code, role, track_id, suspended_at").eq("user_id", user.id),
    supabase.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
  ]);

  if (!submissionData) notFound();
  const submission = submissionData as SubmissionRow;
  const userRoles = ((allRoles || []) as {
    programme_code: ProgrammeCode;
    role: PortalRole;
    track_id: string | null;
    suspended_at?: string | null;
  }[]).filter((r) => !r.suspended_at);
  const availableRoles = Array.from(new Set(userRoles.map((r) => r.role)));
  if (!availableRoles.includes(role)) redirect("/account");

  // Enforce strict server-side programme & Track Chair track scoping
  if (role === "chair") {
    const chairTrackIds = userRoles
      .filter((r) => r.role === "chair" && r.programme_code === "AICIC" && Boolean(r.track_id))
      .map((r) => r.track_id as string);
    if (submission.programme_code !== "AICIC" || !chairTrackIds.includes(submission.track_id)) {
      notFound();
    }
  } else if (role === "editor" && submission.programme_code !== "AJIC") {
    notFound();
  } else if (role === "committee" && submission.programme_code !== "AICIC") {
    notFound();
  }

  const displayName = profile?.display_name?.trim() || user.email?.split("@")[0] || "Researcher";
  const isStaff = ["chair", "editor", "committee", "production", "admin"].includes(role);

  const [
    { data: trackRow },
    { data: filesData },
    { data: authorsData },
    { data: assignmentsData },
    { data: decisionsData },
    { data: responsesData },
    { data: settingsRow },
    { data: paymentsData },
    { data: similarityFlagsData },
    { data: productionRow },
    { data: relatedRow },
  ] = await Promise.all([
    supabase.from("tracks").select("name").eq("id", submission.track_id).maybeSingle(),
    supabase.from("submission_files").select("*").eq("submission_id", id).order("created_at", { ascending: false }),
    role !== "reviewer"
      ? supabase.from("submission_authors").select("*").eq("submission_id", id).order("author_order", { ascending: true })
      : Promise.resolve({ data: [] }),
    supabase.from("reviewer_assignments").select("*").eq("submission_id", id).order("invited_at", { ascending: false }),
    supabase.from("decisions").select("*").eq("submission_id", id).order("recorded_at", { ascending: false }),
    supabase.from("author_responses").select("*").eq("submission_id", id).order("created_at", { ascending: false }),
    supabase.from("programme_settings").select("review_policy, fee_required, submission_fee_kobo, currency").eq("programme_code", submission.programme_code).maybeSingle(),
    role === "author" || role === "admin"
      ? supabase.from("payments").select("id, reference, amount_kobo, currency, status, channel, waiver_reason, paid_at").eq("submission_id", id).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    isStaff
      ? supabase.from("similarity_flags").select("*").eq("submission_id", id).order("similarity_score", { ascending: false })
      : Promise.resolve({ data: [] }),
    ["Accepted", "Final files received"].includes(submission.stage)
      ? supabase.from("production_records").select("*").eq("submission_id", id).maybeSingle()
      : Promise.resolve({ data: null }),
    submission.source_submission_id && role !== "reviewer"
      ? supabase.from("submissions").select("id, reference, programme_code, title").eq("id", submission.source_submission_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const files = (filesData || []) as SubmissionFileRow[];
  const authors = (authorsData || []) as SubmissionAuthorRow[];
  const assignments = (assignmentsData || []) as ReviewerAssignmentRow[];
  const decisions = (decisionsData || []) as DecisionRow[];
  const responses = (responsesData || []) as AuthorResponseRow[];
  const payments = (paymentsData || []) as PaymentRecord[];
  const similarityFlags = (similarityFlagsData || []) as SimilarityFlagRow[];
  const productionRecord = (productionRow as ProductionRecordRow) || null;
  const relatedRecord = relatedRow as { id: string; reference: string; programme_code: string; title: string } | null;
  const feeRequired = Boolean((settingsRow as { fee_required?: boolean } | null)?.fee_required);
  const feeKobo = Number((settingsRow as { submission_fee_kobo?: number } | null)?.submission_fee_kobo || 0);
  const feeCurrency = String((settingsRow as { currency?: string } | null)?.currency || "NGN");
  const criteria: string[] =
    (settingsRow?.review_policy as { criteria?: string[] } | null)?.criteria || DEFAULT_CRITERIA;

  const assignmentIds = assignments.map((a) => a.id);
  let reviews: ReviewRow[] = [];
  let chairNotes: ReviewChairNoteRow[] = [];

  if (assignmentIds.length) {
    const { data: revData } = await supabase
      .from("reviews")
      .select("*")
      .in("assignment_id", assignmentIds)
      .order("submitted_at", { ascending: false });
    reviews = (revData || []) as ReviewRow[];

    if (isStaff && reviews.length) {
      const { data: notesData } = await supabase
        .from("review_chair_notes")
        .select("review_id, chair_comments, updated_at")
        .in("review_id", reviews.map((r) => r.id));
      chairNotes = (notesData || []) as ReviewChairNoteRow[];
    }
  } else if (role === "author" && submission.final_decision) {
    const { data: revData } = await supabase.from("reviews").select("*").order("submitted_at", { ascending: false });
    reviews = (revData || []) as ReviewRow[];
  }

  let reviewerDirectory: ReviewerDirectoryItem[] = [];
  if (isStaff) {
    const { data: dirData } = await supabase.rpc("list_programme_reviewers", {
      p_programme: submission.programme_code,
    });
    reviewerDirectory = (dirData as ReviewerDirectoryItem[]) || [];
  }
  const reviewerNameMap = new Map(reviewerDirectory.map((r) => [r.user_id, r.display_name]));

  const myCurrentAssignment =
    role === "reviewer"
      ? assignments.find(
          (a) => a.reviewer_id === user.id && a.round === submission.current_round && a.response === "Accepted"
        )
      : undefined;
  const mySubmittedCurrentReview = myCurrentAssignment
    ? reviews.find((r) => r.assignment_id === myCurrentAssignment.id)
    : undefined;

  type ReviewDraftData = {
    scores: Record<string, number>;
    author_comments: string;
    chair_comments: string;
    recommendation: AcademicDecision | null;
  };
  let myDraft: ReviewDraftData | null = null;
  if (myCurrentAssignment && !mySubmittedCurrentReview) {
    const { data: draftRow } = await supabase
      .from("review_drafts")
      .select("scores, author_comments, chair_comments, recommendation")
      .eq("assignment_id", myCurrentAssignment.id)
      .maybeSingle();
    if (draftRow) myDraft = draftRow as ReviewDraftData;
  }

  const currentRoundAssignments = assignments.filter((a) => a.round === submission.current_round);
  const currentRoundAssignmentIds = new Set(currentRoundAssignments.map((a) => a.id));
  const currentRoundReviews = reviews.filter((r) => currentRoundAssignmentIds.has(r.assignment_id));
  const hasDisagreement = new Set(currentRoundReviews.map((r) => r.recommendation)).size > 1;
  const correspondingAuthorEmail = authors.find((a) => a.is_corresponding)?.email || authors[0]?.email;

  return (
    <AppShell
      activeRole={role}
      availableRoles={availableRoles}
      activeSection={role === "author" || role === "admin" ? "submissions" : role === "reviewer" ? "assigned" : "queue"}
      pageTitle={submission.reference}
      breadcrumb={`${role.toUpperCase()} / ${submission.programme_code} / Round ${submission.current_round}`}
      userName={displayName}
      userEmail={user.email || ""}
      headerAction={<Link href={`/workspace/${role}`} className="button outline">← Back to list</Link>}
    >
      <div className="editorial-layout">
        <div className="editorial-main">
          <section className="app-card detail-hero">
            <div className="detail-badges">
              <span className={`status-pill ${stageTone(submission.stage)}`}>{submission.stage}</span>
              <span className={`programme-tag ${submission.programme_code.toLowerCase()}`}>{submission.programme_code}</span>
              <span className="detail-meta-pill">{submission.category}</span>
            </div>
            <h1>{submission.title}</h1>

            {role === "author" && (
              <div className="author-stepper">
                <ol>
                  {authorProgressSteps(submission.stage).map((step) => (
                    <li key={step.label} className={step.state}>
                      <span className="step-dot" aria-hidden="true" />
                      <strong>{step.label}</strong>
                      <small>{step.state === "done" ? "Complete" : step.state === "current" ? "Current" : "Upcoming"}</small>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            <div className="detail-section">
              <h3>Abstract</h3>
              <p className="detail-abstract">{submission.abstract}</p>
              {submission.keywords && <p className="muted-note"><strong>Keywords:</strong> {submission.keywords}</p>}
            </div>

            {submission.screening_note && role !== "reviewer" && (
              <div className="callout-box">
                <strong>Screening note</strong>
                <p>{submission.screening_note}</p>
              </div>
            )}

            {submission.decision_message && role !== "reviewer" && (
              <div className="callout-box highlight">
                <strong>
                  {submission.final_decision ? `Formal decision: ${submission.final_decision}` : submission.stage}
                </strong>
                <p>{submission.decision_message}</p>
              </div>
            )}
          </section>

          {(role === "author" || role === "admin") && (
            <PaymentCard
              role={role}
              submissionId={submission.id}
              feeRequired={feeRequired}
              feeKobo={feeKobo}
              currency={feeCurrency}
              payments={payments}
            />
          )}

          <section className="app-card">
            <div className="app-card-head">
              <div>
                <h2>Manuscript files ({files.length})</h2>
                <p>Private downloads generated via short-lived signed URLs.</p>
              </div>
            </div>
            {files.length ? (
              <div className="file-list">
                {files.map((f) => (
                  <div className="file-row" key={f.id}>
                    <div>
                      <strong>{f.original_name}</strong>
                      <small>
                        Round {f.round} · {f.file_kind} · {formatBytes(f.size_bytes)} · Uploaded {formatWatDateTime(f.created_at)}
                      </small>
                    </div>
                    <a href={`/api/files/${f.id}/download`} className="button outline">
                      Download ↓
                    </a>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted-note">No files uploaded for this submission yet.</p>
            )}
          </section>

          {role === "author" && (
            <>
              <AjicInvitationBanner
                submissionId={submission.id}
                status={submission.ajic_invitation_status}
                note={submission.ajic_invitation_note}
              />
              <AuthorFollowupPanel submissionId={submission.id} stage={submission.stage} />
            </>
          )}

          {role === "reviewer" && myCurrentAssignment && !mySubmittedCurrentReview && submission.stage === "In review" && (
            <ReviewerReviewForm
              assignmentId={myCurrentAssignment.id}
              submissionId={submission.id}
              criteria={criteria}
              initialDraft={myDraft}
            />
          )}

          {["Accepted", "Final files received"].includes(submission.stage) &&
            ["production", "editor", "committee", "admin"].includes(role) && (
              <ProductionPanel
                submission={submission}
                authors={authors}
                record={productionRecord}
              />
            )}

          {isStaff && (
            <OriginalityPanel
              role={role}
              submissionId={submission.id}
              flags={similarityFlags}
              disclosures={submission as unknown as {
                funding_statement?: string | null;
                coi_declaration?: string | null;
                ai_use_disclosure?: string | null;
                related_publications_disclosed?: boolean;
                related_publications_note?: string | null;
                extension_explanation?: string | null;
              }}
            />
          )}

          {isStaff && (
            <StaffWorkflowPanels
              role={role}
              submission={submission}
              reviewers={reviewerDirectory}
              assignedReviewerIds={currentRoundAssignments
                .filter((a) => ["Invited", "Accepted"].includes(a.response))
                .map((a) => a.reviewer_id)}
              hasDisagreement={hasDisagreement}
              unresolvedFlagCount={similarityFlags.filter((f) => f.status === "Pending review").length}
              correspondingAuthorEmail={correspondingAuthorEmail}
            />
          )}

          {isStaff && assignments.length > 0 && (
            <section className="app-card">
              <div className="app-card-head">
                <div>
                  <h2>Reviewer invitations ({assignments.length})</h2>
                </div>
              </div>
              <div className="live-table-wrap desktop-table-only">
                <table className="live-table">
                  <thead>
                    <tr>
                      <th>Reviewer</th>
                      <th>Round</th>
                      <th>Status</th>
                      <th>Due date</th>
                      <th>Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {assignments.map((a) => {
                      const hasRev = reviews.some((r) => r.assignment_id === a.id);
                      return (
                        <tr key={a.id}>
                          <td><strong>{reviewerNameMap.get(a.reviewer_id) || "Assigned reviewer"}</strong></td>
                          <td className="num-cell">R{a.round}</td>
                          <td>
                            <span className={`status-pill ${hasRev ? "green" : stageTone(a.response)}`}>
                              {hasRev ? "Review submitted" : a.response}
                            </span>
                          </td>
                          <td className="num-cell">{formatWatDateTime(a.due_at)}</td>
                          <td><small>{a.conflict_note || a.invitation_note || "—"}</small></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mobile-card-list" role="list" aria-label="Reviewer invitations">
                {assignments.map((a) => {
                  const hasRev = reviews.some((r) => r.assignment_id === a.id);
                  const note = a.conflict_note || a.invitation_note;
                  return (
                    <article key={a.id} className="mobile-data-card" role="listitem">
                      <div className="mobile-card-top">
                        <strong className="mobile-data-title">{reviewerNameMap.get(a.reviewer_id) || "Assigned reviewer"}</strong>
                        <span className="detail-meta-pill num-cell">R{a.round}</span>
                      </div>
                      <div className="mobile-card-foot">
                        <span className={`status-pill ${hasRev ? "green" : stageTone(a.response)}`}>
                          {hasRev ? "Review submitted" : a.response}
                        </span>
                        <span className="mobile-card-date num-cell">Due {formatWatDateTime(a.due_at)}</span>
                      </div>
                      {note && <p className="mobile-data-detail">{note}</p>}
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {reviews.length > 0 && (
            <section className="app-card">
              <div className="app-card-head">
                <div>
                  <h2>{role === "author" ? "Reviewer feedback" : role === "reviewer" ? "Your submitted review" : "Review reports"}</h2>
                </div>
              </div>
              <div className="review-cards">
                {reviews.map((r, idx) => {
                  const assignment = assignments.find((a) => a.id === r.assignment_id);
                  const chairNote = chairNotes.find((n) => n.review_id === r.id);
                  return (
                    <article className="review-card" key={r.id}>
                      <div className="review-card-head">
                        <strong>
                          {isStaff && assignment
                            ? `${reviewerNameMap.get(assignment.reviewer_id) || `Reviewer ${idx + 1}`} · Round ${assignment.round}`
                            : `Reviewer ${idx + 1}`}
                        </strong>
                        <span className={`status-pill ${stageTone(r.recommendation)}`}>{r.recommendation}</span>
                      </div>
                      <div className="review-scores-row">
                        {Object.entries(r.scores || {}).map(([k, v]) => (
                          <span key={k} className="score-chip">{k}: <strong>{v}/5</strong></span>
                        ))}
                      </div>
                      <p>{r.author_comments}</p>
                      {isStaff && chairNote?.chair_comments && (
                        <div className="chair-note-box">
                          <strong>Confidential editorial comment:</strong>
                          <p>{chairNote.chair_comments}</p>
                        </div>
                      )}
                      <small className="muted-note">Submitted {formatWatDateTime(r.submitted_at)}</small>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {(decisions.length > 0 || responses.length > 0) && role !== "reviewer" && (
            <section className="app-card">
              <div className="app-card-head">
                <div>
                  <h2>Decision &amp; revision history</h2>
                </div>
              </div>
              <div className="history-stack">
                {decisions.map((d) => (
                  <div className="callout-box" key={d.id}>
                    <strong>Round {d.round} Decision · {d.decision}</strong>
                    <p>{d.message_to_author}</p>
                    <small className="muted-note">Recorded {formatWatDateTime(d.recorded_at)}</small>
                  </div>
                ))}
                {responses.map((res) => (
                  <div className="callout-box" key={res.id}>
                    <strong>Round {res.round} Author {res.kind}</strong>
                    <p>{res.message}</p>
                    <small className="muted-note">Submitted {formatWatDateTime(res.created_at)}</small>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        <aside className="editorial-rail" aria-label="Manuscript metadata">
          <section className="app-card meta-rail-card">
            <div className="meta-rail-head">
              <span>MANUSCRIPT RECORD</span>
              <CopyReferenceButton reference={submission.reference} />
            </div>
            <div className="meta-rail-ref">{submission.reference}</div>
            {role !== "reviewer" && (
              <Link
                href={`/workspace/${role}/submissions/${submission.id}/receipt`}
                className="button outline"
                style={{ width: "100%", marginBottom: 14 }}
              >
                Download official receipt ↓
              </Link>
            )}

            <dl className="meta-rail-dl">
              <div><dt>Status</dt><dd><span className={`status-pill ${stageTone(submission.stage)}`}>{submission.stage}</span></dd></div>
              <div><dt>Programme</dt><dd>{submission.programme_code === "AICIC" ? "AICIC 2027 Conference" : "AJIC Journal"}</dd></div>
              {trackRow?.name && <div><dt>{submission.programme_code === "AICIC" ? "Track" : "Subject area"}</dt><dd>{trackRow.name}</dd></div>}
              <div><dt>Category</dt><dd>{submission.category}</dd></div>
              <div><dt>Review round</dt><dd>Round {submission.current_round}</dd></div>
              {submission.word_count && <div><dt>Word count</dt><dd>~{submission.word_count.toLocaleString()} words</dd></div>}
              <div><dt>Submitted</dt><dd>{formatWatDateTime(submission.submitted_at)}</dd></div>
              <div><dt>Last updated</dt><dd>{formatWatDateTime(submission.updated_at)}</dd></div>
              {relatedRecord && (
                <div>
                  <dt>Related {relatedRecord.programme_code} record</dt>
                  <dd>
                    <Link href={`/workspace/${role}/submissions/${relatedRecord.id}`} className="account-text-link">
                      {relatedRecord.reference} ↗
                    </Link>
                  </dd>
                </div>
              )}
            </dl>

            {role !== "reviewer" && authors.length > 0 && (
              <div className="meta-rail-authors">
                <h3>Authors ({authors.length})</h3>
                <ul>
                  {authors.map((a) => (
                    <li key={a.author_order}>
                      <strong>{a.display_name}</strong>
                      {a.is_corresponding && <span className="badge">Corresponding</span>}
                      {a.affiliation && <small>{a.affiliation}</small>}
                      {a.email && <small>{a.email}</small>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </aside>
      </div>
    </AppShell>
  );
}
