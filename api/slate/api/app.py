from fastapi import FastAPI
from fastapi.middleware.gzip import GZipMiddleware

from slate.api.cors import SettingsCors
from slate.api.errors import install_error_handlers
from slate.api.limits import BodyLimitMiddleware
from slate.api.no_store import NoStoreMiddleware
from slate.api.routes import drafts, health, interview, jobs, me, resumes, roadmap, targets
from slate.settings import Settings


def create_app(settings: Settings | None = None) -> FastAPI:
    app = FastAPI(title="Slate API")
    # Settings, engine and JWKS client are created on first use, so the app can start without a database.
    app.state.settings = settings
    app.state.engine = None
    app.state.jwks = None
    install_error_handlers(app)

    # The role list is about 270 KB of JSON and shrinks sevenfold. Level 4 costs about 1.5 ms for it.
    app.add_middleware(GZipMiddleware, compresslevel=4)
    app.add_middleware(NoStoreMiddleware)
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
