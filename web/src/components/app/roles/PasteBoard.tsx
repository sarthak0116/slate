"use client";

import { useState } from "react";
import { ApiError } from "@/lib/api";
import { looksLikeLink } from "@/lib/roles";
import { sourceLines } from "@/lib/resume";
import { createTarget, targetFromLink } from "@/lib/useRoles";
import { Scanner } from "../resume/Scanner";
import { Slate } from "../Slate";

const SCAN_MS = 1600;

/** A job the person found: its link or its text goes on the paper, and Slate adds it as one of theirs. */
export function PasteBoard({ token, onAdded, onClose }: { token: string; onAdded: (targetId: string) => Promise<void>; onClose: () => void }) {
  const [input, setInput] = useState("");
  const [reading, setReading] = useState<{ lines: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [organization, setOrganization] = useState("");
  const [saving, setSaving] = useState(false);
  const isLink = looksLikeLink(input);
  const pasted = !isLink && input.trim().length > 0;
  const canSubmit = isLink || (pasted && title.trim() && organization.trim() && !saving);

  const readLink = async () => {
    setError(null);
    setReading({ lines: [] });
    try {
      const target = await targetFromLink(token, input);
      setReading({ lines: sourceLines(target.rawText).slice(0, 40) });
      await new Promise((r) => setTimeout(r, SCAN_MS)); // the scan passes over the text it read
      await onAdded(target.id);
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
    } catch (e) {
      setSaving(false);
      setError(e instanceof ApiError ? e.message : "Slate couldn't save this job. Try again.");
    }
  };

  return (
    <Slate
      className="slab--fixed"
      face="beside"
      mood={reading || saving ? "reading" : error ? "missing" : "idle"}
      write={reading ? "reading" : "paste"}
      aria-busy={reading ? true : undefined}
      onKeyDown={(e) => e.key === "Escape" && !reading && !saving && onClose()}
      say={
        reading ? (
          <h2 className="h1--mid" role="status">Reading the posting</h2>
        ) : (
          <>
            <h2 className="h1--mid" id="paste-h">Check a job you found</h2>
            <p className="slab__lead">Paste its link or its text. LinkedIn, Naukri and Indeed links can&apos;t be read, so paste their text.</p>
          </>
        )
      }
    >
      {reading ? (
        <Scanner lines={reading.lines} />
      ) : (
        <form
          className="paper jobpaper"
          onSubmit={(e) => {
            e.preventDefault();
            if (canSubmit) void (isLink ? readLink() : addPasted());
          }}
        >
          <textarea
            aria-labelledby="paste-h"
            className="input"
            rows={pasted ? 7 : 3}
            placeholder="A link to a careers page, or the description"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            autoFocus
          />
          {pasted && (
            <div className="jobpaper__two">
              <div className="field">
                <label htmlFor="job-title">Job title</label>
                <input id="job-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
              </div>
              <div className="field">
                <label htmlFor="job-org">Company or drive</label>
                <input id="job-org" value={organization} onChange={(e) => setOrganization(e.target.value)} maxLength={160} />
              </div>
            </div>
          )}
          {error && <p className="field__error" role="alert">{error}</p>}
          <div className="slab__row">
            <button type="submit" className="sl-btn sl-btn--ink" disabled={!canSubmit}>{saving ? "Saving…" : "Check my chances"}</button>
            <button type="button" className="word" onClick={onClose}>Cancel</button>
          </div>
        </form>
      )}
    </Slate>
  );
}
