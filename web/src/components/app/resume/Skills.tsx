"use client";

import { Marked } from "../../Marks";
import { displayName, isSelfReported, type Resume } from "@/lib/resume";

/** A skill named as the resume writes it, read from its own line (or the person's own words). */
export const shownName = (s: { skill: string; line: number | null; evidence: string }, lines: string[]) =>
  displayName(s.skill, s.line !== null ? lines[s.line] : s.evidence);

/** The version's skills: what the resume proves, then the mentions Slate did not count. The one picked is circled. */
export function Skills({ resume, lines, selected, onSelect }: {
  resume: Resume;
  /** The resume's lines, so a pick can quote the whole line it came from. */
  lines: string[];
  selected: string | null;
  onSelect: (skill: string) => void;
}) {
  const word = (s: Resume["skills"][number] | Resume["uncertainSkills"][number], said: boolean) => {
    const name = shownName(s, lines);
    return (
      <li key={s.skill}>
        <button type="button" className="word" aria-pressed={selected === s.skill} onClick={() => onSelect(s.skill)}>
          {selected === s.skill ? <Marked by="circle">{name}</Marked> : name}
          {said && <small> you said so</small>}
        </button>
      </li>
    );
  };
  return (
    <>
      <section className="bit" aria-labelledby="found-h">
        <h2 id="found-h">Found on your resume</h2>
        {resume.skills.length === 0 ? <p className="bit__none">Slate found no skills it can tie to a line.</p> : <ul className="words">{resume.skills.map((s) => word(s, isSelfReported(s)))}</ul>}
      </section>
      {resume.uncertainSkills.length > 0 && (
        <section className="bit" aria-labelledby="uncertain-h">
          <h2 id="uncertain-h">Not counted, check these</h2>
          <ul className="words">{resume.uncertainSkills.map((u) => word(u, false))}</ul>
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
  // The whole line when the API placed it, else the phrase it matched.
  const quote = (s: { line: number | null; evidence: string }) => ((s.line !== null && lines[s.line]?.trim()) || s.evidence).replace(/^[-•*▪]\s+/, "");
  return (
    <div className="bit__detail" aria-live="polite">
      {found && isSelfReported(found) && <p>You added {shownName(found, lines)} in a review. Slate treats it as your statement, not as something your resume shows.</p>}
      {(uncertain || (found && !isSelfReported(found))) && (
        <p>
          From your resume: <q>{quote((found ?? uncertain)!)}</q>
        </p>
      )}
      {uncertain && <p className="is-bad">{uncertain.reason}</p>}
    </div>
  );
}
