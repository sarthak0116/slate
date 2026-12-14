"use client";

import type { Resume } from "@/lib/resume";
import { TypedText } from "./TypedText";

/** "Slate's read": the agent's checked summary, the checklist score and the agent's tips. While the reading
 *  pass runs it holds its place, so nothing below it jumps when it arrives. */
export function Verdict({ resume, reading, type }: { resume: Resume; reading: boolean; type: boolean }) {
  const { total, checks } = resume.score;
  const summary = resume.insight?.summary ?? null;
  const tips = resume.insight?.tips ?? [];
  return (
    <section className="verdict" aria-labelledby="verdict-h" aria-busy={reading}>
      <h2 id="verdict-h" className="chips__h">
        Slate&apos;s read
      </h2>
      {reading ? (
        <p className="verdict__wait muted">Slate&apos;s agent is reading your resume…</p>
      ) : summary ? (
        <TypedText text={summary} type={type} />
      ) : (
        <p className="verdict__none muted">
          {resume.insight ? "No summary passed Slate's checks for this version." : "Slate's agent didn't write a summary for this version."}
        </p>
      )}

      <div className="score">
        <div className="score__ring" style={{ "--score": total } as React.CSSProperties} role="img" aria-label={`Score ${total} out of 100`}>
          <b>{total}</b>
        </div>
        <ul className="score__checks">
          {checks.map((c) => (
            <li key={c.id} title={c.detail}>
              <span className={c.points === c.max ? "score__ok" : "score__short"} aria-hidden="true">
                {c.points === c.max ? "✓" : "–"}
              </span>
              <span>
                {c.label}
                {c.points < c.max && <span className="score__detail"> {c.detail}</span>}
              </span>
              <span className="muted">
                {c.points}/{c.max}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {!reading && tips.length > 0 && (
        <div className="verdict__tips">
          <h3 className="chips__h">What would make it stronger</h3>
          <ul>
            {tips.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
