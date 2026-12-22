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

  if (!user && isProtected) {
    const signIn = request.nextUrl.clone();
    signIn.pathname = "/auth/sign-in";
    const fullTarget = `${pathname}${request.nextUrl.search}`;
    signIn.searchParams.set("next", fullTarget);
    return NextResponse.redirect(signIn);
  }
  return response;
}

export const config = {
  matcher: ["/account/:path*", "/workspace/:path*", "/auth/callback"],
};
