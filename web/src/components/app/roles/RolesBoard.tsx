"use client";

import Link from "next/link";
import { skillName } from "@/lib/resume";
import { isWhole, type RoleCard } from "@/lib/roles";
import { Marked } from "../../Marks";
import { Rule } from "../Chalked";
import { Slate } from "../Slate";

/** What the slate says with no role open: how many of these roles the resume fits whole, and what they ask for most that it
 *  does not show. Each of those can be tried on, to see the roles it would complete. */
export function RolesBoard({ cards, hasResume, gaps, tried, more, onTry, onPlan }: {
  cards: RoleCard[];
  hasResume: boolean;
  /** The skills missing most, and how many of these roles ask for each. */
  gaps: { skill: string; count: number }[];
  /** The one tried on, if any, and how many more roles it would complete. */
  tried: string | null;
  more: number;
  onTry: (skill: string | null) => void;
  onPlan: (trigger: Element) => void;
}) {
  const whole = cards.filter(isWhole).length;
  const most = gaps[0]?.count ?? 1;
  return (
    <Slate
      className="slab--fixed"
      face="beside"
      mood={cards.length === 0 ? "missing" : more > 0 ? "backed" : hasResume ? "idle" : "waiting"}
      write={hasResume ? `best:${tried ?? ""}` : "none"}
      say={
        !hasResume ? (
          <>
            <h2 className="h1--mid">How well do you fit these roles?</h2>
            <p className="slab__lead">
              <Link href="/app/resume">Add your resume</Link> to see how well you fit each role.
            </p>
          </>
        ) : tried ? (
          <>
            <h2 className="h1--mid">
              {skillName(tried)} completes {more === 0 ? "none" : <Marked by="under">{more} {whole > 0 ? "more" : more === 1 ? "role" : "roles"}</Marked>}
            </h2>
            <p className="slab__lead">
              {more === 0
                ? "The roles that ask for it also ask for something else you don’t show yet."
                : `You’d have every skill ${more === 1 ? "that role asks" : "those roles ask"} for. ${more === 1 ? "It comes" : "They come"} first in the list.`}
            </p>
          </>
        ) : (
          <>
            <h2 className="h1--mid">
              {whole > 0 ? (
                <>
                  You have every skill for <Marked by="under">{whole === 1 ? "one role" : `${whole} roles`}</Marked>
                </>
              ) : (
                "Open a role to see how you fit"
              )}
            </h2>
            <p className="slab__lead">{whole > 0 ? "Open one to see the line on your resume behind each skill." : "Slate shows the line on your resume behind each skill it asks for."}</p>
          </>
        )
      }
    >
      {gaps.length > 0 && <Rule />}
      {gaps.length > 0 && (
        <section className="bit" aria-labelledby="gaps-h">
          <h2 id="gaps-h">Most missing across these roles</h2>
          <p className="bit__hint">Press one to try it on. It counts once your resume shows it.</p>
          <ul className="gaplist">
            {gaps.map((g, i) => (
              <li key={g.skill} style={{ "--w": g.count / most, "--i": i } as React.CSSProperties}>
                <button type="button" aria-pressed={tried === g.skill} onClick={() => onTry(tried === g.skill ? null : g.skill)}>
                  <b>{tried === g.skill ? <Marked by="circle">{skillName(g.skill)}</Marked> : skillName(g.skill)}</b>
                  <i aria-hidden="true" />
                  <span>{g.count} {g.count === 1 ? "role" : "roles"}</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="sl-btn sl-btn--line" onClick={(e) => onPlan(e.currentTarget)}>
            Plan these skills
          </button>
        </section>
      )}
    </Slate>
  );
}
