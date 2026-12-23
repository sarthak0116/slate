import { describe, expect, it } from "vitest";
import { checkLine, MAX_LINE, type MarkKind } from "@/lib/line";

const marked = (line: string, kind: MarkKind) => checkLine(line).pieces.filter((p) => p.mark === kind).map((p) => p.text);

describe("checkLine", () => {
  it("strikes a weak opening and asks for a number", () => {
    const v = checkLine("Worked on a website for college fest");
    expect(marked("Worked on a website for college fest", "weak")).toEqual(["Worked on"]);
    expect(v.title).toBe("Two things to fix.");
    expect(v.mood).toBe("missing");
    expect(v.asks).toBe("Which part of it did you do yourself?");
  });

  it("circles an inflated word and asks about the skill beside it", () => {
    expect(marked("Expert in Python and SQL", "claim")).toEqual(["Expert"]);
    expect(marked("Expert in Python and SQL", "skill")).toEqual(["Python", "SQL"]);
    expect(checkLine("Expert in Python and SQL").asks).toBe("What’s the hardest thing you’ve done with Python?");
  });

  it("passes a line that starts with an action and has a number", () => {
    const v = checkLine("Built a SQL dashboard that saved 6 hours a week");
    expect(v.title).toBe("This line holds up.");
    expect(v.mood).toBe("backed");
    expect(v.asks).toBe("How did you work out “6 hours”?");
  });

  it("does not take a year for a number", () => {
    expect(marked("Led the tech fest in 2024", "number")).toEqual([]);
    expect(checkLine("Led the tech fest in 2024").notes.join()).toContain("no number");
  });

  it("finds a skill only as a whole word", () => {
    expect(marked("Built 3 JavaScript games", "skill")).toEqual(["JavaScript"]);
    expect(marked("Built 2 parsers in C++", "skill")).toEqual(["C++"]);
    expect(marked("Digitised 40 records", "skill")).toEqual([]);
  });

  it("drops I and my", () => {
    expect(checkLine("I made a chess app with 3 friends").notes[0]).toContain("Drop “I”");
  });

  it("gives back every word of the line, whatever it marks", () => {
    for (const line of ["Worked on extensive SQL and Python for 40% of 3 teams", "C++", "2024", "•  Ran   a stall for 200 people", "((( ??? )))"]) {
      const kept = line.replace(/^[•]\s+/, "").replace(/\s+/g, " ").trim();
      expect(checkLine(line).pieces.map((p) => p.text).join("")).toBe(kept);
    }
  });

  it("cuts a pasted page down to one line's length", () => {
    expect(checkLine("a ".repeat(500)).pieces.map((p) => p.text).join("").length).toBeLessThanOrEqual(MAX_LINE);
  });
});
