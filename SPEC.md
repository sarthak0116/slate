# Slate: product and implementation spec

Status: rebuild spec, written 2026-12-05 from the previous codebase (last commit `17feb9f` on `main`, recoverable from git history). This document replaces that code. It records what Slate is meant to achieve, the rules the old build learned the hard way, and how the rebuild should be implemented.

## 1. What Slate is

Slate is a placement-preparation copilot for students and early-career job seekers. It takes a real resume and helps the person:

1. understand what their resume actually says (parse and review),
2. see which jobs fit and why (matching with explanations),
3. produce tailored application drafts that never invent facts (tailoring with claim checks),
4. control what leaves the app (a backend-enforced human approval gate),
5. close skill gaps (a roadmap built from real gaps),
6. practise interviews with feedback that remembers past weak spots (mock interview with memory).

The same features are available on the website (responsive, works on phones) and a CLI. Both call one versioned API; neither client holds business logic.

### Core promise

Slate never puts words in the user's mouth. Every claim in a draft must trace back to the user's own source material or to something the user explicitly stated about themselves, and nothing is exported until a human approves that exact version.

## 2. Goals and non-goals

### Goals

- One continuous demo flow without restarts or manual fixes: upload resume, see matches, tailor a draft, approve it, generate a roadmap, run a mock interview, read feedback.
- Honest output: limits are shown in the UI and docs; nothing unbuilt is presented as working.
- Per-user privacy: each user sees only their own data; raw resumes and audio never leave the server or browser unnecessarily.
- Cheap to run: free tiers for hosting, database, auth and LLM at demo scale.
- Deterministic fallback for every AI feature, so the app works with no API keys.

### Non-goals (for now)

- Sending applications or contacting employers.
- Scraping sites whose terms forbid it (LinkedIn, Naukri, Indeed). Listings come from the Adzuna India API and public company career boards (Greenhouse, Lever, Ashby), plus job descriptions and links users add. See docs/superpowers/specs/2026-12-14-roles-real-jobs-design.md.
- Verifying that claims are true. Slate checks claims against the source; it does not fact-check the source.
- Personality, emotion, honesty or hiring-suitability assessment from voice or video.
- Native mobile apps. The responsive web app (installable as a PWA) is the mobile surface.

## 3. Users and surfaces

- **Website**: the main surface. Separate pages per part: Resume, Targets, Draft, Comparisons (job matches), Roadmap, Interview. Desktop and phone widths (down to 320px).
- **CLI**: parity for the core flow (parse, jobs, tailor, approve or reject, export, roadmap, interview). It reads its token from hidden input or an environment variable, never from arguments.
- **API**: `/v1`, JSON, camelCase, one error shape: `{"error": {"code": "...", "message": "..."}}`.

## 4. Features and acceptance criteria

### 4.1 Resume upload and parse

- Accept a PDF (max 5 MB, 20 pages, 200,000 extracted characters) or pasted text (max 200,000 characters). DOCX is a later addition.
- Extract: name candidate, skills with evidence, education, experience, and literal section previews.
- Every skill records *how* it was found: known phrase, explicit skills list, or user statement. Negated or aspirational mentions ("learning Docker", "no SQL experience") go to `uncertainSkills`, not `skills`.
- Strip template instructions such as `(Tip: ...)` before parsing.
- Each parse is an immutable resume version. Changing the text creates a new version; old drafts keep pointing at the version they were built from.
- **Skill review**: the user can confirm, remove or add skills with an explicit `confirm: true`. This creates a new version. Added skills are labelled self-reported, never attributed to the document. Approved drafts built on earlier versions in that lineage drop back to draft.
- Broken or unsupported files return the standard error shape, never a crash.
- Use the LLM (when configured) to improve structured extraction of education and experience, but only keep values that literally appear in the source text. The deterministic parser is the fallback and the baseline for tests.

### 4.2 Job matches

- `GET /v1/jobs?query=&location=&resumeId=` returns job cards: title, company, location, deadline, url, `matchScore` (0-1), `fitRank` (for sorting only), `matchedSkills`, `missingSkills`, a one-sentence `reason`, `freshness` (`active`, `stale`, `unknown`), `level` (`intern` or `entry`), `sourceName` and `postedAt`. Listings that are `closed` or `no_longer_listed` are hidden. At most 500 cards: best match first with a resume, newest first without.
- Only India intern and entry-level listings are stored, by a refresh job (`python -m slate.feeds`) that is the only code talking to job sources.
- Score and reason come from the same matched/missing split, so they always agree. Matching ignores case and whitespace; a repeated required skill counts once.
- Best match first follows `fitRank`, not `matchScore`: a role naming one skill that the resume has ranks below one where it has 2 of 3, and soft skills count for a tenth of a tool.
- Location matching handles aliases (Bangalore finds Bengaluru) and multi-city labels. "Remote, India" is not matched by a plain "Remote" search.
- Same input, same scores.
- Source: a curated sample set first, stored in the database (not hardcoded) so real sources can be added later.

### 4.3 Targets (user-pasted job descriptions)

- The user can paste a job description with title, organization and an optional URL; that URL is displayed only, never fetched. A job link added through `POST /v1/targets/from-link` is read by the safe link reader (design doc §4).
- Stored exactly as pasted, hashed (SHA-256), labelled `user_pasted_not_verified`.
- Revising a target creates a new version and resets approvals of drafts tied to earlier versions.
- Target text is context, never applicant evidence.

### 4.4 Tailoring (drafts)

Four draft modes, all producing an unapproved draft. The Drafts screen uses rearranged:

1. **Template**: deterministic draft from parsed fields plus matched skills, with a neutral cover note.
2. **Source-preserving**: the original resume text, byte-exact, followed by a labelled addendum of self-reported skills. Bound by hash to the resume version and the target. The preserved block cannot be edited in place.
3. **AI** (opt-in, needs an LLM key): the model sees numbered source blocks (`[S1]..[Sn]` for resume lines, `[J]` for the job) and must cite a block on every line. The resume section may not cite `[J]`.

4. **Rearranged** (the default on the Drafts screen): the resume's own lines, reordered for one job. The skills section moves under the name with the job's skills first, bullets and projects that use them lead, work history and education keep their order. No line is added or reworded. A line copied word for word from the resume makes no new claim; every other line is checked.

**Rewording** (`POST /v1/drafts/{id}/reword`, needs the model, counted against the model-call limits): new wording for one line of a draft, so it leads with the job's skills. A suggestion that adds a number, name, skill or inflating word ("advanced", "led") is refused; the words it does add are listed for the person to judge. It only suggests: accepting it is an edit.

Draft responses include `claimsChecked`, `skillGaps`, `focusSkills` (the resume's skills the job names, in the job's order), the role's `forTitle` and `forOrganization`, any `violations`, and `requiresApproval: true`. An approved draft is saved as PDF from the browser's print page: the plain resume, the job's skills in bold, after the export checks pass.

### 4.5 Claim checks and grounding

Rule-based checks, fail-closed:

- every known skill named in a draft must be on the resume version;
- "N years/months" claims must not exceed the resume's total experience;
- percentages and GPA values must appear in the source text;
- degrees named must appear in the source's qualification lines.

AI drafts additionally pass grounding checks:

- every line cites at least one existing block;
- numbers and capitalised names in a line appear in the cited blocks;
- at least 50% of a line's content words appear in the cited blocks.

Checks run at generate, edit, approve and export. Template and source-preserving drafts that fail at generate are not created. AI drafts are saved with their violations shown, but cannot be approved until fixed. Docs and UI must say what these checks cannot catch: paraphrase, qualifier inflation ("advanced Excel"), invented employers or projects in free text.

### 4.6 Approval gate

- `POST /v1/approvals` with `approve` or `reject`. Enforced in the backend; a direct API call cannot bypass it.
- Editing any draft creates a new draft id with status `draft`. The parent's approval is cleared.
- A rejected draft is terminal.
- Export or download is allowed only for an approved draft, after re-running all checks on the exact stored version.
- The download is plain text labelled "application draft, not a full original CV", with draft and source ids, the source SHA-256, skill provenance, and pasted-target context in its own clearly labelled section.
- Approvals are stored as events (who, when, which version, decision), not just a status field.

### 4.7 Roadmap

- `POST /v1/roadmap` with `resumeId` and the roles in view (`jobIds` up to 500, `targetIds` up to 50, optional `focusJobId` or `focusTargetId`) returns ordered milestones: title, why, resources, etaWeeks, skill, demand ("21 of 143").
- Milestones come from real gaps: skills the given roles want that the resume lacks, ordered by how many of them ask for each. With a focus, only that role's gaps are listed, still counted across all.
- Guests may use it. Optionally the LLM can suggest resources, but the gap list stays deterministic.

### 4.8 Mock interview

- `POST /v1/interview/mock` with `targetRole`, `mode` (`text` or `voice`) and optional `resumeId`, and at most one of `jobId` and `targetId`: the job to practise for.
- **Questions for the job**: about 5 are made when the interview starts, from the job's title, company, skills and posting and the bounded resume facts, and kept with it. The model writes them (counted against the model-call limits); one that does not quote the posting or the resume facts is dropped. Without the model, rules build them from the job's skills and requirements. Each says what it rests on (`why`). The role's fixed bank follows, or the general one when the job has none.
- **Ten questions**, on three subjects. The first is always "introduce yourself", with 2 follow-ups. Then come two separate subjects from the questions for the job, with 3 and 2 follow-ups. The interview ends by itself after the tenth answer, or earlier when the user ends it. No question is asked twice in it.
- **Follow-ups come from the answer.** The model writes each one from the conversation on the subject at hand and names the words of the answer it is about; one whose words are not in the answer is dropped. It has 6 seconds to reply. When it is unavailable, too slow or past its limits (70 follow-ups a day for each user, 700 for everyone, counted apart from other model calls), rules write the follow-up from a skill or a word in the answer.
- Each answer is scored from 1 to 5 against a fixed rubric; the model does not score. An introduction has its own: what the person studies or does, one piece of work, a reason for wanting the role, and enough detail.
- Only bounded structured resume facts (skills, education, experience) go to the LLM, never the name or raw resume text. Answers on the subject at hand do go to it, as the person gave them, and the page says so before the interview starts.
- `DELETE /v1/interview/{id}` deletes a session and its answers for good. The page asks once before it does.
- **Voice mode**: browser speech recognition and speech synthesis. The browser computes delivery metrics locally (words per minute, pause ratio, filler words, volume variation, pitch range) and sends only those numbers. Raw audio is never uploaded.
- **Chalk's voice**: questions and reviews are read aloud in a natural voice (ElevenLabs) when the server has a key and one or more named voices (`ELEVENLABS_VOICES`, the first used until the user picks), else by one of the browser's own voices; the user picks, or turns reading off, at any time during the interview, and a question being read starts again in the new voice. `GET /v1/speech` lists the names of the natural voices. `POST /v1/interview/{id}/speech` with `position` and `part` (`question`, `call` or `review`) and the `voice` name returns sound: the server builds the words from the interview itself, so no other text can be spoken. Those words can repeat part of an answer, and the page says that a voice service gets them. Each user has 4,000 characters a day; past that, or when the service fails, the browser's voice reads. The browser's online voices are never offered.
- **Hands-free**, off by default: the microphone opens once the question is read, and the answer is sent after 4 quiet seconds and a 4 second countdown that can be held. It needs the words to be recognised.
- **Video call**: voice mode with hands-free always on and the webcam open, on one screen with Chalk as the interviewer. Reviews and scores wait until the call ends. It can be answered in writing where speech is not recognised. It is a way to show the session, kept in the page address, and the API stores it as `voice`.
- The user can change between writing, speaking and a video call at any question. One spoken answer makes the stored mode `voice`.
- Where the browser cannot turn speech into words, or its speech service fails (as in Brave), Slate says so and takes typed answers.
- The webcam, on a video call only, is a local self-preview: not uploaded, recorded or analysed.
- **Fallback**: a fixed question bank per role, a rule-based content score, and a labelled rule-based delivery estimate.
- **Feedback**: summary, average score, weak areas, strengths, improvements, per-answer reviews, and coach mode (`llm`, `mixed`, `deterministic_fallback`).
- **Memory**: weak areas from earlier sessions for the same role carry into the next one. After those come the questions this person has not answered yet, then the ones answered longest ago.
- **Follow-ups**: an answer missing an action or evidence is asked for it. An answer that has both gets a harder question on the same topic, chosen by what it said, where the question bank has one.

### 4.9 Accounts and data

- Sign-in required for all `/v1` data routes. The user id comes only from the verified token.
- Local dev sign-in (`dev:<email>` tokens) exists for development and tests only. It is refused whenever a real auth provider is configured.
- Users can list, reopen, export and delete their data (resumes, targets, drafts, interviews). Account deletion removes everything.

## 5. Rules learned from the first build (keep these)

- One route table, thin clients. Web and CLI never reimplement logic.
- Every derived artifact is bound to the exact source version it came from. New source means new version, never silent migration.
- Late responses must not paint stale state: the UI tags requests with the current account, source and draft and drops responses that no longer match.
- Signing out or switching accounts clears all private state in the tab.
- Never trigger mutations from a URL (no `#demo-approve` style links).
- Render all user and model text as text, never as HTML.
- Bound every request body before parsing (2 MB JSON, about 5 MB PDF, 20-second read deadline). Parse PDFs in a worker thread, not on the event loop.
- `Cache-Control: no-store` on all `/v1` responses.
- API keys stay server-side. Model failures fall back; they never break the flow.
- Never commit `.env`, databases or uploads.

## 6. Architecture

```
Next.js web (Vercel)          Typer CLI
        \                      /
         HTTPS, Bearer <Supabase JWT>
                   |
          FastAPI service (/v1)
     auth -> request limits -> routes
                   |
        domain services (pure Python)
   resume | jobs | targets | drafts | claims
   approvals | roadmap | interview | llm
                   |
     Postgres (Supabase)    LLM provider (Gemini)
```

- **Domain layer**: plain Python modules with no FastAPI imports, so they can be unit-tested and reused by workers. One service per feature; a single `LLMClient` interface with `GeminiClient` and `FakeLLM` implementations.
- **API layer**: FastAPI routers, Pydantic v2 request and response models generated into an OpenAPI spec. The web client's TypeScript types are generated from that spec, so contracts cannot drift.
- **Persistence**: normalized tables via SQLAlchemy 2 and Alembic migrations. No whole-document JSON blobs.
- **Concurrency**: database transactions and row-level constraints instead of in-process locks, so multiple workers are safe.
- **No agent framework yet.** The flows are short, deterministic pipelines with at most one model call each; plain functions are simpler and cheaper than LangGraph. Revisit only if multi-step agent loops appear.

### Data model (first cut)

- `users(id, email, created_at, welcomed_at, name, born_on, gender, goal, smile jsonb)`: the answers to the welcome; the date of birth and gender are never sent back
- `resumes(id, user_id, parent_id, root_id, source_text, source_sha256, parsed jsonb, review_status, created_at)`, immutable rows
- `resume_skills(resume_id, skill, source, review_status, evidence_text)`
- `jobs(id, source, source_id, title, company, location, deadline, url, skills text[], updated_at)`
- `targets(id, user_id, parent_id, title, organization, raw_text, raw_sha256, source_url, created_at)`, immutable rows
- `drafts(id, user_id, parent_id, resume_id, job_id null, target_id null, mode, tailored_resume, cover_note, content_sha256, status, ai_generated, created_at)`
- `approval_events(id, draft_id, user_id, decision, content_sha256, created_at)`
- `interview_sessions(id, user_id, role, role_key, mode, resume_id null, coach_mode, ended_at, created_at)`
- `speech_calls(id, user_id, characters, created_at)`: the daily share of the natural voice; the words are not kept
- `interview_turns(id, session_id, question, is_follow_up, answer, score, review jsonb, delivery_metrics jsonb, created_at)`

Every user-owned query filters by `user_id` in the repository layer; tests assert that another user's id returns 404.

## 7. Tech stack (industry standard, cheapest to run)

| Layer | Choice | Cost at demo scale |
| --- | --- | --- |
| Backend | Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, pypdf | free |
| Database and auth | Supabase (Postgres, Auth with Google and email, Storage if needed); a free Supabase project for development, a throwaway Postgres for tests, dev auth in tests only | free tier |
| LLM | Gemini Flash via the Gemini API, behind `LLMClient`; one provider for drafts, extraction and interviews | free tier |
| Web | Next.js (App Router), TypeScript, Tailwind CSS | free on Vercel Hobby |
| API hosting | Google Cloud Run or Render free tier, Docker image | free tier |
| CLI | Typer plus httpx | free |
| Tooling | uv, ruff, pytest, mypy; pnpm, ESLint, Vitest, Playwright | free |
| CI | GitHub Actions: lint, type-check, tests, Playwright smoke | free for this repo size |

Environment variables (update `.env.example` when the rebuild starts): `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_JWT_SECRET` or JWKS URL, `GEMINI_API_KEY`, `GEMINI_MODEL`, `SLATE_DEV_AUTH` (local only), `CORS_ORIGINS`.

## 8. Repository layout (target)

```
api/                 FastAPI app
  slate/domain/      pure logic: resume, skills, jobs, targets, drafts, claims, grounding, approvals, roadmap, interview
  slate/llm/         LLMClient, GeminiClient, FakeLLM, prompts
  slate/db/          models, repositories, Alembic migrations
  slate/api/         routers, schemas, auth, request limits
  tests/             unit (domain), integration (API with Postgres), isolation
web/                 Next.js app, generated API types, Playwright tests
cli/                 Typer client
docs/                setup, architecture, demo script
.github/workflows/   CI
SPEC.md              this file
```

## 9. Build plan

Each phase ends with tests passing in CI and a working demo of what exists. The build goes feature by feature, and each step ships its API (tables, migrations, `/v1` routes) and its screen. One line of work builds the database and API for a feature; another builds the screens on top.

1. **Skeleton**: repo layout, uv and pnpm projects, ruff, pytest, CI, `/v1/health`, error shape, request limits, dev auth, Postgres with Alembic. Verify: CI green, health check test.
2. **App shell and sign-in**: the five places in the web app, guest sessions, email code and Google sign-in through Supabase, sign out, guest upgrade. Verify: Playwright test from the home page to a guest on `/app/resume`.
3. **Resume**: text and PDF parse, skill evidence, uncertain skills, immutable versions, skill review, list and reopen. Verify: parser unit tests built from the old suite's cases, per-user isolation test.
4. **Roles**: jobs, targets, roadmap. Real listings from Adzuna and career boards (no samples), matching with reason, freshness, location aliases; pasted targets with versioning and approval reset on revision; gap-based milestones. Verify: determinism and alias tests.
5. **Drafts and gate**: template and source-preserving drafts, claim checks, edit-creates-version, approval events, export and download. Verify: a bypass test that calls approve and export directly, and a test that editing invalidates approval.
6. **Interview**: fallback coach first, then the Gemini coach, memory across sessions, voice metrics contract. Verify: tests with `FakeLLM`; no network in tests.
7. **AI drafts**: grounded prompt, grounding checks, approval blocking.
8. **CLI**: core flow parity. Verify: CLI tests against the test API.
9. **Deploy**: Supabase project, Cloud Run or Render, Vercel; production auth refuses dev mode. Verify: the deployed demo flow end to end.
10. **Data controls**: delete resume, delete account, export all data.

Web screens throughout: stale-response guards, text-only rendering, responsive layout. Show design mockups before committing to a visual direction. Verify: Playwright end-to-end demo flow at 1440px and 390px.

## 10. Open questions

- ~~Real job source~~: settled 2026-12-14 — Adzuna India API (attribution required, check quota and terms) plus public Greenhouse, Lever and Ashby boards. See the Roles design doc.
- DOCX upload support, and whether to render tailored drafts as PDF or DOCX.
- Retention period for uploaded resumes and interview transcripts.
- Whether the CLI needs interview voice mode or text only.
