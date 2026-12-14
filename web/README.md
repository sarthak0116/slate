# Slate web

Next.js app for the Slate website: the home page, sign-in and the app shell with its five places. Sign-in works (guest; email code once an email sender is set up; Google once configured). Resume works: upload a PDF or paste the text, see each skill tied to its line, review skills into a new version and switch versions from the context bar. The other agents are not built yet. Setup: `../docs/setup.md`.

```bash
pnpm install
pnpm dev      # http://localhost:3000
pnpm lint
pnpm test
pnpm e2e
pnpm build
```

See `../SPEC.md` for the product plan.
