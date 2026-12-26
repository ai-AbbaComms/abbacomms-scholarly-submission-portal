"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState, useTransition } from "react";
import { cancelUnattachedSubmissionAction, createSubmissionAction } from "../../lib/workflow-actions";
import {
  isProgrammeIntakeOpen,
  type ProgrammeCode,
  type PublicProgrammeInfo,
} from "../../lib/portal-types";

type CoauthorInput = { display_name: string; email: string; affiliation: string };
const DRAFT_KEY = "abbacomms-submission-draft-v2";
const AICIC_OPENS_AT_ISO = "2027-01-16T00:00:00+01:00";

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
  const [wordCount, setWordCount] = useState("");
  const [coauthors, setCoauthors] = useState<CoauthorInput[]>([]);

  // CEO-mandated ethics & originality disclosures (un-prefilled with example guidance)
  const [fundingStatement, setFundingStatement] = useState("");
  const [coiDeclaration, setCoiDeclaration] = useState("");
  const [aiUseDisclosure, setAiUseDisclosure] = useState("");
  const [relatedDisclosed, setRelatedDisclosed] = useState(Boolean(sourceSubmission));
  const [relatedNote, setRelatedNote] = useState(
    sourceSubmission ? `Extended version of AICIC 2027 conference paper ${sourceSubmission.reference}.` : ""
  );
  const [extensionExplanation, setExtensionExplanation] = useState("");

  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [originality, setOriginality] = useState(false);
  const [step, setStep] = useState<"details" | "review" | "receipt">("details");
  const [error, setError] = useState("");
  const [validationErrors, setValidationErrors] = useState<{ id: string; message: string }[]>([]);
  const [draftNotice, setDraftNotice] = useState("");
  const [receipt, setReceipt] = useState<{ id: string; reference: string; fileName: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const abstractWords = abstract.trim() ? abstract.trim().split(/\s+/).length : 0;
  const programmeDraftOnly = !isProgrammeIntakeOpen(programme, currentProg.review_policy, currentProg.deadline_at);
  const ajicOpenNow = isProgrammeIntakeOpen("AJIC", programmes.AJIC.review_policy, programmes.AJIC.deadline_at);

  const missingRequiredCount = [
    !trackId,
    title.trim().length < 5,
    abstract.trim().length < 20,
    !keywords.trim(),
    !wordCount.trim() || Number(wordCount) < 100,
    !coiDeclaration.trim(),
    !aiUseDisclosure.trim(),
    relatedDisclosed && relatedNote.trim().length < 5,
    !file,
    !originality,
  ].filter(Boolean).length;
  const isFormComplete = missingRequiredCount === 0;

  // Restore saved draft if not starting from an AICIC->AJIC invitation
  useEffect(() => {
    if (sourceSubmission) return;
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as Record<string, unknown>;
      if (saved.programme === "AICIC" || saved.programme === "AJIC") {
        setProgramme(saved.programme);
      }
      if (typeof saved.title === "string" && saved.title) setTitle(saved.title);
      if (typeof saved.abstract === "string" && saved.abstract) setAbstract(saved.abstract);
      if (typeof saved.keywords === "string" && saved.keywords) setKeywords(saved.keywords);
      if (typeof saved.wordCount === "string" && saved.wordCount) setWordCount(saved.wordCount);
      if (typeof saved.fundingStatement === "string") setFundingStatement(saved.fundingStatement);
      if (typeof saved.coiDeclaration === "string" && saved.coiDeclaration) setCoiDeclaration(saved.coiDeclaration);
      if (typeof saved.aiUseDisclosure === "string" && saved.aiUseDisclosure) setAiUseDisclosure(saved.aiUseDisclosure);
      if (typeof saved.relatedDisclosed === "boolean") setRelatedDisclosed(saved.relatedDisclosed);
      if (typeof saved.relatedNote === "string") setRelatedNote(saved.relatedNote);
      if (typeof saved.extensionExplanation === "string") setExtensionExplanation(saved.extensionExplanation);
      if (Array.isArray(saved.coauthors)) setCoauthors(saved.coauthors as CoauthorInput[]);
      setDraftNotice("Saved draft restored. Re-attach your manuscript file when ready to submit.");
    } catch {
      // Ignore corrupt draft
    }
  }, [sourceSubmission]);

  function saveDraft() {
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          programme,
          trackId,
          category,
          title,
          abstract,
          keywords,
          wordCount,
          coauthors,
          fundingStatement,
          coiDeclaration,
          aiUseDisclosure,
          relatedDisclosed,
          relatedNote,
          extensionExplanation,
        })
      );
      setDraftNotice("Draft saved on this device. You can safely leave and resume later.");
    } catch {
      setDraftNotice("Could not save draft in this browser.");
    }
  }

  function clearDraft() {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {}
    setTitle("");
    setAbstract("");
    setKeywords("");
    setCoauthors([]);
    setFundingStatement("");
    setRelatedDisclosed(false);
    setRelatedNote("");
    setExtensionExplanation("");
    setDraftNotice("Draft cleared.");
  }

  function pickFile(candidate: File | null) {
    if (!candidate) return;
    if (programme === "AJIC") {
      if (!/\.(doc|docx)$/i.test(candidate.name)) {
        setError("AJIC manuscripts must be editable Microsoft Word files (.doc or .docx) per official AJIC guidelines.");
        return;
      }
    } else if (!/\.(pdf|doc|docx)$/i.test(candidate.name)) {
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
    if (programmeDraftOnly) {
      setError(
        programme === "AICIC"
          ? "AICIC 2027 formal submissions are currently closed (scheduled to open 16 January 2027, 00:00 WAT). Use 'Save draft' to prepare your manuscript now."
          : "AJIC formal submissions are currently closed ahead of official portal launch. Use 'Save draft' to prepare your AJIC draft now."
      );
      return;
    }
    const errs: { id: string; message: string }[] = [];
    if (!trackId) {
      errs.push({ id: "field-track", message: "No active track is selected or configured for this programme." });
    }
    if (!title.trim() || title.trim().length < 5) {
      errs.push({ id: "field-title", message: "Manuscript title is required (minimum 5 characters)." });
    }
    if (!abstract.trim() || abstract.trim().length < 20) {
      errs.push({ id: "field-abstract", message: "Manuscript abstract is required (minimum 20 characters)." });
    }
    if (!keywords.trim()) {
      errs.push({ id: "field-keywords", message: "Keywords are required (comma-separated, at least 3 keywords)." });
    }
    if (!wordCount.trim() || Number(wordCount) < 100) {
      errs.push({ id: "field-wordcount", message: "Estimated word count is required (minimum 100 words)." });
    }
    if (!coiDeclaration.trim()) {
      errs.push({ id: "field-coi", message: "Conflict of interest declaration is required (state conflicts or 'None to declare')." });
    }
    if (!aiUseDisclosure.trim()) {
      errs.push({ id: "field-ai", message: "Generative AI use disclosure is required (state tools used or 'None used')." });
    }
    if (relatedDisclosed && relatedNote.trim().length < 5) {
      errs.push({ id: "field-related", message: "Related publication details are required when prior related work is indicated." });
    }
    if (!file) {
      errs.push({
        id: "field-file",
        message:
          programme === "AJIC"
            ? "Anonymised editable Microsoft Word manuscript (.doc or .docx) must be attached."
            : "Anonymised manuscript file (PDF, DOC, or DOCX) must be attached.",
      });
    }
    if (!originality) {
      errs.push({ id: "field-originality", message: "Originality & publication ethics confirmation checkbox is required." });
    }

    if (errs.length > 0) {
      setValidationErrors(errs);
      setError(`Please complete all required fields (${errs.length} item${errs.length === 1 ? "" : "s"} missing).`);
      return;
    }

    setValidationErrors([]);
    setStep("review");
  }

  function handleFinalSubmit() {
    if (!file || programmeDraftOnly || !originality) return;
    setError("");
    setUploadProgress(25);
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
        fundingStatement,
        coiDeclaration,
        aiUseDisclosure,
        relatedPublicationsDisclosed: relatedDisclosed,
        relatedPublicationsNote: relatedDisclosed ? relatedNote : "",
        extensionExplanation: relatedDisclosed ? extensionExplanation : "",
      });

      if (!res.ok || !res.data) {
        setUploadProgress(0);
        setError(res.ok ? "Submission failed." : res.error);
        return;
      }

      setUploadProgress(65);
      const uploadForm = new FormData();
      uploadForm.set("submissionId", res.data.id);
      uploadForm.set("fileKind", "manuscript");
      uploadForm.set("file", file);

      const uploadRes = await fetch("/api/files/upload", { method: "POST", body: uploadForm });

      if (!uploadRes.ok) {
        const payload = await uploadRes.json().catch(() => ({ error: "File upload could not be completed." }));
        // Roll back the unattached submission so no orphan record remains; keep the author's draft intact
        await cancelUnattachedSubmissionAction(res.data.id);
        setUploadProgress(0);
        setError(
          `Your manuscript file could not be uploaded (${payload.error || "upload error"}). No partial submission was saved and your details remain intact—please check your file and try again.`
        );
        return;
      }

      setUploadProgress(100);
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {}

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
              ? "Manuscript details & ethics declarations"
              : step === "review"
                ? "Review and confirm submission"
                : "Submission confirmed"}
          </h2>
          <p>
            {sourceSubmission
              ? `Independent AJIC journal submission following AICIC invitation (${sourceSubmission.reference}).`
              : "Complete each section below and attach your anonymized manuscript to receive an official reference number."}
          </p>
        </div>
        {step === "details" && (
          <div className="form-actions">
            <button type="button" className="btn-subtle" onClick={saveDraft}>Save draft</button>
            <button type="button" className="btn-subtle" onClick={clearDraft}>Reset</button>
          </div>
        )}
      </div>

      <div className="wizard-steps" aria-label="Submission steps">
        <span className={step === "details" ? "current" : "complete"}>1. Details &amp; declarations</span>
        <span className={step === "review" ? "current" : step === "receipt" ? "complete" : ""}>2. Review &amp; confirm</span>
        <span className={step === "receipt" ? "current" : ""}>3. Official receipt</span>
      </div>

      {draftNotice && step === "details" && (
        <p className="inline-feedback ok" role="status" style={{ marginBottom: 14 }}>{draftNotice}</p>
      )}
      {error && !validationErrors.length && (
        <div className="live-alert" role="alert"><strong>Action needed</strong><span>{error}</span></div>
      )}

      {validationErrors.length > 0 && (
        <div className="live-alert" role="alert" style={{ background: "#fee2e2", borderColor: "#ef4444", color: "#991b1b", marginBottom: 16 }}>
          <strong>Please fix the following {validationErrors.length} item{validationErrors.length === 1 ? "" : "s"} before continuing:</strong>
          <ul style={{ margin: "8px 0 0", paddingLeft: 20 }}>
            {validationErrors.map((err) => (
              <li key={err.id}>
                <a
                  href={`#${err.id}`}
                  style={{ color: "#b91c1c", textDecoration: "underline", fontWeight: 600 }}
                  onClick={(e) => {
                    e.preventDefault();
                    const el = document.getElementById(err.id);
                    el?.scrollIntoView({ behavior: "smooth" });
                    (el?.querySelector("input, select, textarea") as HTMLElement | null)?.focus();
                  }}
                >
                  {err.message}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {step === "details" && (
        <form onSubmit={handleReview} className="portal-form">
          {programmeDraftOnly && (
            <div className="callout-box" role="status" style={{ background: "#fef3c7", borderColor: "#f59e0b", color: "#92400e", marginTop: 0, marginBottom: 16 }}>
              <strong>
                {programme === "AICIC"
                  ? "Prepare AICIC Draft — Submissions Closed (Opens 16 January 2027)"
                  : "Prepare AJIC Draft — Pre-Launch Draft Mode"}
              </strong>
              <p style={{ margin: "4px 0 0" }}>
                {programme === "AICIC" ? (
                  <>
                    Formal AICIC 2027 manuscript intake opens on <strong>16 January 2027</strong> (deadline: 31 March 2027, 23:59 WAT). Prepare your details and click <strong>&ldquo;Save draft&rdquo;</strong> on this device now; final submission is disabled until intake opens.
                  </>
                ) : (
                  <>
                    AJIC online submissions are currently in pre-launch verification ahead of official opening. Review the Call for Papers, prepare your manuscript details, and click <strong>&ldquo;Save draft&rdquo;</strong> on this device now.
                  </>
                )}
              </p>
              {programme === "AICIC" && !sourceSubmission && ajicOpenNow && (
                <div style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    className="btn-subtle"
                    onClick={() => switchProgramme("AJIC")}
                  >
                    Switch to AJIC Journal
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="callout-box" style={{ marginTop: 0 }}>
            <strong>Anonymous manuscript preparation</strong>
            <p>
              Both AICIC 2027 and AJIC use double-anonymous peer review. Remove author names, affiliations, and identifying document properties from your uploaded file.{" "}
              <Link href="/policies" target="_blank" className="account-text-link">Read Publication Ethics &amp; Policies ↗</Link>
            </p>
          </div>

          <div className="form-grid-2">
            <label className="form-field">
              <span>Programme</span>
              <select
                value={programme}
                disabled={!!sourceSubmission}
                onChange={(e) => switchProgramme(e.target.value as ProgrammeCode)}
              >
                <option value="AICIC">AICIC 2027 Conference (Opens 16 January 2027 · Deadline: 31 March 2027)</option>
                <option value="AJIC">AJIC Journal (April Issue &amp; October Issue)</option>
              </select>
            </label>
            <label className="form-field">
              <span>Submission category <span className="req-star" aria-hidden="true">*</span><span className="sr-only"> (required)</span></span>
              <select value={category} onChange={(e) => setCategory(e.target.value)} required>
                {currentProg.categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="form-field" id="field-track">
            <span>
              {programme === "AICIC" ? "Official AICIC 2027 academic track" : "AJIC journal focus area"} <span className="req-star" aria-hidden="true">*</span><span className="sr-only"> (required)</span>
            </span>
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
                <input placeholder="Full name" value={c.display_name} onChange={(e) => updateCoauthor(idx, "display_name", e.target.value)} required />
                <input type="email" placeholder="Email address" value={c.email} onChange={(e) => updateCoauthor(idx, "email", e.target.value)} />
                <input placeholder="Affiliation" value={c.affiliation} onChange={(e) => updateCoauthor(idx, "affiliation", e.target.value)} />
                <button type="button" className="btn-remove" onClick={() => removeCoauthor(idx)}>Remove</button>
              </div>
            ))}
          </div>

          <label className="form-field" id="field-title">
            <span>Manuscript title <span className="req-star" aria-hidden="true">*</span><span className="sr-only"> (required)</span></span>
            <input required minLength={5} maxLength={240} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Assessing Digital Infrastructure and Civic Trust in Emerging Democracies" />
          </label>

          <label className="form-field" id="field-abstract">
            <span className="field-label-split">
              <span>Abstract <span className="req-star" aria-hidden="true">*</span><span className="sr-only"> (required)</span></span>
              <small className="word-counter">{abstractWords} {abstractWords === 1 ? "word" : "words"}</small>
            </span>
            <textarea required minLength={20} rows={5} value={abstract} onChange={(e) => setAbstract(e.target.value)} placeholder="State the background, research objectives, methodology, key findings, and scholarly implications…" />
          </label>

          <div className="form-grid-2">
            <label className="form-field" id="field-keywords">
              <span>Keywords (comma-separated) <span className="req-star" aria-hidden="true">*</span><span className="sr-only"> (required)</span></span>
              <input required placeholder="e.g. digital inclusion, AI ethics, strategic communication" value={keywords} onChange={(e) => setKeywords(e.target.value)} />
            </label>
            <label className="form-field" id="field-wordcount">
              <span className="field-label-split">
                <span>Estimated word count <span className="req-star" aria-hidden="true">*</span><span className="sr-only"> (required)</span></span>
                <small className="muted-note">
                  {category.includes("Short")
                    ? "Max 4,000 words"
                    : category.includes("Extended")
                    ? "Max 1,500 words"
                    : category.includes("Review")
                    ? "Max 10,000 words"
                    : category.includes("Case")
                    ? "Max 5,000 words"
                    : category.includes("Policy")
                    ? "Max 3,000 words"
                    : "Max 8,000 words"}
                </small>
              </span>
              <input type="number" min={100} max={50000} required placeholder="e.g. 5200" value={wordCount} onChange={(e) => setWordCount(e.target.value)} />
            </label>
          </div>

          {/* Ethics, Funding, COI, AI & Related-Publication Disclosures */}
          <div className="coauthors-box">
            <strong>Ethics, Funding &amp; Originality Disclosures</strong>
            <div className="form-grid-2">
              <label className="form-field">
                <span>Funding statement (optional)</span>
                <input
                  value={fundingStatement}
                  onChange={(e) => setFundingStatement(e.target.value)}
                  placeholder="Grant agency & number, or leave blank if unfunded"
                />
              </label>
              <label className="form-field" id="field-coi">
                <span>Conflict of interest declaration <span className="req-star" aria-hidden="true">*</span><span className="sr-only"> (required)</span></span>
                <input
                  required
                  placeholder="e.g. None to declare / No financial or commercial conflicts of interest"
                  value={coiDeclaration}
                  onChange={(e) => setCoiDeclaration(e.target.value)}
                />
              </label>
            </div>
            <label className="form-field" id="field-ai">
              <span>Generative AI use &amp; disclosure <span className="req-star" aria-hidden="true">*</span><span className="sr-only"> (required)</span></span>
              <input
                required
                placeholder="e.g. None used / No generative AI tools were used in preparing this manuscript"
                value={aiUseDisclosure}
                onChange={(e) => setAiUseDisclosure(e.target.value)}
              />
            </label>
            <label className="form-check">
              <input
                type="checkbox"
                checked={relatedDisclosed}
                onChange={(e) => setRelatedDisclosed(e.target.checked)}
              />
              <span>
                This manuscript is related to a previous conference paper, preprint, published article, or concurrent submission (disclose below).
              </span>
            </label>
            {relatedDisclosed && (
              <div className="portal-form" id="field-related">
                <label className="form-field">
                  <span>Related publication details (title, venue, DOI/URL, or AICIC reference) <span className="req-star" aria-hidden="true">*</span><span className="sr-only"> (required)</span></span>
                  <textarea
                    required
                    minLength={5}
                    rows={2}
                    value={relatedNote}
                    onChange={(e) => setRelatedNote(e.target.value)}
                    placeholder="Provide references, links, or conference identifiers…"
                  />
                </label>
                <label className="form-field">
                  <span>Explanation of substantive scholarly extension (required for AICIC → AJIC extensions)</span>
                  <textarea
                    rows={2}
                    value={extensionExplanation}
                    onChange={(e) => setExtensionExplanation(e.target.value)}
                    placeholder="Explain new data, analysis, or theoretical contributions beyond the prior version…"
                  />
                </label>
              </div>
            )}
          </div>

          <div className="form-field" id="field-file">
            <span>
              {programme === "AJIC"
                ? "Anonymised manuscript file (Editable Microsoft Word .doc or .docx · max 25 MB)"
                : "Anonymised manuscript file (PDF, DOC, or DOCX · max 25 MB)"}{" "}
              <span className="req-star" aria-hidden="true">*</span><span className="sr-only"> (required)</span>
            </span>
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
                accept={programme === "AJIC" ? ".doc,.docx" : ".pdf,.doc,.docx"}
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
                  <strong>Click to upload or drag and drop your anonymised manuscript</strong>
                  <small>
                    {programme === "AJIC"
                      ? "Editable Microsoft Word (.doc or .docx) up to 25 MB · Magic-byte & SHA-256 verified"
                      : "PDF, DOC, or DOCX up to 25 MB · Magic-byte & SHA-256 verified"}
                  </small>
                </div>
              )}
            </label>
          </div>

          <label className="form-check" id="field-originality">
            <input type="checkbox" required checked={originality} onChange={(e) => setOriginality(e.target.checked)} />
            <span>
              I confirm this manuscript is original work, is not under duplicate review elsewhere, and complies with the AbbaComms Publication Ethics &amp; Transparency Policies.
            </span>
          </label>

          {!programmeDraftOnly && !isFormComplete && (
            <p className="muted-note" style={{ margin: "0 0 8px" }}>
              Complete {missingRequiredCount} remaining required field{missingRequiredCount === 1 ? "" : "s"} (including file attachment &amp; ethics confirmation) to enable review &amp; submission, or save a draft now.
            </p>
          )}

          <div className="form-actions">
            <button
              type="submit"
              className="button primary"
              disabled={programmeDraftOnly || !isFormComplete}
              title={
                programmeDraftOnly
                  ? `Formal ${programme} submissions are currently closed. Use Save draft now.`
                  : !isFormComplete
                    ? `Complete ${missingRequiredCount} remaining required field(s) before reviewing`
                    : undefined
              }
            >
              {programmeDraftOnly
                ? (programme === "AICIC" ? "Prepare AICIC Draft (Intake closed)" : "Prepare AJIC Draft (Intake closed)")
                : "Review submission →"}
            </button>
            <button type="button" className="button outline" onClick={saveDraft}>Save draft</button>
          </div>
        </form>
      )}

      {step === "review" && (
        <div className="review-summary-wrap">
          <dl className="summary-dl">
            <div><dt>Programme</dt><dd>{programme === "AICIC" ? "AICIC 2027 Conference" : "AJIC Journal"}</dd></div>
            <div><dt>Track / Focus Area</dt><dd>{selectedTrackName}</dd></div>
            <div><dt>Category</dt><dd>{category}</dd></div>
            <div><dt>Corresponding author</dt><dd>{authorName} ({authorEmail})</dd></div>
            {coauthors.length > 0 && (
              <div><dt>Co-authors</dt><dd>{coauthors.map((c) => c.display_name).filter(Boolean).join(", ")}</dd></div>
            )}
            <div><dt>Title</dt><dd><strong>{title}</strong></dd></div>
            <div><dt>Keywords</dt><dd>{keywords}</dd></div>
            <div><dt>Word count</dt><dd>{wordCount}</dd></div>
            <div><dt>Manuscript file</dt><dd>{file?.name}</dd></div>
            <div><dt>Generative AI disclosure</dt><dd>{aiUseDisclosure}</dd></div>
            <div><dt>Related publications</dt><dd>{relatedDisclosed ? relatedNote : "None disclosed"}</dd></div>
            <div style={{ gridColumn: "1 / -1" }}><dt>Abstract</dt><dd>{abstract}</dd></div>
          </dl>

          {pending && uploadProgress > 0 && (
            <div className="upload-progress-wrap" aria-live="polite">
              <div className="upload-progress-bar">
                <span style={{ width: `${uploadProgress}%` }} />
              </div>
              <small>Encrypting &amp; verifying manuscript ({uploadProgress}%)…</small>
            </div>
          )}

          <div className="form-actions">
            <button
              type="button"
              className="button primary"
              disabled={pending || programmeDraftOnly || !file || !originality}
              onClick={handleFinalSubmit}
            >
              {pending
                ? "Submitting & verifying manuscript…"
                : programmeDraftOnly
                  ? `${programme} submissions closed (Draft only)`
                  : "Confirm & submit manuscript"}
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
            Automated originality screening has been completed and a confirmation has been queued for <strong>{authorEmail}</strong>.
          </p>
          <div className="form-actions">
            <Link href={`/workspace/author/submissions/${receipt.id}`} className="button primary">
              Open submission →
            </Link>
            <Link href={`/workspace/author/submissions/${receipt.id}/receipt`} className="button outline">
              Download official receipt ↓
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
