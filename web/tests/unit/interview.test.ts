import { describe, expect, it } from "vitest";
import { closestRole, progressByRole, scoreLabel, sinceLast, soFar, startBody, topicName, type InterviewListItem } from "@/lib/interview";

describe("closestRole", () => {
  it.each([
    ["Data Analyst Intern", "Data Analyst"],
    ["fraud analytics engineer", "Data Analyst"],
    ["Associate SDE", "Backend Developer"],
    ["Software Development Engineer Intern", "Backend Developer"],
    ["Front-End Engineer", "Frontend Developer"],
    ["Machine Learning Engineer, Applied", "Machine Learning Engineer"],
    ["Applied Scientist I", "Applied Scientist"],
    ["Business Analyst", "Business Analyst"],
    ["Talent Acquisition Intern", "Human Resources"],
  ])("%s practises as %s", (title, role) => expect(closestRole(title)).toBe(role));

  it("does not guess for a role with no questions", () => {
    expect(closestRole("Product Design Intern")).toBeNull();
    expect(closestRole("HTML Email Specialist")).toBeNull();
    expect(closestRole(null)).toBeNull();
  });
});

describe("startBody", () => {
  const aim = { kind: "listing" as const, id: "job-1", title: "Fraud Analytics Engineer", company: "Zeta Pay" };
  it("practises for the job aimed at, with the closest bank behind it", () => {
    expect(startBody(aim, "Human Resources", "voice", "r1")).toEqual({
      targetRole: "Data Analyst", mode: "voice", resumeId: "r1", jobId: "job-1", targetId: null,
    });
    expect(startBody({ ...aim, kind: "pasted", id: "t-1" }, "x", "text", null)).toMatchObject({ jobId: null, targetId: "t-1" });
  });
  it("names the job itself when no bank is close", () => {
    expect(startBody({ ...aim, title: "Product Design Intern" }, "Data Analyst", "text", null).targetRole).toBe("Product Design Intern");
  });
  it("practises for a role by name when no job is picked", () => {
    expect(startBody(null, "Backend Developer", "text", null)).toMatchObject({ targetRole: "Backend Developer", jobId: null, targetId: null });
  });
});

const s = (role: string, createdAt: string, averageScore: number | null, ended = true): InterviewListItem => ({
  id: createdAt, role, mode: "text", ended, createdAt, averageScore,
});

describe("progressByRole", () => {
  it("lines up finished sessions oldest first and leaves out open and empty ones", () => {
    const list = [
      s("Data Analyst", "2026-12-20", 3.4), s("data analyst", "2026-12-10", 2.1), s("Data Analyst", "2026-12-12", null),
      s("Data Analyst", "2026-12-21", 5, false), s("Human Resources", "2026-12-11", 4),
    ];
    expect(progressByRole(list).map((r) => [r.role, r.sessions.map((x) => x.averageScore)])).toEqual([
      ["data analyst", [2.1, 3.4]],
      ["Human Resources", [4]],
    ]);
  });
  it("labels scores", () => {
    expect(scoreLabel(3)).toBe("3.0 of 5");
    expect(scoreLabel(null)).toBe("No answers");
  });
});

describe("soFar", () => {
  const list = [
    s("Data Analyst", "2026-12-22", 3.9), s("Data Analyst", "2026-12-20", 3.4), s("Human Resources", "2026-12-15", 4),
    s("Data Analyst", "2026-12-10", 2.1), s("Data Analyst", "2026-12-12", null),
  ];
  it("is a session and the scored ones before it for its role, oldest first", () => {
    expect(soFar(list, "2026-12-20").map((x) => x.id)).toEqual(["2026-12-10", "2026-12-20"]);
    expect(soFar(list, "2026-12-15").map((x) => x.id)).toEqual(["2026-12-15"]);
  });
  it("is nothing for a session that is not listed, or has no score", () => {
    expect(soFar(list, "2026-12-01")).toEqual([]);
    expect(soFar(list, "2026-12-12")).toEqual([]);
  });
});

describe("sinceLast", () => {
  it.each([
    [[2.8, 3.2], "0.4 more than last time"],
    [[3.2, 2.8], "0.4 less than last time"],
    [[3, 3], "The same as last time"],
    [[1.7, 2.8, 3.2], "Your best yet, 0.4 more than last time"],
    [[3.6, 2.8, 3.2], "0.4 more than last time"],
    [[3.2, 2.8, 3.2], "0.4 more than last time"],
  ])("%j reads %s", (scores, said) => expect(sinceLast(scores)).toBe(said));
  it("counts with the scores as they are shown", () => {
    expect(sinceLast([2.84, 3.16])).toBe("0.4 more than last time");
    expect(sinceLast([3.01, 2.99])).toBe("The same as last time");
  });
  it("has nothing to compare the first one with", () => expect(sinceLast([3.2])).toBeNull());
});

it("writes topics the way people do", () => {
  expect(topicName("sql")).toBe("SQL");
  expect(topicName("api design")).toBe("API design");
  expect(topicName("data quality")).toBe("Data quality");
});
