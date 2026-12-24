import { useMemo, useSyncExternalStore } from "react";
import type { RoleCard } from "./roles";

/** The listings there were when this person last looked at Roles, kept in the browser like their aim. */
export type Seen = { at: string; ids: string[] };

export function readSeen(raw: string | null): Seen | null {
  try {
    const s = JSON.parse(raw ?? "null");
    const ok = s && !Number.isNaN(Date.parse(s.at)) && Array.isArray(s.ids) && s.ids.every((id: unknown) => typeof id === "string");
    return ok ? { at: s.at, ids: s.ids } : null;
  } catch {
    return null;
  }
}

/** The roles, with those marked that have come in since. The first look has nothing to compare with. */
export function markNew(cards: RoleCard[], seen: Seen | null): RoleCard[] {
  if (!seen) return cards;
  const had = new Set(seen.ids);
  return cards.map((c) => (c.kind === "listing" && !had.has(c.id) ? { ...c, isNew: true as const } : c));
}

/** When the last look was, to go after "since". */
export function sinceWhen(at: string, now: Date): string {
  const then = new Date(at);
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(then)) / 86_400_000);
  if (days <= 0) return "earlier today";
  if (days === 1) return "yesterday";
  return then.toLocaleDateString("en-GB", days < 7 ? { weekday: "long" } : { day: "numeric", month: "long" });
}

const PREFIX = "slate:seen:";
const LOOKED = "slate:looked";
const NONE: ReadonlySet<string> = new Set();
// What was new at the last look that found something. It lasts as long as the page is open, so that Back finds it still new.
let found: { userId: string; ids: ReadonlySet<string> } = { userId: "", ids: NONE };

function stored(userId: string): string | null {
  try {
    return localStorage.getItem(PREFIX + userId);
  } catch {
    return null; // storage blocked: nothing is called new
  }
}

/** This person has every role there is in front of them now. */
export function look(userId: string, cards: RoleCard[]) {
  const ids = markNew(cards, readSeen(stored(userId))).filter((c) => c.isNew).map((c) => c.id);
  if (ids.length > 0 || found.userId !== userId) found = { userId, ids: new Set(ids) };
  const seen: Seen = { at: new Date().toISOString(), ids: cards.filter((c) => c.kind === "listing").map((c) => c.id) };
  try {
    localStorage.setItem(PREFIX + userId, JSON.stringify(seen));
  } catch {
    // storage blocked: the next look is a first one again
  }
  dispatchEvent(new Event(LOOKED));
}

function subscribe(onLook: () => void) {
  addEventListener(LOOKED, onLook);
  return () => removeEventListener(LOOKED, onLook);
}

/** When this person last looked at Roles, and what was there. */
export function useLastLook(userId: string): Seen | null {
  const raw = useSyncExternalStore(subscribe, () => stored(userId), () => null);
  return useMemo(() => readSeen(raw), [raw]);
}

/** The ids of the roles that were new to this person when they looked. */
export function useFound(userId: string | null): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, () => (found.userId === userId ? found.ids : NONE), () => NONE);
}

/** Signing out leaves no trace of it on a shared computer. */
export function forgetLooks() {
  found = { userId: "", ids: NONE };
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key);
  } catch {
    // storage blocked: nothing was kept
  }
}
