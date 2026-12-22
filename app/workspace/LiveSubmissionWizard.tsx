"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState, useTransition } from "react";
import { createSubmissionAction } from "../../lib/workflow-actions";
import type { ProgrammeCode, PublicProgrammeInfo } from "../../lib/portal-types";

type CoauthorInput = { display_name: string; email: string; affiliation: string };

export function LiveSubmissionWizard({
  defaultProgramme = "AICIC",
  programmes,
  authorName,
  authorEmail,
  sourceSubmission,
  onClose,
}: {
  defaultProgramme?: ProgrammeCode;
  programmes: Record<ProgrammeCode, PublicProgrammeInfo>;
  authorName: string;
  authorEmail: string;
  sourceSubmission?: { id: string; reference: string; title: string; abstract: string; keywords: string } | null;
  onClose?: () => void;
}) {
  const router = useRouter();
  const [programme, setProgramme] = useState<ProgrammeCode>(sourceSubmission ? "AJIC" : defaultProgramme);
  const currentProg = programmes[programme];
  const [trackId, setTrackId] = useState(currentProg.tracks[0]?.id || "");
  const [category, setCategory] = useState(currentProg.categories[0] || "Full paper");
  const [title, setTitle] = useState(sourceSubmission ? `${sourceSubmission.title} (Extended Journal Version)` : "");
  const [abstract, setAbstract] = useState(sourceSubmission?.abstract || "");
  const [keywords, setKeywords] = useState(sourceSubmission?.keywords || "");
  const [wordCount, setWordCount] = useState("4500");
  const [coauthors, setCoauthors] = useState<CoauthorInput[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [originality, setOriginality] = useState(false);
  const abstractWords = abstract.trim() ? abstract.trim().split(/\s+/).length : 0;

  function pickFile(candidate: File | null) {
    if (!candidate) return;
    if (!/\.(pdf|doc|docx)$/i.test(candidate.name)) {
      setError("Only PDF, DOC, or DOCX manuscript files are accepted.");
      return;
    }
    if (candidate.size > 25 * 1024 * 1024) {
      setError("Manuscript file exceeds the 25 MB maximum size limit.");
      return;
    }
    setError("");
    setFile(candidate);
  }
  const [step, setStep] = useState<"details" | "review" | "receipt">("details");
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<{ id: string; reference: string; fileName: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function switchProgramme(next: ProgrammeCode) {
    setProgramme(next);
    setTrackId(programmes[next].tracks[0]?.id || "");
    setCategory(programmes[next].categories[0] || "");
  }

  function addCoauthor() {
    setCoauthors((prev) => [...prev, { display_name: "", email: "", affiliation: "" }]);
  }

  function updateCoauthor(index: number, field: keyof CoauthorInput, value: string) {
    setCoauthors((prev) => prev.map((c, i) => (i === index ? { ...c, [field]: value } : c)));
  }

  function removeCoauthor(index: number) {
    setCoauthors((prev) => prev.filter((_, i) => i !== index));
  }

  function handleReview(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!trackId) {
      setError("No active track is configured for this programme yet. Please contact the administrator.");
      return;
    }
    if (!file) {
      setError("Please select your manuscript file (PDF, DOC, or DOCX).");
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setError("Manuscript file exceeds the 25 MB limit.");
      return;
    }
    setStep("review");
  }

  function handleFinalSubmit() {
    if (!file) return;
    setError("");
    startTransition(async () => {
      const res = await createSubmissionAction({
        programme,
        trackId,
        category,
        title,
        abstract,
        keywords,
        wordCount: Math.max(1, Number(wordCount) || 1),
        originalityDeclared: originality,
        coauthors: coauthors.filter((c) => c.display_name.trim().length > 0),
        sourceSubmissionId: sourceSubmission?.id || null,
      });

      if (!res.ok || !res.data) {
        setError(res.ok ? "Submission failed." : res.error);
        return;
      }

      const uploadForm = new FormData();
      uploadForm.set("submissionId", res.data.id);
      uploadForm.set("fileKind", "manuscript");
      uploadForm.set("file", file);

      const uploadRes = await fetch("/api/files/upload", { method: "POST", body: uploadForm });
      if (!uploadRes.ok) {
        const payload = await uploadRes.json().catch(() => ({ error: "File upload failed." }));
        setError(`Submission ${res.data.reference} was created, but file upload failed: ${payload.error}. You can retry uploading from the submission page.`);
        setReceipt({ id: res.data.id, reference: res.data.reference, fileName: "Upload pending" });
        setStep("receipt");
        return;
      }

      setReceipt({ id: res.data.id, reference: res.data.reference, fileName: file.name });
      setStep("receipt");
      router.refresh();
    });
  }

  const selectedTrackName = currentProg.tracks.find((t) => t.id === trackId)?.name || "Selected track";

  return (
    <section className="live-panel wizard-panel">
      <div className="live-panel-heading">
        <div>
          <h2>
            {step === "details"
              ? "Manuscript details"
              : step === "review"
                ? "Review and confirm submission"
                : "Submission confirmed"}
          </h2>
          <p>
            {sourceSubmission
              ? `Independent AJIC journal submission following AICIC invitation (${sourceSubmission.reference}).`
              : "Complete the details below and attach your manuscript file to receive an official reference number."}
          </p>
        </div>
      </div>

      <div className="wizard-steps" aria-label="Submission steps">
        <span className={step === "details" ? "current" : "complete"}>1. Manuscript details</span>
        <span className={step === "review" ? "current" : step === "receipt" ? "complete" : ""}>2. Review &amp; verify</span>
        <span className={step === "receipt" ? "current" : ""}>3. Official receipt</span>
      </div>

      {error && <div className="live-alert" role="alert"><strong>Action needed</strong><span>{error}</span></div>}

      {step === "details" && (
        <form onSubmit={handleReview} className="portal-form">
          <div className="form-grid-2">
            <label className="form-field">
              <span>Programme</span>
              <select
                value={programme}
                disabled={!!sourceSubmission}
                onChange={(e) => switchProgramme(e.target.value as ProgrammeCode)}
              >
                <option value="AICIC">AICIC 2027 Conference</option>
                <option value="AJIC">AJIC Journal</option>
              </select>
            </label>
            <label className="form-field">
              <span>Submission category</span>
              <select value={category} onChange={(e) => setCategory(e.target.value)} required>
                {currentProg.categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="form-field">
            <span>{programme === "AICIC" ? "Conference track" : "Journal subject area"}</span>
            <select value={trackId} onChange={(e) => setTrackId(e.target.value)} required>
              {currentProg.tracks.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </label>

          <div className="form-grid-2">
            <label className="form-field">
              <span>Corresponding author</span>
              <input value={authorName} readOnly />
            </label>
            <label className="form-field">
              <span>Contact email</span>
              <input value={authorEmail} readOnly />
            </label>
          </div>

          <div className="coauthors-box">
            <div className="coauthors-head">
              <strong>Co-authors (optional)</strong>
              <button type="button" className="btn-subtle" onClick={addCoauthor}>+ Add co-author</button>
            </div>
            {coauthors.map((c, idx) => (
              <div className="coauthor-row" key={idx}>
                <input
                  placeholder="Full name"
                  value={c.display_name}
                  onChange={(e) => updateCoauthor(idx, "display_name", e.target.value)}
                  required
                />
                <input
                  type="email"
                  placeholder="Email address"
                  value={c.email}
                  onChange={(e) => updateCoauthor(idx, "email", e.target.value)}
                />
                <input
                  placeholder="Affiliation"
                  value={c.affiliation}
                  onChange={(e) => updateCoauthor(idx, "affiliation", e.target.value)}
                />
                <button type="button" className="btn-remove" onClick={() => removeCoauthor(idx)}>Remove</button>
              </div>
            ))}
          </div>

          <label className="form-field">
            <span>Manuscript title</span>
            <input required minLength={5} maxLength={240} value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>

          <label className="form-field">
            <span className="field-label-split">
              <span>Abstract</span>
              <small className="word-counter">{abstractWords} {abstractWords === 1 ? "word" : "words"}</small>
            </span>
            <textarea required minLength={20} rows={5} value={abstract} onChange={(e) => setAbstract(e.target.value)} />
          </label>

          <div className="form-grid-2">
            <label className="form-field">
              <span>Keywords (comma-separated)</span>
              <input required placeholder="e.g. digital inclusion, rural broadband, policy" value={keywords} onChange={(e) => setKeywords(e.target.value)} />
            </label>
            <label className="form-field">
              <span>Estimated word count</span>
              <input type="number" min={100} max={50000} required value={wordCount} onChange={(e) => setWordCount(e.target.value)} />
            </label>
          </div>

          <div className="form-field">
            <span>Manuscript file (PDF, DOC, or DOCX · max 25 MB)</span>
            <label
              className={`upload-dropzone ${dragOver ? "dragging" : ""} ${file ? "has-file" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                pickFile(e.dataTransfer.files?.[0] || null);
              }}
            >
              <input
                type="file"
                accept=".pdf,.doc,.docx"
                className="sr-only"
                onChange={(e) => pickFile(e.target.files?.[0] || null)}
              />
              {file ? (
                <div className="upload-selected">
                  <span className="upload-badge">FILE READY</span>
                  <strong>{file.name}</strong>
                  <small>{(file.size / (1024 * 1024)).toFixed(2)} MB · Click or drop another file to replace</small>
                </div>
              ) : (
                <div className="upload-empty">
                  <span className="upload-icon" aria-hidden="true">↑</span>
                  <strong>Click to upload or drag and drop your manuscript</strong>
                  <small>PDF, DOC, or DOCX up to 25 MB · Stored in private encrypted storage</small>
                </div>
              )}
            </label>
          </div>

          <label className="form-check">
            <input type="checkbox" required checked={originality} onChange={(e) => setOriginality(e.target.checked)} />
            <span>
              I confirm that this manuscript is original work, has not been published elsewhere, and complies with {programme} anonymity and ethical standards.
            </span>
          </label>

          <div className="form-actions">
            <button type="submit" className="button primary">Review submission →</button>
          </div>
        </form>
      )}

      {step === "review" && (
        <div className="review-summary-wrap">
          <dl className="summary-dl">
            <div><dt>Programme</dt><dd>{programme === "AICIC" ? "AICIC 2027 Conference" : "AJIC Journal"}</dd></div>
            <div><dt>Track / Subject</dt><dd>{selectedTrackName}</dd></div>
            <div><dt>Category</dt><dd>{category}</dd></div>
            <div><dt>Corresponding author</dt><dd>{authorName} ({authorEmail})</dd></div>
            {coauthors.length > 0 && (
              <div><dt>Co-authors</dt><dd>{coauthors.map((c) => c.display_name).filter(Boolean).join(", ")}</dd></div>
            )}
            <div><dt>Title</dt><dd><strong>{title}</strong></dd></div>
            <div><dt>Keywords</dt><dd>{keywords}</dd></div>
            <div><dt>Word count</dt><dd>{wordCount}</dd></div>
            <div><dt>Manuscript file</dt><dd>{file?.name}</dd></div>
            <div><dt>Abstract</dt><dd>{abstract}</dd></div>
          </dl>
          <div className="form-actions">
            <button type="button" className="button primary" disabled={pending} onClick={handleFinalSubmit}>
              {pending ? "Submitting & uploading manuscript…" : "Confirm & submit manuscript"}
            </button>
            <button type="button" className="button outline" disabled={pending} onClick={() => setStep("details")}>
              ← Back to edit
            </button>
          </div>
        </div>
      )}

      {step === "receipt" && receipt && (
        <div className="receipt-box">
          <div className="receipt-badge">✓ Submission confirmed</div>
          <h3>Reference: {receipt.reference}</h3>
          <p><strong>{title}</strong></p>
          <p>
            Programme: {programme} · File: {receipt.fileName} · Status: <strong>Screening</strong>
          </p>
          <p className="muted-note">
            A confirmation has been queued for <strong>{authorEmail}</strong>. You can track screening, peer review, and committee decisions from your submissions list.
          </p>
          <div className="form-actions">
            <Link href={`/workspace/author/submissions/${receipt.id}`} className="button primary">
              Open submission →
            </Link>
            <Link href="/workspace/author" className="button outline" onClick={onClose}>
              Back to My Submissions
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}
