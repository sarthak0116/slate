import threading
import time
import uuid
from collections.abc import Iterator
from typing import Any

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from slate.api.app import create_app
from slate.api.auth import Principal, require_account
from slate.settings import Settings

NS = uuid.UUID("6f1c9a52-8d7e-4b3a-9c2f-1e5d7a9b3c41")
# Nobody here has been welcomed yet.
NEW = {"welcomed": False, "name": None, "goal": None, "smile": None}
SUPABASE_URL = "https://proj.supabase.co"


@pytest.fixture(autouse=True)
def clean_users(engine: Engine) -> Iterator[None]:
    yield
    with engine.begin() as connection:
        connection.execute(text("delete from users"))


def make_settings(url: str, **overrides: Any) -> Settings:
    values: dict[str, Any] = {
        "database_url": url,
        "slate_dev_auth": True,
        "slate_dev_namespace": NS,
    }
    values.update(overrides)
    return Settings(_env_file=None, **values)


def make_client(settings: Settings, jwks: Any = None) -> TestClient:
    app: FastAPI = create_app(settings)
    if jwks is not None:
        app.state.jwks = jwks

    @app.get("/v1/test/account")
    def account_only(principal: Principal = Depends(require_account)) -> dict[str, str]:
        return {"id": str(principal.id)}

    return TestClient(app)


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def dev_client(migrated_url: str) -> TestClient:
    return make_client(make_settings(migrated_url))


def test_no_header(dev_client: TestClient) -> None:
    r = dev_client.get("/v1/me")
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "unauthorized"


@pytest.mark.parametrize(
    "header", ["Bearer", "Bearer ", "Basic abc", "dev:x@example.com", "Bearer dev:", "Bearer dev-guest:"]
)
def test_malformed(dev_client: TestClient, header: str) -> None:
    r = dev_client.get("/v1/me", headers={"Authorization": header})
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "unauthorized"


def test_dev_token(dev_client: TestClient) -> None:
    r = dev_client.get("/v1/me", headers=bearer("dev:asha@example.com"))
    assert r.status_code == 200
    assert r.json() == {
        "id": str(uuid.uuid5(NS, "asha@example.com")),
        "email": "asha@example.com",
        "isAnonymous": False,
        **NEW,
    }


def test_dev_guest(dev_client: TestClient) -> None:
    r = dev_client.get("/v1/me", headers=bearer("dev-guest:7"))
    assert r.status_code == 200
    assert r.json() == {"id": str(uuid.uuid5(NS, "guest:7")), "email": None, "isAnonymous": True, **NEW}


def test_dev_refused_when_supabase_set(migrated_url: str) -> None:
    client = make_client(make_settings(migrated_url, supabase_url=SUPABASE_URL), jwks=FakeJwks(None))
    r = client.get("/v1/me", headers=bearer("dev:asha@example.com"))
    assert r.status_code == 401


def test_dev_refused_when_flag_off(migrated_url: str) -> None:
    client = make_client(make_settings(migrated_url, slate_dev_auth=False))
    r = client.get("/v1/me", headers=bearer("dev:asha@example.com"))
    assert r.status_code == 401


class FakeJwks:
    def __init__(self, key: Any, error: Exception | None = None) -> None:
        self.key = key
        self.error = error

    def signing_key(self, token: str) -> Any:
        if self.error is not None:
            raise self.error
        return self.key


@pytest.fixture(scope="module")
def rsa_key() -> rsa.RSAPrivateKey:
    return rsa.generate_private_key(public_exponent=65537, key_size=2048)


def sign(key: rsa.RSAPrivateKey, **overrides: Any) -> str:
    claims: dict[str, Any] = {
        "sub": str(uuid.uuid4()),
        "email": "asha@example.com",
        "is_anonymous": False,
        "iss": f"{SUPABASE_URL}/auth/v1",
        "aud": "authenticated",
        "exp": int(time.time()) + 300,
    }
    claims.update(overrides)
    return jwt.encode(claims, key, algorithm="RS256")


def jwt_client(url: str, jwks: Any) -> TestClient:
    return make_client(make_settings(url, slate_dev_auth=False, supabase_url=SUPABASE_URL), jwks=jwks)


def test_jwt_valid(migrated_url: str, rsa_key: rsa.RSAPrivateKey) -> None:
    sub = str(uuid.uuid4())
    client = jwt_client(migrated_url, FakeJwks(rsa_key.public_key()))
    r = client.get("/v1/me", headers=bearer(sign(rsa_key, sub=sub)))
    assert r.status_code == 200
    assert r.json() == {"id": sub, "email": "asha@example.com", "isAnonymous": False, **NEW}


def test_jwt_issued_slightly_in_the_future(migrated_url: str, rsa_key: rsa.RSAPrivateKey) -> None:
    # A few seconds of clock skew between Supabase and the API must not fail a brand-new token.
    client = jwt_client(migrated_url, FakeJwks(rsa_key.public_key()))
    r = client.get("/v1/me", headers=bearer(sign(rsa_key, iat=int(time.time()) + 5)))
    assert r.status_code == 200


@pytest.mark.parametrize(
    "overrides",
    [
        {"exp": int(time.time()) - 30},
        {"aud": "someone-else"},
        {"iss": "https://other.supabase.co/auth/v1"},
        {"sub": "not-a-uuid"},
    ],
    ids=["expired", "wrong_aud", "wrong_iss", "bad_sub"],
)
def test_jwt_rejected_claims(
    migrated_url: str, rsa_key: rsa.RSAPrivateKey, overrides: dict[str, Any]
) -> None:
    client = jwt_client(migrated_url, FakeJwks(rsa_key.public_key()))
    r = client.get("/v1/me", headers=bearer(sign(rsa_key, **overrides)))
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "unauthorized"


def test_jwt_unknown_key(migrated_url: str, rsa_key: rsa.RSAPrivateKey) -> None:
    other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    client = jwt_client(migrated_url, FakeJwks(other.public_key()))
    r = client.get("/v1/me", headers=bearer(sign(rsa_key)))
    assert r.status_code == 401


def test_jwt_kid_not_in_jwks(migrated_url: str, rsa_key: rsa.RSAPrivateKey) -> None:
    client = jwt_client(
        migrated_url, FakeJwks(None, error=jwt.PyJWKClientError("Unable to find a signing key"))
    )
    r = client.get("/v1/me", headers=bearer(sign(rsa_key)))
    assert r.status_code == 401


def test_jwks_down(migrated_url: str, rsa_key: rsa.RSAPrivateKey) -> None:
    client = jwt_client(migrated_url, FakeJwks(None, error=jwt.PyJWKClientConnectionError("down")))
    r = client.get("/v1/me", headers=bearer(sign(rsa_key)))
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "auth_unavailable"


def test_upsert_once_concurrent(dev_client: TestClient, engine: Engine) -> None:
    barrier = threading.Barrier(2)
    statuses: list[int] = []

    def call() -> None:
        barrier.wait()
        statuses.append(dev_client.get("/v1/me", headers=bearer("dev:new@example.com")).status_code)

    threads = [threading.Thread(target=call) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    assert statuses == [200, 200]
    with engine.connect() as connection:
        rows = connection.execute(text("select id, last_seen_at from users")).all()
    assert len(rows) == 1
    assert rows[0].id == uuid.uuid5(NS, "new@example.com")
    assert rows[0].last_seen_at is not None


def test_guest_blocked(dev_client: TestClient) -> None:
    r = dev_client.get("/v1/test/account", headers=bearer("dev-guest:1"))
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "account_required"
    r = dev_client.get("/v1/test/account", headers=bearer("dev:a@example.com"))
    assert r.status_code == 200
