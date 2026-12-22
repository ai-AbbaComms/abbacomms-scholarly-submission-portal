"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState, useTransition } from "react";
import { resolveSimilarityFlagAction, runOriginalityCheckAction } from "../../lib/workflow-actions";
import { formatWatDateTime, type PortalRole } from "../../lib/portal-types";

export type SimilarityFlagRow = {
  id: string;
  submission_id: string;
  matched_submission_id: string | null;
  match_type: "title_overlap" | "abstract_overlap" | "concurrent_cross_programme" | "exact_file_hash" | "same_author_overlap";
  similarity_score: number;
  details: string | null;
  status: "Pending review" | "Cleared" | "Extension verified" | "Rejected as duplicate";
  editorial_note: string | null;
  reviewed_at: string | null;
  created_at: string;
};

const MATCH_LABELS: Record<SimilarityFlagRow["match_type"], string> = {
  title_overlap: "Title overlap",
  abstract_overlap: "Abstract overlap",
  concurrent_cross_programme: "Concurrent AICIC/AJIC submission",
  exact_file_hash: "Exact file fingerprint (SHA-256)",
  same_author_overlap: "Related author work across programmes",
};

export function OriginalityPanel({
  role,
  submissionId,
  flags,
  disclosures,
}: {
  role: PortalRole;
  submissionId: string;
  flags: SimilarityFlagRow[];
  disclosures: {
    funding_statement?: string | null;
    coi_declaration?: string | null;
    ai_use_disclosure?: string | null;
    related_publications_disclosed?: boolean;
    related_publications_note?: string | null;
    extension_explanation?: string | null;
  };
}) {
  const router = useRouter();
  const [notice, setNotice] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function handleRerun() {
    setNotice(null);
    startTransition(async () => {
      const res = await runOriginalityCheckAction(submissionId);
      setNotice(
        res.ok
          ? { type: "ok", text: res.message || "Originality check completed." }
          : { type: "error", text: res.error }
      );
      if (res.ok) router.refresh();
    });
  }

  function handleResolve(e: FormEvent<HTMLFormElement>, flagId: string) {
    e.preventDefault();
    setNotice(null);
    const fd = new FormData(e.currentTarget);
    const status = String(fd.get("status") || "Cleared") as SimilarityFlagRow["status"];
    const editorialNote = String(fd.get("editorial_note") || "");
    startTransition(async () => {
      const res = await resolveSimilarityFlagAction({
        flagId,
        submissionId,
        status,
        editorialNote,
      });
      setNotice(res.ok ? { type: "ok", text: res.message || "Disposition recorded." } : { type: "error", text: res.error });
      if (res.ok) router.refresh();
    });
  }

  const pendingFlags = flags.filter((f) => f.status === "Pending review").length;

  return (
    <section className="app-card">
      <div className="app-card-head">
        <div>
          <h2>Originality &amp; Duplicate-Prevention Check</h2>
          <p>Cross-programme overlap screening across AICIC 2027 &amp; AJIC records (titles, abstracts, authors, and SHA-256 file hashes).</p>
        </div>
        <button type="button" className="button outline" disabled={pending} onClick={handleRerun}>
          {pending ? "Scanning…" : "Run originality check"}
        </button>
      </div>

      {notice && <p className={`inline-feedback ${notice.type}`} role="status" style={{ marginBottom: 14 }}>{notice.text}</p>}

      {/* Author Ethics & Related-Work Disclosures */}
      <div className="disclosure-summary">
        <div>
          <span>Funding statement</span>
          <strong>{disclosures.funding_statement || "None declared"}</strong>
        </div>
        <div>
          <span>Conflict of interest</span>
          <strong>{disclosures.coi_declaration || "No conflicts declared"}</strong>
        </div>
        <div>
          <span>Generative AI use</span>
          <strong>{disclosures.ai_use_disclosure || "None declared"}</strong>
        </div>
        <div>
          <span>Related publications</span>
          <strong>
            {disclosures.related_publications_disclosed
              ? disclosures.related_publications_note || "Disclosed by author"
              : "None disclosed"}
          </strong>
        </div>
        {disclosures.extension_explanation && (
          <div style={{ gridColumn: "1 / -1" }}>
            <span>Substantive extension explanation</span>
            <strong>{disclosures.extension_explanation}</strong>
          </div>
        )}
      </div>

      {flags.length === 0 ? (
        <div className="callout-box highlight" style={{ marginTop: 14 }}>
          <strong>✓ No overlap flags detected</strong>
          <p>Automated screening found no duplicate titles, overlapping abstracts, or identical file hashes across AICIC and AJIC.</p>
        </div>
      ) : (
        <div className="similarity-flag-list">
          {pendingFlags > 0 && (
            <div className="live-alert" role="status">
              <strong>{pendingFlags} overlap flag(s) awaiting editorial assessment</strong>
              <span>Similarity flags trigger human editorial assessment; final decisions remain with authorised editors.</span>
            </div>
          )}

          {flags.map((flag) => (
            <article key={flag.id} className="similarity-flag-card">
              <div className="similarity-flag-head">
                <div>
                  <span className={`status-pill ${flag.status === "Cleared" || flag.status === "Extension verified" ? "green" : flag.status === "Rejected as duplicate" ? "red" : "gold"}`}>
                    {flag.status}
                  </span>
                  <span className="detail-meta-pill">{MATCH_LABELS[flag.match_type]}</span>
                  <span className="detail-meta-pill">{Number(flag.similarity_score).toFixed(0)}% match</span>
                </div>
                {flag.matched_submission_id && (
                  <Link
                    href={`/workspace/${role}/submissions/${flag.matched_submission_id}`}
                    className="account-text-link"
                  >
                    Inspect matched record →
                  </Link>
                )}
              </div>

              <p style={{ margin: "6px 0 0", fontSize: 13.5 }}>{flag.details}</p>

              {flag.editorial_note && (
                <p className="muted-note">
                  <strong>Editorial decision note:</strong> {flag.editorial_note}
                  {flag.reviewed_at ? ` · ${formatWatDateTime(flag.reviewed_at)}` : ""}
                </p>
              )}

              <form className="portal-form" style={{ marginTop: 10 }} onSubmit={(e) => handleResolve(e, flag.id)}>
                <div className="form-grid-2">
                  <label className="form-field">
                    <span>Editorial disposition</span>
                    <select name="status" defaultValue={flag.status}>
                      <option value="Pending review">Pending review</option>
                      <option value="Cleared">Cleared (distinct scholarship)</option>
                      <option value="Extension verified">Extension verified (valid AICIC → AJIC extension)</option>
                      <option value="Rejected as duplicate">Rejected as duplicate / overlapping publication</option>
                    </select>
                  </label>
                  <label className="form-field">
                    <span>Editorial explanation (recorded in audit trail)</span>
                    <input
                      name="editorial_note"
                      required
                      minLength={5}
                      defaultValue={flag.editorial_note || ""}
                      placeholder="Explain editorial assessment of this overlap…"
                    />
                  </label>
                </div>
                <div className="form-actions">
                  <button type="submit" className="button primary" disabled={pending}>
                    Record disposition
                  </button>
                </div>
              </form>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
