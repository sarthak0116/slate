"use client";

import { useState } from "react";
import { priority } from "@/lib/priority";
import type { Resume } from "@/lib/resume";
import { ScoreRing } from "./ScoreRing";
import { TypedText } from "./TypedText";

const band = (total: number) => (total >= 85 ? "Strong" : total >= 70 ? "Good" : total >= 50 ? "Fair" : "Needs work");

/** "Slate's read", in the order a reader acts on it: the score and what it means, the agent's summary,
 *  the fixes worth the most points, what already passes, then the agent's ideas. While the reading pass
 *  runs it holds its place, so nothing below it jumps when the summary arrives. */
export function Verdict({ resume, reading, type }: { resume: Resume; reading: boolean; type: boolean }) {
  // A fresh read arrives in order: the ring counts up during the scan; then the fixes and passed checks
  // rise in one after another while the summary types; the ideas follow once it has finished.
  const [typed, setTyped] = useState(!type);
  const rise = (base: string, i: number) =>
    type ? { className: `${base} arrive`.trim(), style: { "--i": i } as React.CSSProperties } : { className: base || undefined };
  const { total, checks } = resume.score;
  const fixes = checks.filter((c) => c.points < c.max).sort((a, b) => b.max - b.points - (a.max - a.points));
  const passed = checks.filter((c) => c.points === c.max);
  const summary = resume.insight?.summary ?? null;
  const tips = resume.insight?.tips ?? [];

  return (
    <section className="verdict" aria-labelledby="verdict-h" aria-busy={reading}>
      <h2 id="verdict-h" className="chips__h">
        Slate&apos;s read
      </h2>

      <div className="verdict__head">
        <ScoreRing total={total} count={type} />
        <div>
          <p className="verdict__band">
            {band(total)} <span className="muted">· {total} out of 100</span>
          </p>
          <p className="muted verdict__gain">
            {fixes.length === 0
              ? "Every check passes."
              : `Fixing the ${fixes.length === 1 ? "point" : `${fixes.length} points`} below could add up to ${100 - total}.`}
          </p>
        </div>
      </div>

      {reading ? (
        <p className="verdict__wait muted">Slate&apos;s agent is reading your resume…</p>
      ) : summary ? (
        <TypedText text={summary} type={type} onDone={() => setTyped(true)} />
      ) : (
        <p className="verdict__none muted">
          {resume.insight ? "No summary passed Slate's checks for this version." : "Slate's agent didn't write a summary for this version."}
        </p>
      )}

      {!reading && fixes.length > 0 && (
        <div className="verdict__block">
          <h3 {...rise("chips__h", 0)}>Fix first</h3>
          <ol className="fixes">
            {fixes.map((c, i) => {
              const level = priority(c.max - c.points);
              return (
                <li key={c.id} data-priority={level} {...rise("fix", i + 1)}>
                  <span className="fix__index" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span className="fix__body">
                    <span className="fix__title">{c.label}</span>
                    <span className="fix__detail">{c.detail}</span>
                  </span>
                  <span className="fix__meta">
                    <span className="fix__level">{level[0].toUpperCase() + level.slice(1)}</span>
                    <span className="fix__gain">+{c.max - c.points}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {!reading && passed.length > 0 && (
        <div {...rise("verdict__block", fixes.length + 1.5)}>
          <h3 className="chips__h">Already there</h3>
          <ul className="passed">
            {passed.map((c) => (
              <li key={c.id} title={c.detail}>
                <span aria-hidden="true">✓</span> {c.label}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!reading && (typed || !summary) && tips.length > 0 && (
        <div className="verdict__block">
          <h3 className="chips__h">Ideas from Slate&apos;s agent</h3>
          <ul className="ideas">
            {tips.map((t, i) => (
              <li key={i} {...rise("", i)}>
                {t}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
