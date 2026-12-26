"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import gsap from "gsap";
import { useRouter, useSearchParams } from "next/navigation";
import { authMessage, CAPTCHA_FAILED } from "@/lib/authErrors";
import { solveCaptcha } from "@/lib/captcha";
import { lessMotion } from "@/lib/grow";
import { Slate } from "./app/Slate";
import { EMAIL_CODE_LENGTH, emailSignInReducer, initialEmailSignIn } from "@/lib/emailSignIn";

const codeLabel = `${EMAIL_CODE_LENGTH}-digit code`;
const codePattern = new RegExp(`^\\d{${EMAIL_CODE_LENGTH}}$`);

/** Supabase is a third of this page's code and is needed only once somebody signs in, so it comes after the page. */
const signIn = () => import("@/lib/supabase/client").then((m) => m.createBrowserSupabase().auth);

const START_ERRORS: Record<string, string> = {
  guest: "Guest sign-in is not available right now. Sign in with email instead.",
  google: "Google sign-in didn't work. Try again.",
};

/** Sign-in: the slate asks for an email, and a sheet of paper on it takes it, then the code. */
export function AuthCard() {
  const params = useSearchParams();
  const router = useRouter();
  const [status, setStatus] = useState(START_ERRORS[params.get("error") ?? ""] ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [entry, dispatch] = useReducer(emailSignInReducer, initialEmailSignIn);
  const wantsGuest = params.has("guest");
  const [busy, setBusy] = useState(wantsGuest);
  const [signedIn, setSignedIn] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const guestCheck = useRef<HTMLDivElement>(null);
  const emailCheck = useRef<HTMLDivElement>(null);
  const guestStarted = useRef(false);
  const wrong = Object.keys(errors).length > 0 || status !== "";

  // The paper shakes its head at a mistake, and turns over for the code.
  useEffect(() => {
    if (wrong && !lessMotion()) gsap.fromTo(sheet.current, { x: 0 }, { keyframes: { x: [0, -12, 10, -7, 4, 0] }, duration: 0.42, clearProps: "transform" });
  }, [wrong, errors, status]);
  const { step } = entry;
  const turned = useRef(step);
  useEffect(() => {
    if (turned.current === step) return;
    turned.current = step;
    if (!lessMotion()) gsap.fromTo(sheet.current, { rotationY: step === "code" ? -84 : 84, transformPerspective: 1100 }, { rotationY: 0, duration: 0.62, ease: "back.out(1.3)", clearProps: "transform" });
  }, [step]);

  // It is here by the time an email has been written.
  useEffect(() => void signIn().catch(() => {}), []);

  // "Continue as guest" comes back here from /start when there is a CAPTCHA: a solved one starts the guest.
  useEffect(() => {
    if (!wantsGuest || guestStarted.current) return;
    guestStarted.current = true;
    const start = async () => {
      const captchaToken = await solveCaptcha(guestCheck.current!);
      const { error } = await (await signIn()).signInAnonymously({ options: { captchaToken } });
      if (error) {
        setBusy(false);
        return setStatus(error.code === "captcha_failed" ? CAPTCHA_FAILED : START_ERRORS.guest);
      }
      setSignedIn(true);
      router.replace("/app/resume");
      router.refresh();
    };
    start().catch(() => {
      setBusy(false);
      setStatus(CAPTCHA_FAILED);
    });
  }, [wantsGuest, router]);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const address = entry.address.trim();
    const next: Record<string, string> = {};
    if (entry.step === "code") {
      if (!codePattern.test(entry.code.trim())) next.code = `Write the ${codeLabel} from the email.`;
    } else if (!/^\S+@\S+\.\S+$/.test(address)) {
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
    const auth = await signIn().catch(() => null);
    if (!auth) {
      setBusy(false);
      return setStatus(authMessage({}));
    }
    if (entry.step === "email") {
      let captchaToken: string | undefined;
      try {
        captchaToken = await solveCaptcha(emailCheck.current!);
      } catch {
        setBusy(false);
        return setStatus(CAPTCHA_FAILED);
      }
      const { error } = await auth.signInWithOtp({ email: address, options: { shouldCreateUser: true, captchaToken } });
      setBusy(false);
      if (error) return setStatus(authMessage(error));
      dispatch({ type: "sent", address });
      return;
    }
    const { error } = await auth.verifyOtp({ email: address, token: entry.code.trim(), type: "email" });
    if (error) {
      setBusy(false);
      return setStatus(authMessage(error));
    }
    setSignedIn(true);
    router.replace("/app");
    router.refresh();
  };

  const google = async () => {
    if (busy) return;
    setBusy(true);
    setStatus("");
    const auth = await signIn().catch(() => null);
    if (!auth) {
      setBusy(false);
      return setStatus(authMessage({}));
    }
    const { data, error } = await auth.signInWithOAuth({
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

  const field = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div className="field" key={name}>
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={errors[name] ? `${name}-err` : undefined}
        readOnly={busy}
        {...props}
      />
      {errors[name] ? (
        <span className="field__hint field__error" id={`${name}-err`}>{errors[name]}</span>
      ) : null}
    </div>
  );

  return (
    <Slate
      className="first"
      mood={signedIn ? "backed" : busy ? "reading" : wrong ? "missing" : step === "code" ? "waiting" : "idle"}
      joy={signedIn && "in"}
      write="sign in"
      say={
        <>
          <h1>Sign in to Slate</h1>
          <p className="slab__lead">No passwords. We email you a <span style={{ whiteSpace: "nowrap" }}>{codeLabel}</span>.</p>
          <div className="guest">
            <a className="sl-btn sl-btn--line" href="/start">Continue as guest</a>
            <div className="captcha" ref={guestCheck} />
            <p className="first__note">Use Slate now without an account. Add an email or Google later and keep everything.</p>
            <p className="first__note">By using Slate, you agree to the <a href="/terms">terms</a>. The <a href="/privacy">privacy page</a> says what Slate keeps.</p>
          </div>
        </>
      }
    >
      <div className="paper sign" ref={sheet}>
        <button type="button" className="sl-btn sl-btn--line" disabled={busy} onClick={google}>
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#4285F4" d="M45.1 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8c-.5 2.8-2.1 5.1-4.4 6.7v5.5h7.1c4.2-3.9 6.6-9.5 6.6-16.2z" />
            <path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.5-5.3l-7.1-5.5c-2 1.3-4.5 2.1-7.4 2.1-5.7 0-10.5-3.8-12.2-9H4.5v5.7C8.1 41.1 15.5 46 24 46z" />
            <path fill="#FBBC05" d="M11.8 28.3c-.4-1.3-.7-2.8-.7-4.3s.3-3 .7-4.3V14H4.5C3 17 2 20.4 2 24s1 7 2.5 10l7.3-5.7z" />
            <path fill="#EA4335" d="M24 10.7c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3C34.9 4.2 29.9 2 24 2 15.5 2 8.1 6.9 4.5 14l7.3 5.7c1.7-5.2 6.5-9 12.2-9z" />
          </svg>
          Continue with Google
        </button>
        <p className="or">or with email</p>
        <form className="fm" onSubmit={submit} noValidate>
          {entry.step === "code" ? (
            <>
              <p className="sign__to" id="code-recipient">
                We sent a code to {entry.address}.
              </p>
              {field("code", codeLabel, {
                type: "text",
                inputMode: "numeric",
                maxLength: EMAIL_CODE_LENGTH,
                autoComplete: "one-time-code",
                autoFocus: true,
                "aria-describedby": errors.code ? "code-recipient code-err" : "code-recipient",
                value: entry.code,
                onChange: (event) => dispatch({ type: "edit", value: event.target.value }),
              })}
              <button type="submit" className="sl-btn sl-btn--ink" disabled={busy}>Sign in</button>
              <button
                key="back"
                type="button"
                className="menu__out"
                disabled={busy}
                onClick={() => {
                  dispatch({ type: "changeEmail" });
                  setStatus("");
                  setErrors({});
                }}
              >
                Use a different email
              </button>
            </>
          ) : (
            <>
              {field("email", "Email", {
                type: "email",
                autoComplete: "email",
                inputMode: "email",
                spellCheck: false,
                autoFocus: entry.address !== "",
                value: entry.address,
                onChange: (event) => dispatch({ type: "edit", value: event.target.value }),
              })}
              <button type="submit" className="sl-btn sl-btn--ink" disabled={busy}>Email me a code</button>
            </>
          )}
          <div className="captcha" ref={emailCheck} />
          <p className="form__status" role="status">{status}</p>
        </form>
      </div>
    </Slate>
  );
}
