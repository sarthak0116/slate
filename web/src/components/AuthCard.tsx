"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { authMessage } from "@/lib/authErrors";

const START_ERRORS: Record<string, string> = {
  guest: "Guest sign-in is not available right now. Sign in with email instead.",
  google: "Google sign-in didn't work. Try again.",
};

export function AuthCard() {
  const params = useSearchParams();
  const router = useRouter();
  const [status, setStatus] = useState(START_ERRORS[params.get("error") ?? ""] ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const f = new FormData(form);
    const next: Record<string, string> = {};
    if (email) {
      if (!/^\d{6}$/.test(String(f.get("code") || "").trim())) next.code = "Write the 6-digit code from the email.";
    } else if (!/^\S+@\S+\.\S+$/.test(String(f.get("email") || ""))) {
      next.email = "Write an email address with an @.";
    }
    setErrors(next);
    if (Object.keys(next).length) {
      setStatus("1 field to fix.");
      form.querySelector<HTMLInputElement>(`[name="${Object.keys(next)[0]}"]`)?.focus();
      return;
    }

    setBusy(true);
    setStatus("");
    const supabase = createBrowserSupabase();
    if (!email) {
      const address = String(f.get("email")).trim();
      const { error } = await supabase.auth.signInWithOtp({ email: address, options: { shouldCreateUser: true } });
      setBusy(false);
      if (error) return setStatus(authMessage(error));
      setEmail(address);
      return;
    }
    const { error } = await supabase.auth.verifyOtp({ email, token: String(f.get("code")).trim(), type: "email" });
    if (error) {
      setBusy(false);
      return setStatus(authMessage(error));
    }
    router.replace("/app");
    router.refresh();
  };

  const google = async () => {
    if (busy) return;
    setBusy(true);
    setStatus("");
    const { data, error } = await createBrowserSupabase().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback`, skipBrowserRedirect: true },
    });
    if (error || !data.url) {
      setBusy(false);
      return setStatus(authMessage(error ?? {}));
    }
    // Supabase answers 400 JSON when the provider is off, which the browser would show as a bare page.
    // A working provider answers with a redirect, which the browser hides from fetch.
    try {
      const probe = await fetch(data.url, { redirect: "manual" });
      if (probe.type !== "opaqueredirect" && !probe.ok) {
        const body = await probe.json().catch(() => ({}));
        setBusy(false);
        return setStatus(authMessage({ message: body.msg ?? body.message, status: probe.status }));
      }
    } catch {
      // Not readable from here; let the browser go and show what it gets.
    }
    window.location.assign(data.url);
  };

  const field = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement>, hint?: string) => (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={errors[name] ? `${name}-err` : hint ? `${name}-hint` : undefined}
        {...props}
      />
      {errors[name] ? (
        <span className="field__hint field__error" id={`${name}-err`}>{errors[name]}</span>
      ) : hint ? (
        <span className="field__hint" id={`${name}-hint`}>{hint}</span>
      ) : null}
    </div>
  );

  return (
    <div className="auth__col">
      <div className="auth-card">
        <div className="stack-4">
          <h1>Sign in to Slate</h1>
          <p className="muted">No passwords. We email you a 6-digit code.</p>
        </div>
        <button type="button" className="btn btn--secondary" disabled={busy} onClick={google}>
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#4285F4" d="M45.1 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8c-.5 2.8-2.1 5.1-4.4 6.7v5.5h7.1c4.2-3.9 6.6-9.5 6.6-16.2z" />
            <path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.5-5.3l-7.1-5.5c-2 1.3-4.5 2.1-7.4 2.1-5.7 0-10.5-3.8-12.2-9H4.5v5.7C8.1 41.1 15.5 46 24 46z" />
            <path fill="#FBBC05" d="M11.8 28.3c-.4-1.3-.7-2.8-.7-4.3s.3-3 .7-4.3V14H4.5C3 17 2 20.4 2 24s1 7 2.5 10l7.3-5.7z" />
            <path fill="#EA4335" d="M24 10.7c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3C34.9 4.2 29.9 2 24 2 15.5 2 8.1 6.9 4.5 14l7.3 5.7c1.7-5.2 6.5-9 12.2-9z" />
          </svg>
          Continue with Google
        </button>
        <p className="or">or with email</p>
        <form className="stack-4" onSubmit={submit} noValidate>
          {email ? (
            <>
              {field("code", "6-digit code", { autoComplete: "one-time-code", inputMode: "numeric", maxLength: 6, autoFocus: true }, `We email the code to ${email}.`)}
              <button type="submit" className="btn btn--primary" disabled={busy}>Sign in</button>
              <button
                key="back"
                type="button"
                className="btn btn--secondary"
                disabled={busy}
                onClick={() => {
                  setEmail("");
                  setStatus("");
                  setErrors({});
                }}
              >
                Use a different email
              </button>
            </>
          ) : (
            <>
              {field("email", "Email", { type: "email", autoComplete: "email", inputMode: "email", spellCheck: false })}
              <button type="submit" className="btn btn--primary" disabled={busy}>Email me a code</button>
            </>
          )}
          <p className="form__status" role="status">{status}</p>
        </form>
      </div>
      <div className="auth__guest">
        <a className="btn btn--secondary" href="/start">Continue as guest</a>
        <p className="field__hint">Use Slate now without an account. Add an email or Google later and keep everything.</p>
      </div>
    </div>
  );
}
