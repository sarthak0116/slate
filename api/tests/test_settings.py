from pathlib import Path
from uuid import uuid4

import pytest

from slate.settings import Settings


def test_cors_origins_from_comma_list(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:3000, https://slate.example")
    settings = Settings(_env_file=None, database_url="postgresql+psycopg:///x", slate_dev_namespace=uuid4())
    assert settings.cors_origins == ["http://localhost:3000", "https://slate.example"]


def test_env_file_extra_keys_ignored(tmp_path: Path) -> None:
    env = tmp_path / ".env"
    env.write_text(
        f"DATABASE_URL=postgresql+psycopg:///x\nSLATE_DEV_NAMESPACE={uuid4()}\n"
        "SUPABASE_ANON_KEY=anon\nGEMINI_MODEL=m\n"
    )
    settings = Settings(_env_file=env)
    assert settings.database_url == "postgresql+psycopg:///x"


@pytest.mark.parametrize("value", ["", "   "])
def test_blank_gemini_model_falls_back_to_default(tmp_path: Path, value: str) -> None:
    env = tmp_path / ".env"
    env.write_text(
        f"DATABASE_URL=postgresql+psycopg:///x\nSLATE_DEV_NAMESPACE={uuid4()}\nGEMINI_MODEL={value}\n"
    )
    assert Settings(_env_file=env).gemini_model == "gemini-3.8-flash"


def test_gemini_model_is_kept_when_set(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GEMINI_MODEL", "gemini-custom")
    settings = Settings(_env_file=None, database_url="postgresql+psycopg:///x", slate_dev_namespace=uuid4())
    assert settings.gemini_model == "gemini-custom"
