import type { Page, Route } from "@playwright/test";

// Mock interviews need an account, and tests can only make guests. So the page is told it has an account, and
// `/v1/interview` is answered here in the API's shapes. The scoring itself is covered by the API's tests.

const CORS = {
  "Access-Control-Allow-Origin": "http://localhost:3000",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
};
export const reply = (route: Route, json: unknown, status = 200) =>
  route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: CORS }) : route.fulfill({ status, headers: CORS, json });

const review = (score: number) => ({
  score,
  reasons: ["Long enough to assess (12 words).", "Gives no evidence or outcome."],
  feedback: "The answer identifies an action, but gives no clear evidence.",
  strengths: ["Identified at least one concrete action."],
  improvements: ["Add a verifiable outcome."],
  followUp: null,
});

type Sent = { answer: string; position: number; deliveryMetrics: Record<string, number> | null };

export async function withAccount(page: Page, mode: "text" | "voice", started: unknown[] = [], natural: string[] = [], past: { id: string }[] = []) {
  const sent: Sent[] = [];
  const turns: Record<string, unknown>[] = [];
  let ended = false;
  const QUESTIONS = ["Walk me through a SQL query you wrote.", "How would you check a dataset?"];
  const session = () => {
    ended ||= sent.length === QUESTIONS.length; // the last answer ends it
    const position = sent.length;
    const pending = { position, question: QUESTIONS[position], topic: position ? "data quality" : "sql", isFollowUp: false, why: position ? null : "The posting says “SQL reports”." };
    return {
      id: "11111111-1111-4111-8111-111111111111", role: "Data Analyst", roleKey: "data_analyst", mode, coachMode: "deterministic_fallback",
      carriedWeakAreas: ["sql"], ended, questionCount: QUESTIONS.length,
      turns: ended ? turns : [...turns, { ...pending, answer: null, review: null, deliveryMetrics: null, delivery: null }],
      currentQuestion: ended ? null : pending,
    };
  };
  await page.addInitScript(() => {
    // The headless test browser has no speech recognition behind the API it exposes, and dies when asked about it.
    Object.assign(window, { SpeechRecognition: undefined, webkitSpeechRecognition: undefined });
  });
  await page.route("**/v1/me", (r) => reply(r, { id: "22222222-2222-4222-8222-222222222222", email: "asha@example.com", isAnonymous: false, welcomed: true }));
  await page.route("**/v1/speech", (r) => reply(r, { voices: natural }));
  await page.route("**/v1/interview**", (r) => reply(r, past));
  await page.route("**/v1/interview/**", async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return reply(route, null);
    const path = new URL(req.url()).pathname;
    if (req.method() === "DELETE") {
      past = past.filter((s) => !path.endsWith(s.id));
      return route.fulfill({ status: 204, headers: CORS });
    }
    if (path.endsWith("/mock")) started.push(req.postDataJSON());
    if (path.endsWith("/answer")) {
      const body = req.postDataJSON() as Sent;
      const asked = session().currentQuestion!;
      turns.push({
        ...asked, answer: body.answer, review: review(2), deliveryMetrics: body.deliveryMetrics,
        delivery: body.deliveryMetrics && { score: 3, note: "", improvements: ["Keep filler words limited."], method: "rule_based" },
      });
      sent.push(body);
      return reply(route, session());
    }
    if (path.endsWith("/end")) {
      ended = true;
      return reply(route, {
        session: session(),
        feedback: {
          summary: "", averageScore: turns.length ? 2 : 0, weakAreas: turns.length ? ["sql"] : [], strengths: [], improvements: ["Add a verifiable outcome."],
          reviews: turns, coachMode: "deterministic_fallback", carriedWeakAreas: [],
        },
      });
    }
    return reply(route, session(), path.endsWith("/mock") ? 201 : 200);
  });
  return sent;
}
