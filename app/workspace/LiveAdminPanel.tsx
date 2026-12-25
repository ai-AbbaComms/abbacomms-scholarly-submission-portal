"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useMemo, useState, useTransition } from "react";
import {
  grantRoleAction,
  inviteUserByEmailAction,
  reorderTrackAction,
  respondSupportTicketAction,
  retryOutboxNotificationAction,
  revokeRoleAction,
  toggleSuspendRoleAction,
  updateProgrammeFeeAction,
  updateProgrammeSettingsAction,
  upsertTrackAction,
} from "../../lib/workflow-actions";
import {
  formatWatDateTime,
  OFFICIAL_AICIC_TRACKS,
  OFFICIAL_AJIC_SECTIONS,
  stageTone,
  type PortalRole,
  type PortalUserRecord,
  type ProgrammeCode,
  type ReviewPolicyConfig,
} from "../../lib/portal-types";
import { formatAuditEventSummary, maskEmail, redactAuditFailure } from "../../lib/privacy";

type TrackRow = { id: string; programme_code: ProgrammeCode; name: string; active: boolean; display_order?: number };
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

const DEFAULT_TEMPLATES: Record<ProgrammeCode, Record<string, string>> = {
  AICIC: {
    decision_published:
      "The Scientific & Technical Committee has concluded its review of your manuscript for AICIC 2027. Please sign in to your workspace to view the formal committee decision, chair recommendation, and reviewer feedback.",
    submission_received:
      "Thank you for your submission to AICIC 2027. Your manuscript has been registered and queued for initial completeness and scope screening.",
    corrections_requested:
      "Following screening, clarifications or corrections are requested before peer review can proceed. Please sign in to review screening feedback.",
    reviewer_invited:
      "You have been invited to serve as an independent peer reviewer for AICIC 2027. Please sign in to inspect the abstract, declare any conflict of interest, and accept or decline.",
  },
  AJIC: {
    decision_published:
      "The Editorial Board has recorded a formal decision on your submission to the AbbaComms Journal of Innovation & Communication (AJIC). Please sign in to your workspace to view the editorial decision and reviewer feedback.",
    submission_received:
      "Thank you for your submission to AJIC. Your manuscript has been registered and queued for initial editorial screening.",
    corrections_requested:
      "Following editorial screening, corrections are requested before peer review can proceed. Please sign in to review editorial feedback.",
    reviewer_invited:
      "You have been invited to review an article submission for AJIC. Please sign in to review the abstract, complete the conflict-of-interest check, and accept or decline.",
    ajic_invitation:
      "Following successful presentation at AICIC 2027, you are invited to submit an extended journal version to AJIC for independent editorial review.",
  },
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
  const [localSuspendedOverrides, setLocalSuspendedOverrides] = useState<Record<string, boolean>>({});

  // People: Grant role form state
  const [selectedUserId, setSelectedUserId] = useState(users[0]?.user_id || "");
  const [grantProg, setGrantProg] = useState<ProgrammeCode>("AICIC");
  const [grantRole, setGrantRole] = useState<PortalRole>("chair");
  const [grantTrackId, setGrantTrackId] = useState(
    tracks.find((t) => t.programme_code === "AICIC" && t.active)?.id || ""
  );

  // People: Invite by email state
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteProg, setInviteProg] = useState<ProgrammeCode>("AICIC");
  const [inviteRole, setInviteRole] = useState<PortalRole>("reviewer");
  const [inviteTrackId, setInviteTrackId] = useState(
    tracks.find((t) => t.programme_code === "AICIC" && t.active)?.id || ""
  );

  // People: Search & Filter state
  const [userSearch, setUserSearch] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState<"ALL" | PortalRole>("ALL");

  // Tracks: New track & Edit track state
  const [trackProg, setTrackProg] = useState<ProgrammeCode>("AICIC");
  const [trackName, setTrackName] = useState("");
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [editingTrackName, setEditingTrackName] = useState("");

  // Outbox filter state
  const [outboxFilter, setOutboxFilter] = useState<"ALL" | "sent" | "failed" | "queued">("ALL");

  // Audit search state
  const [auditSearch, setAuditSearch] = useState("");

  // Support ticket filter state
  const [ticketFilter, setTicketFilter] = useState<"ALL" | "Open" | "In Progress" | "Resolved" | "Closed">("ALL");

  function handleRetryOutbox(outboxId: string) {
    setNotice(null);
    startTransition(async () => {
      const res = await retryOutboxNotificationAction(outboxId);
      setNotice(res.ok ? { type: "ok", text: res.message || "Email dispatched." } : { type: "error", text: res.error });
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
        trackId: (grantRole === "chair" || grantRole === "editor") ? grantTrackId || null : null,
      });
      setNotice(res.ok ? { type: "ok", text: res.message || "Role granted." } : { type: "error", text: res.error });
      if (res.ok) router.refresh();
    });
  }

  function handleInviteUser(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    startTransition(async () => {
      const res = await inviteUserByEmailAction({
        email: inviteEmail,
        programme: inviteProg,
        role: inviteRole,
        trackId: (inviteRole === "chair" || inviteRole === "editor") ? inviteTrackId || null : null,
      });
      setNotice(res.ok ? { type: "ok", text: res.message || "Invitation sent." } : { type: "error", text: res.error });
      if (res.ok) {
        setInviteEmail("");
        router.refresh();
      }
    });
  }

  function handleRevoke(roleId: string) {
    setNotice(null);
    setLocalSuspendedOverrides((prev) => {
      const copy = { ...prev };
      delete copy[roleId];
      return copy;
    });
    startTransition(async () => {
      const res = await revokeRoleAction(roleId);
      setNotice(res.ok ? { type: "ok", text: res.message || "Role revoked." } : { type: "error", text: res.error });
      if (res.ok) router.refresh();
    });
  }

  function handleToggleSuspendRole(roleId: string, currentlySuspended: boolean) {
    const nextState = !currentlySuspended;
    setNotice(null);
    setLocalSuspendedOverrides((prev) => ({ ...prev, [roleId]: nextState }));
    startTransition(async () => {
      const res = await toggleSuspendRoleAction({ roleId, suspend: nextState });
      setNotice(res.ok ? { type: "ok", text: res.message || "Role updated." } : { type: "error", text: res.error });
      if (res.ok) {
        router.refresh();
      } else {
        setLocalSuspendedOverrides((prev) => ({ ...prev, [roleId]: currentlySuspended }));
      }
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

  function handleSaveTrackName(t: TrackRow) {
    if (!editingTrackName.trim()) return;
    setNotice(null);
    startTransition(async () => {
      const res = await upsertTrackAction({
        programme: t.programme_code,
        name: editingTrackName.trim(),
        active: t.active,
        trackId: t.id,
      });
      setNotice(res.ok ? { type: "ok", text: `Track renamed to "${editingTrackName.trim()}".` } : { type: "error", text: res.error });
      if (res.ok) {
        setEditingTrackId(null);
        setEditingTrackName("");
        router.refresh();
      }
    });
  }

  function handleReorderTrack(t: TrackRow, direction: "up" | "down") {
    setNotice(null);
    startTransition(async () => {
      const res = await reorderTrackAction({ trackId: t.id, direction });
      setNotice(res.ok ? { type: "ok", text: `Track priority updated.` } : { type: "error", text: res.error });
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
    const feeRequired = fd.get("fee_required") === "on";
    const feeMajor = Math.max(0, Number(fd.get("submission_fee_major")) || 0);
    const currency = (String(fd.get("currency") || "NGN") === "USD" ? "USD" : "NGN") as "NGN" | "USD";

    if (feeRequired && feeMajor <= 0) {
      setNotice({ type: "error", text: "Fee amount must be greater than zero when payment is required." });
      return;
    }

    // Gather notification templates beyond decision letter
    const notificationTemplates: Record<string, string> = {
      ...(existing?.notification_templates || {}),
      decision_published: String(fd.get("tmpl_decision") || "").trim() || DEFAULT_TEMPLATES[prog].decision_published,
      submission_received: String(fd.get("tmpl_received") || "").trim() || DEFAULT_TEMPLATES[prog].submission_received,
      corrections_requested: String(fd.get("tmpl_corrections") || "").trim() || DEFAULT_TEMPLATES[prog].corrections_requested,
      reviewer_invited: String(fd.get("tmpl_reviewer") || "").trim() || DEFAULT_TEMPLATES[prog].reviewer_invited,
    };
    if (prog === "AJIC") {
      notificationTemplates.ajic_invitation = String(fd.get("tmpl_invitation") || "").trim() || DEFAULT_TEMPLATES.AJIC.ajic_invitation;
    }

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
        notificationTemplates,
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
      setNotice(feeRes.ok ? { type: "ok", text: `${prog} policies and templates saved.` } : { type: "error", text: feeRes.error });
      if (feeRes.ok) router.refresh();
    });
  }

  // Filtered lists
  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userRoleFilter !== "ALL" && !u.roles.some((r) => r.role === userRoleFilter)) return false;
      if (!q) return true;
      return (
        u.display_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.affiliation || "").toLowerCase().includes(q)
      );
    });
  }, [users, userSearch, userRoleFilter]);

  const filteredOutbox = useMemo(() => {
    return outbox.filter((o) => {
      if (outboxFilter === "ALL") return true;
      if (outboxFilter === "sent") return o.status === "sent";
      if (outboxFilter === "failed") return o.status === "failed";
      if (outboxFilter === "queued") return o.status !== "sent" && o.status !== "failed";
      return true;
    });
  }, [outbox, outboxFilter]);

  const filteredAuditEvents = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditEvents;
    return auditEvents.filter((ev) => {
      return (
        ev.action.toLowerCase().includes(q) ||
        (ev.programme_code || "").toLowerCase().includes(q) ||
        formatAuditEventSummary(ev.action, ev.details).toLowerCase().includes(q)
      );
    });
  }, [auditEvents, auditSearch]);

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
                <p>Grant Track Chair, Journal Editor, Administrator, Reviewer, or Committee access to registered accounts.</p>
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
                      if (next === "AJIC") {
                        if (grantRole === "chair") setGrantRole("editor");
                        setGrantTrackId("");
                      } else {
                        if (grantRole === "editor") setGrantRole("chair");
                        setGrantTrackId(tracks.find((t) => t.programme_code === "AICIC" && t.active)?.id || "");
                      }
                    }}
                  >
                    <option value="AICIC">AICIC 2027</option>
                    <option value="AJIC">AJIC Journal</option>
                  </select>
                </label>
                <label className="form-field">
                  <span>Role</span>
                  <select
                    value={grantRole}
                    onChange={(e) => {
                      const r = e.target.value as PortalRole;
                      setGrantRole(r);
                      if (r === "chair") {
                        setGrantTrackId(tracks.find((t) => t.programme_code === "AICIC" && t.active)?.id || "");
                      } else if (r === "editor") {
                        setGrantTrackId("");
                      }
                    }}
                  >
                    {grantProg === "AICIC" && <option value="chair">Track Chair (AICIC)</option>}
                    {grantProg === "AICIC" && <option value="committee">Scientific Committee (AICIC)</option>}
                    {grantProg === "AJIC" && <option value="editor">Journal Editor (AJIC)</option>}
                    <option value="reviewer">Reviewer</option>
                    <option value="production">Production Desk</option>
                    <option value="admin">Administrator</option>
                    <option value="author">Author</option>
                  </select>
                </label>
              </div>

              {/* Track assignment for AICIC Track Chair */}
              {grantRole === "chair" && grantProg === "AICIC" && (
                <label className="form-field">
                  <span>Assigned AICIC track</span>
                  <select value={grantTrackId} onChange={(e) => setGrantTrackId(e.target.value)} required>
                    {OFFICIAL_AICIC_TRACKS.map((trackName) => {
                      const match = tracks.find((t) => t.programme_code === "AICIC" && t.name === trackName);
                      const optVal = match?.id || trackName;
                      return <option key={optVal} value={optVal}>{trackName}</option>;
                    })}
                  </select>
                </label>
              )}

              {/* Section assignment for AJIC Journal Editor */}
              {grantRole === "editor" && grantProg === "AJIC" && (
                <label className="form-field">
                  <span>Assigned AJIC section / subject area (optional)</span>
                  <select value={grantTrackId} onChange={(e) => setGrantTrackId(e.target.value)}>
                    <option value="">All sections / General Editor</option>
                    {OFFICIAL_AJIC_SECTIONS.map((sectionName) => {
                      const match = tracks.find((t) => t.programme_code === "AJIC" && t.name === sectionName);
                      const optVal = match?.id || sectionName;
                      return <option key={optVal} value={optVal}>{sectionName}</option>;
                    })}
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

          {/* Invite researcher or editor by email */}
          <section className="app-card">
            <div className="app-card-head">
              <div>
                <h2>Invite researcher by email</h2>
                <p>Send an invitation to join as a Reviewer, Track Chair, Journal Editor, or Committee member.</p>
              </div>
            </div>
            <form className="portal-form" onSubmit={handleInviteUser}>
              <div className="form-grid-3">
                <label className="form-field">
                  <span>Researcher email <span className="req-star" aria-hidden="true">*</span><span className="sr-only"> (required)</span></span>
                  <input
                    type="email"
                    required
                    placeholder="colleague@institution.edu"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                  />
                </label>
                <label className="form-field">
                  <span>Programme</span>
                  <select
                    value={inviteProg}
                    onChange={(e) => {
                      const next = e.target.value as ProgrammeCode;
                      setInviteProg(next);
                      if (next === "AJIC") {
                        if (inviteRole === "chair") setInviteRole("editor");
                        setInviteTrackId("");
                      } else {
                        if (inviteRole === "editor") setInviteRole("chair");
                        setInviteTrackId(tracks.find((t) => t.programme_code === "AICIC" && t.active)?.id || "");
                      }
                    }}
                  >
                    <option value="AICIC">AICIC 2027</option>
                    <option value="AJIC">AJIC Journal</option>
                  </select>
                </label>
                <label className="form-field">
                  <span>Role</span>
                  <select
                    value={inviteRole}
                    onChange={(e) => {
                      const r = e.target.value as PortalRole;
                      setInviteRole(r);
                      if (r === "chair") setInviteTrackId(tracks.find((t) => t.programme_code === "AICIC" && t.active)?.id || "");
                      if (r === "editor") setInviteTrackId("");
                    }}
                  >
                    <option value="reviewer">Reviewer</option>
                    {inviteProg === "AICIC" && <option value="chair">Track Chair (AICIC)</option>}
                    {inviteProg === "AICIC" && <option value="committee">Scientific Committee (AICIC)</option>}
                    {inviteProg === "AJIC" && <option value="editor">Journal Editor (AJIC)</option>}
                    <option value="author">Author</option>
                    <option value="admin">Administrator</option>
                  </select>
                </label>
              </div>

              {(inviteRole === "chair" || inviteRole === "editor") && (
                <label className="form-field">
                  <span>{inviteRole === "chair" ? "Assigned AICIC track" : "Assigned AJIC section (optional)"}</span>
                  <select value={inviteTrackId} onChange={(e) => setInviteTrackId(e.target.value)}>
                    {inviteRole === "editor" && <option value="">All sections / General Editor</option>}
                    {(inviteProg === "AICIC" ? OFFICIAL_AICIC_TRACKS : OFFICIAL_AJIC_SECTIONS).map((item) => {
                      const match = tracks.find((t) => t.programme_code === inviteProg && t.name === item);
                      const optVal = match?.id || item;
                      return <option key={optVal} value={optVal}>{item}</option>;
                    })}
                  </select>
                </label>
              )}

              <div className="form-actions">
                <button type="submit" className="button primary" disabled={pending || !inviteEmail.trim()}>
                  {pending ? "Sending…" : "Send invitation email"}
                </button>
              </div>
            </form>
          </section>

          {/* Registered accounts with search & filter */}
          <section className="app-card">
            <div className="app-card-head">
              <div>
                <h2>Registered accounts ({filteredUsers.length} of {users.length})</h2>
                <p>Filter researchers, manage assignments, suspend or revoke permissions.</p>
              </div>
            </div>
            <div className="table-toolbar" style={{ padding: "0 0 16px" }}>
              <input
                type="search"
                aria-label="Search researchers"
                placeholder="Search name, email, or affiliation…"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
              />
              <select
                aria-label="Filter by role"
                value={userRoleFilter}
                onChange={(e) => setUserRoleFilter(e.target.value as typeof userRoleFilter)}
              >
                <option value="ALL">All roles</option>
                <option value="chair">Track Chairs</option>
                <option value="editor">Journal Editors</option>
                <option value="reviewer">Reviewers</option>
                <option value="committee">Scientific Committee</option>
                <option value="admin">Administrators</option>
                <option value="author">Authors</option>
              </select>
            </div>
            {filteredUsers.length ? (
              <>
                <div className="live-table-wrap desktop-table-only">
                  <table className="live-table">
                    <thead>
                      <tr>
                        <th>Researcher</th>
                        <th>Affiliation</th>
                        <th>Assigned roles</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.map((u) => (
                        <tr key={u.user_id}>
                          <td>
                            <strong>{u.display_name}</strong>
                            <small>{u.email}</small>
                          </td>
                          <td>{u.affiliation || "—"}</td>
                          <td>
                            <div className="role-chip-row">
                              {u.roles.map((r) => {
                                const isSuspended = localSuspendedOverrides[r.id] !== undefined ? localSuspendedOverrides[r.id] : Boolean(r.suspended);
                                return (
                                  <span
                                    className={`role-chip ${isSuspended ? "suspended" : ""}`}
                                    key={r.id}
                                    style={isSuspended ? { opacity: 0.6, background: "#f1f5f9", borderColor: "#cbd5e1" } : undefined}
                                  >
                                    {r.programme_code} · {r.role}
                                    {r.track_name ? ` (${r.track_name})` : ""}
                                    {isSuspended ? " [Suspended]" : ""}
                                    <button
                                      type="button"
                                      title={isSuspended ? "Resume this role" : "Suspend this role"}
                                      aria-label={isSuspended ? "Resume role" : "Suspend role"}
                                      disabled={pending}
                                      onClick={() => handleToggleSuspendRole(r.id, isSuspended)}
                                      style={{ margin: "0 2px", fontSize: 11 }}
                                    >
                                      {isSuspended ? "Resume" : "Suspend"}
                                    </button>
                                    <button
                                      type="button"
                                      title={`Revoke ${r.role}`}
                                      aria-label={`Revoke ${r.role}`}
                                      disabled={pending}
                                      onClick={() => handleRevoke(r.id)}
                                    >
                                      ×
                                    </button>
                                  </span>
                                );
                              })}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mobile-card-list" role="list" aria-label="Registered accounts">
                  {filteredUsers.map((u) => (
                    <article key={u.user_id} className="mobile-data-card" role="listitem">
                      <div className="mobile-card-top">
                        <strong className="mobile-data-title">{u.display_name}</strong>
                      </div>
                      <p className="mobile-sub-meta">{u.email}</p>
                      <p className="mobile-data-detail">Affiliation: {u.affiliation || "—"}</p>
                      <div className="role-chip-row">
                        {u.roles.map((r) => {
                          const isSuspended = localSuspendedOverrides[r.id] !== undefined ? localSuspendedOverrides[r.id] : Boolean(r.suspended);
                          return (
                            <span
                              className={`role-chip ${isSuspended ? "suspended" : ""}`}
                              key={r.id}
                              style={isSuspended ? { opacity: 0.6, background: "#f1f5f9", borderColor: "#cbd5e1" } : undefined}
                            >
                              {r.programme_code} · {r.role}
                              {r.track_name ? ` (${r.track_name})` : ""}
                              {isSuspended ? " [Suspended]" : ""}
                              <button
                                type="button"
                                title={isSuspended ? "Resume this role" : "Suspend this role"}
                                aria-label={isSuspended ? "Resume role" : "Suspend role"}
                                disabled={pending}
                                onClick={() => handleToggleSuspendRole(r.id, isSuspended)}
                                style={{ margin: "0 2px", fontSize: 11 }}
                              >
                                {isSuspended ? "Resume" : "Suspend"}
                              </button>
                              <button
                                type="button"
                                title={`Revoke ${r.role}`}
                                aria-label={`Revoke ${r.role}`}
                                disabled={pending}
                                onClick={() => handleRevoke(r.id)}
                              >
                                ×
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    </article>
                  ))}
                </div>
              </>
            ) : (
              <div className="live-empty">
                <strong>No accounts match your query</strong>
                <p>Try adjusting your search query or role filter.</p>
              </div>
            )}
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
                  Single source of truth for public pages and Author submission form — AICIC:{" "}
                  <strong>{tracks.filter((t) => t.programme_code === "AICIC" && t.active).length} active</strong> · AJIC:{" "}
                  <strong>{tracks.filter((t) => t.programme_code === "AJIC" && t.active).length} active</strong>
                  {tracks.some((t) => !t.active) ? ` (${tracks.filter((t) => !t.active).length} paused legacy preserved for historical submissions)` : ""}.
                </p>
              </div>
            </div>
            <div className="live-table-wrap desktop-table-only">
              <table className="live-table">
                <thead>
                  <tr>
                    <th>Programme</th>
                    <th>Track / Focus area</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {[...tracks]
                    .sort((a, b) => a.programme_code.localeCompare(b.programme_code) || Number(b.active) - Number(a.active) || (a.display_order ?? 0) - (b.display_order ?? 0) || a.name.localeCompare(b.name))
                    .map((t) => (
                    <tr key={t.id}>
                      <td><strong>{t.programme_code}</strong></td>
                      <td>
                        {editingTrackId === t.id ? (
                          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                            <input
                              type="text"
                              value={editingTrackName}
                              onChange={(e) => setEditingTrackName(e.target.value)}
                              style={{ padding: "4px 8px", fontSize: 13 }}
                              autoFocus
                            />
                            <button
                              type="button"
                              className="btn-subtle"
                              disabled={pending || !editingTrackName.trim()}
                              onClick={() => handleSaveTrackName(t)}
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              className="btn-subtle"
                              onClick={() => {
                                setEditingTrackId(null);
                                setEditingTrackName("");
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <span
                            style={{ cursor: "pointer", textDecoration: "underline dotted" }}
                            title="Click to rename track"
                            onClick={() => {
                              setEditingTrackId(t.id);
                              setEditingTrackName(t.name);
                            }}
                          >
                            {t.name}
                          </span>
                        )}
                      </td>
                      <td><span className={`status-pill ${t.active ? "green" : "red"}`}>{t.active ? "Active" : "Paused (legacy)"}</span></td>
                      <td>
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <button
                            type="button"
                            className="btn-subtle"
                            title="Move track up"
                            disabled={pending}
                            onClick={() => handleReorderTrack(t, "up")}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="btn-subtle"
                            title="Move track down"
                            disabled={pending}
                            onClick={() => handleReorderTrack(t, "down")}
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            className="btn-subtle"
                            disabled={pending}
                            onClick={() => {
                              if (editingTrackId === t.id) {
                                setEditingTrackId(null);
                              } else {
                                setEditingTrackId(t.id);
                                setEditingTrackName(t.name);
                              }
                            }}
                          >
                            {editingTrackId === t.id ? "Close" : "Rename"}
                          </button>
                          <button type="button" className="btn-subtle" disabled={pending} onClick={() => handleToggleTrack(t)}>
                            {t.active ? "Pause" : "Activate"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mobile-card-list" role="list" aria-label="Configured tracks and focus areas">
              {[...tracks]
                .sort((a, b) => a.programme_code.localeCompare(b.programme_code) || Number(b.active) - Number(a.active) || (a.display_order ?? 0) - (b.display_order ?? 0) || a.name.localeCompare(b.name))
                .map((t) => (
                  <article key={t.id} className="mobile-data-card" role="listitem">
                    <div className="mobile-card-top">
                      <span className={`programme-tag ${t.programme_code.toLowerCase()}`}>{t.programme_code}</span>
                      <span className={`status-pill ${t.active ? "green" : "red"}`}>{t.active ? "Active" : "Paused (legacy)"}</span>
                    </div>
                    {editingTrackId === t.id ? (
                      <div className="mobile-inline-edit">
                        <input
                          type="text"
                          aria-label={`Rename ${t.name}`}
                          value={editingTrackName}
                          onChange={(e) => setEditingTrackName(e.target.value)}
                          autoFocus
                        />
                        <div className="mobile-inline-edit-btns">
                          <button
                            type="button"
                            className="btn-subtle"
                            disabled={pending || !editingTrackName.trim()}
                            onClick={() => handleSaveTrackName(t)}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            className="btn-subtle"
                            onClick={() => {
                              setEditingTrackId(null);
                              setEditingTrackName("");
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <strong className="mobile-data-title">{t.name}</strong>
                    )}
                    <div className="mobile-card-actions">
                      <button
                        type="button"
                        className="btn-subtle"
                        title="Move track up"
                        aria-label={`Move ${t.name} up`}
                        disabled={pending}
                        onClick={() => handleReorderTrack(t, "up")}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="btn-subtle"
                        title="Move track down"
                        aria-label={`Move ${t.name} down`}
                        disabled={pending}
                        onClick={() => handleReorderTrack(t, "down")}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="btn-subtle"
                        disabled={pending}
                        onClick={() => {
                          if (editingTrackId === t.id) {
                            setEditingTrackId(null);
                          } else {
                            setEditingTrackId(t.id);
                            setEditingTrackName(t.name);
                          }
                        }}
                      >
                        {editingTrackId === t.id ? "Close" : "Rename"}
                      </button>
                      <button type="button" className="btn-subtle" disabled={pending} onClick={() => handleToggleTrack(t)}>
                        {t.active ? "Pause" : "Activate"}
                      </button>
                    </div>
                  </article>
                ))}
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
                    <p>Configure deadlines, accepted categories, review policy, and notification templates.</p>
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

                  {/* Decision & Notification Templates Beyond Decision Letter */}
                  <fieldset style={{ border: "1px solid #dce5ed", borderRadius: 8, padding: 14, margin: "14px 0" }}>
                    <legend style={{ fontWeight: 700, padding: "0 6px", color: "var(--navy)" }}>
                      Notification &amp; Decision Templates
                    </legend>
                    <label className="form-field">
                      <span>Formal decision notice template</span>
                      <textarea
                        name="tmpl_decision"
                        rows={3}
                        defaultValue={current?.notification_templates?.decision_published || DEFAULT_TEMPLATES[prog].decision_published}
                      />
                    </label>
                    <label className="form-field">
                      <span>Submission received confirmation template</span>
                      <textarea
                        name="tmpl_received"
                        rows={2}
                        defaultValue={current?.notification_templates?.submission_received || DEFAULT_TEMPLATES[prog].submission_received}
                      />
                    </label>
                    <label className="form-field">
                      <span>Corrections requested notice template</span>
                      <textarea
                        name="tmpl_corrections"
                        rows={2}
                        defaultValue={current?.notification_templates?.corrections_requested || DEFAULT_TEMPLATES[prog].corrections_requested}
                      />
                    </label>
                    <label className="form-field">
                      <span>Peer reviewer invitation template</span>
                      <textarea
                        name="tmpl_reviewer"
                        rows={2}
                        defaultValue={current?.notification_templates?.reviewer_invited || DEFAULT_TEMPLATES[prog].reviewer_invited}
                      />
                    </label>
                    {prog === "AJIC" && (
                      <label className="form-field">
                        <span>AICIC → AJIC extension invitation template</span>
                        <textarea
                          name="tmpl_invitation"
                          rows={2}
                          defaultValue={current?.notification_templates?.ajic_invitation || DEFAULT_TEMPLATES.AJIC.ajic_invitation}
                        />
                      </label>
                    )}
                  </fieldset>

                  {/* Fee configuration consistent with public policy */}
                  <div className="fee-settings-box">
                    <div style={{ marginBottom: 8 }}>
                      <strong>{prog === "AICIC" ? "Conference Registration Fee Policy" : "Journal Article Processing Charge (APC)"}</strong>
                      <p className="muted-note" style={{ margin: "4px 0" }}>
                        {prog === "AICIC"
                          ? "Policy: Registration fees will be announced (amount held / to be announced; no submission fee required for manuscript intake)."
                          : "Policy: Article Processing Charge (APC) of USD 150 is payable after acceptance only. There is no submission fee charged upon initial intake."}
                      </p>
                    </div>
                    <label className="form-check">
                      <input type="checkbox" name="fee_required" defaultChecked={Boolean(current?.fee_required)} />
                      <span>Require Paystack fee for {prog}</span>
                    </label>
                    <div className="form-grid-2">
                      <label className="form-field">
                        <span>Fee amount</span>
                        <input
                          type="number"
                          name="submission_fee_major"
                          min={0}
                          step="0.01"
                          defaultValue={
                            current?.submission_fee_kobo !== undefined && current?.submission_fee_kobo !== null && current?.submission_fee_kobo > 0
                              ? ((current.submission_fee_kobo) / 100).toString()
                              : prog === "AJIC"
                                ? "150"
                                : "0"
                          }
                        />
                      </label>
                      <label className="form-field">
                        <span>Currency</span>
                        <select name="currency" defaultValue={current?.currency || (prog === "AJIC" ? "USD" : "NGN")}>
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
                <h2>Notification outbox ({filteredOutbox.length} of {outbox.length})</h2>
                <p>Queued and dispatched email notifications across both programmes.</p>
              </div>
              <select
                aria-label="Filter outbox by delivery status"
                className="ticket-filter-select"
                value={outboxFilter}
                onChange={(e) => setOutboxFilter(e.target.value as typeof outboxFilter)}
              >
                <option value="ALL">All delivery statuses</option>
                <option value="sent">Delivered (Sent)</option>
                <option value="failed">Failed delivery</option>
                <option value="queued">Awaiting delivery</option>
              </select>
            </div>
            {outbox.some((o) => o.status === "failed") && (
              <div
                role="status"
                style={{
                  margin: "0 0 16px",
                  padding: "12px 16px",
                  borderRadius: "8px",
                  background: "#fffbeb",
                  border: "1px solid #fde68a",
                  color: "#92400e",
                  fontSize: "13.5px",
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                }}
              >
                <span aria-hidden="true" style={{ fontSize: "16px" }}>⚠️</span>
                <div>
                  <strong>Email not verified yet — receipts paused</strong>
                  <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "#78350f" }}>
                    Outbound notifications are paused until sending domain DNS verification completes.
                  </p>
                </div>
              </div>
            )}
            {filteredOutbox.length ? (
              <>
                <div className="live-table-wrap desktop-table-only">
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
                      {filteredOutbox.map((o) => (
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
                            <button
                              type="button"
                              className="btn-subtle"
                              disabled={pending}
                              onClick={() => handleRetryOutbox(o.id)}
                              title={o.status === "sent" ? "Resend this notification" : "Retry sending this notification"}
                            >
                              {o.status === "sent" ? "Resend" : "Retry"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mobile-card-list" role="list" aria-label="Notification outbox">
                  {filteredOutbox.map((o) => (
                    <article key={o.id} className="mobile-data-card" role="listitem">
                      <div className="mobile-card-top">
                        <span className={`programme-tag ${o.programme_code.toLowerCase()}`}>{o.programme_code}</span>
                        <span className={`status-pill ${stageTone(o.status === "sent" ? "Accepted" : o.status)}`}>{o.status}</span>
                      </div>
                      <p className="mobile-data-detail">
                        Template: <code className="mobile-card-code">{o.template_key}</code>
                      </p>
                      <p className="mobile-sub-meta">
                        Recipient: <code className="mobile-card-code">{maskEmail(o.recipient)}</code>
                      </p>
                      <p className="mobile-data-detail">
                        {o.status === "sent" ? (
                          <>Delivered {o.sent_at ? formatWatDateTime(o.sent_at) : ""}</>
                        ) : o.failure_code ? (
                          <span style={{ color: "#991b1b" }}>{redactAuditFailure(o.failure_code)}</span>
                        ) : (
                          <>Awaiting delivery</>
                        )}
                      </p>
                      <div className="mobile-card-foot">
                        <span className="mobile-card-date num-cell">{formatWatDateTime(o.created_at)}</span>
                        <button
                          type="button"
                          className="btn-subtle"
                          disabled={pending}
                          onClick={() => handleRetryOutbox(o.id)}
                          title={o.status === "sent" ? "Resend this notification" : "Retry sending this notification"}
                        >
                          {o.status === "sent" ? "Resend" : "Retry"}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </>
            ) : (
              <div className="live-empty">
                <strong>No notifications match the filter</strong>
                <p>Try switching the delivery status filter.</p>
              </div>
            )}
          </section>

          <section className="app-card">
            <div className="app-card-head">
              <div>
                <h2>Audit log ({filteredAuditEvents.length} of {auditEvents.length})</h2>
                <p>Permanent record of workflow and administrative events.</p>
              </div>
            </div>
            <div className="table-toolbar" style={{ padding: "0 0 16px" }}>
              <input
                type="search"
                aria-label="Search audit log"
                placeholder="Search event action or details…"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
              />
            </div>
            {filteredAuditEvents.length ? (
              <>
                <div className="live-table-wrap desktop-table-only">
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
                      {filteredAuditEvents.map((ev) => (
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

                <div className="mobile-card-list" role="list" aria-label="Audit log">
                  {filteredAuditEvents.map((ev) => (
                    <article key={ev.id} className="mobile-data-card" role="listitem">
                      <div className="mobile-card-top">
                        <code className="mobile-card-code">{ev.action}</code>
                        {ev.programme_code && (
                          <span className={`programme-tag ${ev.programme_code.toLowerCase()}`}>{ev.programme_code}</span>
                        )}
                      </div>
                      <p className="mobile-data-detail">{formatAuditEventSummary(ev.action, ev.details)}</p>
                      <div className="mobile-card-foot">
                        <span className="mobile-card-date num-cell">{formatWatDateTime(ev.created_at)}</span>
                      </div>
                    </article>
                  ))}
                </div>
              </>
            ) : (
              <div className="live-empty">
                <strong>No audit events match your search</strong>
                <p>Try clearing the audit search query.</p>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
