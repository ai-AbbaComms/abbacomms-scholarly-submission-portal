export type ProgrammeCode = "AICIC" | "AJIC";
export type PortalRole = "author" | "reviewer" | "chair" | "editor" | "committee" | "production" | "admin";

export const OFFICIAL_AICIC_TRACKS = [
  "Innovation, Technology & Society",
  "Strategic Communication & Policy",
  "Digital Inclusion & Emerging Technologies",
  "AI, Sustainability, Education & Global Development",
] as const;

export const OFFICIAL_AJIC_SECTIONS = [
  "Strategic Communication",
  "AI and Society",
  "Digital Inclusion",
  "Innovation for Development",
  "Media and Storytelling",
  "Policy, Governance and Impact",
  "Emerging Technologies",
] as const;

export type OfficialAicicTrack = typeof OFFICIAL_AICIC_TRACKS[number];
export type OfficialAjicSection = typeof OFFICIAL_AJIC_SECTIONS[number];
export type SubmissionStage =
  | "Screening"
  | "Corrections requested"
  | "In review"
  | "Recommendation"
  | "Decision recorded"
  | "Revision requested"
  | "Accepted"
  | "Rejected"
  | "Final files received";

export type AcademicDecision = "Accept" | "Minor revision" | "Major revision" | "Reject";

export type IntakeLaunchMode = "closed_draft" | "scheduled" | "open";

export type ReviewPolicyConfig = {
  target: number;
  thirdReview: string;
  anonymity: string;
  criteria: string[];
  intake_mode?: IntakeLaunchMode;
};

export const AICIC_OFFICIAL_OPENS_AT_ISO = "2027-01-16T00:00:00+01:00";

export function resolveProgrammeIntakeMode(
  programme: ProgrammeCode,
  policy?: ReviewPolicyConfig | null,
): IntakeLaunchMode {
  const mode = policy?.intake_mode;
  if (mode === "open" || mode === "scheduled" || mode === "closed_draft") return mode;
  // Pre-launch safe default per Prof. Abba: both programmes stay closed (draft preparation only) until launched
  return programme === "AICIC" ? "scheduled" : "closed_draft";
}

export function isProgrammeIntakeOpen(
  programme: ProgrammeCode,
  policy?: ReviewPolicyConfig | null,
  deadlineAt?: string | null,
  nowMs: number = Date.now(),
): boolean {
  const mode = resolveProgrammeIntakeMode(programme, policy);
  if (mode === "closed_draft") return false;
  if (mode === "scheduled" && programme === "AICIC") {
    const opensMs = new Date(AICIC_OFFICIAL_OPENS_AT_ISO).getTime();
    if (nowMs < opensMs) return false;
  }
  if (deadlineAt) {
    const deadlineMs = new Date(deadlineAt).getTime();
    if (!Number.isNaN(deadlineMs) && nowMs > deadlineMs) return false;
  }
  return true;
}

export type PublicProgrammeInfo = {
  code: ProgrammeCode;
  name: string;
  timezone: string;
  deadline_at: string | null;
  categories: string[];
  review_policy: ReviewPolicyConfig;
  tracks: { id: string; name: string }[];
};

export type SubmissionRow = {
  id: string;
  reference: string;
  programme_code: ProgrammeCode;
  track_id: string;
  category: string;
  title: string;
  abstract: string;
  keywords: string;
  word_count: number | null;
  edition: string;
  stage: SubmissionStage;
  current_round: number;
  screening_note: string | null;
  chair_recommendation: AcademicDecision | null;
  chair_rationale: string | null;
  final_decision: AcademicDecision | null;
  decision_message: string | null;
  ajic_invitation_status: "Invited" | "Accepted" | "Declined" | null;
  ajic_invitation_note: string | null;
  source_submission_id: string | null;
  submitted_at: string;
  updated_at: string;
};

export type SubmissionAuthorRow = {
  submission_id: string;
  user_id: string | null;
  display_name: string;
  email: string;
  affiliation: string | null;
  author_order: number;
  is_corresponding: boolean;
};

export type SubmissionFileRow = {
  id: string;
  submission_id: string;
  uploaded_by: string;
  file_kind: "manuscript" | "revision" | "final" | "supplementary";
  round: number;
  object_path: string;
  original_name: string;
  media_type: string;
  size_bytes: number;
  created_at: string;
};

export type ReviewerAssignmentRow = {
  id: string;
  submission_id: string;
  reviewer_id: string;
  round: number;
  response: "Invited" | "Accepted" | "Declined" | "Conflict";
  conflict_note: string | null;
  invitation_note: string | null;
  invited_at: string;
  responded_at: string | null;
  due_at: string | null;
};

export type ReviewRow = {
  id: string;
  assignment_id: string;
  scores: Record<string, number>;
  author_comments: string;
  recommendation: AcademicDecision;
  submitted_at: string;
  updated_at: string;
};

export type ReviewChairNoteRow = {
  review_id: string;
  chair_comments: string;
  updated_at: string;
};

export type DecisionRow = {
  id: string;
  submission_id: string;
  round: number;
  decision: AcademicDecision;
  message_to_author: string;
  recorded_at: string;
};

export type AuthorResponseRow = {
  id: string;
  submission_id: string;
  round: number;
  kind: "Correction" | "Revision" | "Final files" | "Decision response";
  message: string;
  file_id: string | null;
  created_at: string;
};

export type ReviewerCoiPreview = {
  assignment_id: string;
  response: "Invited" | "Accepted" | "Declined" | "Conflict";
  round: number;
  due_at: string | null;
  invitation_note: string | null;
  reference: string;
  programme_code: ProgrammeCode;
  category: string;
  track_name: string;
  title: string;
  abstract: string;
  keywords: string;
};

export type ReviewerDirectoryItem = {
  user_id: string;
  display_name: string;
  affiliation: string | null;
  email: string;
};

export type PortalUserRecord = {
  user_id: string;
  email: string;
  display_name: string;
  affiliation: string | null;
  country: string | null;
  orcid: string | null;
  created_at: string;
  roles: {
    id: string;
    programme_code: ProgrammeCode;
    role: PortalRole;
    track_id: string | null;
    track_name: string | null;
    suspended?: boolean;
  }[];
};

export const ACADEMIC_DECISIONS: AcademicDecision[] = [
  "Accept",
  "Minor revision",
  "Major revision",
  "Reject",
];

export const DEFAULT_CRITERIA = [
  "Originality",
  "Relevance",
  "Methodology",
  "Clarity",
  "Contribution",
];

export function formatWatDateTime(iso: string | null | undefined): string {
  if (!iso) return "Not set";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Not set";
  return `${new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Africa/Lagos",
  }).format(date)} WAT (UTC+1)`;
}

export function formatUtcDateTime(iso: string | null | undefined): string {
  if (!iso) return "Not set";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Not set";
  return `${new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  }).format(date)} UTC`;
}

export function formatLongWatDateTime(iso: string | null | undefined): string {
  if (!iso) return "Not set";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Not set";
  const datePart = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Africa/Lagos",
  }).format(date);
  const timePart = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Africa/Lagos",
  }).format(date);
  return `${datePart}, ${timePart} WAT (UTC+1)`;
}

export function formatLongUtcDateTime(iso: string | null | undefined): string {
  if (!iso) return "Not set";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Not set";
  const datePart = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
  const timePart = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  }).format(date);
  return `${datePart}, ${timePart} UTC`;
}

export function formatLongDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Africa/Lagos",
  }).format(date);
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Lagos",
  }).format(date);
}

function formatDurationSpan(targetMs: number, nowMs: number): string {
  const diff = targetMs - nowMs;
  if (diff <= 0) return "";
  const totalMinutes = Math.floor(diff / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  if (days > 0) return `${days} day${days === 1 ? "" : "s"}, ${hours} hr${hours === 1 ? "" : "s"}`;
  const mins = totalMinutes % 60;
  return `${hours} hr${hours === 1 ? "" : "s"}, ${mins} min`;
}

export function formatDeadlineStatusLine(
  iso: string | null | undefined,
  opensIso?: string | null,
  nowMs: number = Date.now(),
): string {
  if (!iso) return "";
  const deadlineMs = new Date(iso).getTime();
  if (Number.isNaN(deadlineMs)) return "";
  const opensMs = opensIso ? new Date(opensIso).getTime() : NaN;
  if (!Number.isNaN(opensMs) && nowMs < opensMs) {
    return `Submission opens in ${formatDurationSpan(opensMs, nowMs)} (${formatLongDate(opensIso)})`;
  }
  if (nowMs < deadlineMs) {
    return `Submission closes in ${formatDurationSpan(deadlineMs, nowMs)} (${formatLongDate(iso)})`;
  }
  return "Submission window closed";
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function stageTone(stage: string): "green" | "red" | "gold" | "blue" {
  if (["Accepted", "Final files received", "Completed"].includes(stage)) return "green";
  if (["Rejected", "Declined", "Conflict", "failed"].includes(stage)) return "red";
  if (["Revision requested", "Corrections requested", "Invited", "Recommendation", "Screening", "queued"].includes(stage)) return "gold";
  return "blue";
}

export function authorProgressSteps(stage: SubmissionStage): { label: string; state: "done" | "current" | "upcoming" }[] {
  const labels = ["Submitted", "Screening", "Peer review", "Decision", "Follow-up"];
  const current =
    stage === "Screening" || stage === "Corrections requested"
      ? 1
      : stage === "In review"
        ? 2
        : stage === "Recommendation" || stage === "Decision recorded" || stage === "Rejected"
          ? 3
          : 4;
  return labels.map((label, i) => ({
    label,
    state: i < current ? "done" : i === current ? "current" : "upcoming",
  }));
}

export function computeWordCount(text: string | null | undefined): number {
  if (!text) return 0;
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export const OFFICIAL_AICIC_CATEGORIES = ["Full paper", "Short paper", "Extended abstract"] as const;
export type OfficialAicicCategory = (typeof OFFICIAL_AICIC_CATEGORIES)[number];

export const OFFICIAL_AJIC_CATEGORIES = [
  "Research article",
  "Review paper",
  "Case study",
  "Policy brief",
  "Commentary",
  "Summit and special report",
] as const;
export type OfficialAjicCategory = (typeof OFFICIAL_AJIC_CATEGORIES)[number];

export function normalizeAicicCategory(category: string | null | undefined): OfficialAicicCategory | null {
  const norm = (category || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (norm === "full paper") return "Full paper";
  if (norm === "short paper") return "Short paper";
  if (norm === "extended abstract") return "Extended abstract";
  return null;
}

export type CategoryWordLimit = {
  min?: number;
  max?: number;
  label: string;
  source: string;
};

export function getCategoryWordCountLimit(programme: ProgrammeCode, category: string): CategoryWordLimit {
  if (programme === "AICIC") {
    // Official source: AICIC 2027 Call for Papers & A12 Verified Specification
    const canonical = normalizeAicicCategory(category);
    if (canonical === "Extended abstract") {
      return { min: 800, max: 1500, label: "Extended abstract: 800–1,500 words", source: "AICIC 2027 Call for Papers" };
    }
    if (canonical === "Short paper") {
      return { min: 2000, max: 4000, label: "Short paper: 2,000–4,000 words", source: "AICIC 2027 Call for Papers" };
    }
    if (canonical === "Full paper") {
      return { min: 4000, max: 8000, label: "Full paper: 4,000–8,000 words", source: "AICIC 2027 Call for Papers" };
    }
    return {
      label: "Unrecognised AICIC category",
      source: "AICIC 2027 Call for Papers",
    };
  } else {
    // Official source: AJIC Author Guidelines (https://abbacomms.com/ajic/guidelines/)
    const norm = (category || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (norm === "research article" || norm === "research articles") {
      return { min: 4000, max: 8000, label: "Research article: 4,000–8,000 words", source: "AJIC Author Guidelines" };
    }
    if (norm === "review paper" || norm === "review papers") {
      return { max: 9000, label: "Review paper: up to 9,000 words", source: "AJIC Author Guidelines" };
    }
    if (norm === "case study" || norm === "case studies") {
      return { min: 2500, max: 5000, label: "Case study: 2,500–5,000 words", source: "AJIC Author Guidelines" };
    }
    if (norm === "policy brief" || norm === "policy briefs") {
      return { min: 2000, max: 3000, label: "Policy brief: 2,000–3,000 words", source: "AJIC Author Guidelines" };
    }
    if (norm === "commentary" || norm === "commentaries") {
      return { min: 2000, max: 3000, label: "Commentary: 2,000–3,000 words", source: "AJIC Author Guidelines" };
    }
    if (norm.includes("summit") || norm.includes("special report")) {
      return { label: "Summit and special report: length agreed with editorial team", source: "AJIC Author Guidelines" };
    }
    return {
      label: "Consult official AJIC Author Guidelines (abbacomms.com/ajic/guidelines/)",
      source: "AJIC Author Guidelines",
    };
  }
}

export function isTestSubmission(reference: string | null | undefined, title?: string | null | undefined): boolean {
  const ref = (reference || "").trim().toUpperCase();
  const t = (title || "").trim().toLowerCase();
  if (ref.startsWith("TEST-") || ref.startsWith("SAMPLE-") || ref === "MOCK") return true;
  if (t.startsWith("[test]") || t.startsWith("(test)") || t.includes("fictional manuscript") || t.includes("sample paper")) return true;
  return false;
}

export function isTestProfile(displayName?: string | null, email?: string | null): boolean {
  const name = (displayName || "").trim().toLowerCase();
  const mail = (email || "").trim().toLowerCase();
  if (
    name.startsWith("[test]") ||
    name.startsWith("(test)") ||
    name === "test user" ||
    name.startsWith("test ") ||
    name.startsWith("test_") ||
    name.startsWith("sample ") ||
    name.startsWith("sample_")
  ) return true;
  if (
    mail.startsWith("test@") ||
    mail.startsWith("test.") ||
    mail.startsWith("test-") ||
    mail.startsWith("test_") ||
    mail.endsWith("@example.com") ||
    mail.endsWith(".test") ||
    mail.includes("+test@")
  ) return true;
  return false;
}

export function isTestAppeal(summary?: string | null): boolean {
  const s = (summary || "").trim().toLowerCase();
  if (
    s.startsWith("[test]") ||
    s.startsWith("(test)") ||
    s.startsWith("test:") ||
    s.startsWith("test -") ||
    s.startsWith("test appeal") ||
    s.startsWith("sample appeal")
  ) return true;
  return false;
}

// ============================================================================
// A13 v8 Edition Management & Public Catalogue Types / Helpers
// ============================================================================

export type EditionKind = "journal_issue" | "conference_proceedings" | "special_issue";
export type EditionStatus = "open" | "in_production" | "published" | "archived";
export type EditionPrecision = "year" | "month" | "day";

export type ProgrammeEditionRecord = {
  id: string;
  programme_code: ProgrammeCode;
  kind: EditionKind;
  title: string;
  status: EditionStatus;
  publication_year: number;
  publication_month: number | null;
  publication_precision: EditionPrecision;
  volume_number: number | null;
  issue_number: number | null;
  issue_month: string | null;
  is_special_issue: boolean;
  issn_online: string | null;
  issn_print: string | null;
  digital_isbn: string | null;
  print_isbn: string | null;
  conference_dates: string | null;
  conference_format: string | null;
  licence: string | null;
  licensing_note: string | null;
  editorial_notes: string | null;
  published_at: string | null;
  created_at?: string;
  updated_at?: string;
};

export type EditionItemRecord = {
  id: string;
  edition_id: string;
  submission_id: string;
  programme_code: ProgrammeCode;
  item_order: number;
  article_number: string | null;
  page_range: string | null;
  doi: string | null;
  internal_notes: string | null;
  submission_reference?: string;
  submission_title?: string;
  submission_category?: string;
  submission_stage?: string;
  production_stage?: string | null;
};

export type PublicCatalogueAuthor = {
  display_name: string;
  affiliation: string | null;
  author_order: number;
};

export type PublicCatalogueItem = {
  item_order: number;
  article_number: string | null;
  page_range: string | null;
  doi: string | null;
  title: string;
  abstract: string;
  keywords: string | null;
  authors: PublicCatalogueAuthor[];
};

export type PublicCatalogueEdition = {
  id: string;
  programme_code: ProgrammeCode;
  kind: EditionKind;
  title: string;
  status: "published";
  publication_year: number;
  publication_month: number | null;
  publication_precision: EditionPrecision;
  volume_number: number | null;
  issue_number: number | null;
  issue_month: string | null;
  is_special_issue: boolean;
  issn_online: string | null;
  issn_print: string | null;
  digital_isbn: string | null;
  print_isbn: string | null;
  conference_dates: string | null;
  conference_format: string | null;
  licence: string | null;
  licensing_note: string | null;
  published_at: string | null;
  items: PublicCatalogueItem[];
};

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export const AICIC_2027_EDITION_CONSTANTS = {
  digital_isbn: "978-978-64444-7-5",
  print_isbn: "978-978-64444-8-2",
  conference_dates: "14–15 August 2027",
  conference_format: "Fully Virtual",
} as const;

export const AJIC_EDITION_CONSTANTS = {
  issn_print: "3115-6274",
  issn_online: "3115-6282",
  licence: "CC BY 4.0",
} as const;

export function monthNameFromNumber(month: number | null | undefined): string | null {
  if (!month || !Number.isInteger(month) || month < 1 || month > 12) return null;
  return MONTH_NAMES[month - 1];
}

/**
 * Guarantees kind and is_special_issue remain strictly aligned in UI payloads
 * (prevents mismatched journal_issue/special_issue pairs across A13 v8 schema).
 */
export function normalizeEditionKindAndSpecial(
  programme: ProgrammeCode,
  isSpecialIssue: boolean,
): { kind: EditionKind; is_special_issue: boolean } {
  if (programme === "AICIC") {
    return { kind: "conference_proceedings", is_special_issue: false };
  }
  return isSpecialIssue
    ? { kind: "special_issue", is_special_issue: true }
    : { kind: "journal_issue", is_special_issue: false };
}

export function editionKindLabel(kind: EditionKind): string {
  if (kind === "special_issue") return "Special Issue";
  if (kind === "conference_proceedings") return "Conference Proceedings";
  return "Journal Issue";
}

export function editionStatusLabel(status: EditionStatus): string {
  if (status === "in_production") return "In production";
  if (status === "published") return "Published";
  if (status === "archived") return "Archived";
  return "Open";
}

export function editionStatusTone(status: EditionStatus): "green" | "gold" | "blue" | "red" {
  if (status === "published") return "green";
  if (status === "in_production") return "gold";
  if (status === "archived") return "red";
  return "blue";
}

/**
 * Formats an edition's publication period strictly according to publication_precision
 * without inventing a day or timestamp when published_at is null.
 */
export function formatEditionPublicationLabel(edition: {
  programme_code: ProgrammeCode;
  publication_year: number;
  publication_month?: number | null;
  publication_precision?: EditionPrecision | null;
  volume_number?: number | null;
  issue_number?: number | null;
  issue_month?: string | null;
  conference_dates?: string | null;
  published_at?: string | null;
}): string {
  if (edition.programme_code === "AJIC") {
    const monthLabel = edition.issue_month || monthNameFromNumber(edition.publication_month);
    const volIssue =
      edition.volume_number && edition.issue_number
        ? `Vol. ${edition.volume_number}, Issue ${edition.issue_number}`
        : null;
    const period =
      edition.publication_precision === "day" && edition.published_at
        ? formatShortDate(edition.published_at)
        : edition.publication_precision === "year" || !monthLabel
          ? String(edition.publication_year)
          : `${monthLabel} ${edition.publication_year}`;
    return volIssue ? `${volIssue} · ${period}` : period;
  }
  if (edition.conference_dates) {
    return `${edition.conference_dates} (${edition.publication_year})`;
  }
  return String(edition.publication_year);
}

export function isValidDoi(doi: string | null | undefined): boolean {
  const clean = (doi || "").trim();
  if (!clean) return true;
  return /^10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+$/.test(clean);
}

