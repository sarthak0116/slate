"use client";

import type { Resume } from "@/lib/resume";
import { Tick } from "../Chalked";
import { TypedText } from "./TypedText";

const COUNT = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"];

/** What the score means: the agent's summary of the resume. */
export function Summary({ resume, reading, type, onDone }: { resume: Resume; reading: boolean; type: boolean; onDone: () => void }) {
  const summary = resume.insight?.summary ?? null;
  if (reading) return <p className="slab__lead">Slate is reading your resume…</p>;
  if (summary) return <TypedText text={summary} type={type} onDone={onDone} />;
  return <p className="slab__lead">{resume.insight ? "No summary passed Slate’s checks for this version." : "Slate’s agent didn’t write a summary for this version."}</p>;
}

/** The fixes worth the most points first, then what already passes. */
export function Checks({ resume }: { resume: Resume }) {
  const { total, checks } = resume.score;
  const fixes = checks.filter((c) => c.points < c.max).sort((a, b) => b.max - b.points - (a.max - a.points));
  const passed = checks.filter((c) => c.points === c.max);
  return (
    <>
      <h2>{fixes.length === 0 ? "Every check passes" : `${COUNT[fixes.length] ?? fixes.length} ${fixes.length === 1 ? "fix" : "fixes"}, worth ${100 - total} points`}</h2>
      {fixes.length > 0 && (
        <ol className="fixes">
          {fixes.map((c) => (
            <li key={c.id} className="fix">
              <b>+{c.max - c.points}</b>
              <span>
                <strong>{c.label}</strong>
                {c.detail}
              </span>
            </li>
          ))}
        </ol>
      )}
      {passed.length > 0 && (
        <ul className="passed" aria-label="Already there">
          {passed.map((c) => (
            <li key={c.id} title={c.detail}>
              <Tick /> {c.label}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function Ideas({ tips }: { tips: string[] }) {
  if (tips.length === 0) return null;
  return (
    <section className="bit" aria-labelledby="ideas-h">
      <h2 id="ideas-h">Ideas from Slate’s agent</h2>
      <ul className="ideas">{tips.map((t, i) => <li key={i}>{t}</li>)}</ul>
    </section>
  );
}
