from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel

from slate.api.app import create_app
from slate.api.errors import ApiError


class Body(BaseModel):
    name: str


def make_app() -> FastAPI:
    app = create_app()

    @app.post("/v1/test/validate")
    def validate(body: Body) -> dict[str, str]:
        return {"name": body.name}

    @app.get("/v1/test/boom")
    def boom() -> None:
        raise RuntimeError("secret detail")

    @app.get("/v1/test/api-error")
    def api_error() -> None:
        raise ApiError(409, "conflict_x", "Msg.")

    return app


client = TestClient(make_app(), raise_server_exceptions=False)


def test_health_ok() -> None:
    r = client.get("/v1/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}
    assert r.headers["cache-control"] == "no-store"


def test_unknown_route() -> None:
    r = client.get("/v1/nope")
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "not_found"
    assert r.headers["cache-control"] == "no-store"


def test_wrong_method() -> None:
    r = client.post("/v1/health")
    assert r.status_code == 405
    assert r.json()["error"]["code"] == "method_not_allowed"


def test_validation_error() -> None:
    r = client.post("/v1/test/validate", json={})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_request"


def test_unhandled_error() -> None:
    r = client.get("/v1/test/boom")
    assert r.status_code == 500
    assert r.json()["error"]["code"] == "internal_error"
    assert "RuntimeError" not in r.text
    assert "secret detail" not in r.text
    assert r.headers["cache-control"] == "no-store"


def test_api_error() -> None:
    r = client.get("/v1/test/api-error")
    assert r.status_code == 409
    assert r.json() == {"error": {"code": "conflict_x", "message": "Msg."}}
