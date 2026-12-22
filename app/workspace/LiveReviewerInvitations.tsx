"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState, useTransition } from "react";
import { respondToInvitationAction } from "../../lib/workflow-actions";
import { formatWatDateTime, type ReviewerCoiPreview } from "../../lib/portal-types";

function InvitationCard({ preview }: { preview: ReviewerCoiPreview }) {
  const router = useRouter();
  const [response, setResponse] = useState<"Accepted" | "Declined" | "Conflict">("Accepted");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    startTransition(async () => {
      const res = await respondToInvitationAction({
        assignmentId: preview.assignment_id,
        response,
        conflictNote: note,
      });
      if (!res.ok) {
        setError(res.error);
      } else {
        router.refresh();
      }
    });
  }

  return (
    <article className="coi-card">
      <div className="coi-head">
        <div>
          <span className="status-pill gold">Invitation · Round {preview.round}</span>
          <h3>{preview.title}</h3>
          <p className="coi-meta">
            {preview.reference} · {preview.programme_code} · {preview.track_name} · {preview.category}
          </p>
        </div>
        <div className="live-due">
          <span>Review due</span>
          <strong>{formatWatDateTime(preview.due_at)}</strong>
        </div>
      </div>

      <div className="coi-abstract">
        <strong>Abstract (for conflict-of-interest check)</strong>
        <p>{preview.abstract}</p>
        {preview.keywords && <small>Keywords: {preview.keywords}</small>}
      </div>

      {preview.invitation_note && (
        <div className="coi-note">
          <strong>Editorial note:</strong> {preview.invitation_note}
        </div>
      )}

      <form className="coi-form" onSubmit={submit}>
        <div className="form-grid-2">
          <label className="form-field">
            <span>Your response</span>
            <select value={response} onChange={(e) => setResponse(e.target.value as "Accepted" | "Declined" | "Conflict")}>
              <option value="Accepted">Accept invitation — no conflict of interest</option>
              <option value="Declined">Decline invitation</option>
              <option value="Conflict">Declare a conflict of interest</option>
            </select>
          </label>
          <label className="form-field">
            <span>{response === "Conflict" ? "Describe the conflict (required)" : "Optional note to Chair / Editor"}</span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              required={response === "Conflict"}
              placeholder={response === "Conflict" ? "e.g. Same department or recent co-author" : "Optional note"}
            />
          </label>
        </div>
        {error && <p className="inline-feedback error" role="alert">{error}</p>}
        <button type="submit" className="button primary" disabled={pending}>
          {pending ? "Recording response…" : "Submit response"}
        </button>
      </form>
    </article>
  );
}

export function LiveReviewerInvitations({ previews }: { previews: ReviewerCoiPreview[] }) {
  if (!previews.length) return null;

  return (
    <section className="live-panel">
      <div className="live-panel-heading">
        <div>
          <div className="overline">CONFLICT OF INTEREST CHECK</div>
          <h2>Invitations awaiting your response ({previews.length})</h2>
          <p>Author identities and manuscript files remain locked until you confirm there is no conflict and accept.</p>
        </div>
      </div>
      <div className="coi-list">
        {previews.map((p) => (
          <InvitationCard key={p.assignment_id} preview={p} />
        ))}
      </div>
    </section>
  );
}
