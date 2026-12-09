"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { RadioPills } from "./RadioPills";

const MODES = [
  { value: "signin", label: "Sign in" },
  { value: "signup", label: "Create account" },
] as const;

export function AuthCard() {
  const params = useSearchParams();
  const [mode, setMode] = useState<string>(params.get("new") ? "signup" : "signin");
  const [status, setStatus] = useState(
    params.get("error") === "guest" ? "Guest sign-in is not available right now. Sign in with email instead." : "",
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [email, setEmail] = useState("");
  const signup = mode === "signup";

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const next: Record<string, string> = {};
    if (email) {
      if (!/^\d{6}$/.test(String(f.get("code") || "").trim())) next.code = "Write the 6-digit code from the email.";
    } else {
      if (signup && !String(f.get("name") || "").trim()) next.name = "Write your name.";
      if (!/^\S+@\S+\.\S+$/.test(String(f.get("email") || ""))) next.email = "Write an email address with an @.";
    }
    setErrors(next);
    if (Object.keys(next).length) {
      setStatus(`${Object.keys(next).length} field${Object.keys(next).length > 1 ? "s" : ""} to fix.`);
      const first = Object.keys(next)[0];
      e.currentTarget.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
      return;
    }
    if (!email) {
      setEmail(String(f.get("email")).trim());
      setStatus("Accounts are not connected yet, so no code was sent. Sign-in opens in the next release.");
      return;
    }
    setStatus("Accounts are not connected yet, so nothing was sent. Sign-in opens in the next release.");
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
    <div className="auth-card">
      <div className="stack-4">
        <h1>{signup ? "Create your Slate account" : "Sign in to Slate"}</h1>
        <p className="muted">{signup ? "Your resumes and drafts stay private to your account." : "Pick up your resumes, drafts and practice where you left them."}</p>
      </div>
      <RadioPills
        name="mode"
        legend="Sign in or create an account"
        options={MODES}
        value={mode}
        onChange={(v) => {
          setMode(v);
          setStatus("");
          setErrors({});
          setEmail("");
        }}
      />
      <button
        type="button"
        className="btn btn--secondary"
        onClick={() => setStatus("Google sign-in is not connected yet, so nothing was sent.")}
      >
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
            <button type="submit" className="btn btn--primary">{signup ? "Create account" : "Sign in"}</button>
            <button
              key="back"
              type="button"
              className="btn btn--secondary"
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
            {signup && field("name", "Name", { autoComplete: "name" })}
            {field("email", "Email", { type: "email", autoComplete: "email", inputMode: "email", spellCheck: false })}
            <button type="submit" className="btn btn--primary">Email me a code</button>
          </>
        )}
        <p className="form__status" role="status">{status}</p>
      </form>
    </div>
  );
}
