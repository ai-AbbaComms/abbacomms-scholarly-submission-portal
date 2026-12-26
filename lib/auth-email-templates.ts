export type AuthEmailKind =
  | "confirm-signup"
  | "reset-password"
  | "magic-link"
  | "invite-user"
  | "change-email";

export interface AuthEmailVars {
  actionUrl: string;
  siteUrl?: string;
  email?: string;
  newEmail?: string;
  /** When true, keep Go-template placeholders (e.g. {{ .ConfirmationURL }}) unescaped for Supabase Dashboard paste. */
  rawTemplateTokens?: boolean;
}

export interface RenderedAuthEmail {
  kind: AuthEmailKind;
  subject: string;
  html: string;
  text: string;
}

export const ASP_SENDER_NAME = "AbbaComms Scholarly Portal (ASP)";
export const ASP_SENDER_EMAIL = "noreply@abbacomms.com";
export const ASP_FROM_HEADER = `${ASP_SENDER_NAME} <${ASP_SENDER_EMAIL}>`;
export const ASP_SITE_URL = "https://scholarly.abbacomms.com";
export const ASP_LOGO_URL = `${ASP_SITE_URL}/abbacomms.jpeg`;
export const ASP_OPERATOR_NAME = "Abba Communications & Innovation Limited";

/**
 * Strictly resolves the public portal base origin for emails.
 * Never allows Supabase auth hosts (*.supabase.co / *.supabase.in / /auth/v1)
 * or non-abbacomms origins to leak into email links or logo URLs.
 */
export function resolvePortalSiteUrl(candidate?: string | null): string {
  const raw = (candidate || "").trim();
  if (!raw) return ASP_SITE_URL;
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();
    if (
      parsed.protocol !== "https:" ||
      host.includes("supabase.co") ||
      host.includes("supabase.in") ||
      host.includes("supabase.net") ||
      path.includes("/auth/v1")
    ) {
      return ASP_SITE_URL;
    }
    if (host === "scholarly.abbacomms.com" || host === "abbacomms.com" || host.endsWith(".abbacomms.com")) {
      return parsed.origin;
    }
    return ASP_SITE_URL;
  } catch {
    return ASP_SITE_URL;
  }
}

interface AuthEmailSpec {
  subject: string;
  preheader: string;
  eyebrow: string;
  heading: string;
  introHtml: (v: { email?: string; newEmail?: string }) => string;
  introText: (v: { email?: string; newEmail?: string }) => string;
  ctaLabel: string;
  expiryNote: string;
  ignoreHeading: string;
  ignoreBody: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function safeValue(value: string | undefined, rawTokens: boolean): string {
  if (!value) return "";
  return rawTokens ? value : escapeHtml(value);
}

const AUTH_EMAIL_SPECS: Record<AuthEmailKind, AuthEmailSpec> = {
  "confirm-signup": {
    subject: "Confirm your email — AbbaComms Scholarly Portal (ASP)",
    preheader: "Activate your researcher account for AICIC 2027 and AJIC on the AbbaComms Scholarly Portal (ASP).",
    eyebrow: "ACCOUNT VERIFICATION",
    heading: "Confirm your email address",
    introHtml: () =>
      `Thank you for registering on the <strong>AbbaComms Scholarly Portal (ASP)</strong> for the AICIC 2027 Conference and the AbbaComms Journal of Innovation &amp; Communication (AJIC). Select the button below to confirm your email address and activate your workspace.`,
    introText: () =>
      `Thank you for registering on the AbbaComms Scholarly Portal (ASP) for the AICIC 2027 Conference and the AbbaComms Journal of Innovation & Communication (AJIC). Use the link below to confirm your email address and activate your workspace.`,
    ctaLabel: "Confirm Email Address",
    expiryNote: "For your security, this verification link expires in 1 hour and can only be used once.",
    ignoreHeading: "Didn't create this account?",
    ignoreBody:
      "If you did not register on the AbbaComms Scholarly Portal (ASP), you can safely ignore this email. No account will be activated without confirmation.",
  },
  "reset-password": {
    subject: "Reset your password — AbbaComms Scholarly Portal (ASP)",
    preheader: "Use this secure single-use link to choose a new password for your ASP account.",
    eyebrow: "PASSWORD RECOVERY",
    heading: "Reset your password",
    introHtml: () =>
      `We received a request to reset the password for your <strong>AbbaComms Scholarly Portal (ASP)</strong> account. Select the button below to choose a new password and regain access to your manuscripts, reviews, or editorial workspace.`,
    introText: () =>
      `We received a request to reset the password for your AbbaComms Scholarly Portal (ASP) account. Use the link below to choose a new password and regain access to your workspace.`,
    ctaLabel: "Reset Password",
    expiryNote: "For your security, this password reset link expires in 1 hour and can only be used once.",
    ignoreHeading: "Didn't request a password reset?",
    ignoreBody:
      "Your password has not been changed. If you did not request this reset, you can safely ignore this email and continue using your existing password.",
  },
  "magic-link": {
    subject: "Your sign-in link — AbbaComms Scholarly Portal (ASP)",
    preheader: "One-time sign-in link for your AbbaComms Scholarly Portal (ASP) workspace.",
    eyebrow: "SECURE SIGN-IN",
    heading: "Sign in to your workspace",
    introHtml: () =>
      `Use the secure one-time button below to sign in to your <strong>AbbaComms Scholarly Portal (ASP)</strong> account without entering a password.`,
    introText: () =>
      `Use the secure one-time link below to sign in to your AbbaComms Scholarly Portal (ASP) account.`,
    ctaLabel: "Sign In to ASP",
    expiryNote: "For your security, this sign-in link expires in 1 hour and can only be used once.",
    ignoreHeading: "Didn't request this sign-in link?",
    ignoreBody:
      "If you did not request a sign-in link for the AbbaComms Scholarly Portal (ASP), you can safely ignore this email. Nobody can access your account without clicking this link.",
  },
  "invite-user": {
    subject: "You're invited to AbbaComms Scholarly Portal (ASP)",
    preheader: "Accept your invitation to join the AbbaComms Scholarly Portal (ASP) for AICIC 2027 and AJIC.",
    eyebrow: "PORTAL INVITATION",
    heading: "Accept your scholarly portal invitation",
    introHtml: () =>
      `You have been invited to join the <strong>AbbaComms Scholarly Portal (ASP)</strong>, the unified double-anonymous submission and peer-review platform for the AICIC 2027 Conference and the AbbaComms Journal of Innovation &amp; Communication (AJIC). Select the button below to accept your invitation and set your password.`,
    introText: () =>
      `You have been invited to join the AbbaComms Scholarly Portal (ASP), the unified double-anonymous submission and peer-review platform for the AICIC 2027 Conference and the AbbaComms Journal of Innovation & Communication (AJIC). Use the link below to accept your invitation and set your password.`,
    ctaLabel: "Accept Invitation",
    expiryNote: "For your security, this invitation link expires in 1 hour and can only be used once. If it expires, ask Programme Administration to send a fresh invitation.",
    ignoreHeading: "Not expecting this invitation?",
    ignoreBody:
      "If you were not expecting an invitation from Abba Communications & Innovation Limited, you may safely ignore this email and no account will be activated.",
  },
  "change-email": {
    subject: "Confirm your new email address — AbbaComms Scholarly Portal (ASP)",
    preheader: "Confirm the email address update for your AbbaComms Scholarly Portal (ASP) account.",
    eyebrow: "EMAIL CHANGE CONFIRMATION",
    heading: "Confirm your new email address",
    introHtml: ({ newEmail }) =>
      newEmail
        ? `We received a request to update the email address on your <strong>AbbaComms Scholarly Portal (ASP)</strong> account to <strong>${newEmail}</strong>. Select the button below to confirm this change.`
        : `We received a request to update the email address on your <strong>AbbaComms Scholarly Portal (ASP)</strong> account. Select the button below to confirm this change.`,
    introText: ({ newEmail }) =>
      newEmail
        ? `We received a request to update the email address on your AbbaComms Scholarly Portal (ASP) account to ${newEmail}. Use the link below to confirm this change.`
        : `We received a request to update the email address on your AbbaComms Scholarly Portal (ASP) account. Use the link below to confirm this change.`,
    ctaLabel: "Confirm Email Change",
    expiryNote: "For your security, this confirmation link expires in 1 hour and can only be used once.",
    ignoreHeading: "Didn't request this email change?",
    ignoreBody:
      "If you did not request an email change, do not click the link above. Safely ignore this email and sign in to change your password or contact Programme Administration via the Portal Support Desk.",
  },
};

export function renderAuthEmail(kind: AuthEmailKind, vars: AuthEmailVars): RenderedAuthEmail {
  const spec = AUTH_EMAIL_SPECS[kind];
  const raw = Boolean(vars.rawTemplateTokens);
  const siteUrl = resolvePortalSiteUrl(vars.siteUrl);
  const logoUrl = `${siteUrl}/abbacomms.jpeg`;
  const actionUrlHtml = safeValue(vars.actionUrl, raw);
  const emailHtml = safeValue(vars.email, raw);
  const newEmailHtml = safeValue(vars.newEmail, raw);
  const year = new Date().getUTCFullYear();

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${escapeHtml(spec.subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f7fa;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#142a45;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(spec.preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#f4f7fa" style="background-color:#f4f7fa;padding:32px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#ffffff" style="max-width:600px;background-color:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #dce5ed;">
          <!-- Gold top bar -->
          <tr>
            <td bgcolor="#c89b3c" style="height:4px;background-color:#c89b3c;font-size:0;line-height:0;">&nbsp;</td>
          </tr>

          <!-- Navy Brand Header with High-Contrast White Logo Badge (Gmail mobile dark-mode safe) -->
          <tr>
            <td bgcolor="#00275d" style="background-color:#00275d;background-image:linear-gradient(135deg,#001b40,#00275d);padding:24px 24px 22px;border-bottom:3px solid #c89b3c;">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 14px;">
                <tr>
                  <td bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid #dce5ed;border-radius:8px;padding:6px 10px;">
                    <a href="${escapeHtml(siteUrl)}" target="_blank" style="display:block;text-decoration:none;border:0;">
                      <img src="${escapeHtml(logoUrl)}" alt="AbbaComms" width="120" height="40" border="0" style="display:block;width:120px;height:40px;max-width:120px;background-color:#ffffff;border:0;outline:none;text-decoration:none;" />
                    </a>
                  </td>
                </tr>
              </table>
              <div style="font-size:11px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase;color:#e5c26b;margin:0 0 4px;">
                ${escapeHtml(spec.eyebrow)}
              </div>
              <div style="font-size:20px;font-weight:700;color:#ffffff;line-height:1.25;margin:0;">
                AbbaComms Scholarly Portal (ASP)
              </div>
              <div style="font-size:12.5px;color:#cbd8e8;margin:4px 0 0;">
                Connecting Research. Advancing Knowledge.
              </div>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding:32px 28px 26px;">
              <h1 style="margin:0 0 14px;font-size:22px;line-height:1.28;color:#00275d;font-weight:700;">
                ${escapeHtml(spec.heading)}
              </h1>
              <p style="margin:0 0 22px;font-size:15px;line-height:1.65;color:#273b53;">
                ${spec.introHtml({ email: emailHtml, newEmail: newEmailHtml })}
              </p>

              <!-- High-contrast Green Primary CTA Button -->
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 22px;">
                <tr>
                  <td align="center" bgcolor="#007a2b" style="border-radius:9px;background-color:#007a2b;">
                    <a href="${actionUrlHtml}" target="_blank" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:9px;border:1px solid #006624;">
                      ${escapeHtml(spec.ctaLabel)} &rarr;
                    </a>
                  </td>
                </tr>
              </table>

              <!-- Expiry notice -->
              <p style="margin:0 0 20px;font-size:13.5px;line-height:1.55;color:#475569;">
                <strong style="color:#00275d;">Link expiry:</strong> ${escapeHtml(spec.expiryNote)}
              </p>

              <!-- Copy-paste fallback URL -->
              <div style="margin:0 0 20px;padding:12px 14px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:12.5px;line-height:1.55;color:#475569;">
                <div style="margin:0 0 4px;font-weight:600;color:#00275d;">Button not working? Copy and paste this link into your browser:</div>
                <div style="word-break:break-all;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;color:#1e3a5f;">
                  <a href="${actionUrlHtml}" target="_blank" style="color:#00275d;text-decoration:underline;">${actionUrlHtml}</a>
                </div>
              </div>

              <!-- Ignore-if-not-you security notice -->
              <div style="padding:14px 16px;background-color:#fdf8ec;border:1px solid #ead49b;border-left:4px solid #c89b3c;border-radius:8px;font-size:13px;line-height:1.55;color:#4a3c1b;">
                <strong style="color:#00275d;">${escapeHtml(spec.ignoreHeading)}</strong> ${escapeHtml(spec.ignoreBody)}
              </div>
            </td>
          </tr>

          <!-- Footer & Support Contact -->
          <tr>
            <td style="padding:20px 28px;background-color:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.65;color:#52667c;">
              <div style="margin:0 0 8px;">
                <strong style="color:#00275d;">Need help?</strong> Contact Programme Administration via the
                <a href="${escapeHtml(siteUrl)}" target="_blank" style="color:#00275d;font-weight:600;text-decoration:underline;">Portal Support Desk</a>
                (bottom-right Support button · typical response within 2 working days, WAT). Please do not reply directly to this automated address.
              </div>
              <div style="margin:0 0 8px;">
                <a href="${escapeHtml(siteUrl)}/policies" target="_blank" style="color:#00275d;text-decoration:underline;">Publication Ethics &amp; Policies</a>
                &nbsp;&middot;&nbsp;
                <a href="${escapeHtml(siteUrl)}/privacy" target="_blank" style="color:#00275d;text-decoration:underline;">Privacy Policy &amp; Confidentiality</a>
                &nbsp;&middot;&nbsp;
                <a href="${escapeHtml(siteUrl)}/catalogue" target="_blank" style="color:#00275d;text-decoration:underline;">Published Catalogue</a>
              </div>
              <div style="color:#64748b;">
                <strong style="color:#00275d;">AbbaComms Scholarly Portal (ASP)</strong> &middot; AICIC 2027 Conference &amp; AJIC Journal<br />
                Operated by ${escapeHtml(ASP_OPERATOR_NAME)} &middot; Born in Africa. Built for the World.<br />
                &copy; ${year} ${escapeHtml(ASP_OPERATOR_NAME)}. All rights reserved.
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

  const text = [
    "ABBACOMMS SCHOLARLY PORTAL (ASP)",
    "Connecting Research. Advancing Knowledge.",
    "------------------------------------------------------------",
    "",
    spec.heading.toUpperCase(),
    "",
    spec.introText({ email: vars.email, newEmail: vars.newEmail }),
    "",
    `${spec.ctaLabel}:`,
    vars.actionUrl,
    "",
    `Link expiry: ${spec.expiryNote}`,
    "",
    `${spec.ignoreHeading} ${spec.ignoreBody}`,
    "",
    "------------------------------------------------------------",
    `Need help? Contact Programme Administration via the Portal Support Desk at ${siteUrl} (typical response within 2 working days, WAT). Replies to ${ASP_SENDER_EMAIL} are not monitored.`,
    `Publication Ethics & Policies: ${siteUrl}/policies`,
    `Privacy Policy & Confidentiality: ${siteUrl}/privacy`,
    "",
    `Operated by ${ASP_OPERATOR_NAME} — Born in Africa. Built for the World.`,
  ].join("\n");

  return { kind, subject: spec.subject, html, text };
}

export function mapSupabaseActionToKind(actionType: string): AuthEmailKind {
  switch (actionType) {
    case "signup":
      return "confirm-signup";
    case "recovery":
      return "reset-password";
    case "magiclink":
      return "magic-link";
    case "invite":
      return "invite-user";
    case "email_change":
    case "email_change_new":
    case "email_change_current":
      return "change-email";
    default:
      return "magic-link";
  }
}
