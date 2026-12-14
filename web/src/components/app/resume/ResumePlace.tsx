"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useMe } from "@/lib/me";
import { usePinnedResume } from "@/lib/pinnedResume";
import { nextVersion, sourceLines, type Resume, type ResumeListItem } from "@/lib/resume";
import { shortDate } from "../ContextBar";
import { NewResume } from "./NewResume";
import { Paper } from "./Paper";
import { Review } from "./Review";
import { SkillChips } from "./SkillChips";

/** The Resume place: the form when there is nothing to show (or a new one was asked for), else the pinned version. */
export function ResumePlace() {
  const me = useMe();
  const pinned = usePinnedResume();
  const router = useRouter();
  const asksNew = useSearchParams().get("new") === "1";
  // The version a create or review just returned: shown at once instead of fetched again.
  const [latest, setLatest] = useState<Resume | null>(null);

  if (pinned.state === "loading" || me.state !== "ready") return <p className="desk__state muted">Loading your resume…</p>;
  if (pinned.state === "error") return <Retry onRetry={pinned.retry} />;

  // The form keeps saying "Reading…" until the new version is in the list and pinned.
  const created = async (resume: Resume) => {
    setLatest(resume);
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
      initial={latest?.id === pinned.pinnedId ? latest : null}
      list={pinned.list}
      token={pinned.token}
      onReviewed={(saved) => {
        setLatest(saved);
        return pinned.refresh(saved.id);
      }}
    />
  );
}

/** One version, fetched for exactly this person and id (the parent remounts it when either changes). */
function ResumeView({
  resumeId,
  initial,
  list,
  token,
  onReviewed,
}: {
  resumeId: string;
  initial: Resume | null;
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
    if (resume?.id === resumeId) return; // already have it (a create or review returned it)
    let live = true; // an answer that lands after this view moved on is dropped
    apiFetch<Resume>(`/v1/resumes/${resumeId}`, token).then(
      (r) => live && setResume(r),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
    // The token refreshes about hourly for the same person; a new token alone is no reason to fetch again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeId, attempt]);

  if (failed)
    return (
      <Retry
        onRetry={() => {
          setFailed(false);
          setAttempt((n) => n + 1);
        }}
      />
    );
  if (!resume) return <p className="desk__state muted">Loading your resume…</p>;

  const lines = sourceLines(resume.sourceText);
  const lineSet = (items: { line: number | null }[]) =>
    new Set(items.flatMap((s) => (s.line !== null && s.line < lines.length ? [s.line] : [])));
  const pick = [...resume.skills, ...resume.uncertainSkills].find((s) => s.skill === selected);

  return (
    <div className="resume">
      <Paper
        lines={lines}
        proved={lineSet(resume.skills)}
        uncertain={lineSet(resume.uncertainSkills)}
        selectedLine={pick?.line ?? null}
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
        <div className="resume__side">
          <h1 className="t-h2">{resume.name ?? "Your resume"}</h1>
          <p className="muted">
            v{resume.version} · {resume.skills.length} {resume.skills.length === 1 ? "skill" : "skills"} ·{" "}
            {shortDate(resume.createdAt)}
          </p>
          <SkillChips resume={resume} lines={lines} selected={selected} onSelect={(s) => setSelected(s === selected ? null : s)} />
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
      <p>Slate can&apos;t load your resume right now.</p>
      <button type="button" className="btn btn--secondary" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}
