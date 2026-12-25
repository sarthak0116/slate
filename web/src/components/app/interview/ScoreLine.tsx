import Link from "next/link";
import type { Scored } from "@/lib/interview";
import { Marked } from "../../Marks";
import { shortDate } from "../ContextBar";

/** The most that fit on the line with room to point at each. */
export const ON_THE_LINE = 12;

/** Scores as one line on the scale they are given on, oldest first, with room left for the next one. `circled` is the one
 *  it is about, `over` the one pointed at elsewhere. Each is in the list of sessions too, so a screen reader is spared it. */
export function ScoreLine({ sessions, circled, over }: { sessions: Scored[]; circled?: string; over?: string | null }) {
  const shown = sessions.slice(-ON_THE_LINE);
  const last = shown.length - 1;
  const steps = Math.max(5, shown.length);
  return (
    <div className="line" aria-hidden="true" data-many={shown.length > 8 || undefined} style={{ "--end": last / steps, "--high": Math.max(...shown.map((s) => s.averageScore)) / 5 } as React.CSSProperties}>
      <div className="line__plot">
        {last > 0 && (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            <polyline points={shown.map((s, i) => `${(i / last) * 100},${100 - s.averageScore * 20}`).join(" ")} />
          </svg>
        )}
        {shown.map((s, i) => (
          <Link
            key={s.id}
            href={`/app/interview?id=${s.id}`}
            tabIndex={-1}
            data-end={last === 0 ? "only" : i === 0 ? "first" : i === last ? "last" : undefined}
            data-over={s.id === over || undefined}
            style={{ "--x": i / steps, "--y": s.averageScore / 5, "--t": last ? i / last : 0 } as React.CSSProperties}
          >
            <b>{s.id === circled ? <Marked by="circle">{s.averageScore.toFixed(1)}</Marked> : s.averageScore.toFixed(1)}</b>
            <time>{shortDate(s.createdAt)}</time>
          </Link>
        ))}
      </div>
    </div>
  );
}
