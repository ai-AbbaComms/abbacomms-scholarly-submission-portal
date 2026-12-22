import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Header, Footer } from "../../../../chrome";
import { createClient } from "../../../../../lib/supabase/server";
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
  type ReviewerAssignmentRow,
  type ReviewerDirectoryItem,
  type ReviewChairNoteRow,
  type ReviewRow,
  type SubmissionAuthorRow,
  type SubmissionFileRow,
  type SubmissionRow,
} from "../../../../../lib/portal-types";

export const dynamic = "force-dynamic";

const VALID_ROLES = new Set<PortalRole>(["author", "reviewer", "chair", "editor", "admin"]);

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

  const { data: submissionData } = await supabase
    .from("submissions")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!submissionData) notFound();
  const submission = submissionData as SubmissionRow;

  const isStaff = ["chair", "editor", "admin"].includes(role);

  const [
    { data: trackRow },
    { data: filesData },
    { data: authorsData },
    { data: assignmentsData },
    { data: decisionsData },
    { data: responsesData },
    { data: settingsRow },
  ] = await Promise.all([
    supabase.from("tracks").select("name").eq("id", submission.track_id).maybeSingle(),
    supabase.from("submission_files").select("*").eq("submission_id", id).order("created_at", { ascending: false }),
    role !== "reviewer"
      ? supabase.from("submission_authors").select("*").eq("submission_id", id).order("author_order", { ascending: true })
      : Promise.resolve({ data: [] }),
    supabase.from("reviewer_assignments").select("*").eq("submission_id", id).order("invited_at", { ascending: false }),
    supabase.from("decisions").select("*").eq("submission_id", id).order("recorded_at", { ascending: false }),
    supabase.from("author_responses").select("*").eq("submission_id", id).order("created_at", { ascending: false }),
    supabase.from("programme_settings").select("review_policy").eq("programme_code", submission.programme_code).maybeSingle(),
  ]);

  const files = (filesData || []) as SubmissionFileRow[];
  const authors = (authorsData || []) as SubmissionAuthorRow[];
  const assignments = (assignmentsData || []) as ReviewerAssignmentRow[];
  const decisions = (decisionsData || []) as DecisionRow[];
  const responses = (responsesData || []) as AuthorResponseRow[];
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
    // Author can read reviews after decision via RLS even though they don't select reviewer_assignments
    const { data: revData } = await supabase.from("reviews").select("*").order("submitted_at", { ascending: false });
    reviews = (revData || []) as ReviewRow[];
  }

  // Staff: load eligible reviewers directory + display names
  let reviewerDirectory: ReviewerDirectoryItem[] = [];
  if (isStaff) {
    const { data: dirData } = await supabase.rpc("list_programme_reviewers", {
      p_programme: submission.programme_code,
    });
    reviewerDirectory = (dirData as ReviewerDirectoryItem[]) || [];
  }
  const reviewerNameMap = new Map(reviewerDirectory.map((r) => [r.user_id, r.display_name]));

  // Reviewer: check active assignment & draft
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
    <>
      <Header initialUserEmail={user.email} />
      <main className="live-workspace detail-page">
        <div className="live-workspace-top">
          <Link href={`/workspace/${role}`} className="live-back">← Back to {role} workspace</Link>
          <span className="live-environment"><i /> {submission.reference} · Round {submission.current_round}</span>
        </div>

        <section className="live-panel detail-hero">
          <div className="detail-badges">
            <span className={`status-pill ${stageTone(submission.stage)}`}>{submission.stage}</span>
            <span className="badge">{submission.programme_code}</span>
            <span className="detail-meta-pill">{submission.category}</span>
            {trackRow?.name && <span className="detail-meta-pill">{trackRow.name}</span>}
          </div>
          <h1>{submission.title}</h1>
          <div className="detail-timestamps">
            <span>Reference: <strong>{submission.reference}</strong></span>
            <span>Submitted: {formatWatDateTime(submission.submitted_at)}</span>
            <span>Updated: {formatWatDateTime(submission.updated_at)}</span>
            {submission.word_count && <span>Word count: ~{submission.word_count.toLocaleString()}</span>}
          </div>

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

          {role !== "reviewer" && authors.length > 0 && (
            <div className="detail-section">
              <h3>Authors</h3>
              <ul className="author-list">
                {authors.map((a) => (
                  <li key={a.author_order}>
                    <strong>{a.display_name}</strong>
                    {a.is_corresponding && <span className="badge">Corresponding</span>}
                    {a.affiliation && <span> · {a.affiliation}</span>}
                    {a.email && <small> ({a.email})</small>}
                  </li>
                ))}
              </ul>
            </div>
          )}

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

        {/* Private Manuscript Files */}
        <section className="live-panel">
          <div className="live-panel-heading">
            <div>
              <div className="overline">PRIVATE MANUSCRIPT STORAGE</div>
              <h2>Manuscript files &amp; versions ({files.length})</h2>
              <p>Downloads use short-lived signed links verified against your role permissions.</p>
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

        {/* Author Actions */}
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

        {/* Reviewer Structured Review Form */}
        {role === "reviewer" && myCurrentAssignment && !mySubmittedCurrentReview && submission.stage === "In review" && (
          <ReviewerReviewForm
            assignmentId={myCurrentAssignment.id}
            submissionId={submission.id}
            criteria={criteria}
            initialDraft={myDraft}
          />
        )}

        {/* Staff Workflow Actions */}
        {isStaff && (
          <StaffWorkflowPanels
            role={role}
            submission={submission}
            reviewers={reviewerDirectory}
            assignedReviewerIds={currentRoundAssignments
              .filter((a) => ["Invited", "Accepted"].includes(a.response))
              .map((a) => a.reviewer_id)}
            hasDisagreement={hasDisagreement}
            correspondingAuthorEmail={correspondingAuthorEmail}
          />
        )}

        {/* Staff: Reviewer Assignment Status */}
        {isStaff && assignments.length > 0 && (
          <section className="live-panel">
            <div className="live-panel-heading">
              <div>
                <div className="overline">ASSIGNMENT TRACKING</div>
                <h2>Reviewer invitations ({assignments.length})</h2>
              </div>
            </div>
            <div className="live-table-wrap">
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
                        <td>R{a.round}</td>
                        <td>
                          <span className={`status-pill ${hasRev ? "green" : stageTone(a.response)}`}>
                            {hasRev ? "Review submitted" : a.response}
                          </span>
                        </td>
                        <td>{formatWatDateTime(a.due_at)}</td>
                        <td><small>{a.conflict_note || a.invitation_note || "—"}</small></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Reviews Panel */}
        {reviews.length > 0 && (
          <section className="live-panel">
            <div className="live-panel-heading">
              <div>
                <div className="overline">PEER REVIEW REPORTS</div>
                <h2>{role === "author" ? "Reviewer feedback" : role === "reviewer" ? "Your submitted review" : "Submitted review reports"}</h2>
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

        {/* Decision & Author Response History */}
        {(decisions.length > 0 || responses.length > 0) && role !== "reviewer" && (
          <section className="live-panel">
            <div className="live-panel-heading">
              <div>
                <div className="overline">EDITORIAL RECORD</div>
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
      </main>
      <Footer />
    </>
  );
}
