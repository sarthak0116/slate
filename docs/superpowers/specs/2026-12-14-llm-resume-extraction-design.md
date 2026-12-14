# LLM resume extraction

Status: approved 2026-12-14 (Gemini; model plus rules checked against the source; owner asked for strong guardrails against key abuse).

## Why

The rule parser knows 28 skills and four job-title words, so real resumes lose most of their skills and jobs ("Power BI", "pandas", "Data Analyst at Acme, Jan 2024 – Jun 2024"). SPEC 4.1 already allows the LLM to improve extraction "but only keep values that literally appear in the source text", with the rule parser as fallback.

## Goals

- Gemini reads each new resume and proposes skills, education and experience, each with an exact quote.
- Only proposals the server can verify against the source text are kept; the rule parser's result is always the base.
- The Resume page shows education and experience, and skills in the resume's own casing.
- The Gemini key cannot be used by anyone for anything else, and abuse cannot run up cost.

## Non-goals

- LLM help for review, matching, roadmap or interview (separate steps).
- DOCX, OCR of scanned PDFs.

## Anti-goals

- A fact on the page that the resume does not contain.
- Any endpoint that returns model text, or that sends caller-chosen instructions to the model.
- The key in a URL, log, error, response or the browser.
- A failed, slow or rate-limited model call that blocks or breaks an upload.

## Approaches considered

- **Chosen: model plus rules, checked against the source.** Rules run as now; verified model items are added. Accurate, cannot invent, works without a key.
- Model only: simpler, but no fallback.
- Rules first, model later in the background: faster upload, but a version would change after creation (versions are immutable).

## Design

### Extraction (`slate/llm/resume_extract.py`, pure apart from the injected client)

- Input to the model: fixed instructions, then the first 30,000 characters of the cleaned resume text inside a fenced block marked as data. Nothing else (no email, ids or other users' data).
- Asked for JSON: `skills[{name, quote, uncertain}]`, `education[{degree, institute, year, quote}]`, `experience[{title, org, months, quote}]`.
- Shape is enforced: unknown keys ignored; strings only, each ≤ 200 chars (names ≤ 70); at most 64 skills, 20 education and 20 experience items; anything else drops the item, a non-object reply drops everything.
- Verification against the source (normalized as `skills.normalize`):
  - every quote must appear in the source;
  - skill: its name must appear in its quote as a phrase and pass `canonical_skill`;
  - education: degree and institute in the quote, year (if any) as a 4-digit number in the quote;
  - experience: title and org in the quote, months (if any) as a number in the quote.
- A skill is uncertain if the model says so or the rule parser's uncertainty words appear in the quote's clause.
- Merge: the rule result is the base. Model skills not already found are added with source `model_quote` and the quote as evidence; model-uncertain skills not already counted go to `uncertain_skills`. Education and experience: model items not already present (by normalized fields) are added after the rule ones.

### Guardrails against key abuse

- Key: server env only (`.env`, git-ignored); sent as the `x-goog-api-key` header; never logged, never in errors or responses (test asserts the key is absent from every `LLMUnavailable` message).
- No proxy: the only model call is inside resume creation with Slate's fixed prompt; only verified substrings of the caller's own text come back.
- Budget, counted in the database (`llm_calls(id, user_id, purpose, created_at)`), reserved in a short transaction under the user lock before the call:
  - guest: 3 per day;
  - account: 10 per hour and 30 per day;
  - whole app: 300 per day.
  - Over any limit, or no key, or timeout (15 s), or a bad reply: the rule result alone, no error.
- Resume text and prompts are never logged.
- Owner actions (outside code): restrict the key to the Generative Language API; set a budget alert.

### Storage and API

- Migration `0008`: `resume_skills.source` allows `model_quote`; `llm_calls` table with RLS on and an index on `(user_id, created_at)` and `(created_at)`.
- `SkillSource` gains `model_quote`. The API shape is otherwise unchanged; `education` and `experience` are already returned.

### Web

- Resume page: an "Education" and "Experience" block under the chips, as text.
- Skill names shown in the resume's casing: the skill phrase as it appears on its evidence line, else the API name.

## Verification

- Unit tests with `FakeLLM` (no network): fabricated quote dropped; name not in quote dropped; invented employer dropped; months not in quote dropped; "learning X" quote goes to uncertain; oversized/garbage reply ignored; merge keeps rule items; key absent from errors.
- API tests: limits for guest, account and global fall back to rules; a timeout falls back; `model_quote` stored and returned.
- One manual run against real Gemini with a sample resume.
- Full API and web suites, e2e.
