import type { Point } from "./smile";

export type Goal = "intern" | "entry" | "any";
export type Gender = "woman" | "man" | "non_binary" | "private";
export type Day = { y: number; m: number; d: number };
export type Answers = { name: string; born: Day | null; gender: Gender | null; goal: Goal | null };

export const GENDERS: { id: Gender; label: string; said: string }[] = [
  { id: "woman", label: "Woman", said: "woman" },
  { id: "man", label: "Man", said: "man" },
  { id: "non_binary", label: "Non-binary", said: "non-binary" },
  { id: "private", label: "Prefer not to say", said: "private" },
];
export const GOALS: { id: Goal; label: string }[] = [
  { id: "intern", label: "An internship" },
  { id: "entry", label: "A first job" },
  { id: "any", label: "Not sure yet" },
];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const FIRST_YEAR = 1940;

export const daysIn = (y: number, m: number) => new Date(y, m, 0).getDate();
export const sayDay = ({ y, m, d }: Day) => `${d} ${MONTHS[m - 1].slice(0, 3)} ${y}`;
export const isoDay = ({ y, m, d }: Day) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** Slate is for people who are 18 or older. The API holds to the same rule (domain/welcome.py). */
export const MINIMUM_AGE = 18;
export function oldEnough({ y, m, d }: Day, today = new Date()): boolean {
  const [month, date] = [today.getMonth() + 1, today.getDate()];
  return today.getFullYear() - y - (month < m || (month === m && date < d) ? 1 : 0) >= MINIMUM_AGE;
}

/** The name to call somebody by; nothing when it is too long to be written large. */
export function firstName(name: string): string {
  const first = name.trim().split(/\s+/)[0];
  return first.length > 14 ? "" : first;
}

/** What `PUT /v1/me/welcome` takes. */
export const welcomeBody = (a: Answers, smile: Point[] | null) =>
  JSON.stringify({ name: a.name.trim(), bornOn: a.born && isoDay(a.born), gender: a.gender, goal: a.goal, smile });

/* The resume Slate was given at the door, for the page behind it to read. */
let given: File | string | null = null;
export const giveResume = (resume: File | string) => void (given = resume);
export const givenResume = () => given;
export const takeResume = () => void (given = null);

/* Whether somebody who has been welcomed uses this browser: then the app shows at once, and not Slate's empty board while
   it finds out who is asking. The root layout reads it before the first paint. */
const KEY = "slate-welcomed";
export function rememberWelcomed(yes: boolean) {
  document.documentElement.toggleAttribute("data-welcomed", yes);
  try {
    if (yes) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // storage blocked: the board shows for a moment
  }
}
