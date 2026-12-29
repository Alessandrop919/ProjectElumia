"""Private body-data endpoints (US-0042)."""

import logging
from datetime import UTC, datetime
from decimal import Decimal
from typing import Annotated, Any
from zoneinfo import ZoneInfo

import psycopg
from fastapi import APIRouter, Depends, Response, status

from api.auth.dependencies import get_current_user
from api.auth.jwks import AuthenticatedUser
from api.db.session import AuthenticatedDb
from api.schemas.body import (
    EMPTY_BODY_DATA_RESPONSE,
    BodyDataResponse,
    BodyDataWriteRequest,
)
from api.schemas.errors import ApiError, ErrorResponse
from api.services.timezones import resolve_valid_timezone

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/v1/me",
    tags=["me"],
    responses={
        401: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
)

_SELECT_PROFILE_TIMEZONE_SQL = """
SELECT timezone
FROM app.profiles
WHERE id = %s
"""

_SELECT_BODY_DATA_SQL = """
SELECT
    weight_kg,
    height_cm,
    birth_year,
    sex,
    activity_level,
    goal,
    updated_at
FROM app.body_data
WHERE user_id = %s
"""

_UPSERT_BODY_DATA_SQL = """
INSERT INTO app.body_data (
    user_id,
    weight_kg,
    height_cm,
    birth_year,
    sex,
    activity_level,
    goal
)
VALUES (%s, %s, %s, %s, %s, %s, %s)
ON CONFLICT (user_id) DO UPDATE SET
    weight_kg = EXCLUDED.weight_kg,
    height_cm = EXCLUDED.height_cm,
    birth_year = EXCLUDED.birth_year,
    sex = EXCLUDED.sex,
    activity_level = EXCLUDED.activity_level,
    goal = EXCLUDED.goal
RETURNING
    weight_kg,
    height_cm,
    birth_year,
    sex,
    activity_level,
    goal,
    updated_at
"""

_DELETE_BODY_DATA_SQL = """
DELETE FROM app.body_data
WHERE user_id = %s
"""


def _utc_now() -> datetime:
    """Current UTC instant (module-level so tests can pin the clock)."""
    return datetime.now(UTC)


def _to_decimal(value: float | None) -> Decimal | None:
    return Decimal(str(value)) if value is not None else None


def _row_to_body_data(row: tuple[Any, ...]) -> BodyDataResponse:
    return BodyDataResponse(
        weight_kg=float(row[0]) if row[0] is not None else None,
        height_cm=float(row[1]) if row[1] is not None else None,
        birth_year=row[2],
        sex=row[3],
        activity_level=row[4],
        goal=row[5],
        updated_at=row[6],
    )


def _internal_db_error(exc: psycopg.Error, operation: str) -> ApiError:
    # Driver messages can quote failing row values; log only PostgreSQL SQLSTATE.
    logger.error("Body data %s failed (sqlstate=%s)", operation, exc.sqlstate)
    return ApiError(
        status_code=500,
        code="internal_error",
        message="An unexpected internal error occurred.",
    )


@router.get(
    "/body",
    response_model=BodyDataResponse,
    operation_id="getMyBodyData",
)
async def get_my_body_data(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> BodyDataResponse:
    try:
        async with db.cursor() as cur:
            await cur.execute(_SELECT_BODY_DATA_SQL, (user.user_id,))
            row = await cur.fetchone()
    except psycopg.Error as exc:
        raise _internal_db_error(exc, "read") from None

    if row is None:
        return EMPTY_BODY_DATA_RESPONSE

    return _row_to_body_data(row)


@router.put(
    "/body",
    response_model=BodyDataResponse,
    operation_id="upsertMyBodyData",
)
async def upsert_my_body_data(
    payload: BodyDataWriteRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> BodyDataResponse:
    try:
        async with db.cursor() as cur:
            if payload.is_empty():
                await cur.execute(_DELETE_BODY_DATA_SQL, (user.user_id,))
                return EMPTY_BODY_DATA_RESPONSE

            if payload.birth_year is not None:
                await cur.execute(_SELECT_PROFILE_TIMEZONE_SQL, (user.user_id,))
                tz_row = await cur.fetchone()
                tz = resolve_valid_timezone(tz_row[0] if tz_row is not None else None)
                current_year = _utc_now().astimezone(ZoneInfo(tz)).year
                if payload.birth_year > current_year:
                    raise ApiError(
                        status_code=422,
                        code="validation_error",
                        message="Request validation failed.",
                        details=[
                            {
                                "loc": ["body", "birth_year"],
                                "type": "less_than_equal",
                                "msg": "birth_year must not be in the future.",
                            }
                        ],
                    )

            params = (
                user.user_id,
                _to_decimal(payload.weight_kg),
                _to_decimal(payload.height_cm),
                payload.birth_year,
                payload.sex,
                payload.activity_level,
                payload.goal,
            )
            await cur.execute(_UPSERT_BODY_DATA_SQL, params)
            row = await cur.fetchone()
    except psycopg.Error as exc:
        raise _internal_db_error(exc, "write") from None

    if row is None:
        raise RuntimeError("Body data upsert did not return a row.")

    return _row_to_body_data(row)


@router.delete(
    "/body",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    operation_id="deleteMyBodyData",
)
async def delete_my_body_data(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> Response:
    try:
        async with db.cursor() as cur:
            await cur.execute(_DELETE_BODY_DATA_SQL, (user.user_id,))
    except psycopg.Error as exc:
        raise _internal_db_error(exc, "delete") from None

    return Response(status_code=status.HTTP_204_NO_CONTENT)
