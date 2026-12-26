"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { formatShortDate, stageTone, type PortalRole, type ProgrammeCode } from "../../lib/portal-types";

export type TableSubmissionItem = {
  id: string;
  reference: string;
  programme_code: ProgrammeCode;
  category: string;
  title: string;
  stage: string;
  current_round: number;
  updated_at: string;
  track_name?: string;
};

export function LiveSubmissionsTable({
  role,
  items,
  emptyTitle,
  emptyDescription,
  allowedProgrammes = ["AICIC", "AJIC"],
}: {
  role: PortalRole;
  items: TableSubmissionItem[];
  emptyTitle: string;
  emptyDescription: string;
  allowedProgrammes?: ProgrammeCode[];
}) {
  const [search, setSearch] = useState("");
  const [programmeFilter, setProgrammeFilter] = useState<"ALL" | ProgrammeCode>("ALL");
  const [stageFilter, setStageFilter] = useState("ALL");

  const showProgrammeFilter = allowedProgrammes.length > 1;
  const stages = useMemo(() => Array.from(new Set(items.map((i) => i.stage))), [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (showProgrammeFilter && programmeFilter !== "ALL" && item.programme_code !== programmeFilter) return false;
      if (stageFilter !== "ALL" && item.stage !== stageFilter) return false;
      if (!q) return true;
      return (
        item.reference.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.track_name || "").toLowerCase().includes(q)
      );
    });
  }, [items, search, programmeFilter, showProgrammeFilter, stageFilter]);

  const filtersActive = Boolean(
    search.trim() || (showProgrammeFilter && programmeFilter !== "ALL") || stageFilter !== "ALL",
  );

  function clearFilters() {
    setSearch("");
    setProgrammeFilter("ALL");
    setStageFilter("ALL");
  }

  return (
    <div>
      {items.length > 0 && (
        <div className="table-toolbar">
          <input
            type="search"
            aria-label="Search submissions"
            placeholder="Search reference, title, track, or category…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {showProgrammeFilter && (
            <select
              aria-label="Filter by programme"
              value={programmeFilter}
              onChange={(e) => setProgrammeFilter(e.target.value as "ALL" | ProgrammeCode)}
            >
              <option value="ALL">All programmes</option>
              {allowedProgrammes.includes("AICIC") && <option value="AICIC">AICIC 2027</option>}
              {allowedProgrammes.includes("AJIC") && <option value="AJIC">AJIC Journal</option>}
            </select>
          )}
          <select
            aria-label="Filter by stage"
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
          >
            <option value="ALL">All stages</option>
            {stages.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      )}

      {filtersActive && (
        <div className="table-filter-meta">
          <span>
            Showing {filtered.length} of {items.length} submission{items.length === 1 ? "" : "s"}
          </span>
          <button type="button" className="btn-subtle" onClick={clearFilters}>
            Clear filters
          </button>
        </div>
      )}

      {filtered.length ? (
        <>
          <div className="live-table-wrap desktop-table-only">
            <table className="live-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Manuscript</th>
                  <th>Programme</th>
                  <th>Status</th>
                  <th>Round</th>
                  <th>Updated</th>
                  <th><span className="sr-only">Action</span></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => (
                  <tr key={item.id}>
                    <td className="num-cell"><strong>{item.reference}</strong></td>
                    <td style={{ maxWidth: 380, overflowWrap: "anywhere" }}>
                      <Link href={`/workspace/${role}/submissions/${item.id}`} className="table-title-link">
                        {item.title}
                      </Link>
                      <small>{item.category}{item.track_name ? ` · ${item.track_name}` : ""}</small>
                    </td>
                    <td><span className={`programme-tag ${item.programme_code.toLowerCase()}`}>{item.programme_code}</span></td>
                    <td>
                      <span className={`status-pill ${stageTone(item.stage)}`}>{item.stage}</span>
                      {role === "author" && (
                        <div style={{ marginTop: 4 }}>
                          {item.stage === "Corrections requested" ? (
                            <small style={{ color: "#92400e", fontWeight: 600 }}>Action: Submit corrections</small>
                          ) : item.stage === "Revision requested" ? (
                            <small style={{ color: "#92400e", fontWeight: 600 }}>Action: Submit revision</small>
                          ) : item.stage === "Accepted" ? (
                            <small style={{ color: "#065f46", fontWeight: 600 }}>Action: Upload final files</small>
                          ) : (
                            <small className="muted-note" style={{ color: "#64748b", display: "block" }}>No action needed · With editors</small>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="num-cell">R{item.current_round}</td>
                    <td className="num-cell">{formatShortDate(item.updated_at)}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <Link href={`/workspace/${role}/submissions/${item.id}`} className="account-text-link">
                        Open →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mobile-card-list" role="list" aria-label="Submissions list">
            {filtered.map((item) => (
              <Link
                key={item.id}
                href={`/workspace/${role}/submissions/${item.id}`}
                className="mobile-sub-card"
                role="listitem"
                aria-label={`Open ${item.reference}: ${item.title}`}
              >
                <div className="mobile-card-top">
                  <strong className="mobile-card-ref num-cell">{item.reference}</strong>
                  <span className={`programme-tag ${item.programme_code.toLowerCase()}`}>{item.programme_code}</span>
                </div>
                <div className="mobile-sub-title">{item.title}</div>
                <div className="mobile-sub-meta">
                  {item.category}{item.track_name ? ` · ${item.track_name}` : ""}
                </div>
                <div className="mobile-card-foot">
                  <span className={`status-pill ${stageTone(item.stage)}`}>{item.stage}</span>
                  <span className="mobile-card-date num-cell">
                    R{item.current_round} · {formatShortDate(item.updated_at)}
                  </span>
                </div>
                {role === "author" && (
                  <div className="mobile-sub-action-note">
                    {item.stage === "Corrections requested" ? (
                      <span className="mobile-action-warn">Action: Submit corrections</span>
                    ) : item.stage === "Revision requested" ? (
                      <span className="mobile-action-warn">Action: Submit revision</span>
                    ) : item.stage === "Accepted" ? (
                      <span className="mobile-action-ok">Action: Upload final files</span>
                    ) : (
                      <span className="mobile-action-muted">No action needed · With editors</span>
                    )}
                  </div>
                )}
              </Link>
            ))}
          </div>
        </>
      ) : (
        <div className="live-empty">
          <span className="live-empty-icon" aria-hidden="true">▤</span>
          <strong>{items.length ? "No submissions match your filters" : emptyTitle}</strong>
          <p>{items.length ? "Try clearing your search query or filters to view all submissions." : emptyDescription}</p>
          {filtersActive && (
            <button type="button" className="btn-subtle" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}
