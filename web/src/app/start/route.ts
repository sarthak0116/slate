import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";

/** Every "Start with your resume" link: a visitor without a session becomes a guest, then everyone opens Resume.
 *  With a CAPTCHA set up, the sign-in card checks the visitor and starts the guest instead. */
export async function GET(request: NextRequest) {
  const go = (path: string) => NextResponse.redirect(new URL(path, request.url), 303);
  const supabase = await createServerSupabase();

  const { data, error } = await supabase.auth.getUser();
  if (data.user) return go("/app/resume");
  // No session, or one Supabase rejects (4xx), makes a guest. When Supabase can't be reached (status 0 or 5xx),
  // a guest would replace a session that may still be good, so say so instead.
  if (error && !(error.status && error.status < 500)) return go("/signin?error=guest");

  if (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) return go("/signin?guest=1");

  const { error: guestError } = await supabase.auth.signInAnonymously();
  if (guestError) return go("/signin?error=guest");
  return go("/app/resume");
}
