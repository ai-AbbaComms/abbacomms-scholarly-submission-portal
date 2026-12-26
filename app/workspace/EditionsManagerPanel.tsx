"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useMemo, useState, useTransition } from "react";
import {
  adminOverrideEditionAction,
  bindSubmissionToEditionAction,
  createProgrammeEditionAction,
  swapEditionItemOrderAction,
  transitionEditionStatusAction,
  unbindSubmissionFromEditionAction,
  updateEditionItemMetadataAction,
  updateEditionMetadataAction,
} from "../../lib/workflow-actions";
import {
  AICIC_2027_EDITION_CONSTANTS,
  AJIC_EDITION_CONSTANTS,
  editionKindLabel,
  editionStatusLabel,
  editionStatusTone,
  formatEditionPublicationLabel,
  MONTH_NAMES,
  type EditionItemRecord,
  type EditionStatus,
  type PortalRole,
  type ProgrammeCode,
  type ProgrammeEditionRecord,
} from "../../lib/portal-types";

export type EligibleEditionSubmission = {
  id: string;
  reference: string;
  programme_code: ProgrammeCode;
  title: string;
  category: string;
  stage: string;
  production_stage: string | null;
};

export function EditionsManagerPanel({
  role,
  allowedProgrammes,
  adminProgrammes,
  editions,
  itemsByEdition,
  eligibleSubmissions,
}: {
  role: PortalRole;
  allowedProgrammes: ProgrammeCode[];
  adminProgrammes: ProgrammeCode[];
  editions: ProgrammeEditionRecord[];
  itemsByEdition: Record<string, EditionItemRecord[]>;
  eligibleSubmissions: EligibleEditionSubmission[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  // Filters
  const [progFilter, setProgFilter] = useState<"ALL" | ProgrammeCode>(
    allowedProgrammes.length === 1 ? allowedProgrammes[0] : "ALL",
  );
  const [statusFilter, setStatusFilter] = useState<"ALL" | EditionStatus>("ALL");
  const [search, setSearch] = useState("");

  // Selected edition for workbench
  const [selectedEditionId, setSelectedEditionId] = useState<string>(editions[0]?.id || "");

  // Create form state
  const defaultCreateProg: ProgrammeCode = allowedProgrammes[0] || "AJIC";
  const [showCreate, setShowCreate] = useState(false);
  const [createProg, setCreateProg] = useState<ProgrammeCode>(defaultCreateProg);
  const [createSpecial, setCreateSpecial] = useState(false);
  const [createTitle, setCreateTitle] = useState("");
  const [createYear, setCreateYear] = useState<number>(defaultCreateProg === "AICIC" ? 2028 : 2027);
  const [createMonth, setCreateMonth] = useState<number>(4);
  const [createVolume, setCreateVolume] = useState<number>(2);
  const [createIssue, setCreateIssue] = useState<number>(1);
  const [createDigitalIsbn, setCreateDigitalIsbn] = useState("");
  const [createPrintIsbn, setCreatePrintIsbn] = useState("");
  const [createConfDates, setCreateConfDates] = useState("");
  const [createConfFormat, setCreateConfFormat] = useState("");

  // Bind submission form state
  const [bindSubmissionId, setBindSubmissionId] = useState("");
  const [bindPageRange, setBindPageRange] = useState("");
  const [bindDoi, setBindDoi] = useState("");

  // Inline item edit state
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editArticleNum, setEditArticleNum] = useState("");
  const [editPageRange, setEditPageRange] = useState("");
  const [editDoi, setEditDoi] = useState("");
  const [editUpdateDoi, setEditUpdateDoi] = useState(false);

  // Admin override state (published/archived editions only)
  const [overrideReason, setOverrideReason] = useState("");
  const [overrideTitle, setOverrideTitle] = useState("");
  const [overrideNotes, setOverrideNotes] = useState("");
  const [overrideYear, setOverrideYear] = useState<string>("");
  const [overrideDigitalIsbn, setOverrideDigitalIsbn] = useState("");
  const [overridePrintIsbn, setOverridePrintIsbn] = useState("");
  const [overrideConfDates, setOverrideConfDates] = useState("");
  const [overrideConfFormat, setOverrideConfFormat] = useState("");

  const boundSubmissionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const list of Object.values(itemsByEdition)) {
      for (const item of list) ids.add(item.submission_id);
    }
    return ids;
  }, [itemsByEdition]);

  const filteredEditions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return editions.filter((ed) => {
      if (progFilter !== "ALL" && ed.programme_code !== progFilter) return false;
      if (statusFilter !== "ALL" && ed.status !== statusFilter) return false;
      if (!q) return true;
      return (
        ed.title.toLowerCase().includes(q) ||
        ed.programme_code.toLowerCase().includes(q) ||
        String(ed.publication_year).includes(q) ||
        (ed.issue_month || "").toLowerCase().includes(q) ||
        (ed.digital_isbn || "").toLowerCase().includes(q) ||
        (ed.print_isbn || "").toLowerCase().includes(q)
      );
    });
  }, [editions, progFilter, statusFilter, search]);

  const selectedEdition = useMemo(
    () => editions.find((e) => e.id === selectedEditionId) || filteredEditions[0] || null,
    [editions, filteredEditions, selectedEditionId],
  );

  const selectedItems = useMemo(
    () => (selectedEdition ? [...(itemsByEdition[selectedEdition.id] || [])].sort((a, b) => a.item_order - b.item_order) : []),
    [itemsByEdition, selectedEdition],
  );

  const selectableSubmissions = useMemo(() => {
    if (!selectedEdition) return [];
    return eligibleSubmissions.filter(
      (s) =>
        s.programme_code === selectedEdition.programme_code &&
        (s.stage === "Accepted" || s.stage === "Final files received") &&
        !boundSubmissionIds.has(s.id),
    );
  }, [eligibleSubmissions, selectedEdition, boundSubmissionIds]);

  const canAdminOverride = Boolean(
    selectedEdition && adminProgrammes.includes(selectedEdition.programme_code),
  );

  const isLocked = Boolean(
    selectedEdition && (selectedEdition.status === "published" || selectedEdition.status === "archived"),
  );

  const unpublishedBoundItems = selectedItems.filter((item) => item.production_stage !== "Published");
  const publishReady = Boolean(
    selectedEdition &&
      selectedItems.length > 0 &&
      unpublishedBoundItems.length === 0 &&
      (selectedEdition.programme_code === "AJIC" ||
        (selectedEdition.digital_isbn &&
          selectedEdition.print_isbn &&
          selectedEdition.conference_dates &&
          selectedEdition.conference_format)),
  );

  function selectEdition(ed: ProgrammeEditionRecord) {
    setSelectedEditionId(ed.id);
    setEditingItemId(null);
    setBindSubmissionId("");
    setOverrideReason("");
    setOverrideTitle(ed.title);
    setOverrideNotes(ed.editorial_notes || "");
    setOverrideYear(String(ed.publication_year));
    setOverrideDigitalIsbn(ed.digital_isbn || "");
    setOverridePrintIsbn(ed.print_isbn || "");
    setOverrideConfDates(ed.conference_dates || "");
    setOverrideConfFormat(ed.conference_format || "");
  }

  function handleCreateProgChange(next: ProgrammeCode) {
    setCreateProg(next);
    if (next === "AICIC") {
      setCreateSpecial(false);
      setCreateYear(2028);
      setCreateDigitalIsbn("");
      setCreatePrintIsbn("");
      setCreateConfDates("");
      setCreateConfFormat("");
    } else {
      setCreateYear(2027);
      setCreateMonth(4);
      setCreateVolume(2);
      setCreateIssue(1);
    }
  }

  function handleCreateYearChange(nextYear: number) {
    setCreateYear(nextYear);
    if (createProg === "AICIC") {
      if (nextYear === 2027) {
        setCreateDigitalIsbn(AICIC_2027_EDITION_CONSTANTS.digital_isbn);
        setCreatePrintIsbn(AICIC_2027_EDITION_CONSTANTS.print_isbn);
        setCreateConfDates(AICIC_2027_EDITION_CONSTANTS.conference_dates);
        setCreateConfFormat(AICIC_2027_EDITION_CONSTANTS.conference_format);
      } else {
        setCreateDigitalIsbn("");
        setCreatePrintIsbn("");
        setCreateConfDates("");
        setCreateConfFormat("");
      }
    }
  }

  function handleCreateEdition(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    startTransition(async () => {
      const res = await createProgrammeEditionAction({
        programme: createProg,
        isSpecialIssue: createProg === "AJIC" ? createSpecial : false,
        title: createTitle,
        publicationYear: Number(createYear),
        publicationMonth: createProg === "AJIC" ? Number(createMonth) : null,
        volumeNumber: createProg === "AJIC" ? Number(createVolume) : null,
        issueNumber: createProg === "AJIC" ? Number(createIssue) : null,
        digitalIsbn: createProg === "AICIC" ? (createDigitalIsbn.trim() || null) : null,
        printIsbn: createProg === "AICIC" ? (createPrintIsbn.trim() || null) : null,
        conferenceDates: createProg === "AICIC" ? (createConfDates.trim() || null) : null,
        conferenceFormat: createProg === "AICIC" ? (createConfFormat.trim() || null) : null,
      });
      if (!res.ok) {
        setNotice({ type: "error", text: res.error });
        return;
      }
      setNotice({ type: "ok", text: res.message || "Edition created." });
      setCreateTitle("");
      setShowCreate(false);
      if (res.data?.editionId) setSelectedEditionId(res.data.editionId);
      router.refresh();
    });
  }

  function handleUpdateMetadata(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedEdition) return;
    setNotice(null);
    const fd = new FormData(e.currentTarget);
    const title = String(fd.get("title") || "").trim();
    const year = Number(fd.get("publication_year") || selectedEdition.publication_year);
    const month = selectedEdition.programme_code === "AJIC" ? Number(fd.get("publication_month") || selectedEdition.publication_month || 4) : null;
    const volume = selectedEdition.programme_code === "AJIC" ? Number(fd.get("volume_number") || selectedEdition.volume_number || 1) : null;
    const issue = selectedEdition.programme_code === "AJIC" ? Number(fd.get("issue_number") || selectedEdition.issue_number || 1) : null;

    startTransition(async () => {
      const res = await updateEditionMetadataAction({
        editionId: selectedEdition.id,
        programme: selectedEdition.programme_code,
        title,
        publicationYear: year,
        publicationMonth: month,
        volumeNumber: volume,
        issueNumber: issue,
        // Keep kind and is_special_issue strictly aligned (kind is immutable on existing rows)
        isSpecialIssue: selectedEdition.kind === "special_issue",
        digitalIsbn: selectedEdition.programme_code === "AICIC" ? String(fd.get("digital_isbn") || "").trim() || null : null,
        printIsbn: selectedEdition.programme_code === "AICIC" ? String(fd.get("print_isbn") || "").trim() || null : null,
        conferenceDates: selectedEdition.programme_code === "AICIC" ? String(fd.get("conference_dates") || "").trim() || null : null,
        conferenceFormat: selectedEdition.programme_code === "AICIC" ? String(fd.get("conference_format") || "").trim() || null : null,
      });
      setNotice(res.ok ? { type: "ok", text: res.message || "Metadata updated." } : { type: "error", text: res.error });
      if (res.ok) router.refresh();
    });
  }

  function handleBindSubmission(e: FormEvent) {
    e.preventDefault();
    if (!selectedEdition || !bindSubmissionId) return;
    setNotice(null);
    startTransition(async () => {
      const res = await bindSubmissionToEditionAction({
        editionId: selectedEdition.id,
        submissionId: bindSubmissionId,
        pageRange: bindPageRange || null,
        doi: bindDoi || null,
      });
      setNotice(res.ok ? { type: "ok", text: res.message || "Manuscript bound." } : { type: "error", text: res.error });
      if (res.ok) {
        setBindSubmissionId("");
        setBindPageRange("");
        setBindDoi("");
        router.refresh();
      }
    });
  }

  function handleUnbind(submissionId: string) {
    if (!selectedEdition) return;
    setNotice(null);
    startTransition(async () => {
      const res = await unbindSubmissionFromEditionAction({
        editionId: selectedEdition.id,
        submissionId,
      });
      setNotice(res.ok ? { type: "ok", text: res.message || "Manuscript unbound." } : { type: "error", text: res.error });
      if (res.ok) router.refresh();
    });
  }

  function handleSwapOrder(itemId: string, direction: "up" | "down") {
    if (!selectedEdition) return;
    setNotice(null);
    startTransition(async () => {
      const res = await swapEditionItemOrderAction({
        editionId: selectedEdition.id,
        itemId,
        direction,
      });
      setNotice(res.ok ? { type: "ok", text: res.message || "Order updated." } : { type: "error", text: res.error });
      if (res.ok) router.refresh();
    });
  }

  function handleSaveItemMeta(itemId: string) {
    setNotice(null);
    startTransition(async () => {
      const res = await updateEditionItemMetadataAction({
        itemId,
        articleNumber: editArticleNum || null,
        pageRange: editPageRange || null,
        doi: editDoi || null,
        updateDoi: editUpdateDoi,
      });
      setNotice(res.ok ? { type: "ok", text: res.message || "Item metadata saved." } : { type: "error", text: res.error });
      if (res.ok) {
        setEditingItemId(null);
        router.refresh();
      }
    });
  }

  function handleTransitionStatus(targetStatus: EditionStatus) {
    if (!selectedEdition) return;
    setNotice(null);
    startTransition(async () => {
      const res = await transitionEditionStatusAction({
        editionId: selectedEdition.id,
        targetStatus,
      });
      setNotice(res.ok ? { type: "ok", text: res.message || "Status updated." } : { type: "error", text: res.error });
      if (res.ok) router.refresh();
    });
  }

  function handleAdminOverride(action: "update_metadata" | "emergency_unbind" | "reopen_to_in_production", itemId?: string) {
    if (!selectedEdition) return;
    setNotice(null);
    const params: Record<string, unknown> = {};
    if (action === "update_metadata") {
      params.title = overrideTitle.trim() || selectedEdition.title;
      if (overrideYear.trim()) params.publication_year = Number(overrideYear);
      params.editorial_notes = overrideNotes.trim();
      if (selectedEdition.programme_code === "AICIC") {
        params.digital_isbn = overrideDigitalIsbn.trim();
        params.print_isbn = overridePrintIsbn.trim();
        params.conference_dates = overrideConfDates.trim();
        params.conference_format = overrideConfFormat.trim();
      }
    } else if (action === "emergency_unbind" && itemId) {
      params.item_id = itemId;
    }

    startTransition(async () => {
      const res = await adminOverrideEditionAction({
        editionId: selectedEdition.id,
        action,
        params,
        reason: overrideReason,
      });
      setNotice(res.ok ? { type: "ok", text: res.message || "Override completed." } : { type: "error", text: res.error });
      if (res.ok) {
        setOverrideReason("");
        router.refresh();
      }
    });
  }

  const publishedCount = editions.filter((e) => e.status === "published").length;
  const activeCount = editions.filter((e) => e.status === "open" || e.status === "in_production").length;
  const totalBoundCount = Object.values(itemsByEdition).reduce((sum, list) => sum + list.length, 0);

  return (
    <>
      {notice && (
        <p className={`inline-feedback ${notice.type}`} role="status">
          {notice.text}
        </p>
      )}

      <section className="app-kpi-grid" aria-label="Editions summary">
        <article className="app-kpi">
          <span>Published editions</span>
          <strong>{publishedCount}</strong>
          <small>Visible on public /catalogue</small>
        </article>
        <article className="app-kpi">
          <span>Open / in production</span>
          <strong>{activeCount}</strong>
          <small>Accepting bound manuscripts</small>
        </article>
        <article className="app-kpi">
          <span>Bound items</span>
          <strong>{totalBoundCount}</strong>
          <small>Ordered table-of-contents entries</small>
        </article>
      </section>

      {/* Editions Directory */}
      <section className="app-card">
        <div className="app-card-head">
          <div>
            <h2>Editions, volumes &amp; proceedings ({filteredEditions.length})</h2>
            <p>
              Programme-scoped edition management backed by audited lifecycle controls. Published editions appear on{" "}
              <Link href="/catalogue" className="inline-text-link">/catalogue</Link>.
            </p>
          </div>
          <button
            type="button"
            className="button primary"
            onClick={() => setShowCreate((v) => !v)}
          >
            {showCreate ? "Close form" : "+ Create edition"}
          </button>
        </div>

        {showCreate && (
          <form className="portal-form edition-create-box" onSubmit={handleCreateEdition}>
            <h3>Create new edition</h3>
            <div className="form-grid-3">
              <label className="form-field">
                <span>Programme</span>
                <select
                  value={createProg}
                  disabled={allowedProgrammes.length === 1}
                  onChange={(e) => handleCreateProgChange(e.target.value as ProgrammeCode)}
                >
                  {allowedProgrammes.includes("AJIC") && <option value="AJIC">AJIC Journal</option>}
                  {allowedProgrammes.includes("AICIC") && <option value="AICIC">AICIC Conference Proceedings</option>}
                </select>
              </label>

              {createProg === "AJIC" ? (
                <label className="form-field">
                  <span>Issue type</span>
                  <select
                    value={createSpecial ? "special_issue" : "journal_issue"}
                    onChange={(e) => {
                      const isSpecial = e.target.value === "special_issue";
                      setCreateSpecial(isSpecial);
                      if (!isSpecial && createMonth !== 4 && createMonth !== 10) {
                        setCreateMonth(4);
                      }
                    }}
                  >
                    <option value="journal_issue">Standard Journal Issue (April / October)</option>
                    <option value="special_issue">Special Issue (any month)</option>
                  </select>
                </label>
              ) : (
                <label className="form-field">
                  <span>Edition kind</span>
                  <input value="Conference Proceedings" disabled readOnly />
                </label>
              )}

              <label className="form-field">
                <span>Publication year</span>
                <input
                  type="number"
                  min={2020}
                  max={2040}
                  required
                  value={createYear}
                  onChange={(e) => handleCreateYearChange(Number(e.target.value))}
                />
              </label>
            </div>

            <label className="form-field">
              <span>Edition title (min 5 characters)</span>
              <input
                required
                minLength={5}
                value={createTitle}
                onChange={(e) => setCreateTitle(e.target.value)}
                placeholder={
                  createProg === "AJIC"
                    ? `e.g. AJIC Volume ${createVolume}, Issue ${createIssue} (${MONTH_NAMES[createMonth - 1]} ${createYear})`
                    : `e.g. AICIC ${createYear} Conference Proceedings`
                }
              />
            </label>

            {createProg === "AJIC" ? (
              <>
                <div className="form-grid-3">
                  <label className="form-field">
                    <span>Volume number</span>
                    <input
                      type="number"
                      min={1}
                      required
                      value={createVolume}
                      onChange={(e) => setCreateVolume(Number(e.target.value))}
                    />
                  </label>
                  <label className="form-field">
                    <span>Issue number</span>
                    <input
                      type="number"
                      min={1}
                      required
                      value={createIssue}
                      onChange={(e) => setCreateIssue(Number(e.target.value))}
                    />
                  </label>
                  <label className="form-field">
                    <span>Issue month</span>
                    <select
                      value={createMonth}
                      onChange={(e) => setCreateMonth(Number(e.target.value))}
                    >
                      {MONTH_NAMES.map((name, idx) => {
                        const num = idx + 1;
                        if (!createSpecial && num !== 4 && num !== 10) return null;
                        return (
                          <option key={name} value={num}>
                            {name}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                </div>
                <p className="muted-note">
                  Official AJIC constants applied automatically: Print ISSN {AJIC_EDITION_CONSTANTS.issn_print} · Online ISSN{" "}
                  {AJIC_EDITION_CONSTANTS.issn_online} · Licence {AJIC_EDITION_CONSTANTS.licence}.
                </p>
              </>
            ) : (
              <>
                <div className="form-grid-2">
                  <label className="form-field">
                    <span>Digital ISBN {createYear === 2027 ? "(official 2027 constant)" : "(optional until publish)"}</span>
                    <input
                      value={createYear === 2027 ? AICIC_2027_EDITION_CONSTANTS.digital_isbn : createDigitalIsbn}
                      readOnly={createYear === 2027}
                      onChange={(e) => setCreateDigitalIsbn(e.target.value)}
                      placeholder="978-..."
                    />
                  </label>
                  <label className="form-field">
                    <span>Print ISBN {createYear === 2027 ? "(official 2027 constant)" : "(optional until publish)"}</span>
                    <input
                      value={createYear === 2027 ? AICIC_2027_EDITION_CONSTANTS.print_isbn : createPrintIsbn}
                      readOnly={createYear === 2027}
                      onChange={(e) => setCreatePrintIsbn(e.target.value)}
                      placeholder="978-..."
                    />
                  </label>
                  <label className="form-field">
                    <span>Conference dates {createYear === 2027 ? "(official 2027 constant)" : "(required before publish)"}</span>
                    <input
                      value={createYear === 2027 ? AICIC_2027_EDITION_CONSTANTS.conference_dates : createConfDates}
                      readOnly={createYear === 2027}
                      onChange={(e) => setCreateConfDates(e.target.value)}
                      placeholder="e.g. 12–13 August 2028"
                    />
                  </label>
                  <label className="form-field">
                    <span>Conference format {createYear === 2027 ? "(official 2027 constant)" : "(required before publish)"}</span>
                    <input
                      value={createYear === 2027 ? AICIC_2027_EDITION_CONSTANTS.conference_format : createConfFormat}
                      readOnly={createYear === 2027}
                      onChange={(e) => setCreateConfFormat(e.target.value)}
                      placeholder="e.g. Fully Virtual / Hybrid"
                    />
                  </label>
                </div>
                <p className="muted-note">
                  Proceedings licensing terms remain held pending formal approval (stored as <code>null</code>; never populated automatically).
                  Non-2027 editions cannot reuse 2027 ISBNs or dates and keep format blank until supplied.
                </p>
              </>
            )}

            <div className="form-actions">
              <button
                type="submit"
                className="button primary"
                disabled={pending || createTitle.trim().length < 5}
                title={createTitle.trim().length < 5 ? "Enter an edition title (at least 5 characters)" : undefined}
              >
                {pending ? "Creating…" : "Create open edition"}
              </button>
              <button type="button" className="button outline" onClick={() => setShowCreate(false)}>
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="table-toolbar">
          <input
            type="search"
            aria-label="Search editions"
            placeholder="Search edition title, year, month, or ISBN…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {allowedProgrammes.length > 1 && (
            <select
              aria-label="Filter editions by programme"
              value={progFilter}
              onChange={(e) => setProgFilter(e.target.value as "ALL" | ProgrammeCode)}
            >
              <option value="ALL">All programmes</option>
              <option value="AJIC">AJIC Journal</option>
              <option value="AICIC">AICIC Proceedings</option>
            </select>
          )}
          <select
            aria-label="Filter editions by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "ALL" | EditionStatus)}
          >
            <option value="ALL">All statuses</option>
            <option value="open">Open</option>
            <option value="in_production">In production</option>
            <option value="published">Published</option>
            <option value="archived">Archived</option>
          </select>
        </div>

        {(search.trim() || (allowedProgrammes.length > 1 && progFilter !== "ALL") || statusFilter !== "ALL") && (
          <div className="table-filter-meta">
            <span>Showing {filteredEditions.length} of {editions.length} edition(s)</span>
            <button
              type="button"
              className="btn-subtle"
              onClick={() => {
                setSearch("");
                setProgFilter(allowedProgrammes.length === 1 ? allowedProgrammes[0] : "ALL");
                setStatusFilter("ALL");
              }}
            >
              Clear filters
            </button>
          </div>
        )}

        {filteredEditions.length ? (
          <>
            <div className="live-table-wrap desktop-table-only">
              <table className="live-table">
                <thead>
                  <tr>
                    <th>Edition</th>
                    <th>Programme</th>
                    <th>Period</th>
                    <th>Identifiers</th>
                    <th>Status</th>
                    <th>Items</th>
                    <th><span className="sr-only">Action</span></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEditions.map((ed) => {
                    const list = itemsByEdition[ed.id] || [];
                    const pubItems = list.filter((i) => i.production_stage === "Published").length;
                    const isSelected = selectedEdition?.id === ed.id;
                    return (
                      <tr key={ed.id} className={isSelected ? "edition-row-selected" : undefined}>
                        <td>
                          <strong>{ed.title}</strong>
                          <small>{editionKindLabel(ed.kind)}</small>
                        </td>
                        <td>
                          <span className={`programme-tag ${ed.programme_code.toLowerCase()}`}>{ed.programme_code}</span>
                        </td>
                        <td className="num-cell">{formatEditionPublicationLabel(ed)}</td>
                        <td>
                          {ed.programme_code === "AJIC" ? (
                            <small>
                              ISSN {ed.issn_print || "—"} / {ed.issn_online || "—"} · {ed.licence || "—"}
                            </small>
                          ) : (
                            <small>
                              ISBN {ed.digital_isbn || "TBD"} / {ed.print_isbn || "TBD"}
                              {ed.conference_format ? ` · ${ed.conference_format}` : ""}
                            </small>
                          )}
                        </td>
                        <td>
                          <span className={`status-pill ${editionStatusTone(ed.status)}`}>{editionStatusLabel(ed.status)}</span>
                        </td>
                        <td className="num-cell">
                          {list.length} bound
                          {list.length > 0 && <small>{pubItems} Published</small>}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn-subtle"
                            onClick={() => selectEdition(ed)}
                          >
                            {isSelected ? "Selected" : "Manage"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mobile-card-list" role="list" aria-label="Editions list">
              {filteredEditions.map((ed) => {
                const list = itemsByEdition[ed.id] || [];
                const pubItems = list.filter((i) => i.production_stage === "Published").length;
                const isSelected = selectedEdition?.id === ed.id;
                return (
                  <button
                    key={ed.id}
                    type="button"
                    role="listitem"
                    className={`mobile-sub-card mobile-edition-card-btn ${isSelected ? "is-selected" : ""}`}
                    onClick={() => selectEdition(ed)}
                  >
                    <div className="mobile-card-top">
                      <strong className="mobile-card-ref num-cell">{formatEditionPublicationLabel(ed)}</strong>
                      <span className={`programme-tag ${ed.programme_code.toLowerCase()}`}>{ed.programme_code}</span>
                    </div>
                    <div className="mobile-sub-title">{ed.title}</div>
                    <div className="mobile-sub-meta">
                      {editionKindLabel(ed.kind)} ·{" "}
                      {ed.programme_code === "AJIC"
                        ? `ISSN ${ed.issn_print || "—"} / ${ed.issn_online || "—"}`
                        : `ISBN ${ed.digital_isbn || "TBD"} / ${ed.print_isbn || "TBD"}`}
                    </div>
                    <div className="mobile-card-foot">
                      <span className={`status-pill ${editionStatusTone(ed.status)}`}>{editionStatusLabel(ed.status)}</span>
                      <span className="mobile-card-date num-cell">
                        {list.length} bound{list.length > 0 ? ` · ${pubItems} Published` : ""}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <div className="live-empty">
            <strong>No editions match your filters</strong>
            <p>Adjust your search query or create a new edition using the button above.</p>
            {(search.trim() || (allowedProgrammes.length > 1 && progFilter !== "ALL") || statusFilter !== "ALL") && (
              <button
                type="button"
                className="btn-subtle"
                onClick={() => {
                  setSearch("");
                  setProgFilter(allowedProgrammes.length === 1 ? allowedProgrammes[0] : "ALL");
                  setStatusFilter("ALL");
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        )}
      </section>

      {/* Selected Edition Workbench */}
      {selectedEdition && (
        <section className="app-card" id="edition-workbench">
          <div className="app-card-head">
            <div>
              <div className="edition-workbench-badges">
                <span className={`programme-tag ${selectedEdition.programme_code.toLowerCase()}`}>
                  {selectedEdition.programme_code}
                </span>
                <span className="detail-meta-pill">{editionKindLabel(selectedEdition.kind)}</span>
                <span className={`status-pill ${editionStatusTone(selectedEdition.status)}`}>
                  {editionStatusLabel(selectedEdition.status)}
                </span>
              </div>
              <h2 style={{ marginTop: 8 }}>{selectedEdition.title}</h2>
              <p>
                {formatEditionPublicationLabel(selectedEdition)}
                {selectedEdition.programme_code === "AJIC"
                  ? ` · Print ISSN ${selectedEdition.issn_print || "—"} · Online ISSN ${selectedEdition.issn_online || "—"} · ${selectedEdition.licence || "—"}`
                  : ` · Digital ISBN ${selectedEdition.digital_isbn || "TBD"} · Print ISBN ${selectedEdition.print_isbn || "TBD"}${selectedEdition.conference_format ? ` · ${selectedEdition.conference_format}` : ""}`}
              </p>
            </div>
            <div className="edition-lifecycle-actions">
              {selectedEdition.status === "open" && (
                <button
                  type="button"
                  className="button outline"
                  disabled={pending}
                  onClick={() => handleTransitionStatus("in_production")}
                >
                  Move to In Production
                </button>
              )}
              {(selectedEdition.status === "open" || selectedEdition.status === "in_production") && (
                <button
                  type="button"
                  className="button primary"
                  disabled={pending || !publishReady}
                  title={
                    !publishReady
                      ? selectedItems.length === 0
                        ? "Bind at least one manuscript before publishing this edition"
                        : unpublishedBoundItems.length > 0
                          ? "All bound manuscripts must be marked Published in Production Desk before publishing"
                          : "Supply all required AICIC edition identifiers (ISBNs, dates, format) before publishing"
                      : undefined
                  }
                  onClick={() => handleTransitionStatus("published")}
                >
                  Publish Edition
                </button>
              )}
              {selectedEdition.status === "published" && (
                <button
                  type="button"
                  className="button outline"
                  disabled={pending}
                  onClick={() => handleTransitionStatus("archived")}
                >
                  Archive Edition
                </button>
              )}
            </div>
          </div>

          {!isLocked && (
            <div className={`edition-preflight ${publishReady ? "is-ready" : ""}`}>
              <strong>Publish readiness check:</strong>{" "}
              {selectedItems.length === 0 ? (
                <span>Bind at least one manuscript before publishing.</span>
              ) : unpublishedBoundItems.length > 0 ? (
                <span>
                  {unpublishedBoundItems.length} bound manuscript(s) are not yet marked <strong>Published</strong> in Production Desk.
                </span>
              ) : selectedEdition.programme_code === "AICIC" &&
                (!selectedEdition.digital_isbn || !selectedEdition.print_isbn || !selectedEdition.conference_dates || !selectedEdition.conference_format) ? (
                <span>Supply Digital ISBN, Print ISBN, Conference dates, and Conference format before publishing.</span>
              ) : (
                <span>All {selectedItems.length} bound item(s) and edition identifiers satisfy A13 publish checks.</span>
              )}
            </div>
          )}

          {isLocked && (
            <div className="edition-lock-banner" role="note">
              <strong>Immutable edition ({editionStatusLabel(selectedEdition.status)}):</strong>{" "}
              Direct edits, bindings, reordering, and deletion are locked at the database trigger layer.
              {selectedItems.length === 0 && (
                <>
                  {" "}
                  This official {selectedEdition.programme_code} edition record currently contains <strong>0 portal-bound manuscripts</strong> (e.g., seeded inaugural issue record — no placeholder items are invented).
                </>
              )}
              {canAdminOverride
                ? " Use the audited Administrative Override section below if an emergency correction is required."
                : " Contact a programme Administrator if an audited override is required."}
            </div>
          )}

          {/* Metadata Editor for open / in_production */}
          {!isLocked && (
            <details className="edition-details-block">
              <summary>Edit edition metadata</summary>
              <form
                key={`${selectedEdition.id}-${selectedEdition.updated_at || ""}`}
                className="portal-form"
                style={{ marginTop: 12 }}
                onSubmit={handleUpdateMetadata}
              >
                <div className="form-grid-2">
                  <label className="form-field">
                    <span>Title</span>
                    <input name="title" required minLength={5} defaultValue={selectedEdition.title} />
                  </label>
                  <label className="form-field">
                    <span>Publication year</span>
                    <input
                      type="number"
                      name="publication_year"
                      min={2020}
                      max={2040}
                      required
                      defaultValue={selectedEdition.publication_year}
                    />
                  </label>
                </div>

                {selectedEdition.programme_code === "AJIC" ? (
                  <div className="form-grid-3">
                    <label className="form-field">
                      <span>Volume number</span>
                      <input type="number" name="volume_number" min={1} required defaultValue={selectedEdition.volume_number ?? 1} />
                    </label>
                    <label className="form-field">
                      <span>Issue number</span>
                      <input type="number" name="issue_number" min={1} required defaultValue={selectedEdition.issue_number ?? 1} />
                    </label>
                    <label className="form-field">
                      <span>Issue month</span>
                      <select name="publication_month" defaultValue={selectedEdition.publication_month ?? 4}>
                        {MONTH_NAMES.map((name, idx) => {
                          const num = idx + 1;
                          if (selectedEdition.kind !== "special_issue" && num !== 4 && num !== 10) return null;
                          return (
                            <option key={name} value={num}>
                              {name}
                            </option>
                          );
                        })}
                      </select>
                    </label>
                  </div>
                ) : (
                  <div className="form-grid-2">
                    <label className="form-field">
                      <span>Digital ISBN</span>
                      <input name="digital_isbn" defaultValue={selectedEdition.digital_isbn || ""} placeholder="978-..." />
                    </label>
                    <label className="form-field">
                      <span>Print ISBN</span>
                      <input name="print_isbn" defaultValue={selectedEdition.print_isbn || ""} placeholder="978-..." />
                    </label>
                    <label className="form-field">
                      <span>Conference dates</span>
                      <input name="conference_dates" defaultValue={selectedEdition.conference_dates || ""} placeholder="e.g. 14–15 August 2027" />
                    </label>
                    <label className="form-field">
                      <span>Conference format</span>
                      <input name="conference_format" defaultValue={selectedEdition.conference_format || ""} placeholder="e.g. Fully Virtual" />
                    </label>
                  </div>
                )}

                <div className="form-actions">
                  <button type="submit" className="button primary" disabled={pending}>
                    {pending ? "Saving…" : "Save metadata"}
                  </button>
                </div>
              </form>
            </details>
          )}

          {/* Bind Manuscript Form (open / in_production) */}
          {!isLocked && (
            <form className="portal-form edition-bind-box" onSubmit={handleBindSubmission}>
              <h3>Bind accepted manuscript to this edition</h3>
              <div className="form-grid-3">
                <label className="form-field">
                  <span>Eligible {selectedEdition.programme_code} manuscript</span>
                  <select
                    value={bindSubmissionId}
                    onChange={(e) => setBindSubmissionId(e.target.value)}
                    required
                  >
                    <option value="">
                      {selectableSubmissions.length
                        ? `Select manuscript (${selectableSubmissions.length} eligible)…`
                        : "No eligible unbound manuscripts"}
                    </option>
                    {selectableSubmissions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.reference} — {s.title.slice(0, 68)} ({s.production_stage || s.stage})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="form-field">
                  <span>Page range (optional)</span>
                  <input
                    value={bindPageRange}
                    onChange={(e) => setBindPageRange(e.target.value)}
                    placeholder="e.g. 1–18"
                  />
                </label>
                <label className="form-field">
                  <span>DOI (optional, 10.xxxx/…)</span>
                  <input
                    value={bindDoi}
                    onChange={(e) => setBindDoi(e.target.value)}
                    placeholder="Leave blank if unassigned"
                  />
                </label>
              </div>
              <div className="form-actions">
                <button
                  type="submit"
                  className="button primary"
                  disabled={pending || !bindSubmissionId}
                >
                  {pending ? "Binding…" : "Bind manuscript"}
                </button>
              </div>
            </form>
          )}

          {/* Bound Items Table + Mobile Cards */}
          <div style={{ marginTop: 18 }}>
            <h3 className="edition-subhead">Table of contents ({selectedItems.length} item{selectedItems.length === 1 ? "" : "s"})</h3>
            {selectedItems.length ? (
              <>
                <div className="live-table-wrap desktop-table-only">
                  <table className="live-table">
                    <thead>
                      <tr>
                        <th>Order</th>
                        <th>Article #</th>
                        <th>Manuscript</th>
                        <th>Production stage</th>
                        <th>Pages / DOI</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedItems.map((item, idx) => (
                        <tr key={item.id}>
                          <td className="num-cell"><strong>#{item.item_order}</strong></td>
                          <td className="num-cell"><code>{item.article_number || "—"}</code></td>
                          <td>
                            <Link href={`/workspace/${role}/submissions/${item.submission_id}`} className="table-title-link">
                              {item.submission_title || item.submission_reference || item.submission_id}
                            </Link>
                            <small>
                              {item.submission_reference || "—"}
                              {item.submission_category ? ` · ${item.submission_category}` : ""}
                            </small>
                          </td>
                          <td>
                            <span className={`status-pill ${item.production_stage === "Published" ? "green" : "gold"}`}>
                              {item.production_stage || "Not in production"}
                            </span>
                          </td>
                          <td>
                            {editingItemId === item.id ? (
                              <div className="edition-item-edit-inline">
                                <input
                                  aria-label="Article number"
                                  value={editArticleNum}
                                  onChange={(e) => setEditArticleNum(e.target.value)}
                                  placeholder="ART-001"
                                />
                                <input
                                  aria-label="Page range"
                                  value={editPageRange}
                                  onChange={(e) => setEditPageRange(e.target.value)}
                                  placeholder="Pages e.g. 1–14"
                                />
                                <label className="form-check" style={{ fontSize: 12 }}>
                                  <input
                                    type="checkbox"
                                    checked={editUpdateDoi}
                                    onChange={(e) => setEditUpdateDoi(e.target.checked)}
                                  />
                                  <span>Update DOI</span>
                                </label>
                                {editUpdateDoi && (
                                  <input
                                    aria-label="DOI"
                                    value={editDoi}
                                    onChange={(e) => setEditDoi(e.target.value)}
                                    placeholder="10.xxxx/... (blank to clear)"
                                  />
                                )}
                                <div style={{ display: "flex", gap: 6 }}>
                                  <button type="button" className="btn-subtle" disabled={pending} onClick={() => handleSaveItemMeta(item.id)}>
                                    Save
                                  </button>
                                  <button type="button" className="btn-subtle" onClick={() => setEditingItemId(null)}>
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div>{item.page_range ? `pp. ${item.page_range}` : "Pages —"}</div>
                                <small>{item.doi ? `DOI: ${item.doi}` : "No DOI assigned"}</small>
                              </>
                            )}
                          </td>
                          <td>
                            {!isLocked ? (
                              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                <button
                                  type="button"
                                  className="btn-subtle"
                                  title="Move up"
                                  aria-label={`Move ${item.article_number || "item"} up`}
                                  disabled={pending || idx === 0}
                                  onClick={() => handleSwapOrder(item.id, "up")}
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  className="btn-subtle"
                                  title="Move down"
                                  aria-label={`Move ${item.article_number || "item"} down`}
                                  disabled={pending || idx === selectedItems.length - 1}
                                  onClick={() => handleSwapOrder(item.id, "down")}
                                >
                                  ↓
                                </button>
                                <button
                                  type="button"
                                  className="btn-subtle"
                                  disabled={pending}
                                  onClick={() => {
                                    setEditingItemId(item.id);
                                    setEditArticleNum(item.article_number || "");
                                    setEditPageRange(item.page_range || "");
                                    setEditDoi(item.doi || "");
                                    setEditUpdateDoi(false);
                                  }}
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  className="btn-subtle"
                                  disabled={pending}
                                  onClick={() => handleUnbind(item.submission_id)}
                                >
                                  Unbind
                                </button>
                              </div>
                            ) : canAdminOverride ? (
                              <button
                                type="button"
                                className="btn-subtle"
                                disabled={pending || overrideReason.trim().length < 10}
                                title="Enter a 10+ character reason in Admin Override below first"
                                onClick={() => handleAdminOverride("emergency_unbind", item.id)}
                              >
                                Emergency unbind
                              </button>
                            ) : (
                              <small className="muted-note">Locked</small>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mobile-card-list" role="list" aria-label="Bound edition items">
                  {selectedItems.map((item, idx) => (
                    <article key={item.id} className="mobile-data-card" role="listitem">
                      <div className="mobile-card-top">
                        <strong className="mobile-card-ref num-cell">
                          #{item.item_order} · {item.article_number || "—"}
                        </strong>
                        <span className={`status-pill ${item.production_stage === "Published" ? "green" : "gold"}`}>
                          {item.production_stage || "Not in production"}
                        </span>
                      </div>
                      <Link href={`/workspace/${role}/submissions/${item.submission_id}`} className="mobile-sub-title">
                        {item.submission_title || item.submission_reference || item.submission_id}
                      </Link>
                      <p className="mobile-sub-meta">
                        {item.submission_reference || "—"}
                        {item.submission_category ? ` · ${item.submission_category}` : ""}
                      </p>
                      <p className="mobile-data-detail">
                        {item.page_range ? `pp. ${item.page_range}` : "Pages —"} · {item.doi ? `DOI: ${item.doi}` : "No DOI assigned"}
                      </p>

                      {editingItemId === item.id && !isLocked && (
                        <div className="mobile-inline-edit">
                          <input
                            aria-label="Article number"
                            value={editArticleNum}
                            onChange={(e) => setEditArticleNum(e.target.value)}
                            placeholder="ART-001"
                          />
                          <input
                            aria-label="Page range"
                            value={editPageRange}
                            onChange={(e) => setEditPageRange(e.target.value)}
                            placeholder="Pages e.g. 1–14"
                          />
                          <label className="form-check" style={{ fontSize: 13 }}>
                            <input
                              type="checkbox"
                              checked={editUpdateDoi}
                              onChange={(e) => setEditUpdateDoi(e.target.checked)}
                            />
                            <span>Update DOI</span>
                          </label>
                          {editUpdateDoi && (
                            <input
                              aria-label="DOI"
                              value={editDoi}
                              onChange={(e) => setEditDoi(e.target.value)}
                              placeholder="10.xxxx/... (blank to clear)"
                            />
                          )}
                          <div className="mobile-inline-edit-btns">
                            <button type="button" className="btn-subtle" disabled={pending} onClick={() => handleSaveItemMeta(item.id)}>
                              Save
                            </button>
                            <button type="button" className="btn-subtle" onClick={() => setEditingItemId(null)}>
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {!isLocked ? (
                        <div className="mobile-card-actions">
                          <button
                            type="button"
                            className="btn-subtle"
                            disabled={pending || idx === 0}
                            aria-label={`Move ${item.article_number || "item"} up`}
                            onClick={() => handleSwapOrder(item.id, "up")}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="btn-subtle"
                            disabled={pending || idx === selectedItems.length - 1}
                            aria-label={`Move ${item.article_number || "item"} down`}
                            onClick={() => handleSwapOrder(item.id, "down")}
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            className="btn-subtle"
                            disabled={pending}
                            onClick={() => {
                              setEditingItemId(item.id);
                              setEditArticleNum(item.article_number || "");
                              setEditPageRange(item.page_range || "");
                              setEditDoi(item.doi || "");
                              setEditUpdateDoi(false);
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-subtle"
                            disabled={pending}
                            onClick={() => handleUnbind(item.submission_id)}
                          >
                            Unbind
                          </button>
                        </div>
                      ) : canAdminOverride ? (
                        <div className="mobile-card-actions">
                          <button
                            type="button"
                            className="btn-subtle"
                            disabled={pending || overrideReason.trim().length < 10}
                            onClick={() => handleAdminOverride("emergency_unbind", item.id)}
                          >
                            Emergency unbind
                          </button>
                        </div>
                      ) : null}
                    </article>
                  ))}
                </div>
              </>
            ) : (
              <div className="live-empty">
                <strong>No manuscripts bound to this edition yet</strong>
                <p>
                  {isLocked
                    ? "This published edition currently has zero bound manuscripts in the portal record (no placeholder items are invented)."
                    : "Bind accepted or final-files manuscripts above to build the table of contents."}
                </p>
              </div>
            )}
          </div>

          {/* Audited Administrative Override Panel (published / archived + admin role only) */}
          {isLocked && canAdminOverride && (
            <details className="edition-details-block edition-override-block">
              <summary>Administrative override (audited — requires reason)</summary>
              <div className="portal-form" style={{ marginTop: 12 }}>
                <label className="form-field">
                  <span>Audit justification reason (min 10 characters, logged permanently)</span>
                  <textarea
                    rows={2}
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Explain why an audited override is required on this published/archived edition…"
                  />
                </label>

                <div className="form-grid-2">
                  <label className="form-field">
                    <span>Edition title</span>
                    <input value={overrideTitle} onChange={(e) => setOverrideTitle(e.target.value)} />
                  </label>
                  <label className="form-field">
                    <span>Publication year</span>
                    <input type="number" min={2020} max={2040} value={overrideYear} onChange={(e) => setOverrideYear(e.target.value)} />
                  </label>
                </div>

                {selectedEdition.programme_code === "AICIC" && (
                  <div className="form-grid-2">
                    <label className="form-field">
                      <span>Digital ISBN</span>
                      <input value={overrideDigitalIsbn} onChange={(e) => setOverrideDigitalIsbn(e.target.value)} />
                    </label>
                    <label className="form-field">
                      <span>Print ISBN</span>
                      <input value={overridePrintIsbn} onChange={(e) => setOverridePrintIsbn(e.target.value)} />
                    </label>
                    <label className="form-field">
                      <span>Conference dates</span>
                      <input value={overrideConfDates} onChange={(e) => setOverrideConfDates(e.target.value)} />
                    </label>
                    <label className="form-field">
                      <span>Conference format</span>
                      <input value={overrideConfFormat} onChange={(e) => setOverrideConfFormat(e.target.value)} />
                    </label>
                  </div>
                )}

                <label className="form-field">
                  <span>Internal editorial notes (never shown in public catalogue)</span>
                  <textarea rows={2} value={overrideNotes} onChange={(e) => setOverrideNotes(e.target.value)} />
                </label>

                <div className="form-actions">
                  <button
                    type="button"
                    className="button primary"
                    disabled={pending || overrideReason.trim().length < 10}
                    onClick={() => handleAdminOverride("update_metadata")}
                  >
                    Apply metadata override
                  </button>
                  <button
                    type="button"
                    className="button outline"
                    disabled={pending || overrideReason.trim().length < 10}
                    onClick={() => handleAdminOverride("reopen_to_in_production")}
                  >
                    Reopen to In Production
                  </button>
                </div>
              </div>
            </details>
          )}
        </section>
      )}
    </>
  );
}
