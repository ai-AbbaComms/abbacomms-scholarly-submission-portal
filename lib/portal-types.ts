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

export type ReviewPolicyConfig = {
  target: number;
  thirdReview: string;
  anonymity: string;
  criteria: string[];
};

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
    return `Submission opens in ${formatDurationSpan(opensMs, nowMs)} (${formatShortDate(opensIso)})`;
  }
  if (nowMs < deadlineMs) {
    return `Submission closes in ${formatDurationSpan(deadlineMs, nowMs)} (${formatShortDate(iso)})`;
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
    // Official source: AJIC Author Guidelines (abbacomms.com/ajic/guidelines/) — unverified hard limits dropped
    return {
      label: "AJIC manuscript (rolling submission; no hard word limit mandated by author guidelines)",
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
