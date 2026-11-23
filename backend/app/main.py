"""FastAPI application: /api routes, error envelope, observability, and the built frontend (if present)."""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app import __version__
from app.api import comments, health, observability, prs
from app.observability.middleware import ObservabilityMiddleware
from app.providers import ProviderError

FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"


def create_app() -> FastAPI:
    app = FastAPI(
        title="md-pr-commenter API",
        version=__version__,
        description="Comment on the rendered Markdown files of a GitHub pull request.",
    )
    app.add_middleware(ObservabilityMiddleware)

    @app.exception_handler(ProviderError)
    async def provider_error(_: Request, exc: ProviderError) -> JSONResponse:
        # Standard error envelope for every API error.
        return JSONResponse(status_code=exc.status, content={"error": {"code": exc.code, "message": exc.message}})

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        # Same envelope for invalid requests; the message names the first problem (never echoes the request body).
        first = exc.errors()[0] if exc.errors() else {}
        loc = list(first.get("loc", ()))
        where = ".".join(str(p) for p in (loc[1:] if loc[:1] == ["body"] else loc))
        msg = str(first.get("msg", "Invalid request.")).removeprefix("Value error, ")
        message = f"{where}: {msg}" if where else msg
        return JSONResponse(status_code=422, content={"error": {"code": "invalid_request", "message": message}})

    app.include_router(health.router)
    app.include_router(observability.router)
    app.include_router(prs.router)
    app.include_router(comments.router)

    if FRONTEND_DIST.is_dir():  # production-style single port: scripts\build.ps1
        app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")
    return app


app = create_app()
