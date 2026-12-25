"""What Slate asks a new person before anything else, and who it is for."""

from datetime import date, datetime, timedelta

MINIMUM_AGE = 18


def latest_today(now: datetime) -> date:
    """The latest date it is anywhere at this moment (UTC+14), so a birthday counts as soon as it has come."""
    return (now + timedelta(hours=14)).date()


def old_enough(born_on: date, today: date) -> bool:
    age = today.year - born_on.year - ((today.month, today.day) < (born_on.month, born_on.day))
    return age >= MINIMUM_AGE
