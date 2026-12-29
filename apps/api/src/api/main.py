import logging
from collections.abc import AsyncIterator, Mapping, Sequence
from contextlib import asynccontextmanager
from typing import Any

import psycopg
from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from psycopg_pool import AsyncConnectionPool

from api.auth.jwks import JWKSClient
from api.config import CorsSettings, OffSettings, Settings
from api.db.session import create_db_pool
from api.routers.activity_history import router as activity_history_router
from api.routers.body import router as body_router
from api.routers.exercise_insights import router as exercise_insights_router
from api.routers.exercises import router as exercises_router
from api.routers.health import ARCHIVE_CHUNK_REQUEST_COMPONENTS
from api.routers.health import router as health_router
from api.routers.me import router as me_router
from api.routers.nutrition_diary import router as nutrition_diary_router
from api.routers.nutrition_foods import router as nutrition_foods_router
from api.routers.nutrition_library import router as nutrition_library_router
from api.routers.observatory import router as observatory_router
from api.routers.saved_meals import router as saved_meals_router
from api.routers.workout_templates import router as workout_templates_router
from api.routers.workouts import router as workouts_router
from api.schemas.errors import ApiError, ErrorDetail, ErrorResponse
from api.services.open_food_facts import OpenFoodFactsClient

logger = logging.getLogger(__name__)

_REDACTED_HEADERS = frozenset({"authorization", "cookie", "proxy-authorization"})


def _scrub_headers(headers: Mapping[str, str]) -> dict[str, str]:
    """Return a log-safe copy of request headers with credentials redacted."""
    return {
        key: "[REDACTED]" if key.lower() in _REDACTED_HEADERS else value
        for key, value in headers.items()
    }


def _is_body_data_path(path: str) -> bool:
    normalized = path.rstrip("/")
    return normalized == "/v1/me/body" or normalized.startswith("/v1/me/body/")


def _sanitize_body_validation_errors(
    errors: Sequence[Any],
) -> list[dict[str, Any]]:
    """Strip submitted values (`input`, `ctx`, `url`) from /v1/me/body 422 details."""
    sanitized: list[dict[str, Any]] = []
    for err in errors:
        if not isinstance(err, Mapping):
            continue
        item: dict[str, Any] = {}
        if "loc" in err:
            item["loc"] = err["loc"]
        if "type" in err:
            item["type"] = err["type"]
        if "msg" in err:
            item["msg"] = err["msg"]
        sanitized.append(item)
    return sanitized


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Lazily initialize Settings, JWKSClient, AsyncConnectionPool, and OFF client."""
    preinjected_jwks = getattr(app.state, "jwks_client", None) is not None
    preinjected_pool = getattr(app.state, "db_pool", None) is not None

    settings: Settings | None = getattr(app.state, "settings", None)
    if not (preinjected_jwks and preinjected_pool) and settings is None:
        settings = Settings()
        app.state.settings = settings

    created_off: OpenFoodFactsClient | None = None
    if getattr(app.state, "off_client", None) is None:
        # OffSettings has safe defaults for every field, so no env vars are required;
        # built first so an invalid OFF_* env fails before any pool/JWKS is opened.
        created_off = OpenFoodFactsClient.from_settings(OffSettings())
        app.state.off_client = created_off

    created_jwks: JWKSClient | None = None
    if not preinjected_jwks:
        assert settings is not None
        created_jwks = JWKSClient.from_settings(settings)
        app.state.jwks_client = created_jwks

    created_pool: AsyncConnectionPool | None = None
    if not preinjected_pool:
        assert settings is not None
        created_pool = create_db_pool(settings)
        await created_pool.open()
        app.state.db_pool = created_pool

    try:
        yield
    finally:
        if created_off is not None:
            await created_off.aclose()
            delattr(app.state, "off_client")
        if created_pool is not None:
            await created_pool.close()
            delattr(app.state, "db_pool")
        if created_jwks is not None:
            await created_jwks.aclose()
            delattr(app.state, "jwks_client")


def create_app(*, cors_origins: list[str] | None = None) -> FastAPI:
    """Construct the FastAPI ASGI application without requiring full runtime Settings."""
    origins = (
        list(cors_origins) if cors_origins is not None else CorsSettings().cors_origins
    )

    application = FastAPI(title="ProjectElumia API", lifespan=lifespan)

    application.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @application.exception_handler(ApiError)
    async def api_error_handler(_request: Request, exc: ApiError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content=exc.to_response_model().model_dump(mode="json"),
        )

    @application.exception_handler(RequestValidationError)
    async def validation_error_handler(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        raw_errors = exc.errors()
        details: Any = (
            _sanitize_body_validation_errors(raw_errors)
            if _is_body_data_path(request.url.path)
            else raw_errors
        )
        payload = ErrorResponse(
            error=ErrorDetail(
                code="validation_error",
                message="Request validation failed.",
                details=jsonable_encoder(details),
            )
        )
        return JSONResponse(
            status_code=422,
            content=payload.model_dump(mode="json"),
        )

    @application.exception_handler(Exception)
    async def unhandled_exception_handler(
        request: Request, exc: Exception
    ) -> JSONResponse:
        if _is_body_data_path(request.url.path) and isinstance(exc, psycopg.Error):
            logger.error(
                "Unhandled database error during %s %s (sqlstate=%s)",
                request.method,
                request.url.path,
                exc.sqlstate,
            )
        else:
            logger.error(
                "Unhandled exception during %s %s (headers=%s)",
                request.method,
                request.url.path,
                _scrub_headers(request.headers),
                exc_info=(type(exc), exc, exc.__traceback__),
            )
        payload = ErrorResponse(
            error=ErrorDetail(
                code="internal_error",
                message="An unexpected internal error occurred.",
                details=None,
            )
        )
        return JSONResponse(
            status_code=500,
            content=payload.model_dump(mode="json"),
        )

    @application.get("/health")
    def health_check() -> dict[str, str]:
        return {"status": "ok"}

    application.include_router(me_router)
    application.include_router(body_router)
    application.include_router(exercises_router)
    application.include_router(exercise_insights_router)
    application.include_router(workouts_router)
    application.include_router(workout_templates_router)
    application.include_router(health_router)
    application.include_router(activity_history_router)
    application.include_router(nutrition_foods_router)
    application.include_router(nutrition_library_router)
    application.include_router(nutrition_diary_router)
    application.include_router(saved_meals_router)
    application.include_router(observatory_router)

    default_openapi = application.openapi

    def openapi_with_archive_chunk_models() -> dict[str, Any]:
        # The archive chunk body is read raw, so its models are not auto-registered.
        if application.openapi_schema is None:
            schema = default_openapi()
            schemas = schema.setdefault("components", {}).setdefault("schemas", {})
            schemas.update(ARCHIVE_CHUNK_REQUEST_COMPONENTS)
        return application.openapi_schema or {}

    application.openapi = openapi_with_archive_chunk_models  # type: ignore[method-assign]
    return application


app = create_app()
