"""Gap-based learning roadmap: skills a target role's listings want that the resume lacks."""

import json
from collections import Counter
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from importlib.resources import files

# TODO: switch to slate.domain.skills.normalize once that module lands.
from slate.domain.jobs import JobsError, Listing
from slate.domain.jobs import _normalize_skill as normalize_skill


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


def build_roadmap(
    resume_skills: Iterable[str],
    target_role: str,
    listings: Iterable[Listing],
    learning: Mapping[str, LearningStep],
) -> tuple[Milestone, ...]:
    """One milestone per missing skill, most-requested first, ties broken by skill name.

    The role's listings are those whose title contains the role. A skill counts once per listing."""
    role = " ".join(target_role.split())
    key = normalize_skill(role)
    role_listings = [item for item in listings if key and key in normalize_skill(item.title)]
    if not role_listings:
        raise JobsError("role_unknown", "No listings match that target role.")
    if isinstance(resume_skills, str):
        resume_skills = [resume_skills]
    have = {normalize_skill(s) for s in resume_skills}
    demand = Counter(
        skill for item in role_listings for skill in {normalize_skill(s) for s in item.skills} - have if skill
    )
    milestones = []
    for skill in sorted(demand, key=lambda s: (-demand[s], s)):
        step = learning.get(skill, LearningStep(f"Learn {skill}", (), 2))
        evidence = f"{demand[skill]} of {len(role_listings)} {role} listings"
        why = f"{skill} appears in {evidence} but is not on your resume."
        milestones.append(Milestone(step.title, why, step.resources, step.eta_weeks, skill))
    return tuple(milestones)


def load_sample_learning() -> dict[str, LearningStep]:
    """The curated learning step for each skill, keyed by normalized skill name."""
    data = json.loads(files("slate.domain").joinpath("data/sample_jobs.json").read_text(encoding="utf-8"))
    return {
        normalize_skill(skill): LearningStep(
            title=step["title"],
            resources=tuple(Resource(r["label"], r["url"]) for r in step["resources"]),
            eta_weeks=step["etaWeeks"],
        )
        for skill, step in data["learning"].items()
    }
