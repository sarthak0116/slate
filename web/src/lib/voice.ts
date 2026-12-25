/** What a spoken answer sounded like, worked out in the browser. Only `DeliveryMetrics` is ever sent. */

export type DeliveryMetrics = {
  wordsPerMinute: number;
  pauseRatio: number;
  fillerWords: number;
  volumeVariation: number;
  pitchRange: number;
};

/** One reading of the microphone: when (ms from the start), how loud (RMS, 0-1), and the pitch if voiced. */
export type Frame = { at: number; level: number; pitch: number | null };

const SILENCE = 0.012; // never call anything quieter than this speech, whatever the room
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

/** The frames' loudness, quietest first. A typed array sorts by number without calling back for each pair. */
const sortedLevels = (frames: Frame[]) => Float64Array.from(frames, (f) => f.level).sort();

function percentile(sorted: ArrayLike<number>, p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

/** The loudness above which a frame counts as speech: well over the room's own noise, well under the voice. */
export function speechThreshold(frames: Frame[]): number {
  const levels = sortedLevels(frames);
  const loud = percentile(levels, 0.9);
  // Someone who never pauses leaves no room noise to read, so the floor is never taken near the voice itself.
  const floor = Math.min(percentile(levels, 0.1), loud * 0.25);
  return Math.max(SILENCE, floor + (loud - floor) * 0.18);
}

export function countWords(text: string): number {
  return text.match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu)?.length ?? 0;
}

// Sounds and stock phrases only. "like", "so" and "right" are left out: a word count can't tell a filler from a real one.
const FILLERS = /\b(?:u+h+m*|u+m+|e+r+m*|h+m+|you know|i mean|sort of|kind of|basically|actually)\b/gi;

export function countFillers(text: string): number {
  return text.match(FILLERS)?.length ?? 0;
}

/** From the first spoken frame to the last: how much of it was speech, and for how long. Null with no speech. */
export function speechSpan(frames: Frame[], line = speechThreshold(frames)): { ms: number; pauseRatio: number } | null {
  const first = frames.findIndex((f) => f.level > line);
  if (first < 0) return null;
  const last = frames.findLastIndex((f) => f.level > line);
  const span = frames.slice(first, last + 1);
  const quiet = span.filter((f) => f.level <= line).length;
  return { ms: span[span.length - 1].at - span[0].at, pauseRatio: quiet / span.length };
}

/** The API's five numbers, inside its bounds. Null when there was too little speech to measure (under a second). */
export function measure(frames: Frame[], words: string): DeliveryMetrics | null {
  const line = speechThreshold(frames);
  const span = speechSpan(frames, line);
  if (!span || span.ms < 1000) return null;
  const levels = frames.filter((f) => f.level > line).map((f) => f.level);
  const mean = levels.reduce((a, b) => a + b, 0) / levels.length;
  const spread = Math.sqrt(levels.reduce((a, b) => a + (b - mean) ** 2, 0) / levels.length);
  const pitches = frames.flatMap((f) => (f.pitch !== null && f.level > line ? [f.pitch] : [])).sort((a, b) => a - b);
  return {
    wordsPerMinute: round(clamp((countWords(words) / span.ms) * 60_000, 0, 600), 1),
    pauseRatio: round(clamp(span.pauseRatio, 0, 1), 3),
    fillerWords: Math.min(1000, countFillers(words)),
    volumeVariation: round(clamp(spread / mean, 0, 1), 3),
    pitchRange: round(clamp(percentile(pitches, 0.9) - percentile(pitches, 0.1), 0, 500), 1),
  };
}

const HUSH_MS = 4000; // a pause to think is shorter than this
const SEND_MS = 4000; // and then there is this long to go on, or to say not yet

/** Hands-free: whole seconds until the answer is sent, 0 when it is due, null while the person is still talking, has said
 *  nothing, or has not spoken since `held` (when they said not yet, in ms from the start). */
export function sendsIn(frames: Frame[], held = -1): number | null {
  const line = speechThreshold(frames);
  const spoke = frames.findLast((f) => f.level > line);
  if (!spoke || spoke.at <= held) return null;
  const left = HUSH_MS + SEND_MS - (frames[frames.length - 1].at - spoke.at);
  return left > SEND_MS ? null : Math.max(0, Math.ceil(left / 1000));
}

export function rms(samples: Float32Array): number {
  let sum = 0;
  for (const s of samples) sum += s * s;
  return Math.sqrt(sum / samples.length);
}

/** The voice's pitch in Hz (70-400) by autocorrelation, or null when the frame is not clearly voiced. */
export function detectPitch(samples: Float32Array, sampleRate: number): number | null {
  const low = Math.floor(sampleRate / 400);
  const high = Math.min(Math.ceil(sampleRate / 70), Math.floor(samples.length / 2));
  const n = samples.length - high;
  let energy = 0;
  for (let i = 0; i < n; i++) energy += samples[i] * samples[i];
  if (energy / n < SILENCE * SILENCE) return null;
  // The energy of the stretch `lag` samples on: from one lag to the next a sample leaves it and another comes in.
  let other = 0;
  for (let i = 0; i < n; i++) other += samples[i + low] * samples[i + low];
  const scores: number[] = [];
  for (let lag = low; lag <= high; lag++) {
    if (lag > low) other += samples[lag + n - 1] * samples[lag + n - 1] - samples[lag - 1] * samples[lag - 1];
    let sum = 0;
    for (let i = 0; i < n; i++) sum += samples[i] * samples[i + lag];
    scores.push(sum / Math.sqrt(energy * other || 1));
  }
  const best = Math.max(...scores);
  if (best < 0.6) return null;
  // The first peak nearly as good as the best one: a later one is the same wave, two or three turns on.
  for (let i = 1; i < scores.length - 1; i++) {
    if (scores[i] >= best * 0.92 && scores[i] >= scores[i - 1] && scores[i] >= scores[i + 1]) return sampleRate / (i + low);
  }
  return null;
}

/** `count` bar heights (0-1) for the trace: the loudest frame in each slice. The scale is the voice's own. */
export function traceBars(frames: Frame[], count: number): number[] {
  if (frames.length === 0) return [];
  const loud = Math.max(0.04, percentile(sortedLevels(frames), 0.97));
  const bars: number[] = [];
  const step = Math.max(1, frames.length / count);
  for (let i = 0; i < Math.min(count, frames.length); i++) {
    const from = Math.floor(i * step);
    const to = Math.min(frames.length, Math.max(from + 1, Math.floor((i + 1) * step)));
    let most = 0;
    for (let k = from; k < to; k++) most = Math.max(most, frames[k].level);
    bars.push(clamp(most / loud, 0, 1));
  }
  return bars;
}

/** An example answer to draw before anyone has spoken: phrases of about two seconds with a pause after each. The same every time. */
export function exampleFrames(): Frame[] {
  const phrases = [34, 52, 28, 61, 40, 22, 55];
  const pauses = [9, 14, 7, 22, 10, 8, 0];
  const out: Frame[] = [];
  const push = (level: number) => out.push({ at: out.length * 50, level, pitch: null });
  phrases.forEach((n, p) => {
    for (let i = 0; i < n; i++) {
      const phrase = Math.sin((Math.PI * (i + 1)) / (n + 1)) ** 0.5; // rises in, falls away
      const syllable = 0.55 + 0.45 * Math.abs(Math.sin(i * 0.83 + p * 1.7)) * (0.7 + 0.3 * Math.sin(i * 2.9 + p));
      push(0.22 * phrase * syllable);
    }
    for (let i = 0; i < pauses[p]; i++) push(0.002);
  });
  return out;
}

export function clock(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
