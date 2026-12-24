/** What Home's slate and slips say. Each is made only from what the API returned: no value, no slip. */

import { GOOD_SCORE } from "./chalk";
import type { DraftDto } from "./drafts";
import type { InterviewListItem } from "./interview";
import { skillName } from "./resume";
import { SOFT_SKILLS, isWhole, mostMissing, roleHref, shownScore, sortCards, type RoleCard } from "./roles";
import { markNew, sinceWhen, type Seen } from "./seen";

/** The role the person is aiming at, kept in the browser like the pinned resume. */
export type Aim = { kind: RoleCard["kind"]; id: string; title: string; company: string };

export type Dot = "wait" | "proved" | "missing" | "ink";

export type AgentCard = {
  id: "waiting" | "arrived" | "reading" | "matching" | "claims" | "interview" | "roadmap";
  dot: Dot;
  label: string;
  title: string;
  body: string;
  href: string;
  action?: string;
  /** Skills this card's result rests on: what it points to on the paper. */
  skills?: string[];
};

export const aimKey = (userId: string) => `slate:aim:${userId}`;

export function readAim(raw: string | null): Aim | null {
  try {
    const a = JSON.parse(raw ?? "null");
    const ok = a && (a.kind === "listing" || a.kind === "pasted") && [a.id, a.title, a.company].every((v) => typeof v === "string");
    return ok ? { kind: a.kind, id: a.id, title: a.title, company: a.company } : null;
  } catch {
    return null;
  }
}

export const aimLabel = (a: Pick<Aim, "title" | "company">) => [a.title, a.company].filter(Boolean).join(", ");

export const draftHref = (a: Pick<Aim, "kind" | "id">) =>
  `/app/drafts?${a.kind === "listing" ? "job" : "target"}=${encodeURIComponent(a.id)}`;

const list = (words: string[]) =>
  words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;

const draftFor = (drafts: DraftDto[], aim: Aim) =>
  drafts.find((d) => (aim.kind === "listing" ? d.jobId : d.targetId) === aim.id);

/** The best interview for the role aimed at, as its score is shown. An interview for a job is kept under the job's title. */
function bestInterview(aim: Aim, sessions: InterviewListItem[]): number | null {
  const scores = sessions.filter((s) => s.ended && s.role.toLowerCase() === aim.title.toLowerCase()).flatMap((s) => s.averageScore ?? []);
  return scores.length > 0 ? Number(Math.max(...scores).toFixed(1)) : null;
}

/** The way to an application, and how far along it the person is: the index of the step that is next, or their number when
 *  every step is done. */
export const STEPS = ["Resume", "Role", "Draft", "Approve", "Practise"] as const;

export function nextStep(aim: Aim | null, drafts: DraftDto[], sessions: InterviewListItem[]): number {
  if (!aim) return 1;
  const draft = draftFor(drafts, aim);
  if (!draft) return 2;
  if (draft.status === "draft") return 3;
  return (bestInterview(aim, sessions) ?? 0) < GOOD_SCORE ? 4 : STEPS.length;
}

/** The one thing that needs the person: a role, then a draft for it, then its approval, then practice until it goes well.
 *  Then they are ready: what is left is the job's own page (`url`), and the next role. */
export function waiting(aim: Aim | null, drafts: DraftDto[], sessions: InterviewListItem[], guest: boolean, url: string | null = null): AgentCard {
  const base = { id: "waiting", dot: "wait", label: "Waiting for you" } as const;
  if (!aim) {
    return {
      ...base,
      title: "Pick a role to aim at",
      body: "Open a role you like and press “Aim at this role”. Your matches, drafts and practice then follow it.",
      href: "/app/roles",
      action: "Open Roles",
    };
  }
  const draft = draftFor(drafts, aim);
  if (!draft) {
    return {
      ...base,
      title: `Draft your resume for ${aim.title}`,
      body: "Your own lines, rearranged so what this job asks for comes first.",
      href: draftHref(aim),
      action: "Make the draft",
    };
  }
  if (draft.status === "draft") {
    return {
      ...base,
      title: guest ? `Read your draft for ${aim.title}` : `Approve your draft for ${aim.title}`,
      body: guest ? "Check each line. Approving it needs an account." : "Nothing can be saved as PDF until you approve this version.",
      href: `/app/drafts?id=${draft.id}`,
      action: "Open the draft",
    };
  }
  const best = bestInterview(aim, sessions);
  if (best !== null && best >= GOOD_SCORE) {
    return {
      ...base,
      title: `You’re ready for ${aim.title}`,
      body: `Your draft is approved, and your best interview for it is ${best.toFixed(1)} of 5. Apply, then aim at the next one.`,
      href: url ?? "/app/roles",
      action: !url ? "Aim at another role" : aim.kind === "listing" ? "Open listing" : "Open posting",
    };
  }
  return {
    ...base,
    title: best === null ? `Practise for ${aim.title}` : `Practise again for ${aim.title}`,
    body:
      best === null ? "Answer interview questions out loud or in writing, and see what to fix."
      : `Your best interview for it is ${best.toFixed(1)} of 5. At ${GOOD_SCORE} you are ready.`,
    href: "/app/interview",
    action: "Open Interview",
  };
}

export function reading(skills: string[]): AgentCard {
  return {
    id: "reading",
    dot: skills.length > 0 ? "proved" : "ink",
    label: "Resume",
    title: `${skills.length} ${skills.length === 1 ? "skill" : "skills"} found`,
    body: "Marked where your resume shows them",
    href: "/app/resume",
    skills,
  };
}

/** The aimed role, or the best fit when there is none. */
export function matching(cards: RoleCard[], aim: Aim | null): AgentCard | null {
  const aimed = aim ? cards.find((c) => c.kind === aim.kind && c.id === aim.id) : undefined;
  const role = aimed ?? sortCards(cards, "fit")[0];
  if (!role || shownScore(role) === null) return null;
  const total = role.matched.length + role.missing.length;
  return {
    id: "matching",
    dot: role.missing.length > 0 ? "missing" : "proved",
    label: "Roles",
    title: `${role.matched.length} of ${total} skills`,
    body: !aimed ? `Your best fit: ${role.title}` : role.missing.length > 0 ? `Missing ${list(role.missing.slice(0, 3).map(skillName))}` : "Your resume shows every one",
    href: roleHref(role),
    skills: role.matched,
  };
}

/** The roles that have come in since this person last looked at Roles. */
export function arrived(cards: RoleCard[], seen: Seen | null, now: Date): AgentCard | null {
  const fresh = sortCards(markNew(cards, seen).filter((c) => c.isNew), "fit");
  if (!seen || fresh.length === 0) return null;
  const whole = fresh.filter(isWhole);
  const close = whole[0] ?? fresh.find((c) => c.matched.length > 0);
  return {
    id: "arrived",
    dot: whole.length > 0 ? "proved" : "ink",
    label: `Since ${sinceWhen(seen.at, now)}`,
    title: `${fresh.length} new ${fresh.length === 1 ? "role" : "roles"}`,
    body:
      whole.length > 0 ? `You have every skill for ${fresh.length === 1 ? "it" : whole.length}`
      : close ? `Closest to you: ${close.title}`
      : `From ${list([...new Set(fresh.map((c) => c.company))].slice(0, 3))}`,
    href: "/app/roles?show=new",
    skills: close?.matched,
  };
}

export function claims(drafts: DraftDto[]): AgentCard | null {
  const d = drafts[0];
  if (!d) return null;
  const n = d.violations.length;
  return {
    id: "claims",
    dot: n > 0 ? "missing" : "proved",
    label: "Drafts",
    title: n > 0 ? `${n} ${n === 1 ? "line" : "lines"} stopped` : "Nothing stopped",
    body: "In your newest draft",
    href: `/app/drafts?id=${d.id}`,
    skills: d.focusSkills,
  };
}

export function practice(sessions: InterviewListItem[]): AgentCard | null {
  const s = sessions.find((x) => x.averageScore !== null);
  if (!s) return null;
  return {
    id: "interview",
    dot: "ink",
    label: "Interview",
    title: `${s.averageScore!.toFixed(1)} of 5`,
    body: `${s.role}, ${s.ended ? "your last session" : "still open"}`,
    href: `/app/interview?id=${s.id}`,
  };
}

/** The next skill to learn: the aimed role's first gap, or the one the most roles in view ask for.
 *  A tool comes before a soft skill. */
export function nextSkill(cards: RoleCard[], aim: Aim | null): AgentCard | null {
  const aimed = aim ? cards.find((c) => c.kind === aim.kind && c.id === aim.id) : undefined;
  const counts = mostMissing(cards, Infinity);
  const gaps = aimed ? counts.filter((c) => aimed.missing.some((m) => m.trim().toLowerCase() === c.skill.toLowerCase())) : counts;
  const wanted = gaps.find((c) => !SOFT_SKILLS.has(c.skill.toLowerCase())) ?? gaps[0];
  if (!wanted) return null;
  return {
    id: "roadmap",
    dot: "missing",
    label: "Learn next",
    title: wanted.skill,
    body: `${wanted.count} of ${cards.length} roles ask for it`,
    href: "/app/roles",
  };
}
