import { describe, expect, it } from "vitest";
import { arrived } from "@/lib/desk";
import type { RoleCard } from "@/lib/roles";
import { markNew, readSeen, sinceWhen } from "@/lib/seen";

const role = (id: string, over: Partial<RoleCard> = {}): RoleCard => ({
  kind: "listing", id, title: `Role ${id}`, company: "Acme", location: "", level: "intern", matchScore: null, fitRank: null,
  matched: [], missing: [], reason: null, sourceName: "", freshness: "active", postedAt: null, deadline: null, url: null, label: null, ...over,
});
const NOW = new Date(2026, 11, 24, 9);
const seen = { at: new Date(2026, 11, 22, 18).toISOString(), ids: ["a", "b"] };

describe("markNew", () => {
  it("marks the listings that were not there at the last look", () => {
    expect(markNew([role("a"), role("c"), role("mine", { kind: "pasted" })], seen).map((c) => !!c.isNew)).toEqual([false, true, false]);
  });
  it("marks nothing before the first look", () => expect(markNew([role("a")], null).some((c) => c.isNew)).toBe(false));
});

describe("sinceWhen", () => {
  it.each([
    [new Date(2026, 11, 24, 7), "earlier today"],
    [new Date(2026, 11, 23, 23, 59), "yesterday"],
    [new Date(2026, 11, 22, 1), "Tuesday"],
    [new Date(2026, 11, 18, 12), "Friday"],
    [new Date(2026, 11, 17, 12), "17 December"],
  ])("%s is %s", (at, said) => expect(sinceWhen(at.toISOString(), NOW)).toBe(said));
});

it("reads back only a well-formed look", () => {
  expect(readSeen(JSON.stringify(seen))).toEqual(seen);
  for (const bad of [null, "{", "3", '{"at":"soon","ids":[]}', '{"at":"2026-12-22","ids":[1]}', '{"at":"2026-12-22"}']) expect(readSeen(bad)).toBeNull();
});

describe("arrived: what Home says has come in", () => {
  const whole = role("c", { matched: ["sql"], fitRank: 0.3 });
  const near = role("d", { matched: ["sql"], missing: ["excel"], fitRank: 0.5, title: "Data Intern" });
  const far = role("e", { missing: ["excel"], fitRank: 0, company: "Zeta" });
  it("counts the new ones, and says how many the resume has every skill for", () => {
    expect(arrived([role("a"), whole, near], seen, NOW)).toMatchObject({ label: "Since Tuesday", title: "2 new roles", body: "You have every skill for 1", href: "/app/roles?show=new" });
    expect(arrived([whole], seen, NOW)).toMatchObject({ title: "1 new role", body: "You have every skill for it" });
  });
  it("names the closest when none is whole, or who they are from when none is close", () => {
    expect(arrived([near, far], seen, NOW)!.body).toBe("Closest to you: Data Intern");
    expect(arrived([far, role("f")], seen, NOW)!.body).toBe("From Zeta and Acme");
  });
  it("says nothing when nothing is new, or on a first visit", () => {
    expect(arrived([role("a")], seen, NOW)).toBeNull();
    expect(arrived([whole], null, NOW)).toBeNull();
  });
});
