from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session

# Connections are replaced after 5 minutes, before a pooler or NAT drops them unseen, instead of
# pinging on every checkout (one more round trip per request). Keepalives and a connect timeout
# make a dead connection fail in about a minute rather than hang.
_PSYCOPG_CONNECT_ARGS = {
    "connect_timeout": 10,
    "keepalives": 1,
    "keepalives_idle": 30,
    "keepalives_interval": 10,
    "keepalives_count": 3,
}


def make_engine(url: str) -> Engine:
    connect_args = _PSYCOPG_CONNECT_ARGS if url.startswith("postgresql+psycopg") else {}
    return create_engine(url, pool_recycle=300, connect_args=connect_args)


@contextmanager
def session_scope(engine: Engine) -> Iterator[Session]:
    with Session(engine) as session, session.begin():
        yield session


@contextmanager
def read_scope(engine: Engine) -> Iterator[Session]:
    """A session for requests that only read. Each statement commits by itself, which saves the round trips
    of BEGIN and COMMIT. Under READ COMMITTED, Postgres's default, every statement sees the latest committed
    rows either way. For anything that writes, locks or must happen as a whole, use session_scope."""
    with Session(engine.execution_options(isolation_level="AUTOCOMMIT")) as session:
        yield session
