"use client";

import { useEffect, useRef } from "react";
import { seenLabel, type RoleCard } from "@/lib/roles";

const LEVEL = { intern: "Intern", entry: "Entry" } as const;
const MOST_STROKES = 9;

/** One stroke for each skill a role names, filled for the ones the resume shows. */
export function Strokes({ have, all, tried = false }: { have: number; all: number; tried?: boolean }) {
  const strokes = Math.min(all, MOST_STROKES);
  const on = Math.round((have / all) * strokes);
  return (
    <span className="strokes" aria-hidden="true">
      {Array.from({ length: strokes }, (_, n) => <i key={n} data-on={n < on || undefined} data-tried={(tried && n === on - 1) || undefined} />)}
    </span>
  );
}

/** One role in the list: what it is, and one stroke for each skill it names, filled for the ones the resume shows. The open
 *  one is a strip of paper that reaches the slate. */
export function RoleRow({ card, now, i, open, focus, onOpen }: {
  card: RoleCard;
  now: Date;
  i: number;
  open: boolean;
  /** Just closed: focus goes back to its button. */
  focus: boolean;
  onOpen: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focus) button.current?.focus();
  }, [focus]);
  const [have, all] = [card.matched.length, card.matched.length + card.missing.length];
  return (
    <article className="role" data-open={open || undefined} style={{ "--i": Math.min(i, 14) } as React.CSSProperties}>
      <div className="role__name">
        <h3>
          <button ref={button} type="button" className="role__open" aria-expanded={open} onClick={onOpen}>
            {card.title}
          </button>
        </h3>
        <p>
          {[card.company, card.location].filter(Boolean).join(", ")}
          {card.level && <span className="tag">{LEVEL[card.level]}</span>}
          {card.isNew && <span className="tag">New</span>}
        </p>
      </div>
      <div className="role__fit">
        {all > 0 && (
          <span className="role__of">
            <Strokes have={have} all={all} tried={card.tried} />
            <span><b>{have} of {all}</b>{card.tried && " with it"}</span>
            <span className="sr-only"> skills on your resume</span>
          </span>
        )}
        <span className="role__seen">{seenLabel(card, now)}</span>
      </div>
    </article>
  );
}
