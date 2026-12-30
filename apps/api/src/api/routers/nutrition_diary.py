"""Nutrition diary router: daily targets, Home daily summary and 4-slot diary CRUD.

"Today" always resolves in the user's validated `app.profiles.timezone` ("UTC" fallback),
never in server-local time. Diary writes persist immutable per 100g snapshots inline
(ADR-0004) and refresh `app.food_library` post-commit via BackgroundTasks (ADR-0005).
"""

import logging
from collections import defaultdict
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Annotated, Any
from uuid import UUID
from zoneinfo import ZoneInfo

import psycopg
from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    Query,
    Request,
    Response,
    status,
)
from psycopg import AsyncConnection

from api.auth.dependencies import get_current_user
from api.auth.jwks import AuthenticatedUser
from api.db.session import AuthenticatedDb
from api.schemas.errors import ApiError, ConflictError, ErrorResponse, NotFoundError
from api.schemas.nutrition import (
    MEAL_SLOTS,
    CreateNutritionDiaryEntryRequest,
    DiaryCustomFoodItemInput,
    NutritionContribution,
    NutritionDailySummaryResponse,
    NutritionDate,
    NutritionDiaryDayResponse,
    NutritionDiaryEntryResponse,
    NutritionMealSlotResponse,
    NutritionTargetsEnvelopeResponse,
    NutritionTargetsResponse,
    NutritionTargetsSuggestionResponse,
    NutritionTargetsWriteRequest,
    SuggestedNutritionTargets,
    UpdateNutritionDiaryEntryRequest,
    compute_entry_totals,
    sum_nutrition_totals,
)
from api.services.energy import suggest_daily_targets
from api.services.food_catalog import record_used_off_foods, schedule_library_refresh
from api.services.timezones import resolve_valid_timezone

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/v1/nutrition",
    tags=["nutrition-diary"],
    responses={
        401: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
)

MAX_DIARY_ENTRIES_PER_DAY = 100

_TARGETS_COLUMNS = """
    calories_kcal,
    protein_g,
    carbs_g,
    fat_g,
    created_at,
    updated_at
"""

_SELECT_TARGETS_SQL = f"""
SELECT {_TARGETS_COLUMNS}
FROM app.nutrition_targets
WHERE user_id = %s
"""

_UPSERT_TARGETS_SQL = f"""
INSERT INTO app.nutrition_targets (user_id, calories_kcal, protein_g, carbs_g, fat_g)
VALUES (%s, %s, %s, %s, %s)
ON CONFLICT (user_id) DO UPDATE
SET
    calories_kcal = EXCLUDED.calories_kcal,
    protein_g = EXCLUDED.protein_g,
    carbs_g = EXCLUDED.carbs_g,
    fat_g = EXCLUDED.fat_g
RETURNING {_TARGETS_COLUMNS}
"""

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
    goal
FROM app.body_data
WHERE user_id = %s
"""

_ENTRY_COLUMNS = """
    id,
    entry_date,
    meal_slot,
    source_type,
    custom_food_id,
    off_code,
    food_name,
    brand,
    barcode,
    calories_kcal_100g,
    protein_g_100g,
    carbs_g_100g,
    fat_g_100g,
    quantity_g,
    created_at,
    updated_at
"""

# A scalar subquery is a left join that RETURNING also accepts. Custom foods have a NULL
# off_code, so they never match a library row.
_ENTRY_RESPONSE_COLUMNS = f"""
    {_ENTRY_COLUMNS},
    (
        SELECT l.image_url
        FROM app.food_library AS l
        WHERE l.off_code = nutrition_diary_entries.off_code
    ) AS image_url
"""

_SELECT_DAY_ENTRIES_SQL = f"""
SELECT {_ENTRY_RESPONSE_COLUMNS}
FROM app.nutrition_diary_entries
WHERE entry_date = %s
ORDER BY created_at ASC, id ASC
"""

_LOCK_USER_DAY_ENTRIES_SQL = """
SELECT pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
        'app.nutrition_diary_entries:' || %s::text || ':' || %s::date::text, 0
    )
)
"""

_COUNT_DAY_ENTRIES_SQL = """
SELECT COUNT(*)
FROM app.nutrition_diary_entries
WHERE entry_date = %s
"""

_SELECT_CUSTOM_FOOD_SNAPSHOT_SQL = """
SELECT
    name,
    brand,
    barcode,
    calories_kcal_100g,
    protein_g_100g,
    carbs_g_100g,
    fat_g_100g
FROM app.custom_foods
WHERE id = %s
FOR KEY SHARE
"""

_INSERT_ENTRY_SQL = f"""
INSERT INTO app.nutrition_diary_entries (
    user_id,
    entry_date,
    meal_slot,
    source_type,
    custom_food_id,
    off_code,
    food_name,
    brand,
    barcode,
    calories_kcal_100g,
    protein_g_100g,
    carbs_g_100g,
    fat_g_100g,
    quantity_g
)
VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
RETURNING {_ENTRY_RESPONSE_COLUMNS}
"""

_UPDATE_ENTRY_SQL = f"""
UPDATE app.nutrition_diary_entries
SET
    quantity_g = COALESCE(%s::numeric, quantity_g),
    meal_slot = COALESCE(%s::text, meal_slot)
WHERE id = %s
RETURNING {_ENTRY_RESPONSE_COLUMNS}
"""

_DELETE_ENTRY_SQL = """
DELETE FROM app.nutrition_diary_entries
WHERE id = %s
RETURNING id
"""

DiaryDateParam = Annotated[NutritionDate | None, Query(alias="date")]


# ------------------------------------------------------------------------------ helpers


def _utc_now() -> datetime:
    """Current UTC instant (module-level so tests can pin the clock)."""
    return datetime.now(UTC)


async def _resolve_today(conn: AsyncConnection[Any], user_id: UUID) -> tuple[str, date]:
    async with conn.cursor() as cur:
        await cur.execute(_SELECT_PROFILE_TIMEZONE_SQL, (user_id,))
        row = await cur.fetchone()
    tz = resolve_valid_timezone(row[0] if row is not None else None)
    return tz, _utc_now().astimezone(ZoneInfo(tz)).date()


def _to_decimal(value: float | Decimal) -> Decimal:
    return value if isinstance(value, Decimal) else Decimal(str(value))


def _row_to_targets(row: tuple[Any, ...]) -> NutritionTargetsResponse:
    return NutritionTargetsResponse(
        calories_kcal=int(row[0]),
        protein_g=float(row[1]),
        carbs_g=float(row[2]),
        fat_g=float(row[3]),
        created_at=row[4],
        updated_at=row[5],
    )


async def _fetch_targets(
    conn: AsyncConnection[Any], user_id: UUID
) -> NutritionTargetsResponse | None:
    async with conn.cursor() as cur:
        await cur.execute(_SELECT_TARGETS_SQL, (user_id,))
        row = await cur.fetchone()
    return _row_to_targets(row) if row is not None else None


def _row_contribution(row: tuple[Any, ...]) -> NutritionContribution:
    return compute_entry_totals(
        quantity_g=row[13],
        calories_kcal_100g=row[9],
        protein_g_100g=row[10],
        carbs_g_100g=row[11],
        fat_g_100g=row[12],
    )


def _row_to_entry(row: tuple[Any, ...]) -> NutritionDiaryEntryResponse:
    return NutritionDiaryEntryResponse(
        id=row[0],
        entry_date=row[1],
        meal_slot=row[2],
        source_type=row[3],
        custom_food_id=row[4],
        off_code=row[5],
        food_name=row[6],
        brand=row[7],
        barcode=row[8],
        calories_kcal_100g=float(row[9]),
        protein_g_100g=float(row[10]),
        carbs_g_100g=float(row[11]),
        fat_g_100g=float(row[12]),
        quantity_g=float(row[13]),
        consumed=sum_nutrition_totals([_row_contribution(row)]),
        created_at=row[14],
        updated_at=row[15],
        image_url=row[16],
    )


async def _fetch_day_rows(
    conn: AsyncConnection[Any], entry_date: date
) -> list[tuple[Any, ...]]:
    async with conn.cursor() as cur:
        await cur.execute(_SELECT_DAY_ENTRIES_SQL, (entry_date,))
        return list(await cur.fetchall())


def _build_slots(rows: list[tuple[Any, ...]]) -> list[NutritionMealSlotResponse]:
    """Group rows into all 4 canonical slots, keeping empty slots."""
    by_slot: dict[str, list[tuple[Any, ...]]] = defaultdict(list)
    for row in rows:
        by_slot[row[2]].append(row)
    slots: list[NutritionMealSlotResponse] = []
    for slot in MEAL_SLOTS:
        slot_rows = by_slot.get(slot, [])
        slots.append(
            NutritionMealSlotResponse(
                meal_slot=slot,
                subtotal=sum_nutrition_totals(_row_contribution(r) for r in slot_rows),
                entries=[_row_to_entry(r) for r in slot_rows],
            )
        )
    return slots


def _missing_custom_food_error() -> ApiError:
    return ApiError(
        status_code=422,
        code="validation_error",
        message="The referenced custom food does not exist or is not accessible.",
        details=[
            {
                "loc": ["body", "item", "custom_food_id"],
                "msg": "Custom food was not found or is not accessible.",
                "type": "value_error",
            }
        ],
    )


# -------------------------------------------------------------------------------- targets


@router.get(
    "/targets",
    response_model=NutritionTargetsEnvelopeResponse,
    operation_id="getNutritionTargets",
)
async def get_nutrition_targets(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> NutritionTargetsEnvelopeResponse:
    targets = await _fetch_targets(db, user.user_id)
    return NutritionTargetsEnvelopeResponse(
        configured=targets is not None, targets=targets
    )


@router.get(
    "/targets/suggestion",
    response_model=NutritionTargetsSuggestionResponse,
    operation_id="getNutritionTargetsSuggestion",
)
async def get_nutrition_targets_suggestion(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> NutritionTargetsSuggestionResponse:
    try:
        _, today = await _resolve_today(db, user.user_id)
        async with db.cursor() as cur:
            await cur.execute(_SELECT_BODY_DATA_SQL, (user.user_id,))
            body_row = await cur.fetchone()
    except psycopg.Error as exc:
        # Driver messages can quote failing row values; log only PostgreSQL SQLSTATE.
        logger.error(
            "Nutrition targets suggestion read failed (sqlstate=%s)", exc.sqlstate
        )
        raise ApiError(
            status_code=500,
            code="internal_error",
            message="An unexpected internal error occurred.",
        ) from None

    weight_kg, height_cm, birth_year, sex, activity_level, goal = (
        body_row if body_row is not None else (None, None, None, None, None, None)
    )
    result = suggest_daily_targets(
        weight_kg=weight_kg,
        height_cm=height_cm,
        birth_year=birth_year,
        sex=sex,
        activity_level=activity_level,
        goal=goal,
        current_year=today.year,
    )
    suggestion = (
        SuggestedNutritionTargets(
            calories_kcal=result.suggestion.calories_kcal,
            protein_g=float(result.suggestion.protein_g),
            carbs_g=float(result.suggestion.carbs_g),
            fat_g=float(result.suggestion.fat_g),
            bmr_kcal=result.suggestion.bmr_kcal,
            tdee_kcal=result.suggestion.tdee_kcal,
            activity_level=result.suggestion.activity_level,
            activity_multiplier=float(result.suggestion.activity_multiplier),
            goal=result.suggestion.goal,
            goal_delta_kcal=result.suggestion.goal_delta_kcal,
            protein_pct=result.suggestion.protein_pct,
            carbs_pct=result.suggestion.carbs_pct,
            fat_pct=result.suggestion.fat_pct,
            sex_averaged=result.suggestion.sex_averaged,
            calorie_floor_applied=result.suggestion.calorie_floor_applied,
            calorie_floor_kcal=result.suggestion.calorie_floor_kcal,
        )
        if result.suggestion is not None
        else None
    )
    return NutritionTargetsSuggestionResponse(
        status=result.status,
        missing_fields=list(result.missing_fields),
        suggestion=suggestion,
    )


@router.put(
    "/targets",
    response_model=NutritionTargetsResponse,
    operation_id="upsertNutritionTargets",
)
async def upsert_nutrition_targets(
    payload: NutritionTargetsWriteRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> NutritionTargetsResponse:
    async with db.cursor() as cur:
        await cur.execute(
            _UPSERT_TARGETS_SQL,
            (
                user.user_id,
                payload.calories_kcal,
                _to_decimal(payload.protein_g),
                _to_decimal(payload.carbs_g),
                _to_decimal(payload.fat_g),
            ),
        )
        row = await cur.fetchone()

    if row is None:
        raise RuntimeError("Nutrition targets upsert did not return a row.")
    return _row_to_targets(row)


# ------------------------------------------------------------------- summary & diary day


@router.get(
    "/summary",
    response_model=NutritionDailySummaryResponse,
    operation_id="getNutritionDailySummary",
)
async def get_nutrition_daily_summary(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> NutritionDailySummaryResponse:
    tz, today = await _resolve_today(db, user.user_id)
    targets = await _fetch_targets(db, user.user_id)
    rows = await _fetch_day_rows(db, today)
    return NutritionDailySummaryResponse(
        timezone=tz,
        date=today,
        targets_configured=targets is not None,
        targets=targets,
        consumed=sum_nutrition_totals(_row_contribution(r) for r in rows),
        entry_count=len(rows),
    )


@router.get(
    "/diary",
    response_model=NutritionDiaryDayResponse,
    operation_id="getNutritionDiaryDay",
)
async def get_nutrition_diary_day(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
    entry_date: DiaryDateParam = None,
) -> NutritionDiaryDayResponse:
    tz, today = await _resolve_today(db, user.user_id)
    day = entry_date if entry_date is not None else today
    targets = await _fetch_targets(db, user.user_id)
    rows = await _fetch_day_rows(db, day)
    return NutritionDiaryDayResponse(
        timezone=tz,
        today_date=today,
        date=day,
        targets_configured=targets is not None,
        targets=targets,
        consumed=sum_nutrition_totals(_row_contribution(r) for r in rows),
        slots=_build_slots(rows),
    )


# ------------------------------------------------------------------------- diary entries


@router.post(
    "/diary/entries",
    response_model=NutritionDiaryEntryResponse,
    status_code=status.HTTP_201_CREATED,
    operation_id="createNutritionDiaryEntry",
    responses={409: {"model": ErrorResponse}},
)
async def create_nutrition_diary_entry(
    payload: CreateNutritionDiaryEntryRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> NutritionDiaryEntryResponse:
    item = payload.item
    async with db.cursor() as cur:
        await cur.execute(
            _LOCK_USER_DAY_ENTRIES_SQL, (user.user_id, payload.entry_date)
        )
        await cur.execute(_COUNT_DAY_ENTRIES_SQL, (payload.entry_date,))
        count_row = await cur.fetchone()
        if count_row is not None and int(count_row[0]) >= MAX_DIARY_ENTRIES_PER_DAY:
            raise ConflictError(
                f"Maximum of {MAX_DIARY_ENTRIES_PER_DAY} diary entries per day reached."
            )

        if isinstance(item, DiaryCustomFoodItemInput):
            await cur.execute(_SELECT_CUSTOM_FOOD_SNAPSHOT_SQL, (item.custom_food_id,))
            food_row = await cur.fetchone()
            if food_row is None:
                raise _missing_custom_food_error()
            off_codes: tuple[str, ...] = ()
            source: tuple[Any, ...] = (
                "custom",
                item.custom_food_id,
                None,
                *food_row,
            )
        else:
            snapshot = item.snapshot
            off_codes = (item.off_code,)
            source = (
                "open_food_facts",
                None,
                item.off_code,
                snapshot.food_name,
                snapshot.brand,
                snapshot.barcode,
                _to_decimal(snapshot.calories_kcal_100g),
                _to_decimal(snapshot.protein_g_100g),
                _to_decimal(snapshot.carbs_g_100g),
                _to_decimal(snapshot.fat_g_100g),
            )

        await cur.execute(
            _INSERT_ENTRY_SQL,
            (
                user.user_id,
                payload.entry_date,
                payload.meal_slot,
                *source,
                _to_decimal(item.quantity_g),
            ),
        )
        row = await cur.fetchone()

    if row is None:
        raise RuntimeError("Diary entry insert did not return a row.")

    barcodes_to_refresh = await record_used_off_foods(db, user.user_id, off_codes)
    schedule_library_refresh(background_tasks, request, user, barcodes_to_refresh)
    return _row_to_entry(row)


@router.put(
    "/diary/entries/{entry_id}",
    response_model=NutritionDiaryEntryResponse,
    operation_id="updateNutritionDiaryEntry",
    responses={404: {"model": ErrorResponse}},
)
async def update_nutrition_diary_entry(
    entry_id: UUID,
    payload: UpdateNutritionDiaryEntryRequest,
    _user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> NutritionDiaryEntryResponse:
    quantity = (
        _to_decimal(payload.quantity_g) if payload.quantity_g is not None else None
    )
    async with db.cursor() as cur:
        await cur.execute(_UPDATE_ENTRY_SQL, (quantity, payload.meal_slot, entry_id))
        row = await cur.fetchone()

    if row is None:
        raise NotFoundError("Diary entry not found.")
    return _row_to_entry(row)


@router.delete(
    "/diary/entries/{entry_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteNutritionDiaryEntry",
    responses={404: {"model": ErrorResponse}},
)
async def delete_nutrition_diary_entry(
    entry_id: UUID,
    _user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> Response:
    async with db.cursor() as cur:
        await cur.execute(_DELETE_ENTRY_SQL, (entry_id,))
        deleted_row = await cur.fetchone()

    if deleted_row is None:
        raise NotFoundError("Diary entry not found.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
