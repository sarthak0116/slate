import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";

/** Where Google sends the visitor back: trade the code for a session, then open the app. */
export async function GET(request: NextRequest) {
  const go = (path: string) => NextResponse.redirect(new URL(path, request.url), 303);
  const code = request.nextUrl.searchParams.get("code");
  if (!code) return go("/signin?error=google");

  const supabase = await createServerSupabase();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  return go(error ? "/signin?error=google" : "/app");
}
