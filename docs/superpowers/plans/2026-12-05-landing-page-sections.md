# Slate landing page sections (slate-bb) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the page's DOM sections (fit window, promise cards, nav) as alive and as tied to the product's proof logic as the 3D scenes, then polish the whole page, without touching the scene files.

**Architecture:** Plain React state plus CSS transitions and keyframes (transform and opacity only) in the existing components. Promise loops use the vendored kit's `[data-m-loop]` system (`public/assets/motion`). The nav marker is one small client component with one IntersectionObserver. No new dependencies.

**Tech Stack:** Next.js 16.5 (App Router), React 19.3, TypeScript, plain CSS in `web/src/app/theme.css`, the taste-skill kit (vendored, read-only), `playwright-cli` for checks.

**Spec:** `docs/superpowers/specs/2026-12-05-landing-agents-at-work-design.md`, sections "Shared motion grammar" and "Page sections (slate-bb)".

## Global Constraints

- Edit only slate-bb's files: `web/src/app/page.tsx`, `web/src/app/layout.tsx`, `web/src/app/theme.css`, `web/src/components/{FitWindow,LeanCards,Closing,Nav,RadioPills,ThemeSwitch,AuthCard}.tsx`, `web/src/app/signin/*`, and files this plan creates. Never `web/public/assets/*` (the kit), `web/src/components/gl/*`, `Hero.tsx`, `ScanSection.tsx` or `LensSection.tsx` (slate-a0's).
- Motion uses transform and opacity only, eased out or critically damped, never overshooting (DESIGN.md).
- Under reduced motion nothing animates, the final state shows, and nothing stays hidden.
- Teal or sage (`--sl-proved`) means backed by the resume; red or coral (`--sl-missing`) means not on it. Neither colour is used for anything else.
- No copy changes: existing strings only.
- No new dependencies.
- Don't start or stop anything on ports 3000 or 3124. Checks browse `http://localhost:3000` (slate-a0's dev server). No `next build` (it rewrites what :3124 serves): ask slate-a0 to build.
- No commits or pushes unless the owner asks.
- Every visual check covers both themes (`localStorage` `slate-theme` = `light` / `dark`) at 1440x900 and 390x844.
- Checks run in their own `playwright-cli` session: `-s=bb`.

## Review Focus

1. Rapid role switching (fast clicks or a held arrow key): the final state matches the last role chosen and no chip is left half faded. Test in Task 1, Step 5.
2. Reduced motion: chips, the count and the loops show their final picture, with nothing left at opacity 0. Tests in Task 1, Step 6 and Task 2, Step 5.
3. A theme flip while a loop or chip animation runs: the colours follow the theme. Test in Task 2, Step 6.
4. Phone widths (390, 320): the evidence rows the existing rule hides from the 4th on stay hidden and the shown ones read correctly; pause buttons cover no text; tap targets are 44 px. Tests in Task 1, Step 7 and Task 2, Step 4.
5. The page loaded already scrolled (scroll restoration) or by hash: the nav marks the right link on load, and `/signin` shows no marker. Test in Task 3, Step 4.

---

### Task 1: The fit window follows the role

**Files:**
- Modify: `web/src/components/FitWindow.tsx`
- Modify: `web/src/app/theme.css` (fit window block, lines 92-237)

**Interfaces:**
- Consumes: `fitFor(roleId: RoleId) => { role, have: string[], miss: string[], reason: string }` and `FOUND`, `RESUME_LINES`, `ROLES` from `web/src/components/gl/resume.ts` (slate-a0's file, read-only here).
- Produces: nothing other tasks use.

- [ ] **Step 1: Write the check and see it fail**

```bash
playwright-cli -s=bb open http://localhost:3000/#fit
playwright-cli -s=bb eval "() => [...document.querySelectorAll('#fit .evidence li')].map(li => li.dataset.used)"
```
Expected now: five `undefined`. After the task, for the default Data Analyst: `["true","true","true","false","false"]` (rows are SQL, Excel, Python, Git, Communication).

- [ ] **Step 2: Mark the evidence and key the result in `FitWindow.tsx`**

Each evidence `<li>` gets `data-used={String(fit.role.skills.includes(s.skill))}`. The figure's number becomes `<span className="fit-num" key={`${role}-${fit.have.length}`}>`. Each chip is keyed `` `${role}-${skill}` `` and carries `style={{ "--i": index }}`, so a role change re-mounts and staggers the chips. The reason paragraph gets `key={role}` and `className="fit-reason"`.

- [ ] **Step 3: Style it in `theme.css`**

`.evidence li[data-used="false"]` dims to opacity 0.45, and `.evidence li[data-used="true"] b::before` is a 6 px `--sl-proved` dot (inline-block, 8 px right margin). Opacity transitions run 240 ms `var(--ease)`. Inside `@media (prefers-reduced-motion: no-preference)` only:
- `fit-roll`: from `translateY(.35em)`, opacity 0;
- `chip-in`: from `translateY(6px)`, opacity 0, 320 ms `cubic-bezier(.22,1,.36,1)`, delay `calc(var(--i) * 45ms)`, `animation-fill-mode: backwards`;
- `.fit-reason`: a 240 ms fade in.

- [ ] **Step 4: Run the check**

```bash
playwright-cli -s=bb eval "() => document.querySelector('#fit [data-value=be]').click()"
playwright-cli -s=bb eval "() => ({ used: [...document.querySelectorAll('#fit .evidence li')].map(li => li.dataset.used), fig: document.querySelector('#fit .fit-figure').textContent, chips: [...document.querySelectorAll('#fit .skill')].map(c => c.textContent) })"
```
Expected: `used` = `["false","false","true","true","false"]`, `fig` = `"2 of 4 skills"`, `chips` = `["Python","Git","FastAPI, missing","PostgreSQL, missing"]`.

- [ ] **Step 5: Rapid switching**

```bash
playwright-cli -s=bb eval "async () => { for (const v of ['be','ba','da','be','ba']) document.querySelector('#fit [data-value='+v+']').click(); await new Promise(r => setTimeout(r, 1000)); return [...document.querySelectorAll('#fit .skill')].map(c => [c.textContent, getComputedStyle(c).opacity]) }"
```
Expected: `[["SQL","1"],["Excel","1"],["Communication","1"],["Tableau, missing","1"]]`.

- [ ] **Step 6: Reduced motion**

```bash
playwright-cli -s=bb set-reduced-motion reduce
playwright-cli -s=bb reload
playwright-cli -s=bb eval "() => { document.querySelector('#fit [data-value=be]').click(); return [...document.querySelectorAll('#fit .skill, #fit .fit-num')].map(e => getComputedStyle(e).animationName) }"
playwright-cli -s=bb clear-reduced-motion
```
Expected: every entry is `"none"`.

- [ ] **Step 7: Look at it**

Screenshot `#fit` at 1440x900 and at 390x844 (`playwright-cli -s=bb resize 390 844`), in both themes. At 390 only the first three evidence rows show (the existing rule). Read each shot: the marks align with the skill names, dimmed rows stay readable, and nothing overlaps.

- [ ] **Step 8: Lint and types**

Run in `web/`: `pnpm lint && pnpm exec tsc --noEmit`. Expected: no errors.

---

### Task 2: The promise cards play their promise

**Files:**
- Modify: `web/src/components/LeanCards.tsx` (the `ITEMS` icon markup)
- Modify: `web/src/app/theme.css` (promise block, lines 317-399, 491-494 and 507)

**Interfaces:**
- Consumes: the kit's `[data-m-loop]` (motion.js adds a `.loop-pause` button to each `.panel`, pauses loops off screen with `.is-m-off`, restarts them on pointer enter of the `.card`, and on phones and under reduced motion holds the frame at `--m-still` of `--m-cycle`, which is 3.2 s).
- Produces: nothing other tasks use.

The loops, one cycle each, written as `@keyframes` lasting `var(--m-cycle)`:
- **Card 1 (Tableau):** 0-35% plain row with an ink dot; 35-55% a strike line draws from the left (scaleX 0 to 1), the dot turns `--sl-missing`, and "not on it, removed" fades in; holds to 90%; fades back to the start by 100%. `--m-still: 0.7`.
- **Card 2 (Draft 4):** 0-30% "Draft 4, edited / needs approval"; 30-40% the "Approve draft 4" button presses (scale 0.96 and back, no overshoot); 40-85% the Draft 4 dot fills `--sl-proved` and its label crossfades to "approved by you" (two stacked spans of existing strings); back to edited by 100%. `--m-still: 0.6`.
- **Card 3 (waveform):** each bar runs `scaleY` between 0.35 and 1 around its centre, offset by `animation-delay: calc(var(--b) * -0.23s)`; the numbers stay still. `--m-still: 0.5`.

- [ ] **Step 1: Write the check and see it fail**

```bash
playwright-cli -s=bb goto http://localhost:3000/#promises
playwright-cli -s=bb eval "() => [document.querySelectorAll('#promises [data-m-loop]').length, document.querySelectorAll('#promises .loop-pause').length]"
```
Expected now: `[0,0]`. After the task, following a reload: `[3,3]`.

- [ ] **Step 2: Markup in `LeanCards.tsx`**

Each `.panel` gets `data-m-loop` and `style={{ "--m-still": n }}`, with the values above. The Tableau row drops the CSS line-through in favour of an animated strike element (`aria-hidden`; the whole `.mini` is already `aria-hidden`). The Draft 4 label becomes `<span className="mini__swap"><span>needs approval</span><span>approved by you</span></span>`. Each wave bar gets `style={{ height, "--b": i }}`.

- [ ] **Step 3: Keyframes and the rest state in `theme.css`**

Write the three loops above. Remove `.mini__row--no`'s `text-decoration` and draw the strike as a positioned element instead. The kit already handles the pause button's band and the reduced-motion/phone still frame; add nothing for those.

- [ ] **Step 4: Run the check and look**

Reload and run the Step 1 check (expected `[3,3]`). Freeze each loop at 20%, 50% and 80% with:
```bash
playwright-cli -s=bb eval "() => document.getAnimations().forEach(a => { a.pause(); a.currentTime = 0.5 * 3200 })"
```
Screenshot `#promises` at 1440x900 in both themes, and at 390x844. Expected: each frame reads as its step; at 390 the still frame shows the struck Tableau, the approved Draft 4 and a mid-speech waveform; no pause button covers text.

- [ ] **Step 5: Reduced motion**

`set-reduced-motion reduce`, then reload. Expected: every animation in `#promises` reports `playState` `"paused"`, and the shot shows the finished pictures. Then `clear-reduced-motion`.

- [ ] **Step 6: Pause and theme flip**

Click the first `.loop-pause`. Expected: its `.panel` gains `is-m-paused`, and the button's label becomes "Play animation". Click `.theme-switch` while the other loops run and take a screenshot. Expected: the strike, dots and bars take the new theme's colours.

- [ ] **Step 7: Lint and types**

`pnpm lint && pnpm exec tsc --noEmit`. Expected: no errors.

---

### Task 3: The nav marks the section in view

**Files:**
- Create: `web/src/components/NavLinks.tsx`
- Modify: `web/src/components/Nav.tsx`
- Modify: `web/src/app/theme.css` (a new rule beside the theme-switch block)

**Interfaces:**
- Produces: `export function NavLinks({ home }: { home: boolean }): JSX.Element`, a client component that renders today's `<nav className="nav__links" aria-label="Main">` with the same four `.nav__item > a.nav__link` (Fit, Skills, Drafts, Questions, with today's hrefs). When `home` is true it sets `aria-current="true"` on the link whose section (`#fit`, `#skills`, `#drafts`, `#questions`) holds the line 35% down the viewport, and on no link while the hero, `#promises` or the footer holds it.
- Consumes: nothing.

- [ ] **Step 1: Write the check and see it fail**

```bash
playwright-cli -s=bb goto http://localhost:3000/
playwright-cli -s=bb eval "async () => { document.querySelector('#drafts').scrollIntoView(); await new Promise(r => setTimeout(r, 400)); return [...document.querySelectorAll('.nav__link[aria-current]')].map(a => a.textContent) }"
```
Expected now: `[]`. After the task: `["Drafts"]`.

- [ ] **Step 2: Build `NavLinks` and use it in `Nav.tsx`**

Approach: one IntersectionObserver over the four sections with `rootMargin: "-35% 0px -65% 0px"`. The section that intersects becomes the active one, and state changes only when the active id changes. `Nav` stays a server component and renders `<NavLinks home={home} />` in place of the inline `<nav>`.

- [ ] **Step 3: Style the marker**

In `theme.css`, `.nav__link[aria-current="true"]::after` copies the declarations of the kit's `.nav__link[aria-current="page"]::after` (system.css line 685). `.nav.is-open .nav__link[aria-current="true"]::after` copies the open-sheet variant (system.css line 727).

- [ ] **Step 4: Run the checks**

Expected results:
- at the top: `[]`;
- `#skills` scrolled to mid-pin: `["Skills"]`;
- `#promises`: `[]`;
- a reload while at `#questions`: `["Questions"]` without scrolling;
- `http://localhost:3000/signin`: `[]`.

- [ ] **Step 5: Lint and types**

`pnpm lint && pnpm exec tsc --noEmit`. Expected: no errors.

---

### Task 4: Polish pass and QA

**Files:** `web/src/app/theme.css` and slate-bb's components, as the findings require.

- [ ] **Step 1: Assess**

Run the impeccable critique of `web/src/app/page.tsx` (its own reference flow) and the taste-skill checks (`consistency.mjs`, `check.mjs`, `perf.mjs`) against `http://localhost:3000/` at 1440, 1024, 820, 768 and 390, in both themes.

- [ ] **Step 2: Fix**

Fix the findings that fall in slate-bb's files. Send findings in scene files to slate-a0 with screenshot paths.

- [ ] **Step 3: Detect**

Run the impeccable detector once, at the end: `/Users/sarthak/.claude/skills/impeccable/scripts/impeccable detect --json --changed`. Fix what it reports in slate-bb's files.

- [ ] **Step 4: Build**

Ask slate-a0 to run `pnpm build` and restart :3124. Expected: the build passes.

- [ ] **Step 5: Report**

Report to the owner: what changed, before and after screenshots in both themes, and anything still open.
