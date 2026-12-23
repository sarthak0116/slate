"use client";

import { useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";
import { Marked } from "../../Marks";
import { Slate } from "../Slate";
import { shownName } from "./Skills";
import {
  emptyReview,
  isSelfReported,
  reviewBody,
  reviewChanged,
  sourceLines,
  toggleCounted,
  toggleDismissed,
  toggleRemoved,
  typeSkill,
  untypeSkill,
  type ReviewDraft,
  type Resume,
} from "@/lib/resume";

/** Skill review: remove, count or dismiss, add. Saving makes the next version; this one stays as it was. */
export function Review({
  resume,
  nextVersion,
  token,
  onSaved,
  onCancel,
}: {
  resume: Resume;
  /** The API numbers a review after the lineage's newest version, which may be newer than this one. */
  nextVersion: number;
  token: string;
  onSaved: (saved: Resume) => Promise<void>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<ReviewDraft>(emptyReview);
  const [typed, setTyped] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const found = resume.skills.map((s) => s.skill);
  const lines = sourceLines(resume.sourceText);
  const next = nextVersion;

  const add = () => {
    setDraft((d) => typeSkill(d, typed));
    setTyped("");
  };

  const save = async () => {
    if (!reviewChanged(draft, found) || saving) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await apiFetch<Resume>(`/v1/resumes/${resume.id}/review`, token, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reviewBody(draft, found)),
      });
      await onSaved(saved);
    } catch (err) {
      if (err instanceof ApiError && err.code === "conflicting_review") {
        // The API knows aliases ("Postgres" is postgresql) that this page cannot match.
        setError("A skill you typed is another name for one you removed or dismissed. Keep one of the two.");
      } else {
        setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
      }
      setSaving(false);
    }
  };

  return (
    <Slate
      className="slab--follow"
      face="beside"
      mood={error ? "missing" : saving ? "reading" : "idle"}
      write="review"
      say={
        <>
          <h1 className="h1--mid">Review skills</h1>
          <p className="slab__lead">
            Changes save as v{next}. v{resume.version} stays as it was.
          </p>
        </>
      }
    >
      <section className="bit" aria-labelledby="review-found-h">
        <h2 id="review-found-h">Found on your resume</h2>
        <p className="bit__hint">Press a skill to strike it out.</p>
        <ul className="words">
          {resume.skills.map((s) => {
            const removed = draft.removed.has(s.skill);
            const name = shownName(s, lines);
            return (
              <li key={s.skill}>
                <button type="button" className="word" aria-pressed={removed} aria-label={removed ? `${name}, removed` : `Remove ${name}`} onClick={() => setDraft((d) => toggleRemoved(d, s.skill))}>
                  {removed ? <Marked by="strike">{name}</Marked> : name}
                  {isSelfReported(s) && <small> you said so</small>}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {resume.uncertainSkills.length > 0 && (
        <section className="bit" aria-labelledby="review-uncertain-h">
          <h2 id="review-uncertain-h">Not counted, check these</h2>
          <ul className="unsure">
            {resume.uncertainSkills.map((u) => {
              const choice = (on: boolean, words: string, flip: typeof toggleCounted) => (
                <button type="button" className="word" aria-pressed={on} onClick={() => setDraft((d) => flip(d, u.skill))}>
                  {on ? <Marked by="circle">{words}</Marked> : words}
                </button>
              );
              return (
                <li key={u.skill}>
                  <b>{shownName(u, lines)}</b>
                  <span role="group" aria-label={shownName(u, lines)}>
                    {choice(draft.counted.has(u.skill), "Count it, I said so", toggleCounted)}
                    {choice(draft.dismissed.has(u.skill), "Dismiss", toggleDismissed)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="bit" aria-labelledby="review-add-h">
        <h2 id="review-add-h">Add a skill the resume doesn&apos;t show</h2>
        <div className="slab__row">
          <input
            className="chalkline"
            aria-label="Skill to add"
            placeholder="Git, for example"
            value={typed}
            maxLength={80}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
          />
          <button type="button" className="sl-btn sl-btn--line" onClick={add} disabled={!typed.trim()}>
            Add
          </button>
        </div>
        {draft.added.length > 0 && (
          <ul className="words">
            {draft.added.map((a) => (
              <li key={a}>
                <button type="button" className="word" aria-label={`Don't add ${a}`} onClick={() => setDraft((d) => untypeSkill(d, a))}>
                  <Marked by="under">{a}</Marked>
                  <small> you said so</small>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="bit__hint">
        Added skills are marked &apos;you said so&apos;, never as from your resume. Approved drafts on v{resume.version} go
        back to draft.
      </p>

      {error && (
        <p className="is-bad" role="alert">
          {error}
        </p>
      )}

      <div className="slab__row">
        <button type="button" className="sl-btn" onClick={save} disabled={!reviewChanged(draft, found) || saving}>
          {saving ? "Saving…" : `Save as v${next}`}
        </button>
        <button type="button" className="sl-btn sl-btn--line" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
      </div>
    </Slate>
  );
}
