import { describe, expect, it } from "vitest";
import { actorFor, matchMood, readStyle, scoreMood, type Mood } from "@/lib/chalk";

describe("actorFor", () => {
  it("keeps the mixed style gentle with bad news", () => {
    const moods: Mood[] = ["idle", "reading", "backed", "missing", "listening", "waiting", "speaking"];
    expect(moods.map((m) => actorFor("mix", m))).toEqual(["playful", "playful", "playful", "calm", "calm", "calm", "calm"]);
  });
  it("lets a picked style act every mood", () => {
    expect(actorFor("cheeky", "missing")).toBe("cheeky");
    expect(actorFor("calm", "backed")).toBe("calm");
  });
});

it("reads only a known style from storage", () => {
  expect(readStyle("playful")).toBe("playful");
  expect(readStyle("rude")).toBe("mix");
  expect(readStyle(null)).toBe("mix");
});

it("shows a score or a match only as good as it is", () => {
  expect([5, 3.5, 3, 2.5, 1].map(scoreMood)).toEqual(["backed", "backed", "idle", "idle", "missing"]);
  expect(matchMood(4, 0)).toBe("backed");
  expect(matchMood(2, 2)).toBe("idle");
  expect(matchMood(1, 3)).toBe("missing");
  expect(matchMood(0, 0)).toBe("idle");
});
