"use client";

import { useEffect, useState } from "react";

const LINKS = [
  { id: "fit", label: "Fit" },
  { id: "skills", label: "Skills" },
  { id: "drafts", label: "Drafts" },
  { id: "interview", label: "Interview" },
  { id: "questions", label: "Questions" },
] as const;

/** The nav's five words. On the home page the word for the section under the reading line (35% down
 *  the viewport) is marked; while the hero, the promises or the footer is under it, none is. */
export function NavLinks({ home }: { home: boolean }) {
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    if (!home) return;
    const on = new Set<string>();
    // A zero-height root at the reading line: a section intersects it exactly while it spans the line.
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) on.add(e.target.id);
          else on.delete(e.target.id);
        }
        setActive(LINKS.find((l) => on.has(l.id))?.id ?? null);
      },
      { rootMargin: "-35% 0px -65% 0px" },
    );
    for (const l of LINKS) {
      const el = document.getElementById(l.id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [home]);

  return (
    <nav className="nav__links" aria-label="Main">
      {LINKS.map((l) => (
        <div className="nav__item" key={l.id}>
          <a className="nav__link" href={home ? `#${l.id}` : `/#${l.id}`} aria-current={active === l.id ? "true" : undefined}>
            {l.label}
          </a>
        </div>
      ))}
    </nav>
  );
}
