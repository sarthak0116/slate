import json
from collections.abc import Sequence
from pathlib import Path

from slate.domain import interview
from slate.domain.interview import (
    DeepDive,
    Question,
    ResumeFacts,
    answer_question,
    current_turn,
    role_questions,
    start_session,
)
from slate.domain.interview_plan import JobContext, plan_by_rules
from slate.domain.skills import KNOWN_SKILLS

JOB = JobContext(
    title="Fraud Analytics Intern",
    company="Zeta Pay",
    skills=("communication", "sql", "tableau"),
    requirements=("Investigate unusual payment patterns with the risk team", "SQL"),
    text="",
)
FACTS = ResumeFacts(
    name="Asha", skills=("sql", "python"), education=(), experience=("Data Intern at Kart (6 months)",)
)
NOBODY = ResumeFacts(name=None, skills=(), education=(), experience=())


def test_every_question_for_a_job_says_what_it_rests_on() -> None:
    plan = plan_by_rules("Data Analyst", JOB, FACTS)
    assert 5 <= len(plan) <= 10
    assert len({q.text for q in plan}) == len(plan)
    assert all(q.why for q in plan)


def test_a_skill_the_person_has_is_tested_and_one_they_lack_is_asked_about_openly() -> None:
    by_topic = {q.topic: q for q in plan_by_rules("Data Analyst", JOB, FACTS)}
    assert by_topic["sql"].why == "The job lists SQL, and it is on your resume."
    assert by_topic["tableau"].why == "The job lists Tableau, and it is not on your resume."
    assert "Tableau" in by_topic["tableau"].text


def test_tools_come_before_soft_skills() -> None:
    topics = [q.topic for q in plan_by_rules("Data Analyst", JOB, FACTS)]
    assert topics.index("sql") < topics.index("communication")
    assert topics.index("tableau") < topics.index("communication")


def test_a_requirement_that_is_no_skill_is_quoted() -> None:
    plan = plan_by_rules("Data Analyst", JOB, FACTS)
    assert any("Investigate unusual payment patterns with the risk team" in q.text for q in plan)


def test_the_persons_own_work_opens_the_interview() -> None:
    first = plan_by_rules("Data Analyst", JOB, FACTS)[0]
    assert "Data Intern at Kart" in first.text and "Fraud Analytics Intern" in first.text
    assert "6 months" not in first.text


def test_with_no_job_only_the_persons_work_is_asked_about() -> None:
    plan = plan_by_rules("Data Analyst", None, FACTS)
    assert len(plan) == 1 and "Data Intern at Kart" in plan[0].text and "Data Analyst" in plan[0].text
    assert plan_by_rules("Data Analyst", None, NOBODY) == ()


def test_every_known_skill_has_a_question() -> None:
    data = json.loads(
        (Path(interview.__file__).parent / "data" / "interview_questions.json").read_text("utf-8")
    )
    assert set(data["skills"]) == set(KNOWN_SKILLS)


PLAN = (
    Question("How would you spot a stolen card?", "fraud", (DeepDive("What if it is a false alarm?"),), "w"),
    Question("Which SQL would you write first?", "sql", (), "w"),
)


def subjects(plan: tuple[Question, ...], weak: Sequence[str] = (), past: Sequence[str] = ()) -> list[str]:
    """The main questions of a whole interview, without the introduction."""
    session = start_session("Data Analyst", "text", weak, plan=plan)
    while current_turn(session) is not None:
        session = answer_question(session, "short", past_questions=past)
    return [t.question for t in session.turns if not t.is_follow_up][1:]


def test_planned_questions_come_before_the_role_bank() -> None:
    assert subjects(PLAN) == [PLAN[0].text, PLAN[1].text]
    assert subjects(PLAN[:1]) == [PLAN[0].text, role_questions("data_analyst")[0].text]


def test_a_weak_area_leads_within_the_plan() -> None:
    assert subjects(PLAN, ["sql"])[0] == PLAN[1].text


def test_a_planned_question_asked_before_waits() -> None:
    assert subjects(PLAN, past=[PLAN[0].text])[0] == PLAN[1].text


def test_a_planned_question_brings_its_own_harder_one() -> None:
    session = start_session("Data Analyst", "text", plan=PLAN)
    for _ in range(4):
        session = answer_question(
            session,
            "I checked the card history and flagged 40 stolen cards, which reduced losses by 12 percent.",
        )
    turn = current_turn(session)
    assert turn is not None and turn.is_follow_up and turn.question == "What if it is a false alarm?"


def test_a_job_with_no_bank_of_its_own_can_be_practised() -> None:
    session = start_session("Product Design Intern", "text", role_key="general")
    assert (session.role, session.role_key) == ("Product Design Intern", "general")
    while current_turn(session) is not None:
        session = answer_question(session, "short")
    assert len({t.question for t in session.turns}) == 10
