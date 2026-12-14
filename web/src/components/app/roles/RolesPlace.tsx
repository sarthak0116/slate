"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";
import { useMe } from "@/lib/me";
import { usePinnedResume } from "@/lib/pinnedResume";
import {
  deadlineLabel,
  fitFill,
  fitLabel,
  freshnessLabel,
  jobsPath,
  noMatchesNote,
  roleCount,
  type Role,
} from "@/lib/roles";
import { shortDate } from "../ContextBar";

/** An answer to one set of words: what the list below is, and which question it answers. */
type Answer =
  | { state: "error"; key: string; message: string }
  | { state: "ready"; key: string; roles: Role[] };

/** Typing settles before the list is asked for again, so a word is one request, not one per letter. */
const SETTLE_MS = 250;

/** The Roles place: the sample listings, each scored against the resume version pinned for the app. */
export function RolesPlace() {
  const me = useMe();
  const pinned = usePinnedResume();
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [asked, setAsked] = useState({ query: "", location: "" }); // the words the list below answers
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [attempt, setAttempt] = useState(0); // "Try again" asks again for the same words

  const token = me.state === "ready" ? me.token : null;
  const versions = pinned.state === "ready" ? pinned.list : [];
  const pinnedId = pinned.state === "ready" ? pinned.pinnedId : null;
  const pinnedVersion = versions.find((v) => v.id === pinnedId);

  useEffect(() => {
    if (query === asked.query && location === asked.location) return;
    const settle = setTimeout(() => setAsked({ query, location }), SETTLE_MS);
    return () => clearTimeout(settle);
  }, [query, location, asked]);

  // The question this page is asking: a new answer is only shown for exactly these words, this resume and try.
  const key = `${asked.query}\u0000${asked.location}\u0000${pinnedId ?? ""}\u0000${attempt}`;
  const shown = answer?.key === key ? answer : null;

  useEffect(() => {
    if (!token) return;
    let live = true;
    apiFetch<Role[]>(jobsPath(asked.query, asked.location, pinnedId), token)
      .then((roles) => {
        if (live) setAnswer({ state: "ready", key, roles });
      })
      .catch((error: unknown) => {
        if (!live) return;
        setAnswer({
          state: "error",
          key,
          message: error instanceof ApiError ? error.message : "Slate can't load roles right now.",
        });
      });
    return () => {
      live = false; // the words changed while this request was out: its answer is for a question nobody asks now
    };
  }, [token, pinnedId, asked, attempt, key]);

  if (me.state === "loading" || pinned.state === "loading") return <RolesSkeleton />;
  if (pinned.state === "error") return <Retry onRetry={pinned.retry} />;

  const filtered = Boolean(asked.query.trim() || asked.location.trim());
  const nothingYet = !asked.query.trim() && !asked.location.trim();
  const clear = () => {
    setQuery("");
    setLocation("");
  };

  return (
    <div className="jobs">
      <header className="jobs__head">
        <h1 className="t-h2">Roles</h1>
        <p className="muted">
          {pinnedVersion
            ? `Slate's sample listings, each scored against v${pinnedVersion.version} (${shortDate(pinnedVersion.createdAt)}).`
            : "Slate's sample listings. A score and the gaps need a resume to compare with."}
        </p>
      </header>

      {!pinnedId && (
        <section className="jobs__need" aria-label="Matching needs a resume">
          <p className="status">
            <i className="dot dot--wait" aria-hidden="true" />
            Waiting for you
          </p>
          <p className="muted">
            Slate compares each role with the skills your resume shows. Until it has read one, the roles below are
            listed without a score.
          </p>
          <Link className="btn btn--primary" href="/app/resume">
            Open Resume
          </Link>
        </section>
      )}

      <form className="jobs__filters" role="search" onSubmit={(event) => event.preventDefault()}>
        <div className="field jobs__field">
          <label htmlFor="jobs-search">Search</label>
          <input
            id="jobs-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Role or skill, e.g. sql"
            autoComplete="off"
          />
        </div>
        <div className="field jobs__field">
          <label htmlFor="jobs-location">Location</label>
          <input
            id="jobs-location"
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            placeholder="City, or Remote"
            autoComplete="off"
          />
        </div>
        {versions.length > 1 && pinned.state === "ready" && (
          <div className="field jobs__field">
            <label htmlFor="jobs-resume">Match against</label>
            <select
              id="jobs-resume"
              className="jobs__pick"
              value={pinnedId ?? ""}
              onChange={(event) => pinned.pin(event.target.value)}
            >
              {versions.map((version) => (
                <option key={version.id} value={version.id}>
                  v{version.version} ({shortDate(version.createdAt)})
                </option>
              ))}
            </select>
          </div>
        )}
        {filtered && (
          <button type="button" className="btn btn--secondary jobs__clear" onClick={clear}>
            Clear
          </button>
        )}
      </form>

      {shown === null && <RolesListSkeleton />}

      {shown?.state === "error" && (
        <div className="jobs__error" role="alert">
          <p>{shown.message}</p>
          <button type="button" className="btn btn--secondary" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}

      {shown?.state === "ready" && shown.roles.length === 0 && (
        <div className="jobs__none">
          <p className="status">
            <i className="dot dot--wait" aria-hidden="true" />
            {nothingYet ? "Nothing listed yet" : "No matches"}
          </p>
          <p className="muted">{noMatchesNote(asked.query, asked.location)}</p>
          <button type="button" className="btn btn--primary" onClick={clear}>
            Clear the filters
          </button>
        </div>
      )}

      {shown?.state === "ready" && shown.roles.length > 0 && (
        <>
          <p className="jobs__count" role="status">
            {roleCount(shown.roles.length)}
          </p>
          <ul className="jobs__list">
            {shown.roles.map((role) => (
              <RoleCard key={role.id} role={role} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** One listing: what it is, how the resume fits it, and how current it is. */
function RoleCard({ role }: { role: Role }) {
  const score = fitLabel(role);
  const deadline = deadlineLabel(role.deadline);
  return (
    <li className="job" data-freshness={role.freshness}>
      <div className="job__head">
        <h2 className="job__title">{role.title}</h2>
        <p className="job__where">
          {role.company} · {role.location}
        </p>
      </div>

      {score !== null && (
        <div className="job__fit">
          <p className="job__stat">{score}</p>
          <div
            className="fit-bar job__bar"
            aria-hidden="true"
            style={{ "--fill": fitFill(role) } as React.CSSProperties}
          >
            <i />
          </div>
          {role.reason && <p className="job__reason">{role.reason}</p>}
          {role.matchedSkills && role.matchedSkills.length > 0 && (
            <div className="job__skills">
              <p className="job__skills-h">On your resume</p>
              <ul className="skills">
                {role.matchedSkills.map((skill) => (
                  <li key={skill} className="skill skill--have">
                    <i aria-hidden="true" />
                    {skill}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {role.missingSkills && role.missingSkills.length > 0 && (
            <div className="job__skills">
              <p className="job__skills-h">Not on it</p>
              <ul className="skills">
                {role.missingSkills.map((skill) => (
                  <li key={skill} className="skill skill--miss">
                    <i aria-hidden="true" />
                    {skill}, missing
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="job__foot">
        <span className="job__fresh">{freshnessLabel(role.freshness)}</span>
        {deadline && <span className="job__deadline">Closes {deadline}</span>}
        <a className="btn btn--secondary job__open" href={role.url} target="_blank" rel="noopener noreferrer">
          Open listing
        </a>
      </div>
    </li>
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

/** The place's shape while it loads: the words, then the search row and two cards as quiet placeholders. */
function RolesSkeleton() {
  return (
    <div className="jobs" aria-busy="true" aria-label="Loading roles">
      <div className="jobs__head" aria-hidden="true">
        <span className="skel skel--title" />
        <span className="skel skel--meta" />
      </div>
      <RolesListSkeleton />
    </div>
  );
}

function RolesListSkeleton() {
  return (
    <div className="jobs__list" aria-busy="true" aria-label="Loading roles">
      {[0, 1].map((i) => (
        <div className="job job--skel" key={i} aria-hidden="true">
          <span className="skel skel--line" style={{ width: "38%" }} />
          <span className="skel skel--meta" />
          <span className="skel skel--line" style={{ width: "84%" }} />
          <span className="skel skel--chip" style={{ width: "180px" }} />
        </div>
      ))}
    </div>
  );
}
