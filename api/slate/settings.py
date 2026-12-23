from pathlib import Path
from typing import Annotated
from uuid import UUID

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_GEMINI_MODEL = "gemini-3.8-flash"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=REPO_ROOT / ".env", extra="ignore")

    database_url: str
    slate_dev_auth: bool = False
    slate_dev_namespace: UUID
    supabase_url: str | None = None
    supabase_jwks_url: str | None = None
    supabase_audience: str = "authenticated"
    cors_origins: Annotated[list[str], NoDecode] = []
    gemini_api_key: SecretStr | None = None
    gemini_model: str = DEFAULT_GEMINI_MODEL
    # Resume extraction is a small task: the lite model answers in seconds where the full one queues.
    gemini_resume_model: str = "gemini-3.5-flash-lite"
    # Chalk's natural voices, as "Name:voice ID, Name:voice ID"; the first is used until another is picked.
    # Without both a key and a voice, the browser's own voice reads.
    elevenlabs_api_key: SecretStr | None = None
    elevenlabs_voices: str = ""
    elevenlabs_model: str = "eleven_v3"
    # Adzuna India job search, read only by the refresh job. Without them Adzuna is skipped.
    adzuna_app_id: str | None = None
    adzuna_app_key: SecretStr | None = None

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_origins(cls, value: object) -> object:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @field_validator("gemini_model", mode="before")
    @classmethod
    def _default_blank_model(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return DEFAULT_GEMINI_MODEL
        return value
