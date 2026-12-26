"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState, useTransition } from "react";
import {
  inviteReviewerAction,
  inviteToAjicAction,
  recordChairRecommendationAction,
  recordFinalDecisionAction,
  recordScreeningAction,
  saveReviewDraftAction,
  submitAuthorFollowupAction,
  submitReviewAction,
} from "../../lib/workflow-actions";
import {
  ACADEMIC_DECISIONS,
  DEFAULT_CRITERIA,
  type AcademicDecision,
  type PortalRole,
  type ProgrammeCode,
  type ReviewerDirectoryItem,
  type SubmissionStage,
} from "../../lib/portal-types";

export function AuthorFollowupPanel({
  submissionId,
  stage,
}: {
  submissionId: string;
  stage: SubmissionStage;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  if (!["Corrections requested", "Revision requested", "Accepted"].includes(stage)) {
    return null;
  }

  const fileKind = stage === "Accepted" ? "final" : stage === "Revision requested" ? "revision" : "manuscript";
  const heading =
    stage === "Accepted"
      ? "Upload camera-ready final files"
      : stage === "Corrections requested"
        ? "Submit requested corrections"
        : "Submit revised manuscript & response";

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!file) {
      setFeedback({ type: "error", text: "Please attach your updated manuscript file (PDF, DOC, or DOCX)." });
      return;
    }

    startTransition(async () => {
      const fd = new FormData();
      fd.set("submissionId", submissionId);
      fd.set("fileKind", fileKind);
      fd.set("file", file);

      const uploadRes = await fetch("/api/files/upload", { method: "POST", body: fd });
      const uploadPayload = await uploadRes.json().catch(() => ({ error: "Upload failed." }));
      if (!uploadRes.ok) {
        setFeedback({ type: "error", text: uploadPayload.error || "File upload failed." });
        return;
      }

      const res = await submitAuthorFollowupAction({
        submissionId,
        message,
        fileId: uploadPayload.fileId,
      });

      if (!res.ok) {
        setFeedback({ type: "error", text: res.error });
        return;
      }
      setFeedback({ type: "ok", text: res.message || "Submitted successfully." });
      setMessage("");
      setFile(null);
      router.refresh();
    });
  }

  return (
    <section className="live-panel action-highlight">
      <div className="live-panel-heading">
        <div>
          <div className="overline">ACTION REQUIRED</div>
          <h2>{heading}</h2>
          <p>
            {stage === "Accepted"
              ? "Provide your camera-ready manuscript and any production notes."
              : "Upload your updated manuscript and summarize how you addressed the feedback."}
          </p>
        </div>
      </div>

      <form className="portal-form" onSubmit={handleSubmit}>
        <label className="form-field">
          <span>Response to committee / reviewers</span>
          <textarea
            required
            minLength={5}
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Summarize your revisions, point-by-point responses, or final production notes…"
          />
        </label>
        <div className="form-field">
          <span>Updated manuscript file (PDF, DOC, or DOCX · max 25 MB)</span>
          <label className={`upload-dropzone ${file ? "has-file" : ""}`}>
            <input
              type="file"
              accept=".pdf,.doc,.docx"
              className="sr-only"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
            {file ? (
              <div className="upload-selected">
                <span className="upload-badge">FILE READY</span>
                <strong>{file.name}</strong>
                <small>{(file.size / (1024 * 1024)).toFixed(2)} MB · Click to replace</small>
              </div>
            ) : (
              <div className="upload-empty">
                <span className="upload-icon" aria-hidden="true">↑</span>
                <strong>Click to select your updated manuscript</strong>
                <small>PDF, DOC, or DOCX up to 25 MB</small>
              </div>
            )}
          </label>
        </div>
        {feedback && <p className={`inline-feedback ${feedback.type}`} role="status">{feedback.text}</p>}
        <button type="submit" className="button primary" disabled={pending}>
          {pending ? "Uploading & submitting…" : heading}
        </button>
      </form>
    </section>
  );
}

export function ReviewerReviewForm({
  assignmentId,
  submissionId,
  criteria,
  initialDraft,
}: {
  assignmentId: string;
  submissionId: string;
  criteria: string[];
  initialDraft?: {
    scores: Record<string, number>;
    author_comments: string;
    chair_comments: string;
    recommendation: AcademicDecision | null;
  } | null;
}) {
  const router = useRouter();
  const labels = criteria.length ? criteria : DEFAULT_CRITERIA;
  const [scores, setScores] = useState<Record<string, number>>(() => {
    const base: Record<string, number> = {};
    for (const label of labels) {
      base[label] = initialDraft?.scores?.[label] || 0;
    }
    return base;
  });
  const [authorComments, setAuthorComments] = useState(initialDraft?.author_comments || "");
  const [chairComments, setChairComments] = useState(initialDraft?.chair_comments || "");
  const [recommendation, setRecommendation] = useState<AcademicDecision>(initialDraft?.recommendation || "Minor revision");
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [errorList, setErrorList] = useState<{ id: string; message: string }[]>([]);
  const [pending, startTransition] = useTransition();

  function handleSaveDraft() {
    setFeedback(null);
    startTransition(async () => {
      const res = await saveReviewDraftAction({
        assignmentId,
        scores,
        authorComments,
        chairComments,
        recommendation,
      });
      setFeedback(res.ok ? { type: "ok", text: "Draft saved to your account." } : { type: "error", text: res.error });
    });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const errs: { id: string; message: string }[] = [];
    for (const l of labels) {
      if (!scores[l] || scores[l] < 1 || scores[l] > 5) {
        errs.push({ id: `score-${l.toLowerCase().replace(/\s+/g, "-")}`, message: `Please provide a score for criterion: ${l}` });
      }
    }
    if (!authorComments.trim() || authorComments.trim().length < 10) {
      errs.push({ id: "review-author-comments", message: "Constructive comments for the author must be at least 10 characters." });
    }

    if (errs.length > 0) {
      setErrorList(errs);
      setFeedback({ type: "error", text: `Please fix ${errs.length} item(s) before submitting your review.` });
      return;
    }

    setErrorList([]);
    startTransition(async () => {
      const res = await submitReviewAction({
        assignmentId,
        submissionId,
        scores,
        authorComments,
        chairComments,
        recommendation,
      });
      if (!res.ok) {
        setFeedback({ type: "error", text: res.error });
        return;
      }
      setFeedback({ type: "ok", text: "Review submitted. Thank you for your assessment." });
      router.refresh();
    });
  }

  return (
    <section className="live-panel action-highlight">
      <div className="live-panel-heading">
        <div>
          <div className="overline">PEER REVIEW FORM</div>
          <h2>Submit structured review</h2>
          <p>Score each criterion from 1 (Weak) to 5 (Excellent). Confidential editorial notes are never shown to authors.</p>
        </div>
      </div>

      {feedback && <p className={`inline-feedback ${feedback.type}`} role="status">{feedback.text}</p>}

      {errorList.length > 0 && (
        <div className="live-alert" role="alert" style={{ background: "#fee2e2", borderColor: "#ef4444", color: "#991b1b", marginBottom: 16 }}>
          <strong>Please fix the following {errorList.length} item{errorList.length === 1 ? "" : "s"} before submitting:</strong>
          <ul style={{ margin: "8px 0 0", paddingLeft: 20 }}>
            {errorList.map((err) => (
              <li key={err.id}>
                <a
                  href={`#${err.id}`}
                  style={{ color: "#b91c1c", textDecoration: "underline", fontWeight: 600 }}
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById(err.id)?.scrollIntoView({ behavior: "smooth" });
                    document.getElementById(err.id)?.focus();
                  }}
                >
                  {err.message}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      <form className="portal-form" onSubmit={handleSubmit}>
        <div className="score-grid">
          {labels.map((label) => (
            <label className="form-field" key={label} id={`score-${label.toLowerCase().replace(/\s+/g, "-")}`}>
              <span>{label}</span>
              <select
                required
                value={scores[label] || 0}
                onChange={(e) => setScores((prev) => ({ ...prev, [label]: Number(e.target.value) }))}
              >
                <option value={0} disabled>Select score (1–5)</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>{n} — {["Weak", "Fair", "Good", "Strong", "Excellent"][n - 1]}</option>
                ))}
              </select>
            </label>
          ))}
        </div>

        <label className="form-field" id="review-author-comments">
          <span>Constructive comments for the author <span className="req-star" aria-hidden="true">*</span><span className="sr-only"> (required)</span></span>
          <textarea
            required
            minLength={10}
            rows={5}
            value={authorComments}
            onChange={(e) => setAuthorComments(e.target.value)}
            placeholder="Comment on originality, methodology, clarity, and specific improvements…"
          />
        </label>

        <label className="form-field">
          <span>Confidential comments for Track Chair / Journal Editor (optional)</span>
          <textarea
            rows={3}
            value={chairComments}
            onChange={(e) => setChairComments(e.target.value)}
            placeholder="Never shared with the author."
          />
        </label>

        <label className="form-field">
          <span>Overall recommendation</span>
          <select value={recommendation} onChange={(e) => setRecommendation(e.target.value as AcademicDecision)}>
            {ACADEMIC_DECISIONS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </label>

        {feedback && <p className={`inline-feedback ${feedback.type}`} role="status">{feedback.text}</p>}

        <div className="form-actions">
          <button type="submit" className="button primary" disabled={pending}>
            {pending ? "Submitting review…" : "Submit final review"}
          </button>
          <button type="button" className="button outline" disabled={pending} onClick={handleSaveDraft}>
            Save draft
          </button>
        </div>
      </form>
    </section>
  );
}

export function StaffWorkflowPanels({
  role,
  submission,
  reviewers,
  assignedReviewerIds,
  hasDisagreement,
  unresolvedFlagCount = 0,
  correspondingAuthorEmail,
}: {
  role: PortalRole;
  submission: {
    id: string;
    reference: string;
    programme_code: ProgrammeCode;
    title: string;
    stage: SubmissionStage;
    chair_recommendation: AcademicDecision | null;
    chair_rationale: string | null;
    ajic_invitation_status: string | null;
  };
  reviewers: ReviewerDirectoryItem[];
  assignedReviewerIds: string[];
  hasDisagreement: boolean;
  unresolvedFlagCount?: number;
  correspondingAuthorEmail?: string;
}) {
  const router = useRouter();
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  // Screening
  const [screenOutcome, setScreenOutcome] = useState<"Complete and in scope" | "Return for correction" | "Clarify scope with author">("Complete and in scope");
  const [screenNote, setScreenNote] = useState("");
  const screeningAdvanceBlocked = unresolvedFlagCount > 0 && screenOutcome === "Complete and in scope";
  const screeningNoteMissing = screenOutcome !== "Complete and in scope" && screenNote.trim().length < 5;

  // Invite reviewer
  const availableReviewers = reviewers.filter((r) => !assignedReviewerIds.includes(r.user_id));
  const [reviewerId, setReviewerId] = useState(availableReviewers[0]?.user_id || "");
  useEffect(() => {
    if (!availableReviewers.some((r) => r.user_id === reviewerId)) {
      setReviewerId(availableReviewers[0]?.user_id || "");
    }
  }, [availableReviewers, reviewerId]);
  const [inviteNote, setInviteNote] = useState("");
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10));

  // Recommendation / Decision
  const [decisionChoice, setDecisionChoice] = useState<AcademicDecision>(submission.chair_recommendation || "Minor revision");
  const [decisionNote, setDecisionNote] = useState("");

  // AJIC invitation
  const [ajicNote, setAjicNote] = useState(
    "Based on the quality of your accepted AICIC 2027 paper, we invite you to submit an extended, original version to AJIC for independent journal peer review."
  );

  function handleScreening(e: FormEvent) {
    e.preventDefault();
    if (screeningAdvanceBlocked || screeningNoteMissing) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await recordScreeningAction({
        submissionId: submission.id,
        outcome: screenOutcome,
        note: screenNote,
      });
      setFeedback(res.ok ? { type: "ok", text: res.message || "Screening recorded." } : { type: "error", text: res.error });
      if (res.ok) router.refresh();
    });
  }

  function handleInvite(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const chosen = availableReviewers.find((r) => r.user_id === reviewerId);
    startTransition(async () => {
      const res = await inviteReviewerAction({
        submissionId: submission.id,
        reviewerId,
        reviewerEmail: chosen?.email,
        programme: submission.programme_code,
        reference: submission.reference,
        title: submission.title,
        note: inviteNote,
        dueAt: dueDate ? new Date(`${dueDate}T17:00:00+01:00`).toISOString() : undefined,
      });
      setFeedback(res.ok ? { type: "ok", text: res.message || "Reviewer invited." } : { type: "error", text: res.error });
      if (res.ok) {
        setInviteNote("");
        router.refresh();
      }
    });
  }

  function handleChairRecommendation(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await recordChairRecommendationAction({
        submissionId: submission.id,
        recommendation: decisionChoice,
        rationale: decisionNote,
      });
      setFeedback(res.ok ? { type: "ok", text: res.message || "Recommendation recorded." } : { type: "error", text: res.error });
      if (res.ok) router.refresh();
    });
  }

  function handleFinalDecision(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await recordFinalDecisionAction({
        submissionId: submission.id,
        programme: submission.programme_code,
        reference: submission.reference,
        title: submission.title,
        authorEmail: correspondingAuthorEmail,
        decision: decisionChoice,
        message: decisionNote,
      });
      setFeedback(res.ok ? { type: "ok", text: res.message || "Decision recorded." } : { type: "error", text: res.error });
      if (res.ok) router.refresh();
    });
  }

  function handleAjicInvite(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await inviteToAjicAction({
        submissionId: submission.id,
        note: ajicNote,
        authorEmail: correspondingAuthorEmail,
        reference: submission.reference,
        title: submission.title,
      });
      setFeedback(res.ok ? { type: "ok", text: res.message || "AJIC invitation sent." } : { type: "error", text: res.error });
      if (res.ok) router.refresh();
    });
  }

  return (
    <>
      {feedback && <p className={`inline-feedback ${feedback.type}`} role="status">{feedback.text}</p>}

      {submission.stage === "Screening" && ["chair", "editor", "admin"].includes(role) && (
        <section className="live-panel action-highlight">
          <div className="live-panel-heading">
            <div>
              <div className="overline">STEP 1 · INITIAL ASSESSMENT</div>
              <h2>Completeness &amp; scope screening</h2>
              <p>Verify formatting, anonymity, and track fit before assigning independent reviewers.</p>
            </div>
          </div>
          {unresolvedFlagCount > 0 && (
            <div className="live-alert" role="alert" style={{ marginBottom: 14 }}>
              <strong>Screening advance blocked ({unresolvedFlagCount} unresolved overlap flag{unresolvedFlagCount === 1 ? "" : "s"})</strong>
              <span>
                Record an editorial disposition with explanation in Originality &amp; Duplicate-Prevention Check above before advancing this manuscript to peer review. Returning for correction or clarifying scope remains available.
              </span>
            </div>
          )}
          <form className="portal-form" onSubmit={handleScreening}>
            <label className="form-field">
              <span>Screening outcome</span>
              <select
                value={screenOutcome}
                onChange={(e) => setScreenOutcome(e.target.value as typeof screenOutcome)}
              >
                <option value="Complete and in scope">
                  Complete and in scope — advance to peer review{unresolvedFlagCount > 0 ? " (blocked: resolve overlap flags first)" : ""}
                </option>
                <option value="Return for correction">Return to author for formatting/completeness correction</option>
                <option value="Clarify scope with author">Clarify scope with author</option>
              </select>
            </label>
            <label className="form-field">
              <span>{screenOutcome === "Complete and in scope" ? "Screening note (optional)" : "Feedback to author (required, min 5 characters)"}</span>
              <textarea
                rows={3}
                required={screenOutcome !== "Complete and in scope"}
                value={screenNote}
                onChange={(e) => setScreenNote(e.target.value)}
              />
            </label>
            <button
              type="submit"
              className="button primary"
              disabled={pending || screeningAdvanceBlocked || screeningNoteMissing}
              title={
                screeningAdvanceBlocked
                  ? "Resolve all pending overlap flags with explanation before advancing screening"
                  : screeningNoteMissing
                    ? "Enter at least 5 characters of feedback for the author"
                    : undefined
              }
            >
              {pending ? "Recording…" : screeningAdvanceBlocked ? "Resolve overlap flags before advancing" : "Record screening outcome"}
            </button>
          </form>
        </section>
      )}

      {["In review", "Recommendation"].includes(submission.stage) && ["chair", "editor", "admin"].includes(role) && (
        <section className="live-panel">
          <div className="live-panel-heading">
            <div>
              <div className="overline">PEER REVIEW ALLOCATION</div>
              <h2>{submission.stage === "Recommendation" ? "Request an additional independent review" : "Invite a peer reviewer"}</h2>
              <p>Authors of this submission are automatically blocked from reviewer selection.</p>
            </div>
          </div>
          {hasDisagreement && (
            <div className="live-alert" role="status">
              <strong>Reviewer recommendations materially disagree</strong>
              <span>Consider inviting an additional independent reviewer before recording a final recommendation.</span>
            </div>
          )}
          {availableReviewers.length ? (
            <form className="portal-form" onSubmit={handleInvite}>
              <div className="form-grid-2">
                <label className="form-field">
                  <span>Registered reviewer</span>
                  <select required value={reviewerId} onChange={(e) => setReviewerId(e.target.value)}>
                    {availableReviewers.map((r) => (
                      <option key={r.user_id} value={r.user_id}>
                        {r.display_name}{r.affiliation ? ` — ${r.affiliation}` : ""} ({r.email})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="form-field">
                  <span>Review due date (WAT)</span>
                  <input type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                </label>
              </div>
              <label className="form-field">
                <span>{submission.stage === "Recommendation" ? "Reason for additional review (required, min 5 characters)" : "Invitation note (optional)"}</span>
                <textarea
                  rows={2}
                  required={submission.stage === "Recommendation"}
                  value={inviteNote}
                  onChange={(e) => setInviteNote(e.target.value)}
                />
              </label>
              <button
                type="submit"
                className="button primary"
                disabled={pending || !reviewerId || !dueDate || (submission.stage === "Recommendation" && inviteNote.trim().length < 5)}
              >
                {pending ? "Sending invitation…" : "Send reviewer invitation"}
              </button>
            </form>
          ) : (
            <p className="muted-note">No additional eligible reviewers are available in the directory yet.</p>
          )}
        </section>
      )}

      {submission.programme_code === "AICIC" && submission.stage === "Recommendation" && ["chair", "admin"].includes(role) && (
        <section className="live-panel action-highlight">
          <div className="live-panel-heading">
            <div>
              <div className="overline">TRACK CHAIR RECOMMENDATION</div>
              <h2>Recommend decision to Scientific &amp; Technical Committee</h2>
              <p>Your recommendation and rationale will be forwarded to the Committee for formal decision.</p>
            </div>
          </div>
          <form className="portal-form" onSubmit={handleChairRecommendation}>
            <label className="form-field">
              <span>Recommended outcome</span>
              <select value={decisionChoice} onChange={(e) => setDecisionChoice(e.target.value as AcademicDecision)}>
                {ACADEMIC_DECISIONS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
            <label className="form-field">
              <span>Reasoned rationale for committee (required, min 10 characters)</span>
              <textarea
                required
                minLength={10}
                rows={4}
                value={decisionNote}
                onChange={(e) => setDecisionNote(e.target.value)}
                placeholder="Synthesize the reviewer reports and explain your recommendation…"
              />
            </label>
            <button type="submit" className="button primary" disabled={pending || decisionNote.trim().length < 10}>
              {pending ? "Recording recommendation…" : "Submit Track Chair recommendation"}
            </button>
          </form>
        </section>
      )}

      {((submission.programme_code === "AICIC" && submission.stage === "Decision recorded" && ["committee", "admin"].includes(role)) ||
        (submission.programme_code === "AJIC" && submission.stage === "Recommendation" && ["editor", "admin"].includes(role))) && (
        <section className="live-panel action-highlight">
          <div className="live-panel-heading">
            <div>
              <div className="overline">
                {submission.programme_code === "AICIC" ? "COMMITTEE DECISION" : "EDITORIAL DECISION"}
              </div>
              <h2>
                {submission.programme_code === "AICIC"
                  ? "Record formal AICIC Committee decision"
                  : "Record authorised AJIC editorial decision"}
              </h2>
              <p>Publishing this decision makes reviewer author-comments visible to the author and queues their notification.</p>
            </div>
          </div>
          {submission.chair_recommendation && (
            <div className="callout-box">
              <strong>Track Chair recommendation: {submission.chair_recommendation}</strong>
              <p>{submission.chair_rationale}</p>
            </div>
          )}
          <form className="portal-form" onSubmit={handleFinalDecision}>
            <label className="form-field">
              <span>Formal decision</span>
              <select value={decisionChoice} onChange={(e) => setDecisionChoice(e.target.value as AcademicDecision)}>
                {ACADEMIC_DECISIONS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
            <label className="form-field">
              <span>Decision letter / message to author (required, min 10 characters)</span>
              <textarea
                required
                minLength={10}
                rows={4}
                value={decisionNote}
                onChange={(e) => setDecisionNote(e.target.value)}
                placeholder="Write the official decision message and next steps for the author…"
              />
            </label>
            <button type="submit" className="button primary" disabled={pending || decisionNote.trim().length < 10}>
              {pending ? "Publishing decision…" : "Publish formal decision"}
            </button>
          </form>
        </section>
      )}

      {submission.programme_code === "AICIC" &&
        ["Accepted", "Final files received"].includes(submission.stage) &&
        ["chair", "admin"].includes(role) &&
        !submission.ajic_invitation_status && (
          <section className="live-panel">
            <div className="live-panel-heading">
              <div>
                <div className="overline">OPTIONAL JOURNAL PATHWAY</div>
                <h2>Invite to submit an extended version to AJIC</h2>
                <p>Conference acceptance never guarantees journal publication; the author chooses whether to start a separate AJIC submission.</p>
              </div>
            </div>
            <form className="portal-form" onSubmit={handleAjicInvite}>
              <label className="form-field">
                <span>Invitation message</span>
                <textarea rows={3} required value={ajicNote} onChange={(e) => setAjicNote(e.target.value)} />
              </label>
              <button type="submit" className="button outline" disabled={pending}>
                Send optional AJIC invitation
              </button>
            </form>
          </section>
        )}
    </>
  );
}

export function AjicInvitationBanner({
  submissionId,
  status,
  note,
}: {
  submissionId: string;
  status: string | null;
  note: string | null;
}) {
  if (status !== "Invited") return null;
  return (
    <section className="live-panel action-highlight">
      <div className="live-panel-heading">
        <div>
          <div className="overline">OPTIONAL AJIC JOURNAL INVITATION</div>
          <h2>You are invited to submit an extended version to AJIC</h2>
          <p>{note || "Start a separate AJIC journal submission for independent double-anonymous editorial review. Conference acceptance does not guarantee AJIC publication or indexing."}</p>
        </div>
        <Link href={`/workspace/author?section=new&programme=AJIC&from=${submissionId}`} className="button primary">
          Start separate AJIC submission →
        </Link>
      </div>
    </section>
  );
}
