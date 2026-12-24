from typing import Annotated, Any

from fastapi import APIRouter, Depends

from api.auth.dependencies import get_current_user
from api.auth.jwks import AuthenticatedUser
from api.db.session import AuthenticatedDb
from api.schemas.errors import ErrorResponse
from api.schemas.profile import (
    DEFAULT_AVATAR_STYLE,
    MeResponse,
    ProfileResponse,
    ProfileUpsertRequest,
    build_dicebear_avatar_url,
    generate_avatar_seed,
)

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
SELECT
    display_name,
    locale,
    timezone,
    unit_system,
    avatar_url,
    theme_mode,
    dark_theme,
    light_theme,
    created_at,
    updated_at,
    weekly_workout_target,
    daily_step_target
FROM app.profiles
WHERE id = %s
"""

_UPSERT_PROFILE_SQL = """
INSERT INTO app.profiles (
    id,
    display_name,
    locale,
    timezone,
    unit_system,
    avatar_url,
    theme_mode,
    dark_theme,
    light_theme,
    weekly_workout_target,
    daily_step_target
)
VALUES (
    %s,
    %s,
    COALESCE(%s, 'en'),
    COALESCE(%s, 'UTC'),
    COALESCE(%s, 'metric'),
    %s,
    COALESCE(%s, 'system'),
    COALESCE(%s, 'umbra'),
    COALESCE(%s, 'aphelion'),
    COALESCE(%s, 4),
    COALESCE(%s, 8000)
)
ON CONFLICT (id) DO UPDATE SET
    display_name = EXCLUDED.display_name,
    locale = COALESCE(%s, app.profiles.locale),
    timezone = COALESCE(%s, app.profiles.timezone),
    unit_system = COALESCE(%s, app.profiles.unit_system),
    avatar_url = COALESCE(%s, app.profiles.avatar_url),
    theme_mode = COALESCE(%s, app.profiles.theme_mode),
    dark_theme = COALESCE(%s, app.profiles.dark_theme),
    light_theme = COALESCE(%s, app.profiles.light_theme),
    weekly_workout_target = COALESCE(%s, app.profiles.weekly_workout_target),
    daily_step_target = COALESCE(%s, app.profiles.daily_step_target)
RETURNING
    display_name,
    locale,
    timezone,
    unit_system,
    avatar_url,
    theme_mode,
    dark_theme,
    light_theme,
    created_at,
    updated_at,
    weekly_workout_target,
    daily_step_target
"""


def _row_to_profile(row: tuple[Any, ...]) -> ProfileResponse:
    return ProfileResponse(
        display_name=row[0],
        locale=row[1],
        timezone=row[2],
        unit_system=row[3],
        avatar_url=row[4],
        theme_mode=row[5],
        dark_theme=row[6],
        light_theme=row[7],
        created_at=row[8],
        updated_at=row[9],
        weekly_workout_target=row[10],
        daily_step_target=row[11],
    )


@router.get(
    "/me",
    response_model=MeResponse,
    operation_id="getMe",
)
async def get_me(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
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
    db: AuthenticatedDb,
) -> MeResponse:
    # Always mint a per-user seeded avatar for INSERT so ON CONFLICT evaluates a valid candidate row,
    # while passing payload.avatar_url (possibly None) to DO UPDATE COALESCE to preserve existing avatars.
    insert_avatar_url = (
        payload.avatar_url
        if payload.avatar_url is not None
        else build_dicebear_avatar_url(DEFAULT_AVATAR_STYLE, generate_avatar_seed())
    )
    params = (
        user.user_id,
        payload.display_name,
        payload.locale,
        payload.timezone,
        payload.unit_system,
        insert_avatar_url,
        payload.theme_mode,
        payload.dark_theme,
        payload.light_theme,
        payload.weekly_workout_target,
        payload.daily_step_target,
        payload.locale,
        payload.timezone,
        payload.unit_system,
        payload.avatar_url,
        payload.theme_mode,
        payload.dark_theme,
        payload.light_theme,
        payload.weekly_workout_target,
        payload.daily_step_target,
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
