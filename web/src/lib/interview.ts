/** The interview API's shapes (`/v1/interview`) and the Interview place's pure helpers. */

import type { Aim } from "./desk";
import type { DeliveryMetrics } from "./voice";

export type Mode = "text" | "voice";

export type AnswerReview = {
  score: number;
  reasons: string[];
  feedback: string;
  strengths: string[];
  improvements: string[];
  followUp: string | null;
};

export type InterviewTurn = {
  position: number;
  question: string;
  topic: string;
  isFollowUp: boolean;
  /** What in the job or the resume it rests on; null for a question from the role's own bank. */
  why: string | null;
  answer: string | null;
  review: AnswerReview | null;
  deliveryMetrics: DeliveryMetrics | null;
  delivery: { score: number; note: string; improvements: string[]; method: string } | null;
};

export type InterviewSession = {
  id: string;
  role: string;
  roleKey: string;
  mode: Mode;
  coachMode: string;
  carriedWeakAreas: string[];
  ended: boolean;
  /** How many questions the whole interview has. */
  questionCount: number;
  turns: InterviewTurn[];
  currentQuestion: { position: number; question: string; topic: string; isFollowUp: boolean; why: string | null } | null;
};

export type InterviewFeedback = {
  summary: string;
  averageScore: number;
  weakAreas: string[];
  strengths: string[];
  improvements: string[];
  reviews: InterviewTurn[];
  coachMode: string;
  carriedWeakAreas: string[];
};

export type InterviewEnd = { session: InterviewSession; feedback: InterviewFeedback };

export type InterviewListItem = {
  id: string;
  role: string;
  mode: Mode;
  ended: boolean;
  createdAt: string;
  averageScore: number | null;
};

/** The roles the API has a question bank for (`interview_questions.json`), by a name it accepts. */
export const INTERVIEW_ROLES = [
  "Data Analyst",
  "Business Analyst",
  "Backend Developer",
  "Frontend Developer",
  "Machine Learning Engineer",
  "Applied Scientist",
  "Human Resources",
] as const;

export type InterviewRole = (typeof INTERVIEW_ROLES)[number];

// First match wins, so the narrow names come before the broad ones.
const TITLE_HINTS: [RegExp, InterviewRole][] = [
  [/\bapplied (?:scientist|science|research)\b/i, "Applied Scientist"],
  [/\b(?:machine learning|ml|mlops|deep learning)\b/i, "Machine Learning Engineer"],
  [/\b(?:hr|human resources?|recruit(?:er|ment|ing)|talent acquisition)\b/i, "Human Resources"],
  [/\b(?:front[\s-]?end|ui developer|react)\b/i, "Frontend Developer"],
  [/\bbusiness (?:analyst|analysis|systems analyst)\b/i, "Business Analyst"],
  [/\b(?:data analy\w*|analytics)\b/i, "Data Analyst"],
  [/\b(?:back[\s-]?end|sde|software (?:engineer\w*|develop\w*))\b/i, "Backend Developer"],
];

/** The question bank closest to a job's title, or null when none is close. */
export function closestRole(title: string | null | undefined): InterviewRole | null {
  if (!title) return null;
  return TITLE_HINTS.find(([pattern]) => pattern.test(title))?.[1] ?? null;
}

/** How the person answers. A video call is a voice interview shown another way. */
export type Way = Mode | "call";

/** What starts an interview: for the job aimed at, or for a role by name. The role named beside a job is the bank its
 *  later questions come from. */
export function startBody(aim: Aim | null, role: string, mode: Mode, resumeId: string | null) {
  return {
    targetRole: aim ? (closestRole(aim.title) ?? aim.title) : role,
    mode,
    resumeId,
    jobId: aim?.kind === "listing" ? aim.id : null,
    targetId: aim?.kind === "pasted" ? aim.id : null,
  };
}

/** A topic as people write it: the API's are all lower case ("sql", "api design"). */
export function topicName(topic: string): string {
  const words = topic.replace(/\b(?:sql|api|hr|ml|css)\b/g, (w) => w.toUpperCase());
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The answered turns, newest first. */
export function answeredTurns(session: InterviewSession): InterviewTurn[] {
  return session.turns.filter((t) => t.review !== null).reverse();
}

/** "3.2 of 5", or "No answers" for a session left before its first one. */
export function scoreLabel(average: number | null): string {
  return average === null ? "No answers" : `${average.toFixed(1)} of 5`;
}

export type Scored = InterviewListItem & { averageScore: number };
const isScored = (s: InterviewListItem): s is Scored => s.ended && s.averageScore !== null;

/** Each role's ended, scored sessions, oldest first: how practice on it is going. Most practised role first. */
export function progressByRole(list: InterviewListItem[]): { role: string; sessions: Scored[] }[] {
  const byRole = new Map<string, { role: string; sessions: Scored[] }>();
  for (const s of list.filter(isScored).sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const key = s.role.toLowerCase();
    const row = byRole.get(key) ?? { role: s.role, sessions: [] };
    row.sessions.push(s);
    byRole.set(key, row);
  }
  return [...byRole.values()].sort((a, b) => b.sessions.length - a.sessions.length);
}

/** A session, after the scored ones for its role that came before it, oldest first. */
export function soFar(list: InterviewListItem[], id: string): Scored[] {
  const sessions = progressByRole(list).find((r) => r.sessions.some((s) => s.id === id))?.sessions ?? [];
  return sessions.slice(0, sessions.findIndex((s) => s.id === id) + 1);
}

/** How the newest score compares with the one before it, counted from the scores as they are shown. */
export function sinceLast(scores: number[]): string | null {
  const tenths = scores.map((s) => Math.round(Number(s.toFixed(1)) * 10));
  const [now, before] = [tenths[tenths.length - 1], tenths.slice(0, -1)];
  if (!before.length) return null;
  const by = now - before[before.length - 1];
  if (by === 0) return "The same as last time";
  const best = before.length > 1 && now > Math.max(...before) ? "Your best yet, " : "";
  return `${best}${Math.abs(by) / 10} ${by > 0 ? "more" : "less"} than last time`;
}
