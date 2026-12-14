# Resume reading and Slate's read

Status: approved 2026-12-14 (animation A "Scanner", score from a fixed checklist, one model call).

## Why

After an upload the page jumped from a form to results. The owner wants the work to be visible: real upload progress, an agent visibly reading, then a short typed summary, a score and ways to improve.

## Design

- **Upload:** PDFs go through `XMLHttpRequest` (`web/src/lib/upload.ts`) for progress events; pasted text has no bar. Very small files finish before a bar shows.
- **Reading (Scanner):** while the create request runs, the paper shows the pasted text (or placeholder rows for a PDF) under a looping scan line. When the answer lands, one 1.5 s pass (`useReveal`) marks proving lines as the scan reaches them and brings in each chip at its line; skills with no line come last. Reduced motion skips it.
- **Slate's read (`Verdict`):**
  - Summary: 3–4 sentences from the same Gemini call as extraction. It is kept only if every number and every capitalised name in it appears in the resume, with no placeholder, link or address. It types out once after the reading pass; later visits show it whole; screen readers get it whole.
  - Score: `slate/domain/score.py`, out of 100, the same every time. The checks are: contact 10, sections 20, skills tied to lines 15, results with numbers 20, action-verb bullets 10, dates on roles 10, length 10, no first person 5. Each lost point is named.
  - Tips: up to 5, 160 chars each, from the same call. Tips about contact details, names or links are dropped, because the model sees those hidden.
- **Storage:** migration `0009` adds `resumes.insight` (`{summary, tips}`); a review copies the parent's. The score is computed on read.
- **Guardrails:** this is the same single model call, under the same limits and redaction. The only model text shown is the capped, checked summary and the capped tips.

## Left as is

- The rule parser's "VLOOKUP)" bracket bug.
- The tips are not fact-checked: they are advice, not claims about the person.
