from datetime import UTC, date, datetime

import pytest

from slate.domain.welcome import latest_today, old_enough


@pytest.mark.parametrize(
    ("born_on", "today", "ok"),
    [
        (date(2008, 12, 23), date(2026, 12, 23), True),  # 18 today
        (date(2008, 12, 24), date(2026, 12, 23), False),  # 18 tomorrow
        (date(2008, 2, 29), date(2026, 2, 28), False),
        (date(2008, 2, 29), date(2026, 3, 1), True),
        (date(1980, 6, 1), date(2026, 12, 23), True),
    ],
)
def test_old_enough(born_on: date, today: date, ok: bool) -> None:
    assert old_enough(born_on, today) is ok


def test_today_is_the_latest_date_anywhere() -> None:
    # In India it is already the 24th; nobody whose birthday has come is told it has not.
    assert latest_today(datetime(2026, 12, 23, 19, 0, tzinfo=UTC)) == date(2026, 12, 24)
    assert latest_today(datetime(2026, 12, 23, 9, 0, tzinfo=UTC)) == date(2026, 12, 23)
