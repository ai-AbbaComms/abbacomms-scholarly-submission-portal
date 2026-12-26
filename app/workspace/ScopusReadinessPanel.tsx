"use client";

import { useState } from "react";

export type ScopusMetrics = {
  total_ajic: number;
  total_aicic: number;
  reviews_submitted: number;
  assignments_total: number;
  coi_response_rate: number;
  published_ajic: number;
  published_aicic: number;
  appeals_and_corrections: number;
  originality_flags_total: number;
  originality_flags_resolved: number;
  profiles_total: number;
  orcid_completeness_pct: number;
  affiliation_completeness_pct: number;
  author_countries: { country: string; count: number }[];
};

type ChecklistItem = {
  id: string;
  category: string;
  criterion: string;
  target: string;
  status: "Compliant" | "In progress" | "Needs attention";
  evidence: string;
};

const DEFAULT_SCOPUS_CHECKLIST: ChecklistItem[] = [
  { id: "c1", category: "Journal Policy", criterion: "Convincing editorial concept & published policy", target: "Clear scope & independent peer review", status: "Compliant", evidence: "Defined at /policies and /ajic" },
  { id: "c2", category: "Journal Policy", criterion: "Peer review type & transparency", target: "Double-anonymous peer review", status: "Compliant", evidence: "Double-anonymous sitewide & blinding check" },
  { id: "c3", category: "Editorial Quality", criterion: "Editorial Board international diversity", target: "International academic board", status: "In progress", evidence: "Editor appointments in progress" },
  { id: "c4", category: "Author Diversity", criterion: "Author geographic diversity", target: "Multi-country researcher intake", status: "In progress", evidence: "Tracked in live author country table" },
  { id: "c5", category: "Ethics & Integrity", criterion: "Publication ethics & malpractice statement", target: "COPE-aligned ethical guidelines", status: "Compliant", evidence: "10 formal policies published at /policies" },
  { id: "c6", category: "Content Quality", criterion: "English abstracts & title clarity", target: "100% English abstracts", status: "Compliant", evidence: "Enforced at manuscript intake" },
  { id: "c7", category: "Publication Regularity", criterion: "Regular publication schedule", target: "Biannual publication (April & October)", status: "Compliant", evidence: "AJIC published schedule" },
  { id: "c8", category: "Online Accessibility", criterion: "Website quality & persistent availability", target: "Accessible web portal & clear guidance", status: "Compliant", evidence: "ASP digital foundation live" },
  { id: "c9", category: "Licensing Clarity", criterion: "Open access licensing & copyright", target: "CC BY 4.0 with author copyright retention", status: "Compliant", evidence: "CC BY 4.0 stated on /ajic and /policies" },
  { id: "c10", category: "Transparency", criterion: "APC & fee waiver transparency", target: "Clear APC amounts and waiver process", status: "Compliant", evidence: "USD 150 after acceptance; waivers requested before submit" },
];

export function ScopusReadinessPanel({ metrics }: { metrics: ScopusMetrics | null }) {
  const [checklist, setChecklist] = useState<ChecklistItem[]>(DEFAULT_SCOPUS_CHECKLIST);

  const hasUnresolvedFlags = Boolean(metrics && metrics.originality_flags_total > metrics.originality_flags_resolved);

  function handleStatusChange(id: string, newStatus: ChecklistItem["status"]) {
    if (id === "c5" && hasUnresolvedFlags && newStatus === "Compliant") {
      return;
    }
    setChecklist((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status: newStatus } : item))
    );
  }

  if (!metrics) {
    return (
      <section className="app-card">
        <div className="live-empty">
          <strong>Scopus Readiness metrics unavailable</strong>
          <p>Apply migration <code>202612230003_committee_production_scopus.sql</code> in Supabase to activate live Scopus editorial evidence.</p>
        </div>
      </section>
    );
  }

  const effectiveChecklist = checklist.map((item) => {
    if (item.id === "c5" && hasUnresolvedFlags) {
      const unresolvedCount = metrics.originality_flags_total - metrics.originality_flags_resolved;
      return {
        ...item,
        status: (item.status === "Compliant" ? "Needs attention" : item.status) as ChecklistItem["status"],
        evidence: `Unresolved similarity overlap flags detected (${unresolvedCount} pending review). Must be audited before Scopus submission.`,
      };
    }
    return item;
  });

  const compliantCount = effectiveChecklist.filter((c) => c.status === "Compliant").length;

  return (
    <>
      <section className="app-kpi-grid" aria-label="Editorial evidence summary">
        <article className="app-kpi">
          <span>AJIC / AICIC Manuscripts</span>
          <strong>{metrics.total_ajic} / {metrics.total_aicic}</strong>
          <small>AJIC Journal · AICIC 2027</small>
        </article>
        <article className="app-kpi">
          <span>Peer Reviews Completed</span>
          <strong>{metrics.reviews_submitted}</strong>
          <small>{metrics.coi_response_rate}% COI invitation response rate</small>
        </article>
        <article className="app-kpi">
          <span>Scopus Criteria Readiness</span>
          <strong>{compliantCount} / {checklist.length}</strong>
          <small>{Math.round((compliantCount / checklist.length) * 100)}% compliant criteria</small>
        </article>
      </section>

      <section className="app-card">
        <div className="app-card-head">
          <div>
            <h2>Scopus Editorial Evidence &amp; Metadata Completeness</h2>
            <p>Live evidence of editorial governance, metadata hygiene, and publication integrity supporting future AJIC Scopus evaluation.</p>
          </div>
        </div>
        <div className="callout-box" style={{ marginBottom: 18 }}>
          <strong>Independent Evaluation Notice:</strong> These metrics record actual editorial practice, peer-review integrity, and metadata completeness for AJIC. Scopus independently evaluates journals under its own selection criteria; editorial readiness evidence does not guarantee indexing or acceptance.
        </div>

        <div className="scopus-bars">
          <div className="scopus-bar-row">
            <div className="field-label-split">
              <strong>Institutional Affiliation Completeness</strong>
              <span>{metrics.affiliation_completeness_pct}%</span>
            </div>
            <div className="upload-progress-bar"><span style={{ width: `${metrics.affiliation_completeness_pct}%` }} /></div>
          </div>

          <div className="scopus-bar-row">
            <div className="field-label-split">
              <strong>ORCID iD Adoption Across Profiles</strong>
              <span>{metrics.orcid_completeness_pct}%</span>
            </div>
            <div className="upload-progress-bar"><span style={{ width: `${metrics.orcid_completeness_pct}%` }} /></div>
          </div>

          <div className="scopus-bar-row">
            <div className="field-label-split">
              <strong>Reviewer Conflict-of-Interest (COI) Compliance</strong>
              <span>{metrics.coi_response_rate}%</span>
            </div>
            <div className="upload-progress-bar"><span style={{ width: `${metrics.coi_response_rate}%` }} /></div>
          </div>
        </div>

        <div className="disclosure-summary" style={{ marginTop: 18 }}>
          <div><span>Originality Flags Audited</span><strong>{metrics.originality_flags_resolved} / {metrics.originality_flags_total} resolved</strong></div>
          <div><span>Appeals, Corrections &amp; Retractions Logged</span><strong>{metrics.appeals_and_corrections} record(s)</strong></div>
          <div><span>Publication Ethics &amp; Policies</span><strong>10/10 published at /policies</strong></div>
          <div><span>Registered Researcher Profiles</span><strong>{metrics.profiles_total} account(s)</strong></div>
        </div>
      </section>

      {/* Editable Scopus Readiness Checklist */}
      <section className="app-card">
        <div className="app-card-head">
          <div>
            <h2>Scopus Readiness Checklist ({compliantCount}/{checklist.length} Compliant)</h2>
            <p>Editorial evaluation criteria required for formal Scopus Title Evaluation. Select a status to update readiness tracking.</p>
          </div>
        </div>
        <div className="live-table-wrap desktop-table-only">
          <table className="live-table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Evaluation Criterion</th>
                <th>Scopus Benchmark</th>
                <th>Status</th>
                <th>Live Portal Evidence</th>
              </tr>
            </thead>
            <tbody>
              {effectiveChecklist.map((item) => (
                <tr key={item.id}>
                  <td><strong>{item.category}</strong></td>
                  <td>{item.criterion}</td>
                  <td><small>{item.target}</small></td>
                  <td>
                    <select
                      className="ticket-filter-select"
                      style={{
                        padding: "4px 8px",
                        fontSize: 12,
                        borderRadius: 6,
                        fontWeight: 600,
                        backgroundColor:
                          item.status === "Compliant" ? "#dcfce7" : item.status === "In progress" ? "#fef3c7" : "#fee2e2",
                        color:
                          item.status === "Compliant" ? "#166534" : item.status === "In progress" ? "#92400e" : "#991b1b",
                        borderColor:
                          item.status === "Compliant" ? "#86efac" : item.status === "In progress" ? "#fcd34d" : "#fca5a5",
                      }}
                      value={item.status}
                      onChange={(e) => handleStatusChange(item.id, e.target.value as ChecklistItem["status"])}
                      aria-label={`Status for ${item.criterion}`}
                    >
                      <option value="Compliant" disabled={item.id === "c5" && hasUnresolvedFlags}>
                        {item.id === "c5" && hasUnresolvedFlags ? "Compliant (blocked: unresolved flags)" : "Compliant"}
                      </option>
                      <option value="In progress">In progress</option>
                      <option value="Needs attention">Needs attention</option>
                    </select>
                  </td>
                  <td><small>{item.evidence}</small></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mobile-card-list" role="list" aria-label="Scopus readiness checklist">
          {effectiveChecklist.map((item) => (
            <article key={item.id} className="mobile-data-card" role="listitem">
              <div className="mobile-card-top">
                <span className="detail-meta-pill">{item.category}</span>
              </div>
              <strong className="mobile-data-title">{item.criterion}</strong>
              <p className="mobile-sub-meta">Benchmark: {item.target}</p>
              <p className="mobile-data-detail">Evidence: {item.evidence}</p>
              <label className="mobile-inline-select-label">
                <span>Readiness status</span>
                <select
                  className="ticket-filter-select mobile-full-select"
                  style={{
                    backgroundColor:
                      item.status === "Compliant" ? "#dcfce7" : item.status === "In progress" ? "#fef3c7" : "#fee2e2",
                    color:
                      item.status === "Compliant" ? "#166534" : item.status === "In progress" ? "#92400e" : "#991b1b",
                    borderColor:
                      item.status === "Compliant" ? "#86efac" : item.status === "In progress" ? "#fcd34d" : "#fca5a5",
                  }}
                  value={item.status}
                  onChange={(e) => handleStatusChange(item.id, e.target.value as ChecklistItem["status"])}
                  aria-label={`Mobile status for ${item.criterion}`}
                >
                  <option value="Compliant" disabled={item.id === "c5" && hasUnresolvedFlags}>
                    {item.id === "c5" && hasUnresolvedFlags ? "Compliant (blocked: unresolved flags)" : "Compliant"}
                  </option>
                  <option value="In progress">In progress</option>
                  <option value="Needs attention">Needs attention</option>
                </select>
              </label>
            </article>
          ))}
        </div>
      </section>

      <section className="app-card">
        <div className="app-card-head">
          <div>
            <h2>Author Geographical Distribution</h2>
            <p>International diversity of registered researchers across countries.</p>
          </div>
        </div>
        {metrics.author_countries.length ? (
          <>
            <div className="live-table-wrap desktop-table-only">
              <table className="live-table">
                <thead>
                  <tr>
                    <th>Country</th>
                    <th>Researchers</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.author_countries.map((c) => (
                    <tr key={c.country}>
                      <td><strong>{c.country}</strong></td>
                      <td className="num-cell">{c.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mobile-card-list" role="list" aria-label="Author geographical distribution">
              {metrics.author_countries.map((c) => (
                <article key={c.country} className="mobile-data-card mobile-data-card-compact" role="listitem">
                  <div className="mobile-card-top">
                    <strong className="mobile-data-title">{c.country}</strong>
                    <span className="detail-meta-pill num-cell">{c.count} researcher{c.count === 1 ? "" : "s"}</span>
                  </div>
                </article>
              ))}
            </div>
          </>
        ) : (
          <p className="muted-note" style={{ padding: "16px 20px" }}>No researcher country data recorded yet.</p>
        )}
      </section>
    </>
  );
}
