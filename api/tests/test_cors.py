import uuid

import httpx2
from fastapi.testclient import TestClient

from slate.api.app import create_app
from slate.settings import Settings

ORIGIN = "http://localhost:3000"


def preflight(origin: str) -> httpx2.Response:
    settings = Settings(
        _env_file=None,
        database_url="postgresql+psycopg://u:p@127.0.0.1:1/x",
        slate_dev_auth=True,
        slate_dev_namespace=uuid.UUID("6f1c9a52-8d7e-4b3a-9c2f-1e5d7a9b3c41"),
        cors_origins=[ORIGIN],
    )
    return TestClient(create_app(settings)).options(
        "/v1/me",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization",
        },
    )


def test_allowed_origin_preflight() -> None:
    response = preflight(ORIGIN)
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == ORIGIN
    assert "authorization" in response.headers["access-control-allow-headers"].lower()


def test_other_origin_refused() -> None:
    assert "access-control-allow-origin" not in preflight("http://evil.example").headers


def test_no_credentials() -> None:
    assert "access-control-allow-credentials" not in preflight(ORIGIN).headers
