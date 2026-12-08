import asyncio
from typing import Any

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from slate.api.errors import error_body


class _BodyRejected(Exception):
    pass


class BodyLimitMiddleware:
    """Caps request bodies (by Content-Length first, then by counting) and the time spent reading them."""

    def __init__(
        self,
        app: ASGIApp,
        json_max: int = 2_000_000,
        multipart_max: int = 5_000_000,
        read_deadline_s: float = 20.0,
    ) -> None:
        self.app = app
        self.json_max = json_max
        self.multipart_max = multipart_max
        self.read_deadline_s = read_deadline_s

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = dict(scope["headers"])
        content_type = headers.get(b"content-type", b"").decode("latin-1").lower()
        limit = self.multipart_max if content_type.startswith("multipart/form-data") else self.json_max

        content_length = headers.get(b"content-length", b"")
        if content_length.isdigit() and int(content_length) > limit:
            await _reject(scope, receive, send, 413, "body_too_large", "The request body is too large.")
            return

        loop = asyncio.get_running_loop()
        deadline = loop.time() + self.read_deadline_s
        received = 0
        body_done = False
        rejection: tuple[int, str, str] | None = None
        started = False

        async def limited_receive() -> Message:
            nonlocal received, body_done, rejection
            if body_done:
                return await receive()
            try:
                message = await asyncio.wait_for(receive(), max(deadline - loop.time(), 0))
            except TimeoutError:
                rejection = (408, "request_timeout", "The request body took too long to arrive.")
                raise _BodyRejected from None
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > limit:
                    rejection = (413, "body_too_large", "The request body is too large.")
                    raise _BodyRejected
                body_done = not message.get("more_body", False)
            return message

        async def guarded_send(message: Message) -> None:
            nonlocal started
            if rejection is not None and not started:
                return
            if message["type"] == "http.response.start":
                started = True
            await send(message)

        try:
            await self.app(scope, limited_receive, guarded_send)
        except Exception:
            # Our own rejection may come back wrapped (an ExceptionGroup, or FastAPI's 400 for a bad body).
            if rejection is None or started:
                raise
        if rejection is not None and not started:
            await _reject(scope, receive, send, *rejection)


async def _reject(scope: Scope, receive: Receive, send: Send, status: int, code: str, message: str) -> None:
    headers: dict[str, Any] = {"Cache-Control": "no-store", "Connection": "close"}
    await JSONResponse(error_body(code, message), status_code=status, headers=headers)(scope, receive, send)
