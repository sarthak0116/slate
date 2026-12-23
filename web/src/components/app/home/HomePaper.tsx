import Link from "next/link";
import type { Resume } from "@/lib/resume";
import { paperKind, Words } from "../Sheet";

const MOST = 22; // lines: about as tall as the slate beside it

/** The pinned resume as a sheet beside the slate: its own lines, with the words its skills came from underlined.
 *  `lit` are the skills the slip in hand rests on; the other marks step back. */
export function HomePaper({ resume, lit }: { resume: Resume; lit: string[] | null }) {
  const skills = resume.skills.map((s) => s.skill);
  const on = lit && new Set(lit.map((s) => s.toLowerCase()));
  const lines = resume.sourceText.split("\n").map((line, i) => ({ line, i, kind: paperKind(line, i) })).filter((l) => l.kind !== "gap");
  const over = lines.length - MOST;
  const shown = over > 2 ? lines.slice(0, MOST) : lines;
  return (
    <Link className="paper home__paper" href="/app/resume" aria-label={`Your resume, version ${resume.version}. Open Resume`}>
      {shown.map(({ line, i, kind }) => (
        <span key={i} className={`pl pl--${kind}`}>
          <Words line={line} kind={kind} skills={skills} lit={on} n={i} />
        </span>
      ))}
      {shown.length < lines.length && <span className="pl pl--more">{over} more lines</span>}
    </Link>
  );
}
