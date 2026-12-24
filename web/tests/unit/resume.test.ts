import { describe, expect, it } from "vitest";
import {
  displayName,
  revealOrder,
  emptyReview,
  isSelfReported,
  nextVersion,
  pickPinned,
  pinKey,
  reviewBody,
  reviewChanged,
  skillName,
  sourceLines,
  toggleDismissed,
  toggleRemoved,
  typeSkill,
  type Resume,
  type ResumeListItem,
  type ResumeSkill,
} from "@/lib/resume";

describe("sourceLines", () => {
  it("splits on \\n with 0-based indexes", () => {
    expect(sourceLines("a\nb\n\nc")).toEqual(["a", "b", "", "c"]);
  });

  it("keeps \\r on lines so indexes match the API", () => {
    expect(sourceLines("a\r\nb")).toEqual(["a\r", "b"]);
  });
});

describe("reviewBody", () => {
  it("sends removed found skills and dismissed uncertain ones in remove", () => {
    const d = emptyReview();
    d.removed.add("Tableau");
    d.dismissed.add("Docker");
    expect(reviewBody(d)).toEqual({ confirm: [], remove: ["Docker", "Tableau"], add: [], confirmed: true });
  });

  it("sends counted uncertain skills and typed skills in add, trimmed, deduped case-insensitively", () => {
    const d = emptyReview();
    d.counted.add("Docker");
    d.added.push(" Git ", "git");
    expect(reviewBody(d).add).toEqual(["Docker", "Git"]);
  });

  it("adding a removed skill un-removes it", () => {
    const d = emptyReview();
    d.removed.add("SQL");
    d.added.push("sql");
    expect(reviewBody(d)).toEqual({ confirm: [], remove: [], add: [], confirmed: true });
  });

  it("matches a typed name to a removed skill the way the API does: case, spacing, width, dashes", () => {
    const d = emptyReview();
    d.removed.add("power bi");
    d.removed.add("ci-cd");
    d.added.push("Power  BI", "ＣＩ‐ＣＤ");
    expect(reviewBody(d)).toEqual({ confirm: [], remove: [], add: [], confirmed: true });
  });

  it("typing a dismissed skill counts it as the person's own instead", () => {
    const d = emptyReview();
    d.dismissed.add("docker");
    d.added.push("Docker");
    expect(reviewBody(d)).toEqual({ confirm: [], remove: [], add: ["Docker"], confirmed: true });
  });

  it("does not add a skill that is already found and kept", () => {
    const d = emptyReview();
    d.added.push("python");
    expect(reviewBody(d, ["Python"]).add).toEqual([]);
  });

  it("a skill both counted and dismissed is only dismissed", () => {
    const d = emptyReview();
    d.counted.add("Docker");
    d.dismissed.add("Docker");
    expect(reviewBody(d)).toEqual({ confirm: [], remove: ["Docker"], add: [], confirmed: true });
  });
});

describe("reviewChanged", () => {
  it("is false for an empty review", () => {
    expect(reviewChanged(emptyReview())).toBe(false);
  });

  it("ignores blank typed skills", () => {
    const d = emptyReview();
    d.added.push("  ");
    expect(reviewChanged(d)).toBe(false);
  });

  it("is true once anything is removed", () => {
    const d = emptyReview();
    d.removed.add("SQL");
    expect(reviewChanged(d)).toBe(true);
  });

  it("is false when the only change is re-adding a found skill", () => {
    const d = emptyReview();
    d.added.push("Python");
    expect(reviewChanged(d, ["Python"])).toBe(false);
  });
});

describe("pickPinned", () => {
  const list = [{ id: "v2" }, { id: "v1" }] as ResumeListItem[]; // newest first, as the API returns

  it("keeps a stored id that is in the list", () => {
    expect(pickPinned(list, "v1")).toBe("v1");
  });

  it("falls back to the newest when the stored id is gone", () => {
    expect(pickPinned(list, "x")).toBe("v2");
  });

  it("falls back to the newest with nothing stored", () => {
    expect(pickPinned(list, null)).toBe("v2");
  });

  it("is null with no resumes", () => {
    expect(pickPinned([], "v1")).toBeNull();
  });
});

it("pinKey is per user", () => {
  expect(pinKey("u1")).toBe("slate:pinned-resume:u1");
});

it("isSelfReported is true only for user statements", () => {
  const skill = (source: ResumeSkill["source"]) => ({ source }) as ResumeSkill;
  expect(isSelfReported(skill("user_statement"))).toBe(true);
  expect(isSelfReported(skill("skills_list"))).toBe(false);
});

describe("nextVersion", () => {
  const list = [
    { id: "b2", rootId: "b", version: 2 },
    { id: "a3", rootId: "a", version: 3 },
    { id: "a1", rootId: "a", version: 1 },
  ] as ResumeListItem[];

  it("numbers after the lineage's newest version, not the one being viewed", () => {
    expect(nextVersion(list, "a")).toBe(4);
  });

  it("ignores other resumes' versions", () => {
    expect(nextVersion(list, "b")).toBe(3);
  });
});

describe("review edits", () => {
  it("typing a removed skill takes the removal back", () => {
    const d = typeSkill(toggleRemoved(emptyReview(), "sql"), "SQL");
    expect([...d.removed]).toEqual([]);
    expect(d.added).toEqual([]); // it is a found skill again, not one the person added
    expect(reviewBody(d, ["sql"])).toEqual({ confirm: [], remove: [], add: [], confirmed: true });
  });

  it("removing a skill again after typing its name removes it", () => {
    let d = typeSkill(toggleRemoved(emptyReview(), "sql"), "SQL");
    d = toggleRemoved(d, "sql");
    expect(d.added).toEqual([]);
    expect(reviewBody(d, ["sql"]).remove).toEqual(["sql"]);
  });

  it("dismissing a skill drops a typed copy of it", () => {
    const d = toggleDismissed(typeSkill(emptyReview(), "Docker"), "docker");
    expect(reviewBody(d)).toEqual({ confirm: [], remove: ["docker"], add: [], confirmed: true });
  });

  it("dismissing clears counting, and typing twice keeps one", () => {
    const d = emptyReview();
    d.counted.add("docker");
    const next = typeSkill(typeSkill(toggleDismissed(d, "docker"), "git"), " Git ");
    expect([...next.counted]).toEqual([]);
    expect(next.added).toEqual(["git"]);
  });

  it("edits never change the draft they were given", () => {
    const d = emptyReview();
    toggleRemoved(d, "sql");
    typeSkill(d, "Git");
    expect(reviewChanged(d)).toBe(false);
  });
});

describe("displayName", () => {
  it("shows the skill as the resume writes it", () => {
    expect(displayName("power bi", "Tools: Power BI, Tableau")).toBe("Power BI");
    expect(displayName("sql", "Skills: Python, SQL")).toBe("SQL");
  });

  it("matches across spacing and symbols", () => {
    expect(displayName("power bi", "Built a Power  BI dashboard")).toBe("Power  BI");
    expect(displayName("c++", "Wrote C++ and Java")).toBe("C++");
  });

  it("matches whole words only", () => {
    expect(displayName("r", "Languages: Python, R")).toBe("R");
    expect(displayName("java", "Wrote JavaScript")).toBe("java");
  });

  it("falls back to the API name without a line to read", () => {
    expect(displayName("git", undefined)).toBe("git");
  });
});

describe("revealOrder", () => {
  it("lists skills in the order their lines appear, unplaced ones last", () => {
    const r = {
      skills: [
        { skill: "sql", line: 4 },
        { skill: "git", line: null },
        { skill: "python", line: 1 },
      ],
      uncertainSkills: [{ skill: "docker", line: 3 }],
    } as unknown as Resume;
    expect(revealOrder(r)).toEqual(["python", "docker", "sql", "git"]);
  });
});

describe("skillName", () => {
  it("writes a skill the way people do", () => {
    expect(["sql", "tableau", "problem solving", "fastapi", "google cloud"].map(skillName)).toEqual(["SQL", "Tableau", "Problem solving", "FastAPI", "Google Cloud"]);
  });
});
