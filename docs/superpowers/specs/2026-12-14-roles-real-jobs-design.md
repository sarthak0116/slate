# Roles screen with real jobs — design

Date: 2026-12-14. Status: draft for owner approval.

## Intent

Roles is where a student sees which real, open jobs fit their resume and what to learn to fit more of them. The owner does not want sample data: every listing on the screen must be a real posting from a real source. Students in placement season also have job descriptions from campus drives that no feed carries, so pasting one and seeing the fit is a first-class action, not a side feature.

This replaces the spec's "start with curated sample listings" (SPEC.md §2 non-goals, §4.2) and settles its open question "Real job source: which feed or API, and its terms of use?" (SPEC.md §9).

## Goals

- Real listings only, from two sources: the Adzuna India search API and public company career boards (Greenhouse, Lever, Ashby).
- Entry-level and internship listings only. Mid and senior roles are never shown.
- One screen: a card grid with filter chips, a paste tile, pasted jobs ranked with the rest, cards that open in place with their own fit and roadmap, and a strip that plans across everything in view.
- Each card is honest about where it came from and how fresh it is.

## Non-goals

- Scraping sites whose terms forbid it (Naukri, LinkedIn, Indeed). No HTML scraping of any site.
- Fetching the URL a student pastes. It stays display-only (SPEC.md §4.3).
- Applying through Slate, saving or bookmarking jobs, alerts.
- Showing listings outside India, except remote roles open to India.
- Drafts from a card (Drafts screen, phase 5) and deleting pasted jobs (data controls, phase 10).

## Anti-goals (a failure even if it works)

- Any sample, made-up or stale-presented-as-live listing on the screen.
- A student's search or click causing a call to Adzuna or a career board. Only the refresh job talks to outside sources, so nobody can spend the Adzuna quota or use the key through the app.
- Senior roles leaking in and showing a student a 20% match against skills a fresher is not expected to have.
- The look the owner rejected before: coloured left-border stripes, things popping in all at once, generic dashboard styling.

## Constraints

- Adzuna terms: register for a free key (evaluation tier); show the Adzuna attribution (logo, at least 116×23 px, with the word "Jobs" or the logo linking to Adzuna) wherever its jobs appear; do not contact listing third parties. Quotas reported by third parties are about 250 calls a day and 2,500 a month. The owner must check the current quota and commercial terms on developer.adzuna.com before real users, and register the key (`ADZUNA_APP_ID`, `ADZUNA_APP_KEY` in the repo-root `.env`, which is git-ignored).
- Adzuna search results carry a shortened description, so their skill lists are thinner than career-board listings, which have the full text.
- Public board endpoints (no key, read only):
  - Greenhouse `https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true`
  - Lever `https://api.lever.co/v0/postings/{slug}?mode=json`
  - Ashby `https://api.ashbyhq.com/posting-api/job-board/{name}`
- Probe on 2026-12-14: 29 boards had India openings (856 in total), but only 48 had entry-level titles, mostly non-tech. Most fresher tech listings will come from Adzuna.
- Existing rules hold: one route table, thin clients, deterministic matching (same input, same scores), `user_id` filtering, no-store, text never rendered as HTML, keys server-side.

## Approaches considered

1. **Adzuna only.** One key, broad India coverage, roles and cities searchable. Short descriptions mean fewer skills per listing.
2. **Company career boards only.** Free, keyless, full descriptions, straight from the employer. Covers only companies on those hiring systems, and those boards lean senior.
3. **JSearch (Google for Jobs).** Broadest coverage with full text, but about 200 free requests a month, then paid.

**Owner's choice: 1 + 2 combined.** Adzuna brings the volume of fresher roles; career boards bring full, first-party listings from known companies. Pasted job descriptions cover campus drives neither source has.

Screen layout: the owner picked a card grid over a list-beside-detail or a gaps-first page. Tabs were rejected, and the owner chose a mix of mockup options 1 and 2 ("one grid, everything is a card" plus "filter chips, cards open in place"). Option 3, a side rail, was dropped because it squeezes the grid and falls to the bottom on phones.

## Design

### 1. Getting listings in (API, refresh job)

- A refresh command, `uv run python -m slate.feeds.refresh`, pulls from every configured source, normalises the results and writes them to the existing `jobs` table. Run it by hand or from cron locally; scheduling in production belongs to the deploy phase. It runs at most every 6 hours.
- The source config lives in `api/slate/feeds/sources.json`, which the owner can edit:
  - **Boards:** the 29 confirmed boards, each with its hiring system, slug and display name: Greenhouse (razorpaysoftwareprivatelimited, groww, druva, hackerrank, rubrik, databricks, stripe, coinbase, twilio, mongodb, gitlab, elastic, airbnb, okta, inmobi), Lever (cred, zeta, paytm, meesho, fampay, pocketfm, hevodata), Ashby (sarvam, atlan, notion, openai, airwallex, composio, smallest).
  - **Adzuna queries:** about 10 fresher-oriented searches across India, for example "software engineer fresher", "software developer intern", "data analyst", "business analyst", "frontend developer", "backend developer", "machine learning intern", "data science intern", "graduate engineer trainee" and "qa engineer fresher". Each fetches up to 2 pages of 50 results. That is about 20 calls per refresh and about 80 a day at 4 refreshes.
- **Normalising each listing:**
  - Strip HTML to text. Use only the text, never render it.
  - Keep India listings and remote listings open to India. That means a city in the existing alias list, a known Indian city, "India", or "Remote" with India named.
  - Classify the level as intern, entry, mid or senior, using the title plus any experience range in the text ("0–2 years", "fresher", "new grad", "intern", "trainee" count as entry or intern; "senior", "staff", "lead", "manager", "II/III", or "3+ years" or more count as mid or senior). Store only intern and entry; drop the rest.
  - Extract skills from title and text with the existing `find_known_skills`, the same catalog the resume uses.
  - Record the deadline when the source states one, and the posted date.
  - The apply URL is the source's own listing URL (Adzuna's `redirect_url`).
- **Jobs table changes** (new migration): add `level` (`intern`/`entry`), `source_name` (display text, for example "Stripe careers page" or "Adzuna"), `posted_at` and `last_seen_at`. `source` becomes `greenhouse:stripe`, `lever:cred`, `ashby:sarvam` or `adzuna`. The same migration deletes the 5 sample rows, and the sample seed is removed from the code path (migration 0004 stays as history).
- **Freshness**, using the existing vocabulary:
  - A board fetch is a complete list of that company's openings. Listings missing after a successful fetch become `missing_after_complete_refresh` ("no longer listed"). A failed fetch marks that board's listings `fetch_failed` ("unknown").
  - An Adzuna search is not a complete list, so missing from one refresh proves nothing. Adzuna listings stay `present` while seen within the last 3 days. After that they show `unknown`, and they are deleted after 14 days unseen.
  - Listings that are no longer listed are hidden from the grid and deleted after 14 days.
- **Duplicates:** the same normalised title, company and city from a board and from Adzuna keep the board copy, because it has the full text.
- **Safety:** outbound calls go only to the four fixed hosts, with 15 s timeouts and a response-size cap. No user input ever reaches a fetch. The Adzuna key is read from settings and never logged. A missing key skips Adzuna with a warning, and the boards still refresh.
- **Learning resources:** the `learning` part of `sample_jobs.json` moves to `api/slate/domain/data/learning.json` and grows to cover the catalog skills most often missing. A skill with no entry still gets a milestone, with no resource link.

### 2. API

- `GET /v1/jobs?query=&location=&resumeId=` keeps its shape and gains `level`, `sourceName`, `postedAt`. It returns only intern and entry listings that aren't hidden. It is capped at 500, best match first, and without a resume it sorts newest first.
- **New: `GET /v1/targets?resumeId=`.** Each pasted job in the list gains `matchScore`, `matchedSkills`, `missingSkills` and `reason` for that resume version. These come from the existing `targets.as_listing` plus `jobs.match`, so pasted jobs and listings are scored the same way. Without a `resumeId` the fields are null, as on jobs.
- **Changed: `POST /v1/roadmap`.** The body is `{resumeId, jobIds?: uuid[] (≤500), targetIds?: uuid[] (≤50), focus?: {jobId | targetId}}`.
  - It returns milestones for the skills the resume lacks, ordered by how many of the given roles ask for each skill, with ties broken by name. Each milestone carries `demand` ("21 of 143").
  - With `focus`, only that role's missing skills are returned, still ordered by demand across the given set. That is the roadmap inside an opened card.
  - The old `targetRole` input and the `role_unknown` error are removed, because the grid's current view replaces "a role".
  - The route changes from `require_account` to `current_user`, so guests get roadmaps too. It is deterministic and calls no model.
- Unknown or foreign ids return 404 under the existing rules. The CLI (phase 8) will use the same endpoints.

### 3. The screen (web)

What the student sees, top to bottom:

```
Roles
143 entry-level roles in India · matched against resume v3
[ Role, skill or company            ] [ Anywhere in India ]
(All 145) (Yours 2) (Internships 61) (Entry 84) (Remote 12) (Closing this week 5)   Best fit ▾
┌ Most missing across these roles   Tableau 21   Power BI 17   Go 9      [Plan these skills] ┐
┌──────────────────────┐ ┌──────────────────────┐
│ ＋ Check a job you    │ │ Analyst Trainee   71% │  ← pasted: lighter card, "you pasted this"
│   found               │ │ Deloitte drive        │
└──────────────────────┘ └──────────────────────┘
┌──────────────────────┐ ┌──────────────────────┐
│ SWE, New Grad    82%  │ │ Data Analyst Intern 74%│
│ Stripe · Bengaluru    │ │ Groww · Bengaluru     │
│ ● Python ● SQL ● Go   │ │ ● SQL ● Excel ● Tableau│
│ careers page · today  │ │ via Adzuna · today    │
└──────────────────────┘ └──────────────────────┘
```

- **Search and city** go to the server (`/v1/jobs`). Filter chips and sort run on the client over what was returned, so they're instant.
  - Chips: All, Yours (pasted), Internships, Entry, Remote, Closing this week (deadline within 7 days). Each shows a live count.
  - Sort: Best fit (default with a resume), Newest, Deadline.
- **Paste tile:** always the first card. It opens in place as a form with title, organisation, optional link and the description, and on save becomes a pasted card. Pasted cards are lighter and say "you pasted this". They rank with the listings by fit, and the Yours chip isolates them. An opened pasted card has "Edit", which calls the existing revise endpoint.
- **Card, closed:** title, company, city, match %, level tag, up to 3 skill chips (have and missing), and the source and freshness line ("careers page · seen today" or "via Adzuna · seen today"). Adzuna cards carry the Adzuna attribution.
- **Card, opened in place:** it spans the full grid width in the same spot. Left side: "You have" and "Missing" chips plus the one-sentence reason. Right side: "To close the gap", that role's roadmap (`focus`), with demand counted across the cards in view. Actions: "Open listing" in a new tab with `rel=noopener noreferrer`, and "Close". One card is open at a time.
- **Strip:** "Most missing across these roles" is computed on the client from the cards in view: the top 3 missing skills with counts. "Plan these skills" opens a side sheet with the full roadmap for the cards in view; on phones it's a bottom sheet. The strip updates as filters change.
- **States:**
  - No pinned resume: cards show without a match and with a line linking to Resume.
  - A brand-new feed with no listings yet: an honest message that listings are refreshing, never sample data.
  - API down: the shell's "Can't load".
  - No results for a search: suggest clearing the city or using a broader role word.
- **Footer:** "Jobs by Adzuna" attribution, and "Listings from company career pages are fetched from their public job boards."
- **Motion and look:** cards arrive with the same staggered `.arrive` motion as the Resume screen. Opening a card uses a view transition, so it grows from where it sits. No left-border stripes, no pop-in. Reduced motion is respected. One column on phones, down to 320 px.
- **Stale guards:** responses are tagged with the user, pinned resume version and query, and late ones are dropped (SPEC.md §5). This follows the pattern in `pinnedResume.tsx`.

### 4. Knock-on changes

- SPEC.md §2 (non-goals), §4.2, §4.7 and §9 are updated to match this design.
- Code and tests that read `sample_jobs.json` or rely on the seeded sample rows (job search, roadmap, drafts from a listing, migrations tests) switch to fixtures inserted by the tests. The sample listings move into `api/tests/fixtures/` and stay test-only.

## Decided by the owner

- Real data only; no sample listings.
- Adzuna plus company career boards.
- Entry-level and internships only, by default and always.
- Card grid; no tabs; mix of option 1 (paste tile, pasted cards inline, strip with side-sheet roadmap) and option 2 (filter chips, cards open in place with their own roadmap).

## My calls (owner can override)

- Refresh at most every 6 h; about 10 Adzuna queries; 29 boards to start.
- Remote roles count only if India is named or allowed.
- Guests get roadmaps (route moves off `require_account`).
- The roadmap input is "these roles" (ids), not a free-text target role. `role_unknown` goes away.
- `/v1/jobs` is capped at 500 results; filters run on the client.
- Board copy wins over the Adzuna copy of the same job.
- Adzuna listings unseen for 3 days read "unknown"; everything unseen or no longer listed is deleted after 14 days.

## Left to the builder

- The exact level-classifier patterns and city list, pinned by tests on real titles from the probe ("Software Engineer, New Grad" is entry; "Senior Software Engineer" is dropped; "Product Management Intern" is intern; "Product Management (Experience 4-9 yrs)" is dropped).
- HTML-to-text details, response-size cap, page sizes.
- Learning-resource entries for newly common skills.
- Component structure in `web/src/components/app/roles/`.
- Recorded HTTP fixtures for each source in tests. No network in tests.

## Owner actions

- Register an Adzuna key and add `ADZUNA_APP_ID` / `ADZUNA_APP_KEY` to `.env`.
- Confirm the Adzuna quota and commercial terms before real users.
