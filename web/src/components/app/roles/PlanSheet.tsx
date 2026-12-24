"use client";

import { useLayoutEffect, useRef } from "react";
import { growIn, shrinkOut } from "@/lib/grow";
import type { MilestoneDto } from "@/lib/roles";
import { Scribble } from "../Chalked";

/** The roadmap for the roles in view, on a slate of its own over the page. It grows out of the button that asked for it and
 *  shrinks back into it. */
export function PlanSheet({
  title,
  milestones,
  state,
  trigger,
  onClose,
}: {
  title: string;
  milestones: MilestoneDto[];
  state: "loading" | "ready" | "error";
  trigger: Element;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // No cleanup: closing here would fire onClose (React runs effects twice in development); unmounting
  // removes the dialog anyway.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    void growIn(dialog, trigger);
  }, [trigger]);
  const leave = () => {
    const dialog = ref.current;
    if (!dialog || "leaving" in dialog.dataset) return;
    dialog.dataset.leaving = ""; // the backdrop fades out with it (app.css)
    void shrinkOut(dialog).then(() => dialog.close()); // close() fires onClose
  };

  return (
    <dialog
      ref={ref}
      className="planner"
      aria-label={`Plan: ${title}`}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault(); // Escape
        leave();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) leave(); // a click on the backdrop
      }}
    >
      <div className="planner__in">
        <div className="planner__head">
          <h2>Plan: {title}</h2>
          <button type="button" className="sl-btn sl-btn--line" onClick={leave}>
            Close
          </button>
        </div>
        <p className="bit__hint">Ordered by how many of these roles ask for each skill.</p>
        {state === "loading" && <><p className="bit__none">Working out the plan…</p><Scribble /></>}
        {state === "error" && <p className="bit__none">Slate couldn&apos;t build the plan. Try again in a moment.</p>}
        {state === "ready" && milestones.length === 0 && (
          <p className="bit__none">Nothing to learn for these roles: your resume already names every skill they ask for.</p>
        )}
        {state === "ready" && milestones.length > 0 && <Milestones milestones={milestones} />}
      </div>
    </dialog>
  );
}

export function Milestones({ milestones }: { milestones: MilestoneDto[] }) {
  return (
    <ol className="plan late">
      {milestones.map((m) => (
        <li key={m.skill}>
          <b>{m.title}</b>
          <small>{m.etaWeeks} {m.etaWeeks === 1 ? "week" : "weeks"}</small>
          <span>
            Asked for in {m.demand} roles.
            {m.resources.map((r, j) => (
              <span key={j}>
                {j > 0 ? ", " : r.url ? " Start with " : " "}
                {r.url ? <a href={r.url} target="_blank" rel="noopener noreferrer">{r.label}</a> : `${r.label}.`}
              </span>
            ))}
          </span>
        </li>
      ))}
    </ol>
  );
}
