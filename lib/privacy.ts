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
  const text = (raw || "").trim();
  if (!text) return "";
  let readable = text;
  try {
    if (text.startsWith("{") && text.endsWith("}")) {
      const parsed = JSON.parse(text);
      if (typeof parsed === "object" && parsed !== null) {
        readable =
          parsed.message ||
          parsed.error ||
          parsed.description ||
          parsed.name ||
          Object.values(parsed)
            .filter((v) => typeof v === "string")
            .join(" · ") ||
          text;
      }
    }
  } catch {
    // Keep raw string if not valid JSON
  }
  return readable.replace(EMAIL_REGEX, (match) => maskEmail(match));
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
