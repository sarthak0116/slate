"""The questions for one job and one resume, made by rules when an interview starts.

Each one says what it rests on. The model's questions (slate.llm.interview_questions) take their place
when it can be asked."""

import re
from dataclasses import dataclass

from slate.domain.interview import _DATA, DeepDive, Question, ResumeFacts
from slate.domain.skills import SOFT_SKILLS

MAX_PLANNED = 10
_MAX_SKILLS = 6
_MAX_REQUIREMENTS = 3
_NAMES = {
    "sql": "SQL",
    "fastapi": "FastAPI",
    "postgresql": "PostgreSQL",
    "javascript": "JavaScript",
    "typescript": "TypeScript",
    "html": "HTML",
    "css": "CSS",
    "mongodb": "MongoDB",
    "mysql": "MySQL",
    "tensorflow": "TensorFlow",
    "numpy": "NumPy",
    "pandas": "pandas",
    "power bi": "Power BI",
    "spring boot": "Spring Boot",
    "google cloud": "Google Cloud",
    "pytorch": "PyTorch",
    "aws": "AWS",
}


@dataclass(frozen=True)
class JobContext:
    """The job being practised for. Context for questions, never evidence about the person."""

    title: str
    company: str
    skills: tuple[str, ...]
    requirements: tuple[str, ...] = ()  # verbatim from the posting
    text: str = ""  # the whole posting, when there is one


def _name(skill: str) -> str:
    if skill not in _NAMES and (skill in SOFT_SKILLS or " " in skill):
        return skill
    return _NAMES.get(skill, skill[:1].upper() + skill[1:])


def _experience_question(role: str, facts: ResumeFacts | None) -> list[Question]:
    if facts is None or not facts.experience:
        return []
    work = re.sub(r" \(\d+ months?\)$", "", facts.experience[0])
    return [
        Question(
            f"Your resume lists {work}. Which piece of that work prepares you best for {role}, "
            "and what did you do in it?",
            "relevant experience",
            (DeepDive("What would you do differently if you did that work again?"),),
            f"Your resume lists {work}.",
        )
    ]


def _skill_question(skill: str, facts: ResumeFacts | None) -> Question:
    name = _name(skill)
    known = _DATA["skills"].get(skill)
    if facts is not None and skill not in facts.skills:
        return Question(
            f"This job uses {name}, which is not on your resume. What is the closest thing you have done, "
            f"and how would you learn {name} in your first month?",
            skill,
            (DeepDive(f"What would you build first to prove that you can use {name}?"),),
            f"The job lists {name}, and it is not on your resume.",
        )
    why = f"The job lists {name}" + ("." if facts is None else ", and it is on your resume.")
    if known is None:
        return Question(f"Tell me about a time you used {name}. What did you do with it?", skill, (), why)
    return Question(known["text"], skill, tuple(DeepDive(d["ask"]) for d in known["deepDives"]), why)


def _requirement_question(requirement: str) -> Question:
    return Question(
        f"The posting asks for this: “{requirement}”. Tell me about a time you did it, "
        "or how you would go about it.",
        "the job's requirements",
        (DeepDive("How would your manager know, after three months, that you do this well?"),),
        "It is one of the posting's requirements.",
    )


def plan_by_rules(role: str, job: JobContext | None, facts: ResumeFacts | None) -> tuple[Question, ...]:
    """The person's own work first, then the job's skills (tools before soft skills) and its other
    requirements in turn, then the company."""
    opening = _experience_question(f"the {job.title} role" if job else f"a {role} role", facts)
    if job is None:
        return tuple(opening)
    named = dict.fromkeys(s.strip().lower() for s in job.skills if s.strip())
    skills = sorted(named, key=lambda s: s in SOFT_SKILLS)[:_MAX_SKILLS]
    asked = [_skill_question(skill, facts) for skill in skills]
    # Items naming a listed skill are covered above; very short or long ones do not read as a question.
    others = [
        r
        for r in dict.fromkeys(r.strip().rstrip(".") for r in job.requirements)
        if 4 <= len(r.split()) <= 30 and not any(s in r.lower() for s in named)
    ][:_MAX_REQUIREMENTS]
    wanted = [_requirement_question(r) for r in others]
    middle: list[Question] = []
    while asked or wanted:
        middle += asked[:2] + wanted[:1]
        asked, wanted = asked[2:], wanted[1:]
    company = Question(
        f"Why do you want to work as {job.title} at {job.company}, and what would you bring to it?",
        "motivation",
        (DeepDive(f"What would you want to have done at {job.company} after six months?"),),
        f"You are aiming at {job.company}.",
    )
    return (*(opening + middle)[: MAX_PLANNED - 1], company)
