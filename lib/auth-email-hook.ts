import { createHmac, timingSafeEqual } from "node:crypto";
import { ASP_SITE_URL, resolvePortalSiteUrl, type AuthEmailKind } from "./auth-email-templates";

/**
 * Verifies Standard Webhooks HMAC-SHA256 signatures sent by Supabase Auth Send Email Hook.
 * Secret format: "v1,whsec_<base64>" or "whsec_<base64>".
 */
export function verifyStandardWebhookSignature(
  rawBody: string,
  headers: { id: string | null; timestamp: string | null; signature: string | null },
  rawSecret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature || !rawSecret) return false;

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(nowSeconds - tsNum) > 300) {
    return false;
  }

  const secretBase64 = rawSecret.replace(/^v1,/, "").replace(/^whsec_/, "").trim();
  if (!secretBase64) return false;

  const keyBytes = Buffer.from(secretBase64, "base64");
  const signedPayload = `${id}.${timestamp}.${rawBody}`;
  const expectedB64 = createHmac("sha256", keyBytes).update(signedPayload, "utf8").digest("base64");
  const expectedBuf = Buffer.from(expectedB64, "utf8");

  const candidates = signature.split(/\s+/).filter(Boolean);
  for (const part of candidates) {
    const [version, sigB64] = part.split(",", 2);
    if (version !== "v1" || !sigB64) continue;
    const actualBuf = Buffer.from(sigB64, "utf8");
    if (actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
}

export function buildPortalCallbackUrl(
  siteUrl: string | null | undefined,
  tokenHash: string,
  actionType: string,
  redirectTo?: string,
): string {
  const base = resolvePortalSiteUrl(siteUrl);
  const callback = new URL("/auth/callback", base);
  callback.searchParams.set("token_hash", tokenHash);
  callback.searchParams.set("type", actionType);

  let nextPath =
    actionType === "recovery" || actionType === "invite"
      ? "/auth/reset-password"
      : actionType === "email_change" || actionType === "magiclink"
        ? "/account"
        : "/workspace/author";

  if (redirectTo) {
    try {
      const parsed = new URL(redirectTo, base);
      const requestedNext = parsed.searchParams.get("next");
      if (
        requestedNext &&
        (requestedNext.startsWith("/account") ||
          requestedNext.startsWith("/workspace") ||
          requestedNext.startsWith("/auth/reset-password")) &&
        !requestedNext.includes("..") &&
        !requestedNext.startsWith("//")
      ) {
        nextPath = requestedNext;
      }
    } catch {
      // Fall back to default safe destination
    }
  }

  callback.searchParams.set("next", nextPath);
  return callback.toString();
}

export const SUPABASE_DASHBOARD_TEMPLATE_MAP: Record<
  AuthEmailKind,
  { actionUrl: string; newEmail?: string }
> = {
  "confirm-signup": {
    actionUrl: `${ASP_SITE_URL}/auth/callback?token_hash={{ .TokenHash }}&type=signup&next=%2Fworkspace%2Fauthor`,
  },
  "reset-password": {
    actionUrl: `${ASP_SITE_URL}/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=%2Fauth%2Freset-password`,
  },
  "magic-link": {
    actionUrl: `${ASP_SITE_URL}/auth/callback?token_hash={{ .TokenHash }}&type=magiclink&next=%2Faccount`,
  },
  "invite-user": {
    actionUrl: `${ASP_SITE_URL}/auth/callback?token_hash={{ .TokenHash }}&type=invite&next=%2Fauth%2Freset-password`,
  },
  "change-email": {
    actionUrl: `${ASP_SITE_URL}/auth/callback?token_hash={{ .TokenHash }}&type=email_change&next=%2Faccount`,
    newEmail: "{{ .NewEmail }}",
  },
};
