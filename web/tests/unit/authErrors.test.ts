import { describe, expect, it } from "vitest";
import { authMessage } from "@/lib/authErrors";

describe("authMessage", () => {
  it("explains a wrong or expired code", () => {
    const text = "That code is wrong or has expired. Send a new one.";
    expect(authMessage({ code: "otp_expired" })).toBe(text);
    expect(authMessage({ message: "Token has expired or is invalid" })).toBe(text);
  });

  it("explains rate limits", () => {
    const text = "Too many codes sent. Wait a minute and try again.";
    expect(authMessage({ status: 429 })).toBe(text);
    expect(authMessage({ code: "over_email_send_rate_limit" })).toBe(text);
  });

  it("explains a failed CAPTCHA", () => {
    expect(authMessage({ code: "captcha_failed", status: 400 })).toBe("We couldn't check that you're human. Try again.");
  });

  it("explains Google not being set up", () => {
    expect(authMessage({ message: "Unsupported provider: provider is not enabled" })).toBe("Google sign-in is not set up yet");
  });

  it("explains an email that already has an account", () => {
    expect(authMessage({ code: "email_exists", status: 422 })).toBe(
      "That email already has an account. Sign out, then sign in with it.",
    );
  });

  it("falls back for anything else", () => {
    expect(authMessage({ message: "boom", status: 500 })).toBe("Sign-in didn't work. Try again.");
    expect(authMessage({})).toBe("Sign-in didn't work. Try again.");
  });
});
