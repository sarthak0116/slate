"use client";

import { useEffect, useRef } from "react";
import type { MilestoneDto } from "@/lib/roles";

/** The roadmap for the roles in view: a side sheet (a bottom sheet on phones), as a modal dialog. */
export function PlanSheet({
  title,
  milestones,
  state,
  onClose,
}: {
  title: string;
  milestones: MilestoneDto[];
  state: "loading" | "ready" | "error";
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // No cleanup: closing here would fire onClose (React runs effects twice in development); unmounting
  // removes the dialog anyway.
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={`Plan: ${title}`}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose(); // a click on the backdrop
      }}
    >
      <div className="sheet__in">
        <div className="sheet__head">
          <h2 className="t-h3">Plan: {title}</h2>
          <button type="button" className="btn btn--secondary btn--sm" onClick={onClose}>
            Close
          </button>
        </div>
        <p className="muted sheet__sub">Ordered by how many of these roles ask for each skill.</p>
        {state === "loading" && <p className="muted">Working out the plan…</p>}
        {state === "error" && <p className="muted">Slate couldn&apos;t build the plan. Try again in a moment.</p>}
        {state === "ready" && milestones.length === 0 && (
          <p className="muted">Nothing to learn for these roles: your resume already names every skill they ask for.</p>
        )}
        {state === "ready" && milestones.length > 0 && <Milestones milestones={milestones} />}
      </div>
    </dialog>
  );
}

export function Milestones({ milestones }: { milestones: MilestoneDto[] }) {
  return (
    <ol className="steps">
      {milestones.map((m, i) => (
        <li key={m.skill} className="step arrive" style={{ "--i": Math.min(i, 8) } as React.CSSProperties}>
          <span className="step__n">{i + 1}</span>
          <div className="step__body">
            <span className="step__title">
              {m.title} <span className="muted">· {m.etaWeeks} {m.etaWeeks === 1 ? "week" : "weeks"}</span>
            </span>
            <span className="step__detail">Asked for in {m.demand} roles.</span>
            {m.resources.length > 0 && (
              <span className="step__detail">
                {m.resources.map((r, j) => (
                  <span key={j}>
                    {j > 0 && " · "}
                    {r.url ? (
                      <a href={r.url} target="_blank" rel="noopener noreferrer">
                        {r.label}
                      </a>
                    ) : (
                      r.label
                    )}
                  </span>
                ))}
              </span>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
