# Local setup

How to run the Slate API and the web app on your machine.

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
# {"id":"<uuid>","email":null,"isAnonymous":true,"welcomed":false,"name":null,"goal":null,"smile":null}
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

## Web app

Needs the API from section 5 running and the Supabase project from section 1.

### Environment

Create `web/.env.local`:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
NEXT_PUBLIC_API_URL=http://localhost:8000
```

`NEXT_PUBLIC_CONTACT_EMAIL` is the address on the privacy and terms pages. Set it before a public build; without it the pages say that it is not set.

`NEXT_PUBLIC_API_URL` defaults to `http://localhost:8000`. The API's `CORS_ORIGINS` must include the web origin (`http://localhost:3000` by default).

### Supabase dashboard

Under Authentication:

1. Turn on anonymous sign-ins.
2. Turn on manual linking, so a guest can upgrade to an account.
3. Email codes need a custom SMTP sender, such as Resend. The built-in sender is too limited. Then edit the Magic Link email template so its body contains `{{ .Token }}`; otherwise the email carries a link and no code. A guest upgrading by email uses the Change Email Address template, so it must contain `{{ .Token }}` too (its default has only `{{ .ConfirmationURL }}`).
4. Optional, Google: create a Google OAuth client and add `http://localhost:3000/auth/callback` as a redirect URL there and in Supabase's URL configuration.

### CAPTCHA for guests and email codes

Optional in development, wanted in production, so bots can't create endless guests. It uses Cloudflare Turnstile.

1. In the Cloudflare dashboard, create a Turnstile widget for the site's domain.
2. Set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` to its site key in the web app's environment, then build and deploy.
3. Only then, in Supabase under Authentication > Bot and Abuse Protection, turn on CAPTCHA protection, choose Turnstile and paste the secret key. Turned on first, it refuses every guest and email code until the site key is live.

To try it locally, use Cloudflare's test site key `1x00000000000000000000AA`, which always passes. If Supabase's CAPTCHA protection is on, its secret must then be the test secret `1x0000000000000000000000000000000AA`, on slate-dev only. Without a site key the app shows no CAPTCHA.

### Run and test

From `web/`:

```bash
pnpm install
pnpm dev     # http://localhost:3000
pnpm test    # unit tests
pnpm e2e     # Playwright
```

Supabase limits anonymous sign-ins to about 30 an hour per IP, so the e2e runs share one guest instead of creating one per test.
