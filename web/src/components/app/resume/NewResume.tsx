"use client";

import { useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";
import type { Resume } from "@/lib/resume";
import { useAccountMenu } from "../AccountMenu";

const MAX_PDF_BYTES = 5 * 1024 * 1024;
const MAX_TEXT_CHARS = 200_000;
const LIMITS = "PDF up to 5 MB and 20 pages, or paste the text.";
const GUEST_NOTE = "Guests keep one resume. Sign in to keep more.";

type Mode = "pdf" | "text";

/** Upload a PDF or paste the text; on success hands back the new resume (its first version). */
export function NewResume({
  token,
  guest,
  onCreated,
  onCancel,
}: {
  token: string;
  guest: boolean;
  onCreated: (resume: Resume) => Promise<void>;
  onCancel?: () => void;
}) {
  const { openUpgrade } = useAccountMenu();
  const [mode, setMode] = useState<Mode>("pdf");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ message: string; guestLimit: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);

  const choose = (f: File | null) => {
    setError(null);
    if (!f) return setFile(null);
    const pdf = f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf");
    if (!pdf || f.size > MAX_PDF_BYTES) {
      setFile(null);
      setError({ message: `Slate can't read that file. ${LIMITS}`, guestLimit: false });
      return;
    }
    setFile(f);
  };

  const ready = mode === "pdf" ? file !== null : text.trim() !== "";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || sending) return;
    setSending(true);
    setError(null);
    try {
      let resume: Resume;
      if (mode === "pdf") {
        const body = new FormData();
        body.append("file", file!);
        resume = await apiFetch<Resume>("/v1/resumes/pdf", token, { method: "POST", body });
      } else {
        resume = await apiFetch<Resume>("/v1/resumes", token, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });
      }
      await onCreated(resume);
    } catch (err) {
      const api = err instanceof ApiError ? err : new ApiError(0, "unknown", "Something went wrong. Try again.");
      const guestLimit = api.code === "guest_limit";
      setError({ message: guestLimit ? GUEST_NOTE : api.message, guestLimit });
      setSending(false);
    }
  };

  return (
    <div className="resume">
      <div className="sheet-outline resume__empty" aria-hidden="true">
        <p>Your resume will sit here as paper, each proving line marked.</p>
      </div>
      <form className="resume__side" onSubmit={submit}>
        <h1 className="t-h2">Start with your resume</h1>
        <p className="muted">{LIMITS}</p>

        <div className="seg" role="radiogroup" aria-label="How to add your resume">
          {(
            [
              ["pdf", "Upload PDF"],
              ["text", "Paste text"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              className="seg__opt"
              onClick={() => {
                setMode(value);
                setError(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === "pdf" ? (
          <label
            className="drop"
            data-dragging={dragging || undefined}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              choose(e.dataTransfer.files[0] ?? null);
            }}
          >
            <input
              type="file"
              accept="application/pdf,.pdf"
              className="drop__input"
              onChange={(e) => choose(e.target.files?.[0] ?? null)}
            />
            {file ? (
              <span className="drop__file">{file.name}</span>
            ) : (
              <span>
                Drop a PDF here or <u>choose a file</u>
              </span>
            )}
          </label>
        ) : (
          <div className="field">
            <label htmlFor="resume-text">Resume text</label>
            <textarea
              id="resume-text"
              className="resume__text"
              value={text}
              maxLength={MAX_TEXT_CHARS}
              onChange={(e) => setText(e.target.value)}
              rows={10}
            />
          </div>
        )}

        {error && (
          <div className="resume__error" role="alert">
            <p>{error.message}</p>
            {error.guestLimit && (
              <button type="button" className="btn btn--secondary btn--sm" onClick={openUpgrade}>
                Create an account
              </button>
            )}
          </div>
        )}

        <div className="btn-row">
          <button type="submit" className="btn btn--primary" disabled={!ready || sending}>
            {sending ? "Reading…" : "Read my resume"}
          </button>
          {onCancel && (
            <button type="button" className="btn btn--secondary" onClick={onCancel} disabled={sending}>
              Cancel
            </button>
          )}
        </div>
        {guest && !error?.guestLimit && <p className="resume__note">{GUEST_NOTE}</p>}
      </form>
    </div>
  );
}
