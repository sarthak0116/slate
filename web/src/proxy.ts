import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { routeFor } from "@/lib/routes";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  let refreshed: { name: string; value: string; options: Parameters<typeof response.cookies.set>[2] }[] = [];
  let cacheHeaders: Record<string, string> = {};

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          refreshed = cookiesToSet;
          cacheHeaders = headers;
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v));
        },
      },
    },
  );

  // getClaims verifies the token against Supabase's cached public keys (refreshing an expired session first),
  // so a navigation doesn't wait on a round trip to Supabase Auth the way getUser did.
  const { data } = await supabase.auth.getClaims();
  const route = routeFor(request.nextUrl.pathname, Boolean(data?.claims));
  if (!route) return response;

  const redirect = NextResponse.redirect(new URL(route.redirect, request.url));
  refreshed.forEach(({ name, value, options }) => redirect.cookies.set(name, value, options));
  Object.entries(cacheHeaders).forEach(([k, v]) => redirect.headers.set(k, v));
  return redirect;
}

export const config = {
  matcher: ["/app/:path*", "/signin", "/start", "/auth/callback"],
};
