# Resume screen

Status: approved direction 2026-12-14 (layout A from the mockups). Step 3 of SPEC.md section 9, screen half. The API half (`/v1/resumes`) is on `main` since #56.

## Why

The app shell exists, but every place says "Not built yet". Resume is the first agent and the start of the demo flow: nothing else (roles, drafts, interview) can be shown until a person can put a resume in and see what Slate read. The screen has to make Slate's core promise visible: every skill is tied to the line it came from, and anything the person adds is labelled as theirs.

## Goals

- A guest or account holder can upload a PDF or paste text and see the parsed resume.
- Each skill shows the exact line that proves it; uncertain mentions ("learning Docker") are shown apart and not counted.
- The person can review skills (remove, count an uncertain one as their own statement, add one), which saves a new version.
- The person can switch between versions and upload a new resume; the chosen version is pinned in the context bar across all five places.
- Works at 1440 px and 390 px (down to 320 px).

## Non-goals

- Education and experience editing (shown read-only only if cheap; see "Left to the builder").
- DOCX upload, deleting resumes (phase 10), OpenAPI-generated types (own step).
- Matching, drafts or anything that uses the resume elsewhere.

## Anti-goals

- A skill shown without its source, or a self-reported skill that looks like it came from the document.
- Showing an old version's data after switching version or account (stale responses painting the page).
- Rendering resume or API text as HTML.
- A look that drifts from the landing page's design system (`web/DESIGN.md`).

## Approaches considered

1. **Paper beside the skills (chosen).** Resume text as paper on the left, skill chips on the right; picking a chip highlights and scrolls to its line. Keeps the source visible, which is the product's promise; review lives in the chip column.
2. Skill list with quotes. Fastest to scan, but hides the resume behind a link, so the "tied to the line" idea becomes a footnote.
3. Paper with margin notes. Closest to the landing page's scan scene, but margin tags collide on dense resumes and collapse badly on phones.

Build approach (builder's call, stated to owner): plain React client components on the existing `apiFetch` and `useMe`, no new data library. One sensible way, since the app has no data layer yet and this page needs three calls.

## Design

### Main view (a resume exists)

- **Left: paper.** `sourceText` split into lines, rendered as text, one element per line (0-based index matches the API's `line`). Lines that prove a counted skill get a teal tint; lines behind an uncertain skill get a red wavy underline. Paper stays paper: off-white sheet, no chrome inside it.
- **Right: the skills column.** Heading "Your resume", meta line (`v{version} · {n} skills · {date}`), then two groups of chips:
  - "Found on your resume": `skills`, teal dot. Self-reported skills (`source: "user_statement"`, `line: null`) carry "you said so" and have no line to jump to.
  - "Not counted, check these": `uncertainSkills`, red dot, with the reason.
  - Buttons: "Review skills" (primary), "Upload a new resume" (secondary).
- **Picking a chip** marks it selected, strengthens its line's highlight and scrolls the paper to that line. Each skill has one evidence line in the API.
- **Phone:** chips first, paper below; picking a chip scrolls to its line.

### Empty state (no resume)

- Left: the dashed paper outline ("Your resume will sit here as paper, each proving line marked.").
- Right: "Start with your resume", limits (PDF up to 5 MB and 20 pages, or paste text), two tabs "Upload PDF" and "Paste text", a drop zone or textarea, and "Read my resume".
- Guests see "Guests keep one resume. Sign in to keep more." A `guest_limit` error from the API shows the same message with the sign-in path.
- While reading: the button shows progress and is disabled. Errors show the API's message as text.

### Review mode

- Same page; the right column switches to "Review skills". The note says changes save as the next version and the current one stays as it was.
- Found skills: tap to mark removed (struck through), tap again to undo.
- Uncertain skills: "Count it, I said so" (sent in `add`, becomes self-reported) or "Dismiss" (sent in `remove`).
- Add a skill: text input; added skills show "you said so".
- Warning: "Added skills are marked 'you said so', never as from your resume. Approved drafts on v{n} go back to draft."
- "Save as v{n+1}" sends `POST /v1/resumes/{id}/review` with `{confirm: [], remove, add, confirmed: true}`, then pins the new version. "Cancel" drops changes. Save is disabled when nothing changed.

### Versions and the context bar

- The context bar's resume item becomes a menu: every version from `GET /v1/resumes` (newest first: `v{version} · date · {skillCount} skills`), then "Upload a new resume" (opens the empty state's form).
- The pinned resume id is kept per user in `localStorage`, checked against the list; if missing or gone, the newest version is pinned. Pinning is shared app-wide through a provider under `MeProvider`, so every place reads the same resume.
- "Aiming at" stays "No role yet" (Roles step).

### Stale responses and privacy (SPEC section 5)

- Every resume request is tagged with the user id and resume id it was made for; an answer that no longer matches the current user or pinned resume is dropped.
- Switching accounts or signing out clears pinned state (the existing full reload on sign-out already drops client state; the provider also resets when the user id changes).
- All resume and API text is rendered as text, never as HTML.

## Verification

- Vitest for the pure parts: splitting text into lines, building the review body from chip state, choosing the pinned resume from the list.
- Playwright at 1440 px and 390 px against slate-dev: guest pastes text, sees skills and the proving line; picks a chip and its line is highlighted; reviews (remove one, add one), lands on v2 with "you said so"; switches back to v1 in the context bar; a second new resume as a guest shows the guest limit.
- `pnpm lint`, `pnpm test`, `pnpm build`, type check clean.

## Calls made without the owner (check these)

- Home keeps its first-visit card in this step; a Home card for an existing resume comes with the next agent that needs one.
- Selecting a skill highlights one line, because the API gives one evidence line per skill.
- No new dependencies.

## Left to the builder

- Component split and file names under `web/src/components/app/resume/`.
- Whether to show parsed education and experience under the chips (read-only) or leave them for later.
- Exact copy for errors beyond the ones above, following `web/DESIGN.md` voice.
- PDF upload as `multipart/form-data` field `file` to `POST /v1/resumes/pdf`; `apiFetch` must not force a JSON content type for it.
