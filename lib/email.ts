import type { ProgrammeCode } from "./portal-types";
import { resolvePortalSiteUrl } from "./auth-email-templates";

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
  const from = process.env.EMAIL_FROM || "AbbaComms Scholarly Portal (ASP) <noreply@abbacomms.com>";
  const origin = resolvePortalSiteUrl(process.env.NEXT_PUBLIC_SITE_URL);

  if (!apiKey) {
    return { sent: false, skipped: true };
  }

  const subjectFn = SUBJECTS[payload.templateKey];
  const subject = subjectFn ? subjectFn(payload.programme, payload.reference) : `[${payload.programme}] Portal notification`;
  const body = payload.customMessage?.trim() || DEFAULT_BODIES[payload.templateKey] || "You have a new update in your AbbaComms Scholarly Portal (ASP) workspace.";
  const year = new Date().getUTCFullYear();

  const text = [
    `AbbaComms Scholarly Portal (ASP) — ${payload.programme === "AICIC" ? "AICIC 2027 Conference" : "AJIC Journal"}`,
    "Connecting Research. Advancing Knowledge.",
    "",
    payload.reference ? `Reference: ${payload.reference}` : "",
    payload.title ? `Title: ${payload.title}` : "",
    "",
    body,
    "",
    `Open your portal: ${origin}/account`,
    "",
    "Note: AICIC conference proceedings and the AJIC journal pathway remain independent; conference acceptance does not guarantee AJIC publication or indexing.",
    `Need help? Contact Programme Administration via the Portal Support Desk at ${origin}.`,
    `Operated by Abba Communications & Innovation Limited — Born in Africa. Built for the World.`,
  ]
    .filter(Boolean)
    .join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background-color:#f4f7fa;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#142a45;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#f4f7fa" style="background-color:#f4f7fa;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#ffffff" style="max-width:600px;background-color:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #dce5ed;">
          <tr><td bgcolor="#c89b3c" style="height:4px;background-color:#c89b3c;font-size:0;line-height:0;">&nbsp;</td></tr>
          <tr>
            <td bgcolor="#00275d" style="background-color:#00275d;background-image:linear-gradient(135deg,#001b40,#00275d);padding:22px 24px 20px;border-bottom:3px solid #c89b3c;">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 12px;">
                <tr>
                  <td bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid #dce5ed;border-radius:8px;padding:6px 10px;">
                    <a href="${escapeHtml(origin)}" target="_blank" style="display:block;text-decoration:none;border:0;">
                      <img src="${escapeHtml(origin)}/abbacomms.jpeg" alt="AbbaComms" width="120" height="40" border="0" style="display:block;width:120px;height:40px;max-width:120px;background-color:#ffffff;border:0;outline:none;text-decoration:none;" />
                    </a>
                  </td>
                </tr>
              </table>
              <div style="font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#e5c26b;font-weight:800;">AbbaComms Scholarly Portal (ASP)</div>
              <div style="font-size:19px;font-weight:700;color:#ffffff;margin-top:4px;">${payload.programme === "AICIC" ? "AICIC 2027 Conference" : "AJIC Journal"}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:26px;">
              ${payload.reference ? `<p style="margin:0 0 6px;font-size:13px;color:#52667c;"><strong>Reference:</strong> ${escapeHtml(payload.reference)}</p>` : ""}
              ${payload.title ? `<p style="margin:0 0 16px;font-size:16px;font-weight:700;color:#00275d;">${escapeHtml(payload.title)}</p>` : ""}
              <p style="margin:0 0 22px;font-size:15px;line-height:1.65;color:#273b53;">${escapeHtml(body).replaceAll("\n", "<br/>")}</p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 22px;">
                <tr>
                  <td align="center" bgcolor="#007a2b" style="border-radius:8px;background-color:#007a2b;">
                    <a href="${escapeHtml(origin)}/account" target="_blank" style="display:inline-block;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:8px;">Open Scholarly Portal &rarr;</a>
                  </td>
                </tr>
              </table>
              <p style="margin:0;font-size:12px;line-height:1.6;color:#52667c;border-top:1px solid #e2e8f0;padding-top:14px;">
                AICIC conference proceedings and the AJIC journal pathway remain independent; conference acceptance does not guarantee AJIC publication or indexing.<br />
                Need help? Contact Programme Administration via the <a href="${escapeHtml(origin)}" target="_blank" style="color:#00275d;text-decoration:underline;">Portal Support Desk</a>.<br />
                &copy; ${year} Abba Communications &amp; Innovation Limited &middot; Born in Africa. Built for the World.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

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
