/** The jobs API's shapes (`GET /v1/jobs`, SPEC 4.2) and the Roles place's pure helpers. */

/** How current a listing is: the API's five states, in its own words. */
export type Freshness = "active" | "stale" | "no_longer_listed" | "unknown" | "closed";

export type Role = {
  id: string;
  title: string;
  company: string;
  location: string;
  deadline: string | null;
  url: string;
  /** Null when no resume was sent: nothing was compared, so there is no score to show. */
  matchScore: number | null;
  matchedSkills: string[] | null;
  missingSkills: string[] | null;
  reason: string | null;
  freshness: Freshness;
};

/** `GET /v1/jobs` with only the parameters that are set, so an untouched search is the plain list. */
export function jobsPath(query: string, location: string, resumeId: string | null): string {
  const params = new URLSearchParams();
  const q = query.trim();
  const place = location.trim();
  if (q) params.set("query", q);
  if (place) params.set("location", place);
  if (resumeId) params.set("resumeId", resumeId);
  const search = params.toString();
  return search ? `/v1/jobs?${search}` : "/v1/jobs";
}

/** What the listing's freshness state means, in plain words. The API's vocabulary never reaches the page. */
export function freshnessLabel(freshness: Freshness): string {
  switch (freshness) {
    case "active":
      return "Still listed";
    case "stale":
      return "Not updated in over 30 days";
    case "no_longer_listed":
      return "No longer listed";
    case "unknown":
      return "Can't confirm it is still listed";
    case "closed":
      return "Closed";
  }
}

/** The match as the card states it: how many of the listing's own skills the resume shows.
 *  Null when the API sent no match, and for a listing that names no required skills. */
export function fit(role: Role): { matched: number; total: number } | null {
  if (role.matchedSkills === null || role.missingSkills === null) return null;
  const total = role.matchedSkills.length + role.missingSkills.length;
  return total === 0 ? null : { matched: role.matchedSkills.length, total };
}

/** The fit bar's fill, 0 to 1: the API's own score, so the bar and the reason never disagree. */
export function fitFill(role: Role): number {
  return Math.min(1, Math.max(0, role.matchScore ?? 0));
}

/** "3 of 4 skills", as the card's figure reads. */
export function fitLabel(role: Role): string | null {
  const match = fit(role);
  if (!match) return null;
  return `${match.matched} of ${match.total} ${match.total === 1 ? "skill" : "skills"}`;
}

/** A deadline as the card shows it ("28 Feb 2027"); an unparseable one as the source wrote it. */
export function deadlineLabel(deadline: string | null): string | null {
  if (!deadline) return null;
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(deadline);
  if (!day) return deadline; // a source may state something other than a date
  const [year, month, date] = [Number(day[1]), Number(day[2]), Number(day[3])];
  const when = new Date(year, month - 1, date);
  // A day that does not exist (31 February) rolls over: the source's own words are the honest answer.
  if (when.getFullYear() !== year || when.getMonth() !== month - 1 || when.getDate() !== date) return deadline;
  return when.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** What an empty list says: the words that found nothing, or that there is nothing to list yet. */
export function noMatchesNote(query: string, location: string): string {
  const q = query.trim();
  const place = location.trim();
  if (q && place) return `No role matches "${q}" in ${place}.`;
  if (q) return `No role matches "${q}".`;
  if (place) return `No role is listed in ${place}.`;
  return "Slate has no listings yet.";
}

/** "5 roles" / "1 role": the count line above the list. */
export function roleCount(n: number): string {
  return `${n} ${n === 1 ? "role" : "roles"}`;
}
