"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";
import { sourceLines, type Resume } from "@/lib/resume";
import { MAX_RESUME_CHARS, readablePdf, RESUME_LIMITS, uploadWithProgress } from "@/lib/upload";
import { givenResume, takeResume } from "@/lib/welcome";
import { useAccountMenu } from "../AccountMenu";
import { Scribble } from "../Chalked";
import { Slate } from "../Slate";
import { Scanner } from "./Scanner";

const GUEST_NOTE = "Guests keep one resume. Sign in to keep more.";

type Mode = "pdf" | "text";

/** The first screen of the app: a sheet of paper on the slate, waiting for a resume. A PDF is read as soon as it is chosen;
 *  text waits for its button. On success it hands back the new resume (its first version). */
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
  const [text, setText] = useState("");
  const [sending, setSending] = useState(() => givenResume() !== null); // the welcome may have been given one
  const [uploaded, setUploaded] = useState<number | null>(null); // share of the PDF sent, while it uploads
  const [readingText, setReadingText] = useState<string | null>(null); // the text being read, once known
  const [error, setError] = useState<{ message: string; guestLimit: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);

  const choose = (f: File | null) => {
    if (!f || sending) return;
    if (!readablePdf(f)) {
      setError({ message: `Slate can't read that file. ${RESUME_LIMITS}`, guestLimit: false });
      return;
    }
    void read(f);
  };

  const uploading = uploaded !== null && uploaded < 1;

  const readResume = (body: string) =>
    apiFetch<Resume>("/v1/resumes", token, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: body }),
    });

  const read = async (from: File | string) => {
    setSending(true);
    setError(null);
    scrollTo(0, 0); // on a phone the button is far down, and all that follows starts at the top
    try {
      let resume: Resume;
      if (typeof from !== "string") {
        // First the PDF's text, so the paper can show it while it is read.
        const body = new FormData();
        body.append("file", from);
        setUploaded(0);
        const extracted = await uploadWithProgress<{ text: string }>("/v1/resumes/pdf/text", token, body, setUploaded);
        setUploaded(null);
        setReadingText(extracted.text);
        resume = await readResume(extracted.text);
      } else {
        setReadingText(from);
        resume = await readResume(from);
      }
      scrollTo(0, 0);
      await onCreated(resume);
    } catch (err) {
      const api = err instanceof ApiError ? err : new ApiError(0, "unknown", "Something went wrong. Try again.");
      const guestLimit = api.code === "guest_limit";
      setError({ message: guestLimit ? GUEST_NOTE : api.message, guestLimit });
      setSending(false);
      setUploaded(null);
      setReadingText(null);
    }
  };

  const readGiven = useEffectEvent(() => {
    const resume = givenResume();
    takeResume();
    if (resume !== null) void read(resume);
  });
  useEffect(() => readGiven(), []);

  if (sending) {
    return (
      <Slate
        className="first"
        mood="reading"
        write="reading"
        say={
          <>
            <h1>Reading your resume</h1>
            <p className="slab__lead" role="status">{uploading ? `Sending the PDF, ${Math.round((uploaded ?? 0) * 100)}%` : "Slate is reading it line by line and marking the words that show a skill."}</p>
            <Scribble />
          </>
        }
      >
        <Scanner lines={readingText === null ? null : sourceLines(readingText)} />
      </Slate>
    );
  }

  return (
    <Slate
      className="first"
      mood={dragging ? "happy" : error ? "missing" : "idle"}
      write="first"
      say={
        <>
          <h1>Start with your resume</h1>
          <p className="slab__lead">Slate reads it and ties each skill to the line it came from. Then it finds the roles you can back up.</p>
          {error && (
            <div className="first__error" role="alert">
              <p>{error.message}</p>
              {error.guestLimit && <button type="button" className="sl-btn" onClick={openUpgrade}>Create an account</button>}
            </div>
          )}
          <div className="slab__row">
            <button
              type="button"
              className="sl-btn sl-btn--line"
              onClick={() => {
                setMode(mode === "pdf" ? "text" : "pdf");
                setError(null);
              }}
            >
              {mode === "pdf" ? "Paste the text instead" : "Upload a PDF instead"}
            </button>
            {onCancel && <button type="button" className="sl-btn sl-btn--line" onClick={onCancel}>Cancel</button>}
          </div>
          {guest && !error?.guestLimit && <p className="first__note">{GUEST_NOTE}</p>}
        </>
      }
    >
      {mode === "pdf" ? (
        <label
          key="pdf"
          className="paper first__paper drop"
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
          <i className="drop__bar" /><i className="drop__bar" />
          <span className="drop__area">
            <b>Drop your PDF here</b>
            <span>Up to 5 MB and 20 pages</span>
            <input
              type="file"
              accept="application/pdf,.pdf"
              className="drop__input"
              aria-label="Choose a file"
              onChange={(e) => {
                choose(e.target.files?.[0] ?? null);
                e.target.value = ""; // the same file can be chosen again after an error
              }}
            />
            <span className="sl-btn sl-btn--ink" aria-hidden="true">Choose a file</span>
          </span>
        </label>
      ) : (
        <form
          key="text"
          className="paper first__paper first__text"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) void read(text);
          }}
        >
          <label htmlFor="resume-text">Resume text</label>
          <textarea id="resume-text" autoFocus value={text} maxLength={MAX_RESUME_CHARS} onChange={(e) => setText(e.target.value)} placeholder="Paste all of it. Slate sorts out the lines." />
          <button type="submit" className="sl-btn sl-btn--ink" disabled={!text.trim()}>Read my resume</button>
        </form>
      )}
    </Slate>
  );
}
