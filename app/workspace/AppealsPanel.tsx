"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState, useTransition } from "react";
import { createEditorialAppealAction, resolveEditorialAppealAction } from "../../lib/workflow-actions";
import { formatWatDateTime, stageTone, type ProgrammeCode } from "../../lib/portal-types";

export type EditorialAppealRow = {
  id: string;
  submission_id: string | null;
  programme_code: ProgrammeCode;
  record_type: "Appeal" | "Correction" | "Retraction";
  summary: string;
  resolution: string | null;
  status: "Open" | "Under review" | "Resolved" | "Closed";
  created_at: string;
};

export function AppealsPanel({
  programme,
  appeals,
}: {
  programme: ProgrammeCode;
  appeals: EditorialAppealRow[];
}) {
  const router = useRouter();
  const [recordType, setRecordType] = useState<"Appeal" | "Correction" | "Retraction">("Appeal");
  const [summary, setSummary] = useState("");
  const [notice, setNotice] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    startTransition(async () => {
      const res = await createEditorialAppealAction({ programme, recordType, summary });
      setNotice(res.ok ? { type: "ok", text: res.message || "Record logged." } : { type: "error", text: res.error });
      if (res.ok) {
        setSummary("");
        router.refresh();
      }
    });
  }

  function handleResolve(e: FormEvent<HTMLFormElement>, appealId: string) {
    e.preventDefault();
    setNotice(null);
    const fd = new FormData(e.currentTarget);
    const status = String(fd.get("status") || "Resolved") as EditorialAppealRow["status"];
    const resolution = String(fd.get("resolution") || "");
    startTransition(async () => {
      const res = await resolveEditorialAppealAction({ appealId, status, resolution });
      setNotice(res.ok ? { type: "ok", text: res.message || "Record updated." } : { type: "error", text: res.error });
      if (res.ok) router.refresh();
    });
  }

  return (
    <>
      {notice && <p className={`inline-feedback ${notice.type}`} role="status">{notice.text}</p>}

      <section className="app-card">
        <div className="app-card-head">
          <div>
            <h2>Log Appeal, Correction, or Retraction</h2>
            <p>Maintain a formal COPE-aligned record of editorial appeals, corrigenda, and post-publication retractions.</p>
          </div>
        </div>
        <form className="portal-form" onSubmit={handleCreate}>
          <label className="form-field">
            <span>Record type</span>
            <select value={recordType} onChange={(e) => setRecordType(e.target.value as typeof recordType)}>
              <option value="Appeal">Author Appeal</option>
              <option value="Correction">Published Correction / Corrigendum</option>
              <option value="Retraction">Retraction / Expression of Concern</option>
            </select>
          </label>
          <label className="form-field">
            <span>Case summary &amp; manuscript reference</span>
            <textarea
              required
              minLength={10}
              rows={3}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Include manuscript reference, grounds for appeal or correction, and supporting evidence…"
            />
          </label>
          <div className="form-actions">
            <button type="submit" className="button primary" disabled={pending}>
              {pending ? "Logging…" : "Log formal record"}
            </button>
          </div>
        </form>
      </section>

      <section className="app-card">
        <div className="app-card-head">
          <div>
            <h2>Editorial Ethics &amp; Appeals Log ({appeals.length})</h2>
          </div>
        </div>
        {appeals.length ? (
          <div className="ticket-admin-list">
            {appeals.map((a) => (
              <article key={a.id} className="ticket-admin-card">
                <div className="ticket-admin-head">
                  <span className="detail-meta-pill">{a.programme_code}</span>
                  <span className="detail-meta-pill">{a.record_type}</span>
                  <span className={`status-pill ${stageTone(a.status === "Resolved" ? "Accepted" : a.status === "Closed" ? "Completed" : "Screening")}`}>
                    {a.status}
                  </span>
                  <p className="muted-note" style={{ marginTop: 6 }}>Logged {formatWatDateTime(a.created_at)}</p>
                </div>
                <p style={{ margin: 0, fontSize: 14 }}>{a.summary}</p>
                <form className="portal-form" onSubmit={(e) => handleResolve(e, a.id)}>
                  <div className="form-grid-2">
                    <label className="form-field">
                      <span>Status</span>
                      <select name="status" defaultValue={a.status}>
                        <option value="Open">Open</option>
                        <option value="Under review">Under review</option>
                        <option value="Resolved">Resolved</option>
                        <option value="Closed">Closed</option>
                      </select>
                    </label>
                    <label className="form-field">
                      <span>Editorial resolution</span>
                      <input name="resolution" defaultValue={a.resolution || ""} placeholder="Document outcome and rationale…" />
                    </label>
                  </div>
                  <div className="form-actions">
                    <button type="submit" className="button primary" disabled={pending}>Update record</button>
                  </div>
                </form>
              </article>
            ))}
          </div>
        ) : (
          <div className="live-empty">
            <strong>No appeals, corrections, or retractions logged</strong>
            <p>Any formal editorial ethics cases will appear here with full audit history.</p>
          </div>
        )}
      </section>
    </>
  );
}
