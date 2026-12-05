"use client";

import { useState, ViewTransition } from "react";
import { Segmented } from "./Segmented";

const MODES = [
  { value: "signin", label: "Sign in" },
  { value: "signup", label: "Create account" },
];

export function AuthCard() {
  const [mode, setMode] = useState("signin");
  const [notice, setNotice] = useState("");
  const signup = mode === "signup";
  const action = signup ? "Create account" : "Sign in";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setNotice("Accounts aren't connected yet. Sign-in arrives in the next build step, so nothing was sent.");
  };

  return (
    <ViewTransition name="entry" share="morph" default="none">
      <div className="auth-card">
        <h1>{signup ? "Create your account" : "Welcome back"}</h1>
        <p className="sub">
          {signup
            ? "Your resumes and drafts stay private to your account."
            : "Pick up where you left off."}
        </p>

        <Segmented
          name="mode"
          legend="Sign in or create an account"
          options={MODES}
          value={mode}
          onChange={(v) => {
            setMode(v);
            setNotice("");
          }}
        />

        <button type="button" className="btn btn-ghost" style={{ marginTop: "1.25rem" }} onClick={() => setNotice("Google sign-in isn't connected yet. It arrives in the next build step.")}>
          <GoogleMark />
          Continue with Google
        </button>

        <div className="divider">or with email</div>

        <form onSubmit={submit} noValidate={false}>
          {signup && (
            <div className="field">
              <label htmlFor="name">Name</label>
              <input id="name" name="name" autoComplete="name" required />
            </div>
          )}
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" autoComplete="email" required />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete={signup ? "new-password" : "current-password"}
              minLength={8}
              required
            />
            {signup && <span className="hint">At least 8 characters.</span>}
          </div>
          <button type="submit" className="btn btn-ink" style={{ marginTop: "1.25rem" }}>
            {action}
          </button>
        </form>

        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}

        <p className="auth-foot">Slate never shares your resume or sends an application without your approval.</p>
      </div>
    </ViewTransition>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#4285F4" d="M45.1 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8c-.5 2.8-2.1 5.1-4.4 6.7v5.5h7.1c4.2-3.9 6.6-9.5 6.6-16.2z" />
      <path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.5-5.3l-7.1-5.5c-2 1.3-4.5 2.1-7.4 2.1-5.7 0-10.5-3.8-12.2-9H4.5v5.7C8.1 41.1 15.5 46 24 46z" />
      <path fill="#FBBC05" d="M11.8 28.3c-.4-1.3-.7-2.8-.7-4.3s.3-3 .7-4.3V14H4.5C3 17 2 20.4 2 24s1 7 2.5 10l7.3-5.7z" />
      <path fill="#EA4335" d="M24 10.7c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3C34.9 4.2 29.9 2 24 2 15.5 2 8.1 6.9 4.5 14l7.3 5.7c1.7-5.2 6.5-9 12.2-9z" />
    </svg>
  );
}
