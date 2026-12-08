# Slate: app shell and sign-in

Date: 2026-12-08. Owner: Sarthak. Step 1 of the feature-by-feature build (approach A below).

## Why

The landing page promises six agents at work on a resume. A visitor who clicks "Start with your resume" or "Sign in" today reaches a fake form and nothing behind it. This step gives Slate a real front door and the rooms the six agents will live in, so every later step (resume, roles, drafts, interview) lands in a place that already exists and can be demoed as soon as it is built.

## What the owner decided

1. **Organisation (approved 2026-12-08).** One resume, aimed at one role at a time. Both stay pinned at the top of every screen. Five places:

   | Place | Holds | Agents |
   |---|---|---|
   | Home | The six agent cards from the landing page, showing real status | all |
   | Resume | Upload, parsed skills tied to their lines, skill review, versions | 1 |
   | Roles | Sample jobs and pasted job descriptions ranked by match; a role's page holds its match, gaps and roadmap | 2, 6 |
   | Drafts | Draft list, editor with claim checks inline, approve, export | 3, 4 |
   | Interview | Practise for the pinned role, past sessions, weak spots | 5 |

   Desktop: a top bar with the five places and the account menu, and under it the context bar ("Resume: v3 (12 Dec) ▾ · Aiming at: Data Analyst, Acme ▾"). Phone: the context bar collapses to one tappable row, and the five places move to a bottom tab bar.

   Home puts "Waiting for you" first (the one thing that needs the person), then the other cards. On a first visit Home shows a single card, "Start with your resume"; each other card appears once its step is possible.

2. **Build order: approach A, one feature at a time, server and screen together.** Step 1 (this doc) is the app shell and sign-in. Then Resume, Roles (matching, pasted targets, roadmap), Drafts (claim checks, approval, export), Interview. SPEC.md section 9 is reordered to match.

3. **Sign-in (from the sign-in design, 2026-12-06).** Guests first through Supabase anonymous sign-in. Google and a 6-digit email code; no passwords. A guest who adds Google or an email keeps the same user id and all data.

4. **Look.** The app follows the landing page's design system (`web/DESIGN.md`: Funnel Display and Funnel Sans, the two verdict colours, one action colour, paper stays paper, flat chrome). Before any screen is built, the owner picks a direction from mockups of Home, a place page and sign-in at desktop and phone widths (owner's standing rule: show mockups before committing to a look).

## Approaches considered (build order)

- **A. One feature at a time, server and screen together (picked).** Each step is usable and demoable when done, and nothing unbuilt is shown as working.
- B. Server first as SPEC.md had it (phases 2 to 8 API only, screens last). Safest logic, but nothing new to see for a long time.
- C. Every screen first on fake data. Fastest to look at, but screens get built against guessed contracts that SPEC.md wants generated from the API; rework expected.

## Goals for this step

- A visitor can continue as a guest, sign in with an email code, or sign in with Google, and land in the app.
- "Start with your resume" anywhere on the landing page starts a guest session and opens Resume, with no sign-in form in the way. A visitor who is already signed in goes straight there.
- The five places exist with the pinned context bar, at 1440 px and 390 px (down to 320 px).
- Home shows the first-visit state. Places whose agent is not built yet say so plainly ("Not built yet").
- Guest limits are visible: account-only actions show a lock and "Create an account to use this". The account menu offers a guest "Create an account" (email code or Google), which keeps the same id.
- Sign out clears all private state in the tab and returns to the landing page.
- The web app calls the API with the Supabase access token, and `/v1/me` drives who the app thinks you are.

## Non-goals

- Any agent's real work (parsing, matching, drafts, interview, roadmap). Those are the next steps.
- Cloudflare Turnstile, the 7-day guest cleanup job, and production email delivery. They come with deployment.
- Account deletion and data export (SPEC.md phase 12).
- A new visual identity. The app extends the landing page's system.

## Anti-goals

- Anything unbuilt that looks like it works: no fake skill counts, scores or drafts on Home.
- A generic SaaS dashboard look (sidebar plus teal plus stat tiles). The owner rejected that once.
- A sign-in wall in front of a first-time visitor who only wants to try Slate.

## Constraints

- Next.js 16.5 App Router. Its request interception file is `proxy.ts` (formerly middleware); read `web/node_modules/next/dist/docs/` before writing Next code, per `web/AGENTS.md`.
- Sessions use `@supabase/ssr` with cookies. The browser and server read `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from `web/.env.local` (public values). The API keeps using the root `.env`.
- The API must allow the web origin: wire `CORSMiddleware` from the existing `Settings.cors_origins` (allow `Authorization` and `Content-Type`, no cookies).
- Supabase's built-in email reaches only the project team's addresses, a few per hour. Fine for the owner's testing; real students need an email service later.
- The email template must send the code, not a link: the owner edits Authentication, then Emails, then "Magic Link" to show `{{ .Token }}`.
- Google needs an OAuth client from Google Cloud, entered in Supabase by the owner. Until then the Google button reports "Google sign-in is not set up yet" instead of failing silently.
- Guest to account keeps the id: email through `updateUser({ email })` plus the code (type `email_change`); Google through `linkIdentity` (needs manual linking turned on in Supabase).
- SPEC.md rules that apply here: text-only rendering, stale-response guards, signing out or switching accounts clears private state.

## Routes (builder may adjust names)

- `/` landing (exists). `/signin` sign-in (exists, becomes real).
- `/start`: starts a guest session if there is none, then redirects to `/app/resume`. Every "Start with your resume" link points here.
- `/app` Home, `/app/resume`, `/app/roles`, `/app/drafts`, `/app/interview`. No session: redirect to `/signin`. A signed-in visitor on `/signin` goes to `/app`.
- `/auth/callback` for the Google redirect.

## Verification

- Playwright at 1440 px and 390 px, run locally against slate-dev: landing, then "Start with your resume", lands on Resume as a guest; `/v1/me` reports `isAnonymous: true`; a lock shows on an account-only action; sign out returns to the landing page and `/app` then redirects to `/signin`.
- The email-code and Google paths are checked by hand by the owner (inbox and Google account needed).
- CI keeps lint, typegen, tsc and build for web, and the API suite. No Supabase secrets in CI.
- API: a test that the configured origin gets CORS headers and others do not.

## Left to the builder

- Component structure, where the session helpers live, and how the context bar stores the chosen resume and role (nothing to choose yet in this step; it shows "No resume yet" and "No role yet").
- The exact wording of empty and "Not built yet" states, within the honest-limits rule.
- Whether Playwright tests clean up the anonymous users they create in slate-dev.
