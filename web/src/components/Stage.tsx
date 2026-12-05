"use client";

import { useEffect, useRef } from "react";

const CARDS = [
  { dot: "live", status: "Reading your resume", title: "Skills found", body: "Python, SQL and Excel, from your Skills section." },
  { dot: "", status: "Matching", title: "Fits Data Analyst", body: "3 of 4 required skills. Missing: statistics." },
  { dot: "stop", status: "Claim check", title: "Blocked one line", body: "“5 years of SQL” isn't on your resume." },
  { dot: "live", status: "Waiting for you", title: "Draft ready", body: "Lumen Labs application. Nothing is sent until you approve." },
  { dot: "", status: "Mock interview", title: "Follow-up question", body: "How did you check the numbers in that dashboard?" },
  { dot: "", status: "Roadmap", title: "Statistics basics", body: "Asked for in 2 of 5 sample roles. About 2 weeks." },
];

/** The resume sheet with an orbit of agent cards; tilts toward the pointer on a spring. */
export function Stage() {
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia("(hover: hover)").matches) return;

    let tx = 0, ty = 0, x = 0, y = 0, vx = 0, vy = 0, raf = 0;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      tx = ((e.clientY - (r.top + r.height / 2)) / r.height) * -10;
      ty = ((e.clientX - (r.left + r.width / 2)) / r.width) * 14;
      if (!raf) raf = requestAnimationFrame(step);
    };
    const onLeave = () => {
      tx = 0;
      ty = 0;
      if (!raf) raf = requestAnimationFrame(step);
    };
    // Critically-damped-ish spring: the rig keeps momentum and settles naturally.
    const step = () => {
      vx = (vx + (tx - x) * 0.06) * 0.82;
      vy = (vy + (ty - y) * 0.06) * 0.82;
      x += vx;
      y += vy;
      el.style.setProperty("--rx", `${x.toFixed(3)}deg`);
      el.style.setProperty("--ry", `${y.toFixed(3)}deg`);
      if (Math.abs(tx - x) + Math.abs(ty - y) + Math.abs(vx) + Math.abs(vy) > 0.01) {
        raf = requestAnimationFrame(step);
      } else {
        raf = 0;
      }
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div ref={stage} className="stage" aria-hidden="true">
      <div className="floor" />
      <div className="rig">
        <div className="sheet">
          <div className="sheet-name">Aarav Mehta</div>
          <div className="sheet-sub">aarav@example.com, Indore</div>
          <h3>Education</h3>
          <p><span className="mark" style={{ "--i": 0 } as React.CSSProperties}>B.Tech, Computer Science</span>, 2026</p>
          <h3>Experience</h3>
          <p><span className="mark" style={{ "--i": 1 } as React.CSSProperties}>Intern, ExampleCo (3 months)</span></p>
          <span className="line" style={{ width: "92%" }} />
          <span className="line" style={{ width: "74%" }} />
          <h3>Skills</h3>
          <p>
            <span className="mark" style={{ "--i": 2 } as React.CSSProperties}>Python</span>,{" "}
            <span className="mark" style={{ "--i": 3 } as React.CSSProperties}>SQL</span>,{" "}
            <span className="mark" style={{ "--i": 4 } as React.CSSProperties}>Excel</span>, Git
          </p>
          <span className="line" style={{ width: "86%" }} />
          <span className="line" style={{ width: "60%" }} />
        </div>
        <div className="orbit">
          <div className="ring">
            {CARDS.map((c, i) => (
              <div key={c.title} className="orbit-card" style={{ "--i": i } as React.CSSProperties}>
                <div className="orbit-face">
                  <div className="status">
                    <span className={`dot ${c.dot}`} />
                    {c.status}
                  </div>
                  <strong>{c.title}</strong>
                  <p>{c.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
