import Link from "next/link";
import { bestFit, fitWords, roleHref } from "@/lib/roles";
import type { RolesState } from "@/lib/useRoles";
import { Strokes } from "../roles/RoleRow";

/** Where the resume gets the person: the role it fits best, on a slip that lands on the slate once the reading ends. */
export function BestFit({ roles, lands }: { roles: RolesState; lands: boolean }) {
  if (roles.state === "loading") return <span className="slip slip--fit" data-lands={lands || undefined} aria-hidden="true" />; // holds its place
  const best = roles.state === "ready" ? bestFit(roles.cards) : null;
  if (roles.state !== "ready" || !best) return null;
  return (
    <Link className="slip slip--fit" href={roleHref(best)} data-still={lands ? "" : undefined} data-lands={lands || undefined}>
      <b>{best.title} fits you best</b>
      <span>
        {fitWords(best)}
        {roles.cards.length > 1 && ` Slate compared ${roles.cards.length} roles.`}
      </span>
      <Strokes have={best.matched.length} all={best.matched.length + best.missing.length} />
      <span className="slip__go">See why</span>
    </Link>
  );
}
