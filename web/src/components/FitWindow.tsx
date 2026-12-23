"use client";

import { useState } from "react";
import { FitThreads } from "./FitThreads";
import { RadioPills } from "./RadioPills";
import { FOUND, PERSON, RESUME_LINES, ROLES, fitFor, type RoleId } from "./gl/resume";

const SOURCES = FOUND.map((s) => ({
  skill: s,
  line: RESUME_LINES.find((l) => l.skills?.includes(s))!.text,
}));

/** A count that rolls to its number like a counter's wheel. */
function Reel({ n }: { n: number }) {
  return (
    <span className="reel">
      <span className="sr-only">{n}</span>
      <span className="reel__wheel" aria-hidden="true" style={{ "--n": n } as React.CSSProperties}>
        {[0, 1, 2, 3, 4, 5].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </span>
    </span>
  );
}

/** The product at work: one resume, one role, the skill split and the sentence that explains it. */
export function FitWindow() {
  const [role, setRole] = useState<RoleId>("da");
  // The result is dealt again only when the visitor picks a role, never when it first scrolls in.
  const [dealt, setDealt] = useState(false);
  const fit = fitFor(role);

  return (
    <div className="app frame" role="group" aria-label={`Example: ${PERSON.name}'s resume compared with a role`}>
      <div className="app__side">
        <p className="app__label">Example resume: skills proved by {PERSON.name}&apos;s resume</p>
        <ul className="evidence">
          {SOURCES.map((s) => (
            <li key={s.skill} data-skill={s.skill} data-used={String((fit.role.skills as readonly string[]).includes(s.skill))}>
              <b>{s.skill}</b>
              <span>From: {s.line}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="app__main" aria-live="polite" data-dealt={dealt ? "" : undefined}>
        <RadioPills
          name="fit-role"
          legend="Role to compare against"
          options={ROLES.map((r) => ({ value: r.id, label: r.label }))}
          value={role}
          onChange={(v) => {
            setDealt(true);
            setRole(v as RoleId);
          }}
        />
        <div>
          <p className="fit-figure">
            <Reel n={fit.have.length} /> of {fit.role.skills.length} skills
          </p>
        </div>
        <div className="fit-bar" style={{ "--fill": fit.have.length / fit.role.skills.length } as React.CSSProperties}>
          <i />
        </div>
        <p key={role} className="fit-reason">{fit.reason}</p>
        {/* Keyed by role, so a new role fades the chips in again. */}
        <ul className="skills">
          {fit.have.map((s) => (
            <li key={`${role}-${s}`} data-skill={s} className="skill skill--have"><i aria-hidden="true" />{s}</li>
          ))}
          {fit.miss.map((s) => (
            <li key={`${role}-${s}`} className="skill skill--miss"><i aria-hidden="true" />{s}, missing</li>
          ))}
        </ul>
      </div>
      <FitThreads role={role} skills={fit.have} picked={dealt} />
    </div>
  );
}
