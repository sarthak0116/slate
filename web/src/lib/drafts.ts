/** The drafts API's shapes (`/v1/drafts`) and the Drafts place's pure helpers. */

export type DraftStatus = "draft" | "approved" | "rejected";

export type DraftDto = {
  id: string;
  parentId: string | null;
  resumeId: string;
  targetId: string | null;
  jobId: string | null;
  mode: "template" | "source_preserving" | "ai" | "rearranged";
  tailoredResume: string;
  coverNote: string;
  contentSha256: string;
  aiGenerated: boolean;
  status: DraftStatus;
  claimsChecked: string[];
  skillGaps: string[];
  /** The resume's skills the job names, in the job's order: what the draft puts first. */
  focusSkills: string[];
  forTitle: string;
  forOrganization: string;
  violations: { code: string; line: string; detail: string }[];
  requiresApproval: boolean;
  honestLimits: string;
  createdAt: string;
};

export type RewordingDto = { line: string; suggestion: string; newWords: string[] };

/** Where a draft starts: `?job=` or `?target=` on /app/drafts. */
export type DraftFor = { jobId: string } | { targetId: string };

export const STATUS_LABEL: Record<DraftStatus, string> = {
  draft: "Not approved",
  approved: "Approved",
  rejected: "Rejected",
};

/** The newest version of each draft: the ones no other version was edited from. Newest first. */
export function latestVersions(drafts: DraftDto[]): DraftDto[] {
  const parents = new Set(drafts.map((d) => d.parentId).filter(Boolean));
  return drafts.filter((d) => !parents.has(d.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const KNOWN_HEADING =
  /^(?:education|experience|work experience|employment|employment history|professional experience|projects|personal projects|academic projects|qualifications|certifications|achievements|awards|interests(?:\/hobbies)?|hobbies|referees|references|availability|career objective|objective|summary|profile|leadership roles|leadership|activities|extracurricular activities|publications|languages|volunteering|key skills|technical skills|core skills|professional skills|skills|competencies)\s*[:：]?$/i;
const INLINE_SKILLS = /^(?:key skills|technical skills|core skills|professional skills|skills|competencies)\s*[:：]\s*\S/i;
const BULLET = /^[•*\-–▪◦●]\s+/;

export type LineKind = "name" | "heading" | "bullet" | "text" | "gap";

/** How the page shows each line, by the same rules the API used to find sections. */
export function lineKind(line: string, index: number): LineKind {
  const text = line.trim();
  if (!text) return "gap";
  if (index === 0) return "name";
  if (BULLET.test(text)) return "bullet";
  if (KNOWN_HEADING.test(text) && !INLINE_SKILLS.test(text)) return "heading";
  const letters = text.replace(/[^\p{L}]/gu, "");
  const caps = letters.length >= 3 && letters === letters.toUpperCase() && letters !== letters.toLowerCase();
  if (caps && text.split(/\s+/).length <= 4 && !/\d/.test(text)) return "heading";
  return "text";
}

export const bulletText = (line: string) => line.trim().replace(BULLET, "");

/** The line cut into plain and focus-skill pieces, so the page can mark the job's skills. */
export function markSkills(line: string, skills: string[]): { text: string; skill: boolean }[] {
  if (skills.length === 0) return [{ text: line, skill: false }];
  const words = [...skills].sort((a, b) => b.length - a.length).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = new RegExp(`(?<![\\w+#])(${words.join("|")})(?![\\w+#])`, "gi");
  const out: { text: string; skill: boolean }[] = [];
  let at = 0;
  for (const m of line.matchAll(pattern)) {
    if (m.index > at) out.push({ text: line.slice(at, m.index), skill: false });
    out.push({ text: m[0], skill: true });
    at = m.index + m[0].length;
  }
  if (at < line.length) out.push({ text: line.slice(at), skill: false });
  return out;
}

/** Lines of the draft that now sit above a line they came after in the resume: what moved up. */
export function movedUp(draft: string, source: string): Set<string> {
  const order = new Map<string, number>();
  source.split("\n").forEach((l, i) => {
    const t = l.trim();
    if (t && !order.has(t)) order.set(t, i);
  });
  const placed = draft
    .split("\n")
    .map((l) => l.trim())
    .filter((t) => order.has(t) && lineKind(t, 1) === "bullet");
  const moved = new Set<string>();
  placed.forEach((line, i) => {
    if (placed.slice(i + 1).some((later) => order.get(later)! < order.get(line)!)) moved.add(line);
  });
  return moved;
}

/** The draft with one line (matched trimmed, first occurrence) replaced, or left out when `next` is null. */
export function changeLine(draft: string, line: string, next: string | null): string {
  const lines = draft.split("\n");
  const at = lines.findIndex((l) => l.trim() === line.trim());
  if (at < 0) return draft;
  if (next === null) lines.splice(at, 1);
  else lines[at] = next;
  return lines.join("\n");
}

/** The first version a draft was edited from, so that every version of it counts as the same draft. */
export function rootOf(draft: DraftDto, all: DraftDto[]): string {
  const byId = new Map(all.map((d) => [d.id, d]));
  let at = draft;
  while (at.parentId && byId.has(at.parentId)) at = byId.get(at.parentId)!;
  return at.id;
}

/** The words of `line`, each with whether `next` has dropped it (the longest run of words they share is kept). */
export function dropped(line: string, next: string): { word: string; gone: boolean }[] {
  const [a, b] = [line.trim().split(/\s+/), next.trim().split(/\s+/)];
  const same = a.map(() => b.map(() => 0));
  const at = (i: number, j: number) => same[i]?.[j] ?? 0;
  const eq = (i: number, j: number) => a[i].toLowerCase() === b[j].toLowerCase();
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) same[i][j] = eq(i, j) ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
  let j = 0;
  return a.map((word, i) => {
    while (j < b.length && !eq(i, j) && at(i, j + 1) > at(i + 1, j)) j++;
    const kept = j < b.length && eq(i, j);
    if (kept) j++;
    return { word, gone: !kept };
  });
}
