---
name: Slate
description: Placement prep app for students that only claims what the resume proves.
colors:
  board: "#1c4a47"
  board-dark: "#1f5552"
  chalk: "#f7f2e6"
  chalk-soft: "#b9cdc6"
  sand: "#e9d6b8"
  sand-dark: "#bca27b"
  wood: "#cfa671"
  wood-dark: "#94744b"
  rail-ink: "#17302f"
  sheet: "#f8fafc"
  sheet-dark: "#dfe3dc"
  sheet-ink: "#141414"
  sheet-muted: "#4a5068"
  ground: "#c3d7e5"
  ground-dark: "#161c1a"
  on-ground: "#141414"
  on-ground-dark: "#e3e2da"
  proof: "#0f5257"
  proof-dark: "#9fd3bf"
  red: "#a32a2a"
  coral: "#f2a091"
typography:
  display:
    fontFamily: "Funnel Display, system-ui, sans-serif"
    fontSize: "clamp(40px, 5.2vw, 78px)"
    fontWeight: 600
    lineHeight: 0.99
    letterSpacing: "-0.045em"
  heading:
    fontFamily: "Funnel Display, system-ui, sans-serif"
    fontSize: "25px"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.03em"
  lead:
    fontFamily: "Funnel Sans, system-ui, sans-serif"
    fontSize: "clamp(17px, 1.45vw, 21px)"
    fontWeight: 400
    lineHeight: 1.42
  button:
    fontFamily: "Funnel Sans, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1
rounded:
  button: "16px"
  menu: "34px"
  board: "62px"
  slate: "84px"
components:
  button-primary:
    backgroundColor: "{colors.chalk}"
    textColor: "{colors.rail-ink}"
    typography: "{typography.button}"
    rounded: "{rounded.button}"
    padding: "0 24px"
    height: "52px"
  button-ink:
    backgroundColor: "{colors.rail-ink}"
    textColor: "{colors.chalk}"
    typography: "{typography.button}"
    rounded: "{rounded.button}"
    padding: "0 24px"
    height: "52px"
  rail:
    backgroundColor: "{colors.sand}"
    textColor: "{colors.rail-ink}"
    height: "72px"
  slate:
    backgroundColor: "{colors.board}"
    textColor: "{colors.chalk}"
    rounded: "{rounded.slate}"
  paper:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.sheet-ink}"
---

# Design System: Slate

## Overview

**Creative North Star: "Slate is a slate."**

Chalk, the mascot, is a school writing slate, and it is on every page: the first screen of the landing page is its board, sign-in is written on it, and in the app it says the one thing that matters on each place. The owner approved the landing page in this direction on 2026-12-23 from a running design, and the app the same day from Figma screens.

Three materials carry everything, and each has one meaning:

- **The board** is what Slate says, in chalk.
- **Paper** is what is yours, in ink: a resume, a draft, a pasted job, your answer. It stays light in both themes.
- **Sand wood** is for finding your way: the rail, its menus, the ledge on a phone, and the bar that ties what you picked to the board.

Code: `src/app/slate.css` holds what the landing page, sign-in and the app share (palette, buttons, chalk marks, rail, Chalk as something to press). `src/app/app.css` has the app and sign-in, `src/app/landing.css` the landing page. The taste-skill kit in `public/assets/` is vendored and never edited, and the pages link only the part of its CSS that they reach (`public/kit.css`, written by `node scripts/kit.mjs`); from it these pages keep the reset, the squircle corners and the height of the header.

## Colors

Tokens are on `.lp` and `.sl` in `slate.css`, one set a theme.

- **The Two Verdicts Rule.** Teal (light green on dark grounds) means backed by the resume. Red on paper and coral on the board mean not on it, wrong, or not in your own words. Neither is ever decoration. The coral focus ring on the board is the one exception.
- **The Paper Stays Paper Rule.** Dark mode darkens the room, not the page being read.
- **Grounds are flat and still.** No glow, gradient, texture or canvas behind anything. The owner turned down every moving background.
- Lines are ink or chalk mixed into transparent, never a colour of their own.

## Typography

Funnel Display at 600 for headings, scores and the name; Funnel Sans for everything read as a sentence, and for controls. Headings are tracked -0.03em to -0.045em and written in sentence case as plain statements. No uppercase labels, and no facts strung together with middle dots.

## Shapes and depth

Corners are squircles (`corner-shape: squircle`), true circles apart. The slate's frame is 84px round on a wide screen, 68px under 1240px and 46px on a phone, and its board always follows it. Buttons are 16px with a 4px edge under them that goes down when pressed. Paper and menus have one soft contact shadow; nothing else has any.

Chalk marks (`Marks.tsx`, `Chalked.tsx`) are one round-ended stroke each: a strike, a circle, an underline, ticks, crosses and tally strokes. A circle means chosen; an underline ties a word to the resume. Names such as `.tabs`, `.app`, `.ink`, `.form` and `.field` belong to the kit; do not reuse them.

## Motion

Motion is strong, and it is always an object doing its job. GSAP runs it.

- **The slate travels.** Between places it goes from where it stood to where it stands next and changes size on the way. When what it says changes, it grows or shrinks to fit.
- **The chalk writes.** The stick leaves its ledge and writes each new headline line by line; marks are then drawn, and the rest rises in. Only what changed is written again.
- **Paper is handled.** Sheets drop in, moved lines fly to their new place, skills fly from the resume to the board, a wrong code shakes the sheet, and a new step turns it over.
- **Menus and dialogs** follow `src/lib/grow.ts`: they grow out of what opened them in 240ms on `cubic-bezier(.2, .8, .2, 1)` and shrink back in 120ms on `cubic-bezier(.4, 0, 1, 1)`.
- **Reduced motion** shows everything finished and in place. Chalk still changes its face.
- Do not animate with CSS transforms an element that `usePet` moves: GSAP leaves `translate: none` on it. Wrap it, as `Perched` does.

## Chalk

Slate's mascot and icon: a school writing slate in a sand-wood frame with a face drawn in chalk. Chalk is its name in the code and in these notes only. Everything people read calls it Slate. `Face.tsx` draws the face, `Chalk.tsx` the whole figure with its feet and its stick, `Pet.tsx` makes either one something to press, and `src/lib/pet.ts` is the hand on it. The icon (`src/app/icon.svg`, `ChalkMark`) is its face on `#1f5552`, one drawing for both themes.

- **On every page.** In the app and on sign-in the board is Chalk, with its face on it. On the landing page it is the first screen, then the figure beside each section.
- **It can be pressed and pulled.** A press, or Enter, makes it happy: it jumps, beams and throws up a little chalk dust. A pull gives easily at first and never past 130px (`REACH`); let go, and it springs back, happy. In the app the whole slate comes along. On a touch screen a vertical swipe still scrolls the page.
- **A mood is always true.** It shows what Slate is doing or has found: reading, backed (a tick), missing (coral), listening, speaking (its mouth moves while a question is read aloud), waiting or idle. It jumps by itself for real good news, such as an approved draft, and when a visitor opens one of the landing page's questions. The page always says the same in words.
- **Four styles,** picked in the account menu and kept per browser: Mixed (the default: playful with good news, gentle with bad), Calm, Playful and Cheeky.
- **Quiet otherwise.** A mood is acted once, then held; only reading, listening and speaking go on. It blinks, its eyes follow the pointer, and after 45 seconds with nobody there it dozes.
- **Nothing may cut it.** Its rays and jumps need room: check the board's edge, the headline under it and the rail over it.

## The Landing Page

**Direction: "The page is Chalk"** (approved by the owner on 2026-12-23 from a running design). The first screen is the mascot's slate, close up: a sand-wood frame, a deep teal board, a face drawn in chalk. Code: `src/components/landing/*`, `src/app/landing.css`, `src/lib/line.ts`. It does not use the kit's sections, buttons or script.

- **Grounds are flat and still.** No glow, gradient, texture or WebGL behind anything. What moves is an object doing its job: the slate, the chalk, the stamp, a skill going to its place.
- **Colour:** board `#1c4a47` in light and `#1f5552` in dark, chalk `#f7f2e6`, wood `#e9d6b8` (`#bca27b` in dark). Between the boards the grounds take turns: putty blue and sand in light, green-black and its surface in dark. Coral on the board, and red or coral on paper, mark what is wrong or missing, as everywhere.
- **Type:** the Funnel pair, but the display face at weight 600 and up to 108px, tracked -0.035em to -0.055em.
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

## Welcome

**Direction:** approved by the owner on 2026-12-23 from a clickable mockup, after five rounds. It is the first thing a new person sees after signing in, at whichever page of the app they arrive (`src/components/welcome/Gate.tsx`). Nobody sees it twice.

One slate fills the screen, with two eyes and no smile. The visitor draws the smile, and at the end the screen shrinks and turns out to have been Slate all along. The smile is kept: it is the mouth Slate has in the app for that person, when it is idle and when it is happy.

1. **Hello.** Draw the smile. Slate says what was drawn for what it is (a frown is "Grumpy. I like it."), and never refuses one.
2. **About you.** Three lines to finish: a name, a date of birth, a gender. Each next line opens by itself. All three are needed. "Prefer not to say" is an answer.
3. **What you hope for.** An internship, a first job, or not sure yet. Slate tries on a graduation cap, a tie or a raised brow. Roles opens on it. It can be skipped.
4. **Your resume.** A sheet to drop a PDF on, which Slate eats, or the text pasted in. It can be skipped.

Rules:

- **Short, and one small thing a screen.** It is a welcome and not a tour: it explains no feature.
- **18 or older.** Someone younger is told so kindly and turned away, and nothing they said is sent or kept. The rule is in `api/slate/domain/welcome.py` and `src/lib/welcome.ts`.
- The date of birth and gender are stored and never sent back to the browser.
- **The words move by objects.** The chalk writes each headline and the duster wipes it, left to right going on and right to left going back. `stage.ts` moves things; the components only say what is there.
- The marks at the bottom are the steps, as a tally, and each can be pressed. The resume draws the stroke through them.
- The picture to save is drawn in the browser (`picture.ts`) and sent nowhere.

## App

**Direction:** approved by the owner on 2026-12-23 from Figma screens (file "Slate app"). One slate on every place, saying one thing, beside what is yours. The guest's first screen, the waiting states and the messages when something fails were designed in code.

- **The rail** (72px, 56px on a phone) is the slate's top frame: the name, the five places with a drawn line under the current one, the pinned resume, the role aimed at, the theme and the account. What opens from it is a piece of the same sand.
- **The bar.** What you pick on a list or a paper turns into a sand bar that reaches the slate, which then talks about it.
- **Under 980px** there is one column, and the places move to a sand ledge at the bottom. A role opens on the slate in place of the list; a picked draft line brings the slate up from the bottom.

The places:

1. **Home.** The slate says the next step and holds the only big button. Beside it lies the pinned resume with a slip behind it for each result Slate has. A slip appears only when there is a real value for it; pointing at one marks the words it rests on. Roles that have come in since the person last looked at Roles come first, and that slip knocks twice. The steps have an end: once an interview for the role is 3.5 of 5 or better, Slate says they are ready, opens the job's own page and offers the next role. Before a resume: "Start with your resume", with the drop sheet right there.
2. **Resume.** The paper, and Slate's read: the score, the fixes by what each is worth, the skills. Picking a skill marks its line. Reviewing skills strikes them out in chalk. The first time a resume is read, each skill flies from its line to the board and turns from ink to chalk over the frame. The reading ends with what the score has gained since the last resume and a slip with the role it fits best, which opens that role.
3. **Roles.** A list with the skills you have as tally strokes. The slate says how many roles you already have every skill for, then the role you open: each skill with the line that proves it. A missing skill can be tried on: the roles it completes gain a hollow stroke and slide up, until it is taken off. It never counts as on the resume. A job you paste goes on a sheet of paper.
4. **Drafts.** Each draft is a sheet with a tab, the newest open. Lines that moved up say so. Pick a line to have it reworded: words you did not write are circled in coral. Approving is what unlocks "Save as PDF", and it is done with the landing page's rubber stamp, which stands on the draft: it comes down once the approval is saved, and leaves its ink.
5. **Interview.** To begin, there is one menu for the role in sand wood, three small slates for how to answer, of which the picked one has the wooden frame and a chalk line under its name, and one button to start. Slate's voice is a small menu during the interview, beside the other controls, and opens upwards. Then one question at a time on the slate, with only what the step needs: a button to start speaking, then the words as they are heard, then the paper to check and send. How to answer and the way out share the last line. The score is in tally strokes, with each rule met or not, and one thing to try next. A role's scores are points on one chalk line, the newest circled, and a result says how it compares with the last. The page says that scores follow fixed rules. On a video call, Chalk fills the slate with the question under it, your camera and your words are on paper beside it, and a sand bar holds the clock, what is happening now and the way out. On a phone your camera is a small print in the corner of the slate. No score shows until the call ends.

**Sign-in** is the slate with one sheet of paper on it: Google, or an email and then its code. "Continue as guest" is on the board, never behind a tab.

Rules:

- **The One Slate Rule.** One slate a place. It never goes directly under `<main>`: the kit pads `main > section`.
- **The Visible Lock Rule.** A guest sees every account-only action with "Create an account to use this". Nothing is hidden to make the app look smaller.
- **No sample values.** A number, a name or a claim is on the screen only if the API returned it. What is not there yet is said in words.

## Do's and Don'ts

- **Do** put new words from Slate on the board and the person's own words on paper.
- **Do** check every screen at 320, 390, 768, 1024 and 1440, in both themes, for anything cut or covered.
- **Don't** add a second slate, a sidebar, cards in a grid, pill-shaped controls, icons for places, or coloured stripes.
- **Don't** show stats, logo walls, testimonials or usage numbers. Slate has none; the landing page lets people try it instead.
