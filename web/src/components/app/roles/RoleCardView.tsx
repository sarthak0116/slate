"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAim } from "@/lib/aim";
import { ApiError } from "@/lib/api";
import { matchMood } from "@/lib/chalk";
import { growIn, lessMotion } from "@/lib/grow";
import { seenLabel, shownScore, type MilestoneDto, type RoleCard } from "@/lib/roles";
import { getTarget, reviseTarget, roadmap, targetFromLink } from "@/lib/useRoles";
import { Chalk } from "../../Chalk";
import { FitCheckView } from "./FitCheckView";
import { JobForm } from "./PasteTile";
import { Milestones } from "./PlanSheet";

const LEVEL = { intern: "Intern", entry: "Entry" } as const;

/** One role in the grid, closed: what it is, how well it fits, where it came from. */
export function ClosedCard({
  card,
  now,
  onOpen,
  focus = false,
}: {
  card: RoleCard;
  now: Date;
  onOpen: (card: Element) => void;
  /** Just closed: focus goes back to this card's button. */
  focus?: boolean;
}) {
  const root = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focus) button.current?.focus();
  }, [focus]);
  const score = shownScore(card);
  const chips = [
    ...card.matched.slice(0, 3).map((s) => ({ s, have: true })),
    ...card.missing.slice(0, 2).map((s) => ({ s, have: false })),
  ].slice(0, 3);
  return (
    // Just closed, it is already here (the open card shrank into it), so it does not arrive again.
    <article ref={root} className={`role${card.kind === "pasted" ? " role--yours" : ""}${focus ? "" : " arrive"}`}>
      <div className="role__top">
        <div className="role__name">
          <h3 className="role__title">
            <button ref={button} type="button" className="role__open" onClick={() => root.current && onOpen(root.current)}>
              {card.title}
            </button>
          </h3>
          <span className="role__meta">{[card.company, card.location].filter(Boolean).join(" · ")}</span>
        </div>
        {score !== null && (
          <span className="role__pct" aria-label={`${score}% match`}>
            {score}
            <small>%</small>
          </span>
        )}
      </div>
      {chips.length > 0 && (
        <ul className="chips__list role__chips">
          {chips.map(({ s, have }) => (
            <li key={s} className={have ? "chip chip--static" : "chip chip--static chip--uncertain"}>
              <span className="chip__dot" aria-hidden="true" />
              {s}
              <span className="sr-only">{have ? " (you have it)" : " (missing)"}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="role__foot">
        <span className="role__seen">{seenLabel(card, now)}</span>
        {card.level && <span className="tag">{LEVEL[card.level]}</span>}
      </div>
    </article>
  );
}

type View = { jobIds: string[]; targetIds: string[] };

/** One role opened in place: its fit and roadmap for a listing, the full fit check for the person's own job. */
export function OpenCard({
  card,
  token,
  resumeId,
  view,
  now,
  from,
  onClose,
  onAdded,
}: {
  card: RoleCard;
  token: string;
  resumeId: string | null;
  view: View;
  now: Date;
  /** Where the card that was pressed sat: this one grows out of it. */
  from: DOMRect | null;
  onClose: () => void;
  /** A job was added or revised from here: reload and open it. */
  onAdded: (targetId: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [checking, setChecking] = useState<"idle" | "busy" | string>("idle");
  const root = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (root.current && from) void growIn(root.current, from);
  }, [from]);
  // Opening moves focus into the card, so a keyboard or screen reader user lands on what opened.
  useEffect(() => {
    root.current?.focus({ preventScroll: true });
    root.current?.scrollIntoView({ block: "nearest", behavior: lessMotion() ? "auto" : "smooth" });
  }, []);

  const checkChances = async () => {
    if (!card.url) return;
    setChecking("busy");
    try {
      const target = await targetFromLink(token, card.url);
      await onAdded(target.id);
    } catch (e) {
      setChecking(e instanceof ApiError ? e.message : "Slate couldn't read that posting.");
    }
  };

  const { aim, setAim } = useAim();
  const aimed = aim?.kind === card.kind && aim.id === card.id;
  const score = shownScore(card);
  return (
    <article
      ref={root}
      tabIndex={-1}
      className={card.kind === "pasted" ? "role role--open role--yours" : "role role--open"}
      aria-label={card.title}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !editing) {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="role__top">
        <div className="role__name">
          <h3 className="role__title t-h3">{card.title}</h3>
          <span className="role__meta">
            {[card.company, card.location, seenLabel(card, now)].filter(Boolean).join(" · ")}
          </span>
        </div>
        {card.kind === "listing" && score !== null && (
          <span className="role__pct">
            {score}
            <small>%</small>
          </span>
        )}
        <Chalk mood={checking === "busy" ? "reading" : resumeId ? matchMood(card.matched.length, card.missing.length) : "waiting"} />
      </div>

      {editing ? (
        <EditJob
          token={token}
          card={card}
          onCancel={() => setEditing(false)}
          onSaved={async (id) => {
            setEditing(false);
            await onAdded(id);
          }}
        />
      ) : card.kind === "pasted" ? (
        resumeId ? (
          <FitCheckView token={token} targetId={card.id} resumeId={resumeId} />
        ) : (
          <p className="muted">Add your resume to see how you fit this job.</p>
        )
      ) : (
        <ListingFit card={card} token={token} resumeId={resumeId} view={view} />
      )}

      {typeof checking === "string" && checking !== "idle" && checking !== "busy" && (
        <p className="role__error" role="alert">
          {checking}
        </p>
      )}
      <div className="btn-row">
        {card.url && (
          <a className="btn btn--secondary btn--sm" href={card.url} target="_blank" rel="noopener noreferrer">
            {card.kind === "listing" ? "Open listing" : "Open posting"}
          </a>
        )}
        {card.kind === "listing" && card.url && resumeId && (
          <button type="button" className="btn btn--primary btn--sm" onClick={checkChances} disabled={checking === "busy"}>
            {checking === "busy" ? "Reading the posting…" : "Check my chances"}
          </button>
        )}
        {!editing && (
          <button type="button" className="btn btn--secondary btn--sm" aria-pressed={aimed} onClick={() => setAim(aimed ? null : card)}>
            {aimed ? "Aiming at this role ✓" : "Aim at this role"}
          </button>
        )}
        {resumeId && !editing && (
          <Link
            className="btn btn--secondary btn--sm"
            href={`/app/drafts?${card.kind === "listing" ? "job" : "target"}=${encodeURIComponent(card.id)}`}
          >
            Draft my resume
          </Link>
        )}
        {card.kind === "pasted" && !editing && (
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => setEditing(true)}>
            Edit
          </button>
        )}
        <button type="button" className="btn btn--secondary btn--sm" onClick={onClose}>
          Close
        </button>
      </div>
    </article>
  );
}

type Plan = { key: string; milestones: MilestoneDto[] } | { key: string; failed: true };

function ListingFit({ card, token, resumeId, view }: { card: RoleCard; token: string; resumeId: string | null; view: View }) {
  const key = `${card.id}:${resumeId}:${view.jobIds.length}:${view.targetIds.length}`;
  const [plan, setPlan] = useState<Plan | null>(null);

  useEffect(() => {
    if (!resumeId) return;
    let live = true;
    const jobIds = view.jobIds.includes(card.id) ? view.jobIds : [...view.jobIds, card.id];
    roadmap(token, { resumeId, jobIds: jobIds.slice(0, 500), targetIds: view.targetIds.slice(0, 50), focusJobId: card.id }).then(
      (r) => live && setPlan({ key, milestones: r.milestones }),
      () => live && setPlan({ key, failed: true }),
    );
    return () => {
      live = false;
    };
  }, [card.id, token, resumeId, view, key]);

  if (!resumeId) return <p className="muted">Add your resume to see how you fit this role.</p>;
  return (
    <div className="role__cols">
      <div>
        <h4 className="chips__h">You have</h4>
        <SkillList skills={card.matched} have />
        <h4 className="chips__h">Missing</h4>
        <SkillList skills={card.missing} have={false} />
        {card.reason && <p className="role__reason">{card.reason}</p>}
      </div>
      <div>
        <h4 className="chips__h">To close the gap</h4>
        {!plan || plan.key !== key ? (
          <p className="muted t-small">Working it out…</p>
        ) : "failed" in plan ? (
          <p className="muted t-small">Slate couldn&apos;t build the plan.</p>
        ) : plan.milestones.length === 0 ? (
          <p className="muted t-small">Nothing missing for this role.</p>
        ) : (
          <Milestones milestones={plan.milestones} />
        )}
      </div>
    </div>
  );
}

function SkillList({ skills, have }: { skills: string[]; have: boolean }) {
  if (skills.length === 0) return <p className="chips__none">{have ? "None yet." : "Nothing."}</p>;
  return (
    <ul className="chips__list">
      {skills.map((s) => (
        <li key={s} className={have ? "chip chip--static" : "chip chip--static chip--uncertain"}>
          <span className="chip__dot" aria-hidden="true" />
          {s}
        </li>
      ))}
    </ul>
  );
}

function EditJob({
  token,
  card,
  onCancel,
  onSaved,
}: {
  token: string;
  card: RoleCard;
  onCancel: () => void;
  onSaved: (id: string) => Promise<void>;
}) {
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    getTarget(token, card.id).then(
      (t) => live && setText(t.rawText),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [token, card.id]);
  if (failed) return <p className="muted">Slate couldn&apos;t load this job to edit.</p>;
  if (text === null) return <p className="muted">Loading…</p>;
  return (
    <JobForm
      initial={{ title: card.title, organization: card.company, rawText: text, sourceUrl: card.url }}
      submitLabel="Save changes"
      onCancel={onCancel}
      onSubmit={async (body) => {
        const saved = await reviseTarget(token, card.id, body);
        await onSaved(saved.id);
      }}
    />
  );
}
