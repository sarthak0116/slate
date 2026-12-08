from alembic import command
from sqlalchemy import Engine, text

from tests.conftest import alembic_config


def users_columns(engine: Engine) -> dict[str, tuple[str, str]]:
    with engine.connect() as connection:
        rows = connection.execute(
            text(
                "select column_name, data_type, is_nullable from information_schema.columns "
                "where table_schema = 'public' and table_name = 'users'"
            )
        )
        return {name: (data_type, nullable) for name, data_type, nullable in rows}


def test_upgrade_creates_users(engine: Engine) -> None:
    assert users_columns(engine) == {
        "id": ("uuid", "NO"),
        "email": ("text", "YES"),
        "is_anonymous": ("boolean", "NO"),
        "created_at": ("timestamp with time zone", "NO"),
        "last_seen_at": ("timestamp with time zone", "NO"),
    }


def test_users_hidden_from_other_roles(engine: Engine) -> None:
    # Supabase's REST API reaches public tables as the anon and authenticated roles.
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            connection.execute(text("create role rest_client_test"))
            connection.execute(text("grant select, insert on users to rest_client_test"))
            connection.execute(text("insert into users (id, is_anonymous) values (gen_random_uuid(), true)"))
            connection.execute(text("set local role rest_client_test"))
            assert connection.execute(text("select count(*) from users")).scalar_one() == 0
        finally:
            transaction.rollback()


def test_downgrade_then_upgrade(engine: Engine, migrated_url: str) -> None:
    config = alembic_config(migrated_url)
    command.downgrade(config, "base")
    assert users_columns(engine) == {}
    command.upgrade(config, "head")
    command.downgrade(config, "base")
    assert users_columns(engine) == {}
    command.upgrade(config, "head")
    assert "id" in users_columns(engine)
