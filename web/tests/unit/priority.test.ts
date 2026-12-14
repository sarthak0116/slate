import { describe, expect, it } from "vitest";
import { priority } from "@/lib/priority";

describe("priority", () => {
  it("is high for 10 points or more", () => {
    expect(priority(20)).toBe("high");
    expect(priority(10)).toBe("high");
  });

  it("is medium from 5 to 9 points", () => {
    expect(priority(9)).toBe("medium");
    expect(priority(5)).toBe("medium");
  });

  it("is low under 5 points", () => {
    expect(priority(4)).toBe("low");
    expect(priority(1)).toBe("low");
  });
});
