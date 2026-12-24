<img src="web/src/app/icon.svg" alt="Chalk, the Slate mascot: a writing slate with a smiling chalk face" width="88">

# Slate

[![CI](https://github.com/sarthak0116/slate/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/sarthak0116/slate/actions/workflows/ci.yml)

Slate helps students prepare for placements and first jobs. It reads your resume, shows which roles fit and why, drafts an application for one job, and runs mock interviews.

Every draft is checked against your own resume. A draft can be exported only after you approve that exact version.

![The Slate landing page, asking: Can you back up every line of your resume?](docs/screenshots/landing.png)

## What it does

The person, the resume and the "Campus drive" job in these screenshots are made up. The other job listings are real.

### Resume

Upload a PDF or paste text. Slate ties each skill to the line that shows it, scores the resume on a fixed checklist and suggests fixes.

![The Resume screen: a resume with its skills underlined, beside a score of 95 of 100 and one suggested fix](docs/screenshots/resume.png)

### Roles

Browse real intern and entry-level listings in India, or add a job by link or description. Each role shows matched skills, missing skills and a plan to close the gaps.

![The Roles screen: a list of roles, with a fit check that rates a Data Analyst Intern role a strong fit](docs/screenshots/roles.png)

### Drafts

Get your resume rearranged for one job, using your own lines. Reword a line, edit, approve, then save as PDF. If the job asks for a skill your resume does not show, Slate says so and does not add it.

![The Drafts screen: the job's skills listed first, a line marked as moved up, and a note that Slate will not add Tableau](docs/screenshots/drafts.png)

### Interview

Practise by typing, by speaking or on a video call with Chalk, the Slate character. An interview has ten questions. It starts with your introduction, and each subject has two or three follow-ups on what you said before the next one begins. When you aim at a job, the subjects come from its posting and your resume, and each one says why it is asked. Your camera picture stays on your device. You can change Chalk's voice at any time. Weak areas from earlier sessions for the same role come back in the next one, and you can delete any session.

![The Interview screen: an answer scored 3 of 5, with the checks it met and missed](docs/screenshots/interview.png)

A **Home** screen shows where you are and what to do next.

You can start as a guest, with one resume and one draft. Approving a draft and practising interviews need an account.

## Limits

- **Claim checks follow rules.** They catch skills, durations, percentages, grades and degrees that your resume does not support. They cannot catch paraphrase, an inflated word such as "advanced Excel", or an invented employer. Approving a draft is your own check.
- **Interview scoring follows fixed rules.** No AI model scores the answers yet.
- **Slate never receives interview audio.** Your browser sends the text of your answer and a few numbers, such as pace and pauses. Some browsers can only turn speech into text through their maker's service, and Slate asks you before using it.
- **The natural voices are optional.** When one is on, ElevenLabs receives the words that Chalk speaks, which can repeat part of your answer. Without it, your browser reads the questions with its own voice.
- **Gemini is optional.** Slate removes the name, contact details, links and personal lines it finds before a resume goes to the model. Without an API key, everything except AI rewording and AI drafting still works, using rules. Interview questions are then built from the skills the job lists and the words in your answers.
- **Your interview answers go to Gemini when it is on.** It reads what you say on a subject to write the next question. Your answers are sent as you gave them, so leave out anything you do not want to share.
- **Not built yet:** the command-line client, a public deployment, and deleting or exporting all of your data.

## How it is built

```
Next.js web app  ->  FastAPI service (/v1)  ->  Postgres (Supabase)
                                            ->  Gemini (optional)
```

- `web/`: Next.js 16, React 19 and TypeScript, with GSAP for motion
- `api/slate/domain/`: the product rules in plain Python, with no web framework
- `api/slate/api/`: routes, sign-in and request limits
- `api/slate/db/`: SQLAlchemy models and Alembic migrations
- `api/slate/feeds/`: job listings from Greenhouse, Lever, Ashby and Adzuna
- `api/slate/links/`: reads a job from a link you paste
- `api/slate/llm/`: the Gemini client and prompts
- `docs/`: setup guide, designs and plans

## Run it locally

You need Python 3.12, [uv](https://docs.astral.sh/uv/), Node.js 22, pnpm and a free [Supabase](https://supabase.com) project. Follow the [setup guide](docs/setup.md) first to create the project and fill in `.env` and `web/.env.local`.

Start the API:

```bash
cd api
uv sync
uv run alembic upgrade head
uv run python -m slate.feeds   # loads the job listings
uv run uvicorn slate.api.app:create_app --factory --reload
```

Start the web app in a second terminal:

```bash
cd web
pnpm install
pnpm dev   # http://localhost:3000
```

Two optional additions to `.env`:

- `GEMINI_API_KEY` turns on AI resume reading, job requirement reading and line rewording.
- `ADZUNA_APP_ID` and `ADZUNA_APP_KEY` add Adzuna listings. Without them, listings come from company career boards only.

## Tests

The API tests need a local Postgres database, never the Supabase one. The setup guide explains how to create it.

```bash
# from api/
export TEST_DATABASE_URL=postgresql+psycopg:///slate_test
uv run pytest
uv run ruff check
uv run mypy slate

# from web/
pnpm lint
pnpm test
pnpm e2e   # Playwright, needs the full local setup
```

## More

- [SPEC.md](SPEC.md): the product plan and build order
- [web/DESIGN.md](web/DESIGN.md): the visual design, including Chalk
- [docs/setup.md](docs/setup.md): the full setup guide

## License

[MIT](LICENSE)
