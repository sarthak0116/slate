import { describe, expect, it } from "vitest";
import {
  VERDICT_LABEL,
  VERDICT_ORDER,
  applyFilter,
  bestFit,
  closingThisWeek,
  filterCounts,
  fitWords,
  isCurrent,
  isWhole,
  looksLikeLink,
  mostMissing,
  planTicket,
  seenLabel,
  shownScore,
  sortCards,
  toCards,
  withSkill,
  type JobCardDto,
  type RoleCard,
  type TargetDto,
} from "@/lib/roles";

const NOW = new Date("2026-12-14T10:00:00Z");

function job(over: Partial<JobCardDto> = {}): JobCardDto {
  return {
    id: "j1",
    title: "Data Intern",
    company: "Groww",
    location: "Bengaluru",
    deadline: null,
    url: "https://e.com/j1",
    matchScore: 0.5,
    fitRank: 0.25,
    matchedSkills: ["sql"],
    missingSkills: ["tableau"],
    reason: "Matches 1 of 2.",
    freshness: "active",
    level: "intern",
    sourceName: "Groww careers page",
    postedAt: "2026-12-12T00:00:00Z",
    ...over,
  };
}

function target(over: Partial<TargetDto> = {}): TargetDto {
  return {
    id: "t1",
    parentId: null,
    rootId: "t1",
    version: 1,
    title: "Analyst Trainee",
    organization: "Deloitte",
    rawSha256: "x",
    sourceUrl: null,
    label: "user_pasted_not_verified",
    createdAt: "2026-12-13T00:00:00Z",
    matchScore: 0.7,
    fitRank: 0.33,
    matchedSkills: ["excel"],
    missingSkills: ["power bi"],
    reason: "Matches 1 of 2.",
    ...over,
  };
}

function card(over: Partial<RoleCard> = {}): RoleCard {
  return { ...toCards([job()], [])[0], ...over };
}

describe("toCards", () => {
  it("merges listings and the newest version of each pasted job", () => {
    const old = target({ id: "t1", version: 1 });
    const newer = target({ id: "t2", parentId: "t1", version: 2, title: "Analyst Trainee v2" });
    const cards = toCards([job()], [newer, old]);
    expect(cards.map((c) => [c.kind, c.id, c.title])).toEqual([
      ["listing", "j1", "Data Intern"],
      ["pasted", "t2", "Analyst Trainee v2"],
    ]);
    expect(cards[1]).toMatchObject({ company: "Deloitte", level: null, matched: ["excel"], missing: ["power bi"] });
  });

  it("keeps null matches as empty lists", () => {
    const [c] = toCards([job({ matchScore: null, matchedSkills: null, missingSkills: null, reason: null })], []);
    expect(c).toMatchObject({ matchScore: null, matched: [], missing: [], reason: null });
  });
});

describe("bestFit: where a resume gets the person", () => {
  const fits = (id: string, fitRank: number | null, matchedSkills: string[], missingSkills: string[]) => toCards([job({ id, fitRank, matchScore: fitRank, matchedSkills, missingSkills })], [])[0];
  it("is the role that fits best", () => expect(bestFit([fits("a", 0.2, ["sql"], ["excel"]), fits("b", 0.6, ["sql"], [])])!.id).toBe("b"));
  it("is nothing when no role asks for a skill the resume shows", () => {
    expect(bestFit([fits("a", 0, [], ["excel"]), fits("b", null, [], [])])).toBeNull();
    expect(bestFit([])).toBeNull();
  });
});

it("says how far a resume covers a role, in words that fit the numbers", () => {
  const words = (have: number, short: number) => fitWords({ matched: Array(have).fill("a"), missing: Array(short).fill("b") });
  expect(words(4, 1)).toBe("4 of its 5 skills are on your resume.");
  expect(words(1, 2)).toBe("1 of its 3 skills is on your resume.");
  expect(words(3, 0)).toBe("All 3 skills are on your resume.");
  expect(words(1, 0)).toBe("The one skill it names is on your resume.");
});

describe("filters", () => {
  const cards = [
    card({ id: "a", level: "intern" }),
    card({ id: "b", level: "entry", location: "Remote, India" }),
    card({ id: "c", level: "entry", deadline: "2026-12-18" }),
    { ...toCards([], [target()])[0] },
  ];

  it("filters by kind, level, remote and closing", () => {
    expect(applyFilter(cards, "all", NOW).map((c) => c.id)).toEqual(["a", "b", "c", "t1"]);
    expect(applyFilter(cards, "yours", NOW).map((c) => c.id)).toEqual(["t1"]);
    expect(applyFilter(cards, "intern", NOW).map((c) => c.id)).toEqual(["a"]);
    expect(applyFilter(cards, "entry", NOW).map((c) => c.id)).toEqual(["b", "c"]);
    expect(applyFilter(cards, "remote", NOW).map((c) => c.id)).toEqual(["b"]);
    expect(applyFilter(cards, "closing", NOW).map((c) => c.id)).toEqual(["c"]);
  });

  it("counts every filter", () => {
    expect(filterCounts(cards, NOW)).toEqual({ all: 4, new: 0, yours: 1, intern: 1, entry: 2, remote: 1, closing: 1 });
  });
});

describe("closingThisWeek", () => {
  it("is true within 7 days and false once passed or later", () => {
    expect(closingThisWeek(card({ deadline: "2026-12-13" }), NOW)).toBe(false);
    expect(closingThisWeek(card({ deadline: "2026-12-14" }), NOW)).toBe(true);
    expect(closingThisWeek(card({ deadline: "2026-12-21" }), NOW)).toBe(true);
    expect(closingThisWeek(card({ deadline: "2026-12-22" }), NOW)).toBe(false);
    expect(closingThisWeek(card({ deadline: null }), NOW)).toBe(false);
    expect(closingThisWeek(card({ deadline: "soon" }), NOW)).toBe(false);
  });
});

describe("sortCards", () => {
  const a = card({ id: "a", matchScore: 1, fitRank: 0.33, postedAt: "2026-12-01T00:00:00Z", deadline: "2027-01-10" });
  const b = card({ id: "b", matchScore: 0.67, fitRank: 0.4, postedAt: null, deadline: null });
  const c = card({ id: "c", matchScore: null, fitRank: null, postedAt: "2026-12-10T00:00:00Z", deadline: "2026-12-20" });

  it("sorts by the API's fit rank, newest and deadline with nulls last", () => {
    expect(sortCards([a, b, c], "fit").map((x) => x.id)).toEqual(["b", "a", "c"]);
    expect(sortCards([a, b, c], "newest").map((x) => x.id)).toEqual(["c", "a", "b"]);
    expect(sortCards([a, b, c], "deadline").map((x) => x.id)).toEqual(["c", "a", "b"]);
  });

  it("is stable on ties by kind then id", () => {
    const x = card({ id: "x", fitRank: 0.25 });
    const y = card({ id: "w", fitRank: 0.25 });
    expect(sortCards([x, y], "fit").map((z) => z.id)).toEqual(["w", "x"]);
  });
});

describe("mostMissing", () => {
  it("counts each skill once per card, ignoring case", () => {
    const cards = [
      card({ id: "1", missing: ["Tableau", "tableau", "Go"] }),
      card({ id: "2", missing: ["tableau", "Power BI"] }),
      card({ id: "3", missing: ["Go", "Docker"] }),
    ];
    expect(mostMissing(cards)).toEqual([
      { skill: "Go", count: 2 },
      { skill: "Tableau", count: 2 },
      { skill: "Docker", count: 1 },
    ]);
  });
});

describe("seenLabel", () => {
  it("names where it came from and when it was posted", () => {
    expect(seenLabel(card({ sourceName: "Groww careers page", postedAt: "2026-12-14T01:00:00Z" }), NOW)).toBe(
      "careers page, posted today",
    );
    expect(seenLabel(card({ sourceName: "Adzuna", postedAt: "2026-12-12T00:00:00Z" }), NOW)).toBe(
      "via Adzuna, posted 2 days ago",
    );
    expect(seenLabel(card({ sourceName: "Adzuna", postedAt: null }), NOW)).toBe("via Adzuna");
    expect(seenLabel(card({ freshness: "unknown", postedAt: null }), NOW)).toBe("careers page, may be closed");
    expect(seenLabel(toCards([], [target()])[0], NOW)).toBe("you pasted this");
    expect(seenLabel(toCards([], [target({ label: "fetched_from_link" })])[0], NOW)).toBe("you added this link");
  });
});

describe("looksLikeLink", () => {
  it("is true only for one http(s) token", () => {
    expect(looksLikeLink("  https://www.amazon.jobs/en/jobs/1  ")).toBe(true);
    expect(looksLikeLink("http://example.com/job")).toBe(true);
    expect(looksLikeLink("Need Python. See https://x.com")).toBe(false);
    expect(looksLikeLink("www.example.com")).toBe(false);
  });
});

describe("VERDICT_LABEL", () => {
  it("names the four steps of the scale, and the no-verdict case apart", () => {
    expect(VERDICT_ORDER.map((v) => VERDICT_LABEL[v])).toEqual(["Not yet", "Stretch", "Worth applying", "Strong fit"]);
    expect(VERDICT_LABEL.unclear).toBe("Can't tell yet");
  });
});

describe("shownScore", () => {
  it("hides the score of a role that names no skills Slate can check", () => {
    expect(shownScore(card({ matchScore: 0, matched: [], missing: [] }))).toBeNull();
    expect(shownScore(card({ matchScore: 0, matched: [], missing: ["go"] }))).toBe(0);
    expect(shownScore(card({ matchScore: 0.5 }))).toBe(50);
    expect(shownScore(card({ matchScore: null }))).toBeNull();
  });
});

describe("planTicket", () => {
  it("lets only the newest open request paint, and none after closing", () => {
    const t = planTicket();
    const first = t.next();
    const second = t.next();
    expect(t.isCurrent(first)).toBe(false);
    expect(t.isCurrent(second)).toBe(true);
    t.cancel();
    expect(t.isCurrent(second)).toBe(false);
  });
});

describe("isCurrent", () => {
  it("drops a response once the person, resume or query changed", () => {
    const tag = { userId: "u", resumeId: "r", query: "data", location: "" };
    expect(isCurrent(tag, { ...tag })).toBe(true);
    expect(isCurrent(tag, { ...tag, resumeId: "r2" })).toBe(false);
    expect(isCurrent(tag, { ...tag, userId: "u2" })).toBe(false);
    expect(isCurrent(tag, { ...tag, query: "dat" })).toBe(false);
  });
});

describe("a skill tried on", () => {
  const card = (id: string, matchedSkills: string[], missingSkills: string[]) => toCards([job({ id, matchedSkills, missingSkills })], [])[0];
  const CARDS = [card("two-short", ["sql"], ["excel", "tableau"]), card("one-short", ["sql"], ["Tableau"]), card("whole", ["sql"], []), card("only-that", [], ["tableau"])];

  it("is whole when the resume shows every skill named, and a role that names none is not", () => {
    expect(CARDS.map(isWhole)).toEqual([false, false, true, false]);
    expect(isWhole(card("names-none", [], []))).toBe(false);
  });

  it("puts the roles it completes first and leaves the others in their order", () => {
    expect(withSkill(CARDS, "tableau").map((c) => c.id)).toEqual(["one-short", "only-that", "two-short", "whole"]);
  });

  it("counts as shown on each role that asks for it, and only there", () => {
    const next = withSkill(CARDS, "tableau");
    expect(next.map((c) => [c.matched.length, c.missing, c.tried])).toEqual([
      [2, [], true],
      [1, [], true],
      [2, ["excel"], true],
      [1, [], undefined],
    ]);
  });

  it("leaves the real roles as they were", () => {
    withSkill(CARDS, "tableau");
    expect(CARDS[1].missing).toEqual(["Tableau"]);
  });
});
