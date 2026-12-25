"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Mood } from "@/lib/chalk";
import { useMe } from "@/lib/me";
import { usePinnedResume } from "@/lib/pinnedResume";
import { nextVersion, sourceLines, type Resume, type ResumeListItem } from "@/lib/resume";
import { useRoles } from "@/lib/useRoles";
import { Rule, Scribble } from "../Chalked";
import { Blank } from "../Sheet";
import { Slate } from "../Slate";
import { Trouble } from "../Trouble";
import { BestFit } from "./BestFit";
import { Caught } from "./Caught";
import { NewResume } from "./NewResume";
import { Paper } from "./Paper";
import { Review } from "./Review";
import { Score } from "./Score";
import { Skills } from "./Skills";
import { useReveal } from "./useReveal";
import { Checks, Ideas, Summary } from "./Verdict";

/** The Resume place: the form when there is nothing to show (or a new one was asked for), else the pinned version. */
export function ResumePlace() {
  const me = useMe();
  const pinned = usePinnedResume();
  const router = useRouter();
  const params = useSearchParams();
  const asksNew = params.get("new") === "1";
  // The version just read, here or on Home: it gets one reading pass and its summary types out. Later visits show it still.
  const [justRead, setJustRead] = useState<string | null>(params.get("read"));
  useEffect(() => {
    if (location.search.startsWith("?read=")) history.replaceState(null, "", location.pathname); // so that a reload does not read it again
  }, []);

  if (pinned.state === "loading" || me.state !== "ready") return <ResumeSkeleton />;
  if (pinned.state === "error") return <Trouble onRetry={pinned.retry}>Slate can&apos;t load your resume right now.</Trouble>;
  if (justRead && !pinned.list.some((r) => r.id === justRead) && !asksNew && pinned.cache.get(pinned.userId, justRead)) return <ResumeSkeleton />; // on its way into the list

  // The form keeps saying "Reading…" until the new version is in the list and pinned.
  const created = async (resume: Resume) => {
    pinned.cache.put(pinned.userId, resume); // shown at once instead of fetched again
    setJustRead(resume.id);
    await pinned.refresh(resume.id);
    if (asksNew) router.replace("/app/resume");
  };

  if (pinned.list.length === 0 || asksNew || !pinned.pinnedId) {
    return (
      <NewResume
        token={pinned.token}
        guest={me.me.isAnonymous}
        onCreated={created}
        onCancel={pinned.list.length > 0 ? () => router.replace("/app/resume") : undefined}
      />
    );
  }

  return (
    <ResumeView
      key={`${pinned.userId}:${pinned.pinnedId}`}
      resumeId={pinned.pinnedId}
      fresh={justRead === pinned.pinnedId}
      initial={pinned.cache.get(pinned.userId, pinned.pinnedId) ?? null}
      fetchResume={pinned.fetchResume}
      list={pinned.list}
      token={pinned.token}
      onReviewed={(saved) => {
        pinned.cache.put(pinned.userId, saved);
        return pinned.refresh(saved.id);
      }}
    />
  );
}

/** One version, fetched for exactly this person and id (the parent remounts it when either changes). */
function ResumeView({
  resumeId,
  fresh,
  initial,
  fetchResume,
  list,
  token,
  onReviewed,
}: {
  resumeId: string;
  fresh: boolean;
  initial: Resume | null;
  fetchResume: (id: string) => Promise<Resume>;
  list: ResumeListItem[];
  token: string;
  onReviewed: (saved: Resume) => Promise<void>;
}) {
  const [resume, setResume] = useState<Resume | null>(initial);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [typed, setTyped] = useState(!fresh); // the summary has finished typing

  useEffect(() => {
    if (resume?.id === resumeId) return; // already have it (cached, or a create or review returned it)
    let live = true; // an answer that lands after this view moved on is dropped
    fetchResume(resumeId).then(
      (r) => live && setResume(r),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
    // fetchResume is rebuilt with each new token (about hourly); a new token alone is no reason to fetch again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeId, attempt]);

  const roles = useRoles("", "");
  // The resume uploaded before this one (the list is newest first), to say how far the score has come.
  const lastId = fresh && resume ? list.find((r) => r.rootId !== resume.rootId)?.id : undefined;
  const [last, setLast] = useState<number | null>(null);
  useEffect(() => {
    if (!lastId) return;
    let live = true;
    fetchResume(lastId).then((r) => live && setLast(r.score.total), () => {});
    return () => {
      live = false;
    };
  }, [lastId, fetchResume]);

  const lines = resume ? sourceLines(resume.sourceText) : [];
  const reveal = useReveal(fresh && resume !== null, lines.length);

  if (failed) {
    return (
      <Trouble
        onRetry={() => {
          setFailed(false);
          setAttempt((n) => n + 1);
        }}
      >
        Slate can&apos;t load your resume right now.
      </Trouble>
    );
  }

  if (!resume) return <ResumeSkeleton />;

  const all = [...resume.skills, ...resume.uncertainSkills];
  const pick = all.find((s) => s.skill === selected);
  // Chalk reads along, then shows whether the skill picked is backed by a line.
  const uncertain = resume.uncertainSkills.some((s) => s.skill === selected);
  const mood: Mood = !reveal.done ? "reading" : pick ? (uncertain ? "missing" : "backed") : fresh && resume.skills.length > 0 ? "backed" : "idle";
  const select = (skill: string) => setSelected(skill === selected ? null : skill);

  return (
    <div className="resume">
      <Paper
        lines={lines}
        skills={resume.skills.map((s) => s.skill)}
        unsure={resume.uncertainSkills.map((s) => s.skill)}
        selectedLine={pick?.line != null && pick.line < lines.length ? pick.line : null}
        onPick={(word) => {
          const skill = all.find((s) => s.skill.toLowerCase() === word)?.skill;
          if (skill) select(skill);
        }}
        scanAt={reveal.at}
      />
      {reviewing ? (
        <Review
          resume={resume}
          nextVersion={nextVersion(list, resume.rootId)}
          token={token}
          onCancel={() => setReviewing(false)}
          onSaved={onReviewed}
        />
      ) : (
        <Slate
          className="slab--follow"
          face="beside"
          mood={mood}
          write={reveal.done ? "read" : "reading"}
          aria-label="Slate's read"
          aria-busy={!reveal.done}
          joy={fresh && reveal.done && resume.skills.length > 0 && "read"}
          say={
            <>
              <Score total={resume.score.total} count={fresh} />
              {reveal.done && last !== null && <Since by={resume.score.total - last} />}
            </>
          }
        >
          {reveal.done ? (
            <>
              <Summary resume={resume} type={fresh} onDone={() => setTyped(true)} />
              <BestFit roles={roles} lands={fresh} />
              <Checks resume={resume} />
              <div className="slab__row">
                <button type="button" className="sl-btn" onClick={() => setReviewing(true)}>
                  Review skills
                </button>
                <Link className="sl-btn sl-btn--line" href="/app/resume?new=1">
                  Upload a new resume
                </Link>
              </div>
              <Rule />
              <Skills resume={resume} lines={lines} selected={selected} onSelect={select} />
              {(typed || !resume.insight?.summary) && <Ideas tips={resume.insight?.tips ?? []} />}
              <History resume={resume} />
            </>
          ) : (
            <>
              <p className="slab__lead">Slate is reading your resume…</p>
              <Caught resume={resume} lines={lines} at={reveal.at} />
            </>
          )}
        </Slate>
      )}
    </div>
  );
}

/** What the score has gained since the last resume, said the way the fixes promise it ("+5"). */
function Since({ by }: { by: number }) {
  if (by === 0) return null;
  return <p className="score__since">{by > 0 ? <><b>+{by}</b> since your last resume</> : `${-by} lower than your last resume`}</p>;
}

/** The page's shape while it loads: blank paper, and Slate at work. */
function ResumeSkeleton() {
  return (
    <div className="resume" aria-busy="true" aria-label="Loading your resume">
      <div className="paper resume__paper" aria-hidden="true"><Blank /></div>
      <Slate mood="reading" write="loading" face="beside" say={<Scribble />} />
    </div>
  );
}

/** Education and experience as Slate read them, as plain text. Nothing shows when none was found. */
function History({ resume }: { resume: Resume }) {
  const months = (n: number | null) => (n === null ? null : `${n} ${n === 1 ? "month" : "months"}`);
  const groups = [
    {
      id: "education-h",
      title: "Education",
      rows: resume.education.map((e) => [e.degree, e.institute, e.year && !e.institute.includes(`${e.year}`) ? `${e.year}` : null]),
    },
    { id: "experience-h", title: "Experience", rows: resume.experience.map((e) => [e.title, e.org, months(e.months)]) },
  ].filter((g) => g.rows.length > 0);
  if (groups.length === 0) return null;
  return groups.map((g) => (
    <section key={g.id} className="bit" aria-labelledby={g.id}>
      <h2 id={g.id}>{g.title}</h2>
      <ul className="history">
        {g.rows.map((row, i) => (
          <li key={i}>
            <b>{row[0]}</b>
            {row.slice(1).filter(Boolean).map((r) => `, ${r}`)}
          </li>
        ))}
      </ul>
    </section>
  ));
}
