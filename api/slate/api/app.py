from collections.abc import Awaitable, Callable

from fastapi import FastAPI, Request, Response

from slate.api.errors import install_error_handlers
from slate.api.limits import BodyLimitMiddleware
from slate.api.routes import health


def create_app() -> FastAPI:
    app = FastAPI(title="Slate API")
    install_error_handlers(app)

    @app.middleware("http")
    async def no_store(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        response = await call_next(request)
        if request.url.path.startswith("/v1"):
            response.headers["Cache-Control"] = "no-store"
        return response

    app.add_middleware(BodyLimitMiddleware)
    app.include_router(health.router, prefix="/v1")
    return app
