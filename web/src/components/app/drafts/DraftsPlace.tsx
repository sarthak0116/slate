"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";
import { latestVersions, rootOf, type DraftDto } from "@/lib/drafts";
import { useMe } from "@/lib/me";
import { usePinnedResume } from "@/lib/pinnedResume";
import { sourceLines } from "@/lib/resume";
import { Scribble } from "../Chalked";
import { Scanner } from "../resume/Scanner";
import { Blank } from "../Sheet";
import { Slate } from "../Slate";
import { Trouble } from "../Trouble";
import { DraftEditor } from "./DraftEditor";

type Drafts = { userId: string; list: DraftDto[]; loaded: boolean } | { userId: string; failed: true };

/** Every version of every draft. A version just made or approved is put in at once, and stays through a late answer. */
function useDrafts(userId: string | null, token: string | null) {
  const [held, setHeld] = useState<Drafts | null>(null);
  const [attempt, setAttempt] = useState(0);
  const mine = held?.userId === userId ? held : null; // never another person's
  const merge = useCallback((forUser: string, list: DraftDto[], loaded: boolean) => {
    setHeld((was) => {
      const before = was?.userId === forUser && "list" in was ? was : null;
      const [over, under] = loaded ? [before?.list ?? [], list] : [list, before?.list ?? []];
      const ids = new Set(over.map((d) => d.id));
      return { userId: forUser, list: [...over, ...under.filter((d) => !ids.has(d.id))], loaded: loaded || !!before?.loaded };
    });
  }, []);
  useEffect(() => {
    if (!userId || !token) return;
    let live = true;
    apiFetch<DraftDto[]>("/v1/drafts", token).then(
      (list) => live && merge(userId, list, true),
      // The sign-in is renewed while a draft is open, which asks again: what is loaded stays if that fails.
      () => live && setHeld((was) => (was?.userId === userId && "list" in was && was.loaded ? was : { userId, failed: true })),
    );
    return () => {
      live = false;
    };
  }, [userId, token, attempt, merge]);
  return {
    list: mine && "list" in mine && mine.loaded ? mine.list : null,
    failed: !!mine && "failed" in mine,
    put: useCallback((d: DraftDto) => userId && merge(userId, [d], false), [userId, merge]),
    retry: () => {
      setHeld(null);
      setAttempt((n) => n + 1);
    },
  };
}

/** The Drafts place: a new draft (`?job=` or `?target=`), one version (`?id=`), or the newest draft. The others are tabs. */
export function DraftsPlace() {
  const me = useMe();
  const pinned = usePinnedResume();
  const params = useSearchParams();
  const router = useRouter();
  const ready = pinned.state === "ready" ? pinned : null;
  const drafts = useDrafts(ready?.userId ?? null, ready?.token ?? null);

  if (me.state !== "ready" || pinned.state === "loading") return <DraftsSkeleton />;
  if (pinned.state === "error") return <Trouble onRetry={pinned.retry}>Slate can&apos;t load your resumes right now.</Trouble>;

  const open = (draft: DraftDto) => {
    drafts.put(draft);
    router.replace(`/app/drafts?id=${draft.id}`, { scroll: false });
  };
  const id = params.get("id");
  const jobId = params.get("job");
  const targetId = params.get("target");

  if (jobId || targetId) {
    if (!pinned.pinnedId) return <NoDrafts title="A draft needs your resume" text="It is your resume rearranged for one job, so Slate needs your resume first." href="/app/resume" go="Add your resume" waiting />;
    const resume = pinned.cache.get(pinned.userId, pinned.pinnedId);
    return (
      <StartDraft
        token={pinned.token}
        resumeId={pinned.pinnedId}
        lines={resume ? sourceLines(resume.sourceText) : null}
        context={jobId ? { jobId } : { targetId: targetId! }}
        onMade={open}
      />
    );
  }
  if (drafts.failed) return <Trouble onRetry={drafts.retry}>Slate can&apos;t load your drafts right now.</Trouble>;
  if (!drafts.list) return <DraftsSkeleton />;
  if (drafts.list.length === 0) {
    return (
      <NoDrafts
        title="No drafts yet"
        text="Open a role and press “Draft my resume”. Slate puts the skills that job asks for first, without adding a word you didn’t write."
        href="/app/roles"
        go="Go to Roles"
      />
    );
  }
  const tabs = latestVersions(drafts.list);
  const draft = id ? drafts.list.find((d) => d.id === id) : tabs[0];
  if (!draft) {
    return (
      <Slate
        mood="missing"
        role="alert"
        className="slab--half"
        say={
          <>
            <h1>Slate can&apos;t open this draft</h1>
            <p className="slab__lead">It may belong to another account.</p>
            <Link className="sl-btn sl-btn--big" href="/app/drafts">Your drafts</Link>
          </>
        }
      />
    );
  }
  return (
    <DraftEditor
      key={`${pinned.userId}:${rootOf(draft, drafts.list)}`}
      draft={draft}
      before={drafts.list.find((d) => d.id === draft.parentId) ?? null}
      tabs={tabs}
      tab={tabs.find((t) => rootOf(t, drafts.list!) === rootOf(draft, drafts.list!))?.id ?? draft.id}
      token={pinned.token}
      guest={me.me.isAnonymous}
      fetchResume={pinned.fetchResume}
      onChanged={open}
    />
  );
}

function StartDraft({ token, resumeId, lines, context, onMade }: {
  token: string;
  resumeId: string;
  lines: string[] | null;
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
      <Slate
        mood="missing"
        className="slab--half"
        say={
          <>
            <h1>That draft wasn&apos;t made</h1>
            <p className="slab__lead" role="alert">{failed}</p>
            <div className="slab__row">
              <Link className="sl-btn" href="/app/roles">Back to Roles</Link>
              <Link className="sl-btn sl-btn--line" href="/app/drafts">Your drafts</Link>
            </div>
          </>
        }
      />
    );
  }
  return (
    <div className="drafts">
      <Scanner lines={lines} />
      <Slate
        className="slab--fixed"
        mood="reading"
        write="making"
        say={
          <>
            <h1 className="h1--mid">Rearranging your resume</h1>
            <p className="slab__lead" role="status">The skills this job asks for go first. Every word stays yours.</p>
            <Scribble />
          </>
        }
      />
    </div>
  );
}

/** Nothing to show yet: what a draft is, and where it starts. */
function NoDrafts({ title, text, href, go, waiting = false }: { title: string; text: string; href: string; go: string; waiting?: boolean }) {
  return (
    <div className="home">
      <Slate
        mood={waiting ? "waiting" : "idle"}
        write="none"
        say={
          <>
            <h1>{title}</h1>
            <p className="slab__lead">{text}</p>
            <Link className="sl-btn sl-btn--big" href={href}>{go}</Link>
          </>
        }
      />
      <div className="paper paper--bare" aria-hidden="true"><Blank /></div>
    </div>
  );
}

function DraftsSkeleton() {
  return (
    <div className="drafts" aria-busy="true" aria-label="Loading">
      <div className="paper" aria-hidden="true"><Blank /></div>
      <Slate className="slab--fixed" mood="reading" write="loading" say={<Scribble />} />
    </div>
  );
}
