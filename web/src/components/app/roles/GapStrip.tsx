import type { RoleCard } from "@/lib/roles";
import { mostMissing } from "@/lib/roles";

/** What the roles in view ask for most that the resume lacks, with the way into the plan. */
export function GapStrip({ cards, onPlan }: { cards: RoleCard[]; onPlan: (trigger: Element) => void }) {
  const top = mostMissing(cards);
  if (top.length === 0) return null;
  return (
    <section className="gaps" aria-label="Most missing across these roles">
      <span className="gaps__label">Most missing across these roles</span>
      <ul className="gaps__list">
        {top.map((g) => (
          <li key={g.skill}>
            <b>{g.skill}</b> <span className="gaps__n">{g.count}</span>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn--secondary btn--sm gaps__btn" onClick={(e) => onPlan(e.currentTarget)}>
        Plan these skills
      </button>
    </section>
  );
}
