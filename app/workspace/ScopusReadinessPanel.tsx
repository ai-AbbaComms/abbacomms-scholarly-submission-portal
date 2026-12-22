"use client";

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

export function ScopusReadinessPanel({ metrics }: { metrics: ScopusMetrics | null }) {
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
          <span>Published Records</span>
          <strong>{metrics.published_ajic + metrics.published_aicic}</strong>
          <small>{metrics.published_ajic} AJIC · {metrics.published_aicic} AICIC</small>
        </article>
      </section>

      <section className="app-card">
        <div className="app-card-head">
          <div>
            <h2>Scopus Editorial Evidence &amp; Metadata Completeness</h2>
            <p>Live evidence of editorial governance, metadata hygiene, and publication integrity supporting future AJIC Scopus evaluation.</p>
          </div>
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

      <section className="app-card">
        <div className="app-card-head">
          <div>
            <h2>Author Geographical Distribution</h2>
            <p>International diversity of registered researchers across countries.</p>
          </div>
        </div>
        {metrics.author_countries.length ? (
          <div className="live-table-wrap">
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
        ) : (
          <p className="muted-note">No researcher country data recorded yet.</p>
        )}
      </section>
    </>
  );
}
