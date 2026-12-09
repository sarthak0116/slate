# App Shell and Sign-in Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Real sign-in (guest, 6-digit email code, Google) and the five-place app shell with the pinned context bar, so later agent steps land in rooms that already exist.

**Architecture:** Next.js 16 App Router in `web/`. `@supabase/ssr` keeps a cookie session; `src/proxy.ts` refreshes it and guards `/app/*`. The browser calls the FastAPI service with `Authorization: Bearer <access token>`; `/v1/me` is the source of who the app thinks you are. The API gains CORS for the web origin and nothing else.

**Tech Stack:** Next.js 16.5, React 19, TypeScript, `@supabase/supabase-js`, `@supabase/ssr`, Vitest (unit), Playwright (`@playwright/test`, end to end against slate-dev), FastAPI `CORSMiddleware`.

**Spec:** `docs/superpowers/specs/2026-12-08-app-shell-and-sign-in-design.md` (and `docs/superpowers/specs/2026-12-06-auth-and-data-design.md` for guest rules).

## Global Constraints

- Read `web/node_modules/next/dist/docs/` before writing Next code (`web/AGENTS.md`). Request interception lives in `web/src/proxy.ts`, not `middleware.ts`.
- Follow `web/DESIGN.md`: Funnel Display / Funnel Sans, display weight 400, two verdict colours only for proof, one action colour per theme, paper stays paper, flat chrome. Reuse `theme.css` tokens and classes; the app's look is the direction the owner picks in Task 1.
- Exact copy: "Start with your resume", "Waiting for you", "Not built yet", "No resume yet", "No role yet", "Create an account to use this", "Google sign-in is not set up yet".
- No fake data: no skill counts, scores, drafts or interview results anywhere in the app until their agent exists.
- Text-only rendering: never `dangerouslySetInnerHTML` for user or API text.
- Signing out clears all private state in the tab (SPEC.md 4.9 rule).
- Web reads `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `NEXT_PUBLIC_API_URL` (default `http://localhost:8000`) from `web/.env.local`. No secrets in web code or CI.
- Stay out of `api/slate/domain/`, `api/slate/llm/`, `api/tests/domain/`, `api/tests/llm/`, `api/pyproject.toml` and `api/slate/settings.py` (another session owns them). CORS uses the existing `Settings.cors_origins`.
- Commit messages: a plain imperative sentence, no prefix. Branch `feat/app-shell`.

## Review Focus

1. Session gone mid-visit (cookie cleared or refresh token revoked) on `/app/*`: the next navigation redirects to `/signin`, with no redirect loop. Test in Task 3.
2. API down or `/v1/me` failing: the shell shows "Slate can't reach its server right now." and a retry, not a blank screen; a 401 signs the tab out to `/signin`. Test in Task 5.
3. `/start` while already signed in with an account: no new guest is created, it goes to `/app/resume`. Test in Task 4.
4. Wrong or expired email code, or a double submit: a readable message, the code step stays, one request in flight. Test in Task 6.
5. Switching identity (sign out, then start as guest): the shell never shows the previous person's email or id, even if an old `/v1/me` response arrives late. Test in Task 7.

---

### Task 0: Owner setup (owner does these)

- [ ] Supabase, Authentication, Emails, "Magic Link": replace the body with a message containing `{{ .Token }}` (the 6-digit code), not `{{ .ConfirmationURL }}`.
- [ ] Supabase, Authentication, Emails, "Change Email Address": the same, a body containing `{{ .Token }}` (a guest upgrading by email gets this template; its default has only `{{ .ConfirmationURL }}`).
- [ ] Supabase, Authentication, Sign In / Providers: Email on; anonymous sign-ins on (done); "Allow manual linking" on.
- [ ] Optional now: a Google OAuth client from Google Cloud, entered under Providers, Google, with redirect `http://localhost:3000/auth/callback` added to Authentication, URL Configuration, Redirect URLs.
- [ ] `web/.env.local` with the two public values from Supabase's Connect panel (Framework tab) and `NEXT_PUBLIC_API_URL=http://localhost:8000`.

### Task 1: Mockups and the owner's pick

**Files:** Create `web/public/mockups/app-shell/` (static HTML/CSS, deleted after the pick), Modify `web/DESIGN.md` (new "App" section).

- [ ] Build 3 directions inside the existing system, each showing Home (first visit and "Waiting for you" states), Resume as an empty place page, and sign-in, at 1440 px and 390 px, in light and dark. Directions differ in how the shell sits around the page (bar and tabs treatment, context bar, card layout of the six agents), not in brand.
- [ ] Show them to the owner (browser tab or screenshots) and stop until the owner picks one.
- [ ] Write the pick into `web/DESIGN.md` under "App": shell layout, context bar, tab bar, agent card on Home, lock treatment, empty and "Not built yet" states. Delete the mockups folder.
- [ ] Commit: "Record the app shell direction".

### Task 2: CORS on the API

**Files:** Create `api/slate/api/cors.py`. Modify `api/slate/api/app.py`. Test: `api/tests/test_cors.py`.

**Interfaces:** Produces: the API answers browser requests from each origin in `Settings.cors_origins`.

- [ ] Write the tests with `create_app(settings)` where `settings.cors_origins == ["http://localhost:3000"]`:
  - `test_allowed_origin_preflight`: `OPTIONS /v1/me` with `Origin: http://localhost:3000`, `Access-Control-Request-Method: GET`, `Access-Control-Request-Headers: authorization` returns 200 with `access-control-allow-origin: http://localhost:3000` and `authorization` in `access-control-allow-headers`.
  - `test_other_origin_refused`: the same preflight from `http://evil.example` has no `access-control-allow-origin` header.
  - `test_no_credentials`: no `access-control-allow-credentials` header on the allowed response.
- [ ] Run them and see them fail.
- [ ] Add `class SettingsCors` (pure ASGI) in `api/slate/api/cors.py` and install it in `create_app`. Requests without an `Origin` header pass straight through. On the first request with one, it builds Starlette's `CORSMiddleware` around the app from `scope["app"].state.settings` (or `Settings()` when unset, the same lazy rule as `get_settings`) and delegates to it from then on. `CORSMiddleware` options: `allow_origins=settings.cors_origins`, methods `GET, POST, PUT, PATCH, DELETE`, headers `Authorization, Content-Type`, `allow_credentials=False`. Existing tests that call `create_app()` with no settings send no `Origin` and stay unaffected.
- [ ] Run the API suite, ruff and mypy. Expected: all pass.
- [ ] Commit: "Allow the web app's origin to call the API".

### Task 3: Supabase session, route guard and test tooling

**Files:** Modify `web/package.json`. Create `web/src/lib/supabase/client.ts`, `web/src/lib/supabase/server.ts`, `web/src/lib/routes.ts`, `web/src/proxy.ts`, `web/vitest.config.ts`, `web/playwright.config.ts`, `web/tests/unit/routes.test.ts`, `web/tests/e2e/guard.spec.ts`. Modify `.github/workflows/ci.yml` (add `pnpm test` to the web job).

**Interfaces:**
- Produces: `createBrowserSupabase(): SupabaseClient` (client.ts), `createServerSupabase(): Promise<SupabaseClient>` (server.ts, reads and writes cookies via `next/headers`).
- Produces: `routeFor(pathname: string, signedIn: boolean): { redirect: string } | null` in `routes.ts`: `/app` and anything under it without a session goes to `/signin`; `/signin` with a session goes to `/app`; everything else `null`.
- Produces: scripts `pnpm test` (Vitest) and `pnpm e2e` (Playwright). Playwright `webServer` starts `pnpm dev` on 3000 and the API with `uv run uvicorn slate.api.app:create_app --factory --port 8000` from `../api`.

- [ ] Install `@supabase/supabase-js`, `@supabase/ssr`; dev: `vitest`, `@playwright/test` (resolve `@/` the same way `tsconfig.json` does).
- [ ] Write `routes.test.ts`: `routeFor("/app", false)` → `{ redirect: "/signin" }`; `routeFor("/app/roles", false)` → `/signin`; `routeFor("/signin", true)` → `{ redirect: "/app" }`; `routeFor("/", false)` and `routeFor("/", true)` → `null`; `routeFor("/application", false)` → `null` (prefix must match a path segment). See it fail.
- [ ] Implement `routeFor`, the two Supabase helpers and `proxy.ts` (refresh the session with `getUser()` as `@supabase/ssr` documents, then apply `routeFor`; matcher skips `_next`, static files and `/mockups`).
- [ ] Write `guard.spec.ts`: with no cookies, visiting `/app/drafts` ends on `/signin` (Review Focus 1); after starting a guest (use `/start` once Task 4 exists; until then mark the second case `test.fixme`), clearing cookies and reloading `/app` ends on `/signin` within one redirect.
- [ ] Run `pnpm test`, `pnpm lint`, `pnpm exec tsc --noEmit`. Expected: pass.
- [ ] Commit: "Add the Supabase session and the app route guard".

### Task 4: Guest entry at /start

**Files:** Create `web/src/app/start/route.ts`, `web/tests/e2e/start.spec.ts`. Modify `web/src/components/Nav.tsx`, `Hero.tsx`, `Closing.tsx` (every "Start with your resume" and "Create account" link points to `/start`; "Sign in" stays `/signin`).

**Interfaces:** Consumes `createServerSupabase()`. Produces `GET /start`: no session → `signInAnonymously()` then 303 to `/app/resume`; any session → 303 to `/app/resume` without creating a user.

- [ ] Write `start.spec.ts` at 1440 and 390: from `/`, click the hero "Start with your resume", land on `/app/resume`; the account menu says "Guest". Second case: visit `/start` twice in one context; the guest id shown in the account menu (from `/v1/me`, Task 5) is the same both times (Review Focus 3). See it fail.
- [ ] Implement the route and update the links. On a Supabase error, redirect to `/signin?error=guest` and show "Guest sign-in is not available right now. Sign in with email instead." on the card.
- [ ] Run the spec (needs Task 5's shell for the menu; implement Tasks 4 and 5 before running it green), then remove the `fixme` in `guard.spec.ts` and run it.
- [ ] Commit: "Start a guest session from every Start with your resume link".

### Task 5: The app shell and the five places

**Files:** Create `web/src/app/app/layout.tsx`, `web/src/app/app/page.tsx` (Home), `web/src/app/app/{resume,roles,drafts,interview}/page.tsx`, `web/src/components/app/{TopBar,ContextBar,TabBar,AccountMenu,AgentCard,AccountOnly,NotBuilt}.tsx`, `web/src/lib/api.ts`, `web/src/lib/me.tsx`, `web/tests/unit/api.test.ts`, `web/tests/e2e/shell.spec.ts`. Modify `web/src/app/theme.css` (app section, per the pick in `web/DESIGN.md`).

**Interfaces:**
- Produces: `apiFetch<T>(path: string, token: string, init?: RequestInit): Promise<T>` in `api.ts`, throwing `ApiError { status: number; code: string; message: string }` built from the API's error shape; network failure throws `ApiError` with `status: 0`, `code: "network"`.
- Produces: `MeProvider` and `useMe(): { state: "loading" } | { state: "ready"; me: Me } | { state: "error"; retry: () => void }` in `me.tsx`, where `Me = { id: string; email: string | null; isAnonymous: boolean }`. A 401 calls `signOut()` and goes to `/signin`.
- Produces: `<AccountOnly>` renders its children for accounts and, for guests, a lock with "Create an account to use this" that opens the account menu's upgrade view.

- [ ] Write `api.test.ts` (mock `fetch`): an `{"error":{"code":"account_required","message":"Create an account to use this."}}` 403 throws `ApiError` with those fields; a rejected fetch throws `status: 0, code: "network"`; the `Authorization` header is `Bearer <token>`. See it fail.
- [ ] Implement `api.ts` and `me.tsx`. `useMe` ignores a response whose token is no longer the session's current access token (stale-response guard, Review Focus 5).
- [ ] Write `shell.spec.ts` at 1440 and 390, as a guest from `/start`: the five places are reachable (top bar at 1440, tab bar at 390) and each URL loads; the context bar reads "No resume yet" and "No role yet"; Home shows only the "Start with your resume" card; Resume, Roles and Drafts show "Not built yet"; Interview shows the lock with "Create an account to use this"; with the API stopped (route `**/v1/me` aborted), the shell shows "Slate can't reach its server right now." and a retry button (Review Focus 2). See it fail.
- [ ] Build the layout, bars, places and states to the recorded direction.
- [ ] Run `pnpm test`, `pnpm e2e`, lint, tsc, build. Expected: pass.
- [ ] Commit: "Add the app shell with its five places".

### Task 6: Real sign-in card and Google callback

**Files:** Modify `web/src/components/AuthCard.tsx`. Create `web/src/lib/authErrors.ts`, `web/src/app/auth/callback/route.ts`, `web/tests/unit/authErrors.test.ts`, `web/tests/e2e/signin.spec.ts`.

**Interfaces:**
- Produces: `authMessage(error: { message?: string; code?: string; status?: number }): string` in `authErrors.ts`.
- Produces: `GET /auth/callback?code=…` exchanges the code for a session and 303s to `/app` (or `/signin?error=google` on failure).

- [ ] Write `authErrors.test.ts`: code `otp_expired` or message "Token has expired or is invalid" → "That code is wrong or has expired. Send a new one."; status 429 or code `over_email_send_rate_limit` → "Too many codes sent. Wait a minute and try again."; message containing "provider is not enabled" → "Google sign-in is not set up yet"; anything else → "Sign-in didn't work. Try again." See it fail.
- [ ] Implement `authMessage`. Wire the card: "Email me a code" calls `signInWithOtp({ email, options: { shouldCreateUser: true, data: name ? { name } : undefined } })`; the code step calls `verifyOtp({ email, token, type: "email" })` and goes to `/app`; buttons disable while a request is in flight (Review Focus 4); "Continue with Google" calls `signInWithOAuth({ provider: "google", options: { redirectTo: origin + "/auth/callback" } })`; add a "Continue as guest" link to `/start`. Remove the "not connected" status lines.
- [ ] Write `signin.spec.ts`: "Continue as guest" lands on `/app/resume`; a bad code shape ("12a") shows the field error without a network call. Email delivery and Google are checked by hand (spec).
- [ ] Run unit, e2e, lint, tsc. Expected: pass.
- [ ] Commit: "Connect the sign-in card to Supabase".

### Task 7: Account menu: sign out and guest upgrade

**Files:** Modify `web/src/components/app/AccountMenu.tsx`. Create `web/tests/e2e/account.spec.ts`.

**Interfaces:** Consumes `useMe()`, `createBrowserSupabase()`. Produces the menu: accounts see their email and "Sign out"; guests see "Guest", "Create an account" (email code via `updateUser({ email })` then `verifyOtp({ email, token, type: "email_change" })`; Google via `linkIdentity({ provider: "google" })`) and "Sign out".

- [ ] Write `account.spec.ts`: as a guest, "Sign out" lands on `/`, then `/app` redirects to `/signin`; then "Start with your resume" again shows "Guest" with a different id than before, and the old id never appears (Review Focus 5). See it fail.
- [ ] Implement. Sign out: `supabase.auth.signOut()`, clear the `MeProvider` state and any in-memory caches, then `window.location.assign("/")` (a full load drops every client state).
- [ ] Run unit, e2e, lint, tsc, build. Expected: pass. By hand: guest, then "Create an account" with the owner's email, keeps the same id in `/v1/me` and `isAnonymous` turns false.
- [ ] Commit: "Add sign out and guest upgrade to the account menu".

### Task 8: Docs and spec order

**Files:** Modify `SPEC.md` (section 9: the order becomes 1 Skeleton, 2 App shell and sign-in, 3 Resume, 4 Roles (jobs, targets, roadmap), 5 Drafts and gate, 6 Interview, 7 AI drafts, 8 CLI, 9 Deploy, 10 Data controls; each step ships its API and its screen), `docs/setup.md` (web section: `web/.env.local`, the Task 0 dashboard steps, `pnpm dev`, `pnpm test`, `pnpm e2e`), `web/PRODUCT.md` (Capabilities: sign-in works; the agents are not built yet), `web/README.md` (same).

- [ ] Follow `docs/setup.md` from a fresh clone to a guest landing on `/app/resume`. Expected: works as written.
- [ ] Commit: "Document the web setup and reorder the build plan".
