import { describe, expect, it } from "vitest";
import { changeLine, dropped, latestVersions, lineKind, markSkills, movedUp, rootOf, type DraftDto } from "@/lib/drafts";

const draft = (id: string, parentId: string | null, createdAt: string) => ({ id, parentId, createdAt }) as DraftDto;

describe("latestVersions", () => {
  it("keeps only versions nothing was edited from, newest first", () => {
    const list = [draft("a", null, "2026-12-01"), draft("b", "a", "2026-12-02"), draft("c", null, "2026-12-03")];
    expect(latestVersions(list).map((d) => d.id)).toEqual(["c", "b"]);
  });
});

describe("rootOf", () => {
  it("is the first version, whichever one is asked about", () => {
    const list = [draft("a", null, "2026-12-01"), draft("b", "a", "2026-12-02"), draft("c", "b", "2026-12-03"), draft("d", "gone", "2026-12-04")];
    expect(list.map((d) => rootOf(d, list))).toEqual(["a", "a", "a", "d"]);
  });
});

describe("dropped", () => {
  const gone = (line: string, next: string) => dropped(line, next).filter((w) => w.gone).map((w) => w.word);
  it("names the words the new wording leaves out", () => {
    expect(gone("Worked on a SQL dashboard for mess costs", "Built a SQL dashboard for mess costs")).toEqual(["Worked", "on"]);
    expect(gone("Built the tracker", "built the tracker")).toEqual([]);
    expect(gone("Ran it", "")).toEqual(["Ran", "it"]);
  });
  it("keeps every word of the line, in order", () => {
    expect(dropped("a b a c", "c a").map((w) => w.word)).toEqual(["a", "b", "a", "c"]);
  });
});

describe("lineKind", () => {
  it("reads the name, headings, bullets, text and gaps", () => {
    expect(lineKind("Priya Sharma", 0)).toBe("name");
    expect(lineKind("EXPERIENCE", 3)).toBe("heading");
    expect(lineKind("Projects:", 3)).toBe("heading");
    expect(lineKind("PROJECTS & ACHIEVEMENTS", 3)).toBe("heading");
    expect(lineKind("• Wrote SQL queries", 3)).toBe("bullet");
    expect(lineKind("Skills: SQL, Excel", 3)).toBe("text");
    expect(lineKind("B.Tech Computer Science, 2026", 3)).toBe("text");
    expect(lineKind("GPA 9.1", 3)).toBe("text");
    expect(lineKind("  ", 3)).toBe("gap");
  });
});

describe("markSkills", () => {
  it("marks each focus skill as a whole word, in any case", () => {
    expect(markSkills("Wrote SQL and mysql in Excel", ["sql", "excel"])).toEqual([
      { text: "Wrote ", skill: false },
      { text: "SQL", skill: true },
      { text: " and mysql in ", skill: false },
      { text: "Excel", skill: true },
    ]);
  });

  it("leaves the line whole without focus skills", () => {
    expect(markSkills("Organised the townhall", [])).toEqual([{ text: "Organised the townhall", skill: false }]);
  });
});

describe("movedUp", () => {
  it("names the bullets that now sit above one they followed", () => {
    const source = "Name\n• Organised the townhall\n• Made Excel dashboards\n• Wrote SQL";
    const out = "Name\n• Made Excel dashboards\n• Wrote SQL\n• Organised the townhall";
    expect(movedUp(out, source)).toEqual(new Set(["• Made Excel dashboards", "• Wrote SQL"]));
    expect(movedUp(source, source)).toEqual(new Set());
  });
});

describe("changeLine", () => {
  const text = "Name\n• Made Excel dashboards\n• Wrote SQL";
  it("replaces one line", () => {
    expect(changeLine(text, 2, "• Wrote SQL queries")).toBe("Name\n• Made Excel dashboards\n• Wrote SQL queries");
  });
  it("leaves a line out", () => {
    expect(changeLine(text, 1, null)).toBe("Name\n• Wrote SQL");
  });
  it("changes the line pressed, and not another with the same words", () => {
    expect(changeLine("Acme\nIntern\nZeta\nIntern", 3, null)).toBe("Acme\nIntern\nZeta");
  });
});
