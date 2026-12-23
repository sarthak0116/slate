"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { startTransition, useEffect, useState, ViewTransition } from "react";
import type { Mood } from "@/lib/chalk";
import { useMe } from "@/lib/me";
import { usePinnedResume } from "@/lib/pinnedResume";
import { nextVersion, revealOrder, sourceLines, type Resume, type ResumeListItem } from "@/lib/resume";
import { Chalk } from "../../Chalk";
import { shortDate } from "../ContextBar";
import { NewResume } from "./NewResume";
import { Paper } from "./Paper";
import { Review } from "./Review";
import { SkillChips } from "./SkillChips";
import { useReveal } from "./useReveal";
import { Verdict } from "./Verdict";

/** The Resume place: the form when there is nothing to show (or a new one was asked for), else the pinned version. */
export function ResumePlace() {
  const me = useMe();
  const pinned = usePinnedResume();
  const router = useRouter();
  const asksNew = useSearchParams().get("new") === "1";
  // The version just read: it gets one reading pass and its summary types out. Later visits show it still.
  const [justRead, setJustRead] = useState<string | null>(null);

  if (pinned.state === "loading" || me.state !== "ready") return <ResumeSkeleton />;
  if (pinned.state === "error") return <Retry onRetry={pinned.retry} />;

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
    <ViewTransition key={`${pinned.userId}:${pinned.pinnedId}`} enter="version-in" exit="version-out" update="version-in" default="none">
      <ResumeView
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
    </ViewTransition>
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

  useEffect(() => {
    if (resume?.id === resumeId) return; // already have it (cached, or a create or review returned it)
    let live = true; // an answer that lands after this view moved on is dropped
    fetchResume(resumeId).then(
      // A transition, so the placeholder gives way with the version's fade-in rather than a jump.
      (r) => live && startTransition(() => setResume(r)),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
    // fetchResume is rebuilt with each new token (about hourly); a new token alone is no reason to fetch again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeId, attempt]);

  const lines = resume ? sourceLines(resume.sourceText) : [];
  const reveal = useReveal(fresh && resume !== null, lines.length);

  if (failed)
    return (
      <Retry
        onRetry={() => {
          setFailed(false);
          setAttempt((n) => n + 1);
        }}
      />
    );

  if (!resume) return <ResumeSkeleton />;

  const lineSet = (items: { line: number | null }[]) =>
    new Set(items.flatMap((s) => (s.line !== null && s.line < lines.length ? [s.line] : [])));
  const pick = [...resume.skills, ...resume.uncertainSkills].find((s) => s.skill === selected);
  // Chalk reads along, then shows whether the skill picked is backed by a line.
  const uncertain = resume.uncertainSkills.some((s) => s.skill === selected);
  const mood: Mood = !reveal.done ? "reading" : pick ? (uncertain ? "missing" : "backed") : fresh && resume.skills.length > 0 ? "backed" : "idle";
  // During the reading pass a skill shows once the scan reaches its line (skills with no line at the end).
  const shown = reveal.done
    ? undefined
    : new Set(
        revealOrder(resume).filter((skill) => {
          const line = [...resume.skills, ...resume.uncertainSkills].find((s) => s.skill === skill)?.line;
          return line !== null && line !== undefined && line <= reveal.at;
        }),
      );

  return (
    <div className="resume">
      <Paper
        lines={lines}
        proved={lineSet(resume.skills)}
        uncertain={lineSet(resume.uncertainSkills)}
        selectedLine={pick?.line ?? null}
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
        <div className={fresh ? "resume__side resume__side--arrive" : "resume__side"}>
          <div className="perch">
            <div>
              <h1 className="t-h2">{resume.name ?? "Your resume"}</h1>
              <p className="muted">
                v{resume.version} · {resume.skills.length} {resume.skills.length === 1 ? "skill" : "skills"} ·{" "}
                {shortDate(resume.createdAt)}
              </p>
            </div>
            <Chalk mood={mood} />
          </div>
          <Verdict resume={resume} reading={!reveal.done} type={fresh} />
          <SkillChips resume={resume} lines={lines} shown={shown} selected={selected} onSelect={(s) => setSelected(s === selected ? null : s)} />
          <History resume={resume} />
          <div className="btn-row">
            <button type="button" className="btn btn--primary" onClick={() => setReviewing(true)}>
              Review skills
            </button>
            <Link className="btn btn--secondary" href="/app/resume?new=1">
              Upload a new resume
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

function Retry({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="desk__state" role="alert">
      <Chalk mood="missing" />
      <p>Slate can&apos;t load your resume right now.</p>
      <button type="button" className="btn btn--secondary" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

/** The page's shape while it loads: the paper and the chips, as quiet placeholders. */
function ResumeSkeleton() {
  return (
    <div className="resume" aria-busy="true" aria-label="Loading your resume">
      <div className="paper skel-paper" aria-hidden="true">
        {[62, 44, 0, 78, 0, 36, 70, 84, 58].map((w, i) => (
          <span key={i} className="skel skel--line" style={{ width: `${w}%`, opacity: w ? undefined : 0 }} />
        ))}
      </div>
      <div className="resume__side" aria-hidden="true">
        <span className="skel skel--title" />
        <span className="skel skel--meta" />
        <div className="chips__list">
          {[56, 72, 48, 64].map((w, i) => (
            <span key={i} className="skel skel--chip" style={{ width: w }} />
          ))}
        </div>
      </div>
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
      rows: resume.education.map((e) => [e.degree, e.institute, e.year?.toString() ?? null]),
    },
    { id: "experience-h", title: "Experience", rows: resume.experience.map((e) => [e.title, e.org, months(e.months)]) },
  ].filter((g) => g.rows.length > 0);
  if (groups.length === 0) return null;
  return (
    <>
      {groups.map((g) => (
        <section key={g.id} className="history" aria-labelledby={g.id}>
          <h2 id={g.id} className="chips__h">
            {g.title}
          </h2>
          <ul className="history__list">
            {g.rows.map((row, i) => (
              <li key={i}>
                <span className="history__main">{row[0]}</span>
                <span className="muted"> · {row.slice(1).filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
