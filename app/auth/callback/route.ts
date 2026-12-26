import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "../../../lib/supabase/server";

const ALLOWED_OTP_TYPES = new Set<EmailOtpType>([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

function safeDestination(requested: string | null, fallback = "/workspace/author"): string {
  if (!requested) return fallback;
  if (
    (requested.startsWith("/account") || requested.startsWith("/workspace") || requested.startsWith("/auth/reset-password")) &&
    !requested.includes("..") &&
    !requested.includes("\\") &&
    !requested.startsWith("//")
  ) {
    return requested;
  }
  return fallback;
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const rawType = request.nextUrl.searchParams.get("type");
  const defaultDest =
    rawType === "recovery" || rawType === "invite"
      ? "/auth/reset-password"
      : rawType === "email_change" || rawType === "magiclink"
        ? "/account"
        : "/workspace/author";
  const destination = safeDestination(request.nextUrl.searchParams.get("next"), defaultDest);

  const supabase = await createClient();

  if (tokenHash && rawType && ALLOWED_OTP_TYPES.has(rawType as EmailOtpType)) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: rawType as EmailOtpType,
    });
    if (!error) return NextResponse.redirect(new URL(destination, request.url));
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(destination, request.url));
  }

  return NextResponse.redirect(new URL("/auth/sign-in?message=confirmation-failed", request.url));
}
