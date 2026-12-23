export type AuthErrorLike = { message?: string; code?: string; status?: number };

export const CAPTCHA_FAILED = "We couldn't check that you're human. Try again.";

/** Plain words for a Supabase auth error. */
export function authMessage(error: AuthErrorLike): string {
  const message = error.message ?? "";
  if (error.code === "otp_expired" || /token has expired or is invalid/i.test(message)) {
    return "That code is wrong or has expired. Send a new one.";
  }
  if (error.code === "captcha_failed") return CAPTCHA_FAILED;
  if (error.status === 429 || error.code === "over_email_send_rate_limit") {
    return "Too many codes sent. Wait a minute and try again.";
  }
  if (error.code === "email_exists") return "That email already has an account. Sign out, then sign in with it.";
  if (/provider is not enabled/i.test(message)) return "Google sign-in is not set up yet";
  return "Sign-in didn't work. Try again.";
}
