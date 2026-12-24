"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState, useTransition } from "react";
import {
  grantRoleAction,
  respondSupportTicketAction,
  retryOutboxNotificationAction,
  revokeRoleAction,
  updateProgrammeFeeAction,
  updateProgrammeSettingsAction,
  upsertTrackAction,
} from "../../lib/workflow-actions";
import {
  formatWatDateTime,
  stageTone,
  type PortalRole,
  type PortalUserRecord,
  type ProgrammeCode,
  type ReviewPolicyConfig,
} from "../../lib/portal-types";
import { formatAuditEventSummary, maskEmail, redactAuditFailure } from "../../lib/privacy";

type TrackRow = { id: string; programme_code: ProgrammeCode; name: string; active: boolean };
type SettingsRow = {
  programme_code: ProgrammeCode;
  deadline_at: string | null;
  categories: string[];
  review_policy: ReviewPolicyConfig;
  notification_templates: Record<string, string>;
  fee_required?: boolean;
  submission_fee_kobo?: number;
  currency?: string;
};
type AuditRow = { id: number; programme_code: string | null; action: string; details: Record<string, unknown>; created_at: string };
type OutboxRow = {
  id: string;
  programme_code: string;
  recipient: string;
  template_key: string;
  status: string;
  created_at: string;
  sent_at?: string | null;
  failure_code?: string | null;
};
export type AdminSupportTicket = {
  id: string;
  reference: string;
  requester_name: string;
  requester_email: string;
  category: string;
  subject: string;
  message: string;
  page_url: string | null;
  chat_context: { role: string; text: string }[];
  status: "Open" | "In Progress" | "Resolved" | "Closed";
  admin_response: string | null;
  created_at: string;
  updated_at: string;
};

export function LiveAdminPanel({
  section,
  users,
  tracks,
  settings,
  auditEvents,
  outbox,
  supportTickets = [],
}: {
  section: "people" | "tracks" | "settings" | "audit" | "support";
  users: PortalUserRecord[];
  tracks: TrackRow[];
  settings: SettingsRow[];
  auditEvents: AuditRow[];
  outbox: OutboxRow[];
  supportTickets?: AdminSupportTicket[];
}) {
  const router = useRouter();
  const [notice, setNotice] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  // Grant role form state
  const [selectedUserId, setSelectedUserId] = useState(users[0]?.user_id || "");
  const [grantProg, setGrantProg] = useState<ProgrammeCode>("AICIC");
  const [grantRole, setGrantRole] = useState<PortalRole>("chair");
  const [grantTrackId, setGrantTrackId] = useState(tracks.find((t) => t.programme_code === "AICIC")?.id || "");

  // New track form state
  const [trackProg, setTrackProg] = useState<ProgrammeCode>("AICIC");
  const [trackName, setTrackName] = useState("");
  const [ticketFilter, setTicketFilter] = useState<"ALL" | "Open" | "In Progress" | "Resolved" | "Closed">("ALL");

  function handleRetryOutbox(outboxId: string) {
    setNotice(null);
    startTransition(async () => {
      const res = await retryOutboxNotificationAction(outboxId);
      setNotice(res.ok ? { type: "ok", text: res.message || "Email sent." } : { type: "error", text: res.error });
      router.refresh();
    });
  }

  function handleTicketUpdate(e: FormEvent<HTMLFormElement>, ticket: AdminSupportTicket) {
    e.preventDefault();
    setNotice(null);
    const fd = new FormData(e.currentTarget);
    const status = String(fd.get("status") || ticket.status) as AdminSupportTicket["status"];
    const adminResponse = String(fd.get("admin_response") || "");
    startTransition(async () => {
      const res = await respondSupportTicketAction({
        ticketId: ticket.id,
        reference: ticket.reference,
        requesterEmail: ticket.requester_email,
        subject: ticket.subject,
        status,
        adminResponse,
      });
      setNotice(res.ok ? { type: "ok", text: res.message || "Ticket updated." } : { type: "error", text: res.error });
      if (res.ok) router.refresh();
    });
  }

  function handleGrantRole(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    startTransition(async () => {
      const res = await grantRoleAction({
        targetUserId: selectedUserId,
        programme: grantProg,
        role: grantRole,
        trackId: grantRole === "chair" ? grantTrackId : null,
      });
      setNotice(res.ok ? { type: "ok", text: res.message || "Role granted." } : { type: "error", text: res.error });
      if (res.ok) router.refresh();
    });
  }

  function handleRevoke(roleId: string) {
    setNotice(null);
    startTransition(async () => {
      const res = await revokeRoleAction(roleId);
      setNotice(res.ok ? { type: "ok", text: res.message || "Role revoked." } : { type: "error", text: res.error });
      if (res.ok) router.refresh();
    });
  }

  function handleAddTrack(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    startTransition(async () => {
      const res = await upsertTrackAction({ programme: trackProg, name: trackName, active: true });
      setNotice(res.ok ? { type: "ok", text: res.message || "Track added." } : { type: "error", text: res.error });
      if (res.ok) {
        setTrackName("");
        router.refresh();
      }
    });
  }

  function handleToggleTrack(t: TrackRow) {
    setNotice(null);
    startTransition(async () => {
      const res = await upsertTrackAction({ programme: t.programme_code, name: t.name, active: !t.active, trackId: t.id });
      setNotice(res.ok ? { type: "ok", text: `Track "${t.name}" updated.` } : { type: "error", text: res.error });
      if (res.ok) router.refresh();
    });
  }

  function handleSaveSettings(e: FormEvent<HTMLFormElement>, prog: ProgrammeCode, existing: SettingsRow | undefined) {
    e.preventDefault();
    setNotice(null);
    const fd = new FormData(e.currentTarget);
    const deadlineRaw = String(fd.get("deadline_at") || "").trim();
    const deadlineAt = deadlineRaw ? new Date(`${deadlineRaw}:00+01:00`).toISOString() : null;
    const categories = String(fd.get("categories") || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const criteria = String(fd.get("criteria") || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const target = Math.max(1, Math.min(5, Number(fd.get("target")) || 2));
    const anonymity = String(fd.get("anonymity") || "Double-anonymous");
    const decisionTemplate = String(fd.get("decision_template") || "").trim();
    const feeRequired = fd.get("fee_required") === "on";
    const feeMajor = Math.max(0, Number(fd.get("submission_fee_major")) || 0);
    const currency = (String(fd.get("currency") || "NGN") === "USD" ? "USD" : "NGN") as "NGN" | "USD";

    startTransition(async () => {
      const res = await updateProgrammeSettingsAction({
        programme: prog,
        deadlineAt,
        categories: categories.length ? categories : ["Full paper"],
        reviewPolicy: {
          target,
          thirdReview: prog === "AICIC" ? "chair-requested" : "editor-requested",
          anonymity,
          criteria: criteria.length ? criteria : ["Originality", "Relevance", "Methodology", "Clarity", "Contribution"],
        },
        notificationTemplates: {
          ...(existing?.notification_templates || {}),
          decision_published: decisionTemplate,
        },
      });
      if (!res.ok) {
        setNotice({ type: "error", text: res.error });
        return;
      }
      const feeRes = await updateProgrammeFeeAction({
        programme: prog,
        feeRequired,
        amountMajor: feeMajor,
        currency,
      });
      setNotice(feeRes.ok ? { type: "ok", text: `${prog} policy and Paystack fee saved.` } : { type: "error", text: feeRes.error });
      if (feeRes.ok) router.refresh();
    });
  }

  return (
    <>
      {notice && <p className={`inline-feedback ${notice.type}`} role="status">{notice.text}</p>}

      {section === "support" && (
        <section className="app-card">
          <div className="app-card-head">
            <div>
              <h2>Human support tickets ({supportTickets.length})</h2>
              <p>Review escalated user inquiries, inspect attached AI chat context, and publish official resolutions.</p>
            </div>
            <select
              aria-label="Filter tickets by status"
              className="ticket-filter-select"
              value={ticketFilter}
              onChange={(e) => setTicketFilter(e.target.value as typeof ticketFilter)}
            >
              <option value="ALL">All statuses</option>
              <option value="Open">Open</option>
              <option value="In Progress">In Progress</option>
              <option value="Resolved">Resolved</option>
              <option value="Closed">Closed</option>
            </select>
          </div>

          {supportTickets.filter((t) => ticketFilter === "ALL" || t.status === ticketFilter).length ? (
            <div className="ticket-admin-list">
              {supportTickets
                .filter((t) => ticketFilter === "ALL" || t.status === ticketFilter)
                .map((ticket) => (
                  <article key={ticket.id} className="ticket-admin-card">
                    <div className="ticket-admin-head">
                      <div>
                        <span className="detail-meta-pill">{ticket.reference}</span>
                        <span className="detail-meta-pill">{ticket.category}</span>
                        <span className={`status-pill ${stageTone(ticket.status === "Resolved" ? "Accepted" : ticket.status === "Closed" ? "Completed" : "Screening")}`}>
                          {ticket.status}
                        </span>
                        <h3>{ticket.subject}</h3>
                        <p className="muted-note">
                          From <strong>{ticket.requester_name}</strong> ({ticket.requester_email}) · {formatWatDateTime(ticket.created_at)}
                          {ticket.page_url ? ` · Page: ${ticket.page_url}` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="callout-box">
                      <strong>User message</strong>
                      <p>{ticket.message}</p>
                    </div>

                    {Array.isArray(ticket.chat_context) && ticket.chat_context.length > 0 && (
                      <details className="ticket-context-details">
                        <summary>View attached AI chat transcript ({ticket.chat_context.length} messages)</summary>
                        <div className="ticket-context-log">
                          {ticket.chat_context.map((m, idx) => (
                            <p key={idx}>
                              <strong>{m.role === "user" ? "User" : "Assistant"}:</strong> {m.text}
                            </p>
                          ))}
                        </div>
                      </details>
                    )}

                    <form className="portal-form" style={{ marginTop: 12 }} onSubmit={(e) => handleTicketUpdate(e, ticket)}>
                      <div className="form-grid-2">
                        <label className="form-field">
                          <span>Ticket status</span>
                          <select name="status" defaultValue={ticket.status}>
                            <option value="Open">Open</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Resolved">Resolved</option>
                            <option value="Closed">Closed</option>
                          </select>
                        </label>
                      </div>
                      <label className="form-field">
                        <span>Administrator response (visible to requester)</span>
                        <textarea
                          name="admin_response"
                          rows={3}
                          defaultValue={ticket.admin_response || ""}
                          placeholder="Write your resolution or follow-up instructions for the user…"
                        />
                      </label>
                      <div className="form-actions">
                        <button type="submit" className="button primary" disabled={pending}>
                          {pending ? "Saving…" : "Update ticket"}
                        </button>
                      </div>
                    </form>
                  </article>
                ))}
            </div>
          ) : (
            <div className="live-empty">
              <strong>No support tickets found</strong>
              <p>When visitors or researchers escalate an issue from the Portal Assistant, their ticket will appear here.</p>
            </div>
          )}
        </section>
      )}

      {section === "people" && (
        <>
          <section className="app-card">
            <div className="app-card-head">
              <div>
                <h2>Assign committee or staff role</h2>
                <p>Grant Track Chair, Journal Editor, Administrator, or Reviewer access to registered accounts.</p>
              </div>
            </div>
            <form className="portal-form" onSubmit={handleGrantRole}>
              <div className="form-grid-3">
                <label className="form-field">
                  <span>Registered user</span>
                  <select value={selectedUserId} onChange={(e) => setSelectedUserId(e.target.value)} required>
                    {users.map((u) => (
                      <option key={u.user_id} value={u.user_id}>
                        {u.display_name} ({u.email})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="form-field">
                  <span>Programme</span>
                  <select
                    value={grantProg}
                    onChange={(e) => {
                      const next = e.target.value as ProgrammeCode;
                      setGrantProg(next);
                      if (next === "AJIC" && grantRole === "chair") setGrantRole("editor");
                      if (next === "AICIC" && grantRole === "editor") setGrantRole("chair");
                    }}
                  >
                    <option value="AICIC">AICIC 2027</option>
                    <option value="AJIC">AJIC Journal</option>
                  </select>
                </label>
                <label className="form-field">
                  <span>Role</span>
                  <select value={grantRole} onChange={(e) => setGrantRole(e.target.value as PortalRole)}>
                    {grantProg === "AICIC" && <option value="chair">Track Chair (AICIC)</option>}
                    {grantProg === "AICIC" && <option value="committee">Scientific Committee (AICIC)</option>}
                    {grantProg === "AJIC" && <option value="editor">Journal Editor (AJIC)</option>}
                    <option value="production">Production Desk</option>
                    <option value="admin">Administrator</option>
                    <option value="reviewer">Reviewer</option>
                    <option value="author">Author</option>
                  </select>
                </label>
              </div>
              {grantRole === "chair" && grantProg === "AICIC" && (
                <label className="form-field">
                  <span>Assigned AICIC track</span>
                  <select value={grantTrackId} onChange={(e) => setGrantTrackId(e.target.value)} required>
                    {tracks
                      .filter((t) => t.programme_code === "AICIC" && t.active)
                      .map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                  </select>
                </label>
              )}
              <div className="form-actions">
                <button type="submit" className="button primary" disabled={pending || !selectedUserId}>
                  {pending ? "Saving…" : "Grant role"}
                </button>
              </div>
            </form>
          </section>

          <section className="app-card">
            <div className="app-card-head">
              <div>
                <h2>Registered accounts ({users.length})</h2>
                <p>Click × on any role chip to revoke that permission.</p>
              </div>
            </div>
            <div className="live-table-wrap">
              <table className="live-table">
                <thead>
                  <tr>
                    <th>Researcher</th>
                    <th>Affiliation</th>
                    <th>Assigned roles</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.user_id}>
                      <td>
                        <strong>{u.display_name}</strong>
                        <small>{u.email}</small>
                      </td>
                      <td>{u.affiliation || "—"}</td>
                      <td>
                        <div className="role-chip-row">
                          {u.roles.map((r) => (
                            <span className="role-chip" key={r.id}>
                              {r.programme_code} · {r.role}
                              {r.track_name ? ` (${r.track_name})` : ""}
                              <button
                                type="button"
                                aria-label={`Revoke ${r.role}`}
                                disabled={pending}
                                onClick={() => handleRevoke(r.id)}
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {section === "tracks" && (
        <>
          <section className="app-card">
            <div className="app-card-head">
              <div>
                <h2>Add track or journal subject area</h2>
                <p>Active tracks appear immediately in the Author submission form and public programme pages.</p>
              </div>
            </div>
            <form className="portal-form" onSubmit={handleAddTrack}>
              <div className="form-grid-2">
                <label className="form-field">
                  <span>Programme</span>
                  <select value={trackProg} onChange={(e) => setTrackProg(e.target.value as ProgrammeCode)}>
                    <option value="AICIC">AICIC 2027 Conference Track</option>
                    <option value="AJIC">AJIC Journal Subject Area</option>
                  </select>
                </label>
                <label className="form-field">
                  <span>Name</span>
                  <input required minLength={2} value={trackName} onChange={(e) => setTrackName(e.target.value)} placeholder="e.g. Digital Governance & Policy" />
                </label>
              </div>
              <div className="form-actions">
                <button type="submit" className="button primary" disabled={pending}>Add track</button>
              </div>
            </form>
          </section>

          <section className="app-card">
            <div className="app-card-head">
              <div>
                <h2>
                  Configured tracks &amp; focus areas ({tracks.filter((t) => t.active).length} active)
                </h2>
                <p>
                  Single source of truth for public pages and the Author submission form — AICIC:{" "}
                  <strong>{tracks.filter((t) => t.programme_code === "AICIC" && t.active).length} active</strong> · AJIC:{" "}
                  <strong>{tracks.filter((t) => t.programme_code === "AJIC" && t.active).length} active</strong>
                  {tracks.some((t) => !t.active) ? ` (${tracks.filter((t) => !t.active).length} paused legacy preserved for historical submissions)` : ""}.
                </p>
              </div>
            </div>
            <div className="live-table-wrap">
              <table className="live-table">
                <thead>
                  <tr>
                    <th>Programme</th>
                    <th>Track / Focus area</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {[...tracks]
                    .sort((a, b) => Number(b.active) - Number(a.active) || a.programme_code.localeCompare(b.programme_code) || a.name.localeCompare(b.name))
                    .map((t) => (
                    <tr key={t.id}>
                      <td><strong>{t.programme_code}</strong></td>
                      <td>{t.name}</td>
                      <td><span className={`status-pill ${t.active ? "green" : "red"}`}>{t.active ? "Active" : "Paused (legacy)"}</span></td>
                      <td>
                        <button type="button" className="btn-subtle" disabled={pending} onClick={() => handleToggleTrack(t)}>
                          {t.active ? "Pause" : "Activate"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {section === "settings" && (
        <div className="settings-grid">
          {(["AICIC", "AJIC"] as const).map((prog) => {
            const current = settings.find((s) => s.programme_code === prog);
            const watValue = current?.deadline_at
              ? new Date(new Date(current.deadline_at).getTime() + 3600_000).toISOString().slice(0, 16)
              : "";
            return (
              <section key={prog} className="app-card">
                <div className="app-card-head">
                  <div>
                    <h2>{prog === "AICIC" ? "AICIC 2027 Conference" : "AJIC Journal"}</h2>
                    <p>Configure deadlines, accepted categories, review criteria, and decision messaging.</p>
                  </div>
                </div>
                <form
                  key={`${prog}-${current?.deadline_at || "rolling"}-${Array.isArray(current?.categories) ? current.categories.join("|") : ""}`}
                  className="portal-form"
                  onSubmit={(e) => handleSaveSettings(e, prog, current)}
                >
                  <label className="form-field">
                    <span>Submission deadline in WAT (leave empty for rolling intake)</span>
                    <input type="datetime-local" name="deadline_at" defaultValue={watValue} />
                  </label>
                  <label className="form-field">
                    <span>Submission categories (comma-separated)</span>
                    <input
                      name="categories"
                      required
                      defaultValue={(Array.isArray(current?.categories) && current.categories.length
                        ? current.categories
                        : prog === "AICIC"
                          ? ["Full paper", "Short paper", "Extended abstract"]
                          : ["Research article", "Review paper", "Case study", "Policy brief"]
                      ).join(", ")}
                    />
                  </label>
                  <div className="form-grid-2">
                    <label className="form-field">
                      <span>Required reviews</span>
                      <input type="number" name="target" min={1} max={5} required defaultValue={current?.review_policy?.target ?? 2} />
                    </label>
                    <label className="form-field">
                      <span>Anonymity model</span>
                      <select name="anonymity" defaultValue={current?.review_policy?.anonymity || "Double-anonymous"}>
                        <option value="Double-anonymous">Double-anonymous</option>
                        <option value="Single-anonymous">Single-anonymous</option>
                        <option value="Open review">Open review</option>
                      </select>
                    </label>
                  </div>
                  <label className="form-field">
                    <span>Evaluation criteria (comma-separated)</span>
                    <input
                      name="criteria"
                      required
                      defaultValue={(current?.review_policy?.criteria || ["Originality", "Relevance", "Methodology", "Clarity", "Contribution"]).join(", ")}
                    />
                  </label>
                  <label className="form-field">
                    <span>Decision notification template</span>
                    <textarea name="decision_template" rows={3} defaultValue={current?.notification_templates?.decision_published || ""} />
                  </label>
                  <div className="fee-settings-box">
                    <label className="form-check">
                      <input type="checkbox" name="fee_required" defaultChecked={Boolean(current?.fee_required)} />
                      <span>Require Paystack fee for {prog} submissions</span>
                    </label>
                    <div className="form-grid-2">
                      <label className="form-field">
                        <span>Submission fee amount</span>
                        <input
                          type="number"
                          name="submission_fee_major"
                          min={0}
                          step="0.01"
                          defaultValue={((current?.submission_fee_kobo || 0) / 100).toString()}
                        />
                      </label>
                      <label className="form-field">
                        <span>Currency</span>
                        <select name="currency" defaultValue={current?.currency || "NGN"}>
                          <option value="NGN">NGN (₦)</option>
                          <option value="USD">USD ($)</option>
                        </select>
                      </label>
                    </div>
                  </div>
                  <div className="form-actions">
                    <button type="submit" className="button primary" disabled={pending}>Save {prog} policy</button>
                  </div>
                </form>
              </section>
            );
          })}
        </div>
      )}

      {section === "audit" && (
        <>
          <section className="app-card">
            <div className="app-card-head">
              <div>
                <h2>Notification outbox ({outbox.length})</h2>
                <p>Queued and dispatched email notifications across both programmes.</p>
              </div>
            </div>
            {outbox.length ? (
              <div className="live-table-wrap">
                <table className="live-table">
                  <thead>
                    <tr>
                      <th>Programme</th>
                      <th>Recipient</th>
                      <th>Template</th>
                      <th>Status</th>
                      <th>Delivery / Error detail</th>
                      <th>Timestamp</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {outbox.map((o) => (
                      <tr key={o.id}>
                        <td>{o.programme_code}</td>
                        <td><code>{maskEmail(o.recipient)}</code></td>
                        <td><code>{o.template_key}</code></td>
                        <td><span className={`status-pill ${stageTone(o.status === "sent" ? "Accepted" : o.status)}`}>{o.status}</span></td>
                        <td>
                          {o.status === "sent" ? (
                            <small>Delivered {o.sent_at ? formatWatDateTime(o.sent_at) : ""}</small>
                          ) : o.failure_code ? (
                            <small style={{ color: "#991b1b" }}>{redactAuditFailure(o.failure_code)}</small>
                          ) : (
                            <small>Awaiting delivery</small>
                          )}
                        </td>
                        <td>{formatWatDateTime(o.created_at)}</td>
                        <td>
                          {o.status !== "sent" && (
                            <button
                              type="button"
                              className="btn-subtle"
                              disabled={pending}
                              onClick={() => handleRetryOutbox(o.id)}
                            >
                              Retry
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="live-empty">
                <strong>No notifications recorded yet</strong>
                <p>Notifications are logged automatically when submissions, reviewer invitations, or decisions occur.</p>
              </div>
            )}
          </section>

          <section className="app-card">
            <div className="app-card-head">
              <div>
                <h2>Audit log ({auditEvents.length})</h2>
                <p>Permanent record of workflow and administrative events.</p>
              </div>
            </div>
            {auditEvents.length ? (
              <div className="live-table-wrap">
                <table className="live-table">
                  <thead>
                    <tr>
                      <th>Event</th>
                      <th>Programme</th>
                      <th>Details</th>
                      <th>Timestamp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditEvents.map((ev) => (
                      <tr key={ev.id}>
                        <td><code>{ev.action}</code></td>
                        <td>{ev.programme_code || "—"}</td>
                        <td><small>{formatAuditEventSummary(ev.action, ev.details)}</small></td>
                        <td>{formatWatDateTime(ev.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="live-empty">
                <strong>No audit events yet</strong>
                <p>Every submission, screening, review, decision, and role change is permanently logged here.</p>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
