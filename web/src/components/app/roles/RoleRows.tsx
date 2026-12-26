"use client";

import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { lessMotion } from "@/lib/grow";
import type { RoleCard } from "@/lib/roles";
import { RoleRow } from "./RoleRow";

/** The roles, dealt out one after the other. When their order changes, the ones already here slide to their new places. */
export function RoleRows({ cards, page, now, busy, openId, closedId, onOpen }: {
  cards: RoleCard[];
  /** How many are dealt at a time. */
  page: number;
  now: Date;
  busy: boolean;
  openId: string | null;
  /** The one just closed: focus goes back to it. */
  closedId: string | null;
  onOpen: (id: string) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const tops = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    const rows = [...list.current!.children] as HTMLElement[];
    const before = tops.current;
    tops.current = new Map(rows.map((row, i) => [cards[i].id, row.offsetTop]));
    for (const [i, row] of rows.entries()) if (before.has(cards[i].id)) row.dataset.stays = ""; // it is here already, so it is not dealt again (app.css)
    rows.forEach((row, i) => {
      const was = before.get(cards[i].id);
      if (was === undefined) return;
      const by = was - tops.current.get(cards[i].id)!;
      if (by && !lessMotion()) gsap.fromTo(row, { y: by, zIndex: by > 0 ? 1 : 0 }, { y: 0, duration: 0.55, delay: Math.min(i, 9) * 0.03, ease: "power3.inOut", overwrite: true, clearProps: "transform,zIndex" });
    });
  }, [cards]);

  return (
    <div className="roles__rows" ref={list} aria-busy={busy}>
      {cards.map((card, i) => (
        <RoleRow key={card.id} card={card} now={now} i={i % page} open={openId === card.id} focus={closedId === card.id} onOpen={() => onOpen(card.id)} />
      ))}
    </div>
  );
}
