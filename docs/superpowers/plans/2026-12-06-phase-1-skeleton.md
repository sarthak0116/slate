# Phase 1: Skeleton Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A FastAPI service in `api/` with `/v1/health`, one error shape, request limits, dev sign-in that becomes Supabase JWT checks later without changing callers, a Postgres `users` table under Alembic, and CI covering the API and the web app.

**Architecture:** The `slate` package holds `api/` (app factory, middleware, auth, routers), `db/` (engine, models, Alembic) and `settings.py`, laid out as SPEC.md section 8 describes. Auth turns a Bearer token into a `Principal` (`id`, `email`, `is_anonymous`). The `current_user` dependency upserts the `users` row; `require_account` refuses guests. Tests run against a real Postgres.

**Tech Stack:** Python 3.12, uv, FastAPI, Pydantic v2, pydantic-settings, SQLAlchemy 2, Alembic, psycopg 3, PyJWT[crypto], pytest, httpx, ruff, mypy; a Supabase cloud project "slate-dev" (development database and Auth); tests on a throwaway Postgres: Postgres.app locally, a `postgres:17` service in GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-06-auth-and-data-design.md` (points 5 to 8), and SPEC.md sections 4.9, 5, 6, 8 and 9 (Phase 1).

## Global Constraints

- JSON is camelCase on the wire (Pydantic `alias_generator=to_camel`, `populate_by_name=True`).
- One error shape everywhere: `{"error": {"code": "<snake_case>", "message": "<sentence>"}}`. No tracebacks in responses.
- Every `/v1` response carries `Cache-Control: no-store`.
- Body limits: 2 MB for JSON, 5 MB for multipart; a 20-second read deadline (SPEC.md section 5).
- `users.id` is a UUID equal to the token's `sub`. Dev tokens: `dev:<email>` maps to `uuid5(SLATE_DEV_NAMESPACE, email)` and is not anonymous; `dev-guest:<n>` maps to `uuid5(SLATE_DEV_NAMESPACE, "guest:" + n)` and is anonymous.
- Dev tokens are accepted only when `SLATE_DEV_AUTH=1` and `SUPABASE_URL` is unset.
- No SQLite anywhere. `DATABASE_URL` is slate-dev's Postgres connection string (`postgresql+psycopg://…`, kept only in `.env`). Tests use `TEST_DATABASE_URL`, a throwaway Postgres, and never the Supabase project.
- Never commit `.env` or databases. No secrets in code or tests (test keys are generated at runtime).
- Commit messages follow the repo style: a plain imperative sentence, no prefix.
- Work on the branch `feat/phase-1-skeleton` off `main`.

## Review Focus

1. A token in the wrong form (`Bearer` with no value, `Basic …`, `dev:` with an empty email, `dev-guest:` with an empty n) returns 401 with code `unauthorized`, never a 500. Covered in Task 5.
2. A body with no `Content-Length` (chunked) that grows past the cap is cut off with 413, not buffered whole. Covered in Task 3.
3. Two first requests from the same new user at once create exactly one `users` row (an upsert with `ON CONFLICT`). Covered in Task 5.
4. A JWT signed by an unknown key, expired, or with the wrong issuer or audience returns 401, and the JWKS fetch failing returns 503 `auth_unavailable`, not 500. Covered in Task 5.
5. Errors raised by FastAPI and Starlette themselves (404, 405, 422) come out in the standard shape too. Covered in Task 2.

---

### Task 0: Prerequisites (local machine, owner approves)

- [x] `brew install uv`. Expected: `uv --version` prints a version.
- [x] Start Postgres.app and create the test database: `createdb slate_test`. Expected: `pg_isready` prints "accepting connections".
- [ ] The owner creates the Supabase project "slate-dev" (free tier, region Mumbai `ap-south-1`). Under Authentication, turn on anonymous sign-ins and email OTP; Google comes later, because it needs OAuth credentials.
- [ ] The owner copies `.env.example` to `.env` and fills in `DATABASE_URL` (the session pooler connection string, with `postgresql+psycopg://` as the scheme), `SUPABASE_URL`, `SUPABASE_JWKS_URL` (`<SUPABASE_URL>/auth/v1/.well-known/jwks.json`) and `SUPABASE_ANON_KEY`. Secrets go only into `.env`, never into chat or git.

### Task 1: The Python project

**Files:** Create `api/pyproject.toml`, `api/slate/__init__.py`, `api/tests/test_import.py`, `api/.python-version` (3.12).

**Interfaces:** Produces the package `slate` and the commands `uv run pytest`, `uv run ruff check`, `uv run ruff format --check` and `uv run mypy slate`, all run from `api/`.

- [ ] Write `test_import.py`: `import slate; assert slate.__version__ == "0.1.0"`. Run `uv run pytest` and see it FAIL (no package).
- [ ] Create `pyproject.toml` (dependencies as in Tech Stack; dev group: pytest, httpx, ruff, mypy) with ruff (line length 110, rules E, F, I, UP, B) and mypy (strict on `slate`). Create the package with `__version__ = "0.1.0"`.
- [ ] Run `uv run pytest && uv run ruff check && uv run mypy slate`. Expected: all pass.
- [ ] Commit: "Add the Python API project".

### Task 2: App, health check and error shape

**Files:** Create `api/slate/api/app.py`, `api/slate/api/errors.py`, `api/slate/api/routes/health.py`, `api/tests/test_errors.py`.

**Interfaces:**
- `create_app(settings: Settings | None = None) -> FastAPI`.
- `class ApiError(Exception)`, with `__init__(self, status: int, code: str, message: str)`.
- `GET /v1/health` returns 200 `{"status": "ok"}`.

- [ ] Write the tests (`fastapi.testclient.TestClient(create_app())`):
  - `test_health_ok`: 200, body `{"status": "ok"}`, header `cache-control: no-store`.
  - `test_unknown_route`: GET `/v1/nope` returns 404 with `{"error": {"code": "not_found", ...}}`.
  - `test_wrong_method`: POST `/v1/health` returns 405 with code `method_not_allowed`.
  - `test_validation_error`: a test-only route with a required body field, posted `{}`, returns 422 with code `invalid_request`.
  - `test_unhandled_error`: a test-only route that raises `RuntimeError` returns 500 with code `internal_error`, and the body does not contain "RuntimeError".
  - `test_api_error`: a route raising `ApiError(409, "conflict_x", "Msg.")` returns exactly that.

  Run them and see them FAIL.
- [ ] Implement: exception handlers for `ApiError`, `StarletteHTTPException` (mapping 404 to `not_found` and 405 to `method_not_allowed`, otherwise `http_<status>`), `RequestValidationError` and `Exception`. Add a middleware that sets `Cache-Control: no-store` on `/v1` paths.
- [ ] Run the tests. Expected: PASS. Run ruff and mypy.
- [ ] Commit: "Add the app factory, health check and error shape".

### Task 3: Request limits

**Files:** Create `api/slate/api/limits.py` and `api/tests/test_limits.py`.

**Interfaces:** `class BodyLimitMiddleware` (pure ASGI), with `__init__(self, app, json_max: int = 2_000_000, multipart_max: int = 5_000_000, read_deadline_s: float = 20.0)`.

- [ ] Write the tests:
  - `test_json_over_limit_by_header`: `Content-Length` of 2_000_001 on a JSON POST returns 413 `body_too_large` without reading the body.
  - `test_json_over_limit_chunked`: a streamed body of 3 MB with no `Content-Length` returns 413.
  - `test_multipart_allows_4mb`: a 4 MB multipart upload reaches the route.
  - `test_slow_body`: with `read_deadline_s=0.2` and a body generator that sleeps 0.5 s, the response is 408 `request_timeout`.

  See them FAIL.
- [ ] Implement: check `Content-Length` first, then wrap `receive` to count bytes and enforce the deadline with `asyncio.wait_for` on each read against the time left. Errors use the standard shape.
- [ ] Run the tests. Expected: PASS.
- [ ] Commit: "Add request body limits".

### Task 4: Settings, database and the users table

**Files:** Create `api/slate/settings.py`, `api/slate/db/engine.py`, `api/slate/db/models.py`, `api/alembic.ini`, `api/slate/db/migrations/` (env.py and the first revision), `api/tests/conftest.py` and `api/tests/test_migrations.py`.

**Interfaces:**
- `class Settings(BaseSettings)`, with fields `database_url: str`, `slate_dev_auth: bool = False`, `slate_dev_namespace: UUID`, `supabase_url: str | None = None`, `supabase_jwks_url: str | None = None`, `supabase_audience: str = "authenticated"`, `cors_origins: list[str] = []`.
- `make_engine(url: str) -> Engine`, `session_scope(engine) -> Iterator[Session]`.
- `class User(Base)`, table `users`: `id: UUID` primary key, `email: str | None`, `is_anonymous: bool` (not null), `created_at` and `last_seen_at` (`timestamptz`, server default `now()`).
- Fixtures in `conftest.py`: `engine` (session scope; runs `alembic upgrade head` on `TEST_DATABASE_URL`, then `downgrade base` at the end) and `db` (a transaction rolled back after each test).

- [ ] Write `test_migrations.py`:
  - `test_upgrade_creates_users`: inspect the columns and types: `id uuid`, `email text null`, `is_anonymous boolean not null`, two `timestamptz`.
  - `test_downgrade_then_upgrade`: base, then head, then base runs cleanly.

  See them FAIL.
- [ ] Implement the settings, engine, model and Alembic setup (env.py reads `Settings().database_url`), then generate and hand-check revision `0001_users`.
- [ ] Run `TEST_DATABASE_URL=postgresql+psycopg:///slate_test uv run pytest`. Expected: PASS.
- [ ] Commit: "Add settings, the Postgres engine and the users table".

### Task 5: Sign-in: tokens, current user, account-only guard

**Files:** Create `api/slate/api/auth.py`, `api/slate/api/routes/me.py` and `api/tests/test_auth.py`.

**Interfaces:**
- `@dataclass(frozen=True) class Principal`, with `id: UUID`, `email: str | None`, `is_anonymous: bool`.
- `verify_token(token: str, settings: Settings, jwks: JwksSource | None) -> Principal`. It raises `ApiError(401, "unauthorized", …)` and, when JWKS is unreachable, `ApiError(503, "auth_unavailable", …)`.
- `class JwksSource(Protocol)`, with `def signing_key(self, token: str) -> Any`. The production version wraps `jwt.PyJWKClient(settings.supabase_jwks_url)`.
- Dependencies: `current_user() -> Principal` (reads `Authorization`, verifies, then `INSERT … ON CONFLICT (id) DO UPDATE SET last_seen_at = now(), email = coalesce(excluded.email, users.email), is_anonymous = excluded.is_anonymous`) and `require_account() -> Principal` (raises `ApiError(403, "account_required", "Create an account to use this.")` for anonymous users).
- `GET /v1/me` returns `{"id": "<uuid>", "email": …, "isAnonymous": bool}`.

- [ ] Write the tests:
  - `test_no_header` returns 401. `test_malformed` (the parametrised forms from Review Focus 1) returns 401.
  - `test_dev_token`: `dev:asha@example.com` gives 200, and `id == uuid5(ns, "asha@example.com")`, `isAnonymous` false.
  - `test_dev_guest`: `dev-guest:7` gives `isAnonymous` true.
  - `test_dev_refused_when_supabase_set`: with `supabase_url` set, a dev token returns 401.
  - `test_dev_refused_when_flag_off` returns 401.
  - `test_jwt_valid`: an RSA key generated in the test signs `{sub, email, is_anonymous: false, iss: f"{supabase_url}/auth/v1", aud: "authenticated", exp}`, with a fake `JwksSource` returning its public key. The result is 200, and the user id equals `sub`.
  - `test_jwt_expired`, `test_jwt_wrong_aud`, `test_jwt_wrong_iss` and `test_jwt_unknown_key` each return 401.
  - `test_jwks_down`: a fake source raising `jwt.PyJWKClientConnectionError` gives 503 `auth_unavailable`.
  - `test_upsert_once_concurrent`: two threads call `/v1/me` with the same new dev token. Exactly one `users` row exists, and `last_seen_at` is set.
  - `test_guest_blocked`: a test-only route using `require_account`, called by `dev-guest:1`, returns 403 `account_required`; called by `dev:a@example.com`, it returns 200.

  See them FAIL.
- [ ] Implement `auth.py` and `me.py`. JWT checks use `jwt.decode(token, key, algorithms=["RS256", "ES256"], audience=settings.supabase_audience, issuer=f"{supabase_url}/auth/v1")`.
- [ ] Run the tests, ruff and mypy. Expected: PASS.
- [ ] Live check against slate-dev: run `uv run alembic upgrade head` with the `.env` `DATABASE_URL`, start the API, get an anonymous token from `POST <SUPABASE_URL>/auth/v1/signup` (with header `apikey: <anon key>` and body `{}`), then call `/v1/me` with it. Expected: 200, `isAnonymous: true`, and one row in slate-dev's `users` table.
- [ ] Commit: "Add sign-in tokens, the current user and the account-only guard".

### Task 6: CI

**Files:** Create `.github/workflows/ci.yml`.

- [ ] Job `api`: `ubuntu-latest`, a `postgres:17` service (user and password `postgres`, database `slate_test`, health check `pg_isready`), `astral-sh/setup-uv`, then from `api/`: `uv sync`, `uv run ruff check`, `uv run ruff format --check`, `uv run mypy slate`, and `uv run pytest` with `TEST_DATABASE_URL=postgresql+psycopg://postgres:postgres@localhost:5432/slate_test`.
- [ ] Job `web`: `pnpm/action-setup`, Node 22, then from `web/`: `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm exec tsc --noEmit` and `pnpm build`.
- [ ] Push the branch. Expected: both jobs green on the PR.
- [ ] Commit: "Run API and web checks in CI".

### Task 7: Env example, setup notes and the spec line

**Files:** Modify `.env.example` and `SPEC.md` (section 7's database row and section 9's Phase 1 line: "SQLite" becomes "Postgres"). Create `docs/setup.md`.

- [ ] `.env.example` lists `DATABASE_URL=` (slate-dev's pooler string), `TEST_DATABASE_URL=postgresql+psycopg:///slate_test`, `SUPABASE_URL=`, `SUPABASE_JWKS_URL=`, `SUPABASE_ANON_KEY=`, `SLATE_DEV_AUTH=0`, `SLATE_DEV_NAMESPACE=<a uuid4>`, `CORS_ORIGINS=http://localhost:3000`, `GEMINI_API_KEY=` and `GEMINI_MODEL=`. Remove `SLATE_STATE_URL` and `LLM_API_KEY`, which no longer apply.
- [ ] `docs/setup.md` covers creating slate-dev and switching on its auth options, filling in `.env`, installing uv, Postgres.app with `slate_test`, `uv sync`, `uv run alembic upgrade head`, `uv run uvicorn slate.api.app:create_app --factory --reload`, and the anonymous-token `curl` check from Task 5.
- [ ] Verify by following `docs/setup.md` from a clean checkout. Expected: `/v1/health` and `/v1/me` answer as documented.
- [ ] Commit: "Document local setup and move the spec to Postgres".
