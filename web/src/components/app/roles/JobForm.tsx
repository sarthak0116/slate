"use client";

import { useState } from "react";
import { ApiError } from "@/lib/api";
import type { TargetBody } from "@/lib/useRoles";

/** An edit of one of the person's own jobs: its title, organisation and description. */
export function JobForm({ initial, submitLabel, onSubmit, onCancel }: {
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
      className="paper jobpaper"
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
      <div className="jobpaper__two">
        <div className="field">
          <label htmlFor="job-title">Job title</label>
          <input id="job-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} autoFocus />
        </div>
        <div className="field">
          <label htmlFor="job-org">Company or drive</label>
          <input id="job-org" value={organization} onChange={(e) => setOrganization(e.target.value)} maxLength={160} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="job-text">Description</label>
        <textarea id="job-text" rows={8} value={rawText} onChange={(e) => setRawText(e.target.value)} />
      </div>
      {error && <p className="field__error" role="alert">{error}</p>}
      <div className="slab__row">
        <button type="submit" className="sl-btn sl-btn--ink" disabled={!ready}>{busy ? "Saving…" : submitLabel}</button>
        <button type="button" className="word" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
