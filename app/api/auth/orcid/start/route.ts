import crypto from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "../../../../../lib/supabase/server";

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const origin = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || request.nextUrl.origin;

  if (!user) {
    return NextResponse.redirect(`${origin}/auth/sign-in?next=%2Faccount`);
  }

  const clientId = process.env.ORCID_CLIENT_ID?.trim();
  const clientSecret = process.env.ORCID_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return NextResponse.redirect(`${origin}/account?orcid=unconfigured`);
  }

  const orcidBase = (process.env.ORCID_BASE_URL?.trim() || "https://orcid.org").replace(/\/$/, "");
  const state = crypto.randomBytes(24).toString("hex");
  const redirectUri = `${origin}/api/auth/orcid/callback`;

  const authUrl = new URL(`${orcidBase}/oauth/authorize`);
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "/authenticate");
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(authUrl.toString());
  response.cookies.set("asp_orcid_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return response;
}
