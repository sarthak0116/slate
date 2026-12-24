/** The resume API's shapes (`/v1/resumes`) and the Resume place's pure helpers. */

export type SkillSource = "known_phrase" | "skills_list" | "user_statement";
export type ReviewStatus = "not_reviewed" | "user_confirmed" | "self_reported";

export type ResumeSkill = {
  skill: string;
  source: SkillSource;
  reviewStatus: ReviewStatus;
  evidence: string;
  /** 0-based index into `sourceText.split("\n")`; null for a self-reported skill or a phrase the API could not place. */
  line: number | null;
};

export type UncertainSkill = {
  skill: string;
  source: SkillSource;
  evidence: string;
  reason: string;
  line: number | null;
};

export type Resume = {
  id: string;
  parentId: string | null;
  rootId: string;
  version: number;
  createdAt: string;
  sourceSha256: string;
  sourceText: string;
  name: string | null;
  skills: ResumeSkill[];
  uncertainSkills: UncertainSkill[];
  education: { degree: string; institute: string; year: number | null }[];
  experience: { title: string; org: string; months: number | null }[];
  /** From a fixed checklist: the same resume always gets the same score. */
  score: { total: number; checks: { id: string; label: string; points: number; max: number; detail: string }[] };
  /** Slate's agent's summary and tips; null when this version was read without the model. */
  insight: { summary: string | null; tips: string[] } | null;
};

export type ResumeListItem = {
  id: string;
  parentId: string | null;
  rootId: string;
  version: number;
  createdAt: string;
  name: string | null;
  skillCount: number;
};

/** The resume's lines, numbered as the API numbers them: split on "\n" only, nothing trimmed. */
export function sourceLines(text: string): string[] {
  return text.split("\n");
}

/** A skill review in progress, keyed by skill names as the API returns them. */
export type ReviewDraft = {
  removed: Set<string>; // found skills to drop
  counted: Set<string>; // uncertain skills the person states as their own
  dismissed: Set<string>; // uncertain skills to drop
  added: string[]; // skills typed in, as typed
};

export type ReviewBody = { confirm: string[]; remove: string[]; add: string[]; confirmed: true };

export function emptyReview(): ReviewDraft {
  return { removed: new Set(), counted: new Set(), dismissed: new Set(), added: [] };
}

/** A skill name compared the way the API compares them (`normalize` in api/slate/domain/skills.py):
 *  NFKC, case-folded, Unicode dashes as "-", whitespace runs as one space. The API's alias catalog
 *  ("postgres" for "postgresql") is not mirrored here. */
export function skillKey(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/** The `POST /v1/resumes/{id}/review` body. `found` is the version's found skills, so re-adding one is a no-op.
 *  Typing a removed or dismissed skill's name takes it back, so no skill goes in both `remove` and `add`
 *  (which the API refuses as `conflicting_review`). */
export function reviewBody(d: ReviewDraft, found: string[] = []): ReviewBody {
  const typed = d.added.map((s) => s.trim()).filter(Boolean);
  const typedKeys = new Set(typed.map(skillKey));

  // A dismissed skill stays dismissed even if it was also counted, unless its name is typed.
  const remove = [...new Set([...d.removed, ...d.dismissed])].filter((s) => !typedKeys.has(skillKey(s))).sort();
  const removeKeys = new Set(remove.map(skillKey));
  const keptFound = new Set(found.map(skillKey).filter((k) => !removeKeys.has(k)));
  // A removed found skill typed again is simply kept: it is already on the version.
  const reKept = new Set([...d.removed].map(skillKey).filter((k) => typedKeys.has(k)));

  const add: string[] = [];
  const seen = new Set<string>();
  for (const s of [...[...d.counted].filter((c) => !d.dismissed.has(c)), ...typed]) {
    const k = skillKey(s);
    if (seen.has(k) || removeKeys.has(k) || keptFound.has(k) || reKept.has(k)) continue;
    seen.add(k);
    add.push(s);
  }
  return { confirm: [], remove, add, confirmed: true };
}

export function reviewChanged(d: ReviewDraft, found: string[] = []): boolean {
  const body = reviewBody(d, found);
  return body.remove.length > 0 || body.add.length > 0;
}

/** The version to pin: the stored one if it is still in the list, else the newest (the list is newest first). */
export function pickPinned(list: ResumeListItem[], storedId: string | null): string | null {
  if (storedId && list.some((r) => r.id === storedId)) return storedId;
  return list[0]?.id ?? null;
}

export function pinKey(userId: string): string {
  return `slate:pinned-resume:${userId}`;
}

export function isSelfReported(s: ResumeSkill): boolean {
  return s.source === "user_statement";
}

/** The number a review will get: the API numbers it after the lineage's newest version. */
export function nextVersion(list: ResumeListItem[], rootId: string): number {
  return Math.max(0, ...list.filter((r) => r.rootId === rootId).map((r) => r.version)) + 1;
}

function copyReview(d: ReviewDraft): ReviewDraft {
  return { removed: new Set(d.removed), counted: new Set(d.counted), dismissed: new Set(d.dismissed), added: [...d.added] };
}

const dropTyped = (d: ReviewDraft, skill: string) => {
  d.added = d.added.filter((a) => skillKey(a) !== skillKey(skill));
};

/** Taps on a found skill: remove it, or take the removal back. Removing also drops a typed copy of it. */
export function toggleRemoved(d: ReviewDraft, skill: string): ReviewDraft {
  const next = copyReview(d);
  if (next.removed.delete(skill)) return next;
  next.removed.add(skill);
  dropTyped(next, skill);
  return next;
}

/** "Count it, I said so" on an uncertain skill (toggles; clears a dismissal). */
export function toggleCounted(d: ReviewDraft, skill: string): ReviewDraft {
  const next = copyReview(d);
  next.dismissed.delete(skill);
  if (!next.counted.delete(skill)) next.counted.add(skill);
  return next;
}

/** "Dismiss" on an uncertain skill (toggles; clears counting and drops a typed copy of it). */
export function toggleDismissed(d: ReviewDraft, skill: string): ReviewDraft {
  const next = copyReview(d);
  next.counted.delete(skill);
  if (next.dismissed.delete(skill)) return next;
  next.dismissed.add(skill);
  dropTyped(next, skill);
  return next;
}

/** A skill typed in. Its name takes back a removal or dismissal of the same skill; a repeat is ignored. */
export function typeSkill(d: ReviewDraft, typed: string): ReviewDraft {
  const skill = typed.trim();
  if (!skill) return d;
  const next = copyReview(d);
  const k = skillKey(skill);
  const unremoved = [...next.removed].filter((s) => skillKey(s) === k);
  if (unremoved.length > 0) {
    unremoved.forEach((s) => next.removed.delete(s)); // a found skill again, not one the person added
    return next;
  }
  for (const s of [...next.dismissed]) if (skillKey(s) === k) next.dismissed.delete(s);
  if (!next.added.some((a) => skillKey(a) === k)) next.added.push(skill);
  return next;
}

/** Drops one typed skill. */
export function untypeSkill(d: ReviewDraft, typed: string): ReviewDraft {
  const next = copyReview(d);
  next.added = next.added.filter((a) => a !== typed);
  return next;
}

/** The skill as the resume writes it ("Power BI", not "power bi"): found as a whole phrase in `text`,
 *  ignoring case and spacing. The API's name when there is no text or no match. */
export function displayName(skill: string, text: string | undefined): string {
  if (!text) return skill;
  const words = skill.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const match = new RegExp(`(?<![\\w+#])${words.join("\\s+")}(?![\\w+#])`, "i").exec(text);
  return match ? match[0] : skill;
}

const CASED = ["SQL", "FastAPI", "PostgreSQL", "JavaScript", "TypeScript", "CSS", "HTML", "PyTorch", "AWS", "API", "Power BI", "GitHub", "MySQL", "NumPy", "TensorFlow", "MongoDB", "Spring Boot", "Google Cloud", "pandas"];

/** A skill no line of the resume names, written the way people write it: the API's names are all lower case. */
export function skillName(skill: string): string {
  return CASED.find((c) => c.toLowerCase() === skill.toLowerCase()) ?? skill.charAt(0).toUpperCase() + skill.slice(1);
}

/** Skill names in the order the reading pass reaches their lines; skills with no line come last. */
export function revealOrder(r: Resume): string[] {
  const all = [...r.skills, ...r.uncertainSkills].map((s, i) => ({ skill: s.skill, line: s.line ?? Infinity, i }));
  return all.sort((a, b) => a.line - b.line || a.i - b.i).map((s) => s.skill);
}
