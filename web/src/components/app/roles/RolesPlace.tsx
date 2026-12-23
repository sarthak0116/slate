"use client";

import Link from "next/link";
import { startTransition, useDeferredValue, useEffect, useMemo, useRef, useState, ViewTransition } from "react";
import { shrinkOut } from "@/lib/grow";
import { usePinnedResume } from "@/lib/pinnedResume";
import {
  FILTERS,
  applyFilter,
  filterCounts,
  planTicket,
  sortCards,
  type Filter,
  type MilestoneDto,
  type RoleCard,
  type Sort,
} from "@/lib/roles";
import { roadmap, useRoles } from "@/lib/useRoles";
import { Chalk } from "../../Chalk";
import { GapStrip } from "./GapStrip";
import { PasteTile } from "./PasteTile";
import { PlanSheet } from "./PlanSheet";
import { ClosedCard, OpenCard } from "./RoleCardView";

const SEARCH_DELAY_MS = 350;
const PLAN_TITLE: Record<Filter, string> = {
  all: "these roles",
  yours: "your jobs",
  intern: "these internships",
  entry: "these entry roles",
  remote: "these remote roles",
  closing: "roles closing this week",
};
const PAGE = 30;

function useDebounced(value: string, ms: number): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}

type Sheet = { state: "loading" | "ready" | "error"; milestones: MilestoneDto[]; title: string; trigger: Element } | null;

/** The Roles place: real entry-level and intern listings and the person's own jobs, as one grid. */
export function RolesPlace() {
  const pinned = usePinnedResume();
  const [queryInput, setQueryInput] = useState("");
  const [locationInput, setLocationInput] = useState("");
  const query = useDebounced(queryInput.trim(), SEARCH_DELAY_MS);
  const location = useDebounced(locationInput.trim(), SEARCH_DELAY_MS);
  const roles = useRoles(query, location);
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("fit");
  const [openId, setOpenId] = useState<string | null>(null);
  const [closedId, setClosedId] = useState<string | null>(null);
  // The cards that just opened or closed grow by themselves; the others slide to make room (a view transition).
  const [growing, setGrowing] = useState<(string | null)[]>([]);
  const [from, setFrom] = useState<DOMRect | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(PAGE);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [plans] = useState(planTicket); // a closed or replaced sheet ignores its late answer
  const [now] = useState(() => new Date());

  const loadedCards = roles.state === "ready" ? roles.cards : null;
  const cards = useMemo(() => loadedCards ?? [], [loadedCards]);
  const hasResume = roles.state === "ready" && roles.resumeId !== null;
  const effectiveSort: Sort = hasResume ? sort : sort === "fit" ? "newest" : sort;
  const inView = useMemo(
    () => sortCards(applyFilter(cards, filter, now), effectiveSort),
    [cards, filter, now, effectiveSort],
  );
  const counts = useMemo(() => filterCounts(cards, now), [cards, now]);
  // The open card always shows: a job just added may rank beyond the first page.
  const page = useMemo(() => {
    const first = inView.slice(0, shown);
    const open = openId ? inView.find((c) => c.id === openId) : undefined;
    return open && !first.includes(open) ? [open, ...first] : first;
  }, [inView, shown, openId]);
  const visible = useDeferredValue(page);
  const view = useMemo(
    () => ({
      jobIds: inView.filter((c) => c.kind === "listing").map((c) => c.id),
      targetIds: inView.filter((c) => c.kind === "pasted").map((c) => c.id),
    }),
    [inView],
  );

  if (roles.state === "loading") return <RolesSkeleton />;
  if (roles.state === "error") {
    return (
      <div className="desk__state" role="alert">
        <Chalk mood="missing" />
        <p>Can&apos;t load roles right now.</p>
        <button type="button" className="btn btn--secondary" onClick={roles.retry}>
          Try again
        </button>
      </div>
    );
  }

  const openCard = () => grid.current?.querySelector<HTMLElement>(".role--open") ?? null;
  /** Opens a card out of `trigger`, or closes the open one (null). An open card first shrinks back where it came from. */
  const toggle = async (id: string | null, trigger?: Element | null) => {
    if (id === openId) return;
    const open = openCard();
    if (open && !(await shrinkOut(open))) return; // pressed again meanwhile: the later press goes on
    const rect = trigger?.getBoundingClientRect() ?? null;
    startTransition(() => {
      setGrowing([openId, id]);
      setFrom(rect);
      setClosedId(id === null ? openId : null);
      setOpenId(id);
    });
  };
  const added = async (targetId: string) => {
    await roles.reload();
    setFilter("all");
    await toggle(targetId, openCard() ?? grid.current?.querySelector(".addjob"));
  };
  const openPlan = async (trigger: Element) => {
    if (!roles.resumeId) return;
    const title = PLAN_TITLE[filter];
    const ticket = plans.next();
    setSheet({ state: "loading", milestones: [], title, trigger });
    try {
      const r = await roadmap(roles.token, {
        resumeId: roles.resumeId,
        jobIds: view.jobIds.slice(0, 500),
        targetIds: view.targetIds.slice(0, 50),
      });
      if (plans.isCurrent(ticket)) setSheet({ state: "ready", milestones: r.milestones, title, trigger });
    } catch {
      if (plans.isCurrent(ticket)) setSheet({ state: "error", milestones: [], title, trigger });
    }
  };
  const listingCount = cards.filter((c) => c.kind === "listing").length;

  return (
    <div className="roleboard">
      <header className="roles__head perch">
        <div>
        <h1 className="t-h2">Roles</h1>
        <p className="muted">
          {listingCount} entry-level and intern {listingCount === 1 ? "role" : "roles"} in India
          {hasResume ? " · matched against your pinned resume" : ""}
        </p>
        {!hasResume && (
          <p className="roles__hint">
            <Link href="/app/resume">Add your resume</Link> to see how well you fit each role.
          </p>
        )}
        </div>
        {/* While a card is open, Chalk is in it. */}
        {!openId && <Chalk mood={inView.length === 0 ? "missing" : "idle"} />}
      </header>

      <div className="roles__search" role="search">
        <label className="sr-only" htmlFor="roles-q">
          Role, skill or company
        </label>
        <input
          id="roles-q"
          className="roles__input"
          placeholder="Role, skill or company"
          value={queryInput}
          onChange={(e) => setQueryInput(e.target.value)}
        />
        <label className="sr-only" htmlFor="roles-city">
          City
        </label>
        <input
          id="roles-city"
          className="roles__input roles__input--city"
          placeholder="Anywhere in India"
          value={locationInput}
          onChange={(e) => setLocationInput(e.target.value)}
        />
      </div>

      <div className="roles__filters">
        <div className="roles__chips" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              className="chip"
              aria-pressed={filter === f.id}
              onClick={() => {
                setFilter(f.id);
                setGrowing([]);
                setShown(PAGE);
              }}
            >
              {f.label} {counts[f.id]}
            </button>
          ))}
        </div>
        <label className="roles__sort">
          <span className="sr-only">Sort</span>
          <select
            value={effectiveSort}
            onChange={(e) => {
              setSort(e.target.value as Sort);
              setGrowing([]);
            }}
          >
            {hasResume && <option value="fit">Best fit</option>}
            <option value="newest">Newest</option>
            <option value="deadline">Deadline</option>
          </select>
        </label>
      </div>

      {hasResume && <GapStrip cards={inView} onPlan={openPlan} />}

      <div className="roles__grid" ref={grid}>
        <PasteTile token={roles.token} onAdded={added} />
        {visible.map((card) => (
          <ViewTransition key={card.id} name={`role-${card.id}`} update={growing.includes(card.id) ? "none" : "role-slide"} default="none">
            {openId === card.id ? (
              <OpenCard
                card={card}
                token={roles.token}
                resumeId={roles.resumeId}
                view={view}
                now={now}
                from={from}
                onClose={() => toggle(null)}
                onAdded={added}
              />
            ) : (
              <ClosedCard card={card} now={now} focus={closedId === card.id} onOpen={(el) => toggle(card.id, el)} />
            )}
          </ViewTransition>
        ))}
      </div>

      {inView.length === 0 && <Empty cards={cards} query={query} location={location} />}
      {inView.length > shown && (
        <button type="button" className="btn btn--secondary roles__more" onClick={() => setShown((n) => n + PAGE)}>
          Show more ({inView.length - shown} left)
        </button>
      )}

      <footer className="roles__foot">
        <p>
          Jobs by{" "}
          <a href="https://www.adzuna.in" target="_blank" rel="noopener noreferrer">
            Adzuna
          </a>
          .
        </p>
        <p>Listings from company career pages are fetched from their public job boards.</p>
      </footer>

      {sheet && pinned.state === "ready" && (
        <PlanSheet
          title={sheet.title}
          milestones={sheet.milestones}
          state={sheet.state}
          trigger={sheet.trigger}
          onClose={() => {
            plans.cancel();
            setSheet(null);
          }}
        />
      )}
    </div>
  );
}

function Empty({ cards, query, location }: { cards: RoleCard[]; query: string; location: string }) {
  if (cards.length === 0 && !query && !location) {
    return <p className="roles__empty muted">Listings are refreshing. Check back soon.</p>;
  }
  return (
    <p className="roles__empty muted">
      No roles match. {location ? "Try clearing the city, or " : "Try "}a broader word like &ldquo;analyst&rdquo; or &ldquo;developer&rdquo;.
    </p>
  );
}

function RolesSkeleton() {
  return (
    <div className="roleboard" aria-busy="true" aria-label="Loading roles">
      <div className="roles__head" aria-hidden="true">
        <span className="skel skel--title" />
        <span className="skel skel--meta" />
      </div>
      <div className="roles__grid" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="role role--skel">
            <span className="skel skel--line" style={{ width: "70%" }} />
            <span className="skel skel--line" style={{ width: "45%" }} />
            <span className="skel skel--chip" style={{ width: 120 }} />
          </div>
        ))}
      </div>
    </div>
  );
}
