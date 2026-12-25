"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useAim } from "@/lib/aim";
import { apiFetch } from "@/lib/api";
import type { Mood } from "@/lib/chalk";
import { arrived, claims, matching, nextSkill, nextStep, practice, reading, STEPS, waiting, type AgentCard } from "@/lib/desk";
import { latestVersions, type DraftDto } from "@/lib/drafts";
import type { InterviewListItem } from "@/lib/interview";
import { useMe } from "@/lib/me";
import { usePinnedResume } from "@/lib/pinnedResume";
import type { Resume } from "@/lib/resume";
import { useLastLook } from "@/lib/seen";
import { useRoles } from "@/lib/useRoles";
import { Marked } from "../../Marks";
import { Scribble, Tick } from "../Chalked";
import { NewResume } from "../resume/NewResume";
import { Blank } from "../Sheet";
import { Slate } from "../Slate";
import { Trouble } from "../Trouble";
import { HomePaper } from "./HomePaper";

type Work = { userId: string; drafts: DraftDto[]; sessions: InterviewListItem[] };

/** Home: the slate says the one thing to do next. Beside it lies the pinned resume, with a slip behind it for each part
 *  of Slate that has a result. */
export function HomePlace() {
  const me = useMe();
  const pinned = usePinnedResume();
  const router = useRouter();
  const ready = pinned.state === "ready" ? pinned : null;

  if (pinned.state === "error") return <Trouble onRetry={pinned.retry}>Slate can&apos;t load your resume right now.</Trouble>;
  if (me.state !== "ready" || !ready) return <HomeSkeleton />;
  if (!ready.pinnedId) {
    return (
      <NewResume
        token={ready.token}
        guest={me.me.isAnonymous}
        onCreated={(resume) => {
          ready.cache.put(ready.userId, resume);
          router.push(`/app/resume?read=${resume.id}`); // it is read there, on the paper
          return ready.refresh(resume.id);
        }}
      />
    );
  }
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
  const seen = useLastLook(userId);
  const [now] = useState(() => new Date());
  // The slip pointed at or focused: the words it rests on stay marked on the paper.
  const [pointed, setPointed] = useState<AgentCard["id"] | null>(null);

  useEffect(() => {
    let live = true;
    fetchResume(resumeId).then(
      (r) => live && setResume(r),
      () => live && setFailed(true),
    );
    // Each agent answers for itself: one that fails leaves its slip out and the others in place.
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
  const said = useMemo(() => {
    if (!resume || !work) return null;
    const found = [cards && matching(cards, aim), claims(work.drafts), practice(work.sessions), cards && nextSkill(cards, aim)].filter((c) => c !== null);
    const slips = found.length < 4 ? [reading(resume.skills.map((s) => s.skill)), ...found] : found;
    const news = cards && arrived(cards, seen, now);
    const url = cards?.find((c) => c.kind === aim?.kind && c.id === aim.id)?.url;
    return { next: waiting(aim, work.drafts, work.sessions, guest, url), step: nextStep(aim, work.drafts, work.sessions), slips: news ? [news, ...slips].slice(0, 4) : slips };
  }, [resume, work, cards, aim, guest, seen, now]);

  if (failed) return <Trouble onRetry={() => location.reload()}>Slate can&apos;t load your resume right now.</Trouble>;
  if (!resume || !said) return <HomeSkeleton />;

  const ready = said.step === STEPS.length;
  // Chalk shows what the slip pointed at has found.
  const about = said.slips.find((c) => c.id === pointed);
  const mood: Mood = !about ? (ready ? "happy" : "idle") : about.id === "interview" ? "listening" : SHOWS[about.dot];
  const lit = about?.skills ?? null;

  return (
    <div className="home">
      <Slate
        mood={mood}
        write={said.next.title}
        data-agent="waiting"
        aria-label="What to do next"
        say={
          <>
            <h1>{said.next.title}</h1>
            <p className="slab__lead">{said.next.body}</p>
            {said.next.href.startsWith("/") ? (
              <Link className="sl-btn sl-btn--big" href={said.next.href}>{said.next.action}</Link>
            ) : (
              <div className="slab__row">
                <a className="sl-btn sl-btn--big" href={said.next.href} target="_blank" rel="noopener noreferrer">{said.next.action}</a>
                <Link className="word" href="/app/roles">Aim at another role</Link>
              </div>
            )}
          </>
        }
      >
        <ol className="steps" aria-label="Your steps">
          {STEPS.map((name, i) => (
            <li key={name} data-state={i < said.step ? "done" : i > said.step ? "later" : undefined} aria-current={i === said.step ? "step" : undefined}>
              {i < said.step && <Tick />}
              {i === said.step ? <Marked by="circle">{name}</Marked> : name}
              {i < said.step && <span className="sr-only">, done</span>}
            </li>
          ))}
        </ol>
      </Slate>
      <div className="home__desk" data-slips={said.slips.length}>
        <HomePaper resume={resume} lit={lit} />
        <ul className="slips">
          {said.slips.map((c, i) => (
            <li key={c.id} style={{ "--i": i } as React.CSSProperties}>
              <Link
                className="slip"
                data-agent={c.id}
                href={c.href}
                onPointerEnter={() => setPointed(c.id)}
                onPointerLeave={() => setPointed(null)}
                onFocus={() => setPointed(c.id)}
                onBlur={() => setPointed(null)}
              >
                <span className="slip__label">{c.label}</span>
                <b>{c.title}</b>
                <span>{c.body}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const SHOWS: Record<AgentCard["dot"], Mood> = { proved: "backed", missing: "missing", wait: "idle", ink: "reading" };

function HomeSkeleton() {
  return (
    <div className="home" aria-busy="true" aria-label="Loading your home">
      <Slate mood="reading" write="loading" say={<Scribble />} />
      <div className="home__desk" aria-hidden="true"><div className="paper home__paper"><Blank /></div></div>
    </div>
  );
}
