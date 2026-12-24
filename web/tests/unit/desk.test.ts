import { describe, expect, it } from "vitest";
import { claims, matching, nextSkill, nextStep, practice, readAim, waiting, type Aim } from "@/lib/desk";
import type { DraftDto } from "@/lib/drafts";
import type { InterviewListItem } from "@/lib/interview";
import type { RoleCard } from "@/lib/roles";

const role = (id: string, matched: string[], missing: string[]): RoleCard => ({
  kind: "listing", id, title: `Role ${id}`, company: "Acme", location: "", level: "intern",
  matchScore: matched.length / (matched.length + missing.length || 1), fitRank: matched.length / (matched.length + missing.length + 2), matched, missing, reason: null,
  sourceName: "", freshness: "active", postedAt: null, deadline: null, url: null, label: null,
});
const draft = (over: Partial<DraftDto>) =>
  ({ id: "d1", jobId: "a", targetId: null, status: "draft", violations: [], forTitle: "Role a", focusSkills: ["sql"], ...over }) as DraftDto;
const took = (averageScore: number | null, over: Partial<InterviewListItem> = {}): InterviewListItem =>
  ({ id: "s1", role: "role A", mode: "text", ended: true, createdAt: "", averageScore, ...over });
const AIM: Aim = { kind: "listing", id: "a", title: "Role a", company: "Acme" };
const CARDS = [role("a", ["sql"], ["excel", "tableau"]), role("b", ["sql", "python"], ["tableau"])];

describe("waiting: one next step at a time", () => {
  it("goes role, draft, approval, practice", () => {
    expect(waiting(null, [], [], false).href).toBe("/app/roles");
    expect(waiting(AIM, [], [], false).href).toBe("/app/drafts?job=a");
    expect(waiting(AIM, [draft({})], [], false).title).toMatch(/^Approve/);
    expect(waiting(AIM, [draft({ status: "approved" })], [], false).href).toBe("/app/interview");
  });
  it("counts the steps the same way", () => {
    expect(nextStep(null, [], [])).toBe(1);
    expect(nextStep(AIM, [], [])).toBe(2);
    expect(nextStep(AIM, [draft({})], [])).toBe(3);
    expect(nextStep(AIM, [draft({ status: "approved" })], [])).toBe(4);
  });
  it("asks for more practice, and says how far off it is, until an interview for the role is good enough", () => {
    const [approved, sessions] = [[draft({ status: "approved" })], [took(3.2), took(2.8), took(null, { ended: false })]];
    expect(waiting(AIM, approved, sessions, false)).toMatchObject({ title: "Practise again for Role a", body: "Your best interview for it is 3.2 of 5. At 3.5 you are ready.", href: "/app/interview" });
    expect(nextStep(AIM, approved, sessions)).toBe(4);
  });
  it("counts only interviews for the role aimed at that are over", () => {
    const approved = [draft({ status: "approved" })];
    for (const other of [took(5, { role: "Data Analyst" }), took(5, { ended: false })]) {
      expect(waiting(AIM, approved, [other], false).title).toBe("Practise for Role a");
      expect(nextStep(AIM, approved, [other])).toBe(4);
    }
  });
  it("ends when the person is ready, and starts again with another role", () => {
    const approved = [draft({ status: "approved" })];
    expect(waiting(AIM, approved, [took(2), took(3.8)], false, "https://acme.example/jobs/a")).toMatchObject({
      title: "You’re ready for Role a", body: "Your draft is approved, and your best interview for it is 3.8 of 5. Apply, then aim at the next one.",
      href: "https://acme.example/jobs/a", action: "Open listing",
    });
    expect(waiting({ ...AIM, kind: "pasted" }, [draft({ status: "approved", jobId: null, targetId: "a" })], [took(4)], false, "https://acme.example/jobs/a").action).toBe("Open posting");
    expect(waiting(AIM, approved, [took(3.46)], false).title, "3.46 shows as 3.5").toMatch(/^You’re ready/);
    expect(waiting(AIM, approved, [took(3.8)], false), "a job without a link").toMatchObject({ href: "/app/roles", action: "Aim at another role" });
    expect(nextStep(AIM, approved, [took(3.8)]), "every step is done").toBe(5);
  });
  it("never asks a guest to approve", () => expect(waiting(AIM, [draft({})], [], true).title).toMatch(/^Read/));
  it("ignores a draft made for another role", () =>
    expect(waiting(AIM, [draft({ jobId: "b" })], [], false).action).toBe("Make the draft"));
});

describe("cards", () => {
  it("shows the aimed role, or the best fit without one", () => {
    expect(matching(CARDS, AIM)).toMatchObject({ title: "1 of 3 skills", body: "Missing Excel and Tableau" });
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
