import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data: { user } } = await supabase.auth.getUser();
  const pathname = request.nextUrl.pathname;
  const isProtected = pathname.startsWith("/account") || pathname.startsWith("/workspace");
  const isAuthEntry = pathname === "/auth/sign-in" || pathname === "/auth/sign-up";

  if (!user && isProtected) {
    const signIn = request.nextUrl.clone();
    signIn.pathname = "/auth/sign-in";
    const fullTarget = `${pathname}${request.nextUrl.search}`;
    signIn.searchParams.set("next", fullTarget);
    return NextResponse.redirect(signIn);
  }

  if (user && isAuthEntry) {
    const requestedNext = request.nextUrl.searchParams.get("next") || "";
    const requestedProg = (request.nextUrl.searchParams.get("programme") || "").toUpperCase();
    const target = request.nextUrl.clone();
    if (
      (requestedNext.startsWith("/account") || requestedNext.startsWith("/workspace")) &&
      !requestedNext.includes("..") &&
      !requestedNext.includes("\\") &&
      !requestedNext.startsWith("//")
    ) {
      const parsed = new URL(requestedNext, request.nextUrl.origin);
      target.pathname = parsed.pathname;
      target.search = parsed.search;
    } else if (requestedProg === "AICIC" || requestedProg === "AJIC") {
      target.pathname = "/workspace/author";
      target.search = `?section=new&programme=${requestedProg}`;
    } else {
      target.pathname = "/workspace/author";
      target.search = "";
    }
    return NextResponse.redirect(target);
  }

  return response;
}

export const config = {
  matcher: ["/account/:path*", "/workspace/:path*", "/auth/:path*"],
};
