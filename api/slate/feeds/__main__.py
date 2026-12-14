"""`uv run python -m slate.feeds`: refresh every job source once and print the report as one JSON line."""

import json
import logging
from dataclasses import asdict
from datetime import UTC, datetime

from slate.db.engine import make_engine
from slate.feeds.refresh import refresh
from slate.feeds.sources import urllib_fetch
from slate.settings import Settings


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    settings = Settings()
    engine = make_engine(settings.database_url)
    try:
        report = refresh(engine, settings, urllib_fetch, datetime.now(UTC))
    finally:
        engine.dispose()
    print(json.dumps(asdict(report)))


if __name__ == "__main__":
    main()
