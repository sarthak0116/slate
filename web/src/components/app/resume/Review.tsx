"use client";

import { useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";
import { emptyReview, isSelfReported, reviewBody, reviewChanged, type ReviewDraft, type Resume } from "@/lib/resume";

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
  const next = nextVersion;

  // Each change copies the draft, so React sees a new value.
  const change = (edit: (d: ReviewDraft) => void) =>
    setDraft((d) => {
      const copy: ReviewDraft = {
        removed: new Set(d.removed),
        counted: new Set(d.counted),
        dismissed: new Set(d.dismissed),
        added: [...d.added],
      };
      edit(copy);
      return copy;
    });

  const toggle = (set: Set<string>, skill: string) => (set.has(skill) ? set.delete(skill) : set.add(skill));

  const add = () => {
    const skill = typed.trim();
    if (!skill) return;
    change((d) => {
      if (!d.added.some((a) => a.trim().toLowerCase() === skill.toLowerCase())) d.added.push(skill);
    });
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
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
      setSaving(false);
    }
  };

  const typedKeys = new Set(draft.added.map((a) => a.trim().toLowerCase()));

  return (
    <div className="resume__side">
      <h1 className="t-h2">Review skills</h1>
      <p className="muted">
        Changes save as v{next}. v{resume.version} stays as it was.
      </p>

      <section className="chips" aria-labelledby="review-found-h">
        <h2 id="review-found-h" className="chips__h">
          Found on your resume
        </h2>
        <p className="chips__hint">Tap a skill to remove it.</p>
        <ul className="chips__list">
          {resume.skills.map((s) => {
            const removed = draft.removed.has(s.skill) && !typedKeys.has(s.skill.toLowerCase());
            return (
              <li key={s.skill}>
                <button
                  type="button"
                  className="chip"
                  data-removed={removed || undefined}
                  aria-pressed={removed}
                  aria-label={removed ? `${s.skill}, removed` : `Remove ${s.skill}`}
                  onClick={() => change((d) => toggle(d.removed, s.skill))}
                >
                  <i className="chip__dot" aria-hidden="true" />
                  {s.skill}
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
                  {u.skill}
                </span>
                <span className="review__pair" role="group" aria-label={u.skill}>
                  <button
                    type="button"
                    className="review__choice"
                    aria-pressed={draft.counted.has(u.skill)}
                    onClick={() =>
                      change((d) => {
                        d.dismissed.delete(u.skill);
                        toggle(d.counted, u.skill);
                      })
                    }
                  >
                    Count it, I said so
                  </button>
                  <button
                    type="button"
                    className="review__choice"
                    aria-pressed={draft.dismissed.has(u.skill)}
                    onClick={() =>
                      change((d) => {
                        d.counted.delete(u.skill);
                        toggle(d.dismissed, u.skill);
                      })
                    }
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
                  onClick={() => change((d) => void (d.added = d.added.filter((x) => x !== a)))}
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
