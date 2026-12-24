import { describe, expect, it } from "vitest";
import { claims, matching, nextSkill, nextStep, practice, readAim, waiting, type Aim } from "@/lib/desk";
import type { DraftDto } from "@/lib/drafts";
import type { RoleCard } from "@/lib/roles";

const role = (id: string, matched: string[], missing: string[]): RoleCard => ({
  kind: "listing", id, title: `Role ${id}`, company: "Acme", location: "", level: "intern",
  matchScore: matched.length / (matched.length + missing.length || 1), fitRank: matched.length / (matched.length + missing.length + 2), matched, missing, reason: null,
  sourceName: "", freshness: "active", postedAt: null, deadline: null, url: null, label: null,
});
const draft = (over: Partial<DraftDto>) =>
  ({ id: "d1", jobId: "a", targetId: null, status: "draft", violations: [], forTitle: "Role a", focusSkills: ["sql"], ...over }) as DraftDto;
const AIM: Aim = { kind: "listing", id: "a", title: "Role a", company: "Acme" };
const CARDS = [role("a", ["sql"], ["excel", "tableau"]), role("b", ["sql", "python"], ["tableau"])];

describe("waiting: one next step at a time", () => {
  it("goes role, draft, approval, practice", () => {
    expect(waiting(null, [], false).href).toBe("/app/roles");
    expect(waiting(AIM, [], false).href).toBe("/app/drafts?job=a");
    expect(waiting(AIM, [draft({})], false).title).toMatch(/^Approve/);
    expect(waiting(AIM, [draft({ status: "approved" })], false).href).toBe("/app/interview");
  });
  it("counts the steps the same way", () => {
    expect(nextStep(null, [])).toBe(1);
    expect(nextStep(AIM, [])).toBe(2);
    expect(nextStep(AIM, [draft({})])).toBe(3);
    expect(nextStep(AIM, [draft({ status: "approved" })])).toBe(4);
  });
  it("never asks a guest to approve", () => expect(waiting(AIM, [draft({})], true).title).toMatch(/^Read/));
  it("ignores a draft made for another role", () =>
    expect(waiting(AIM, [draft({ jobId: "b" })], false).action).toBe("Make the draft"));
});

describe("cards", () => {
  it("shows the aimed role, or the best fit without one", () => {
    expect(matching(CARDS, AIM)).toMatchObject({ title: "1 of 3 skills", body: "Missing excel and tableau" });
    expect(matching(CARDS, null)).toMatchObject({ title: "2 of 3 skills", body: "Your best fit: Role b", href: "/app/roles?role=b" });
  });
  it("shows no match card when no role can be compared", () => {
    expect(matching([role("z", [], [])], null)).toBeNull();
    expect(matching([], AIM)).toBeNull();
  });
  it("names the aimed role's most wanted gap, else the most wanted of all", () => {
    expect(nextSkill(CARDS, AIM)!.title).toBe("tableau");
    expect(nextSkill(CARDS, AIM)!.body).toContain("2 of 2");
    expect(nextSkill([role("a", ["sql"], [])], AIM)).toBeNull();
  });
  it("names a tool to learn before a soft skill more roles ask for", () => {
    const cards = [role("a", [], ["communication", "excel"]), role("b", [], ["communication"])];
    expect(nextSkill(cards, null)!.title).toBe("excel");
    expect(nextSkill(cards, AIM)!.title).toBe("excel");
    expect(nextSkill([cards[1]], null)!.title, "a soft skill when it is the only gap").toBe("communication");
  });
  it("counts stopped lines, and has no card without a draft or a scored session", () => {
    expect(claims([draft({ violations: [{ code: "x", line: "", detail: "" }] })])!.title).toBe("1 line stopped");
    expect(claims([])).toBeNull();
    expect(practice([])).toBeNull();
  });
});

it("reads back only a well-formed aim", () => {
  expect(readAim(JSON.stringify(AIM))).toEqual(AIM);
  for (const bad of [null, "{", "3", '{"kind":"x","id":"a","title":"t","company":"c"}', '{"kind":"listing","id":1}']) expect(readAim(bad)).toBeNull();
});
