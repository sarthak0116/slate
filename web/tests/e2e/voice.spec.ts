import { expect, test, type Page } from "@playwright/test";
import { GUEST_STATE } from "./guest";
import { reply, withAccount } from "./interviewApi";

test.use({
  storageState: GUEST_STATE,
  permissions: ["microphone", "camera"],
  launchOptions: { ...(process.env.EXE ? { executablePath: process.env.EXE } : {}), args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
});

test("interview: a spoken answer sends its words and five numbers, and no sound", async ({ page }) => {
  const sent = await withAccount(page, "voice");
  const bodies: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") bodies.push(r.headers()["content-type"] ?? "");
  });
  await page.goto("/app/interview?id=11111111-1111-4111-8111-111111111111");
  await page.getByRole("button", { name: "Start speaking" }).click();
  await page.waitForTimeout(3500); // the browser's fake microphone beeps once a second
  await page.getByRole("button", { name: "Stop" }).click();
  await page.getByLabel("Your answer, as text").fill("I um joined two tables");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByText("Words a minute").first()).toBeVisible();
  expect(Object.keys(sent[0].deliveryMetrics!).sort()).toEqual(["fillerWords", "pauseRatio", "pitchRange", "volumeVariation", "wordsPerMinute"]);
  expect(sent[0].deliveryMetrics!.fillerWords).toBe(1);
  expect(bodies.every((type) => type.includes("json")), "no audio upload").toBe(true);
});

/** A browser that reads aloud (at once, noting what) and hears "I joined two tables" on this device. */
async function talkingBrowser(page: Page) {
  await page.addInitScript(() => {
    const read: string[] = [];
    const voices = [{ name: "Test voice", lang: "en-IN", localService: true, voiceURI: "test", default: true }];
    class Utterance {
      onstart?: () => void;
      onend?: () => void;
      constructor(public text: string) {}
    }
    class Recognition {
      onresult?: (e: unknown) => void;
      static available = async () => "available";
      start() {
        setTimeout(() => this.onresult?.({ results: [Object.assign([{ transcript: "I um joined two tables" }], { isFinal: true })] }), 500);
      }
      abort() {}
    }
    const define = (name: string, value: unknown) => Object.defineProperty(window, name, { value, configurable: true, writable: true });
    define("readAloud", read);
    define("SpeechSynthesisUtterance", Utterance);
    define("SpeechRecognition", Recognition);
    define("speechSynthesis", {
      getVoices: () => voices,
      addEventListener() {},
      removeEventListener() {},
      cancel() {},
      speak(u: Utterance) {
        read.push(u.text);
        setTimeout(() => (u.onstart?.(), setTimeout(() => u.onend?.(), 400)), 50);
      },
    });
    // The fake microphone beeps for ever, so its sound is let through for two seconds only.
    const real = AnalyserNode.prototype.getFloatTimeDomainData;
    const born = new WeakMap<AnalyserNode, number>();
    AnalyserNode.prototype.getFloatTimeDomainData = function (samples) {
      if (!born.has(this)) born.set(this, performance.now());
      real.call(this, samples);
      const loud = performance.now() - born.get(this)! < 2000;
      samples.forEach((_, i) => (samples[i] = loud ? 0.2 * Math.sin(i / 20) : 0));
    };
  });
}
const readAloud = (page: Page) => page.evaluate(() => (window as unknown as { readAloud: string[] }).readAloud);

test("interview: hands-free reads the question, listens, sends after a silence and goes on", async ({ page }) => {
  test.setTimeout(60_000);
  const sent = await withAccount(page, "voice");
  await talkingBrowser(page);
  await page.goto("/app/interview?id=11111111-1111-4111-8111-111111111111");
  await expect.poll(() => readAloud(page)).toContain("Walk me through a SQL query you wrote.");
  await page.getByRole("button", { name: "Hands-free" }).click();

  await expect(page.getByText("Stop talking for a while")).toBeVisible();
  await expect(page.getByText("I um joined two tables"), "the words show while they are spoken").toBeVisible();
  await expect(page.getByText("Sending your answer in")).toBeVisible({ timeout: 10_000 });
  expect(sent).toHaveLength(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("2 of 5", { timeout: 10_000 });
  expect(sent[0].answer).toBe("I um joined two tables");
  expect(sent[0].deliveryMetrics!.fillerWords).toBe(1);

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("How would you check a dataset?", { timeout: 12_000 });
  await expect(page.getByRole("button", { name: "Stop", exact: true }), "listening again by itself").toBeVisible();
});

test("interview: without hands-free, the words show while speaking", async ({ page }) => {
  await withAccount(page, "voice");
  await talkingBrowser(page);
  await page.goto("/app/interview?id=11111111-1111-4111-8111-111111111111");
  await page.getByRole("button", { name: "Start speaking" }).click();
  await expect(page.getByText("I um joined two tables")).toBeVisible();
});

test("interview: on a video call it asks, listens and goes on, and scores wait for the end", async ({ page }) => {
  test.setTimeout(90_000);
  const started: Record<string, unknown>[] = [];
  const sent = await withAccount(page, "voice", started);
  await talkingBrowser(page);
  await page.goto("/app/interview");
  await page.getByRole("button", { name: "Start the video call" }).click();
  await expect.poll(() => page.getByLabel("Your camera").evaluate((v: HTMLVideoElement) => v.videoWidth)).toBeGreaterThan(0);
  expect(started[0]).toMatchObject({ mode: "voice", jobId: null });
  await expect(page.getByText("The posting says “SQL reports”.")).toBeVisible();
  await expect.poll(() => readAloud(page)).toContain("Hello, I am Slate. Let us start. Walk me through a SQL query you wrote.");
  await expect(page.getByLabel("Your answer").getByText("I um joined two tables")).toBeVisible();

  // The second question comes by itself, with no score between.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("How would you check a dataset?", { timeout: 20_000 });
  expect(sent[0].answer).toBe("I um joined two tables");
  await expect(page.getByText("of 5")).toHaveCount(0);
  await expect.poll(() => readAloud(page)).toContain("Thank you. How would you check a dataset?");

  const track = await page.getByLabel("Your camera").evaluateHandle((v: HTMLVideoElement) => (v.srcObject as MediaStream).getTracks()[0]);
  await page.getByRole("button", { name: "End call" }).click();
  await expect(page.getByRole("heading", { name: "Your answers" })).toBeVisible();
  expect(await track.evaluate((t) => t.readyState), "the camera goes off with the call").toBe("ended");
});

test("interview: one started in writing can go on out loud or on a video call", async ({ page }) => {
  await withAccount(page, "text");
  await talkingBrowser(page);
  await page.goto("/app/interview?id=11111111-1111-4111-8111-111111111111");
  await expect(page.getByRole("textbox", { name: "Your answer" })).toBeVisible();
  await page.getByRole("button", { name: "Out loud" }).click();
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  await page.getByRole("button", { name: "Video call" }).click();
  await expect(page.getByRole("button", { name: "End call" })).toBeVisible();
  await expect(page.getByLabel("Your camera")).toBeVisible();
});

test("interview: when the browser's speech service fails on a call, it says so and takes typing", async ({ page }) => {
  await withAccount(page, "voice");
  await talkingBrowser(page);
  await page.addInitScript(() => {
    class Broken {
      onerror?: (e: unknown) => void;
      onend?: () => void;
      static available = async () => "available";
      start() {
        setTimeout(() => (this.onerror?.({ error: "network" }), this.onend?.()), 300);
      }
      abort() {}
    }
    Object.defineProperty(window, "SpeechRecognition", { value: Broken });
  });
  await page.goto("/app/interview");
  await page.getByRole("button", { name: "Start the video call" }).click();
  await expect(page.getByText("open Slate in Chrome")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("textbox", { name: "Your answer" })).toBeVisible();
  await expect(page.getByLabel("Your camera")).toBeVisible();
});

test("interview: a call opened again waits to be joined, and can be answered in writing", async ({ page }) => {
  const sent = await withAccount(page, "voice"); // a browser that cannot write down what is said
  // The test tool's own scripts count as a touch of the page, so it is told that nobody has touched it.
  await page.addInitScript(() => Object.defineProperty(navigator, "userActivation", { value: { hasBeenActive: false } }));
  await page.goto("/app/interview?id=11111111-1111-4111-8111-111111111111&call=1");
  await expect(page.getByLabel("Your camera")).toHaveCount(0);
  await page.getByRole("button", { name: "Join the call" }).click();
  await page.getByRole("textbox", { name: "Your answer" }).fill("I joined two tables.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("How would you check a dataset?");
  expect(sent[0]).toMatchObject({ answer: "I joined two tables.", deliveryMetrics: null });
});

test("interview: not yet holds a hands-free answer, and reading can be turned off", async ({ page }) => {
  test.setTimeout(60_000);
  const sent = await withAccount(page, "voice");
  await talkingBrowser(page);
  await page.goto("/app/interview");
  await page.getByRole("radio", { name: "Out loud" }).check();
  await page.getByRole("button", { name: "Start the interview" }).click();
  await page.getByRole("button", { name: "Slate’s voice" }).click();
  await page.getByRole("menuitemradio", { name: "Off" }).click();
  await expect(page.getByRole("button", { name: "Hands-free" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Read it again" })).toHaveCount(0);
  await page.getByRole("button", { name: "Hands-free" }).click();
  await page.getByRole("button", { name: "Not yet" }).click({ timeout: 10_000 });
  await page.waitForTimeout(6000);
  expect(sent).toHaveLength(0);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByLabel("What Slate heard")).toHaveValue("I um joined two tables");
});

/** A quarter of a second of silence, as a WAV file. */
function silence() {
  const wav = Buffer.alloc(44 + 4000);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + 4000, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(4000, 40);
  return wav;
}

/** Slate's natural voices: each question asked for, and whether they work. */
async function naturalVoices(page: Page) {
  const speech = { asked: [] as unknown[], works: true };
  await page.route("**/v1/interview/*/speech", (r) => {
    if (r.request().method() === "OPTIONS") return reply(r, null);
    speech.asked.push(r.request().postDataJSON());
    if (!speech.works) return reply(r, { error: { code: "speech_unavailable", message: "" } }, 503);
    return r.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "http://localhost:3000" }, contentType: "audio/wav", body: silence() });
  });
  return speech;
}

test("interview: a natural voice reads, and this device's voice takes over when it fails", async ({ page }) => {
  await withAccount(page, "voice", [], ["Asha", "Ravi"]);
  await talkingBrowser(page);
  const speech = await naturalVoices(page);
  await page.goto("/app/interview");
  await expect(page.getByText("A voice service reads the questions aloud")).toBeVisible();
  await page.getByRole("button", { name: "Start the video call" }).click();
  await expect(page.getByText("Your turn."), "it listens once the sound has ended").toBeVisible({ timeout: 10_000 });
  expect(speech.asked).toEqual([{ position: 0, part: "call", voice: "Asha" }]);
  expect(await readAloud(page)).toEqual([]);

  speech.works = false;
  await expect.poll(() => readAloud(page), { timeout: 20_000 }).toEqual(["Thank you. How would you check a dataset?"]);
  await page.getByRole("button", { name: "Slate’s voice" }).click();
  await expect(page.getByText("Asha can’t speak right now")).toBeVisible();
});

test("interview: the voice can be changed in the middle, and the question is read again in the new one", async ({ page }) => {
  await withAccount(page, "voice", [], ["Asha", "Ravi"]);
  await talkingBrowser(page);
  const speech = await naturalVoices(page);
  await page.goto("/app/interview?id=11111111-1111-4111-8111-111111111111");
  await expect.poll(() => speech.asked).toEqual([{ position: 0, part: "question", voice: "Asha" }]);
  const voice = page.getByRole("button", { name: "Slate’s voice" });
  await expect(voice).toHaveText(/Asha/);
  await voice.click();
  await expect(page.getByRole("menuitemradio", { name: "Asha" })).toBeFocused();
  await page.getByRole("menuitemradio", { name: "Ravi" }).click();
  await expect(voice).toHaveText(/Ravi/);
  await expect.poll(() => speech.asked).toHaveLength(2);
  expect(speech.asked[1]).toEqual({ position: 0, part: "question", voice: "Ravi" });

  // While the person talks, a new voice waits for the next question.
  await page.getByRole("button", { name: "Start speaking" }).click();
  await voice.click();
  await page.getByRole("menuitemradio", { name: "Asha" }).click();
  await page.waitForTimeout(1000);
  await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
  expect(speech.asked).toHaveLength(2);
});

test("landing: the microphone check measures a voice and sends nothing", async ({ page }) => {
  await page.goto("/");
  const section = page.locator("#interview");
  await section.scrollIntoViewIfNeeded();
  await expect(section.getByText("Nothing you say leaves this page.")).toBeVisible();
  const posts: string[] = [];
  page.on("request", (r) => r.method() !== "GET" && posts.push(r.url()));
  await section.getByRole("button", { name: "Answer out loud" }).click();
  await page.waitForTimeout(3500);
  await section.getByRole("button", { name: "Stop" }).click();
  await expect(section.getByRole("status")).toContainText("You spoke for");
  expect(posts.filter((u) => !u.includes("__nextjs"))).toEqual([]);
});
