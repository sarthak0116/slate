"""Grounding checks for AI drafts. Heuristic, fail-closed on citations.

The model sees numbered source blocks and must tag every line with the blocks it used.
check_grounding then checks those tags mechanically.

It catches: uncited lines, citations of blocks that do not exist, a resume line citing
the job, numbers or capitalised names missing from the cited blocks, and lines whose
content words mostly do not appear in the cited blocks (prefix-matched, so "internship"
matches "Intern").

It cannot catch: qualifier inflation on a sourced term ("advanced Excel" when "Excel"
is sourced), paraphrase that keeps sourced words, or a line that cites a real block but
twists its meaning. Heavy but honest rewording can be flagged. A pass means "every line
cites sources and stays within them mechanically", never "true".
"""

import re
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Literal

STOP = set(
    """a an and are as at be but by for from had has have i in into is it its
me my of on or our so than that the their them then there these they this those to
up us very was we were what when which who will with you your also over such each
more most other some any all can could would should not no do does did done""".split()
)
MIN_OVERLAP = 0.5
CITATION = re.compile(r"\[(S\d+|J)\]")
# A whole number: "3" is not part of "3.5", and "5" is not part of "3.5" or "A5".
NUMBER = re.compile(r"(?<![\w.])\d+(?:\.\d+)?(?!\.?\d)")
# A dot belongs to a name only inside it ("B.Tech"), never at its end ("Git.").
NAME = re.compile(r"(?<!\w)([A-Z](?:[\w&+]|\.(?=\w))*(?: [A-Z](?:[\w&+]|\.(?=\w))+)*)")

Section = Literal["resume", "cover_note"]


@dataclass(frozen=True)
class Violation:
    """code is one of missing_citation, unknown_citation, job_cited_in_resume, number_not_in_source,
    name_not_in_source, low_overlap. line is the line without its tags. detail is the block id,
    number or name at fault, or empty when the whole line is."""

    code: str
    line: str
    detail: str


def source_blocks(resume_text: str, job_text: str) -> dict[str, str]:
    """S1..Sn are the resume's non-empty lines, J is the job. The prompt and the checker use exactly these."""
    lines = [line.strip() for line in resume_text.splitlines() if line.strip()]
    blocks = {f"S{n}": line for n, line in enumerate(lines, start=1)}
    job = " ".join(job_text.split())
    if job:
        blocks["J"] = job
    return blocks


def build_grounded_prompt(blocks: Mapping[str, str]) -> str:
    sources = "\n".join(f"[{key}] {text}" for key, text in blocks.items())
    return (
        "You tailor a resume using ONLY the numbered source blocks below. Hard rules:\n"
        "1. Every statement must come from a source block. Never add skills, tools, employers, projects, "
        "metrics, durations, responsibilities or qualities that are not written in a block. "
        "You may reorder and lightly reword only.\n"
        "2. End EVERY line with the tag of each block it uses, like [S2] or [J]. "
        "A line with no source must not be written at all.\n"
        "3. The resume section describes the candidate, so it may not cite [J]. "
        "The cover note may cite [J] when it names the role.\n"
        "4. No Markdown and no bullets. Plain lines only.\n"
        '5. Reply with a JSON object: {"resume": "<lines>", "coverNote": "<2-4 sentences, one per line>"}, '
        "lines separated by \\n.\n\n"
        "Example for made-up blocks:\n"
        '{"resume": "Intern at ExampleCo, 3 months [S3]\\nSkills: Python, Git [S4]", '
        '"coverNote": "I am applying for the Data Analyst role at ExampleCo [J]\\n'
        'I worked with Python and Git during my internship [S3][S4]"}\n\n'
        f"SOURCE BLOCKS:\n{sources}"
    )


def _content_words(text: str) -> list[str]:
    return [word for word in re.findall(r"[a-z]+", text.lower()) if len(word) >= 4 and word not in STOP]


def _overlap_ok(line: str, evidence: str) -> bool:
    words = _content_words(line)
    if not words:
        # Short lines, headers and names still need one content token from the cited blocks.
        tokens = {token for token in re.findall(r"[a-z0-9]+", line.lower()) if token not in STOP}
        return bool(tokens & set(re.findall(r"[a-z0-9]+", evidence.lower())))
    stems = {word[:6] for word in re.findall(r"[a-z]+", evidence.lower())}
    hits = sum(1 for word in words if word[:6] in stems)
    return hits / len(words) >= MIN_OVERLAP


def check_grounding(draft: str, blocks: Mapping[str, str], *, section: Section) -> list[Violation]:
    """Violations for one draft section against its source blocks. The job is not a fact about
    the candidate, so a resume line citing [J] is always a violation."""
    violations: list[Violation] = []
    for raw in draft.splitlines():
        cited = CITATION.findall(raw)
        line = CITATION.sub("", raw).strip()
        # Citation checks run on tag-only lines too.
        if section == "resume" and "J" in cited:
            violations.append(Violation("job_cited_in_resume", line, "J"))
            continue
        unknown = [key for key in cited if key not in blocks]
        if unknown:
            violations.extend(Violation("unknown_citation", line, key) for key in unknown)
            continue
        if not line:
            continue
        if not cited:
            violations.append(Violation("missing_citation", line, ""))
            continue
        evidence = " ".join(blocks[key] for key in cited)
        evidence_low = " ".join(evidence.lower().split())
        source_numbers = set(NUMBER.findall(evidence_low))
        for number in NUMBER.findall(line):
            if number not in source_numbers:
                violations.append(Violation("number_not_in_source", line, number))
        found: dict[str, bool] = {}
        for name in NAME.findall(line):
            low = name.lower()
            if low in STOP:
                continue
            if low not in found:
                found[low] = re.search(r"(?<!\w)" + re.escape(low) + r"(?!\w)", evidence_low) is not None
            if not found[low]:
                violations.append(Violation("name_not_in_source", line, name))
        if not _overlap_ok(line, evidence):
            violations.append(Violation("low_overlap", line, ""))
    return violations
