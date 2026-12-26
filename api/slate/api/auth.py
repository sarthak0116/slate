import threading
import time
import uuid
from dataclasses import dataclass
from typing import Any, Protocol

import jwt
from fastapi import Depends, Request
from sqlalchemy import Engine, func
from sqlalchemy.dialects.postgresql import insert

from slate.api.errors import ApiError
from slate.db.engine import make_engine, session_scope
from slate.db.models import User
from slate.llm.client import LLMClient, make_llm_client
from slate.settings import Settings
from slate.speech import Speaker, make_speaker


@dataclass(frozen=True)
class Principal:
    id: uuid.UUID
    email: str | None
    is_anonymous: bool


RECENT_USERS_SECONDS = 300.0
RECENT_USERS_MAX = 10_000


class RecentUsers:
    """Who this process upserted lately, so a burst of requests writes the users row once.

    Keyed by the whole principal: a guest who adds an email or becomes an account is written again.
    """

    def __init__(self) -> None:
        self._at: dict[Principal, float] = {}
        self._lock = threading.Lock()

    def seen(self, principal: Principal, now: float) -> bool:
        with self._lock:
            at = self._at.get(principal)
        return at is not None and now - at < RECENT_USERS_SECONDS

    def record(self, principal: Principal, now: float) -> None:
        with self._lock:
            if len(self._at) >= RECENT_USERS_MAX:
                self._at.clear()
            self._at[principal] = now

    def __len__(self) -> int:
        return len(self._at)


class JwksSource(Protocol):
    def signing_key(self, token: str) -> Any: ...


class PyJwksSource:
    def __init__(self, url: str) -> None:
        self._client = jwt.PyJWKClient(url)

    def signing_key(self, token: str) -> Any:
        return self._client.get_signing_key_from_jwt(token).key


def _unauthorized() -> ApiError:
    return ApiError(401, "unauthorized", "Sign in to continue.")


def _verify_dev_token(token: str, settings: Settings) -> Principal:
    if not settings.slate_dev_auth or settings.supabase_url:
        raise _unauthorized()
    if token.startswith("dev-guest:"):
        n = token.removeprefix("dev-guest:").strip()
        if not n:
            raise _unauthorized()
        return Principal(uuid.uuid5(settings.slate_dev_namespace, f"guest:{n}"), None, True)
    email = token.removeprefix("dev:").strip()
    if not email:
        raise _unauthorized()
    return Principal(uuid.uuid5(settings.slate_dev_namespace, email), email, False)


def verify_token(token: str, settings: Settings, jwks: JwksSource | None) -> Principal:
    if token.startswith(("dev:", "dev-guest:")):
        return _verify_dev_token(token, settings)
    if not settings.supabase_url or jwks is None:
        raise _unauthorized()
    try:
        key = jwks.signing_key(token)
        claims = jwt.decode(
            token,
            key,
            algorithms=["RS256", "ES256"],
            audience=settings.supabase_audience,
            leeway=10,  # seconds of clock skew between Supabase and this API
            issuer=f"{settings.supabase_url.rstrip('/')}/auth/v1",
            options={"require": ["exp", "sub", "aud", "iss"]},
        )
        user_id = uuid.UUID(str(claims["sub"]))
    except jwt.PyJWKClientConnectionError:
        raise ApiError(503, "auth_unavailable", "Sign-in is unavailable right now. Try again soon.") from None
    except (jwt.PyJWTError, ValueError):
        raise _unauthorized() from None
    email = claims.get("email") or None
    return Principal(user_id, email if isinstance(email, str) else None, claims.get("is_anonymous") is True)


# The dependencies below that only hand over an object are async, so FastAPI calls them directly. It runs
# each plain one in a worker thread, and the hop there and back costs more than the work.
async def get_settings(request: Request) -> Settings:
    state = request.app.state
    if state.settings is None:
        state.settings = Settings()
    settings: Settings = state.settings
    return settings


async def get_engine(request: Request, settings: Settings = Depends(get_settings)) -> Engine:
    state = request.app.state
    if state.engine is None:
        state.engine = make_engine(settings.database_url)
    engine: Engine = state.engine
    return engine


async def get_llm(settings: Settings = Depends(get_settings)) -> LLMClient | None:
    """None without a key. Tests override this dependency with a FakeLLM."""
    return make_llm_client(settings)


async def get_resume_llm(settings: Settings = Depends(get_settings)) -> LLMClient | None:
    """The model for resume extraction, kept apart from drafting's so each can be swapped alone."""
    return make_llm_client(settings, settings.gemini_resume_model)


async def get_follow_up_llm(settings: Settings = Depends(get_settings)) -> LLMClient | None:
    """The model for the next interview question. The person is waiting, so the rules soon take over."""
    return make_llm_client(settings, settings.gemini_resume_model, timeout=6)


async def get_speaker(settings: Settings = Depends(get_settings)) -> Speaker | None:
    """None when Chalk has no natural voice. Tests override this dependency with a FakeSpeaker."""
    return make_speaker(settings)


async def get_jwks(request: Request, settings: Settings = Depends(get_settings)) -> JwksSource | None:
    state = request.app.state
    if state.jwks is None and settings.supabase_url:
        url = (
            settings.supabase_jwks_url or f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
        )
        state.jwks = PyJwksSource(url)
    jwks: JwksSource | None = state.jwks
    return jwks


def current_user(
    request: Request,
    settings: Settings = Depends(get_settings),
    engine: Engine = Depends(get_engine),
    jwks: JwksSource | None = Depends(get_jwks),
) -> Principal:
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    token = token.strip()
    if scheme.lower() != "bearer" or not token:
        raise _unauthorized()
    principal = verify_token(token, settings, jwks)
    recent = _recent_users(request)
    now = time.monotonic()
    if recent.seen(principal, now):
        return principal
    statement = insert(User).values(
        id=principal.id, email=principal.email, is_anonymous=principal.is_anonymous
    )
    statement = statement.on_conflict_do_update(
        index_elements=[User.id],
        set_={
            "last_seen_at": func.now(),
            "email": func.coalesce(statement.excluded.email, User.email),
            "is_anonymous": statement.excluded.is_anonymous,
        },
    )
    with session_scope(engine) as session:
        session.execute(statement)
    recent.record(principal, now)
    return principal


def _recent_users(request: Request) -> RecentUsers:
    state = request.app.state
    recent: RecentUsers | None = getattr(state, "recent_users", None)
    if recent is None:
        recent = state.recent_users = RecentUsers()
    return recent


async def require_account(principal: Principal = Depends(current_user)) -> Principal:
    if principal.is_anonymous:
        raise ApiError(403, "account_required", "Create an account to use this.")
    return principal
