import { NextResponse, type NextRequest } from "next/server";
import {
  ASP_FROM_HEADER,
  mapSupabaseActionToKind,
  renderAuthEmail,
  resolvePortalSiteUrl,
} from "../../../../lib/auth-email-templates";
import { buildPortalCallbackUrl, verifyStandardWebhookSignature } from "../../../../lib/auth-email-hook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface SendEmailHookPayload {
  user?: {
    email?: string;
    new_email?: string;
  };
  email_data?: {
    token?: string;
    token_hash?: string;
    token_new?: string;
    token_hash_new?: string;
    redirect_to?: string;
    email_action_type?: string;
    site_url?: string;
  };
}

async function sendViaResend(apiKey: string, from: string, to: string, subject: string, html: string, text: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to: [to], subject, html, text }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "Resend error");
    throw new Error(`Resend HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }
}

export async function POST(request: NextRequest) {
  const hookSecret = process.env.SEND_EMAIL_HOOK_SECRET || "";
  const resendKey = process.env.RESEND_API_KEY || "";
  if (!hookSecret || !resendKey) {
    return NextResponse.json(
      { error: { http_code: 503, message: "Auth email hook is not configured." } },
      { status: 503 },
    );
  }

  const rawBody = await request.text();
  const valid = verifyStandardWebhookSignature(
    rawBody,
    {
      id: request.headers.get("webhook-id"),
      timestamp: request.headers.get("webhook-timestamp"),
      signature: request.headers.get("webhook-signature"),
    },
    hookSecret,
  );
  if (!valid) {
    return NextResponse.json(
      { error: { http_code: 401, message: "Invalid webhook signature." } },
      { status: 401 },
    );
  }

  let payload: SendEmailHookPayload;
  try {
    payload = JSON.parse(rawBody) as SendEmailHookPayload;
  } catch {
    return NextResponse.json(
      { error: { http_code: 400, message: "Invalid JSON payload." } },
      { status: 400 },
    );
  }

  const user = payload.user || {};
  const data = payload.email_data || {};
  const actionType = data.email_action_type || "";
  // Always resolve against scholarly.abbacomms.com (never Supabase's email_data.site_url which can be *.supabase.co/auth/v1)
  const siteUrl = resolvePortalSiteUrl(process.env.NEXT_PUBLIC_SITE_URL);
  const from = process.env.EMAIL_FROM || ASP_FROM_HEADER;

  try {
    const kind = mapSupabaseActionToKind(actionType);
    const messages: { to: string; tokenHash: string }[] = [];

    if (actionType === "email_change" && data.token_hash_new && user.new_email) {
      if (user.email) {
        messages.push({ to: user.email, tokenHash: data.token_hash_new });
      }
      if (data.token_hash) {
        messages.push({ to: user.new_email, tokenHash: data.token_hash });
      }
    } else if (user.email && data.token_hash) {
      messages.push({
        to: actionType === "email_change" && user.new_email ? user.new_email : user.email,
        tokenHash: data.token_hash,
      });
    }

    if (messages.length === 0) {
      return NextResponse.json(
        { error: { http_code: 400, message: "Missing recipient or verification token." } },
        { status: 400 },
      );
    }

    for (const msg of messages) {
      const actionUrl = buildPortalCallbackUrl(siteUrl, msg.tokenHash, actionType, data.redirect_to);
      const rendered = renderAuthEmail(kind, {
        actionUrl,
        siteUrl,
        email: user.email,
        newEmail: user.new_email,
      });
      await sendViaResend(resendKey, from, msg.to, rendered.subject, rendered.html, rendered.text);
    }

    return NextResponse.json({}, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        error: {
          http_code: 500,
          message: err instanceof Error ? err.message : "Failed to dispatch authentication email.",
        },
      },
      { status: 500 },
    );
  }
}
