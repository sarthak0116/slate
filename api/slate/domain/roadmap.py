"""Gap-based learning roadmap: skills the roles in view want that the resume lacks."""

import json
from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from importlib.resources import files

from slate.domain.jobs import Listing
from slate.domain.skills import normalize as normalize_skill


@dataclass(frozen=True)
class Resource:
    label: str
    url: str | None


@dataclass(frozen=True)
class LearningStep:
    title: str
    resources: tuple[Resource, ...]
    eta_weeks: int


@dataclass(frozen=True)
class Milestone:
    title: str
    why: str
    resources: tuple[Resource, ...]
    eta_weeks: int
    skill: str
    # How many of the roles in view ask for the skill, out of how many roles.
    demand: int
    of: int


def build_roadmap(
    resume_skills: Iterable[str],
    listings: Sequence[Listing],
    learning: Mapping[str, LearningStep],
    focus: Listing | None = None,
) -> tuple[Milestone, ...]:
    """One milestone per skill the roles in view want and the resume lacks, most-requested first, ties
    broken by skill name. A skill counts once per listing. With `focus`, only that role's missing skills
    are listed, still counted across every role in view."""
    if isinstance(resume_skills, str):
        resume_skills = [resume_skills]
    have = {normalize_skill(s) for s in resume_skills}

    def wants(item: Listing) -> set[str]:
        return {skill for skill in (normalize_skill(s) for s in item.skills) if skill} - have

    demand = Counter(skill for item in listings for skill in wants(item))
    chosen = wants(focus) if focus is not None else set(demand)
    milestones = []
    for skill in sorted(chosen, key=lambda s: (-demand[s], s)):
        step = learning.get(skill, LearningStep(f"Learn {skill}", (), 2))
        why = (
            f"{skill} appears in {demand[skill]} of {len(listings)} roles in view but is not on your resume."
        )
        milestones.append(
            Milestone(step.title, why, step.resources, step.eta_weeks, skill, demand[skill], len(listings))
        )
    return tuple(milestones)


def load_learning() -> dict[str, LearningStep]:
    """The curated learning step for each skill, keyed by normalized skill name."""
    data = json.loads(files("slate.domain").joinpath("data/learning.json").read_text(encoding="utf-8"))
    return {
        normalize_skill(skill): LearningStep(
            title=step["title"],
            resources=tuple(Resource(r["label"], r["url"]) for r in step["resources"]),
            eta_weeks=step["etaWeeks"],
        )
        for skill, step in data.items()
    }
