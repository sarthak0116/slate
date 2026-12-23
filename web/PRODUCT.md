# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Students worldwide preparing for their first jobs and internships, with Indian students in campus placements as the main focus (final-year B.Tech, BCA, MBA and similar). Anyone else with a resume who is looking for a job can also use it. Their job: understand what their resume proves, see how they fit a role, send applications that hold up, and practise interviews.

## Product Purpose

Slate reads a resume, shows how the person fits each role (matched and missing skills with a one-line reason), drafts tailored applications that claim only what the resume supports, and runs mock interviews with feedback that remembers weak spots. Success: a student applies with drafts they trust and walks into interviews prepared.

## Positioning

Slate never puts words in the user's mouth. Every claim in a draft is checked against the user's own resume, and nothing leaves the app until the user approves that exact version on the server. Interview audio never leaves the browser; only delivery numbers are sent.

## Operating Context

Students upload a PDF or pasted resume, paste job descriptions or browse real listings, and practise interviews by typing or speaking, often on phones. Website and CLI call the same API.

## Capabilities and Constraints

- Planned features and build order: `../SPEC.md`. Today the home page, sign-in and all five places of the app work: Home, Resume, Roles, Drafts and Interview. Sign-in works: guest sessions, email codes once an email sender is set up, and Google once configured. Interview scoring follows fixed rules (no model yet), and the screens say so.
- Job listings are real ones, from Adzuna and company career boards.
- Spoken answers are measured in the browser and no audio reaches Slate. Where a browser can only turn speech into words by sending it to its maker, the app asks first.
- Claim checks are rule-based: they catch unsupported skills, inflated durations, unlisted percentages, GPAs and degrees, not paraphrase.
- Stack: Next.js app router (web), FastAPI backend, with Supabase sign-in wired (`../SPEC.md` section 7).

## Brand Commitments

- Name "Slate" is final. Its mascot and icon is Chalk, a school writing slate with a chalk face, chosen by the owner on 2026-12-22 (see `DESIGN.md`, Chalk).
- Visual direction and 3D scenes are set by the owner in conversation (see `DESIGN.md` once written).

## Evidence on Hand

None. No users, testimonials, college partners, usage numbers or press. Never fabricate any; show only true product facts.

## Product Principles

1. Only what the resume proves: no invented claims, ever.
2. The human approves: nothing is sent without explicit approval of an exact version.
3. Private by default: resumes are per-user, interview audio stays in the browser.
4. Honest limits: say what a check cannot catch and what is not built yet.
