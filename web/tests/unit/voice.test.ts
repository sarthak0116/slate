import { describe, expect, it } from "vitest";
import { clock, countFillers, countWords, detectPitch, exampleFrames, measure, rms, sendsIn, speechSpan, traceBars, type Frame } from "@/lib/voice";

/** 50 ms frames: `pattern` is a string of "x" (speech) and "." (silence), one a frame. */
const frames = (pattern: string, loud = 0.2, room = 0.002): Frame[] =>
  [...pattern].map((c, i) => ({ at: i * 50, level: c === "x" ? loud : room, pitch: c === "x" ? 120 + (i % 5) * 10 : null }));

const sine = (hz: number, rate = 48_000, n = 2048, gain = 0.3) =>
  Float32Array.from({ length: n }, (_, i) => gain * Math.sin((2 * Math.PI * hz * i) / rate));

describe("the numbers a spoken answer sends", () => {
  it("leaves the silence before and after the answer out of the pauses", () => {
    expect(speechSpan(frames("....xxxxx.....xxxxx....."))!.pauseRatio).toBeCloseTo(5 / 15);
    expect(speechSpan(frames("........"))).toBeNull();
  });

  it("counts pace over the time spoken", () => {
    // 41 frames of speech span 2 seconds; 5 words in 2 seconds is 150 a minute.
    const m = measure(frames("....." + "x".repeat(41) + "....."), "I built weekly SQL reports")!;
    expect(m.wordsPerMinute).toBe(150);
    expect(m.pauseRatio).toBe(0);
    expect(m.volumeVariation).toBe(0);
    expect(m.pitchRange).toBe(40);
  });

  it("sends nothing when there was no real speech", () => {
    expect(measure(frames("..x.."), "um")).toBeNull();
    expect(measure([], "")).toBeNull();
  });

  it("stays inside the API's bounds however odd the input", () => {
    const m = measure(frames("x".repeat(30)), "word ".repeat(5000))!;
    expect(m.wordsPerMinute).toBe(600);
    expect(Number.isInteger(m.fillerWords)).toBe(true);
  });

  it("hears a quiet speaker in a noisy room", () => {
    expect(speechSpan(frames("....xxxxx.....xxxxx.....", 0.06, 0.02))!.pauseRatio).toBeCloseTo(5 / 15);
  });
});

describe("words", () => {
  it("counts fillers, and not the words that only look like them", () => {
    expect(countFillers("Um, I basically, you know, uh built it. Ummm.")).toBe(5);
    expect(countFillers("The umbrella error was right, so I like it.")).toBe(0);
    expect(countWords("I didn’t use Node.js, 5 times")).toBe(7);
  });
});

describe("pitch", () => {
  it("finds the voice's own pitch, not a multiple of it", () => {
    for (const hz of [95, 140, 220, 310]) expect(Math.abs(detectPitch(sine(hz), 48_000)! - hz)).toBeLessThan(hz * 0.02);
  });
  it("gives none for silence or noise", () => {
    expect(detectPitch(new Float32Array(2048), 48_000)).toBeNull();
    let seed = 1;
    const noise = Float32Array.from({ length: 2048 }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.4);
    expect(detectPitch(noise, 48_000)).toBeNull();
  });
  it("measures loudness", () => expect(rms(sine(100, 48_000, 48_000, 1))).toBeCloseTo(Math.SQRT1_2, 3));
});

describe("the trace", () => {
  it("draws one bar a slice, loudest at full height", () => {
    const bars = traceBars(frames("xx..xx.."), 4);
    expect(bars).toHaveLength(4);
    expect(bars[0]).toBe(1);
    expect(bars[1]).toBeLessThan(0.05);
  });
  it("never draws more bars than there are readings", () => {
    expect(traceBars(frames("xx"), 90)).toHaveLength(2);
    expect(traceBars([], 90)).toEqual([]);
  });
  it("tells the time", () => expect(clock(65_400)).toBe("1:05"));
});

it("the example answer reads as speech with pauses", () => {
  const span = speechSpan(exampleFrames())!;
  expect(span.pauseRatio).toBeGreaterThan(0.1);
  expect(span.pauseRatio).toBeLessThan(0.45);
});

describe("when a hands-free answer sends itself", () => {
  const second = 20; // frames
  const said = "x".repeat(2 * second);
  const quiet = (s: number) => ".".repeat(s * second);

  it("waits through a pause to think", () => {
    expect(sendsIn(frames(said + quiet(3)))).toBeNull();
  });

  it("counts down after four quiet seconds, and is due after eight", () => {
    expect(sendsIn(frames(said + quiet(5)))).toBe(3);
    expect(sendsIn(frames(said + quiet(8)))).toBe(0);
  });

  it("stops counting when the person goes on", () => {
    expect(sendsIn(frames(said + quiet(6) + "xx"))).toBeNull();
  });

  it("never sends before anything was said", () => {
    expect(sendsIn(frames(quiet(20)))).toBeNull();
    expect(sendsIn([])).toBeNull();
  });

  it("holds when told not yet, until the person has spoken again", () => {
    const held = 7000;
    expect(sendsIn(frames(said + quiet(9)), held)).toBeNull();
    expect(sendsIn(frames(said + quiet(6) + said + quiet(8)), held)).toBe(0);
  });
});
