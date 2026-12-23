import type { ProgrammeCode } from "./portal-types";

type EmailPayload = {
  to: string;
  programme: ProgrammeCode;
  templateKey: string;
  reference?: string;
  title?: string;
  customMessage?: string;
};

const SUBJECTS: Record<string, (programme: ProgrammeCode, ref?: string) => string> = {
  submission_received: (p, r) => `[${p}] Submission received${r ? ` — ${r}` : ""}`,
  corrections_requested: (p, r) => `[${p}] Action required: Corrections requested${r ? ` (${r})` : ""}`,
  reviewer_invited: (p, r) => `[${p}] Peer review invitation${r ? ` — ${r}` : ""}`,
  decision_published: (p, r) => `[${p}] Editorial/Committee decision available${r ? ` — ${r}` : ""}`,
  ajic_invitation: (_, r) => `[AJIC] Invitation to submit an extended journal manuscript${r ? ` (from ${r})` : ""}`,
};

const DEFAULT_BODIES: Record<string, string> = {
  submission_received: "Thank you for your submission. Your manuscript has been registered and queued for initial completeness and scope screening.",
  corrections_requested: "Following initial screening, corrections or clarifications are requested before peer review can begin. Please sign in to your workspace to review the screening notes.",
  reviewer_invited: "You have been invited to serve as an independent peer reviewer. Please sign in to inspect the abstract, declare any conflict of interest, and accept or decline.",
  decision_published: "A formal decision has been recorded for your manuscript. Please sign in to your workspace to read the decision message and reviewer feedback.",
  ajic_invitation: "Following acceptance at AICIC, you are invited to submit an extended, original manuscript to the AbbaComms Journal of Innovation & Communication (AJIC) for independent editorial review.",
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export async function dispatchPortalEmail(payload: EmailPayload): Promise<{ sent: boolean; skipped?: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || "AbbaComms Scholarly Portal <noreply@abbacomms.com>";
  const origin = process.env.NEXT_PUBLIC_SITE_URL || "https://scholarly.abbacomms.com";

  if (!apiKey) {
    return { sent: false, skipped: true };
  }

  const subjectFn = SUBJECTS[payload.templateKey];
  const subject = subjectFn ? subjectFn(payload.programme, payload.reference) : `[${payload.programme}] Portal notification`;
  const body = payload.customMessage?.trim() || DEFAULT_BODIES[payload.templateKey] || "You have a new update in your AbbaComms Scholarly Portal workspace.";

  const text = [
    `AbbaComms Scholarly Portal — ${payload.programme}`,
    "",
    payload.reference ? `Reference: ${payload.reference}` : "",
    payload.title ? `Title: ${payload.title}` : "",
    "",
    body,
    "",
    `Open your portal: ${origin}/account`,
    "",
    "Note: AICIC conference proceedings and the AJIC journal pathway remain separate.",
  ]
    .filter(Boolean)
    .join("\n");

  const html = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;color:#142a45;line-height:1.6;">
      <div style="background:#00275d;color:#ffffff;padding:20px 24px;border-radius:10px 10px 0 0;">
        <div style="font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#c89b3c;font-weight:700;">AbbaComms Scholarly Portal</div>
        <div style="font-size:20px;font-weight:700;margin-top:4px;">${payload.programme === "AICIC" ? "AICIC 2027 Conference" : "AJIC Journal"}</div>
      </div>
      <div style="border:1px solid #dce5ed;border-top:0;padding:24px;border-radius:0 0 10px 10px;background:#ffffff;">
        ${payload.reference ? `<p style="margin:0 0 6px;font-size:13px;color:#52667c;"><strong>Reference:</strong> ${escapeHtml(payload.reference)}</p>` : ""}
        ${payload.title ? `<p style="margin:0 0 16px;font-size:15px;font-weight:700;color:#00275d;">${escapeHtml(payload.title)}</p>` : ""}
        <p style="margin:0 0 20px;">${escapeHtml(body).replaceAll("\n", "<br/>")}</p>
        <a href="${escapeHtml(origin)}/account" style="display:inline-block;background:#00275d;color:#ffffff;text-decoration:none;font-weight:700;padding:11px 18px;border-radius:8px;">Open Scholarly Portal &rarr;</a>
        <p style="margin:24px 0 0;font-size:12px;color:#52667c;border-top:1px solid #edf1f5;padding-top:14px;">
          AICIC conference decisions and AJIC editorial review remain independent pathways.
        </p>
      </div>
    </div>
  `;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [payload.to], subject, text, html }),
    });
    if (!response.ok) {
      const rawText = await response.text().catch(() => "Resend error");
      let detail = rawText;
      try {
        const parsed = JSON.parse(rawText) as { message?: string; name?: string };
        if (parsed.message) detail = parsed.message;
      } catch {
        // Keep raw text
      }
      return { sent: false, error: `HTTP ${response.status}: ${detail}`.slice(0, 220) };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, error: err instanceof Error ? err.message : "Network error" };
  }
}
