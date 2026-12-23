import { describe, expect, it } from "vitest";
import { closestRole, progressByRole, scoreLabel, startBody, topicName, type InterviewListItem } from "@/lib/interview";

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
    expect(progressByRole(list)).toEqual([
      { role: "data analyst", scores: [2.1, 3.4] },
      { role: "Human Resources", scores: [4] },
    ]);
  });
  it("labels scores", () => {
    expect(scoreLabel(3)).toBe("3.0 of 5");
    expect(scoreLabel(null)).toBe("No answers");
  });
});

it("writes topics the way people do", () => {
  expect(topicName("sql")).toBe("SQL");
  expect(topicName("api design")).toBe("API design");
  expect(topicName("data quality")).toBe("Data quality");
});
