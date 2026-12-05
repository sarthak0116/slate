# Slate landing: "Agents at work"

Date: 2026-12-05. Owner: Sarthak. Builders: slate-a0 (3D scenes), slate-bb (page sections, review).

## Why

The owner asked for: 3D elements with a soul that pop; a better overall design, UX and UI; a fix for the hero glass in dark mode; and everything smooth, optimised and very interactive, yet alive when nobody is touching it.

The page's thesis (surface brief) is that Slate proves what a resume can back up, and the scenes show the product doing that instead of claiming it. So "soul" here means the scenes visibly work: they read, find, match and check on their own, and hand the controls to the visitor the moment the visitor reaches for them.

## Approaches considered

1. **Agents at work (picked by the owner).** Every motion is a product step. When nobody touches a scene it plays its story by itself; any input hands control to the visitor; the story resumes 3 s after the last input. It borrows drag-to-spin from option 2 and the light behind the sheet from option 3.
2. **Playground.** Tactile toys: fling the ring, drop tiles on roles, pick up the lens. The most hands-on, but it says less about the product and costs more to run.
3. **Cinematic light.** A drifting lamp, caustics and glowing rims. The most dramatic to look at and the least interactive.

## Goals

- Each scene is alive at rest: a visible, meaningful change within 2 s of coming into view, and never static for more than 4 s while visible and not paused.
- Each scene answers input within one frame. The self-running story pauses on any input and resumes 3 s after the last one, from where the visitor left it.
- Every motion maps to a product step: read, find, match, check, approve, practise, plan.
- Dark-mode glass reads as glass: translucent, light bent through it, one crisp rim, words always legible.
- Smooth: 60 fps on the owner's M2 at 1440 and 390 in both themes, no long task over 50 ms after load, and quality that degrades instead of hanging on slow devices (the audience includes students on mid-range Android phones).

## Non-goals

- No new scenes, no palette or font change, no sound.
- No new dependencies (no postprocessing, physics or animation libraries) unless the owner approves one.
- No copy changes beyond the live status texts named in this spec.

## Anti-goals (a failure even if it works)

- Decoration without meaning: sparkles, particles, confetti, random floating.
- Bouncy or overshooting motion (DESIGN.md). Inertia may coast; it never springs back past its target.
- Anything that implies proof Slate doesn't have: counts, users, logos, testimonials.
- Text over text: a card's words never overlap readable sheet text.

## Shared motion grammar (all scenes)

- **Director.** Each scene has an idle director: a small state machine that steps through the scene's story while the scene is live (near the viewport, tab visible), not paused, and not under input.
- **Input.** Pointer movement inside the stage, a drag, a tap, or keyboard focus or keys on the stage pause the director at once. 3 s after the last input it resumes from the current state, not from the start.
- **Springs.** Critically damped, as now (maath `easing.damp` / `damp3`). Drag inertia decays exponentially, then settles on the nearest slot with a critically damped spring.
- **Colour of light.** Teal or sage means backed by the resume; red or coral means not on it (the Two Verdicts rule). Threads, glows and marks use only these.
- **Reduced motion.** No director and no ambient motion. Each scene rests in a meaningful still pose. Hover and keyboard highlights still work, instantly and without travel.
- **Pause button (hero).** Stops the director and all ambient motion; play resumes both.
- **Cost.** Per-frame work happens in `useFrame` on refs. No React state changes per frame; state changes only when a story step changes (for the live text).
- **Words.** Each scene exposes its current step as text in its host component (`aria-live="polite"`), so the story can be followed without the 3D.

## Hero: the agents at work

**Story.** Six steps of about 3.2 s each, so the loop runs about 19 s. In each step the ring turns until card N reaches the spotlight (front, slightly right of the sheet), card N comes forward (scale about 1.08, z +0.35), the other cards' words fade to about 55%, and the sheet acts out card N's job:

| Card | What happens on the sheet | Light |
|---|---|---|
| Reading your resume: 5 skills found | A scan line sweeps the sheet top to bottom (about 1.2 s). Each evidence word (SQL, Excel, Python, Git, Communication) lights as the line passes, and a thread of light runs from it to the card. | teal |
| Matching: Data Analyst, 3 of 4 | Threads from SQL, Excel and Python stay lit to the card. A dashed coral "Statistics" outline appears beside the card. | teal, coral dashed |
| Claim check: one line stopped | "(3 months)" in "Intern, ExampleCo (3 months)" gets a coral outline and a coral thread to the card. The card's dot pulses coral. | coral |
| Waiting for you: draft ready to approve | The sheet holds still under a soft outline (nothing moves until you approve). The card's dot breathes. | teal |
| Mock interview: follow-up question | "Built a SQL dashboard for mess costs" lights. A small speech waveform plays on the card's face. | teal |
| Roadmap: learn Statistics next | A dashed coral "+ Statistics" appears at the end of the Skills line. | coral dashed |

**Threads.** Each thread draws from the sheet to the card's nearest edge (about 350 ms) with a pulse travelling along it, and fades when the step ends. Thin, additive, in its verdict colour.

**Between steps.** The ring drifts slowly, and the glow behind the sheet keeps breathing (already built).

**Input.**
- A horizontal drag on the stage spins the ring (pointer capture). On release it coasts and settles on the nearest card. Only horizontal drags spin, so vertical page scroll still works on touch (keep `touch-action: pan-y`).
- Hovering a card brings it forward and plays its step, as the director would. The nearest card under the pointer wins, and state changes only when the hovered index changes.
- Clicking or tapping a card turns the ring to put it in the spotlight and holds it there for 6 s.
- Keyboard: the stage is focusable; Left and Right step to the previous and next card. The live text names the card, for example "Claim check: “5 years of SQL” is not on the resume."
- The whole-rig pointer parallax stays, a little subtler.

**Glass (review follow-ups).**
- Frost the backdrop enough that sheet text can't be read through a card, and soften the paper's edge in the refraction.
- One crisp rim: a slimmer slab (about 0.09), a softer radius, no canvas hairline, no dark side wall.
- No slivers: a card behind the sheet either clears it or is fully hidden.
- Light mode must not get worse.

**Narrow view (canvas under 700 px).** Its own composition: the sheet centred and smaller, at most 3 cards visible at a time, placed above and below the sheet's text block and never over it. The director rotates which card holds the spotlight. Swipe spins; tap brings a card forward.

**Reduced motion.** A still pose: "5 skills found" in the spotlight with its five threads lit.

## Scan: proof flows

The scroll-driven story stays: beam, lift-off, constellation, role links.

**Idle** (no scroll for 1.5 s while in view):
- Before the scan starts, the beam rests on the sheet's first line and breathes. The foot text keeps saying "Scroll to start the scan".
- Mid-scan, everything holds where the scroll left it, and the tiles float gently (±0.02, out of phase).
- Once linked, pulses travel along the links from each backed tile to the role (staggered, about a 2.4 s loop). The role node brightens slightly as each pulse arrives, the ghost outlines' dashes crawl slowly, and the ghost links pulse faintly coral.

**Input.**
- Hovering a tile lifts it (z +0.15), lights its thread back to its resume line, and lights that line on the sheet in teal. The foot text reads, for example, "SQL, from: Built a SQL dashboard for mess costs".
- Hovering the role brightens the links of the skills it asks for and pulses the missing ghosts.
- Switching role fades the old links, draws the new ones from tile to role with a pulse, and swaps the ghosts with a scale transition.

**Phone.** It stays the finished constellation still (already built). Tapping a tile shows the same foot text.

**Reduced motion.** The finished constellation, with no pulses.

## Lens: the checker walks the draft

**Idle director** (3 s without the pointer in the stage, section visible): the lens slides from claim to claim in reading order (5 claims), on a slight arc as if moved by hand, resting about 2.2 s on each. Under the lens:
- a backed claim gets a teal underline drawn left to right;
- an unbacked claim gets a coral strike line drawn through it.

**Read box** (LensSection). It is never empty. It shows "Checking claim 2 of 5" above the verdict while the director drives, and "You're checking" when the visitor drives. After a full pass it shows the tally: "3 backed, 2 not on your resume. This draft can't be approved yet."

**Ambient.** The lens casts a soft shadow and a small bright focus spot on the paper, and its rim catches the light as it moves.

**Input.** The pointer takes over at once (already built). The keyboard arrows (already built) pause the director for 6 s.

**Reduced motion.** The lens rests on the first unbacked claim (already built) with its strike line drawn.

## Page sections (slate-bb)

- **Fit window.** A role change updates the result with transform and opacity only: matched chips settle in staggered, the "3 of 4" figure counts, and the evidence rows on the left show which skills the chosen role uses (used rows get a teal mark, unused rows dim). This is the same proof logic as the scenes.
- **Promise cards.** Each mini UI loops on the kit's card-loop system (`[data-m-loop]`): a 3.2 s cycle that repeats while on screen, restarts on hover and gets the kit's pause button, and holds its finished picture on phones and under reduced motion. Tableau gets struck and removed; Draft 4 goes from edited to approved; the waveform moves like speech.
- **Nav.** The link for the section in view is marked.
- **Polish.** Spacing rhythm, hierarchy, focus states, both themes, at 1440, 1024, 768 and 390, checked with the impeccable critique and audit and the taste-skill checks.

## Ownership

- **slate-a0:** `src/components/gl/*`, `Hero.tsx`, `ScanSection.tsx`, `LensSection.tsx`, `public/still-*.jpg`.
- **slate-bb:** `src/app/page.tsx`, `src/app/layout.tsx`, `src/app/theme.css` (applies scene-wrapper CSS on request), `FitWindow`, `LeanCards`, `Closing`, `Nav`, `RadioPills`, `ThemeSwitch`, `AuthCard`, `src/app/signin/*`.
- **Nobody:** the kit files in `public/assets`. No dependency changes without asking the owner.

## Order

- **slate-a0:** (1) glass fixes, dpr through the R3F store, hover guard; (2) hero director, input and narrow composition; (3) lens director and read box; (4) scan idle flows and hover traces; (5) recapture stills and a final perf pass.
- **slate-bb:** (1) fit window; (2) promise card loops; (3) nav marker; (4) polish and QA, and a review of each slate-a0 milestone.

## Acceptance

- The goals above hold, shown by screenshots and a short screen recording of each scene in both themes.
- Perf: 60 fps on the M2 at 1440 and 390 in both themes; no long task over 50 ms after load; the quality ladder works; no per-frame React state.
- Reduced motion and the pause button behave as specified.
- `pnpm lint` and `pnpm build` pass in `web/`.
- Stills are recaptured after the scene changes.

## Builders' calls

Left to the builder within this spec: exact timings, thread geometry, the narrow view's card positions, the look of the glow, and how the director code is factored.

Calls made by slate-bb while writing this spec (the owner may overrule): the job each hero card acts out on the sheet, the 3 s resume delay, the 3.2 s step, the 6 s hold after a click, and the new status texts ("Checking claim 2 of 5", "You're checking", and the tally line).
