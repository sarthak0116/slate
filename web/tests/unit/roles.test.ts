import { describe, expect, it } from "vitest";
import {
  deadlineLabel,
  fit,
  fitFill,
  fitLabel,
  freshnessLabel,
  jobsPath,
  noMatchesNote,
  roleCount,
  type Role,
} from "@/lib/roles";

const role = (over: Partial<Role> = {}): Role => ({
  id: "j1",
  title: "Data Analyst",
  company: "ExampleCo",
  location: "Indore",
  deadline: "2027-02-28",
  url: "https://example.com/jobs/001",
  matchScore: 0.75,
  matchedSkills: ["python", "sql", "excel"],
  missingSkills: ["statistics"],
  reason: "Matches 3 of 4 required skills: python, sql, excel. Missing: statistics.",
  freshness: "active",
  ...over,
});

describe("jobsPath", () => {
  it("asks for the plain list when nothing is set", () => {
    expect(jobsPath("", "", null)).toBe("/v1/jobs");
    expect(jobsPath("   ", "  ", null)).toBe("/v1/jobs");
  });

  it("sends only the parameters that are set", () => {
    expect(jobsPath("sql", "", null)).toBe("/v1/jobs?query=sql");
    expect(jobsPath("", "Bengaluru", null)).toBe("/v1/jobs?location=Bengaluru");
    expect(jobsPath("sql", "Pune", "r1")).toBe("/v1/jobs?query=sql&location=Pune&resumeId=r1");
  });

  it("trims the words and encodes them, so a space or an ampersand survives", () => {
    expect(jobsPath(" data analyst ", " Remote, India ", null)).toBe(
      "/v1/jobs?query=data+analyst&location=Remote%2C+India",
    );
  });

  it("never sends an empty resumeId", () => {
    expect(jobsPath("sql", "", "")).toBe("/v1/jobs?query=sql");
  });
});

describe("freshnessLabel", () => {
  it("says each of the API's five states in plain words", () => {
    expect(freshnessLabel("active")).toBe("Still listed");
    expect(freshnessLabel("stale")).toBe("Not updated in over 30 days");
    expect(freshnessLabel("no_longer_listed")).toBe("No longer listed");
    expect(freshnessLabel("unknown")).toBe("Can't confirm it is still listed");
    expect(freshnessLabel("closed")).toBe("Closed");
  });
});

describe("fit", () => {
  it("counts the listing's own skills", () => {
    expect(fit(role())).toEqual({ matched: 3, total: 4 });
  });

  it("is null without a match: nothing was compared", () => {
    expect(fit(role({ matchScore: null, matchedSkills: null, missingSkills: null }))).toBeNull();
  });

  it("is null for a listing that names no required skills", () => {
    expect(fit(role({ matchScore: 0, matchedSkills: [], missingSkills: [] }))).toBeNull();
  });

  it("reads as one figure", () => {
    expect(fitLabel(role())).toBe("3 of 4 skills");
    expect(fitLabel(role({ matchedSkills: ["sql"], missingSkills: [] }))).toBe("1 of 1 skill");
    expect(fitLabel(role({ matchScore: null, matchedSkills: null, missingSkills: null }))).toBeNull();
  });
});

describe("fitFill", () => {
  it("is the API's own score", () => {
    expect(fitFill(role())).toBe(0.75);
  });

  it("stays inside the bar", () => {
    expect(fitFill(role({ matchScore: null }))).toBe(0);
    expect(fitFill(role({ matchScore: 1.4 }))).toBe(1);
    expect(fitFill(role({ matchScore: -0.2 }))).toBe(0);
  });
});

describe("deadlineLabel", () => {
  it("shows a date as a person reads it", () => {
    expect(deadlineLabel("2027-02-28")).toBe("28 Feb 2027");
    expect(deadlineLabel("2027-03-05")).toBe("5 Mar 2027");
  });

  it("has nothing to show without a deadline", () => {
    expect(deadlineLabel(null)).toBeNull();
    expect(deadlineLabel("")).toBeNull();
  });

  it("keeps whatever the source stated when it is not a date", () => {
    expect(deadlineLabel("rolling")).toBe("rolling");
    expect(deadlineLabel("2027-02-31")).toBe("2027-02-31"); // no such day: never invented
  });
});

describe("roleCount", () => {
  it("counts one and many", () => {
    expect(roleCount(1)).toBe("1 role");
    expect(roleCount(0)).toBe("0 roles");
    expect(roleCount(5)).toBe("5 roles");
  });
});

describe("noMatchesNote", () => {
  it("names the words that found nothing", () => {
    expect(noMatchesNote("zzz", "")).toBe('No role matches "zzz".');
    expect(noMatchesNote("", "Atlantis")).toBe("No role is listed in Atlantis.");
    expect(noMatchesNote("sql", "Pune")).toBe('No role matches "sql" in Pune.');
  });

  it("says there is nothing to list at all, never an empty sentence", () => {
    expect(noMatchesNote("", "")).toBe("Slate has no listings yet.");
    expect(noMatchesNote("   ", "  ")).toBe("Slate has no listings yet.");
  });
});
