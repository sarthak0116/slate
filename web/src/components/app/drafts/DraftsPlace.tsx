"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";
import { latestVersions, STATUS_LABEL, type DraftDto } from "@/lib/drafts";
import { useMe } from "@/lib/me";
import { usePinnedResume } from "@/lib/pinnedResume";
import { shortDate } from "../ContextBar";
import { Chalk } from "../../Chalk";
import { DraftEditor } from "./DraftEditor";

/** The Drafts place: a new draft (`?job=` or `?target=`), one draft (`?id=`), or the list of drafts. */
export function DraftsPlace() {
  const me = useMe();
  const pinned = usePinnedResume();
  const params = useSearchParams();
  const router = useRouter();
  // A draft the page already holds (just made or just edited), so opening it needs no second request.
  const [held, setHeld] = useState<DraftDto | null>(null);

  if (me.state !== "ready" || pinned.state === "loading") return <DraftsSkeleton />;
  if (pinned.state === "error") {
    return (
      <div className="desk__state" role="alert">
        <Chalk mood="missing" />
        <p>Slate can&apos;t load your resumes right now.</p>
        <button type="button" className="btn btn--secondary" onClick={pinned.retry}>
          Try again
        </button>
      </div>
    );
  }

  const open = (draft: DraftDto) => {
    setHeld(draft);
    router.replace(`/app/drafts?id=${draft.id}`);
  };
  const id = params.get("id");
  const jobId = params.get("job");
  const targetId = params.get("target");

  if (jobId || targetId) {
    if (!pinned.pinnedId) return <NeedsResume />;
    return (
      <StartDraft
        token={pinned.token}
        resumeId={pinned.pinnedId}
        context={jobId ? { jobId } : { targetId: targetId! }}
        onMade={open}
      />
    );
  }
  if (id) {
    return (
      <DraftEditor
        key={`${pinned.userId}:${id}`}
        id={id}
        token={pinned.token}
        guest={me.me.isAnonymous}
        initial={held?.id === id ? held : null}
        fetchResume={pinned.fetchResume}
        onChanged={open}
      />
    );
  }
  return <DraftList key={pinned.userId} token={pinned.token} />;
}

function StartDraft({
  token,
  resumeId,
  context,
  onMade,
}: {
  token: string;
  resumeId: string;
  context: { jobId: string } | { targetId: string };
  onMade: (draft: DraftDto) => void;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // one draft per visit, even when effects run twice
    started.current = true;
    apiFetch<DraftDto>("/v1/drafts", token, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ resumeId, mode: "rearranged", ...context }),
    }).then(onMade, (e) => setFailed(e instanceof ApiError ? e.message : "Slate couldn't make this draft."));
  }, [token, resumeId, context, onMade]);

  if (failed) {
    return (
      <div className="desk__state" role="alert">
        <Chalk mood="missing" />
        <p>{failed}</p>
        <div className="btn-row">
          <Link className="btn btn--secondary" href="/app/roles">
            Back to Roles
          </Link>
          <Link className="btn btn--secondary" href="/app/drafts">
            Your drafts
          </Link>
        </div>
      </div>
    );
  }
  return (
    <div className="desk__state" role="status">
      <Chalk mood="reading" className="chalk--lg" />
      <p className="status">
        <i className="dot dot--ink" aria-hidden="true" />
        Rearranging your resume for this job…
      </p>
    </div>
  );
}

function DraftList({ token }: { token: string }) {
  const [drafts, setDrafts] = useState<DraftDto[] | null | "failed">(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    apiFetch<DraftDto[]>("/v1/drafts", token).then(
      (list) => live && setDrafts(latestVersions(list)),
      () => live && setDrafts("failed"),
    );
    return () => {
      live = false;
    };
  }, [token, attempt]);

  if (drafts === null) return <DraftsSkeleton />;
  if (drafts === "failed") {
    return (
      <div className="desk__state" role="alert">
        <Chalk mood="missing" />
        <p>Slate can&apos;t load your drafts right now.</p>
        <button
          type="button"
          className="btn btn--secondary"
          onClick={() => {
            setDrafts(null);
            setAttempt((n) => n + 1);
          }}
        >
          Try again
        </button>
      </div>
    );
  }
  if (drafts.length === 0) {
    return (
      <div className="place">
        <div className="place__words">
          <h1 className="t-h2">Drafts</h1>
          <p className="place__text">
            Open a role in Roles and press &ldquo;Draft my resume&rdquo;. Slate rearranges your own resume so the skills
            that job asks for come first, without adding a word you didn&apos;t write.
          </p>
          <Link className="btn btn--primary" href="/app/roles">
            Go to Roles
          </Link>
        </div>
        <Chalk mood="idle" className="chalk--lg" />
      </div>
    );
  }
  return (
    <div className="drafts-list">
      <div className="perch">
        <h1 className="t-h2">Drafts</h1>
        <Chalk mood={drafts.every((d) => d.status === "approved") ? "backed" : "idle"} />
      </div>
      <ul className="drafts-list__rows">
        {drafts.map((d) => (
          <li key={d.id}>
            <Link className="drafts-list__row" href={`/app/drafts?id=${d.id}`}>
              <span className="drafts-list__title">
                {d.forTitle}
                <span className="muted">{d.forOrganization ? `, ${d.forOrganization}` : ""}</span>
              </span>
              <span className="status">
                <i className={`dot ${d.status === "approved" ? "dot--proved" : "dot--wait"}`} aria-hidden="true" />
                {STATUS_LABEL[d.status]} · {shortDate(d.createdAt)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function NeedsResume() {
  return (
    <div className="place">
      <div className="place__words">
        <h1 className="t-h2">Drafts</h1>
        <p className="place__text">A draft is your resume rearranged for one job, so Slate needs your resume first.</p>
        <Link className="btn btn--primary" href="/app/resume">
          Add your resume
        </Link>
      </div>
      <Chalk mood="waiting" className="chalk--lg" />
    </div>
  );
}

function DraftsSkeleton() {
  return (
    <div className="draft" aria-busy="true" aria-label="Loading">
      <div className="draft__paper skel-paper">
        <span className="skel skel--title" />
        <span className="skel skel--meta" />
        <span className="skel skel--line" />
        <span className="skel skel--line" />
      </div>
    </div>
  );
}
