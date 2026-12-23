import Link from "next/link";
import { bulletText, lineKind, markSkills } from "@/lib/drafts";
import type { Resume } from "@/lib/resume";

/** The pinned resume as a sheet on the desk: its own lines, with the words its skills came from marked.
 *  `lit` are the skills the card in hand rests on; the other marks step back. */
export function DeskPaper({ resume, lit }: { resume: Resume; lit: string[] | null }) {
  const skills = resume.skills.map((s) => s.skill);
  const on = lit && new Set(lit.map((s) => s.toLowerCase()));
  return (
    <Link className="deskpaper arrive" href="/app/resume" aria-label={`Your resume, version ${resume.version}. Open Resume`}>
      <span className="deskpaper__label">v{resume.version}</span>
      {resume.sourceText.split("\n").map((line, i) => {
        const kind = lineKind(line, i);
        if (kind === "gap") return null;
        return (
          <span key={i} className={`deskpaper__line deskpaper__line--${kind}`}>
            {(kind === "name" || kind === "heading"
              ? [{ text: line.trim(), skill: false }]
              : markSkills(kind === "bullet" ? bulletText(line) : line.trim(), skills)
            ).map((part, j) =>
              part.skill ? (
                <mark key={j} data-skill={part.text.toLowerCase()} data-off={on && !on.has(part.text.toLowerCase()) ? "" : undefined}>
                  {part.text}
                </mark>
              ) : (
                part.text
              ),
            )}
          </span>
        );
      })}
    </Link>
  );
}
