import { describe, expect, it } from "vitest";
import type { Resume } from "@/lib/resume";
import { createResumeCache } from "@/lib/resumeCache";

const resume = (id: string) => ({ id }) as Resume;

describe("resume cache", () => {
  it("returns what was put for the same user", () => {
    const cache = createResumeCache();
    cache.put("u1", resume("r1"));
    expect(cache.get("u1", "r1")?.id).toBe("r1");
  });

  it("misses for another user", () => {
    const cache = createResumeCache();
    cache.put("u1", resume("r1"));
    expect(cache.get("u2", "r1")).toBeUndefined();
  });

  it("forgets the previous user when a new one puts", () => {
    const cache = createResumeCache();
    cache.put("u1", resume("r1"));
    cache.put("u2", resume("r2"));
    expect(cache.get("u1", "r1")).toBeUndefined();
    expect(cache.get("u2", "r2")?.id).toBe("r2");
  });
});
