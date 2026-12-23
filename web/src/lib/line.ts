import type { Mood } from "./chalk";

/** One resume line, judged in the browser by the fixed rules the resume score uses (api/slate/domain/score.py), plus
 *  the inflating words a rewording may not add (reword.py). It says how a line reads, never whether it is true. */
export type MarkKind = "weak" | "claim" | "skill" | "number";
export type Piece = { text: string; mark?: MarkKind };
export type Verdict = { pieces: Piece[]; title: string; notes: string[]; asks: string; mood: Mood };

export const MAX_LINE = 140;

const WEAK = /^(?:(?:was |am |were )?(?:worked|helped|assisted|participated|involved|responsible|tasked|duties)\b(?: (?:on|with|in|for|to|out|included?|including)\b)?)/i;
const CLAIM = /\b(?:advanced|expert(?:ise)?|proficien(?:t|cy)|extensive(?:ly)?|strong|deep|mastery|master|exceptional|outstanding|highly|significantly|dramatically|massively|world-class|spearheaded)\b/i;
const STRONG = new Set("built led ran made grew wrote won drove taught set cut shipped sold found began rebuilt own owned".split(" "));
const FIRST_PERSON = /\b(?:I|my|me|myself)\b/;
const YEAR = /\b(?:19|20)\d{2}\b/g;
const NUMBER = /\d[\d,.]*(?:\s?%|\s?percent\b|\+)?(?:\s(?!a\b|an\b|the\b|in\b|on\b|of\b|for\b|and\b|by\b|to\b|per\b)[a-z]+)?/i;
const SKILLS: [string, RegExp][] = (
  [
    ["Python"], ["SQL"], ["Excel"], ["statistics"], ["FastAPI"], ["PostgreSQL", "postgres(?:ql)?"], ["Git"], ["JavaScript"], ["React", "react(?:\\.?js)?"],
    ["TypeScript"], ["CSS"], ["PyTorch"], ["Tableau"], ["Java"], ["C++", "c\\+\\+"], ["Docker"], ["AWS"], ["Figma"], ["leadership"], ["teamwork"], ["communication"],
  ] as [string, string?][]
).map(([name, spelt]) => [name, new RegExp(`(?<![\\w.])${spelt ?? name}(?![\\w+])`, "i")]);

export function checkLine(raw: string): Verdict {
  const line = raw.trim().replace(/^[•*\-–▪◦●]\s+/, "").replace(/\s+/g, " ").slice(0, MAX_LINE);
  const words = line.split(" ").filter(Boolean);
  const weak = WEAK.exec(line);
  const claim = CLAIM.exec(line);
  const number = NUMBER.exec(line.replace(YEAR, (y) => " ".repeat(y.length)));
  const skills = SKILLS.flatMap(([name, spelt]) => {
    const m = spelt.exec(line);
    return m ? [{ name, from: m.index, to: m.index + m[0].length }] : [];
  });
  const first = (words[0] ?? "").toLowerCase().replace(/[^a-z]/g, "");
  const acts = !weak && (STRONG.has(first) || (first.length > 3 && first.endsWith("ed")));

  const marks: { from: number; to: number; mark: MarkKind }[] = [];
  const put = (from: number, to: number, mark: MarkKind) => {
    if (marks.every((m) => to <= m.from || from >= m.to)) marks.push({ from, to, mark });
  };
  if (weak) put(0, weak[0].length, "weak");
  if (claim) put(claim.index, claim.index + claim[0].length, "claim");
  for (const s of skills) put(s.from, s.to, "skill");
  if (number) put(number.index, number.index + number[0].length, "number");
  marks.sort((a, b) => a.from - b.from);
  const pieces: Piece[] = [];
  let at = 0;
  for (const m of marks) {
    if (m.from > at) pieces.push({ text: line.slice(at, m.from) });
    pieces.push({ text: line.slice(m.from, m.to), mark: m.mark });
    at = m.to;
  }
  if (at < line.length) pieces.push({ text: line.slice(at) });

  const notes: string[] = [];
  if (weak) notes.push(`“${weak[0]}” hides what you did. Start with built, designed or wrote.`);
  else if (claim) notes.push(`“${claim[0]}” is only a claim. Say what you made instead.`);
  else if (FIRST_PERSON.test(line)) notes.push("Drop “I” and “my”. Start with the action.");
  else if (!acts) notes.push("Start with what you did, like built, led or wrote.");
  if (!number) notes.push("There’s no number. How many, how much or how often?");
  if (words.length < 4) notes.push("It’s very short. Say what it was, and who it was for.");

  const skill = skills[0]?.name;
  const asks = claim && skill
    ? `What’s the hardest thing you’ve done with ${skill}?`
    : weak
      ? "Which part of it did you do yourself?"
      : number
        ? `How did you work out “${number[0].trim()}”?`
        : skill
          ? `Why ${skill}, and not something else?`
          : "What changed because of it?";
  const n = notes.length;
  return {
    pieces,
    notes: n ? notes : ["It starts with what you did, and it has a number."],
    title: n === 0 ? "This line holds up." : n === 1 ? "One thing to fix." : `${n === 2 ? "Two" : "Three"} things to fix.`,
    asks,
    mood: n === 0 ? "backed" : n === 1 ? "idle" : "missing",
  };
}
