const REDACTED_KEYS = new Set([
  "filename",
  "file_name",
  "original_filename",
  "file",
  "storage_path",
  "object_path",
  "email",
  "recipient",
  "author_email",
  "reviewer_email",
  "requester_email",
  "password",
  "token",
  "secret",
  "name",
  "file_id",
  "media_type",
  "size_bytes",
  "target_user_id",
]);

const EMAIL_REGEX = /([a-zA-Z0-9._%+-]+)@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g;
const FILENAME_REGEX = /\b[a-zA-Z0-9_.-]+\.(pdf|docx?|odt|rtf|zip|png|jpe?g)\b/gi;

export function maskEmail(raw: string | null | undefined): string {
  const email = (raw || "").trim();
  if (!email) return "—";
  const at = email.indexOf("@");
  if (at <= 0) return "***";
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.length <= 2) {
    return `${local[0]}***@${domain}`;
  }
  return `${local[0]}***${local[local.length - 1]}@${domain}`;
}

export function redactAuditFailure(raw: string | null | undefined): string {
  if (!raw) return "";
  let text = String(raw).trim();
  if (!text) return "";

  // 1. Unwrap string quotes if wrapped as JSON string literal e.g. "\"{\\\"message\\\":...}\""
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
    try {
      const unquoted = JSON.parse(text);
      if (typeof unquoted === "string") {
        text = unquoted.trim();
      }
    } catch {
      text = text.slice(1, -1).trim();
    }
  }

  function extractMessage(val: unknown): string | null {
    if (!val) return null;
    if (typeof val === "string") return val.trim() || null;
    if (typeof val !== "object") return String(val);

    const rec = val as Record<string, unknown>;
    // Check message first
    if (typeof rec.message === "string" && rec.message.trim()) {
      return rec.message.trim();
    }
    // Check error property (string or object)
    if (rec.error) {
      const nested = extractMessage(rec.error);
      if (nested) return nested;
    }
    // Check other common error keys
    if (typeof rec.description === "string" && rec.description.trim()) {
      return rec.description.trim();
    }
    if (typeof rec.detail === "string" && rec.detail.trim()) {
      return rec.detail.trim();
    }
    if (typeof rec.name === "string" && rec.name.trim() && rec.name !== "Error") {
      return rec.name.trim();
    }

    // Try joining all string fields
    const parts = Object.entries(rec)
      .filter(([k]) => k !== "statusCode" && k !== "status")
      .map(([, v]) => (typeof v === "string" ? v.trim() : typeof v === "object" ? extractMessage(v) : null))
      .filter((v): v is string => Boolean(v && v.length > 0));

    if (parts.length > 0) {
      return parts.join(" · ");
    }
    return null;
  }

  // If text is simply an HTTP status code like "HTTP 403" or indicates unverified domain / sandbox
  const lowerCheck = text.toLowerCase();
  if (
    lowerCheck === "http 403" ||
    lowerCheck.includes("testing emails") ||
    lowerCheck.includes("sandbox") ||
    (lowerCheck.includes("domain") && lowerCheck.includes("not verified")) ||
    (lowerCheck.includes("domain") && lowerCheck.includes("unverified"))
  ) {
    return "Delivery paused (domain unverified)";
  }

  // Strip HTTP prefix for JSON/message parsing and do NOT restore it so no raw HTTP code leaks to table rows
  const httpMatch = text.match(/^(HTTP\s+\d+:\s*)(.+)$/i);
  let payloadToParse = text;
  if (httpMatch) {
    payloadToParse = httpMatch[2].trim();
  }

  let unwrapped: string | null = null;

  // Try direct JSON.parse on payloadToParse
  try {
    const parsed = JSON.parse(payloadToParse);
    unwrapped = extractMessage(parsed);
  } catch {
    // Try to find JSON object substring within text: { ... }
    const firstBrace = payloadToParse.indexOf("{");
    const lastBrace = payloadToParse.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        const sub = payloadToParse.slice(firstBrace, lastBrace + 1);
        const parsed = JSON.parse(sub);
        unwrapped = extractMessage(parsed);
      } catch {
        // Substring parse failed
      }
    }

    // If still null, try regex-extracting message from truncated JSON (e.g. legacy 200-char slice)
    if (!unwrapped) {
      const msgMatch = payloadToParse.match(/"message"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"?/);
      if (msgMatch && msgMatch[1]) {
        unwrapped = msgMatch[1].replace(/\\"/g, '"');
      } else {
        const errMatch = payloadToParse.match(/"error"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"?/);
        if (errMatch && errMatch[1]) {
          unwrapped = errMatch[1].replace(/\\"/g, '"');
        }
      }
    }
  }

  if (unwrapped) {
    text = unwrapped;
  }

  // Strip any remaining raw HTTP prefix
  text = text.replace(/^HTTP\s+\d+:\s*/i, "").replace(/^HTTP\s+\d+$/i, "Delivery paused");

  // Check again after unwrapping if the message is unverified domain / sandbox
  const postUnwrapLower = text.toLowerCase();
  if (
    postUnwrapLower.includes("testing emails") ||
    postUnwrapLower.includes("sandbox") ||
    (postUnwrapLower.includes("domain") && postUnwrapLower.includes("not verified")) ||
    (postUnwrapLower.includes("domain") && postUnwrapLower.includes("unverified"))
  ) {
    return "Delivery paused (domain unverified)";
  }

  // Mask any email addresses in the final string
  return text.replace(EMAIL_REGEX, (match) => maskEmail(match));
}

function formatKeyLabel(key: string): string {
  const map: Record<string, string> = {
    reference: "Reference",
    stage: "Stage",
    decision: "Decision",
    recommendation: "Recommendation",
    status: "Status",
    role: "Role",
    programme_code: "Programme",
    deadline_at: "Deadline",
    flags_found: "Overlap flags",
    track_name: "Track",
    category: "Category",
    currency: "Currency",
    fee_required: "Fee required",
    failure_code: "Delivery note",
    outbox_id: "Outbox ID",
    kind: "Kind",
    file_kind: "File kind",
  };
  return map[key] || key.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export function formatAuditEventSummary(
  action: string,
  details: Record<string, unknown> | null | undefined
): string {
  if (!details || typeof details !== "object") {
    return `Event recorded (${action})`;
  }

  // Sanitise legacy or new file.uploaded events cleanly without exposing manuscript filenames
  if (action === "file.uploaded") {
    const kind = String(details.kind || details.file_kind || "manuscript");
    return `File uploaded · Kind: ${kind}`;
  }

  const parts: string[] = [];
  for (const [key, value] of Object.entries(details)) {
    const lower = key.toLowerCase();
    if (
      REDACTED_KEYS.has(lower) ||
      lower.includes("filename") ||
      lower.includes("file_name") ||
      lower.includes("path") ||
      lower.includes("secret")
    ) {
      continue;
    }
    if (value === null || value === undefined || value === "") continue;

    if (lower.includes("email") || lower.includes("recipient")) {
      parts.push(`${formatKeyLabel(key)}: ${maskEmail(String(value))}`);
      continue;
    }

    if (lower.includes("failure_code") || lower === "error" || lower.includes("delivery note")) {
      parts.push(`${formatKeyLabel(key)}: ${redactAuditFailure(String(value))}`);
      continue;
    }

    if (Array.isArray(value)) {
      parts.push(`${formatKeyLabel(key)}: ${value.length} item${value.length === 1 ? "" : "s"}`);
      continue;
    }

    if (typeof value === "object") {
      continue;
    }

    let text = String(value)
      .replace(EMAIL_REGEX, (m) => maskEmail(m))
      .replace(FILENAME_REGEX, "[manuscript file]");
    const clipped = text.length > 80 ? `${text.slice(0, 77)}…` : text;
    parts.push(`${formatKeyLabel(key)}: ${clipped}`);
    if (parts.length >= 4) break;
  }

  return parts.length ? parts.join(" · ") : `Workflow action recorded (${action})`;
}

export function getRedactedAuditEntries(
  action: string,
  details: Record<string, unknown> | null | undefined,
): { label: string; value: string }[] {
  if (!details || typeof details !== "object") {
    return [];
  }
  if (action === "file.uploaded") {
    const kind = String(details.kind || details.file_kind || "manuscript");
    return [{ label: "File kind", value: kind }];
  }
  const entries: { label: string; value: string }[] = [];
  for (const [key, value] of Object.entries(details)) {
    const lower = key.toLowerCase();
    if (
      REDACTED_KEYS.has(lower) ||
      lower.includes("filename") ||
      lower.includes("file_name") ||
      lower.includes("path") ||
      lower.includes("secret") ||
      lower.includes("token") ||
      lower.includes("password")
    ) {
      continue;
    }
    if (value === null || value === undefined || value === "") continue;

    if (lower.includes("email") || lower.includes("recipient")) {
      entries.push({ label: formatKeyLabel(key), value: maskEmail(String(value)) });
      continue;
    }
    if (lower.includes("failure_code") || lower === "error" || lower.includes("delivery note")) {
      entries.push({ label: formatKeyLabel(key), value: redactAuditFailure(String(value)) });
      continue;
    }
    if (Array.isArray(value)) {
      const cleaned = value
        .slice(0, 6)
        .map((v) =>
          String(v)
            .replace(EMAIL_REGEX, (m) => maskEmail(m))
            .replace(FILENAME_REGEX, "[manuscript file]"),
        )
        .join(", ");
      entries.push({
        label: formatKeyLabel(key),
        value: value.length > 6 ? `${cleaned} (+${value.length - 6} more)` : cleaned || "0 items",
      });
      continue;
    }
    if (typeof value === "object") {
      continue;
    }
    const text = String(value)
      .replace(EMAIL_REGEX, (m) => maskEmail(m))
      .replace(FILENAME_REGEX, "[manuscript file]");
    entries.push({
      label: formatKeyLabel(key),
      value: text.length > 240 ? `${text.slice(0, 237)}…` : text,
    });
  }
  return entries;
}

/**
 * Validates an ORCID identifier against the standard format and ISO 7064 (MOD 11-2) check digit.
 * Format: 0000-0000-0000-000[0-9X]
 */
export function isValidOrcid(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const cleaned = raw.trim();
  const match = cleaned.match(/^(\d{4})-(\d{4})-(\d{4})-(\d{3}[\dX])$/i);
  if (!match) return false;
  const digits = cleaned.replace(/-/g, "").toUpperCase();
  let total = 0;
  for (let i = 0; i < 15; i++) {
    const digit = parseInt(digits[i], 10);
    total = (total + digit) * 2;
  }
  const remainder = total % 11;
  const result = (12 - remainder) % 11;
  const checkDigit = result === 10 ? "X" : String(result);
  return digits[15] === checkDigit;
}
