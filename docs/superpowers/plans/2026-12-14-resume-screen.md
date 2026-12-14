# Resume Screen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Resume place's "Not built yet" with the real screen: upload or paste, paper beside skill chips, skill review that saves a new version, and a version menu in the context bar.

**Architecture:** Pure helpers and API types in `web/src/lib/resume.ts` (unit-tested). A `PinnedResumeProvider` under `MeProvider` owns the version list and the pinned resume id for the whole app, with stale-response guards. The Resume page is client components under `web/src/components/app/resume/` that call `apiFetch` with the token `MeProvider` already holds.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, plain CSS in `web/src/app/theme.css`, Vitest, Playwright. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-14-resume-screen-design.md`

## Global Constraints

- No new dependencies: `web/package.json` stays unchanged.
- All user, resume and API text rendered as React text, never `dangerouslySetInnerHTML`.
- Line indexes match the API: `sourceText.split("\n")`, 0-based. Do not split on `\r\n` or trim lines.
- Copy, verbatim from the spec: "Start with your resume"; "Guests keep one resume. Sign in to keep more."; "Found on your resume"; "Not counted, check these"; "you said so"; "Count it, I said so"; "Dismiss"; "Review skills"; "Upload a new resume"; "Read my resume"; "Save as v{n}"; "Added skills are marked 'you said so', never as from your resume. Approved drafts on v{n} go back to draft."; empty paper: "Your resume will sit here as paper, each proving line marked."
- Limits shown: "PDF up to 5 MB and 20 pages, or paste the text."
- Colours from tokens only: `--sl-proved` (teal) for proved lines and chips, `--sl-missing` (red) for uncertain. Fonts and spacing from existing tokens in `theme.css`.
- Layout works at 1440 px, 390 px and 320 px.
- Pinned resume key in `localStorage`: `slate:pinned-resume:{userId}`.
- Review request body always `confirm: []` and `confirmed: true`.

## Review Focus

1. A resume pasted with Windows line endings (`\r\n`): the highlighted line must be the one the API named. Pinned by `sourceLines` test "keeps \r on lines so indexes match the API".
2. A skill with `line: null` (self-reported, or a phrase the API could not place): chip still renders, selecting it scrolls nothing and throws nothing. Pinned by the e2e review step (an added skill is selected after save).
3. A pinned id in `localStorage` that no longer exists in the list, or was written for another user: the newest version is pinned instead. Pinned by `pickPinned` tests.
4. Switching versions quickly: a late answer for the previous version must not paint the page. Pinned by the provider's request tagging (Task 2) and the e2e version-switch step that checks v1's skill set after switching from v2.
5. Review that both removes and re-adds the same skill: must not send a `conflicting_review` request. Pinned by `reviewBody` test "adding a removed skill un-removes it".

---

### Task 1: Resume types and pure helpers

**Files:**
- Create: `web/src/lib/resume.ts`
- Test: `web/tests/unit/resume.test.ts`

**Interfaces:**
- Produces:
  - Types mirroring the API (camelCase): `ResumeSkill { skill; source: "known_phrase" | "skills_list" | "user_statement"; reviewStatus: "not_reviewed" | "user_confirmed" | "self_reported"; evidence: string; line: number | null }`, `UncertainSkill { skill; source; evidence; reason; line: number | null }`, `Resume { id; parentId: string | null; rootId; version: number; createdAt: string; sourceSha256; sourceText; name: string | null; skills: ResumeSkill[]; uncertainSkills: UncertainSkill[] }` (education/experience fields typed but unused), `ResumeListItem { id; parentId; rootId; version; createdAt; name; skillCount: number }`.
  - `sourceLines(text: string): string[]`
  - `type ReviewDraft = { removed: Set<string>; counted: Set<string>; dismissed: Set<string>; added: string[] }` (keys are skill names as the API returns them)
  - `emptyReview(): ReviewDraft`
  - `reviewBody(d: ReviewDraft): { confirm: string[]; remove: string[]; add: string[]; confirmed: true }`
  - `reviewChanged(d: ReviewDraft): boolean`
  - `pickPinned(list: ResumeListItem[], storedId: string | null): string | null`
  - `pinKey(userId: string): string`
  - `isSelfReported(s: ResumeSkill): boolean` (`source === "user_statement"`)

- [ ] **Step 1: Write the failing tests**

```ts
describe("sourceLines", () => {
  it("splits on \\n with 0-based indexes", () => expect(sourceLines("a\nb\n\nc")).toEqual(["a", "b", "", "c"]));
  it("keeps \\r on lines so indexes match the API", () => expect(sourceLines("a\r\nb")).toEqual(["a\r", "b"]));
});
describe("reviewBody", () => {
  it("sends removed found skills and dismissed uncertain ones in remove", () => {
    const d = emptyReview(); d.removed.add("Tableau"); d.dismissed.add("Docker");
    expect(reviewBody(d)).toEqual({ confirm: [], remove: ["Docker", "Tableau"], add: [], confirmed: true });
  });
  it("sends counted uncertain skills and typed skills in add, trimmed, deduped case-insensitively", () => {
    const d = emptyReview(); d.counted.add("Docker"); d.added.push(" Git ", "git");
    expect(reviewBody(d).add).toEqual(["Docker", "Git"]);
  });
  it("adding a removed skill un-removes it", () => {
    const d = emptyReview(); d.removed.add("SQL"); d.added.push("sql");
    expect(reviewBody(d)).toEqual({ confirm: [], remove: [], add: [], confirmed: true });
  });
  it("ignores blank typed skills", () => { const d = emptyReview(); d.added.push("  "); expect(reviewChanged(d)).toBe(false); });
});
describe("pickPinned", () => {
  const list = [{ id: "v2" }, { id: "v1" }] as ResumeListItem[]; // newest first, as the API returns
  it("keeps a stored id that is in the list", () => expect(pickPinned(list, "v1")).toBe("v1"));
  it("falls back to the newest when the stored id is gone", () => expect(pickPinned(list, "x")).toBe("v2"));
  it("falls back to the newest with nothing stored", () => expect(pickPinned(list, null)).toBe("v2"));
  it("is null with no resumes", () => expect(pickPinned([], "v1")).toBeNull());
});
it("pinKey is per user", () => expect(pinKey("u1")).toBe("slate:pinned-resume:u1"));
```

- [ ] **Step 2: Run to verify failure** — `cd web && pnpm test tests/unit/resume.test.ts` → FAIL (module not found).
- [ ] **Step 3: Implement `web/src/lib/resume.ts`.** `reviewBody`: `remove` = sorted (`removed` ∪ `dismissed`) minus any name whose lowercase matches an `add` entry; `add` = `counted` then trimmed `added`, deduped by lowercase keeping first spelling, minus any name already found (lowercase) and not removed. Sort `remove` alphabetically; keep `add` in insertion order.
- [ ] **Step 4: Run** — `pnpm test tests/unit/resume.test.ts` → PASS.
- [ ] **Step 5: Commit** — `git add web/src/lib/resume.ts web/tests/unit/resume.test.ts && git commit -m "Add resume types and the review and pinning helpers"`

---

### Task 2: Pinned resume provider and the version menu

**Files:**
- Modify: `web/src/lib/me.tsx` (ready state carries the token)
- Create: `web/src/lib/pinnedResume.tsx`
- Modify: `web/src/app/app/layout.tsx` (wrap in `PinnedResumeProvider` inside `MeProvider`)
- Modify: `web/src/components/app/ContextBar.tsx` (resume item becomes a menu)
- Modify: `web/src/app/theme.css` (menu styles, next to `.ctx`)
- Modify: `web/tests/e2e/shell.spec.ts` only if a locator breaks (the shared guest still has no resume, so "No resume yet" stays true)

**Interfaces:**
- Consumes: Task 1 `ResumeListItem`, `pickPinned`, `pinKey`; `apiFetch`, `ApiError` from `web/src/lib/api.ts`.
- Produces:
  - `MeState` ready variant becomes `{ state: "ready"; me: Me; token: string }`; `load` sets `token: forToken`.
  - `usePinnedResume(): PinnedState` where `PinnedState = { state: "loading" } | { state: "error"; retry: () => void } | { state: "ready"; list: ResumeListItem[]; pinnedId: string | null; pin: (id: string) => void; refresh: (pinId?: string) => Promise<void>; token: string; userId: string }`.
  - `refresh(pinId?)` reloads `GET /v1/resumes`; if `pinId` is given it is pinned after the reload (used after create and review).
  - `ContextBar` resume item: a button `aria-haspopup="menu"` labelled `Resume: v{n} ({d MMM})`, menu items `v{version} · {d MMM} · {skillCount} skills`, and "Upload a new resume" linking to `/app/resume?new=1`. With no resumes it stays plain text "No resume yet".

- [ ] **Step 1: Thread the token.** In `me.tsx` add `token` to the ready state; update any `state === "ready"` reader that destructures it (`grep -rn '"ready"' web/src`). Run `pnpm exec tsc --noEmit` → clean.
- [ ] **Step 2: Implement `PinnedResumeProvider`.** On each `me` ready change: if `me.id` differs from the last user, reset to loading. Fetch the list with a request tag `{ userId, token }`; drop the answer if the tag no longer matches the current one (ref). Read `localStorage[pinKey(me.id)]`, choose with `pickPinned`, write the choice back. `pin(id)` writes `localStorage` and state. Errors other than 401 go to the error state with `retry`.
- [ ] **Step 3: Wire layout and context bar.** Menu closes on Escape, outside click and selection; keyboard reachable; date formatted with `toLocaleDateString("en-GB", { day: "numeric", month: "short" })`.
- [ ] **Step 4: Verify** — `pnpm lint && pnpm test && pnpm exec tsc --noEmit` → clean; `pnpm e2e tests/e2e/shell.spec.ts` → PASS (context bar still says "No resume yet" for the shared guest).
- [ ] **Step 5: Commit** — `git commit -m "Pin one resume version for the whole app and list versions in the context bar"`

---

### Task 3: Empty state, paste and PDF upload

**Files:**
- Create: `web/src/components/app/resume/ResumePlace.tsx` (client; picks empty, view or review state)
- Create: `web/src/components/app/resume/NewResume.tsx` (tabs, textarea, drop zone, submit)
- Modify: `web/src/app/app/resume/page.tsx` (render `ResumePlace`; drop the `NotBuilt` import)
- Modify: `web/src/app/theme.css` (`.resume`, `.resume__paper`, `.resume__side`, drop zone, tabs)

**Interfaces:**
- Consumes: Task 2 `usePinnedResume`; Task 1 `Resume`.
- Produces: `ResumePlace` shows `NewResume` when the list is empty or the URL has `?new=1`; after a 201 it calls `refresh(resume.id)` and clears `?new`.
  - Paste: `POST /v1/resumes` with `Content-Type: application/json`, body `{ text }`.
  - PDF: `POST /v1/resumes/pdf` with `FormData` field `file`; no Content-Type header set by hand. Client-side: refuse non-PDF and files over 5 MB before sending, with the limits line as the message.
  - Errors: `ApiError.message` shown as text in a `role="alert"` element; `guest_limit` shows "Guests keep one resume. Sign in to keep more." with a link to the account menu's sign-in path (`/signin`).
  - Guests always see the guest note under the form (`me.isAnonymous`).

- [ ] **Step 1: Build `NewResume` and `ResumePlace` empty branch** with the copy from Global Constraints. Submit disabled while empty or sending; button reads "Reading…" while sending.
- [ ] **Step 2: Verify manually** with `pnpm dev` and the API running: paste text as a fresh guest → page leaves the empty state and the context bar shows `Resume: v1`. A second paste via "Upload a new resume" shows the guest-limit line.
- [ ] **Step 3: Verify** — `pnpm lint && pnpm exec tsc --noEmit` → clean.
- [ ] **Step 4: Commit** — `git commit -m "Read a pasted or uploaded resume on the Resume place"`

---

### Task 4: Paper beside the skills

**Files:**
- Create: `web/src/components/app/resume/Paper.tsx` (`{ lines: string[]; proved: Set<number>; uncertain: Set<number>; selectedLine: number | null }`)
- Create: `web/src/components/app/resume/SkillChips.tsx` (`{ resume: Resume; selected: string | null; onSelect: (skill: string) => void }`)
- Modify: `web/src/components/app/resume/ResumePlace.tsx` (view branch: fetch `GET /v1/resumes/{pinnedId}`, tagged `{ userId, resumeId }`, drop mismatched answers)
- Modify: `web/src/app/theme.css`

**Interfaces:**
- Consumes: Task 1 `sourceLines`, `isSelfReported`; Task 2 `usePinnedResume`.
- Produces: `Paper` renders one `<div data-line={i}>` per line (empty lines keep height); proved lines get class `is-proved`, uncertain `is-uncertain`, selected `is-selected`, and the selected line is scrolled into view (`scrollIntoView({ block: "center", behavior: "smooth" })`, honouring `prefers-reduced-motion`). `SkillChips` renders chips as `<button aria-pressed>` in "Found on your resume" and "Not counted, check these" groups; self-reported chips show "you said so"; uncertain chips show their `reason`. Header: `name ?? "Your resume"`, meta `v{version} · {skills.length} skills · {date}`; buttons "Review skills" and "Upload a new resume".
- Layout: two columns (paper ~1.25fr, side ~1fr) above 900 px; below it, chips first then paper.

- [ ] **Step 1: Build `Paper`, `SkillChips` and the view branch.**
- [ ] **Step 2: Verify manually** at 1440, 390 and 320 px: selecting "SQL" marks its line and scrolls to it; a CRLF paste highlights the same line the API names.
- [ ] **Step 3: Verify** — `pnpm lint && pnpm exec tsc --noEmit` → clean.
- [ ] **Step 4: Commit** — `git commit -m "Show the resume as paper beside its skills"`

---

### Task 5: Review mode

**Files:**
- Create: `web/src/components/app/resume/Review.tsx` (`{ resume: Resume; onDone: (saved: Resume | null) => void }`)
- Modify: `web/src/components/app/resume/ResumePlace.tsx`
- Modify: `web/src/app/theme.css`

**Interfaces:**
- Consumes: Task 1 `ReviewDraft`, `emptyReview`, `reviewBody`, `reviewChanged`; Task 2 `refresh`.
- Produces: side column swaps to "Review skills" while the paper stays. Found chips toggle `removed` (struck through). Uncertain chips offer "Count it, I said so" / "Dismiss" (mutually exclusive, toggle off on second tap). A text input plus "Add" appends to `added`, shown as chips with "you said so". Warning and "Save as v{version+1}" from Global Constraints; save disabled unless `reviewChanged`. Save posts `POST /v1/resumes/{id}/review` with `reviewBody(draft)` (JSON), then `refresh(saved.id)` and `onDone(saved)`. Cancel calls `onDone(null)`. API errors shown as text in `role="alert"`.

- [ ] **Step 1: Build `Review` and wire it.**
- [ ] **Step 2: Verify manually**: remove one skill and add "Git" → lands on v2, "Git" shows "you said so" and selecting it throws nothing; context bar lists v2 and v1.
- [ ] **Step 3: Verify** — `pnpm lint && pnpm test && pnpm exec tsc --noEmit` → clean.
- [ ] **Step 4: Commit** — `git commit -m "Review skills into a new resume version"`

---

### Task 6: End-to-end test and docs

**Files:**
- Create: `web/tests/e2e/resume.spec.ts`
- Modify: `web/README.md` (Resume works; other agents not built)
- Modify: `web/src/components/app/NotBuilt.tsx` only if `outline` is now unused (remove the prop if nothing passes it)

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Write `resume.spec.ts`.** Each viewport (1440×900, 390×844) starts its own fresh guest with `page.goto("/start")` in a new context (do **not** use `GUEST_STATE`: the shared guest must stay resume-free for `shell.spec.ts`). Reuse the dev-badge hiding `beforeEach` from `shell.spec.ts`. Paste this text:

```
Priya Raman
Skills: Python, SQL, Excel, Tableau
Experience
Data Intern, Zeta Analytics (6 months)
Built weekly SQL reports for 4 teams in Power BI
Cleaned survey data with pandas; currently learning Docker
Education
B.Tech CSE, IIITM Gwalior, 2025
```

  Assertions:
  - "Found on your resume" lists Python, SQL, Power BI; "Not counted, check these" lists Docker.
  - Click the SQL chip → `aria-pressed="true"` and the paper's `.is-selected` line contains "SQL".
  - Context bar shows `Resume: v1`.
  - Review: remove Tableau, add "Git", save → context bar shows `Resume: v2`; Git chip contains "you said so"; Tableau chip absent.
  - Context bar menu → choose v1 → Tableau chip present again, Git absent.
  - "Upload a new resume", paste any text, submit → alert contains "Guests keep one resume".
- [ ] **Step 2: Run** — `pnpm e2e` → all PASS (needs the API and Supabase per `docs/setup.md`).
- [ ] **Step 3: Full check** — `pnpm lint && pnpm test && pnpm exec next typegen && pnpm exec tsc --noEmit && pnpm build` → clean.
- [ ] **Step 4: Commit** — `git commit -m "Test the Resume place end to end and update the web readme"`
