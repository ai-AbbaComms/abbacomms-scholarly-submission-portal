import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "../../../lib/supabase/server";

function safeDestination(requested: string | null): string {
  if (!requested) return "/workspace/author";
  if (
    (requested.startsWith("/account") || requested.startsWith("/workspace") || requested.startsWith("/auth/reset-password")) &&
    !requested.includes("..") &&
    !requested.includes("\\") &&
    !requested.startsWith("//")
  ) {
    return requested;
  }
  return "/workspace/author";
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const destination = safeDestination(request.nextUrl.searchParams.get("next"));
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(destination, request.url));
  }
  return NextResponse.redirect(new URL("/auth/sign-in?message=confirmation-failed", request.url));
}
