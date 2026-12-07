# Local setup

How to run the Slate API on your machine. The web app has its own notes in `web/README.md`.

## 1. Supabase project "slate-dev"

Development uses a free Supabase cloud project. Its Postgres is the development database and its Auth issues real sign-in tokens.

1. Create a project named `slate-dev` on the free tier, in the Mumbai region (`ap-south-1`).
2. Under Authentication, turn on anonymous sign-ins and email OTP. Google comes later, because it needs OAuth credentials.

## 2. Fill in `.env`

Copy the example at the repository root:

```bash
cp .env.example .env
```

Then fill in:

- `DATABASE_URL`: the session pooler connection string from the project's Connect panel, with the scheme changed to `postgresql+psycopg://`.
- `SUPABASE_URL`: the project URL, such as `https://<ref>.supabase.co`.
- `SUPABASE_JWKS_URL`: `<SUPABASE_URL>/auth/v1/.well-known/jwks.json`.
- `SUPABASE_ANON_KEY`: the project's anon (publishable) key.

Keep secrets in `.env` only. It is ignored by git.

## 3. Tools

```bash
brew install uv
```

Tests run on a throwaway local Postgres, never on slate-dev. With [Postgres.app](https://postgresapp.com) running:

```bash
createdb slate_test
pg_isready   # prints "accepting connections"
```

## 4. Install and migrate

```bash
cd api
uv sync
uv run alembic upgrade head   # creates the tables in slate-dev
```

## 5. Run the API

```bash
uv run uvicorn slate.api.app:create_app --factory --reload
curl -s localhost:8000/v1/health   # {"status":"ok"}
```

## 6. Check sign-in with a guest token

Ask slate-dev for an anonymous user, then call `/v1/me` with its access token:

```bash
set -a; source ../.env; set +a
TOKEN=$(curl -s -X POST "$SUPABASE_URL/auth/v1/signup" \
  -H "apikey: $SUPABASE_ANON_KEY" -H "Content-Type: application/json" -d '{}' \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["access_token"])')
curl -s localhost:8000/v1/me -H "Authorization: Bearer $TOKEN"
# {"id":"<uuid>","email":null,"isAnonymous":true}
```

The `users` table in slate-dev now has one row for that guest.

## Tests and checks

From `api/`:

```bash
export TEST_DATABASE_URL=postgresql+psycopg:///slate_test
uv run pytest
uv run ruff check
uv run ruff format --check
uv run mypy slate
```

The tests refuse to run without `TEST_DATABASE_URL`, and refuse a URL that points at Supabase.

Dev tokens (`dev:<email>` and `dev-guest:<n>`) work only when `SLATE_DEV_AUTH=1` and `SUPABASE_URL` is unset. The tests use them; a normal setup does not need them.
