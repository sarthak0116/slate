"use client";

import { displayName, isSelfReported, type Resume } from "@/lib/resume";

/** A skill named as the resume writes it, read from its own line (or the person's own words). */
export const shownName = (s: { skill: string; line: number | null; evidence: string }, lines: string[]) =>
  displayName(s.skill, s.line !== null ? lines[s.line] : s.evidence);

/** The version's skills: what the resume proves, then the mentions Slate did not count. */
export function SkillChips({
  resume,
  lines,
  selected,
  onSelect,
  shown,
}: {
  /** During the reading pass, the skills reached so far; the rest wait out of sight. */
  shown?: Set<string>;
  resume: Resume;
  /** The resume's lines, so a pick can quote the whole line it came from. */
  lines: string[];
  selected: string | null;
  onSelect: (skill: string) => void;
}) {
  return (
    <>
      <section className="chips" aria-labelledby="found-h">
        <h2 id="found-h" className="chips__h">
          Found on your resume
        </h2>
        {resume.skills.length === 0 ? (
          <p className="chips__none">Slate found no skills it can tie to a line.</p>
        ) : (
          <ul className="chips__list">
            {resume.skills.map((s) => (
              <li key={s.skill}>
                <button
                  type="button"
                  className="chip"
                  data-waiting={(shown && !shown.has(s.skill)) || undefined}
                  aria-pressed={selected === s.skill}
                  onClick={() => onSelect(s.skill)}
                >
                  <i className="chip__dot" aria-hidden="true" />
                  {shownName(s, lines)}
                  {isSelfReported(s) && <span className="chip__note">you said so</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {resume.uncertainSkills.length > 0 && (
        <section className="chips" aria-labelledby="uncertain-h">
          <h2 id="uncertain-h" className="chips__h">
            Not counted, check these
          </h2>
          <ul className="chips__list">
            {resume.uncertainSkills.map((u) => (
              <li key={u.skill}>
                <button
                  type="button"
                  className="chip chip--uncertain"
                  data-waiting={(shown && !shown.has(u.skill)) || undefined}
                  aria-pressed={selected === u.skill}
                  onClick={() => onSelect(u.skill)}
                >
                  <i className="chip__dot" aria-hidden="true" />
                  {shownName(u, lines)}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Detail resume={resume} lines={lines} selected={selected} />
    </>
  );
}

/** What the picked skill rests on: the resume's own words, or the person's statement. */
function Detail({ resume, lines, selected }: { resume: Resume; lines: string[]; selected: string | null }) {
  const found = resume.skills.find((s) => s.skill === selected);
  const uncertain = resume.uncertainSkills.find((u) => u.skill === selected);
  if (!found && !uncertain) return null;
  // The whole line when the API placed it, else the phrase it matched.
  const quote = (s: { line: number | null; evidence: string }) =>
    (s.line !== null && lines[s.line]?.trim()) || s.evidence;
  return (
    <div className="chips__detail" aria-live="polite">
      {found && isSelfReported(found) && <p>You added {shownName(found, lines)} in a review. Slate treats it as your statement, not as something your resume shows.</p>}
      {found && !isSelfReported(found) && (
        <p>
          From your resume: <q>{quote(found)}</q>
        </p>
      )}
      {uncertain && (
        <>
          <p>
            From your resume: <q>{quote(uncertain)}</q>
          </p>
          <p className="muted">{uncertain.reason}</p>
        </>
      )}
    </div>
  );
}
