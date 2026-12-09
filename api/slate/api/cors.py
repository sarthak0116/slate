from starlette.middleware.cors import CORSMiddleware
from starlette.types import ASGIApp, Receive, Scope, Send

from slate.settings import Settings


class SettingsCors:
    """CORS for Settings.cors_origins, built on the first request that carries an Origin header.

    Settings are created lazily (see get_settings), so the app can start without an environment.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.inner: ASGIApp | None = None

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        has_origin = scope["type"] in ("http", "websocket") and any(
            k == b"origin" for k, _ in scope["headers"]
        )
        if not has_origin:
            await self.app(scope, receive, send)
            return
        if self.inner is None:
            state = scope["app"].state
            if state.settings is None:
                state.settings = Settings()
            self.inner = CORSMiddleware(
                self.app,
                allow_origins=state.settings.cors_origins,
                allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
                allow_headers=["Authorization", "Content-Type"],
                allow_credentials=False,
            )
        await self.inner(scope, receive, send)
