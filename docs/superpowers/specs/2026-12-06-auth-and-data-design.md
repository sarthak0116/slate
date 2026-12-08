# Slate: sign-in and data

Date: 2026-12-06. Owner: Sarthak. Comes before build-plan Phase 1 (SPEC.md section 9), which builds what this decides.

## Why

Phase 1 builds dev sign-in and the first database migration. The identity model, token checks and column types are costly to change later, so they are settled here. The real Supabase hookup stays in Phase 11.

## Owner decisions

1. **Guests first.** A student can use Slate without an account, through Supabase anonymous sign-in. A guest has a real user id. Adding Google or an email later keeps the same id and every piece of data.
2. **Guests get a limited set of features:**

   | Feature | Guest | Account |
   |---|---|---|
   | Upload or paste a resume, skills and evidence | 1 resume | many, with versions |
   | Compare with sample roles or a pasted job | yes | yes |
   | Fit, gaps, next skills | yes | yes |
   | Draft with claim checks | 1 preview, cannot approve | unlimited |
   | Approve, export, download | no | yes |
   | Roadmap | no | yes |
   | Mock interviews and their memory | no | yes |
   | Data kept | deleted after 7 days of inactivity | until the user deletes it |

3. **Sign-in uses Google and a 6-digit email code.** There are no passwords. The sign-in page asks for an email, then the code.
4. **Resumes are stored as text only.** A PDF is parsed in memory and then discarded. Only `source_text` and `source_sha256` are kept, and there is no file storage.

## Builder's calls (slate-bb; the owner may overrule)

5. **Supabase from day one (owner's choice, 2026-12-06).** Development uses a free Supabase cloud project, "slate-dev": its Postgres is `DATABASE_URL` and its Auth issues real tokens. Tests never touch it; they run on a throwaway Postgres (Postgres.app locally, a `postgres:17` service in CI). SQLite is dropped because the data model uses `jsonb` and `text[]`. This changes SPEC.md section 7, which says "SQLite plus dev auth locally". Production later gets its own Supabase project.
6. **Identity.** `users.id` is the Supabase auth UUID (the `sub` claim). The row is upserted on the first verified request. `users` gains `is_anonymous` and `last_seen_at`. Dev tokens `dev:<email>` map to `uuid5(email)`, and `dev-guest:<n>` tokens act as anonymous users. Both are refused whenever a real auth provider is configured (SPEC.md 4.9).
7. **Token checks.** FastAPI verifies the Supabase JWT against the project's public keys (JWKS), checking issuer, audience and expiry. The claims it reads are `sub`, `email` and `is_anonymous`.
8. **Feature limits live in the API.** One dependency, `require_account`, guards approve, export, the roadmap and interviews, and returns 403 with the code `account_required`. Guest limits (1 resume, 1 draft preview) are checked inside the transaction. The web app only mirrors these limits.
9. **Abuse controls.** Guests pass a Cloudflare Turnstile captcha at anonymous sign-in, through Supabase's built-in support. All users have per-user rate limits and a daily cap on AI calls, and the guest cap is lower.
10. **Guest cleanup.** A daily job deletes anonymous users inactive for more than 7 days, together with all their rows (foreign keys use `ON DELETE CASCADE` from `users`). It also deletes the matching Supabase auth users.
11. **Web session.** `@supabase/ssr` keeps cookie sessions in Next.js, and the web app sends `Authorization: Bearer <access token>` to the API. When a guest upgrades to an account, the id stays the same, so the tab's private state is kept rather than cleared.

## Phase 1 scope from this doc

Phase 1 covers points 5, 6, 7 and 8, plus the `users` table with `is_anonymous` and `last_seen_at`. The API checks real slate-dev tokens, and dev tokens stay for tests only. Turnstile, the cleanup job and the web sign-in page come later.

## Non-goals

No passwords, no stored files, no roles or admin accounts yet, and no paid tiers.
