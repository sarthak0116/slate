"use client";

import { useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";
import { Chalk } from "../../Chalk";
import { shownName } from "./SkillChips";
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
    <div className="resume__side">
      <div className="perch">
        <div>
          <h1 className="t-h2">Review skills</h1>
          <p className="muted">
            Changes save as v{next}. v{resume.version} stays as it was.
          </p>
        </div>
        <Chalk mood={error ? "missing" : saving ? "reading" : "idle"} />
      </div>

      <section className="chips" aria-labelledby="review-found-h">
        <h2 id="review-found-h" className="chips__h">
          Found on your resume
        </h2>
        <p className="chips__hint">Tap a skill to remove it.</p>
        <ul className="chips__list">
          {resume.skills.map((s) => {
            const removed = draft.removed.has(s.skill);
            return (
              <li key={s.skill}>
                <button
                  type="button"
                  className="chip"
                  data-removed={removed || undefined}
                  aria-pressed={removed}
                  aria-label={removed ? `${shownName(s, lines)}, removed` : `Remove ${shownName(s, lines)}`}
                  onClick={() => setDraft((d) => toggleRemoved(d, s.skill))}
                >
                  <i className="chip__dot" aria-hidden="true" />
                  {shownName(s, lines)}
                  {isSelfReported(s) && <span className="chip__note">you said so</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {resume.uncertainSkills.length > 0 && (
        <section className="chips" aria-labelledby="review-uncertain-h">
          <h2 id="review-uncertain-h" className="chips__h">
            Not counted, check these
          </h2>
          <ul className="review__uncertain">
            {resume.uncertainSkills.map((u) => (
              <li key={u.skill}>
                <span className="chip chip--uncertain chip--static">
                  <i className="chip__dot" aria-hidden="true" />
                  {shownName(u, lines)}
                </span>
                <span className="review__pair" role="group" aria-label={shownName(u, lines)}>
                  <button
                    type="button"
                    className="review__choice"
                    aria-pressed={draft.counted.has(u.skill)}
                    onClick={() => setDraft((d) => toggleCounted(d, u.skill))}
                  >
                    Count it, I said so
                  </button>
                  <button
                    type="button"
                    className="review__choice"
                    aria-pressed={draft.dismissed.has(u.skill)}
                    onClick={() => setDraft((d) => toggleDismissed(d, u.skill))}
                  >
                    Dismiss
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="chips" aria-labelledby="review-add-h">
        <h2 id="review-add-h" className="chips__h">
          Add a skill the resume doesn&apos;t show
        </h2>
        <div className="review__add">
          <input
            className="review__input"
            aria-label="Skill to add"
            placeholder="e.g. Git"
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
          <button type="button" className="btn btn--secondary btn--sm" onClick={add} disabled={!typed.trim()}>
            Add
          </button>
        </div>
        {draft.added.length > 0 && (
          <ul className="chips__list">
            {draft.added.map((a) => (
              <li key={a}>
                <button
                  type="button"
                  className="chip chip--added"
                  aria-label={`Don't add ${a}`}
                  onClick={() => setDraft((d) => untypeSkill(d, a))}
                >
                  + {a}
                  <span className="chip__note">you said so</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="resume__note">
        Added skills are marked &apos;you said so&apos;, never as from your resume. Approved drafts on v{resume.version} go
        back to draft.
      </p>

      {error && (
        <p className="resume__error" role="alert">
          {error}
        </p>
      )}

      <div className="btn-row">
        <button
          type="button"
          className="btn btn--primary"
          onClick={save}
          disabled={!reviewChanged(draft, found) || saving}
        >
          {saving ? "Saving…" : `Save as v${next}`}
        </button>
        <button type="button" className="btn btn--secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
      </div>
    </div>
  );
}
