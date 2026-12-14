from collections.abc import Awaitable, Callable

from fastapi import FastAPI, Request, Response

from slate.api.cors import SettingsCors
from slate.api.errors import install_error_handlers
from slate.api.limits import BodyLimitMiddleware
from slate.api.routes import drafts, health, interview, jobs, me, resumes, roadmap, targets
from slate.settings import Settings


def create_app(settings: Settings | None = None) -> FastAPI:
    app = FastAPI(title="Slate API")
    # Settings, engine and JWKS client are created on first use, so the app can start without a database.
    app.state.settings = settings
    app.state.engine = None
    app.state.jwks = None
    install_error_handlers(app)

    @app.middleware("http")
    async def no_store(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        response = await call_next(request)
        if request.url.path.startswith("/v1"):
            response.headers["Cache-Control"] = "no-store"
        return response

    app.add_middleware(BodyLimitMiddleware)
    app.add_middleware(SettingsCors)
    app.include_router(health.router, prefix="/v1")
    app.include_router(me.router, prefix="/v1")
    app.include_router(resumes.router, prefix="/v1")
    app.include_router(jobs.router, prefix="/v1")
    app.include_router(roadmap.router, prefix="/v1")
    app.include_router(targets.router, prefix="/v1")
    app.include_router(drafts.router, prefix="/v1")
    app.include_router(interview.router, prefix="/v1")
    return app
