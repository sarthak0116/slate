# Speed and motion

Status: approved 2026-12-14. Owner's request: "optimise the app and make animations between pages smooth and overall app more responsive."

## Why

The app feels stuck. Measured against slate-dev (database in Sydney, ~290 ms per round trip from the owner's machine):

- Every API call: a pool pre-ping, then a user upsert in its own transaction, then the route's transaction. Five or more round trips, about 2 s per call. A new connection costs 1 to 5.6 s, and a pooled connection idle for about an hour can hang for minutes.
- Every navigation under `/app` runs `supabase.auth.getUser()` in `proxy.ts`, a network call to Supabase Auth: 300 to 900 ms per tab switch.
- The Resume place loads serially (`/v1/me`, then `/v1/resumes`, then `/v1/resumes/{id}`) behind a blank desk, and refetches the same immutable version on every visit.
- Places swap with no transition.

## Goals

- Fewer round trips per API call; no multi-minute hang after idle.
- Tab switches that don't wait on Supabase.
- Resume place: list loads alongside `/v1/me`; a version seen once shows at once on return; a skeleton instead of blank while loading.
- Smooth, short transitions between places and when switching versions, off under `prefers-reduced-motion`.

## Non-goals

- Moving the database region or changing hosting.
- New dependencies (no animation library, no data-fetching library).
- Changing what any screen shows or does.

## Anti-goals

- Weakening auth: the user id still comes only from a verified token; route guards still redirect.
- Showing another person's cached data after an account switch.
- Showy motion: nothing over ~250 ms, nothing that delays input.

## Approaches considered

- **Chosen:** fix the round trips at each layer (API, proxy, web) and use React's built-in `ViewTransition` with Next's `experimental.viewTransition`. Biggest win for the least code, no dependencies.
- An animation library (framer-motion): richer choreography, but a new dependency for what CSS view transitions already do.
- Client data library (SWR/React Query) for caching: more machinery than one immutable-by-id cache needs.

## Design

- **API**
  - `make_engine`: drop `pool_pre_ping`; add `pool_recycle=300` and psycopg `connect_args` (`connect_timeout=10`, TCP keepalives 30/10/3).
  - `current_user`: skip the user upsert when the same id, email and anonymity were upserted in this process within the last 5 minutes (bounded in-memory map). The first call per user still writes; behaviour of `last_seen_at` becomes 5-minute resolution.
- **Proxy:** `supabase.auth.getClaims()` instead of `getUser()`. It verifies the JWT locally against cached JWKS (asymmetric keys) and refreshes the session when needed; a missing or invalid token still counts as no session.
- **Web data**
  - `PinnedResumeProvider` starts `/v1/resumes` as soon as the Supabase session gives a token, not after `/v1/me`.
  - A per-user resume cache (by id) in the provider; `ResumeView` reads it first. Cleared when the user changes.
  - Skeletons for the Resume place and the context bar while loading.
- **Motion**
  - Place changes: a ~200 ms crossfade with a small rise, via `ViewTransition` around the desk body.
  - Version switch: a crossfade of the paper and chips.
  - Chips and the paper's highlight ease in; `prefers-reduced-motion: reduce` turns transitions off.

## Verification

- Before and after numbers: API time per call (`/v1/me`, `/v1/resumes`), navigation time between places, time to a loaded Resume place.
- API unit tests for the upsert skip (writes once, writes again after 5 minutes or on a changed email); web unit test for the cache's per-user reset.
- Full `pnpm e2e` and the API suite pass.
- Screenshots or a recording of the transitions for the owner.
