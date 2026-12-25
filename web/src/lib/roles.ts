/** Role cards for the Roles screen: job listings and the person's own jobs as one list, with the
 * filters, counts, sort and "most missing" strip worked out here, from what the API returned. */

export type Freshness = "active" | "stale" | "no_longer_listed" | "unknown" | "closed";
export type Level = "intern" | "entry";
export type TargetLabel = "user_pasted_not_verified" | "fetched_from_link";

export type JobCardDto = {
  id: string;
  title: string;
  company: string;
  location: string;
  deadline: string | null;
  url: string;
  matchScore: number | null;
  /** The API's order of fit. Only for sorting. */
  fitRank: number | null;
  matchedSkills: string[] | null;
  missingSkills: string[] | null;
  reason: string | null;
  freshness: Freshness;
  level: Level;
  sourceName: string;
  postedAt: string | null;
};

export type TargetDto = {
  id: string;
  parentId: string | null;
  rootId: string;
  version: number;
  title: string;
  organization: string;
  rawSha256: string;
  sourceUrl: string | null;
  label: TargetLabel;
  createdAt: string;
  matchScore: number | null;
  /** The API's order of fit. Only for sorting. */
  fitRank: number | null;
  matchedSkills: string[] | null;
  missingSkills: string[] | null;
  reason: string | null;
};

export type RequirementsDto = {
  items: { kind: "minimum" | "preferred"; text: string; quote: string; skills: string[] }[];
  yearsMin: number | null;
  degree: "bachelor" | "master" | "phd" | null;
  by: "model" | "rules";
};

export type TargetFullDto = Omit<TargetDto, "matchScore" | "fitRank" | "matchedSkills" | "missingSkills" | "reason"> & {
  rawText: string;
  requirements: RequirementsDto | null;
};

export type MilestoneDto = {
  title: string;
  why: string;
  resources: { label: string; url: string | null }[];
  etaWeeks: number;
  skill: string;
  demand: string;
};

export type RoadmapDto = { milestones: MilestoneDto[] };

export type Verdict = "not_yet" | "stretch" | "worth_applying" | "strong_fit" | "unclear";
export type Mark = "met" | "unproven" | "missing" | "unknown";

export type FitCheckDto = {
  verdict: Verdict;
  minimumMet: number;
  minimumTotal: number;
  preferredMet: number;
  preferredTotal: number;
  holdingBack: string | null;
  requirements: { kind: "minimum" | "preferred"; text: string; quote: string; mark: Mark; resumeEvidence: string | null }[];
  fixes: { kind: "resume_fix" | "learn" | "apply"; title: string; detail: string; etaWeeks: number | null; jobId: string | null }[];
  note: string;
};

export type RoleCard = {
  kind: "listing" | "pasted";
  id: string;
  title: string;
  company: string;
  location: string;
  level: Level | null;
  matchScore: number | null;
  /** The API's order of fit. Only for sorting. */
  fitRank: number | null;
  matched: string[];
  missing: string[];
  reason: string | null;
  sourceName: string;
  freshness: Freshness | null;
  postedAt: string | null;
  deadline: string | null;
  url: string | null;
  label: TargetLabel | null;
  /** It asks for the skill being tried on, which counts as matched here (withSkill). */
  tried?: true;
  /** It has come in since this person last looked (lib/seen.ts). */
  isNew?: true;
};

export type Filter = "all" | "new" | "yours" | "intern" | "entry" | "remote" | "closing";
export type Sort = "fit" | "newest" | "deadline";

export const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "new", label: "New" },
  { id: "yours", label: "Yours" },
  { id: "intern", label: "Internships" },
  { id: "entry", label: "Entry" },
  { id: "remote", label: "Remote" },
  { id: "closing", label: "Closing this week" },
];

export const VERDICT_LABEL: Record<Verdict, string> = {
  not_yet: "Not yet",
  stretch: "Stretch",
  worth_applying: "Worth applying",
  strong_fit: "Strong fit",
  unclear: "Can't tell yet",
};

/** The scale the verdict sits on. "unclear" is not on it: it is no verdict at all. */
export const VERDICT_ORDER: Verdict[] = ["not_yet", "stretch", "worth_applying", "strong_fit"];

/** The match as a whole percentage, or null when the role names no skill Slate could compare. */
export function shownScore(card: RoleCard): number | null {
  if (card.matchScore === null || card.matched.length + card.missing.length === 0) return null;
  return Math.round(card.matchScore * 100);
}

/** Numbers requests so only the newest still-open one may paint; cancel() drops them all. */
export function planTicket() {
  let current = 0;
  return {
    next: () => ++current,
    isCurrent: (ticket: number) => ticket === current,
    cancel: () => {
      current += 1;
    },
  };
}

/** Listings first as the API ranked them, then the newest version of each of the person's own jobs. */
export function toCards(jobs: JobCardDto[], targets: TargetDto[]): RoleCard[] {
  const listings: RoleCard[] = jobs.map((j) => ({
    kind: "listing",
    id: j.id,
    title: j.title,
    company: j.company,
    location: j.location,
    level: j.level,
    matchScore: j.matchScore,
    fitRank: j.fitRank,
    matched: j.matchedSkills ?? [],
    missing: j.missingSkills ?? [],
    reason: j.reason,
    sourceName: j.sourceName,
    freshness: j.freshness,
    postedAt: j.postedAt,
    deadline: j.deadline,
    url: j.url,
    label: null,
  }));
  const newest = new Map<string, TargetDto>();
  for (const t of targets) {
    const seen = newest.get(t.rootId);
    if (!seen || t.version > seen.version) newest.set(t.rootId, t);
  }
  const pasted: RoleCard[] = [...newest.values()].map((t) => ({
    kind: "pasted",
    id: t.id,
    title: t.title,
    company: t.organization,
    location: "",
    level: null,
    matchScore: t.matchScore,
    fitRank: t.fitRank,
    matched: t.matchedSkills ?? [],
    missing: t.missingSkills ?? [],
    reason: t.reason,
    sourceName: "",
    freshness: null,
    postedAt: t.createdAt,
    deadline: null,
    url: t.sourceUrl,
    label: t.label,
  }));
  return [...listings, ...pasted];
}

const DAY = 86_400_000;

function utcDay(d: Date): number {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** A stated deadline from today to 7 days ahead. An unreadable or passed deadline is not "closing". */
export function closingThisWeek(card: RoleCard, now: Date): boolean {
  if (!card.deadline || !/^\d{4}-\d{2}-\d{2}/.test(card.deadline)) return false;
  const day = Date.parse(card.deadline.slice(0, 10) + "T00:00:00Z");
  if (Number.isNaN(day)) return false;
  const diff = (day - utcDay(now)) / DAY;
  return diff >= 0 && diff <= 7;
}

function matches(card: RoleCard, filter: Filter, now: Date): boolean {
  switch (filter) {
    case "all":
      return true;
    case "new":
      return !!card.isNew;
    case "yours":
      return card.kind === "pasted";
    case "intern":
      return card.level === "intern";
    case "entry":
      return card.level === "entry";
    case "remote":
      return /\bremote\b/i.test(card.location);
    case "closing":
      return closingThisWeek(card, now);
  }
}

export function applyFilter(cards: RoleCard[], filter: Filter, now: Date): RoleCard[] {
  return cards.filter((c) => matches(c, filter, now));
}

export function filterCounts(cards: RoleCard[], now: Date): Record<Filter, number> {
  const out = {} as Record<Filter, number>;
  for (const f of FILTERS) out[f.id] = applyFilter(cards, f.id, now).length;
  return out;
}

const { compare } = new Intl.Collator();

function tie(a: RoleCard, b: RoleCard): number {
  return compare(a.kind, b.kind) || compare(a.id, b.id);
}

function desc(a: number | null, b: number | null): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  return b - a;
}

function asc(a: number | null, b: number | null): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  return a - b;
}

function time(value: string | null): number | null {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : t;
}

export function sortCards(cards: RoleCard[], sort: Sort): RoleCard[] {
  const by: Record<Sort, (card: RoleCard) => number | null> = {
    fit: (c) => c.fitRank,
    newest: (c) => time(c.postedAt),
    deadline: (c) => time(c.deadline),
  };
  const order = sort === "deadline" ? asc : desc;
  // Each card's date is read once, not once for each pair compared.
  return cards
    .map((card) => ({ card, at: by[sort](card) }))
    .sort((a, b) => order(a.at, b.at) || tie(a.card, b.card))
    .map(({ card }) => card);
}

/** The role the resume fits best, if any role asks for a skill it shows. */
export const bestFit = (cards: RoleCard[]): RoleCard | null => sortCards(cards.filter((c) => c.matched.length > 0), "fit")[0] ?? null;

/** How far the resume covers what a role asks for, in words. */
export function fitWords({ matched, missing }: Pick<RoleCard, "matched" | "missing">): string {
  const [have, all] = [matched.length, matched.length + missing.length];
  if (all === 1) return `The one skill it names is ${have ? "" : "not "}on your resume.`;
  return `${have === all ? "All" : have} ${have === all ? all : `of its ${all}`} skills ${have === 1 ? "is" : "are"} on your resume.`;
}

/** Opens Roles with this one told on its slate. */
export const roleHref = (card: RoleCard) => `/app/roles?role=${encodeURIComponent(card.id)}`;

/** Skills nearly every listing names. The same list as SOFT_SKILLS in api/slate/domain/skills.py. */
export const SOFT_SKILLS = new Set(["communication", "teamwork", "organisation", "problem solving", "responsibility", "leadership"]);

/** The skills missing from the most cards in view: each counted once per card, ignoring case. */
export function mostMissing(cards: RoleCard[], n = 3): { skill: string; count: number }[] {
  const counts = new Map<string, { skill: string; count: number }>();
  for (const card of cards) {
    const seen = new Set<string>();
    for (const skill of card.missing) {
      const key = skill.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const entry = counts.get(key) ?? { skill: skill.trim(), count: 0 };
      entry.count += 1;
      counts.set(key, entry);
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.skill.toLowerCase().localeCompare(b.skill.toLowerCase()))
    .slice(0, n);
}

/** The resume shows every skill the role names. */
export const isWhole = (card: RoleCard) => card.matched.length > 0 && card.missing.length === 0;

/** The roles as they would be if the resume showed `skill` too: first the ones it completes, then the others in their order. */
export function withSkill(cards: RoleCard[], skill: string): RoleCard[] {
  const key = skill.trim().toLowerCase();
  const next = cards.map((card) => {
    const missing = card.missing.filter((m) => m.trim().toLowerCase() !== key);
    return missing.length === card.missing.length ? card : { ...card, matched: [...card.matched, skill], missing, tried: true as const };
  });
  const completed = (card: RoleCard) => !!card.tried && isWhole(card);
  return [...next.filter(completed), ...next.filter((card) => !completed(card))];
}

/** "careers page, posted today", "via Adzuna, posted 2 days ago", "you pasted this". */
export function seenLabel(card: RoleCard, now: Date): string {
  if (card.kind === "pasted") return card.label === "fetched_from_link" ? "you added this link" : "you pasted this";
  const where = card.sourceName === "Adzuna" ? "via Adzuna" : "careers page";
  if (card.freshness === "unknown") return `${where}, may be closed`;
  const posted = time(card.postedAt);
  if (posted === null) return where;
  const days = Math.max(0, Math.round((utcDay(now) - utcDay(new Date(posted))) / DAY));
  const when = days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
  return `${where}, posted ${when}`;
}

/** One http(s) token and nothing else: read it as a job link rather than a pasted description. */
export function looksLikeLink(input: string): boolean {
  return /^https?:\/\/\S+$/i.test(input.trim());
}

export type RequestTag = { userId: string; resumeId: string | null; query: string; location: string };

/** A late answer paints only if it was asked for the same person, resume version and search. */
export function isCurrent(tag: RequestTag, current: RequestTag): boolean {
  return (
    tag.userId === current.userId &&
    tag.resumeId === current.resumeId &&
    tag.query === current.query &&
    tag.location === current.location
  );
}
