"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState, useTransition } from "react";
import { upsertProductionRecordAction } from "../../lib/workflow-actions";
import { formatWatDateTime, type ProgrammeCode } from "../../lib/portal-types";

export type ProductionRecordRow = {
  submission_id: string;
  programme_code: ProgrammeCode;
  production_stage: "Awaiting production" | "Metadata verified" | "Author proof sent" | "Proof approved" | "Ready to publish" | "Published";
  final_files_verified: boolean;
  metadata_verified: boolean;
  duplicate_gate_passed: boolean;
  volume: string | null;
  issue: string | null;
  article_identifier: string | null;
  doi: string | null;
  published_at: string | null;
};

export function ProductionPanel({
  submission,
  authors,
  record,
}: {
  submission: { id: string; reference: string; programme_code: ProgrammeCode; title: string };
  authors: { display_name: string }[];
  record: ProductionRecordRow | null;
}) {
  const router = useRouter();
  const [stage, setStage] = useState<ProductionRecordRow["production_stage"]>(record?.production_stage || "Awaiting production");
  const [finalFiles, setFinalFiles] = useState(Boolean(record?.final_files_verified));
  const [metaVerified, setMetaVerified] = useState(Boolean(record?.metadata_verified));
  const [dupGate, setDupGate] = useState(Boolean(record?.duplicate_gate_passed));
  const [volume, setVolume] = useState(record?.volume || "");
  const [issue, setIssue] = useState(record?.issue || "");
  const [articleId, setArticleId] = useState(record?.article_identifier || submission.reference);
  const [doi, setDoi] = useState(record?.doi || "");
  const [notice, setNotice] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [copied, setCopied] = useState("");
  const [pending, startTransition] = useTransition();

  const year = record?.published_at ? new Date(record.published_at).getUTCFullYear() : 2027;
  const authorList = authors.map((a) => a.display_name).join(", ") || "AbbaComms Author";
  const venue =
    submission.programme_code === "AICIC"
      ? "Proceedings of the AbbaComms International Conference on Innovation & Communication (AICIC 2027)"
      : "AbbaComms Journal of Innovation & Communication (AJIC)";

  const apaCitation = `${authorList} (${year}). ${submission.title}. ${venue}${volume ? `, ${volume}` : ""}${issue ? `(${issue})` : ""}${doi ? `. https://doi.org/${doi}` : "."}`;
  const bibtexCitation = `@${submission.programme_code === "AICIC" ? "inproceedings" : "article"}{${submission.reference.toLowerCase().replace(/[^a-z0-9]/g, "")},\n  title = {${submission.title}},\n  author = {${authors.map((a) => a.display_name).join(" and ")}},\n  ${submission.programme_code === "AICIC" ? "booktitle" : "journal"} = {${venue}},\n  year = {${year}}${volume ? `,\n  volume = {${volume}}` : ""}${issue ? `,\n  number = {${issue}}` : ""}${doi ? `,\n  doi = {${doi}}` : ""}\n}`;

  const risCitation = [
    `TY  - ${submission.programme_code === "AICIC" ? "CONF" : "JOUR"}`,
    `TI  - ${submission.title}`,
    ...authors.map((a) => `AU  - ${a.display_name}`),
    `JO  - ${venue}`,
    `PY  - ${year}`,
    volume ? `VL  - ${volume}` : "",
    issue ? `IS  - ${issue}` : "",
    doi ? `DO  - ${doi}` : "",
    `AN  - ${articleId || submission.reference}`,
    "ER  -",
  ]
    .filter(Boolean)
    .join("\r\n");

  function downloadRis() {
    const blob = new Blob([risCitation], { type: "application/x-research-info-systems;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${submission.reference.toLowerCase()}.ris`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleSave(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    startTransition(async () => {
      const res = await upsertProductionRecordAction({
        submissionId: submission.id,
        productionStage: stage,
        finalFilesVerified: finalFiles,
        metadataVerified: metaVerified,
        duplicateGatePassed: dupGate,
        volume,
        issue,
        articleIdentifier: articleId,
        doi,
      });
      setNotice(res.ok ? { type: "ok", text: res.message || "Production record updated." } : { type: "error", text: res.error });
      if (res.ok) router.refresh();
    });
  }

  async function copyCitation(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied(""), 1800);
    } catch {}
  }

  return (
    <section className="app-card action-highlight">
      <div className="app-card-head">
        <div>
          <h2>{submission.programme_code === "AICIC" ? "AICIC Proceedings Production" : "AJIC Journal Production"}</h2>
          <p>Verify final files, metadata, author proof approval, DOI/identifiers, and the mandatory final duplicate-publication gate.</p>
        </div>
        <span className={`status-pill ${stage === "Published" ? "green" : "blue"}`}>{stage}</span>
      </div>

      {record?.published_at && (
        <div className="callout-box highlight" style={{ marginTop: 0, marginBottom: 16 }}>
          <strong>Published on {formatWatDateTime(record.published_at)}</strong>
          <p>{apaCitation}</p>
        </div>
      )}

      <form className="portal-form" onSubmit={handleSave}>
        <label className="form-field">
          <span>Production stage</span>
          <select value={stage} onChange={(e) => setStage(e.target.value as ProductionRecordRow["production_stage"])}>
            <option value="Awaiting production">Awaiting production</option>
            <option value="Metadata verified">Metadata verified</option>
            <option value="Author proof sent">Author proof sent</option>
            <option value="Proof approved">Proof approved</option>
            <option value="Ready to publish">Ready to publish</option>
            <option value="Published">Published (requires all 3 verification gates)</option>
          </select>
        </label>

        <div className="form-grid-2">
          <label className="form-field">
            <span>Volume</span>
            <input value={volume} onChange={(e) => setVolume(e.target.value)} placeholder="e.g. Vol. 2" />
          </label>
          <label className="form-field">
            <span>Issue / Edition</span>
            <input value={issue} onChange={(e) => setIssue(e.target.value)} placeholder="e.g. Issue 1 (April 2027)" />
          </label>
          <label className="form-field">
            <span>Article / Paper Identifier</span>
            <input value={articleId} onChange={(e) => setArticleId(e.target.value)} />
          </label>
          <label className="form-field">
            <span>DOI (when registered)</span>
            <input value={doi} onChange={(e) => setDoi(e.target.value)} placeholder="e.g. 10.xxxxx/ajic.2027.001" />
          </label>
        </div>

        <label className="form-check">
          <input type="checkbox" checked={finalFiles} onChange={(e) => setFinalFiles(e.target.checked)} />
          <span>Camera-ready final files verified (formatting, figures, references)</span>
        </label>
        <label className="form-check">
          <input type="checkbox" checked={metaVerified} onChange={(e) => setMetaVerified(e.target.checked)} />
          <span>Article metadata verified (title, abstract, keywords, authors, affiliations, ORCID iDs)</span>
        </label>
        <label className="form-check">
          <input type="checkbox" checked={dupGate} onChange={(e) => setDupGate(e.target.checked)} />
          <span><strong>Mandatory Final Duplicate-Publication Gate passed</strong> (no unresolved AICIC/AJIC overlap flags)</span>
        </label>

        {notice && <p className={`inline-feedback ${notice.type}`} role="status">{notice.text}</p>}

        <div className="form-actions">
          <button type="submit" className="button primary" disabled={pending}>
            {pending ? "Saving production record…" : "Save production status"}
          </button>
          <button type="button" className="button outline" onClick={() => copyCitation("APA", apaCitation)}>
            {copied === "APA" ? "✓ Copied APA" : "Copy APA citation"}
          </button>
          <button type="button" className="button outline" onClick={() => copyCitation("BibTeX", bibtexCitation)}>
            {copied === "BibTeX" ? "✓ Copied BibTeX" : "Copy BibTeX"}
          </button>
          <button type="button" className="button outline" onClick={downloadRis}>
            Download RIS (.ris) ↓
          </button>
        </div>
      </form>
    </section>
  );
}
