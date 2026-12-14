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

/** The `POST /v1/resumes/{id}/review` body. `found` is the version's found skills, so re-adding one is a no-op.
 *  Never sends a skill in both `remove` and `add`, which the API refuses as `conflicting_review`. */
export function reviewBody(d: ReviewDraft, found: string[] = []): ReviewBody {
  const key = (s: string) => s.trim().toLowerCase();
  const typed = d.added.map((s) => s.trim()).filter(Boolean);
  const typedKeys = new Set(typed.map(key));

  // Typing a removed skill's name keeps it; a dismissed skill stays dismissed even if it was also counted.
  const removed = [...d.removed].filter((s) => !typedKeys.has(key(s)));
  const remove = [...new Set([...removed, ...d.dismissed])].sort();
  const removeKeys = new Set(remove.map(key));
  const keptFound = new Set(found.map(key).filter((k) => !removeKeys.has(k)));
  const reAdded = new Set([...d.removed].map(key).filter((k) => typedKeys.has(k)));

  const add: string[] = [];
  const seen = new Set<string>();
  for (const s of [...[...d.counted].filter((c) => !d.dismissed.has(c)), ...typed]) {
    const k = key(s);
    if (seen.has(k) || removeKeys.has(k) || keptFound.has(k) || reAdded.has(k)) continue;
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
