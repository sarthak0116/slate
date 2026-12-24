"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useMe } from "@/lib/me";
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
import { Marked } from "../../Marks";
import { Scribble } from "../Chalked";
import { Blank } from "../Sheet";
import { Slate } from "../Slate";
import { Trouble } from "../Trouble";
import { PasteBoard } from "./PasteBoard";
import { PlanSheet } from "./PlanSheet";
import { RoleBoard } from "./RoleBoard";
import { RoleRow } from "./RoleRow";
import { RolesBoard } from "./RolesBoard";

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

/** The Roles place: real entry-level and intern listings and the person's own jobs, best fit first. The one opened is told in
 *  full on the slate beside the list; on a phone the slate takes the list's place. */
export function RolesPlace() {
  const me = useMe();
  const pinned = usePinnedResume();
  const [queryInput, setQueryInput] = useState("");
  const [locationInput, setLocationInput] = useState("");
  const query = useDebounced(queryInput.trim(), SEARCH_DELAY_MS);
  const location = useDebounced(locationInput.trim(), SEARCH_DELAY_MS);
  const roles = useRoles(query, location);
  const [picked, setFilter] = useState<Filter | null>(null);
  const [sort, setSort] = useState<Sort>("fit");
  const [openId, setOpenId] = useState<string | null>(null);
  const [closedId, setClosedId] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [plans] = useState(planTicket); // a closed or replaced sheet ignores its late answer
  const [now] = useState(() => new Date());

  const loadedCards = roles.state === "ready" ? roles.cards : null;
  const cards = useMemo(() => loadedCards ?? [], [loadedCards]);
  const hasResume = roles.state === "ready" && roles.resumeId !== null;
  const counts = useMemo(() => filterCounts(cards, now), [cards, now]);
  // Until a filter is picked it is what they told Slate they hope for, if there is any of it.
  const goal = me.state === "ready" ? me.me.goal : null;
  const filter = picked ?? (goal && goal !== "any" && counts[goal] > 0 ? goal : "all");
  const effectiveSort: Sort = hasResume ? sort : sort === "fit" ? "newest" : sort;
  const inView = useMemo(
    () => sortCards(applyFilter(cards, filter, now), effectiveSort),
    [cards, filter, now, effectiveSort],
  );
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

  // In one column the slate takes the place of the list, from the top of the page.
  const telling = openId !== null || pasting;
  useEffect(() => {
    if (telling && matchMedia("(max-width: 980px)").matches) scrollTo(0, 0);
  }, [telling, openId]);

  if (roles.state === "loading") return <RolesSkeleton />;
  if (roles.state === "error") return <Trouble onRetry={roles.retry}>Slate can&apos;t load roles right now.</Trouble>;

  const open = openId ? cards.find((c) => c.id === openId) : undefined;
  /** Puts a role on the slate, or wipes it (null). */
  const show = (id: string | null) => {
    setPasting(false);
    setClosedId(id === null ? openId : null);
    setOpenId(id);
  };
  const added = async (targetId: string) => {
    await roles.reload();
    setFilter("all");
    show(targetId);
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
    <div className="jobs" data-telling={open || pasting ? "" : undefined}>
      <div className="roles__list">
        <header className="roles__head">
          <h1>Roles</h1>
          <button type="button" className="sl-btn sl-btn--ink" onClick={() => setPasting(true)}>Check a job you found</button>
          <p>
            {listingCount} entry-level and intern {listingCount === 1 ? "role" : "roles"} in India
            {hasResume ? ", matched against your pinned resume." : "."}
          </p>
        </header>

        <div className="roles__search" role="search">
          <input className="input" aria-label="Role, skill or company" placeholder="Role, skill or company" value={queryInput} onChange={(e) => setQueryInput(e.target.value)} />
          <input className="input" aria-label="City" placeholder="Anywhere in India" value={locationInput} onChange={(e) => setLocationInput(e.target.value)} />
          <select className="input" aria-label="Sort" value={effectiveSort} onChange={(e) => setSort(e.target.value as Sort)}>
            {hasResume && <option value="fit">Best fit first</option>}
            <option value="newest">Newest first</option>
            <option value="deadline">Closing first</option>
          </select>
        </div>

        <div className="roles__show" role="group" aria-label="Show">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => {
                  setFilter(f.id);
                  setShown(PAGE);
                }}
              >
                {filter === f.id ? <Marked by="under">{f.label}</Marked> : f.label} <span>{counts[f.id]}</span>
              </button>
            ))}
        </div>

        {/* A new filter or order deals the rows out again. */}
        <div className="roles__rows" key={`${filter}:${effectiveSort}`} aria-busy={roles.searching}>
          {visible.map((card, i) => (
            <RoleRow key={card.id} card={card} now={now} i={i % PAGE} open={openId === card.id} focus={closedId === card.id} onOpen={() => show(openId === card.id ? null : card.id)} />
          ))}
        </div>

        {inView.length === 0 && !roles.searching && <Empty cards={cards} query={query} location={location} />}
        {inView.length > shown && (
          <button type="button" className="sl-btn sl-btn--ink" onClick={() => setShown((n) => n + PAGE)}>
            Show more ({inView.length - shown} left)
          </button>
        )}

        <footer className="roles__foot">
          <p>
            Jobs by <a href="https://www.adzuna.in" target="_blank" rel="noopener noreferrer">Adzuna</a>.
          </p>
          <p>Listings from company career pages are fetched from their public job boards.</p>
        </footer>
      </div>

      {pasting ? (
        <PasteBoard token={roles.token} onAdded={added} onClose={() => setPasting(false)} />
      ) : open ? (
        <RoleBoard key={open.id} card={open} token={roles.token} resumeId={roles.resumeId} view={view} now={now} onClose={() => show(null)} onAdded={added} />
      ) : (
        <RolesBoard cards={inView} hasResume={hasResume} onPlan={openPlan} />
      )}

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
  if (cards.length === 0 && !query && !location) return <p className="roles__empty">Listings are refreshing. Check back soon.</p>;
  return (
    <p className="roles__empty">
      No roles match. {location ? "Try clearing the city, or " : "Try "}a broader word like &ldquo;analyst&rdquo; or &ldquo;developer&rdquo;.
    </p>
  );
}

function RolesSkeleton() {
  return (
    <div className="jobs" aria-busy="true" aria-label="Loading roles">
      <div className="roles__list" aria-hidden="true"><Blank /></div>
      <Slate className="slab--fixed" mood="reading" write="loading" say={<Scribble />} />
    </div>
  );
}
