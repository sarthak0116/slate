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
