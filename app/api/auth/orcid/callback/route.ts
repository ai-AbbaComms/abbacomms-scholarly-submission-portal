import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "../../../../../lib/supabase/server";

export async function GET(request: NextRequest) {
  const origin = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || request.nextUrl.origin;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.redirect(`${origin}/auth/sign-in?next=%2Faccount`);
  }

  const code = request.nextUrl.searchParams.get("code")?.trim();
  const state = request.nextUrl.searchParams.get("state")?.trim();
  const errorParam = request.nextUrl.searchParams.get("error")?.trim();
  const expectedState = request.cookies.get("asp_orcid_state")?.value;

  const clearCookie = (res: NextResponse) => {
    res.cookies.set("asp_orcid_state", "", { path: "/", maxAge: 0 });
    return res;
  };

  if (errorParam || !code || !state || !expectedState || state !== expectedState) {
    return clearCookie(NextResponse.redirect(`${origin}/account?orcid=cancelled`));
  }

  const clientId = process.env.ORCID_CLIENT_ID?.trim();
  const clientSecret = process.env.ORCID_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return clearCookie(NextResponse.redirect(`${origin}/account?orcid=unconfigured`));
  }

  const orcidBase = (process.env.ORCID_BASE_URL?.trim() || "https://orcid.org").replace(/\/$/, "");
  const redirectUri = `${origin}/api/auth/orcid/callback`;

  try {
    const tokenRes = await fetch(`${orcidBase}/oauth/token`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
      }),
    });

    if (!tokenRes.ok) {
      return clearCookie(NextResponse.redirect(`${origin}/account?orcid=error`));
    }

    const payload = (await tokenRes.json()) as { orcid?: string; name?: string };
    const verifiedOrcid = (payload.orcid || "").trim();
    if (!/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(verifiedOrcid)) {
      return clearCookie(NextResponse.redirect(`${origin}/account?orcid=error`));
    }

    // Update profiles.orcid and mark authenticated metadata on the user record
    await supabase
      .from("profiles")
      .update({ orcid: verifiedOrcid, updated_at: new Date().toISOString() })
      .eq("user_id", user.id);

    await supabase.auth.updateUser({
      data: {
        orcid_verified: true,
        orcid_verified_id: verifiedOrcid,
        orcid_verified_at: new Date().toISOString(),
      },
    });

    return clearCookie(NextResponse.redirect(`${origin}/account?orcid=connected`));
  } catch {
    return clearCookie(NextResponse.redirect(`${origin}/account?orcid=error`));
  }
}
