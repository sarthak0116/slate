# Roles with Real Jobs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the 5 sample listings with real entry-level and internship listings from Adzuna and public company career boards. Let a student check any job link or pasted description for an honest fit verdict and how to get closer. Score pasted job descriptions the same way as listings, make the roadmap work over "the roles in view", and build the Roles card-grid screen.

**Architecture:**
- A new `slate/feeds` package pulls each source on a refresh command and stores normalised listings in `jobs`. It contains adapters, a normaliser and the refresh orchestrator.
- The API only reads stored rows. No request path touches the network.
- The web screen fetches jobs and pasted targets once per query. It merges them into one card list and does filters, counts, sort and the "most missing" strip on the client. Roadmaps come from the API.

**Tech Stack:**
- API: FastAPI, SQLAlchemy 2, Alembic, Postgres, stdlib `urllib` for outbound HTTP (same as `GeminiClient`), pytest, ruff, mypy strict.
- Web: Next.js 16 App Router, React 19.3, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-14-roles-real-jobs-design.md`

## Global Constraints

- Real data only. No sample listing may reach the `jobs` table outside tests.
- Store only levels `intern` and `entry`. Mid and senior roles are dropped at ingest.
- India only: an Indian city or "India" in the location, or a remote listing that names India.
- Feed refresh outbound hosts are fixed: `api.adzuna.com`, `boards-api.greenhouse.io`, `api.lever.co`, `api.ashbyhq.com`. Each call has a 15 s timeout and a 5 MB response cap. No user input ever reaches a fetch.
- The Adzuna key comes from settings `adzuna_app_id` / `adzuna_app_key` (SecretStr), read from `.env`. It is never logged and never appears in an exception message. Adzuna needs the key in the query string, so redact the URL in every error path.
- A missing Adzuna key skips Adzuna with a warning, and the boards still refresh.
- The link reader (Task 7) follows spec §4 fetch safety exactly: https on port 443 only, public IPs only, connect to the vetted IP, ≤3 re-checked redirects, 10 s, 2 MB, 2,048-char URLs, no userinfo, 10 link checks per user per hour.
- No network in tests. Adapters take an injected `Fetch` callable. Fixtures live in `api/tests/fixtures/feeds/`.
- Matching stays deterministic: same input, same scores. Ties break on `(source, source_id)`.
- Text from sources and users is rendered as text, never HTML.
- `GET /v1/jobs` returns at most 500 cards.
- `POST /v1/roadmap` accepts `jobIds` ≤ 500 and `targetIds` ≤ 50.
- Guests may use jobs, targets and roadmap.
- Adzuna listings unseen for more than 3 days read `unknown`. Rows unseen for more than 14 days are deleted.
- Board rows missing after a complete fetch are `no_longer_listed` and hidden from the grid.
- UI rules:
  - No coloured left-border stripes, and no pop-in. Cards use the existing `.arrive` stagger.
  - Opening a card uses a view transition.
  - `prefers-reduced-motion` is honoured.
  - The layout works down to 320 px.
- Copy:
  - The footer reads "Jobs by Adzuna" with the Adzuna logo linked to `https://www.adzuna.in`.
  - The second footer line reads "Listings from company career pages are fetched from their public job boards."
  - Pasted cards say "you pasted this".
- Each card's source line reads "careers page · seen today" or "via Adzuna · seen today".
- Commit style: plain imperative sentence, no prefix, no attribution lines (matches `git log`).
- Checks before done:
  - API, from `api/`: `uv run ruff check . && uv run ruff format --check . && uv run mypy . && TEST_DATABASE_URL=postgresql+psycopg:///slate_test uv run pytest -q`
  - Web, from `web/`: `pnpm lint && pnpm exec next typegen && pnpm exec tsc --noEmit && pnpm test && pnpm build`

## Review Focus

1. A source returns HTML entities or nested HTML in its description, for example Greenhouse `content` is entity-escaped HTML. Skills must still be found, and no markup may reach the card. Test in Task 1.
2. One board fails mid-refresh with a timeout, a 404 or invalid JSON. Its listings must turn `unknown`, never `no_longer_listed`. Every other source must still refresh, and the Adzuna key must not appear in the logged error. Test in Task 4.
3. A pasted job description names no catalog skills. The card shows a match of null or 0 with the "names no required skills" reason, the roadmap request containing it still works, and nothing breaks. Test in Task 5.
4. The pinned resume changes, or the user switches account, while a jobs or roadmap response is in flight. The late response must not paint. Test in Task 10 (helper) and Task 11 (e2e).
5. A deadline has passed, so the listing reads `closed`. Ruling: hide `closed` from the grid like `no_longer_listed`, because a student cannot apply. It costs a little if a source states the wrong deadline. Test in Task 5.

---

### Task 1: Normaliser — level, India filter, HTML to text

**Files:**
- Create: `api/slate/feeds/__init__.py`, `api/slate/feeds/normalize.py`
- Test: `api/tests/feeds/__init__.py`, `api/tests/feeds/test_normalize.py`

**Interfaces:**
- Produces:
  - `Level = Literal["intern", "entry", "mid", "senior"]`
  - `classify_level(title: str, text: str) -> Level`
  - `in_india(location: str, remote: bool = False) -> bool`
  - `html_to_text(html: str) -> str`

- [ ] **Step 1: Write the failing tests**

```python
@pytest.mark.parametrize("title,text,level", [
    ("Software Engineer, New Grad", "", "entry"),
    ("Product Management Intern", "", "intern"),
    ("SWE (UI) - Winter Intern", "", "intern"),
    ("Trainee - Recruitment Coordinator", "", "entry"),
    ("Graduate Engineer Trainee", "", "entry"),
    ("Associate TSE", "", "entry"),
    ("Software Engineer", "We want 0-2 years of experience.", "entry"),
    ("Data Analyst", "Freshers welcome.", "entry"),
    ("Software Engineer", "", "mid"),
    ("Software Engineer", "Minimum 3+ years of experience", "mid"),
    ("Senior Software Engineer", "", "senior"),
    ("Staff Engineer", "", "senior"),
    ("Software Engineer II", "", "mid"),
    ("Product Management- International Expansion (Experience 4-9 yrs)", "", "mid"),
    ("Engineering Manager", "", "senior"),
    ("Senior Intern Coordinator", "", "senior"),
])
def test_classify_level(title, text, level): assert classify_level(title, text) == level

@pytest.mark.parametrize("location,remote,ok", [
    ("Bengaluru, India", False, True), ("Bangalore", False, True), ("Gurugram, Haryana", False, True),
    ("Noida, Uttar Pradesh", False, True), ("Onsite in Bangalore", False, True), ("Indore", False, True),
    ("Remote, India", False, True), ("Remote - India", False, True), ("India", True, True),
    ("Remote", True, False), ("Remote", False, False), ("San Francisco, CA", False, False),
    ("London", False, False), ("", False, False),
])
def test_in_india(location, remote, ok): assert in_india(location, remote) is ok

def test_html_to_text_unescapes_and_strips():
    raw = "&lt;p&gt;Know &lt;b&gt;Python&lt;/b&gt; &amp;amp; SQL&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Git&lt;/li&gt;&lt;/ul&gt;"
    assert html_to_text(raw) == "Know Python & SQL\nGit"

def test_html_to_text_drops_script_and_style():
    assert html_to_text("<style>x{}</style><script>alert(1)</script><p>Hi</p>") == "Hi"
```

- [ ] **Step 2: Run them and watch them fail**

Run: `cd api && TEST_DATABASE_URL=postgresql+psycopg:///slate_test uv run pytest tests/feeds/test_normalize.py -q`
Expected: FAIL with `ModuleNotFoundError: slate.feeds`.

- [ ] **Step 3: Implement `slate/feeds/normalize.py`**

- **`classify_level`:**
  - Order: senior title words first (`senior|sr|staff|principal|lead|manager|director|head|vp|architect`), then intern (`intern|internship`), then entry title words (`new grad|graduate|fresher|trainee|junior|jr|associate|entry level|apprentice|campus`).
  - Then a roman `II|III|IV` or a stated minimum of 3 or more years in title or text gives `mid`.
  - Then entry text phrases: `0-1`, `0-2`, `0 to 2`, `fresher`, `new grad`, `recent graduate`, `no experience`.
  - Otherwise `mid`.
  - Years regexes are bounded: `\b(\d{1,2})\s*(?:\+|-|to)\s*(\d{1,2})?\s*(?:years|yrs)`.
- **`in_india`:**
  - Normalise with `slate.domain.jobs.location_candidates`.
  - True if any part is `india` or `remote india`, or a city in a module-level frozenset. The set holds the 4 alias targets plus: bengaluru, mumbai, delhi, gurugram, noida, pune, hyderabad, chennai, kolkata, ahmedabad, indore, bhopal, jaipur, chandigarh, kochi, coimbatore, thiruvananthapuram, nagpur, lucknow, vadodara, surat, visakhapatnam, bhubaneswar, mysuru, mangaluru.
  - Strip the prefixes "onsite in" and "hybrid in".
  - With `remote=True` the location must still name India.
- **`html_to_text`:** use stdlib `html.parser.HTMLParser`. Unescape first, because Greenhouse double-escapes. Block tags (`p`, `li`, `br`, `div`, `h1`–`h6`) become line breaks. Drop `script` and `style` content. Collapse runs of spaces, strip each line and drop empty lines.

- [ ] **Step 4: Run them and watch them pass**

Run the Step 2 command. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api/slate/feeds api/tests/feeds
git commit -m "Classify job levels, keep India listings and turn job HTML into text"
```

---

### Task 2: Source adapters and config

**Files:**
- Create: `api/slate/feeds/sources.py`, `api/slate/feeds/sources.json`
- Create: `api/tests/fixtures/feeds/greenhouse_stripe.json`, `lever_cred.json`, `ashby_sarvam.json`, `adzuna_page1.json`
- Modify: `api/slate/settings.py` (add `adzuna_app_id: str | None = None`, `adzuna_app_key: SecretStr | None = None`)
- Test: `api/tests/feeds/test_sources.py`

**Interfaces:**
- Consumes: `html_to_text`, `in_india`, `classify_level` (Task 1); `find_known_skills` (`slate/domain/skills.py:89`).
- Produces:
  - `Fetch = Callable[[str], bytes]`, which raises `FetchError` on any failure.
  - `class FetchError(Exception)`, whose message never contains the URL's query string.
  - `@dataclass(frozen=True) class Posting: source: str; source_id: str; source_name: str; title: str; company: str; location: str; url: str; text: str; posted_at: datetime | None; deadline: str | None; remote: bool`
  - `@dataclass(frozen=True) class Board: system: Literal["greenhouse","lever","ashby"]; slug: str; company: str`
  - `@dataclass(frozen=True) class SourceConfig: boards: tuple[Board, ...]; adzuna_queries: tuple[str, ...]; adzuna_pages: int`
  - `load_config() -> SourceConfig`
  - `fetch_board(board: Board, fetch: Fetch) -> tuple[Posting, ...]`
  - `fetch_adzuna(query: str, page: int, app_id: str, app_key: str, fetch: Fetch) -> tuple[Posting, ...]`
  - `urllib_fetch(url: str) -> bytes`, the real `Fetch`.
- Source ids and names:
  - `source` is `f"{system}:{slug}"` for boards and `"adzuna"` for Adzuna.
  - `source_name` is `f"{company} careers page"` for boards and `"Adzuna"` for Adzuna.

- [ ] **Step 1: Record the fixtures**
  - Fetch each board endpoint once by hand:
    - Greenhouse: `https://boards-api.greenhouse.io/v1/boards/stripe/jobs?content=true`
    - Lever: `https://api.lever.co/v0/postings/cred?mode=json`
    - Ashby: `https://api.ashbyhq.com/posting-api/job-board/sarvam`
  - Trim each to 3–5 jobs. Include at least one India entry-level job, one India senior job and one non-India job.
  - `adzuna_page1.json` is hand-built from the documented shape: `results[]` with `id`, `title`, `company.display_name`, `location.display_name`, `description`, `redirect_url`, `created`. Use 3 results.
  - Ruling (record it in the ledger): Adzuna can't be recorded without a key. Re-record it once the owner adds one.

- [ ] **Step 2: Write the failing tests**

```python
def test_greenhouse_parses_text_and_ids():
    posts = fetch_board(Board("greenhouse", "stripe", "Stripe"), fixture_fetch("greenhouse_stripe.json"))
    p = next(p for p in posts if p.title == "<title of the India new-grad job in the fixture>")
    assert p.source == "greenhouse:stripe" and p.source_name == "Stripe careers page"
    assert "<" not in p.text and p.url.startswith("https://")

def test_lever_and_ashby_parse(): ...  # same assertions on cred and sarvam fixtures

def test_adzuna_builds_url_and_parses():
    seen = []
    def fetch(url): seen.append(url); return (FIX / "adzuna_page1.json").read_bytes()
    posts = fetch_adzuna("data analyst", 1, "id1", "key1", fetch)
    assert seen[0].startswith("https://api.adzuna.com/v1/api/jobs/in/search/1?")
    assert "what=data+analyst" in seen[0] and "results_per_page=50" in seen[0]
    assert len(posts) == 3 and all(p.source == "adzuna" and p.source_name == "Adzuna" for p in posts)

def test_fetch_error_hides_query_string():
    err = FetchError.for_url("https://api.adzuna.com/v1/api/jobs/in/search/1?app_key=SECRET", "timed out")
    assert "SECRET" not in str(err) and "api.adzuna.com" in str(err)

def test_urllib_fetch_refuses_other_hosts():
    with pytest.raises(FetchError): urllib_fetch("https://example.com/x")

def test_config_has_the_29_boards():
    cfg = load_config()
    assert len(cfg.boards) == 29 and Board("lever", "paytm", "Paytm") in cfg.boards
    assert 1 <= cfg.adzuna_pages <= 2 and len(cfg.adzuna_queries) == 10
```

- [ ] **Step 3: Run them and watch them fail**

Run: `uv run pytest tests/feeds/test_sources.py -q` (with `TEST_DATABASE_URL`).
Expected: FAIL on import.

- [ ] **Step 4: Implement `sources.py` and `sources.json`**

- **`sources.json`:** the 29 boards and 10 queries exactly as listed in the spec §1, with `"adzunaPages": 2`. Company display names: Razorpay, Groww, Druva, HackerRank, Rubrik, Databricks, Stripe, Coinbase, Twilio, MongoDB, GitLab, Elastic, Airbnb, Okta, InMobi, CRED, Zeta, Paytm, Meesho, FamPay, Pocket FM, Hevo Data, Sarvam AI, Atlan, Notion, OpenAI, Airwallex, Composio and smallest.ai.
- **Field mapping:**
  - **Greenhouse** (`jobs[]`):
    - `source_id = str(id)`, `title`, `location.name`, `url = absolute_url`
    - `text = html_to_text(content)`
    - `posted_at = first_published or updated_at`
  - **Lever** (top-level array):
    - `source_id = id`, `title = text`, `location = categories.location`, `url = hostedUrl`
    - `text = descriptionPlain`, plus each `lists[].text` and `html_to_text(lists[].content)`, plus `additionalPlain`
    - `posted_at = createdAt` in ms
    - `remote = workplaceType == "remote"`
  - **Ashby** (`jobs[]` with `isListed` true):
    - `source_id = id`, `title`, `location` (plus `secondaryLocations[].location` joined with " / "), `url = jobUrl`
    - `text = descriptionPlain`
    - `posted_at = publishedAt`, `remote = isRemote`
  - **Adzuna** (`results[]`):
    - `source_id = str(id)`, `title`, `company = company.display_name`, `location = location.display_name`, `url = redirect_url`
    - `text = html_to_text(description)`, `posted_at = created`
- **Deadline:** always `None`. None of these APIs states one reliably.
- **Adzuna URL:** `https://api.adzuna.com/v1/api/jobs/in/search/{page}?` plus `urlencode({"app_id","app_key","results_per_page":50,"what":query,"content-type":"application/json"})`.
- **`urllib_fetch`:**
  - Only `https` to the four hosts, otherwise `FetchError`.
  - Sends `User-Agent: Slate-jobs-refresh`, with `timeout=15`.
  - Reads at most `5_000_001` bytes and raises if the body is larger.
  - Wraps every exception in `FetchError.for_url`.
- **`FetchError.for_url(url, reason)`** keeps only scheme, host and path.

- [ ] **Step 5: Run them and watch them pass**

Run the Step 3 command. Expected: PASS. Then run `uv run mypy slate/feeds`. Expected: clean.

- [ ] **Step 6: Commit**

```bash
git add api/slate/feeds api/slate/settings.py api/tests/feeds api/tests/fixtures/feeds
git commit -m "Read listings from Greenhouse, Lever, Ashby and Adzuna"
```

---

### Task 3: Jobs table — level, source name, seen dates; samples out of the database

**Files:**
- Create: `api/slate/db/migrations/versions/0010_real_jobs.py`
- Create: `api/tests/fixtures/sample_jobs.json` (the `listings` part moved from `slate/domain/data/sample_jobs.json`), `api/tests/listings.py` (test helpers)
- Create: `api/slate/domain/data/learning.json` (the `learning` part, unchanged for now)
- Delete: `api/slate/domain/data/sample_jobs.json`
- Modify:
  - `api/slate/db/models.py` (`Job`: `level`, `source_name`, `posted_at`, `last_seen_at`)
  - `api/slate/domain/jobs.py`: `Listing` gains `level: Literal["intern","entry"] = "entry"`, `source_name: str = ""`, `posted_at: datetime | None = None`, `last_seen_at: datetime | None = None`. Remove `load_sample_listings`.
  - `api/slate/db/jobs.py` (read the new columns)
  - `api/slate/db/migrations/versions/0004_jobs.py`: freeze its seed. Inline the 5 sample rows into the migration so it no longer reads the deleted JSON; the migration stays as history.
  - `api/slate/domain/roadmap.py` (`load_sample_learning` → `load_learning`, reading `learning.json`)
  - Tests that used `load_sample_listings` or the seeded rows: `tests/domain/test_jobs.py`, `tests/domain/test_roadmap.py`, `tests/domain/test_targets.py`, `tests/domain/test_domain_errors.py`, `tests/test_job_repository.py`, `tests/test_migrations.py`, `tests/test_jobs_api.py`, `tests/test_roadmap_api.py`, `tests/test_drafts_api.py`, `tests/test_draft_repository.py`
- Test: `api/tests/test_migrations.py`

**Interfaces:**
- Produces:
  - `tests/listings.py: sample_listings() -> tuple[Listing, ...]`
  - `tests/listings.py: insert_listings(engine: Engine, listings: Iterable[Listing]) -> dict[str, uuid.UUID]`, keyed by `source_id`
  - The `jobs` columns `level text not null default 'entry' check (level in ('intern','entry'))`, `source_name text not null default ''`, `posted_at timestamptz null` and `last_seen_at timestamptz not null default now()`
  - `load_learning() -> dict[str, LearningStep]`

- [ ] **Step 1: Write the failing migration tests**

```python
def test_upgrade_adds_real_job_columns(engine):
    assert {"level", "source_name", "posted_at", "last_seen_at"} <= table_columns(engine, "jobs")

def test_upgrade_removes_sample_jobs(engine):
    with engine.connect() as c:
        assert c.execute(text("select count(*) from jobs where source = 'sample'")).scalar_one() == 0

def test_level_is_intern_or_entry(engine):
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("insert into jobs (source, source_id, title, company, location, url, skills, observed, level) "
                       "values ('t','x','T','C','Pune','https://e.com','{}','present','senior')"))
```

Replace `test_upgrade_seeds_sample_jobs` and its re-run test with `test_0004_seed_is_frozen`. It asserts that 0004's module no longer imports `slate.domain`.

- [ ] **Step 2: Run them and watch them fail**

Run: `uv run pytest tests/test_migrations.py -q`. Expected: the new tests FAIL.

- [ ] **Step 3: Implement the migration, model and repository read**

- `0010_real_jobs` revises `0009_resume_insight`.
- Upgrade adds the columns, then `delete from jobs where source = 'sample'`. Drafts with `job_id` pointing at a sample row block that delete, so first run `delete from drafts where job_id in (select id from jobs where source='sample')`. Those drafts exist only on dev databases. Record it in the ledger as a Ruling.
- Downgrade drops the columns. It doesn't re-seed: the samples are gone for good.

- [ ] **Step 4: Move the samples into test fixtures, then make the whole suite green**

`load_learning` reads `slate/domain/data/learning.json`. Every test that read samples now calls `tests/listings.sample_listings()`. Tests that need rows call `insert_listings` and delete them in teardown.

Run: `TEST_DATABASE_URL=postgresql+psycopg:///slate_test uv run pytest -q`. Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add -A api
git commit -m "Add level and seen dates to jobs and take the sample listings out of the database"
```

---

### Task 4: Refresh — dedupe, upsert, freshness and purge

**Files:**
- Create: `api/slate/feeds/refresh.py`, `api/slate/feeds/__main__.py`
- Modify: `api/slate/db/jobs.py` (write side); `api/slate/domain/jobs.py` (`freshness` for Adzuna's 3-day rule)
- Test: `api/tests/feeds/test_refresh.py`, `api/tests/domain/test_jobs.py`

**Interfaces:**
- Consumes: Task 2 (`Posting`, `fetch_board`, `fetch_adzuna`, `load_config`, `Fetch`, `FetchError`) and Task 1.
- Produces:
  - `@dataclass(frozen=True) class Report: stored: int; dropped_level: int; dropped_place: int; failed: tuple[str, ...]; skipped: tuple[str, ...]`
  - `refresh(engine: Engine, settings: Settings, fetch: Fetch, now: datetime) -> Report`
  - `db.jobs.upsert_source(session, source: str, listings: Sequence[Listing], now: datetime, complete: bool) -> None`
  - `db.jobs.mark_failed(session, source: str) -> None`
  - `db.jobs.purge(session, now: datetime) -> int`
  - `ADZUNA_UNKNOWN_AFTER_DAYS = 3`, `PURGE_AFTER_DAYS = 14`
  - `python -m slate.feeds` prints the report as one JSON line.

- [ ] **Step 1: Write the failing tests** (fake `fetch` keyed by URL prefix, serving fixtures)

```python
def test_refresh_stores_only_india_intern_and_entry(engine, settings_with_adzuna):
    report = refresh(engine, settings_with_adzuna, fake_fetch(), NOW)
    rows = all_jobs(engine)
    assert rows and all(r.level in ("intern", "entry") for r in rows)
    assert report.dropped_level > 0 and report.dropped_place > 0

def test_missing_after_complete_board_fetch_is_no_longer_listed(engine): ...
    # refresh twice; second fixture lacks one Stripe job -> observed == "missing_after_complete_refresh"

def test_failed_board_marks_unknown_and_others_still_refresh(engine, caplog):
    # fetch raises FetchError for stripe only
    report = refresh(engine, s, fetch_failing("boards-api.greenhouse.io/v1/boards/stripe"), NOW)
    assert "greenhouse:stripe" in report.failed
    assert stripe_rows_observed(engine) == {"fetch_failed"}
    assert lever_rows_count(engine) > 0
    assert "key1" not in caplog.text

def test_no_adzuna_key_skips_adzuna(engine):
    report = refresh(engine, settings_without_adzuna, fake_fetch(), NOW)
    assert report.skipped == ("adzuna",)

def test_board_copy_wins_over_adzuna_duplicate(engine): ...
    # adzuna fixture has a job with the same normalised (title, company, city) as a Stripe board job -> one row, source "greenhouse:stripe"

def test_adzuna_absent_is_not_no_longer_listed(engine): ...
    # second refresh without that adzuna id -> observed still "present", last_seen_at unchanged

def test_purge_deletes_unseen_after_14_days(engine): ...

def test_refresh_is_repeatable(engine):
    refresh(...); a = all_jobs(engine); refresh(...); assert ids_of(all_jobs(engine)) == ids_of(a)
```

In `tests/domain/test_jobs.py`:

```python
def test_adzuna_unseen_over_3_days_is_unknown():
    item = listing(source="adzuna", last_seen_at=NOW - timedelta(days=4))
    assert freshness(item, NOW) == "unknown"
def test_board_unseen_is_not_unknown_by_age_alone():
    assert freshness(listing(source="lever:cred", last_seen_at=NOW - timedelta(days=4)), NOW) == "active"
```

- [ ] **Step 2: Run them and watch them fail**

Run: `uv run pytest tests/feeds/test_refresh.py tests/domain/test_jobs.py -q`. Expected: FAIL.

- [ ] **Step 3: Implement**

- **Each source:**
  - Fetch every posting, then normalise.
  - Drop postings that fail `in_india` (count them in `dropped_place`) or whose `classify_level` gives mid or senior (count them in `dropped_level`).
  - `skills = tuple(sorted({e.skill for e in find_known_skills(title + "\n" + text)}))`.
- **Dedupe:**
  - The key is `(normalize(title), normalize(company), first location_candidates(location))`.
  - Boards are processed before Adzuna, and an Adzuna posting whose key already exists is dropped.
- **Writes:**
  - Boards: `upsert_source(..., complete=True)` sets `observed='present'` and `last_seen_at=now` for the given rows. Other rows of that source become `missing_after_complete_refresh`.
  - Adzuna: `complete=False` upserts only, across all queries and pages.
  - A failed board calls `mark_failed`. A failed Adzuna page is recorded in `failed`; the rows already fetched are kept.
- **Transactions:** each source writes in its own transaction, so one failure doesn't undo the others.
- **Purge** deletes rows whose `last_seen_at` is older than 14 days, plus `missing_after_complete_refresh` rows not seen for 14 days. Drafts referencing a purged row: `drafts.job_id` must not block the delete. Check the FK in 0006; if it's `restrict`, skip purging rows that drafts reference and record it in the ledger as a Ruling.
- **Logging:** use `logging.getLogger("slate.feeds")`, with failures logged at WARNING as `str(FetchError)`.

- [ ] **Step 4: Run the tests and watch them pass**

Then run the full API check from Global Constraints. Expected: all pass.

- [ ] **Step 5: Try it against real boards once (manual, not a test)**

Run: `cd api && uv run python -m slate.feeds`, against a local database, not slate-dev.
Expected: JSON with `stored` > 0 and `skipped` == `["adzuna"]` while there is no key. Note the counts in the ledger.

- [ ] **Step 6: Commit**

```bash
git add -A api
git commit -m "Refresh real listings from every source with honest freshness"
```

---

### Task 5: API — jobs fields, pasted-job match, hidden states

**Files:**
- Modify: `api/slate/api/routes/jobs.py`, `api/slate/api/routes/targets.py`, `api/slate/domain/jobs.py` (`search_jobs`)
- Test: `api/tests/test_jobs_api.py`, `api/tests/test_targets_api.py`, `api/tests/domain/test_jobs.py`

**Interfaces:**
- Consumes: `Listing.level/source_name/posted_at` (Task 3), `targets.as_listing` (`slate/domain/targets.py:87`), `jobs.match`.
- Produces:
  - `JobCard` (API) adds `level: Literal["intern","entry"]`, `source_name: str` and `posted_at: datetime | None`.
  - `search_jobs(..., limit: int = 500)` drops `closed` and `no_longer_listed`. With an empty `resume_skills` and no resume it sorts by `(posted_at desc nulls last, source, source_id)`.
  - `GET /v1/targets?resumeId=` makes `TargetListItem` add `match_score: float | None`, `matched_skills: list[str] | None`, `missing_skills: list[str] | None` and `reason: str | None`. These are filled only with `resumeId`. Only the latest version of each root target is listed with a match: the earlier versions carry nulls.

- [ ] **Step 1: Write the failing tests**

```python
def test_cards_carry_level_source_name_and_posted_at(client, listings): ...
def test_closed_and_no_longer_listed_are_hidden(client, engine): ...   # Review Focus 5
def test_results_capped_at_500(client, engine): ...                    # insert 501 rows
def test_without_resume_newest_first(client, engine): ...
def test_targets_with_resume_carry_match(client):
    # paste "Need Python and SQL and Docker", resume has python, sql
    item = client.get(f"/v1/targets?resumeId={rid}", headers=ME).json()[0]
    assert item["matchedSkills"] == ["Python", "SQL"] and item["missingSkills"] == ["Docker"]
def test_target_naming_no_skills_scores_zero_with_reason(client):       # Review Focus 3
    assert item["matchScore"] == 0.0 and "names no required skills" in item["reason"]
def test_targets_other_users_resume_404(client): ...
def test_targets_without_resume_match_null(client): ...
```

- [ ] **Step 2: Run them and watch them fail**

Run: `uv run pytest tests/test_jobs_api.py tests/test_targets_api.py -q`. Expected: FAIL.

- [ ] **Step 3: Implement**

`list_targets` loads the resume through `resumes.get(session, principal.id, resume_id)`, returning 404 when it's missing. Each target's match is `jobs.match(skills, targets.as_listing(target))`. Doing that needs the raw text, so load it in the repository and keep it out of the list response.

- [ ] **Step 4: Run them and watch them pass**

Run the full API check. Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git commit -am "Show level and source on job cards, hide closed listings and score pasted jobs"
```

---

### Task 6: Roadmap over the roles in view; spec update

**Files:**
- Modify: `api/slate/domain/roadmap.py`, `api/slate/api/routes/roadmap.py`, `api/slate/domain/data/learning.json`, `SPEC.md` (§2, §4.2, §4.7, §9)
- Test: `api/tests/domain/test_roadmap.py`, `api/tests/test_roadmap_api.py`

**Interfaces:**
- Consumes: `db.jobs.get`, `db.targets.get` (latest owned version), `targets.as_listing`.
- Produces:
  - `build_roadmap(resume_skills: Iterable[str], listings: Sequence[Listing], learning: Mapping[str, LearningStep], focus: Listing | None = None) -> tuple[Milestone, ...]`
  - `Milestone` adds `demand: int` and `of: int`. `why` reads `f"{skill} appears in {demand} of {of} roles in view but is not on your resume."`
  - Request: `RoadmapRequest{resume_id, job_ids: list[UUID] = [] (max 500), target_ids: list[UUID] = [] (max 50), focus_job_id: UUID | None, focus_target_id: UUID | None}`
  - API `Milestone` adds `demand: str`, formatted `"21 of 143"`.

- [ ] **Step 1: Write the failing tests**

```python
def test_orders_by_demand_then_name(): ...
def test_focus_limits_to_that_roles_gaps_but_counts_demand_across_all(): ...
def test_skill_without_learning_entry_gets_generic_step(): ...
# API
def test_guest_can_get_roadmap(client): ...                     # was test_guests_need_an_account
def test_empty_ids_is_422(client): ...
def test_focus_must_be_in_ids_is_422(client): ...
def test_foreign_target_id_is_404(client): ...
def test_too_many_job_ids_is_422(client): ...                   # 501 ids
def test_unknown_job_id_is_404(client): ...
def test_pasted_target_with_no_skills_in_set_is_fine(client): ... # Review Focus 3
```

Delete `test_unknown_role`; `role_unknown` leaves the roadmap. Interview keeps its own `role_unknown`.

- [ ] **Step 2: Run them and watch them fail**

Expected: FAIL.

- [ ] **Step 3: Implement**

- The route switches from `require_account` to `current_user` and loads every id in one session. Any id that's missing or not owned gives 404 `not_found`.
- Pydantic validators enforce non-empty ids, the length caps and that the focus is among the ids.
- `learning.json` gains entries for the 20 catalog skills most often missing in the Task 4 manual refresh counts. Each entry has an official-docs resource and a sensible `etaWeeks`.
- Rewrite SPEC.md:
  - §2: replace the sample-listings line with the real sources.
  - §4.2: add level, sourceName and postedAt; describe the hidden states.
  - §4.7: the new request shape.
  - §9: close the "Real job source" question, citing the design doc.

- [ ] **Step 4: Run the full API check**

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git commit -am "Build the roadmap from the roles in view and let guests use it"
```

---

### Task 7: Safe link reader

**Files:**
- Create: `api/slate/links/__init__.py`, `api/slate/links/safe_fetch.py`, `api/slate/links/readers.py`
- Create: `api/tests/fixtures/links/` with `amazon_search.json`, `google_job.html`, `workday_job.json`, `microsoft_job.json`, `jsonld_job.html` and `no_jsonld.html`
- Test: `api/tests/links/test_safe_fetch.py`, `api/tests/links/test_readers.py`

**Interfaces:**
- Consumes: `html_to_text` (Task 1), `fetch_board` / `Board` (Task 2) for Greenhouse, Lever and Ashby job URLs.
- Produces:
  - `class LinkError(DomainError)` with codes `link_not_allowed` and `link_unreadable`.
  - `Resolve = Callable[[str], list[str]]`, which returns the IPs for a host.
  - `safe_fetch(url: str, *, resolve: Resolve = system_resolve, open_ip: OpenIp = https_open_ip) -> FetchedPage`
  - `@dataclass(frozen=True) class FetchedPage: url: str; content_type: str; body: bytes`
  - `@dataclass(frozen=True) class ReadPosting: title: str; company: str; location: str; url: str; text: str; site: str`
  - `read_link(url: str, fetch: Callable[[str], FetchedPage] = safe_fetch) -> ReadPosting`
  - `BLOCKED_SITES = ("linkedin.com", "naukri.com", "indeed.com", "glassdoor.com", "glassdoor.co.in", "instahyre.com")`

- [ ] **Step 1: Record the fixtures**

Fetch each one once by hand:
- an Amazon `search.json` filtered to one India job;
- one Google job page;
- one Workday job JSON (any public tenant with an India job);
- one Microsoft job JSON;
- one careers page that has `JobPosting` JSON-LD, and one that has none.

Trim them to the parts the readers use.

- [ ] **Step 2: Write the failing tests**

```python
@pytest.mark.parametrize("url", [
    "http://example.com/job", "https://example.com:8443/job", "https://user:pw@example.com/job",
    "https://" + "a" * 2050 + ".com", "ftp://example.com/x",
])
def test_bad_urls_refused(url):
    with pytest.raises(LinkError, match="link_not_allowed"): safe_fetch(url, resolve=public, open_ip=never)

@pytest.mark.parametrize("ip", ["127.0.0.1", "10.0.0.5", "172.16.1.1", "192.168.1.1", "169.254.169.254",
                                "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "224.0.0.1"])
def test_private_addresses_refused(ip):
    with pytest.raises(LinkError, match="link_not_allowed"):
        safe_fetch("https://evil.example/job", resolve=lambda h: [ip], open_ip=never)

def test_any_private_ip_among_answers_refuses(): ...      # resolve returns ["93.184.216.34", "10.0.0.1"]
def test_connects_to_the_vetted_ip(): ...                 # open_ip receives the IP that resolve returned, with the Host/SNI set to the host
def test_redirect_to_private_host_refused(): ...          # first hop 302 -> https://internal.example (resolves 10.x)
def test_more_than_3_redirects_refused(): ...
def test_body_over_2mb_refused(): ...
def test_blocked_sites_refused_by_name():
    with pytest.raises(LinkError) as e: read_link("https://www.linkedin.com/jobs/view/1", fetch=never)
    assert e.value.code == "link_not_allowed" and "Paste the description" in e.value.message
def test_amazon_reader(): p = read_link(AMZ_URL, fetch=fixture("amazon_search.json")); assert "Basic qualifications" in p.text or "BASIC QUALIFICATIONS" in p.text.upper()
def test_google_reader_finds_minimum_and_preferred(): ...
def test_greenhouse_lever_ashby_job_urls_use_their_apis(): ...
def test_workday_and_microsoft_readers(): ...
def test_generic_page_uses_jsonld_jobposting(): ...
def test_generic_page_without_jsonld_is_unreadable():
    with pytest.raises(LinkError, match="link_unreadable"): read_link("https://acme.example/careers/1", fetch=fixture("no_jsonld.html"))
```

- [ ] **Step 3: Run them and watch them fail**

Run: `uv run pytest tests/links -q`. Expected: FAIL on import.

- [ ] **Step 4: Implement**

- **`safe_fetch`:**
  - Parse with `urllib.parse`. Require `https`, port none or 443, no userinfo, and a URL of at most 2,048 characters.
  - Resolve with `socket.getaddrinfo`. Every address must be `ipaddress.ip_address(x).is_global` and not multicast; otherwise refuse.
  - `https_open_ip` uses `http.client.HTTPSConnection(ip, 443, timeout=10)` with `server_hostname=host` through an `ssl` context wrapper and sends `Host: host`. No redirects are followed automatically.
  - Follow `Location` by hand, at most 3 hops, running the same checks on each.
  - Read at most 2,000,001 bytes; refuse anything larger.
  - Keep a 10 s overall deadline across hops.
- **`read_link`:**
  - Check `BLOCKED_SITES` on the registrable host suffix first.
  - Then dispatch by host and path pattern to the per-site reader, using the table in spec §4.
  - Fallback: parse `<script type="application/ld+json">` blocks, including `@graph` arrays, find `@type` `JobPosting`, and take `title`, `hiringOrganization.name`, `jobLocation`, and `description` (passed through `html_to_text`), plus `qualifications`, `experienceRequirements`, `educationRequirements` and `skills` when present.
  - Empty text means `link_unreadable`.

- [ ] **Step 5: Run them and watch them pass, then run mypy**

Expected: pass and clean.

- [ ] **Step 6: Commit**

```bash
git add api/slate/links api/tests/links api/tests/fixtures/links
git commit -m "Read job links safely from Amazon, Google, Workday, Microsoft, ATS boards and JobPosting data"
```

---

### Task 8: Requirements extraction and link targets

**Files:**
- Create: `api/slate/domain/requirements.py`, `api/slate/llm/requirements_extract.py`
- Create: `api/slate/db/migrations/versions/0011_target_requirements.py`
- Create: `api/slate/db/link_checks.py`
- Modify:
  - `api/slate/db/models.py` (`Target.requirements` JSONB null; `Target.label` text not null default `'user_pasted_not_verified'`, check in (`user_pasted_not_verified`, `fetched_from_link`); `LinkCheck` table `id, user_id, created_at`)
  - `api/slate/db/targets.py`
  - `api/slate/api/routes/targets.py`
- Test: `api/tests/domain/test_requirements.py`, `api/tests/llm/test_requirements_extract.py`, `api/tests/test_targets_api.py`, `api/tests/test_migrations.py`

**Interfaces:**
- Consumes: `read_link` (Task 7), `get_resume_llm` (`api/slate/api/auth.py`), `llm_calls.reserve(..., purpose="requirements_extract")`, `find_known_skills`.
- Produces:
  - `@dataclass(frozen=True) class Requirement: kind: Literal["minimum","preferred"]; text: str; quote: str; skills: tuple[str, ...]`
  - `@dataclass(frozen=True) class Requirements: items: tuple[Requirement, ...]; years_min: int | None; degree: Literal["bachelor","master","phd"] | None; by: Literal["model","rules"]`
  - `requirements_by_rules(text: str) -> Requirements`
  - `extract_requirements(text: str, llm: LLMClient) -> Requirements | None`, which returns None so the caller falls back to rules.
  - `to_json(r) -> dict` and `from_json(d) -> Requirements`
  - `link_checks.reserve(session, user_id) -> bool`, allowing 10 per user per rolling hour under an advisory lock, like `llm_calls`.
  - `POST /v1/targets/from-link {url}` returns 201 `Target`. `Target` and `TargetListItem` gain `label: Literal["user_pasted_not_verified","fetched_from_link"]`. `Target` gains `requirements: RequirementsOut | None`.

- [ ] **Step 1: Write the failing tests**

```python
def test_rules_split_by_headings():
    text = "About\nBuild things.\nBasic Qualifications\n- 1+ years of Java\n- Bachelor's in CS\nPreferred Qualifications\n- AWS\n"
    r = requirements_by_rules(text)
    assert [i.kind for i in r.items] == ["minimum", "minimum", "preferred"]
    assert r.years_min == 1 and r.degree == "bachelor" and r.by == "rules"
def test_rules_without_headings_every_skill_is_minimum(): ...
def test_model_items_whose_quote_is_not_in_text_are_dropped(): ...   # FakeLLM returns one real, one invented quote
def test_model_output_invalid_returns_none(): ...
def test_posting_fence_tags_inside_text_are_defused(): ...           # mirrors resume_extract test
def test_hostile_text_is_fast(): ...                                  # 200 KB of "1-" repeated, < 0.5 s
# API
def test_from_link_creates_target_with_requirements(client, monkeypatch): ...  # override read_link + get_resume_llm
def test_from_link_blocked_site_is_400_link_not_allowed(client): ...
def test_from_link_unreadable_is_422_link_unreadable(client): ...
def test_from_link_11th_in_an_hour_is_429(client): ...
def test_from_link_over_llm_limit_falls_back_to_rules(client): ...    # requirements.by == "rules"
def test_pasted_target_gets_rules_requirements_without_model(client): ...
def test_revise_recomputes_requirements(client): ...
# migrations
def test_upgrade_adds_target_requirements_and_label(engine): ...
```

- [ ] **Step 2: Run them and watch them fail**

Expected: FAIL.

- [ ] **Step 3: Implement**

- **Prompt:** mirrors `resume_extract.build_prompt`. The posting is fenced in `<posting>` tags, and any fence tags inside it are defused. It asks for JSON `{minimum:[{text,quote}], preferred:[...], yearsMin, degree}`.
- **Verification:**
  - A quote must be in the posting text after whitespace normalisation, and at most 300 characters.
  - At most 25 items.
  - `skills` come from `find_known_skills(quote)`.
  - `years_min` must be 0–20 and its digits must appear in some quote.
- **Model order:** call the model only when `reserve` allows it. Otherwise, or when the result is None, use `requirements_by_rules`.
- **HTTP errors:**
  - `link_not_allowed` → 400
  - `link_unreadable` → 422
  - `link_rate_limited` → 429
- **Mapping a `ReadPosting` to a target:** `title`, `organization = company`, `raw_text = text`, `source_url = url` (the final URL after redirects) and `label = "fetched_from_link"`.

- [ ] **Step 4: Run the full API check**

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add -A api
git commit -m "Create targets from job links and split their requirements into minimum and preferred"
```

---

### Task 9: Fit verdict and how to get closer

**Files:**
- Create: `api/slate/domain/fit_check.py`
- Modify: `api/slate/api/routes/targets.py` (add `GET /v1/targets/{target_id}/check`)
- Test: `api/tests/domain/test_fit_check.py`, `api/tests/test_targets_api.py`

**Interfaces:**
- Consumes:
  - `Requirements` (Task 8);
  - `ParsedResume`, `total_experience_months` (`slate/domain/resume.py:224`), and `SkillEvidence.source` (`skills_list` means listed but unproven);
  - `build_roadmap` (Task 6) and the stored listings, for the learn fixes and "look at these meanwhile".
- Produces:
  - `Mark = Literal["met","unproven","missing","unknown"]`
  - `Verdict = Literal["not_yet","stretch","worth_applying","strong_fit"]`
  - `@dataclass(frozen=True) class Checked: requirement: Requirement; mark: Mark; resume_evidence: str | None`
  - `@dataclass(frozen=True) class Fix: kind: Literal["resume_fix","learn","apply"]; title: str; detail: str; eta_weeks: int | None = None; job_id: uuid.UUID | None = None`
  - `@dataclass(frozen=True) class FitCheck: verdict: Verdict; minimum_met: int; minimum_total: int; preferred_met: int; preferred_total: int; holding_back: str | None; checked: tuple[Checked, ...]; fixes: tuple[Fix, ...]`
  - `check_fit(parsed: ParsedResume, req: Requirements, listings: Sequence[StoredListing], learning: Mapping[str, LearningStep]) -> FitCheck`
  - `NOTE = "This is a fit check against the posting's own requirements, not a hiring prediction. Slate has no data on who gets hired."`

- [ ] **Step 1: Write the failing tests** (one per rule in spec §4)

```python
def test_years_missing_is_not_yet(): ...            # years_min=1, resume 0 months
def test_internship_months_count_toward_years(): ...  # 14 months of internships, years_min=1 -> not blocked
def test_degree_missing_is_not_yet(): ...
def test_over_half_minimum_missing_is_not_yet(): ...
def test_one_or_two_minimum_missing_is_stretch(): ...
def test_all_minimum_half_preferred_is_strong_fit(): ...
def test_all_minimum_less_than_half_preferred_is_worth_applying(): ...
def test_skills_list_only_is_unproven_and_counts_as_met(): ...
def test_unknown_items_are_not_counted(): ...          # "Strong communication skills"
def test_holding_back_order_years_then_degree_then_skills(): ...
def test_fixes_order_and_cap_6(): ...                  # resume_fix first, then learn minimum, learn preferred, apply; len <= 6
def test_apply_fix_lists_up_to_3_listings_fully_met(): ...
def test_same_input_same_output(): ...
# API
def test_check_returns_verdict_and_note(client): ...
def test_check_other_users_target_or_resume_404(client): ...
def test_check_target_without_requirements_uses_rules_on_the_fly(client): ...  # older pasted targets
```

- [ ] **Step 2: Run them and watch them fail**

Expected: FAIL.

- [ ] **Step 3: Implement `check_fit` and the route**

- **Marks:**
  - A requirement is `met` when it has skills and every one has resume evidence from a source other than `skills_list`. `resume_evidence` is that evidence line.
  - It is `unproven` when every skill is on the resume and some only through `skills_list`.
  - It is `missing` when any skill is absent.
  - A requirement with no skills is `unknown`, unless it is the years or degree item, which compares against months or education.
- **Response:**
  - The route's camelCase response matches spec §4 `GET /v1/targets/{id}/check`.
  - `holdingBack` is the full sentence, quoting the requirement text.
  - `note` is `NOTE`.

- [ ] **Step 4: Run the full API check**

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add -A api
git commit -m "Check a job's fit against its own requirements and list how to get closer"
```

---

### Task 10: Web data layer for Roles

**Files:**
- Create: `web/src/lib/roles.ts`, `web/src/lib/useRoles.ts`
- Test: `web/tests/unit/roles.test.ts`

**Interfaces:**
- Consumes: `apiFetch` (`web/src/lib/api.ts:14`), `usePinnedResume()` (`web/src/lib/pinnedResume.tsx:162`).
- Produces, in `roles.ts`, all pure:
  - `type RoleCard = { kind: "listing" | "pasted"; id: string; title: string; company: string; location: string; level: "intern" | "entry" | null; matchScore: number | null; matched: string[]; missing: string[]; reason: string | null; sourceName: string; freshness: Freshness | null; postedAt: string | null; deadline: string | null; url: string | null }`
  - `toCards(jobs: JobCardDto[], targets: TargetDto[]): RoleCard[]`. Pasted jobs take the latest version per `rootId` only.
  - `type Filter = "all" | "yours" | "intern" | "entry" | "remote" | "closing"`
  - `type Sort = "fit" | "newest" | "deadline"`
  - `applyFilter(cards, filter, now: Date): RoleCard[]`
  - `filterCounts(cards, now): Record<Filter, number>`
  - `sortCards(cards, sort): RoleCard[]`. It's stable, ties go to `kind`, then `id`, and nulls come last.
  - `mostMissing(cards, n = 3): { skill: string; count: number }[]`. Count once per card, case-insensitively, then by count descending and name.
  - `closingThisWeek(card, now): boolean`: the deadline is within 7 days and not passed.
  - `seenLabel(card, now): string`, giving "careers page · seen today", "via Adzuna · seen 2 days ago" or "you pasted this".
- Produces, in `useRoles.ts`:
  - `useRoles(query: string, location: string): { state: "loading" | "ready" | "error"; cards: RoleCard[]; retry(): void }`
  - It fetches `/v1/jobs` and `/v1/targets` in parallel with the pinned `resumeId`.
  - Each request is tagged with `{userId, resumeId, query, location}`, and a response is dropped if the tag no longer matches (Review Focus 4).
  - `roadmap(token, body): Promise<RoadmapDto>`, plus `createTarget` and `reviseTarget` wrappers.
  - `targetFromLink(token, url): Promise<TargetDto>` and `checkFit(token, targetId, resumeId): Promise<FitCheckDto>`.
  - In `roles.ts`: `looksLikeLink(input: string): boolean`, true for one https token with no spaces, and `VERDICT_LABEL: Record<Verdict, string>` = `{not_yet: "Not yet", stretch: "Stretch", worth_applying: "Worth applying", strong_fit: "Strong fit"}`. Unit tests cover both.

- [ ] **Step 1: Write the failing unit tests**

Cover:
- `toCards` merges listings and pasted jobs, keeping the latest version per root.
- Every filter, plus `filterCounts`.
- `sortCards` for each sort, nulls last.
- `mostMissing` counts once per card and ignores case.
- `closingThisWeek`: a passed deadline gives false, 7 days gives true and 8 gives false.
- `seenLabel` for both sources and for pasted jobs.
- An exported `isCurrent(tag, now)` stale-guard helper drops a response once the resume or user has changed.

- [ ] **Step 2: Run them and watch them fail**

Run: `cd web && pnpm test -- roles`. Expected: FAIL.

- [ ] **Step 3: Implement `roles.ts` and `useRoles.ts`**

DTO types mirror the API's camelCase fields from Tasks 5 and 6.

- [ ] **Step 4: Run `pnpm test` and `pnpm exec tsc --noEmit`**

Expected: pass.

- [ ] **Step 5: Commit**

```bash
git add web/src/lib/roles.ts web/src/lib/useRoles.ts web/tests/unit/roles.test.ts
git commit -m "Merge jobs and pasted jobs into role cards with filters, sort and gap counts"
```

---

### Task 11: Roles screen

**Files:**
- Create in `web/src/components/app/roles/`:
  - `RolesPlace.tsx`: header, search bar, chips, strip, grid and footer
  - `RoleCardView.tsx`: the closed card
  - `RoleOpen.tsx`: the opened card with fit and focus roadmap
  - `PasteTile.tsx`: the tile and the inline form, which also handles edit and revise
  - `GapStrip.tsx`
  - `PlanSheet.tsx`: a side sheet, or a bottom sheet under 640 px
  - `FitCheckView.tsx`: the opened card for user-added jobs, laid out as the approved mockup `job-check.html`. It shows the verdict word with a four-step scale, the "What's holding you back" box, the minimum and preferred checklists with ✓ / ! / ✕ marks and the proving resume line, "How to get closer" with kind tags, and the honesty note.
  - `RolesSkeleton.tsx`
- Create: `web/public/adzuna-logo.svg`, Adzuna's official logo asset. Download it from Adzuna's developer branding page; if no official asset is available, use their text logo per their terms, and record it in the ledger as a Ruling.
- Modify: `web/src/app/app/roles/page.tsx` (render `<Suspense><RolesPlace/></Suspense>`, like Resume), `web/src/app/theme.css` (a `.roles*` section)
- Test: `web/tests/e2e/roles.spec.ts`

**Interfaces:**
- Consumes: everything from Task 7, `useReveal` / `.arrive` / `rise(base, i)` patterns from `web/src/components/app/resume/Verdict.tsx`, and `ViewTransition` as used in `ResumePlace.tsx`.

- [ ] **Step 1: Write the failing e2e test**

The test runs with a fresh guest, using the existing `guest.ts` helpers.

Precondition: e2e runs against slate-dev, so run `cd api && uv run python -m slate.feeds` against slate-dev once before it. That loads real listings from the boards, with no sample data and no test-only routes. Because real data changes, assertions check behaviour (chips filter, counts match the visible cards), not specific companies. The pasted job gives the one deterministic card.

```ts
test("roles: grid, filters, open in place, paste, plan", async ({ page }) => {
  // after adding a resume with Python, SQL
  await page.goto("/app/roles");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Roles" })).toBeVisible();
  await expect(main.getByText("Check a job you found")).toBeVisible();
  await expect(main.getByRole("button", { name: /^Internships \d+/ })).toBeVisible();
  await main.getByRole("button", { name: /^Internships/ }).click();
  // every visible card has an Intern tag
  await main.getByRole("article").first().click();
  await expect(main.getByText("To close the gap")).toBeVisible();
  await expect(main.getByRole("link", { name: "Open listing" })).toHaveAttribute("rel", /noopener/);
  await main.getByText("Check a job you found").click();
  // fill title, organisation, description "Need Python, SQL and Docker"; save
  await expect(main.getByText("you pasted this")).toBeVisible();
  await main.getByRole("button", { name: /^Yours 1/ }).click();
  await main.getByRole("button", { name: "Plan these skills" }).click();
  await expect(page.getByRole("dialog", { name: /Plan/ })).toContainText("Docker");
  await expect(page.getByText("Jobs by Adzuna")).toBeVisible();
});
test("roles: no resume shows cards without a match and a link to Resume", ...);
test("roles: pasted description gets a verdict and fixes", async ({ page }) => {
  // paste text with "Basic Qualifications\n- Python\n- Docker\nPreferred Qualifications\n- AWS"; resume has Python only
  // expect "Stretch", "You meet 1 of 2 minimum qualifications", "What's holding you back", "not a hiring prediction"
});
test("roles: a LinkedIn link is refused with a paste hint", ...);  // no network: refused by name before any fetch
test("roles: 320px is one column with no horizontal scroll", ...);
```

- [ ] **Step 2: Run it and watch it fail**

Run: `cd web && pnpm e2e roles.spec.ts`. Expected: FAIL (the heading is still the NotBuilt text).

- [ ] **Step 3: Build the components to the spec §3 and §4**

- **Paste tile:** one field. `looksLikeLink` sends the input to `targetFromLink`; anything else opens the title, organisation and description form. While a link is being read, show the Resume `Scanner` over the posting text once it returns.
- **Listing cards:** opened listing cards get "Check my chances", which calls `targetFromLink(listing.url)` and then opens the new pasted card's `FitCheckView`.
- **Link errors:** shown inline in the tile with the API's message.

- **Grid:** `display:grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr))`.
- **Opened card:** spans `grid-column: 1 / -1` in place, wrapped in a `ViewTransition` with a per-card `name`. Only one card is open at a time. Escape closes it and returns focus to the card.
- **Cards:** `<article>` with a button for the title.
- **Chips:** buttons with `aria-pressed` and their live counts.
- **Strip:** hidden when no cards are in view or none has a missing skill. "Plan these skills" calls `roadmap` with the ids in view. A pasted card's id goes in `targetIds`.
- **Opened card's roadmap:** sends the same set plus `focusJobId` or `focusTargetId`.
- **Sheet:** a `<dialog>` with the accessible name "Plan: …".
- **States** (spec §3): no resume; feed empty ("Listings are refreshing. Check back soon."); error, which reuses the shell's "Can't load" pattern; and no results.
- **Theme:** the `.roles` CSS uses the existing tokens (`--p-*`, `--sl-proved`, `--sl-missing`). No left borders. Pasted cards use a lighter surface, as in the mockup.
- **Motion:** card entrance uses `.arrive` with `--i`, capped at a 12-card stagger. Respect reduced motion.

- [ ] **Step 4: Run the e2e and full web checks**

Run: `pnpm e2e roles.spec.ts shell.spec.ts`, then the web check from Global Constraints. Expected: pass. Supabase guest-limit failures are environmental: report them verbatim and re-run after the limit resets.

- [ ] **Step 5: Look at it in the browser**

Check at 1440 and 375 px in light and dark. Compare against the approved mockup `roles-grid-notabs.html` (mix of options 1 and 2).

- [ ] **Step 6: Commit**

```bash
git add -A web
git commit -m "Build the Roles screen: card grid, filters, paste or link tile, fit check, open-in-place fit and plan sheet"
```

---

## Owner actions (not tasks)

- Register an Adzuna key and add `ADZUNA_APP_ID` / `ADZUNA_APP_KEY` to `.env`. Then re-record `adzuna_page1.json` from a real response and run `python -m slate.feeds` against slate-dev.
- Confirm Adzuna's quota and commercial terms before real users.
