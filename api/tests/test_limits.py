import asyncio
import json
from collections.abc import Iterator
from typing import Any

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from slate.api.app import create_app
from slate.api.limits import BodyLimitMiddleware
from slate.domain.resume import MAX_PDF_BYTES

Message = dict[str, Any]


def make_app() -> FastAPI:
    app = create_app()

    @app.post("/v1/test/echo")
    async def echo(request: Request) -> dict[str, int]:
        return {"size": len(await request.body())}

    return app


client = TestClient(make_app())


async def read_body_app(scope: Message, receive: Any, send: Any) -> None:
    body = await Request(scope, receive).body()
    await send({"type": "http.response.start", "status": 200, "headers": []})
    await send({"type": "http.response.body", "body": str(len(body)).encode()})


def call(app: Any, headers: list[tuple[bytes, bytes]], receive: Any) -> list[Message]:
    sent: list[Message] = []

    async def send(message: Message) -> None:
        sent.append(message)

    scope = {"type": "http", "method": "POST", "path": "/v1/x", "headers": headers}
    asyncio.run(app(scope, receive, send))
    return sent


def status_and_body(sent: list[Message]) -> tuple[int, Any]:
    body = b"".join(m.get("body", b"") for m in sent if m["type"] == "http.response.body")
    return sent[0]["status"], json.loads(body)


def test_json_over_limit_by_header() -> None:
    called = False

    async def inner(scope: Message, receive: Any, send: Any) -> None:
        nonlocal called
        called = True

    async def receive() -> Message:
        raise AssertionError("body must not be read")

    headers = [(b"content-type", b"application/json"), (b"content-length", b"2000001")]
    status, body = status_and_body(call(BodyLimitMiddleware(inner), headers, receive))
    assert status == 413
    assert body["error"]["code"] == "body_too_large"
    assert not called


def test_json_over_limit_chunked() -> None:
    def chunks() -> Iterator[bytes]:
        for _ in range(3):
            yield b"x" * 1_000_000

    r = client.post("/v1/test/echo", content=chunks(), headers={"content-type": "application/json"})
    assert r.status_code == 413
    assert r.json()["error"]["code"] == "body_too_large"


def test_multipart_allows_4mb() -> None:
    r = client.post("/v1/test/echo", files={"file": ("resume.pdf", b"x" * 4_000_000)})
    assert r.status_code == 200
    assert r.json()["size"] > 4_000_000


def test_multipart_allows_largest_resume_pdf() -> None:
    # The resume module accepts up to MAX_PDF_BYTES; multipart framing must not push that over the cap.
    r = client.post("/v1/test/echo", files={"file": ("resume.pdf", b"x" * MAX_PDF_BYTES)})
    assert r.status_code == 200
    assert r.json()["size"] > MAX_PDF_BYTES


def test_multipart_over_limit_by_header() -> None:
    async def receive() -> Message:
        raise AssertionError("body must not be read")

    headers = [(b"content-type", b"multipart/form-data; boundary=x"), (b"content-length", b"5500001")]
    status, body = status_and_body(call(BodyLimitMiddleware(read_body_app), headers, receive))
    assert status == 413
    assert body["error"]["code"] == "body_too_large"


def test_slow_body() -> None:
    async def receive() -> Message:
        await asyncio.sleep(0.5)
        return {"type": "http.request", "body": b"{}", "more_body": False}

    app = BodyLimitMiddleware(read_body_app, read_deadline_s=0.2)
    status, body = status_and_body(call(app, [(b"content-type", b"application/json")], receive))
    assert status == 408
    assert body["error"]["code"] == "request_timeout"
