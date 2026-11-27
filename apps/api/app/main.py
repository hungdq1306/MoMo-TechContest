"""Diem khoi chay chinh cua FastAPI backend va static SPA fallback cho Can Mua."""

from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse

from app.config import get_settings
from app.errors import (
    ApiException,
    BodySizeLimitMiddleware,
    RequestIdMiddleware,
    register_exception_handlers,
)
from app.routes import analyze, health, simulate, what_if
from app.schemas.common import ApiError, ApiErrorCode

API_V1_PREFIX = "/api/v1"


def create_app() -> FastAPI:
    """Khoi tao ung dung FastAPI voi contract v0.1, error envelope va SPA fallback an toan."""
    settings = get_settings()

    app = FastAPI(
        title="Can Mua API",
        version=settings.app_version,
        description=(
            "Backend stateless va hop dong API v0.1 cho tro ly quyet dinh mua sam Can Mua."
        ),
        docs_url="/api/docs",
        redoc_url="/api/redoc",
        openapi_url="/api/openapi.json",
    )

    app.add_middleware(RequestIdMiddleware)
    app.add_middleware(BodySizeLimitMiddleware)
    register_exception_handlers(app)

    # Dang ky cac route API truoc moi handler static/SPA
    app.include_router(health.router, prefix=API_V1_PREFIX)
    app.include_router(analyze.router, prefix=API_V1_PREFIX)
    app.include_router(simulate.router, prefix=API_V1_PREFIX)
    app.include_router(what_if.router, prefix=API_V1_PREFIX)

    @app.api_route(
        "/api/{full_path:path}",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"],
        include_in_schema=False,
    )
    async def api_not_found(request: Request, full_path: str) -> ApiError:
        """Dam bao moi duong dan /api/* khong ton tai tra ApiError 404 NOT_FOUND."""
        raise ApiException(
            status_code=404,
            code=ApiErrorCode.NOT_FOUND,
            message=f"Duong dan API '/api/{full_path}' khong ton tai.",
            retryable=False,
        )

    static_dir = settings.resolve_static_dir()
    if static_dir is not None:
        _mount_spa_static(app, static_dir)

    return app


def _mount_spa_static(app: FastAPI, static_dir: Path) -> None:
    """Phuc vu tai nguyen tinh va SPA fallback chi cho cac route ngoai /api/*."""
    static_root = static_dir.resolve()
    index_file = static_root / "index.html"

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa(full_path: str):
        if full_path.startswith("api/") or full_path == "api":
            raise ApiException(
                status_code=404,
                code=ApiErrorCode.NOT_FOUND,
                message=f"Duong dan API '/{full_path}' khong ton tai.",
                retryable=False,
            )

        if full_path:
            candidate = (static_root / full_path).resolve()
            if candidate.is_relative_to(static_root) and candidate.is_file():
                return FileResponse(candidate)

        return FileResponse(index_file, media_type="text/html")


app = create_app()
