"use client";

import { startTransition, useLayoutEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { growIn, shrinkOut } from "@/lib/grow";
import { looksLikeLink } from "@/lib/roles";
import { sourceLines } from "@/lib/resume";
import { createTarget, targetFromLink, type TargetBody } from "@/lib/useRoles";
import { useChalkMood } from "@/lib/chalk";
import { Scanner } from "../resume/Scanner";

const SCAN_MS = 1600;

/** The first addjob in the grid: paste a job link or a description, and Slate adds it as one of your jobs. */
export function PasteTile({ token, onAdded }: { token: string; onAdded: (targetId: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [reading, setReading] = useState<{ lines: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [organization, setOrganization] = useState("");
  const [saving, setSaving] = useState(false);
  const isLink = looksLikeLink(input);
  useChalkMood(reading || saving ? "reading" : error ? "missing" : null);
  const form = useRef<HTMLFormElement>(null);
  const tile = useRef<DOMRect>(null); // where the closed tile was: the form grows out of it
  useLayoutEffect(() => {
    if (open && form.current && tile.current) void growIn(form.current, tile.current);
  }, [open]);

  const close = () => {
    setOpen(false);
    setInput("");
    setTitle("");
    setOrganization("");
    setError(null);
    setReading(null);
    setSaving(false);
  };

  if (!open) {
    return (
      <button
        type="button"
        className="addjob"
        onClick={(e) => {
          tile.current = e.currentTarget.getBoundingClientRect();
          startTransition(() => setOpen(true)); // a transition, so the cards around it slide
        }}
      >
        <span className="addjob__title">＋ Check a job you found</span>
        <span className="addjob__hint">
          Paste a link from Amazon, Google, Microsoft or a company careers page, or paste the description.
        </span>
      </button>
    );
  }

  if (reading) {
    return (
      <div className="addjob addjob--open addjob--reading" aria-busy="true">
        <p className="status">
          <span className="dot dot--wait" aria-hidden="true" />
          Reading the posting…
        </p>
        <Scanner lines={reading.lines} />
      </div>
    );
  }

  const readLink = async () => {
    setError(null);
    setReading({ lines: [] });
    try {
      const target = await targetFromLink(token, input);
      setReading({ lines: sourceLines(target.rawText).slice(0, 40) });
      await new Promise((r) => setTimeout(r, SCAN_MS)); // the scan passes over the text it read
      await onAdded(target.id);
      close();
    } catch (e) {
      setReading(null);
      setError(e instanceof ApiError ? e.message : "Slate couldn't read that link. Paste the description instead.");
    }
  };

  const addPasted = async () => {
    setError(null);
    setSaving(true);
    try {
      const target = await createTarget(token, { title, organization, rawText: input, sourceUrl: null });
      await onAdded(target.id);
      close();
    } catch (e) {
      setSaving(false);
      setError(e instanceof ApiError ? e.message : "Slate couldn't save this job. Try again.");
    }
  };
  const cancel = async () => {
    if (form.current && (await shrinkOut(form.current))) startTransition(close);
  };
  const pasted = !isLink && input.trim().length > 0;
  const canSubmit = isLink || (pasted && title.trim() && organization.trim() && !saving);

  return (
    <form
      ref={form}
      className="addjob addjob--open"
      onSubmit={(e) => {
        e.preventDefault();
        if (!canSubmit) return;
        void (isLink ? readLink() : addPasted());
      }}
    >
      <label className="addjob__title" htmlFor="job-input">
        Check a job you found
      </label>
      <textarea
        id="job-input"
        className="addjob__input"
        rows={pasted ? 6 : 2}
        placeholder="https://www.amazon.jobs/en/jobs/… or paste the description"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        autoFocus
      />
      {pasted ? (
        <div className="addjob__fields">
          <div className="field">
            <label htmlFor="job-title">Job title</label>
            <input id="job-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
          </div>
          <div className="field">
            <label htmlFor="job-org">Company or drive</label>
            <input id="job-org" value={organization} onChange={(e) => setOrganization(e.target.value)} maxLength={160} />
          </div>
        </div>
      ) : (
        <p className="addjob__hint">LinkedIn, Naukri and Indeed links can&apos;t be read: paste their text instead.</p>
      )}
      {error && (
        <p className="role__error" role="alert">
          {error}
        </p>
      )}
      <div className="btn-row">
        <button type="submit" className="btn btn--primary btn--sm" disabled={!canSubmit}>
          {saving ? "Saving…" : "Check my chances"}
        </button>
        <button type="button" className="btn btn--secondary btn--sm" onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Title, organisation and the description: a pasted job, or an edit of one. */
export function JobForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: { title: string; organization: string; rawText: string; sourceUrl: string | null };
  submitLabel: string;
  onSubmit: (body: TargetBody) => Promise<void>;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial.title);
  const [organization, setOrganization] = useState(initial.organization);
  const [rawText, setRawText] = useState(initial.rawText);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = title.trim() && organization.trim() && rawText.trim() && !busy;

  return (
    <form
      className="jobform"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ready) return;
        setBusy(true);
        setError(null);
        try {
          await onSubmit({ title, organization, rawText, sourceUrl: initial.sourceUrl });
        } catch (err) {
          setError(err instanceof ApiError ? err.message : "Slate couldn't save this job. Try again.");
          setBusy(false);
        }
      }}
    >
      <div className="field">
        <label htmlFor="job-title">Job title</label>
        <input id="job-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} autoFocus />
      </div>
      <div className="field">
        <label htmlFor="job-org">Company or drive</label>
        <input id="job-org" value={organization} onChange={(e) => setOrganization(e.target.value)} maxLength={160} />
      </div>
      <div className="field">
        <label htmlFor="job-text">Description</label>
        <textarea id="job-text" className="addjob__input" rows={6} value={rawText} onChange={(e) => setRawText(e.target.value)} />
      </div>
      {error && (
        <p className="role__error" role="alert">
          {error}
        </p>
      )}
      <div className="btn-row">
        <button type="submit" className="btn btn--primary btn--sm" disabled={!ready}>
          {busy ? "Saving…" : submitLabel}
        </button>
        <button type="button" className="btn btn--secondary btn--sm" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
