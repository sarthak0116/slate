"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SceneCanvas } from "./gl/SceneCanvas";
import { ScanScene, type ScanPhase } from "./gl/ScanScene";
import { useMedia, usePalette } from "./gl/theme";
import { RadioPills } from "./RadioPills";
import { RESUME_LINES, ROLES, fitFor, type RoleId } from "./gl/resume";

/** The big scene: two screens of scroll while the stage holds. Scroll sets a target; the scene eases
 *  toward it, so the motion reads the same at any scroll speed. */
export function ScanSection() {
  const palette = usePalette();
  const section = useRef<HTMLElement>(null);
  const progress = useRef(0);
  const [role, setRole] = useState<RoleId>("da");
  const [phase, setPhase] = useState<ScanPhase>({ kind: "idle" });
  const [hoverSkill, setHoverSkill] = useState<string | null>(null);
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  // Up to 795px the stage is under 700px, where the scene drops the sheet: there is nothing to scan, so it stands finished.
  const small = useMedia("(max-width: 795px), (max-height: 600px)");
  const still = reduced || small;

  useEffect(() => {
    const read = () => {
      const el = section.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const run = Math.max(1, r.height - window.innerHeight);
      progress.current = Math.min(1, Math.max(0, -r.top / run));
    };
    read();
    window.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", read);
    return () => {
      window.removeEventListener("scroll", read);
      window.removeEventListener("resize", read);
    };
  }, []);

  const onPhase = useCallback((p: ScanPhase) => setPhase(p), []);
  const onHover = useCallback((s: string | null) => setHoverSkill(s), []);
  const fit = fitFor(role);
  // A tile under the pointer (or tapped) names the resume line it was lifted from.
  const source = hoverSkill && RESUME_LINES.find((l) => l.skills?.includes(hoverSkill));
  const traced = source ? `${hoverSkill}, from: ${source.text}` : null;
  const words =
    phase.kind === "reading"
      ? `Reading line ${phase.line} of ${phase.of}`
      : phase.kind === "found"
        ? "5 skills found, each tied to its line"
        : phase.kind === "linked"
          ? `${fit.role.label}: ${fit.have.length} of ${fit.role.skills.length} required skills`
          : "Scroll to start the scan";

  return (
    <section ref={section} className="section ground-inverse scan" id="skills" style={{ "--h": 2 } as React.CSSProperties} data-scroll-moment="scan-constellation" aria-labelledby="skills-h">
      <div className="wrap">
        <div className="scan__pin">
          <div className="scan__head">
            <h2 id="skills-h">How it works, one resume line at a time</h2>
            <p className="t-lead">Slate reads each line, lifts out the skills it can prove, and links them to the roles that ask for them.</p>
          </div>
          <div className="scan__stage">
            <SceneCanvas still={{ name: "scan", width: 1280, height: 426, narrow: "(max-width: 1023px)" }} label="A light scans a resume line by line. Each skill it finds lifts off as a tile and joins a constellation linked to a role; skills the role needs but the resume lacks show as dashed outlines.">
              {palette && <ScanScene palette={palette} progress={progress} role={role} onPhase={onPhase} still={still} onHover={onHover} />}
            </SceneCanvas>
          </div>
          <div className="scan__foot">
            <p className="scan__state" aria-live="polite">{traced ?? (still ? `${fit.role.label}: ${fit.have.length} of ${fit.role.skills.length} required skills` : words)}</p>
            <RadioPills
              name="scan-role"
              legend="Role to link the skills to"
              options={ROLES.map((r) => ({ value: r.id, label: r.label }))}
              value={role}
              onChange={(v) => setRole(v as RoleId)}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
