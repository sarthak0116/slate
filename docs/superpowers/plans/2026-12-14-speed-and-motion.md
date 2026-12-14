# Speed and Motion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cut round trips at the API, proxy and web layers, and add short place and version transitions.

**Architecture:** API: connection recycling instead of pre-ping, and a per-process "recently upserted" map in `current_user`. Proxy: `getClaims()`. Web: `PinnedResumeProvider` fetches the list from the Supabase session in parallel with `/v1/me` and holds a per-user resume cache; React `ViewTransition` for motion.

**Tech Stack:** FastAPI, SQLAlchemy 2, psycopg 3, pytest; Next.js 16, React 19.3 (`ViewTransition`), @supabase/ssr, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-14-speed-and-motion-design.md`

## Global Constraints

- No new dependencies.
- The user id still comes only from a verified token.
- Recently-upserted window: 300 seconds. Map bounded to 10,000 entries (cleared when full).
- `pool_recycle=300`; `connect_args={"connect_timeout": 10, "keepalives": 1, "keepalives_idle": 30, "keepalives_interval": 10, "keepalives_count": 3}`, only for `postgresql+psycopg` URLs.
- Transitions ≤ 250 ms; off under `prefers-reduced-motion: reduce`.
- Baseline (before): cold load to resume shown 8.8 s; tab switch 820 ms; `/v1/me` 1.2 s; `/v1/resumes` 2.3 s; `/v1/resumes/{id}` 2.3–4.6 s.

## Review Focus

1. Account switch in one tab: the resume cache must not show the previous person's resume. Pinned by the cache's per-user test.
2. An email added to a guest (upgrade) must reach the users row even within 5 minutes. Pinned by `test_upsert_again_when_email_changes`.
3. An expired or forged cookie under `getClaims()` must still redirect `/app` to `/signin`. Pinned by the existing guard e2e (`guard.spec.ts`).
4. Navigating during a running transition must not leave the old place visible or block clicks. Pinned by the shell e2e clicking through all places.
5. A stale `/v1/resumes` answer started from the session token must be dropped if `/v1/me` then signs the tab out. Pinned by the existing 401 shell test.

---

### Task 1: API round trips

**Files:** Modify `api/slate/db/engine.py`, `api/slate/api/auth.py`. Test: `api/tests/test_auth_upsert.py` (new), existing suite.

**Interfaces:** Produces `RecentUsers` in `slate/api/auth.py`: `seen(principal: Principal, now: float) -> bool` returns True when the same (id, email, is_anonymous) was recorded within 300 s; `record(principal, now) -> None`. One instance on `app.state.recent_users`.

- [ ] **Step 1: Failing tests** `test_first_call_upserts`, `test_skips_within_window`, `test_upsert_again_after_window`, `test_upsert_again_when_email_changes`, `test_upsert_again_when_anonymity_changes`, `test_bounded` (pure `RecentUsers` tests); `test_make_engine_recycles_without_preping` (`engine.pool._recycle == 300`, `engine.pool._pre_ping is False`).
- [ ] **Step 2: Run** `cd api && uv run pytest tests/test_auth_upsert.py -q` → FAIL.
- [ ] **Step 3: Implement**; `current_user` skips the upsert when `seen`, else upserts then `record`s.
- [ ] **Step 4: Run** the full API suite with `TEST_DATABASE_URL` → PASS; `uv run ruff check && uv run ruff format --check && uv run mypy slate` clean.
- [ ] **Step 5: Commit** "Recycle database connections and skip repeat user upserts".

### Task 2: Proxy without a network call

**Files:** Modify `web/src/proxy.ts`. Test: `web/tests/unit/proxy.test.ts`, `web/tests/e2e/guard.spec.ts`.

- [ ] **Step 1:** Read `tests/unit/proxy.test.ts`; adapt its Supabase stub to `getClaims` (assert `getUser` is not called), see it fail.
- [ ] **Step 2: Implement** `const { data } = await supabase.auth.getClaims(); routeFor(path, Boolean(data?.claims))`.
- [ ] **Step 3: Run** `pnpm test` and `pnpm e2e tests/e2e/guard.spec.ts` → PASS.
- [ ] **Step 4: Commit** "Check the session locally in the proxy".

### Task 3: Web loading

**Files:** Modify `web/src/lib/pinnedResume.tsx`, `web/src/components/app/resume/ResumePlace.tsx`, `web/src/components/app/ContextBar.tsx`, `web/src/app/theme.css`. Create `web/src/lib/resumeCache.ts`. Test: `web/tests/unit/resumeCache.test.ts`.

**Interfaces:** `createResumeCache(): { get(userId: string, id: string): Resume | undefined; put(userId: string, r: Resume): void }` — a cache keyed by user; `put` for a new user drops every other user's entries. Provider exposes `cache` on the ready state. List fetch starts from `supabase.auth.getSession()`'s token, tagged by the session's user id, and is dropped if that id differs from `/v1/me`'s.

- [ ] **Step 1: Failing tests** `returns what was put for the same user`, `misses for another user`, `forgets the previous user when a new one puts`.
- [ ] **Step 2: Implement** cache, parallel list, `ResumeView` reads cache before fetching and writes after; skeleton markup (`.skel`) for the Resume place and context bar.
- [ ] **Step 3: Run** `pnpm lint && pnpm test && pnpm exec tsc --noEmit` and `pnpm e2e tests/e2e/resume.spec.ts tests/e2e/shell.spec.ts` → PASS.
- [ ] **Step 4: Commit** "Load the resume list alongside sign-in and keep versions in memory".

### Task 4: Motion

**Files:** Modify `web/next.config.ts` (`experimental.viewTransition: true`), `web/src/app/app/layout.tsx` (wrap the place in `<ViewTransition>`), `ResumePlace.tsx` (version switch in `startTransition` + `ViewTransition` key), `web/src/app/theme.css` (`::view-transition-*` rules, chip and highlight easing, reduced-motion off).

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Verify** `pnpm build`, full `pnpm e2e`, screenshots mid-transition.
- [ ] **Step 3: Commit** "Ease between places and versions".

### Task 5: Measure

- [ ] Re-run the baseline script with the same guest; record before/after in the PR body.
