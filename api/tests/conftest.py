import os
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine
from sqlalchemy.orm import Session

from slate.db.engine import make_engine

API_DIR = Path(__file__).resolve().parents[1]


def require_test_database_url() -> str:
    url = os.environ.get("TEST_DATABASE_URL", "")
    if not url:
        pytest.exit("Set TEST_DATABASE_URL to a throwaway Postgres, e.g. postgresql+psycopg:///slate_test")
    if "supabase" in url:
        pytest.exit("TEST_DATABASE_URL points at Supabase. Tests only run on a throwaway Postgres.")
    return url


def alembic_config(url: str) -> Config:
    config = Config(str(API_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(API_DIR / "slate" / "db" / "migrations"))
    config.set_main_option("sqlalchemy.url", url)
    return config


@pytest.fixture(scope="session")
def migrated_url() -> Iterator[str]:
    url = require_test_database_url()
    config = alembic_config(url)
    command.upgrade(config, "head")
    # The old curated samples, as test data: migration 0010 removed them from real databases.
    from tests.listings import insert_listings, sample_listings

    engine = make_engine(url)
    insert_listings(engine, sample_listings())
    engine.dispose()
    yield url
    command.downgrade(config, "base")


@pytest.fixture(scope="session")
def engine(migrated_url: str) -> Iterator[Engine]:
    engine = make_engine(migrated_url)
    yield engine
    engine.dispose()


@pytest.fixture
def db(engine: Engine) -> Iterator[Session]:
    with engine.connect() as connection:
        transaction = connection.begin()
        session = Session(bind=connection, join_transaction_mode="create_savepoint")
        try:
            yield session
        finally:
            session.close()
            transaction.rollback()
