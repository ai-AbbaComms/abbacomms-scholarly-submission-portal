"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState, useTransition } from "react";
import {
  grantRoleAction,
  revokeRoleAction,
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

type TrackRow = { id: string; programme_code: ProgrammeCode; name: string; active: boolean };
type SettingsRow = {
  programme_code: ProgrammeCode;
  deadline_at: string | null;
  categories: string[];
  review_policy: ReviewPolicyConfig;
  notification_templates: Record<string, string>;
};
type AuditRow = { id: number; programme_code: string | null; action: string; details: Record<string, unknown>; created_at: string };
type OutboxRow = { id: string; programme_code: string; recipient: string; template_key: string; status: string; created_at: string };

export function LiveAdminPanel({
  users,
  tracks,
  settings,
  auditEvents,
  outbox,
}: {
  users: PortalUserRecord[];
  tracks: TrackRow[];
  settings: SettingsRow[];
  auditEvents: AuditRow[];
  outbox: OutboxRow[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"people" | "tracks" | "settings" | "audit">("people");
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
    const anonymity = String(fd.get("anonymity") || "Double anonymous");
    const decisionTemplate = String(fd.get("decision_template") || "").trim();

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
      setNotice(res.ok ? { type: "ok", text: res.message || "Settings saved." } : { type: "error", text: res.error });
      if (res.ok) router.refresh();
    });
  }

  return (
    <section className="live-panel">
      <div className="live-panel-heading">
        <div>
          <div className="overline">OPERATIONS CENTER</div>
          <h2>Portal administration</h2>
          <p>Manage committee roles, tracks, deadlines, review policies, CSV reports, and audit logs.</p>
        </div>
        <a href="/api/reports/csv" className="button outline">Download live CSV report ↓</a>
      </div>

      <div className="admin-tabs" role="tablist">
        {(
          [
            ["people", `People & roles (${users.length})`],
            ["tracks", `Tracks & subjects (${tracks.length})`],
            ["settings", "Deadlines & policies"],
            ["audit", `Audit & outbox (${auditEvents.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={tab === key ? "active" : ""}
            onClick={() => {
              setTab(key);
              setNotice(null);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {notice && <p className={`inline-feedback ${notice.type}`} role="status">{notice.text}</p>}

      {tab === "people" && (
        <div className="admin-tab-body">
          <form className="admin-subcard portal-form" onSubmit={handleGrantRole}>
            <h3>Grant programme or committee role</h3>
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
                  {grantProg === "AJIC" && <option value="editor">Journal Editor (AJIC)</option>}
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
            <button type="submit" className="button primary" disabled={pending || !selectedUserId}>
              {pending ? "Granting…" : "Grant role"}
            </button>
          </form>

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
        </div>
      )}

      {tab === "tracks" && (
        <div className="admin-tab-body">
          <form className="admin-subcard portal-form" onSubmit={handleAddTrack}>
            <h3>Add track or subject area</h3>
            <div className="form-grid-2">
              <label className="form-field">
                <span>Programme</span>
                <select value={trackProg} onChange={(e) => setTrackProg(e.target.value as ProgrammeCode)}>
                  <option value="AICIC">AICIC 2027 Track</option>
                  <option value="AJIC">AJIC Subject Area</option>
                </select>
              </label>
              <label className="form-field">
                <span>Track / subject name</span>
                <input required minLength={2} value={trackName} onChange={(e) => setTrackName(e.target.value)} placeholder="e.g. Digital Governance" />
              </label>
            </div>
            <button type="submit" className="button primary" disabled={pending}>Add track</button>
          </form>

          <div className="live-table-wrap">
            <table className="live-table">
              <thead>
                <tr>
                  <th>Programme</th>
                  <th>Track / Subject area</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {tracks.map((t) => (
                  <tr key={t.id}>
                    <td><strong>{t.programme_code}</strong></td>
                    <td>{t.name}</td>
                    <td><span className={`status-pill ${t.active ? "green" : "red"}`}>{t.active ? "Active" : "Paused"}</span></td>
                    <td>
                      <button type="button" className="btn-subtle" disabled={pending} onClick={() => handleToggleTrack(t)}>
                        {t.active ? "Deactivate" : "Activate"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "settings" && (
        <div className="admin-tab-body settings-grid">
          {(["AICIC", "AJIC"] as const).map((prog) => {
            const current = settings.find((s) => s.programme_code === prog);
            const watValue = current?.deadline_at
              ? new Date(new Date(current.deadline_at).getTime() + 3600_000).toISOString().slice(0, 16)
              : "";
            return (
              <form
                key={prog}
                className="admin-subcard portal-form"
                onSubmit={(e) => handleSaveSettings(e, prog, current)}
              >
                <h3>{prog === "AICIC" ? "AICIC 2027 Conference" : "AJIC Journal"} settings</h3>
                <label className="form-field">
                  <span>Submission deadline in WAT (leave empty for rolling intake)</span>
                  <input type="datetime-local" name="deadline_at" defaultValue={watValue} />
                </label>
                <label className="form-field">
                  <span>Categories (comma-separated)</span>
                  <input
                    name="categories"
                    required
                    defaultValue={(current?.categories || []).join(", ")}
                  />
                </label>
                <div className="form-grid-2">
                  <label className="form-field">
                    <span>Review target count</span>
                    <input
                      type="number"
                      name="target"
                      min={1}
                      max={5}
                      required
                      defaultValue={current?.review_policy?.target ?? 2}
                    />
                  </label>
                  <label className="form-field">
                    <span>Anonymity model</span>
                    <select name="anonymity" defaultValue={current?.review_policy?.anonymity || "Double anonymous"}>
                      <option value="Double anonymous">Double anonymous</option>
                      <option value="Single anonymous">Single anonymous</option>
                      <option value="Open review">Open review</option>
                    </select>
                  </label>
                </div>
                <label className="form-field">
                  <span>Review criteria (comma-separated)</span>
                  <input
                    name="criteria"
                    required
                    defaultValue={(current?.review_policy?.criteria || ["Originality", "Relevance", "Methodology", "Clarity", "Contribution"]).join(", ")}
                  />
                </label>
                <label className="form-field">
                  <span>Decision notification message template</span>
                  <textarea
                    name="decision_template"
                    rows={3}
                    defaultValue={current?.notification_templates?.decision_published || ""}
                  />
                </label>
                <button type="submit" className="button primary" disabled={pending}>
                  Save {prog} settings
                </button>
              </form>
            );
          })}
        </div>
      )}

      {tab === "audit" && (
        <div className="admin-tab-body">
          <h3>Recent notification outbox</h3>
          {outbox.length ? (
            <div className="live-table-wrap" style={{ marginBottom: 20 }}>
              <table className="live-table">
                <thead>
                  <tr>
                    <th>Programme</th>
                    <th>Recipient</th>
                    <th>Template</th>
                    <th>Status</th>
                    <th>Queued</th>
                  </tr>
                </thead>
                <tbody>
                  {outbox.map((o) => (
                    <tr key={o.id}>
                      <td>{o.programme_code}</td>
                      <td>{o.recipient}</td>
                      <td><code>{o.template_key}</code></td>
                      <td><span className={`status-pill ${stageTone(o.status)}`}>{o.status}</span></td>
                      <td>{formatWatDateTime(o.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted-note">No notifications queued yet.</p>
          )}

          <h3>Immutable audit log</h3>
          {auditEvents.length ? (
            <div className="live-table-wrap">
              <table className="live-table">
                <thead>
                  <tr>
                    <th>Action</th>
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
                      <td><small>{JSON.stringify(ev.details)}</small></td>
                      <td>{formatWatDateTime(ev.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted-note">No audit events recorded yet.</p>
          )}
        </div>
      )}
    </section>
  );
}
