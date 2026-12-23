"use client";

import Link from "next/link";
import { skillName } from "@/lib/resume";
import { mostMissing, type RoleCard } from "@/lib/roles";
import { Marked } from "../../Marks";
import { Rule } from "../Chalked";
import { Slate } from "../Slate";

/** What the slate says with no role open: how many of these roles the resume fits whole, and what they ask for most that it
 *  does not show. */
export function RolesBoard({ cards, hasResume, onPlan }: { cards: RoleCard[]; hasResume: boolean; onPlan: (trigger: Element) => void }) {
  const whole = cards.filter((c) => c.matched.length > 0 && c.missing.length === 0).length;
  const gaps = hasResume ? mostMissing(cards, 5) : [];
  const most = gaps[0]?.count ?? 1;
  return (
    <Slate
      className="slab--fixed"
      mood={cards.length === 0 ? "missing" : hasResume ? "idle" : "waiting"}
      write={hasResume ? "best" : "none"}
      say={
        !hasResume ? (
          <>
            <h2 className="h1--mid">How well do you fit these roles?</h2>
            <p className="slab__lead">
              <Link href="/app/resume">Add your resume</Link> to see how well you fit each role.
            </p>
          </>
        ) : (
          <>
            <h2 className="h1--mid">
              {whole > 0 ? (
                <>
                  You have every skill <Marked by="under">{whole === 1 ? "one role" : `${whole} roles`}</Marked> {whole === 1 ? "asks" : "ask"} for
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
          <ul className="gaplist">
            {gaps.map((g, i) => (
              <li key={g.skill} style={{ "--w": g.count / most, "--i": i } as React.CSSProperties}>
                <b>{skillName(g.skill)}</b>
                <i aria-hidden="true" />
                <span>{g.count} {g.count === 1 ? "role" : "roles"}</span>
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
