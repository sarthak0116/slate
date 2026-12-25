"use client";

import { useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { useMe } from "@/lib/me";
import { usePinnedResume } from "@/lib/pinnedResume";
import {
  FILTERS,
  applyFilter,
  filterCounts,
  isWhole,
  mostMissing,
  planTicket,
  sortCards,
  withSkill,
  type Filter,
  type MilestoneDto,
  type RoleCard,
  type Sort,
} from "@/lib/roles";
import { skillName } from "@/lib/resume";
import { look, useFound } from "@/lib/seen";
import { roadmap, useRoles } from "@/lib/useRoles";
import { Marked } from "../../Marks";
import { Scribble } from "../Chalked";
import { Blank } from "../Sheet";
import { Slate } from "../Slate";
import { Trouble } from "../Trouble";
import { PasteBoard } from "./PasteBoard";
import { PlanSheet } from "./PlanSheet";
import { RoleBoard } from "./RoleBoard";
import { RoleRows } from "./RoleRows";
import { RolesBoard } from "./RolesBoard";

const SEARCH_DELAY_MS = 350;
const PLAN_TITLE: Record<Filter, string> = {
  all: "these roles",
  new: "these new roles",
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
  const params = useSearchParams();
  const [queryInput, setQueryInput] = useState("");
  const [locationInput, setLocationInput] = useState("");
  const query = useDebounced(queryInput.trim(), SEARCH_DELAY_MS);
  const location = useDebounced(locationInput.trim(), SEARCH_DELAY_MS);
  const roles = useRoles(query, location);
  const [pick, setPick] = useState<{ sent: string | null; filter: Filter } | null>(null);
  const [sort, setSort] = useState<Sort>("fit");
  const [openId, setOpenId] = useState<string | null>(null);
  const [closedId, setClosedId] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [trying, setTrying] = useState<string | null>(null); // a missing skill, to see the roles with it
  const [sheet, setSheet] = useState<Sheet>(null);
  const [plans] = useState(planTicket); // a closed or replaced sheet ignores its late answer
  const [now] = useState(() => new Date());

  const loadedCards = roles.state === "ready" ? roles.cards : null;
  // Without a search, every role there is is in front of them: what was not there the last time is new.
  const userId = roles.state === "ready" ? roles.userId : null;
  const searching = roles.state !== "ready" || roles.searching || query !== "" || location !== "";
  useLayoutEffect(() => {
    if (userId && loadedCards && !searching) look(userId, loadedCards);
  }, [userId, loadedCards, searching]);
  const found = useFound(userId);
  const cards = useMemo(() => (loadedCards ?? []).map((c) => (found.has(c.id) ? { ...c, isNew: true as const } : c)), [loadedCards, found]);
  const hasResume = roles.state === "ready" && roles.resumeId !== null;
  const counts = useMemo(() => filterCounts(cards, now), [cards, now]);
  // Until a filter is picked: the new ones, when Home sent them here for those, or what they told Slate they hope for. Being
  // sent here again counts from the start: the place is kept as it was left.
  const sent = params.get("show");
  const setFilter = (filter: Filter) => setPick({ sent, filter });
  const goal = me.state === "ready" ? me.me.goal : null;
  const start: Filter[] = [...(sent === "new" ? ["new" as const] : []), ...(goal && goal !== "any" ? [goal] : [])];
  const filter = (pick?.sent === sent ? pick.filter : null) ?? start.find((f) => counts[f] > 0) ?? "all";
  const effectiveSort: Sort = hasResume ? sort : sort === "fit" ? "newest" : sort;
  const asTheyAre = useMemo(
    () => sortCards(applyFilter(cards, filter, now), effectiveSort),
    [cards, filter, now, effectiveSort],
  );
  const gaps = useMemo(() => (hasResume ? mostMissing(asTheyAre, 5) : []), [asTheyAre, hasResume]);
  const tried = gaps.some((g) => g.skill === trying) ? trying : null; // another search may not ask for it
  const inView = useMemo(() => (tried ? withSkill(asTheyAre, tried) : asTheyAre), [asTheyAre, tried]);
  const more = inView.filter(isWhole).length - asTheyAre.filter(isWhole).length;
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

  // Sent here for one role, it is told at once. The address then forgets it, so that being sent for it again tells it again.
  const asked = params.get("role");
  const [answered, setAnswered] = useState<string | null>(null);
  if (asked !== answered) {
    setAnswered(asked);
    if (asked) {
      setPasting(false);
      setOpenId(asked);
    }
  }
  useEffect(() => {
    if (asked) history.replaceState(null, "", window.location.pathname);
  }, [asked]);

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
            {FILTERS.filter((f) => f.id !== "new" || counts.new > 0).map((f) => (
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

        {gaps.length > 0 && (
          <div className="roles__tried" data-on={tried ? "" : undefined}>
            <label htmlFor="tried">What if your resume showed</label>
            <select id="tried" value={tried ?? ""} onChange={(e) => setTrying(e.target.value || null)}>
              <option value="">one more skill?</option>
              {gaps.map((g) => <option key={g.skill} value={g.skill}>{skillName(g.skill)}</option>)}
            </select>
            {tried && <button type="button" className="word" onClick={() => setTrying(null)}>Take it off</button>}
            <p role="status">{tried && (more > 0 ? `That completes ${more} more, first in the list.` : "That completes none by itself.")}</p>
          </div>
        )}
        {/* A new filter or order deals the rows out again. */}
        <RoleRows key={`${filter}:${effectiveSort}`} cards={visible} page={PAGE} now={now} busy={roles.searching} openId={openId} closedId={closedId} onOpen={(id) => show(openId === id ? null : id)} />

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
        <RolesBoard cards={asTheyAre} hasResume={hasResume} gaps={gaps} tried={tried} more={more} onTry={setTrying} onPlan={openPlan} />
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
