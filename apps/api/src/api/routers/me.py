from typing import Annotated, Any

from fastapi import APIRouter, Depends
from psycopg import AsyncConnection

from api.auth.dependencies import get_current_user
from api.auth.jwks import AuthenticatedUser
from api.db.session import get_authenticated_db
from api.schemas.errors import ErrorResponse
from api.schemas.profile import MeResponse, ProfileResponse, ProfileUpsertRequest

router = APIRouter(
    prefix="/v1",
    tags=["me"],
    responses={
        401: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
)

_SELECT_PROFILE_SQL = """
SELECT display_name, locale, timezone, unit_system, created_at, updated_at
FROM app.profiles
WHERE id = %s
"""

_UPSERT_PROFILE_SQL = """
INSERT INTO app.profiles (id, display_name, locale, timezone, unit_system)
VALUES (%s, %s, COALESCE(%s, 'en'), COALESCE(%s, 'UTC'), COALESCE(%s, 'metric'))
ON CONFLICT (id) DO UPDATE SET
    display_name = EXCLUDED.display_name,
    locale = COALESCE(%s, app.profiles.locale),
    timezone = COALESCE(%s, app.profiles.timezone),
    unit_system = COALESCE(%s, app.profiles.unit_system)
RETURNING display_name, locale, timezone, unit_system, created_at, updated_at
"""


def _row_to_profile(row: tuple[Any, ...]) -> ProfileResponse:
    return ProfileResponse(
        display_name=row[0],
        locale=row[1],
        timezone=row[2],
        unit_system=row[3],
        created_at=row[4],
        updated_at=row[5],
    )


@router.get(
    "/me",
    response_model=MeResponse,
    operation_id="getMe",
)
async def get_me(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncConnection[Any], Depends(get_authenticated_db)],
) -> MeResponse:
    async with db.cursor() as cur:
        await cur.execute(_SELECT_PROFILE_SQL, (user.user_id,))
        row = await cur.fetchone()

    if row is None:
        return MeResponse(
            user_id=user.user_id,
            profile=None,
            onboarding_state="needs_profile",
        )

    return MeResponse(
        user_id=user.user_id,
        profile=_row_to_profile(row),
        onboarding_state="completed",
    )


@router.put(
    "/me/profile",
    response_model=MeResponse,
    operation_id="upsertMyProfile",
)
async def upsert_my_profile(
    payload: ProfileUpsertRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncConnection[Any], Depends(get_authenticated_db)],
) -> MeResponse:
    params = (
        user.user_id,
        payload.display_name,
        payload.locale,
        payload.timezone,
        payload.unit_system,
        payload.locale,
        payload.timezone,
        payload.unit_system,
    )
    async with db.cursor() as cur:
        await cur.execute(_UPSERT_PROFILE_SQL, params)
        row = await cur.fetchone()

    if row is None:
        raise RuntimeError("Profile upsert did not return a row.")

    return MeResponse(
        user_id=user.user_id,
        profile=_row_to_profile(row),
        onboarding_state="completed",
    )
