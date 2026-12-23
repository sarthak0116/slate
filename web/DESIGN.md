---
name: Slate
description: Placement prep app for students that only claims what the resume proves.
colors:
  putty-blue: "#c3d7e5"
  putty-blue-surface: "#d0e0eb"
  ink: "#141414"
  slate-muted: "#4a5068"
  deep-teal: "#0f5257"
  deep-teal-ink: "#ffffff"
  inverse-surface: "#1e1f20"
  inverse-muted: "#808b94"
  sand-ground: "#d9ccb7"
  sand-surface: "#e9e0d2"
  sand-ink: "#2a2622"
  sand-muted: "#5a534a"
  sand-accent: "#a8794a"
  proof-red: "#b23a3a"
  resume-paper: "#f8fafc"
  green-black: "#161c1a"
  green-black-surface: "#1f2725"
  green-black-band: "#0e1211"
  green-black-raised: "#283230"
  bone: "#e3e2da"
  lichen-muted: "#8e948d"
  lichen-light: "#a3a9a2"
  sage: "#9fc7b8"
  coral: "#e08a7e"
  bone-paper: "#dfe3dc"
typography:
  display:
    fontFamily: "Funnel Display, system-ui, sans-serif"
    fontSize: "calc(0.98 * clamp(40px, 3.048vw + 28.11px, 72px))"
    fontWeight: 400
    lineHeight: 1.02
    letterSpacing: "-0.04em"
  headline:
    fontFamily: "Funnel Display, system-ui, sans-serif"
    fontSize: "clamp(30px, 1.72vw + 23.3px, 48px)"
    fontWeight: 400
    lineHeight: 1.1
    letterSpacing: "-0.03em"
  title:
    fontFamily: "Funnel Display, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: "-0.03em"
  stat:
    fontFamily: "Funnel Display, system-ui, sans-serif"
    fontSize: "clamp(28px, .952vw + 24.29px, 38px)"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "-0.03em"
    fontFeature: "tnum"
  wordmark:
    fontFamily: "Funnel Display, system-ui, sans-serif"
    fontSize: "clamp(64px, 14.5vw, 216px)"
    fontWeight: 400
    lineHeight: 1.12
    letterSpacing: "-0.045em"
  card-title:
    fontFamily: "Funnel Sans, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  lead:
    fontFamily: "Funnel Sans, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 400
    lineHeight: 1.5
  body:
    fontFamily: "Funnel Sans, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.55
  small:
    fontFamily: "Funnel Sans, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Funnel Sans, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0.01em"
rounded:
  sm: "10px"
  md: "16px"
  lg: "24px"
  pill: "999px"
spacing:
  s-1: "4px"
  s-2: "8px"
  s-3: "12px"
  s-4: "16px"
  s-5: "24px"
  s-6: "32px"
  s-7: "48px"
  s-8: "64px"
  s-9: "96px"
  s-10: "128px"
  gutter: "24px"
  margin: "80px"
  nav: "72px"
  section-top: "120px"
  section-bottom: "72px"
components:
  button-primary:
    backgroundColor: "{colors.deep-teal}"
    textColor: "{colors.deep-teal-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.pill}"
    padding: "0 24px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "color-mix(in oklab, #0f5257 84%, #c3d7e5)"
  button-primary-dark:
    backgroundColor: "{colors.sage}"
    textColor: "{colors.green-black}"
    rounded: "{rounded.pill}"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.putty-blue}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.pill}"
    padding: "0 24px"
    height: "44px"
  radio-pills:
    backgroundColor: "{colors.putty-blue-surface}"
    rounded: "14px"
    padding: "4px"
  radio-pills-thumb:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.putty-blue}"
    rounded: "{rounded.sm}"
    height: "44px"
  skill-chip-have:
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "32px"
  skill-chip-missing:
    textColor: "{colors.slate-muted}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "32px"
  input:
    backgroundColor: "{colors.putty-blue}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "48px"
  card:
    backgroundColor: "{colors.putty-blue-surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "24px"
  app-window:
    backgroundColor: "{colors.putty-blue-surface}"
    rounded: "{rounded.lg}"
    padding: "32px 48px"
  auth-card:
    backgroundColor: "{colors.putty-blue-surface}"
    rounded: "{rounded.lg}"
    padding: "48px"
    width: "440px"
  nav:
    backgroundColor: "{colors.putty-blue}"
    textColor: "{colors.ink}"
    height: "72px"
---

# Design System: Slate

## Overview

**Creative North Star: "The Glass Over the Page"**

Slate's world is a resume on a desk under glass. Paper is the subject, glass is the instrument that reads it, and two signal colours give the verdict: teal for what the resume backs, red for what it does not. The landing page refuses to claim; it lets a visitor try the product. It is Chalk's own slate, and has its own section below (The Landing Page). The rest of this document describes the app and sign-in unless it says otherwise.

The base is the taste-skill kit (vendored in `public/assets/`, never edited): a 12-column grid inside one 1280px wrap, one section per screen, a fixed opaque header with one hairline, solid buttons on the round radius set, the kit's lit sand panels and a closing slab on the lit ground. Slate's own layer (`src/app/theme.css`) only sets the palette, the Funnel pair, the two proof signals, and the visuals that show the product: the app window, radio pills, skill chips and the sign-in card.

Two themes ship as one system. Light is "swap-pastels": a cool putty-blue ground, near-black ink, deep teal action. Dark is "green-black-bone": a green-black ground, bone ink, sage action. The theme is chosen before first paint (saved choice, else the system setting), and a switch fades the page in its new colours over the old one in 240ms while nothing moves. Interface motion follows one set of rules (see Motion); and reduced motion leaves everything at rest, finished.

**Key Characteristics:**
- Paper, glass and light as the only materials; no gradients on UI chrome. The one glow is the Light Under the Glass (see Light).
- Teal (sage in dark) means "backed by the resume"; red (coral in dark) means "not on it". Nothing else uses those meanings.
- One display face at weight 400 with tight negative tracking; one text face for everything people read.
- Squircle corners everywhere (`corner-shape: squircle`): controls at 999px, containers at 16 / 24 / 40px.
- Flat at rest; shadow only where an object physically lifts (the app window).

## Colors

A cool, low-chroma ground with one saturated action colour per theme and a two-colour proof signal that lives only inside product visuals.

### Primary
- **Deep Teal** (light theme action and proof): every primary button, the fit bar fill, the input focus ring, the "backed" dot and tint on skill chips. Paired with white text (`deep-teal-ink`).
- **Sage** (dark theme action and proof): the same roles as Deep Teal in dark, with green-black text on it.

### Secondary
- **Lit Sand** (`sand-ground`, `sand-surface`, `sand-ink`, `sand-muted`, `sand-accent`): the kit's lit ground, picked with `data-ground="sand"`. Fills the panels inside the promise cards and the closing footer slab in light theme. In dark theme the same roles are re-pointed to `green-black-surface`, `green-black-raised`, `bone`, `lichen-light` and `sage`, so the lit ground becomes a raised green-black plate.

### Tertiary
- **Proof Red** (light) / **Coral** (dark): the "not on your resume" signal only. On the landing page, a missing skill's outline and the marks on a line or claim that doesn't hold. Never a button, never a heading, never decoration.

### Neutral
- **Putty Blue**: the light page ground, the nav, inputs and secondary buttons. Also the scan's link lines and skill tile text in light.
- **Putty Blue Surface**: light cards, the app window, the radio pill track, the sign-in card.
- **Ink**: light body text, headings, the radio pill thumb, the pause disc. It is also the inverse band's ground in light theme.
- **Slate Muted**: secondary text, field hints, "From:" source lines in the evidence list.
- **Green-Black**, **Green-Black Surface**, **Green-Black Band**: dark page ground, dark surfaces, and the deeper dark band.
- **Bone** and **Lichen Muted**: dark theme ink and secondary text.
- **Resume Paper** (light) / **Bone Paper** (dark): every resume, letter and draft. Paper stays light in both themes and keeps Ink and Slate Muted text on it.

Lines are never their own colour: hairlines are ink mixed into transparent (11% for `--line`, 20% for `--line-strong`; 14% / 28% on the lit ground).

### Named Rules
**The Two Verdicts Rule.** Teal or sage means backed by the resume and red or coral means not on it. These meanings are reserved for proof. A third state ("waiting") is an ink outline ring, never a new hue.

**The One Action Rule.** Each theme has one action colour, and every primary button uses it, in the app and on sign-in alike. The landing page's buttons are chalk on the board and board-dark on the flat grounds.

**The Paper Stays Paper Rule.** The resume and the draft are light paper in both themes. Dark mode darkens the room, not the page being read.

## Typography

**Display Font:** Funnel Display (with system-ui, sans-serif)
**Body Font:** Funnel Sans (with system-ui, sans-serif)

**Character:** One family, two cuts. The display cut at regular weight with tight tracking gives headings a calm, engineered voice; the text cut carries everything a student reads, labels and controls included. Both are loaded with `next/font`.

### Hierarchy
- **Display** (400, 70px at 1440 down to 39px at 390, line-height 1.02, -0.04em): an h1 (the landing page sets its own, see The Landing Page).
- **Headline** (400, 48px at 1440 down to 30px at 390, 1.1, -0.03em): one h2 per section, sentence case, written as a plain statement.
- **Title** (400, 28px from 1024, 24px below, 1.2, -0.03em): h3 in the display face; FAQ questions and card titles use the text face instead (see card-title and lead).
- **Stat** (400, 38px to 28px, 1, tabular figures): the fit figure ("3 of 4 skills"). Always a step under the headline.
- **Card title** (Funnel Sans 500, 20px from 1024, 18px below, 1.3, -0.01em): card titles.
- **Lead** (400, 20px from 1024, 18px below, 1.5): section sub-lines.
- **Body** (400, 16px, 1.55): all running text, 52 to 64ch.
- **Small** (400, 14px, 1.5): evidence sources, chips, radio labels, scan state, hints.
- **Label** (500, 13px, 0.01em): product UI labels inside the app window and canvas paper.

The nav logo is the display face at 500, 22px, -0.02em; nav words are the text face at 500, 15px.

### Named Rules
**The Regular Weight Rule.** Display text is weight 400 everywhere but the landing page, which uses 600. Hierarchy comes from size and tracking, never from bold.

**The Reading Face Rule.** Anything a person reads as a sentence, and every card title, uses Funnel Sans. Funnel Display is for headings, the stat, the wordmark and the logo.

## Layout

One `.wrap`, 1280px wide, with an 80px margin at 1024 and up, 48px from 640 to 1023, 24px on a phone. A 12-column grid with a 24px gutter (12px on a phone). The header is fixed at 72px (56px on a phone; the app's slim bar is 64px, see App); every section is padded 120px above and 72px below (96 / 48 on a phone) and is exactly one screen tall, or two where it needs room (`--h: 2`): the scan section on desktop, and the fit and promise sections on an upright tablet. The heading-to-content gap is 48px (32px on a phone). Spacing comes from the kit's 4/8 scale (4 to 128px).

- **Sign-in:** one 440px card centred in the viewport, with the full-width "Continue as guest" button 16px under it (see App, Sign-in).

Breakpoints: 640, 768, 1024, 1280.

## Elevation & Depth

Hybrid. UI chrome is flat: the app's slim bar has no hairline, shadow or blur, and cards have a 1px hairline and no shadow at rest. Real depth belongs to the few objects that lift off the page. Their shadows are ink-tinted and pulled in with a negative spread so they read as contact shadows, not halos.

### Shadow Vocabulary
- **Window rest** (`box-shadow: 0 24px 48px -28px color-mix(in oklab, var(--ink) 45%, transparent)`): the fit window's frame, and the resume sheet lying on the app's desk (see App, Home). Both are objects resting on the page, not chrome.
- **Mini float** (`box-shadow: 0 10px 24px -16px color-mix(in oklab, var(--ink) 40%, transparent)`): a small piece of product UI floated over a surface, including the app's open menus (the account menu and the context lists), which leave the page while open.
- **Focus glow** (`box-shadow: 0 0 0 3px color-mix(in oklab, var(--action) 25%, transparent)`): text inputs on focus, with the border turning to the action colour.

### Named Rules
**The Flat Chrome Rule.** Navigation, cards, buttons and sections carry no shadow at rest. A shadow means an object has physically left the page.

**The Fixed Light Rule.** A moving object's shadow moves opposite its tilt. The light never travels with the object.

## Light

**The Light Under the Glass** (picked by the owner on 2026-12-17 from three live mockups, after Google Stitch): a slow glow rises from below sign-in and the app, an oval with a teal rim and a warm sand core, under a 24px dot grid that brightens near the pointer. One fixed canvas (`LightField`, `gl/light.ts`) sits behind the page on its own ground. The landing page had it until 2026-12-23, when the owner turned down every moving background there.

- Colours are the `--glow-*` tokens, one set a theme and one for the slab. Text over the glow keeps 4.5:1 at its brightest; check again after changing them.
- It follows the pointer softly and wanders by itself when there is none. Reduced motion shows one still picture; without WebGL the ground is plain.
- Sign-in has it at 75%. In the app it lies round the desk at 70% (not on a phone, where the desk runs edge to edge).
- The desk itself and cards stay flat.

## Motion

The rules for every transition in the interface. The four values live in `src/app/theme.css` (`--enter`, `--exit`, `--ease-out`, `--ease-in`) and in `src/lib/grow.ts`.

- **In:** 240ms on `cubic-bezier(.2, .8, .2, 1)`. **Out:** 120ms on `cubic-bezier(.4, 0, 1, 1)`. Pointer hover runs 200ms in, 120ms out. Never linear, never over 400ms, never a delay before an entrance.
- **Overlays grow out of what opened them** and shrink back into it: scale only, with the transform-origin worked out from the trigger (`growIn` and `shrinkOut`, or `useGrow` for a menu). This covers the menus, the plan sheet, an opened role card, the add-a-job form and the phone menu.
- **Everything else that appears fades** where it stands. One motion per element: scale, slide or fade, never two.
- **Only transform and opacity animate.** Colours, borders, shadows and underlines change at once.
- **Natural responses:** whatever can be pressed shows a tint of its own ink on hover (8%, a layer fading in), and sinks to 97% while pressed (98.5% for wide rows and role cards), springing back in 220ms on release. Under reduced motion it only tints.
- **Reduced motion** drops the transform and keeps a 120ms fade.
- **Outside these rules:** the landing page's story, Chalk, the scan line, the typed summary and the score count. They are the product's story or progress, not transitions.

## Shapes

Every corner is a squircle (`corner-shape: squircle`), except status dots and the score gauge, which stay true circles. A squircle fills more of its corner than an arc, so the radii below step up to 16 / 24 / 40px where the browser supports it. Elsewhere corners are plain arcs at the radii below.

The round radius set (`data-radius="round"`): 10px for small controls (chips, inputs, the radio thumb) and the app's HTML resume sheet and its outline, 16px for inset panels and the app's index tabs and menus, 24px for cards, the app window, the lens stage and the sign-in card, and 999px for every button, the theme switch and the pause disc. A radio pill track is its thumb's radius plus its 4px padding (14px), so the curves stay concentric. Dots are 6 to 8px circles. Borders are 1px hairlines; a dashed border means "missing": a skill the resume does not show, or, in the app, a thing that is not there yet (the Dashed Outline Rule). Both mean absent; the dash stays in ink, and only red or coral adds the "not on the resume" verdict. The brand mark is Chalk's face (`ChalkMark`), the same in both themes.

## Components

### Buttons
Solid and calm: one filled primary, one outlined secondary, both full pills.
- **Shape:** a 999px radius drawn as a squircle, 44px tall, 24px side padding, Funnel Sans 500 16px (15px in the nav).
- **Primary:** the action colour with its ink (Deep Teal with white; Sage with green-black in dark). The same in the app and on sign-in.
- **Secondary:** the ground colour with ink text and a 20% ink hairline.
- **Hover / Focus:** the primary mixes 16% toward the ground; the secondary mixes 8% toward the ink. With a fine pointer, buttons rise 1px on hover and press 1px down with a 1.5% shrink. The move runs 200ms in and 120ms out; the colour changes at once. Focus is a 2px action-colour outline offset 2px.
- **Start with your resume:** every "Start with your resume" link starts a guest session and opens Resume (`/start`), with no sign-in form in the way.

### Radio Pills (signature)
A single-choice group of real buttons (`role="radio"`) on a surface track. An ink thumb travels to the chosen option by transform alone in 240ms; the chosen label turns to the ground colour. Arrow keys move the choice. Options are 44px tall at 14px weight 500. Used for the role picker (fit window and scan). Sign-in no longer uses them: one email-code flow both signs in and creates an account (see App, Sign-in).

### Skill Chips
- **Style:** 32px tall, 10px radius, 14px text, a 6px dot before the name.
- **Backed:** 14% proof-colour tint, 45% proof-colour border, proof-colour dot.
- **Missing:** dashed hairline border, muted text, the word "missing" in the label.

### Cards / Containers
- **Corner Style:** 24px.
- **Background:** the surface colour on the base ground; on the surface ground (promise section) cards take the base colour.
- **Shadow Strategy:** none at rest (Flat Chrome Rule).
- **Border:** 1px hairline.
- **Internal Padding:** 24px from 640 up, 16px on a phone. A card holds at most one inset panel; the panel takes the lit ground.

### App Window (signature)
The product drawn in HTML on the kit's frame: a 24px-radius surface split 5/7 into an evidence side (each skill with the resume line it came from, rows ruled by hairlines) and a main column (radio pills, the stat figure, an 8px pill fit bar that fills with the action colour via `scaleX` in 240ms, the one-line reason, then skill chips). Stacks to one column below 1024; on a phone the evidence list shows three rows.

### Inputs / Fields
- **Style:** 48px tall, 10px radius, 20% ink hairline, ground-colour fill, Funnel Sans 16px; label 14px weight 500 above, hint 14px muted below.
- **Focus:** border turns to the action colour plus a 3px focus glow at 25%.
- **Error:** the hint line is replaced by the error sentence and the field is marked `aria-invalid`; a status line on a 12% accent tint counts the fields to fix. Fields validate on submit, never as the person types.

### Chalk (signature, `src/components/Chalk.tsx`, `src/app/chalk.css`)
Slate's mascot and icon: a school writing slate in a sand-wood frame, with a face drawn in chalk, two feet and a stick of chalk behind it. The board is `#17302f` in light and the lifted deep teal `#1f5552` in dark, so the body stands clear of the ground. The icon (`src/app/icon.svg`, `ChalkMark`) is its face close up on `#1f5552`, one drawing for both themes.
- **A mood is always true.** Chalk shows what Slate is doing or has found at that moment: reading, backed (a tick), missing (coral), listening, waiting, or idle. It never celebrates something Slate has not checked. The page always says the same in words, so Chalk is hidden from screen readers.
- **It stands on edges.** Its feet rest on the card, paper or field it is about, at 84px (72px on a phone), larger in empty places. Leave room above it: its stick reaches past its box.
- **One at a time in the app.** Moving to another place, or opening a role, Chalk hops from where it stood to where it stands next. The landing page is Chalk's slate, and its interview section has a Chalk of its own, with the visitor's voice on its face.
- **Four styles,** picked in Settings and kept per browser: Mixed (the default: playful, but calm for bad news, listening and waiting), Calm, Playful and Cheeky.
- **Quiet by default.** A mood is acted once, then held; only reading and listening go on, for as long as the work does. It blinks, its eyes follow the pointer, and after 45 seconds with nobody there it dozes. Under reduced motion only the face changes.

## The Landing Page

**Direction: "The page is Chalk"** (approved by the owner on 2026-12-23 from a running design). The first screen is the mascot's slate, close up: a sand-wood frame, a deep teal board, a face drawn in chalk. Code: `src/components/landing/*`, `src/app/landing.css`, `src/lib/line.ts`. It has its own tokens and does not use the kit's sections, buttons or script.

- **Grounds are flat and still.** No glow, gradient, texture or WebGL behind anything. What moves is an object doing its job: the slate, the chalk, the stamp, a skill going to its place.
- **Colour:** board `#1c4a47` in light and `#1f5552` in dark, chalk `#f7f2e6`, wood `#e9d6b8` (`#bca27b` in dark). Between the boards the grounds take turns: putty blue and sand in light, green-black and its surface in dark. Coral on the board, and red or coral on paper, mark what is wrong or missing, as everywhere.
- **Type:** the Funnel pair, but the display face at weight 600 and up to 108px, tracked -0.035em to -0.055em. This is the one exception to the Regular Weight Rule.
- **Chalk marks (`Marks.tsx`):** a strike, a circle and an underline, each one round-ended stroke that stretches with its words.
- **The rail** is the slate's top frame and stays as the header: name, four words, theme, sign-in, "Start with your resume". Below 1100px the words fold into a full-screen menu.

The page in order:

1. **The slate.** The headline is written by the stick of chalk. A visitor's own resume line is checked in the browser by fixed rules (`checkLine`, the resume score's weak openings, numbers and skills, plus the words a rewording may not add) and sent nowhere. The face shows the verdict; the words always say it too. A mouse or pen can draw on the board.
2. **Fit.** Scrolling shrinks the slate until it is Chalk, standing by a resume. Its chalk underlines each skill, and each skill flies into the picked job's list. What is not on the resume is outlined in red and says so. The stage is pinned for 3.3 screens.
3. **Drafts.** A rubber stamp will not come down on a letter with a claim the resume can't back.
4. **Interview.** Chalk asks a question and the visitor's voice is drawn under it.
5. **Promises.** Three things Slate won't do, struck off.
6. **Questions,** then **the slate again,** with its wood as the footer.

Rules for changing it:

- GSAP only. The shrinking slate animates its size, not only its transform, so its corners and frame keep their thickness; it held 60 frames a second at phone size with the processor slowed four times when it was built. Check again after adding to the pinned stage.
- With reduced motion, or under 580px of height, nothing is pinned: the first two screens follow each other, finished.
- The words of the first screen must stay on the board from 360 by 640 up, for a line of any allowed length. `tests/e2e/landing.spec.ts` measures it.
- Every claim on the page is something Slate does. The resume and the letter are examples and belong to a made-up student.

## App

**Direction: "The Desk"** (picked by the owner on 2026-12-09 from three mockups). The app behind sign-in is the landing's app window grown to full size: one surface laid on the ground like a desk, the resume paper in the middle of Home and the agents around it, as in the hero scene. Everything outside the desk is only the name and the account. The app uses the same palette, Funnel pair, radii, buttons, fields and proof colours as the landing page. It adds no new colour and no new type size: card titles use card-title (20px from 1024, 18px below), page and first-visit titles use Title and Headline. Reference screenshots of every screen, light and dark, at 1440 and 390, are kept in `.superpowers/sdd/2026-12-08-app-shell-and-sign-in/c-*.png` (git-ignored).

### Slim Bar
The bar above the desk holds the name on the left (`.nav__logo` with `ChalkMark`) and, on the right, the theme switch (`.theme-switch`, the `ThemeSwitch` component) and the account button. It is 64px tall (56px on a phone), ground-coloured, with no hairline and no place words: the desk's own edge gives the line. On a phone the theme switch moves into the account menu and the account button shows only its face.
- **Account button (new):** a 44px pill with a 1px `--line-strong` border on the ground colour. It holds a 32px round face with the person's initial, then the name and a 12px chevron. A guest's face is a dashed ring with "G" and the name reads "Guest". The menu holds "Create an account" (for a guest: email code or Google, same user id), "Settings" (how Chalk behaves), the theme switch on a phone, and "Sign out".
- **Menus (new, `.menu`):** the account menu and the context lists open as one kind of panel: `--bg` fill, 1px `--line-strong` border, `--r-md` corners, 8px padding, and the Mini float shadow while open (an open menu has left the page, so the Flat Chrome Rule allows it). Rows are 44px tall, Funnel Sans 15px, with `--r-sm` corners and a `--surface` fill on hover and focus. The account menu is 260px wide and lines up with its button's right edge; a context list is at least as wide as its trigger (280px to 360px) and lines up with its left edge.

### Desk
One surface per place, inside the `.wrap`: `--surface` fill, 1px `--line` border, `--r-lg` corners, 32px gap to the bottom of the viewport. It is at least as tall as the viewport under the tabs. Cards on the desk take the ground colour (`--bg`), as cards on the surface ground already do.
- **Index tabs (new):** the five places (Home, Resume, Roles, Drafts, Interview) sit on the desk's top edge, starting 24px in from its left corner. Each tab is 44px tall with 20px side padding, Funnel Sans 500 15px, in `--muted`. The current tab (`aria-current="page"`) is filled with `--surface`, with a `--line` hairline on its top and sides and `--r-md` top corners. A 2px surface strip covers the desk's border under it, so the tab and the desk read as one sheet. Its text is ink. Other tabs have no fill and no underline; hover turns their text to ink.
- **Context line (new):** the desk's first row, 56px tall with a `--line` hairline under it and 32px side padding. "Resume" in muted, the pinned version in 500 (in the form "v3 (12 Dec)") and a chevron; a 1px by 20px `--line-strong` rule; then "Aiming at", the pinned role in 500 (in the form "Data Analyst, Acme") and a chevron. Each pair is a button that opens a menu (`.menu`) to choose from. With nothing to choose it reads "No resume yet" or "No role yet" in muted 400, with no chevron, and is plain text, not a button.
- **Pinned:** the slim bar, the tabs and the context line stay at the top while the desk's content scrolls under them.

### Phone (below 640px)
The desk runs edge to edge under the slim bar, with only its top corners rounded and no side or bottom border.
- **Context row:** the context line collapses to one tappable 52px row. It shows the two values without their labels, joined by a 3px muted dot, cut with an ellipsis when long, and ends in one chevron. Tapping it opens a sheet with both choices. The sheet follows the landing's nav sheet: fixed from under the slim bar to the bottom of the screen (covering the tab bar), ground-coloured, no shadow, with the choices in two groups headed "Resume" and "Aiming at" and rows 56px tall ruled by `--line`.
- **Bottom tab bar (new):** fixed to the bottom, 60px plus the safe area, ground-coloured, with a `--line` hairline on top. It holds the five places as words only (13px, 500, muted), with no icons. The current place hangs from the bar's top edge like the index tab turned upside down: `--surface` fill, a hairline on its sides and bottom, `--r-md` bottom corners, ink text. The desk's content keeps 120px of padding at the bottom to clear the bar.

### Home
Three columns inside the desk (padding 40px 32px 48px): `minmax(0, 1fr) 380px minmax(0, 1fr)` with a 40px gap. From each resume line with a skill the aimed role asks for, a thread runs to the Matching card.
- **The paper (new, `.sheet`):** the pinned resume drawn in HTML in the middle column, 3:4, on the paper colour (Resume Paper in light, Bone Paper in dark; the Paper Stays Paper Rule). It has `--r-sm` (10px) corners and the Window rest shadow, because the sheet lies on the desk. A small label at the top right names the version (Label, 13px). The name is set in the display face at Title size (28px), then the resume's own lines in Funnel Sans at Label size (13px) with ink and Slate Muted, section heads ruled by a hairline. Skills Slate found keep a 14% proof-colour tint on the words they came from, as on a backed skill chip. It shows the parsed text only (text-only rendering), never an invented line.
- **The agents:** six slots in the hero's order. The left column holds Waiting for you, Reading your resume and Matching, top to bottom; the right column holds Claim check, Mock interview and Roadmap. A card appears only once its agent ships and the API has a real value for it; each agent's step defines its card copy then. Until then its slot stays empty: no placeholder, no greyed card, no sample numbers. The hero's `CARDS` values ("5 skills found", "Data Analyst: 3 of 4" and the rest) are the landing's example and are never shown in the app. "Waiting for you" is always first, and it holds Home's only primary button.
- **First visit:** there is no paper yet, so the middle column holds the sheet's outline: a 1px dashed `--line-strong` border at 3:4, `--r-sm` corners, no fill. Inside it, the waiting ring and "Waiting for you", the title "Start with your resume" (Title size: the outline is not an agent card, so it does not use card-title), one line ("Upload a PDF or paste the text. Slate reads it and ties each skill to the line it came from.") and the primary button to Resume. The side columns stay empty. Under the three columns, on the first visit only, one centred small muted line (it sits outside the slots and is not a card): "The other agents start once Slate has read your resume: matching, claim checks, mock interviews and the roadmap." It goes once Slate has read a resume.
- **Phone:** one column with a 12px gap. "Waiting for you" comes first, then the paper as a 132px strip (the top of the sheet: label, name, contact line), then the other cards in the same order. On a first visit the dashed outline drops its 3:4 ratio and wraps the card's words.

### Agent Card (new, `.agent`)
`--bg` fill on the desk, 1px `--line` border, `--r-lg` corners, padding 20px 24px, an 8px gap. It has four parts, all filled from the API: the dot; the status label, the agent's name for what it is doing, in 14px 500 muted after the dot; the title, the agent's one real result in card-title (Funnel Sans 500, 20px from 1024, 18px below), the same on "Waiting for you"; and the body, one sentence in 14px muted saying where the result came from or what happens next. No number or name appears unless the API returned it. The whole card links to its place. Hover darkens the border to `--line-strong`. There is no lift and no shadow (the Flat Chrome Rule).
- **Status dots:** the dot follows the card's own result. `--sl-proved` fill means the result is backed by the resume; `--sl-missing` fill means something is not on it. An ink ring (`box-shadow: inset 0 0 0 1.5px var(--ink)`, no fill) means waiting on the person ("Waiting for you", and "Not built yet" on place pages). A solid `--ink` dot means neutral work with no verdict. The hero's `CARDS` gives "Waiting for you" a proved dot; the app uses the ring, per the Two Verdicts Rule.

### Lock (new, `.lock`)
An account-only action stays in view for a guest and says why it cannot be used. The action's name, a colon, then "Create an account to use this", in 14px muted, after a 14px padlock drawn with a 1.5px stroke. Example: "Export: Create an account to use this". The line is a button that opens "Create an account" in the account menu. Where the action is a button, it may instead stay as a secondary button at 55% opacity with `aria-disabled="true"` and the lock line beside it. Locks are never red and never hidden.

### Place States
- **Not built yet:** in the desk, a 380px column with the dashed outline of the place's main object (Resume: the sheet, with "No resume yet" centred in muted), then the words. The words are the place name as the h1 (Headline size), the ink ring with "Not built yet", one paragraph saying plainly what will live here and that it is not built yet, with no promise of when, and a secondary "Back to Home" button. A place with no single object (Roles, Drafts, Interview) drops the outline and lets the words run in the content column. There are no fake controls and no disabled upload area. On a phone the outline becomes a short dashed box above the words.
- **Empty (built, nothing yet):** the same outline and words, without the ring. The dashed outline shows where the thing will appear, one sentence says how to start, and the one action is the primary button.

### Aiming at a Role
The context line's second item is the role everything else follows: matches, drafts and practice. "Aim at this role" on an opened role card sets it; its menu in the context line drafts for it, practises for it, picks another or stops. It is kept in the browser for each account and forgotten on sign-out.

### Interview
One question at a time in the display face, the answer under it, and the answers so far with their scores beside it. An answer is typed, or spoken onto the voice strip: strokes for speech and dots for pauses, on paper that stays light in both themes. The review shows the score, each rule met (solid dot) or not (ring), and one thing to try next. The page says that scores follow fixed rules. A guest gets the microphone check and the lock.

### Sign-in
The existing `.auth` page and `.auth-card` (440px, `--surface`, `--r-lg`, 48px padding; 32px 24px on a phone) under the slim bar. The bar shows the name and the theme switch, with no account button. The card holds the h1 "Sign in to Slate", the line "No passwords. We email you a 6-digit code.", "Continue with Google" (`.btn--secondary`, full width), the `.or` rule "or with email", the Email `.field`, the primary "Email me a code", and the status line (`.form__status`, `role="status"`). Next comes the 6-digit code step. While Google is not configured in Supabase, pressing "Continue with Google" leaves the page in place and the status line says "Google sign-in is not set up yet". The sign-in / create-account radio pills go: one code flow does both.
- **Guest (new, `.auth__guest`):** under the card, 16px below it, a full-width `.btn--secondary` "Continue as guest", with the hint "Use Slate now without an account. Add an email or Google later and keep everything." under it (`.field__hint`). It is always visible, never behind a tab.

### New Pieces for the Builder
Add these to `src/app/theme.css` (or app-only styles beside it), using the existing tokens: the slim bar and account button with its menu, `.desk`, the index tabs, the context line with its phone row and sheet, the phone bottom tab bar, the Home three-column layout, `.sheet` (the HTML paper) and its dashed outline, `.agent` with its four dots, `.menu`, `.lock`, and `.auth__guest`. Reuse as they are: `.nav__logo`, `.theme-switch`, `.btn--primary`, `.btn--secondary`, `.field`, `.or`, `.form__status`, `.auth`, `.auth-card`, `--sl-proved`, `--sl-missing`, `--line`, `--line-strong` and the radius set.

### Named Rules
**The Desk Rule.** Every place is one surface on the ground, with the places as tabs on its edge. Outside the desk there is only the name and the account: no sidebar, no rail of icons, no stat tiles.

**The Dashed Outline Rule.** What is not there yet is drawn as a dashed outline of where it will be, never as a greyed or sample copy of the real thing.

**The Visible Lock Rule.** A guest sees every account-only action, with its lock and "Create an account to use this". Nothing is hidden to make the app look smaller.

**The One Waiting Rule.** "Waiting for you" is the first card and holds Home's only primary button. Every other card is a link to its place.

## Do's and Don'ts

### Do:
- **Do** use Deep Teal (light) or Sage (dark) for every primary button and for "backed by the resume", and Proof Red or Coral only for "not on the resume".
- **Do** keep display type at weight 400 with -0.03em tracking (-0.04em on the hero h1).
- **Do** use 999px for buttons and the `--r-sm` / `--r-md` / `--r-lg` tokens for chips, panels and cards; the squircle comes by itself.
- **Do** keep chrome flat and use the documented ink-tinted contact shadows only on objects that physically lift.
- **Do** follow Motion for anything in the interface.
- **Do** keep the resume and draft paper light in both themes, with Ink and Slate Muted text on it.
- **Do** take grid, spacing, type sizes, buttons and cards from the kit in `public/assets/`, and put Slate's own rules in `src/app/theme.css`.

### Don't:
- **Don't** use teal, sage, red or coral as decoration, for headings, or for any state other than the two verdicts.
- **Don't** bold display text or set reading text in the display face.
- **Don't** add shadows, blur or a floating pill to the header, cards or buttons at rest.
- **Don't** animate layout properties or use bouncy, overshooting easing.
- **Don't** edit the vendored kit files or add a second grid, spacing scale, type scale, button or card style beside them.
- **Don't** show stats, logo walls, testimonials or usage numbers; Slate has none, and the landing page lets people try it instead.
