"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAim } from "@/lib/aim";
import { apiFetch } from "@/lib/api";
import { claims, matching, nextSkill, practice, reading, waiting, type AgentCard } from "@/lib/desk";
import { latestVersions, type DraftDto } from "@/lib/drafts";
import type { InterviewListItem } from "@/lib/interview";
import { useMe } from "@/lib/me";
import { usePinnedResume } from "@/lib/pinnedResume";
import type { Resume } from "@/lib/resume";
import { useRoles } from "@/lib/useRoles";
import type { Mood } from "@/lib/chalk";
import { Chalk } from "../../Chalk";
import { DeskPaper } from "./DeskPaper";
import { Threads } from "./Threads";

type Work = { userId: string; drafts: DraftDto[]; sessions: InterviewListItem[] };

/** Home: the pinned resume in the middle of the desk, and round it one card for each agent that has a result. */
export function HomePlace() {
  const me = useMe();
  const pinned = usePinnedResume();
  const ready = pinned.state === "ready" ? pinned : null;

  if (pinned.state === "error") {
    return (
      <div className="desk__state" role="alert">
        <Chalk mood="missing" />
        <p>Slate can&apos;t load your resume right now.</p>
        <button type="button" className="btn btn--secondary" onClick={pinned.retry}>
          Try again
        </button>
      </div>
    );
  }
  if (me.state !== "ready" || !ready) return <HomeSkeleton />;
  if (!ready.pinnedId) return <FirstVisit />;
  return (
    <Desk
      key={`${ready.userId}:${ready.pinnedId}`}
      resumeId={ready.pinnedId}
      initial={ready.cache.get(ready.userId, ready.pinnedId) ?? null}
      fetchResume={ready.fetchResume}
      token={ready.token}
      userId={ready.userId}
      guest={me.me.isAnonymous}
    />
  );
}

function Desk({
  resumeId,
  initial,
  fetchResume,
  token,
  userId,
  guest,
}: {
  resumeId: string;
  initial: Resume | null;
  fetchResume: (id: string) => Promise<Resume>;
  token: string;
  userId: string;
  guest: boolean;
}) {
  const [resume, setResume] = useState<Resume | null>(initial);
  const [failed, setFailed] = useState(false);
  const [work, setWork] = useState<Work | null>(null);
  const roles = useRoles("", "");
  const { aim } = useAim();
  // The card whose words are marked on the page: the one pointed at or focused, else the match.
  const [pointed, setPointed] = useState<AgentCard["id"] | null>(null);

  useEffect(() => {
    let live = true;
    fetchResume(resumeId).then(
      (r) => live && setResume(r),
      () => live && setFailed(true),
    );
    // Each agent answers for itself: one that fails leaves its card out and the others in place.
    void Promise.all([
      apiFetch<DraftDto[]>("/v1/drafts", token).then(latestVersions, () => []),
      guest ? [] : apiFetch<InterviewListItem[]>("/v1/interview", token).catch(() => []),
    ]).then(([drafts, sessions]) => live && setWork({ userId, drafts, sessions }));
    return () => {
      live = false;
    };
    // The parent remounts this for another person or version; a new token alone is no reason to ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cards = roles.state === "ready" ? roles.cards : null;
  const slots = useMemo(() => {
    if (!resume || !work) return null;
    const left = [
      waiting(aim, work.drafts, guest),
      reading(resume.skills.map((s) => s.skill)),
      cards && matching(cards, aim),
    ];
    const right = [claims(work.drafts), practice(work.sessions), cards && nextSkill(cards, aim)];
    const there = (c: AgentCard | null): c is AgentCard => c !== null;
    return { left: left.filter(there), right: right.filter(there) };
  }, [resume, work, cards, aim, guest]);

  if (failed) {
    return (
      <div className="desk__state" role="alert">
        <Chalk mood="missing" />
        <p>Slate can&apos;t load your resume right now. Reload the page to try again.</p>
      </div>
    );
  }
  if (!resume || !slots) return <HomeSkeleton />;

  const all = [...slots.left, ...slots.right];
  // Chalk stands on the card that waits, and shows what the agent pointed at has found.
  const about = all.find((c) => c.id === pointed);
  const mood: Mood = !about || about.id === "waiting" ? "idle" : about.id === "interview" ? "listening" : SHOWS[about.dot];
  const lit = all.find((c) => c.id === pointed && c.skills) ?? all.find((c) => c.id === "matching") ?? null;
  const column = (list: AgentCard[], name: string) => (
    <div className={`home__side home__side--${name}`}>
      {list.map((c) => (
        <Agent key={c.id} card={c} lit={lit?.id === c.id} mood={mood} onPoint={setPointed} />
      ))}
    </div>
  );

  return (
    <div className="home">
      <h1 className="sr-only">Home</h1>
      <div className="home__cols">
        {column(slots.left, "left")}
        <DeskPaper resume={resume} lit={lit?.skills ?? null} />
        {column(slots.right, "right")}
        <Threads card={lit?.id ?? null} skills={lit?.skills ?? NONE} />
      </div>
    </div>
  );
}

const NONE: string[] = [];
const SHOWS: Record<AgentCard["dot"], Mood> = { proved: "backed", missing: "missing", wait: "idle", ink: "reading" };

function Agent({ card, lit, mood, onPoint }: { card: AgentCard; lit: boolean; mood: Mood; onPoint: (id: AgentCard["id"] | null) => void }) {
  const point = {
    onPointerEnter: () => onPoint(card.id),
    onPointerLeave: () => onPoint(null),
    onFocus: () => onPoint(card.id),
    onBlur: () => onPoint(null),
  };
  const words = (
    <>
      <span className="status">
        <i className={`dot dot--${card.dot}`} aria-hidden="true" />
        {card.label}
      </span>
      <span className="agent__title">{card.title}</span>
      <span className="agent__body">{card.body}</span>
    </>
  );
  // "Waiting for you" holds Home's only primary button; every other card is one link to its place.
  return card.action ? (
    <div className="agent arrive" data-agent={card.id} {...point}>
      <Chalk mood={mood} className="chalk--on" />
      {words}
      <Link className="btn btn--primary" href={card.href}>
        {card.action}
      </Link>
    </div>
  ) : (
    <Link className="agent arrive" data-agent={card.id} data-lit={lit ? "" : undefined} href={card.href} {...point}>
      {words}
    </Link>
  );
}

/** No agent has anything to show yet: only the outline of the paper, waiting for a resume. */
function FirstVisit() {
  return (
    <div className="home">
      <div className="home__cols">
        <section className="sheet-outline home__first" aria-labelledby="first-h">
          <Chalk mood="idle" className="chalk--on" />
          <p className="status">
            <i className="dot dot--wait" aria-hidden="true" />
            Waiting for you
          </p>
          <h1 id="first-h" className="t-h3">Start with your resume</h1>
          <p className="muted">Upload a PDF or paste the text. Slate reads it and ties each skill to the line it came from.</p>
          <Link className="btn btn--primary" href="/app/resume">
            Open Resume
          </Link>
        </section>
      </div>
      <p className="home__note">
        The other agents start once Slate has read your resume: matching, claim checks, mock interviews and the roadmap.
      </p>
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="home" aria-busy="true" aria-label="Loading your desk">
      <div className="home__cols" aria-hidden="true">
        <div className="deskpaper skel-paper">
          {[56, 38, 0, 72, 64, 0, 40, 80, 70, 58].map((w, i) => (
            <span key={i} className="skel skel--line" style={{ width: `${w}%`, opacity: w ? undefined : 0 }} />
          ))}
        </div>
      </div>
    </div>
  );
}
