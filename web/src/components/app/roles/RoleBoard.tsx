"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAim } from "@/lib/aim";
import { ApiError } from "@/lib/api";
import { matchMood } from "@/lib/chalk";
import { bulletText } from "@/lib/drafts";
import { usePinnedResume } from "@/lib/pinnedResume";
import { displayName, skillKey, skillName, sourceLines, type Resume } from "@/lib/resume";
import { seenLabel, type MilestoneDto, type RoleCard, type TargetFullDto } from "@/lib/roles";
import { getTarget, reviseTarget, roadmap, targetFromLink } from "@/lib/useRoles";
import { Marked } from "../../Marks";
import { Cross, Rule, Scribble, Tick } from "../Chalked";
import { Slate } from "../Slate";
import { FitCheckView } from "./FitCheckView";
import { JobForm } from "./JobForm";
import { Milestones } from "./PlanSheet";

export type View = { jobIds: string[]; targetIds: string[] };

/** One role on the slate: its skills with the resume line behind each for a listing, the full fit check for the person's
 *  own job. */
export function RoleBoard({ card, token, resumeId, view, now, onClose, onAdded }: {
  card: RoleCard;
  token: string;
  resumeId: string | null;
  view: View;
  now: Date;
  onClose: () => void;
  /** A job was added or revised from here: reload and open it. */
  onAdded: (targetId: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [checking, setChecking] = useState<"idle" | "busy" | { error: string }>("idle");
  const heading = useRef<HTMLHeadingElement>(null);
  // Opening moves focus to the slate, so a keyboard or screen reader user lands on what opened.
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  const { aim, setAim } = useAim();
  const aimed = aim?.kind === card.kind && aim.id === card.id;

  const checkChances = async () => {
    if (!card.url) return;
    setChecking("busy");
    try {
      const target = await targetFromLink(token, card.url);
      await onAdded(target.id);
    } catch (e) {
      setChecking({ error: e instanceof ApiError ? e.message : "Slate couldn't read that posting." });
    }
  };

  const canCheck = card.kind === "listing" && card.url && resumeId;
  const draft = `/app/drafts?${card.kind === "listing" ? "job" : "target"}=${encodeURIComponent(card.id)}`;
  return (
    <Slate
      className="slab--fixed"
      face="beside"
      mood={checking === "busy" ? "reading" : typeof checking === "object" ? "missing" : resumeId ? matchMood(card.matched.length, card.missing.length) : "waiting"}
      write={editing ? "edit" : "role"}
      aria-label={card.title}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !editing) {
          e.stopPropagation();
          onClose();
        }
      }}
      say={
        <>
          <h2 className="h1--mid" ref={heading} tabIndex={-1}>{card.title}</h2>
          <p className="slab__lead">{[card.company, card.location, seenLabel(card, now)].filter(Boolean).join(", ")}</p>
        </>
      }
    >
      {editing ? (
        <EditJob
          token={token}
          card={card}
          onCancel={() => setEditing(false)}
          onSaved={async (saved) => {
            setEditing(false);
            // An edit is a new version with an id of its own, and the aim goes with it.
            if (aimed) setAim({ kind: "pasted", id: saved.id, title: saved.title, company: saved.organization });
            await onAdded(saved.id);
          }}
        />
      ) : (
        <>
          {!resumeId ? (
            <p className="slab__lead">
              <Link href="/app/resume">Add your resume</Link> to see how you fit this {card.kind === "pasted" ? "job" : "role"}.
            </p>
          ) : card.kind === "pasted" ? (
            <FitCheckView token={token} targetId={card.id} resumeId={resumeId} />
          ) : (
            <ListingFit card={card} token={token} resumeId={resumeId} view={view} />
          )}
          <div className="slab__acts" data-still>
            {typeof checking === "object" && <p className="is-bad" role="alert">{checking.error}</p>}
            <div className="slab__row">
              {canCheck && (
                <button type="button" className="sl-btn" onClick={checkChances} disabled={checking === "busy"}>
                  {checking === "busy" ? "Reading the posting…" : "Check my chances"}
                </button>
              )}
              {resumeId && (
                <Link className={canCheck ? "sl-btn sl-btn--line" : "sl-btn"} href={draft}>
                  Draft my resume
                </Link>
              )}
              <button type="button" className="word" aria-pressed={aimed} onClick={() => setAim(aimed ? null : card)}>
                {aimed ? <Marked by="circle">Aiming at this role ✓</Marked> : "Aim at this role"}
              </button>
              {card.url && (
                <a className="word" href={card.url} target="_blank" rel="noopener noreferrer">
                  {card.kind === "listing" ? "Open listing" : "Open posting"}
                </a>
              )}
              {card.kind === "pasted" && <button type="button" className="word" onClick={() => setEditing(true)}>Edit</button>}
              <button type="button" className="word" onClick={onClose}>Close</button>
            </div>
          </div>
        </>
      )}
    </Slate>
  );
}

/** The pinned resume, for the line behind each skill. It is almost always here already. */
function useResume(id: string): Resume | null {
  const pinned = usePinnedResume();
  const [loaded, setLoaded] = useState<Resume | null>(null);
  const [fetchResume, cached] = pinned.state === "ready" ? [pinned.fetchResume, pinned.cache.get(pinned.userId, id) ?? null] : [null, null];
  useEffect(() => {
    if (!fetchResume) return;
    let live = true;
    fetchResume(id).then((r) => live && setLoaded(r), () => {}); // without it, a skill is only named
    return () => {
      live = false;
    };
  }, [fetchResume, id]);
  return cached ?? (loaded?.id === id ? loaded : null);
}

type Plan = { key: string; milestones: MilestoneDto[] } | { key: string; failed: true };

function ListingFit({ card, token, resumeId, view }: { card: RoleCard; token: string; resumeId: string; view: View }) {
  const key = `${card.id}:${resumeId}:${view.jobIds.length}:${view.targetIds.length}`;
  const [plan, setPlan] = useState<Plan | null>(null);
  const resume = useResume(resumeId);

  useEffect(() => {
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

  const all = card.matched.length + card.missing.length;
  const lines = resume ? sourceLines(resume.sourceText) : [];
  const have = card.matched.map((skill) => {
    const s = resume?.skills.find((r) => skillKey(r.skill) === skillKey(skill));
    if (!s) return { skill, name: skillName(skill), proof: "On your resume" };
    if (s.source === "user_statement") return { skill, name: skillName(skill), proof: "You said so" };
    const line = (s.line !== null && bulletText(lines[s.line] ?? "")) || s.evidence;
    return { skill, name: displayName(skill, line), proof: line };
  });
  return (
    <>
      {all === 0 ? (
        <p className="slab__lead">{card.reason ?? "This listing names no skill Slate can compare."}</p>
      ) : (
        <section className="bit" aria-labelledby="asks-h">
          <h2 id="asks-h">You have {card.matched.length} of the {all} {all === 1 ? "skill" : "skills"} it names</h2>
          <ul className="asks">
            {have.map((h) => <li key={h.skill}><Tick /><b>{h.name}</b><span>{h.proof}</span></li>)}
            {card.missing.map((s) => <li key={s}><Cross /><b>{skillName(s)}</b><span className="is-bad">Not on your resume</span></li>)}
          </ul>
        </section>
      )}
      <Rule />
      <section className="bit" aria-labelledby="closer-h">
        <h2 id="closer-h">To close the gap</h2>
        {!plan || plan.key !== key ? (
          <p className="bit__none">Working it out…</p>
        ) : "failed" in plan ? (
          <p className="bit__none">Slate couldn&apos;t build the plan.</p>
        ) : plan.milestones.length === 0 ? (
          <p className="bit__none">Nothing missing for this role.</p>
        ) : (
          <Milestones milestones={plan.milestones} />
        )}
      </section>
    </>
  );
}

function EditJob({ token, card, onCancel, onSaved }: {
  token: string;
  card: RoleCard;
  onCancel: () => void;
  onSaved: (saved: TargetFullDto) => Promise<void>;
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
  if (failed) return <p className="is-bad">Slate couldn&apos;t load this job to edit.</p>;
  if (text === null) return <Scribble />;
  return (
    <JobForm
      initial={{ title: card.title, organization: card.company, rawText: text, sourceUrl: card.url }}
      submitLabel="Save changes"
      onCancel={onCancel}
      onSubmit={async (body) => {
        await onSaved(await reviseTarget(token, card.id, body));
      }}
    />
  );
}
