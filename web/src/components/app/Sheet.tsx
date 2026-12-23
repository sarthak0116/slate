import { bulletText, lineKind, markSkills, type LineKind } from "@/lib/drafts";

/** What a line of a resume is on paper: `at` is the contact line under the name. */
export function paperKind(line: string, i: number): LineKind | "at" {
  const kind = lineKind(line, i);
  return kind === "text" && i > 0 && i < 4 && /@|\d[\d\s-]{8,}/.test(line) ? "at" : kind;
}

/** A heading as a heading: "WORK EXPERIENCE" reads as "Work experience". */
export const headingText = (line: string) => {
  const t = line.trim();
  return t === t.toUpperCase() ? t[0] + t.slice(1).toLowerCase() : t;
};

/** A line's words, with the skills found in it underlined; `n` numbers the marks, so they draw one after the other. */
export function Words({ line, kind, skills, unsure, lit, n = 0, onPick }: {
  line: string;
  kind: ReturnType<typeof paperKind>;
  skills: string[];
  /** Skills named here but not counted. */
  unsure?: string[];
  /** With this, only these skills stay marked in full; the others step back. */
  lit?: Set<string> | null;
  n?: number;
  onPick?: (skill: string) => void;
}) {
  if (kind === "heading") return headingText(line);
  if (kind === "name" || kind === "at") return line.trim();
  const low = (words: string[]) => words.map((w) => w.toLowerCase());
  const [sure, not] = [low(skills), low(unsure ?? [])];
  let at = n;
  return markSkills(kind === "bullet" ? bulletText(line) : line.trim(), [...skills, ...(unsure ?? [])]).map((part, i) => {
    const word = part.text.toLowerCase();
    return part.skill ? (
      <mark
        key={i}
        style={{ "--i": at++ } as React.CSSProperties}
        data-unsure={not.includes(word) && !sure.includes(word) ? "" : undefined}
        data-off={lit && !lit.has(word) ? "" : undefined}
        onClick={onPick && (() => onPick(word))}
      >
        {part.text}
      </mark>
    ) : (
      part.text
    );
  });
}

/** Paper with nothing on it yet: faint bars where the lines will be. */
export const Blank = () =>
  [46, 30, 0, 22, 78, 64, 0, 26, 84, 70, 58, 0, 24, 66].map((w, i) => <i key={i} className="blank" style={{ width: `${w}%`, animationDelay: `${i * 70}ms` }} />);
