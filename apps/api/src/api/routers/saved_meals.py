"""Saved Meals router: CRUD, atomic "Save slot as meal" capture and independent-copy apply.

Saved Meal items persist immutable per 100g snapshots inline (ADR-0004). Applying a meal
copies those snapshots into brand-new diary rows, so later edits on either side never
propagate. Custom Food provenance (`custom_food_id`) is checked with `FOR KEY SHARE` and
degrades to `None` when the Custom Food was deleted, never failing the write.
"""

from collections import defaultdict
from decimal import Decimal
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response, status
from psycopg import AsyncCursor
from psycopg import errors as pg_errors

from api.auth.dependencies import get_current_user
from api.auth.jwks import AuthenticatedUser
from api.db.session import AuthenticatedDb
from api.routers.nutrition_diary import (
    _COUNT_DAY_ENTRIES_SQL,
    _LOCK_USER_DAY_ENTRIES_SQL,
    MAX_DIARY_ENTRIES_PER_DAY,
    _build_slots,
    _fetch_day_rows,
    _fetch_targets,
    _resolve_today,
    _row_contribution,
)
from api.schemas.errors import ApiError, ConflictError, ErrorResponse, NotFoundError
from api.schemas.nutrition import (
    MAX_SAVED_MEAL_ITEMS,
    ApplySavedMealRequest,
    CreateSavedMealFromSlotRequest,
    NutritionContribution,
    NutritionDiaryDayResponse,
    SavedMealDetailResponse,
    SavedMealItemInput,
    SavedMealItemResponse,
    SavedMealSummaryResponse,
    SavedMealWriteRequest,
    compute_entry_totals,
    sum_nutrition_totals,
)
from api.services.food_catalog import record_used_off_foods, schedule_library_refresh

router = APIRouter(
    prefix="/v1/nutrition",
    tags=["saved-meals"],
    responses={
        401: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
)

MAX_SAVED_MEALS_PER_USER = 100

# (source_type, custom_food_id, off_code, food_name, brand, barcode,
#  calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g, quantity_g)
_ItemValues = tuple[Any, ...]

_MEAL_COLUMNS = """
    id,
    name,
    created_at,
    updated_at
"""

_ITEM_COLUMNS = """
    id,
    item_order,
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
"""

_LOCK_USER_SAVED_MEALS_SQL = """
SELECT pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('app.saved_meals:' || %s::text, 0)
)
"""

_COUNT_SAVED_MEALS_SQL = """
SELECT COUNT(*)
FROM app.saved_meals
"""

_LIST_SAVED_MEALS_SQL = f"""
SELECT {_MEAL_COLUMNS}
FROM app.saved_meals
ORDER BY updated_at DESC, id DESC
"""

_LIST_ALL_ITEM_TOTALS_SQL = """
SELECT
    saved_meal_id,
    quantity_g,
    calories_kcal_100g,
    protein_g_100g,
    carbs_g_100g,
    fat_g_100g
FROM app.saved_meal_items
"""

_SELECT_SAVED_MEAL_SQL = f"""
SELECT {_MEAL_COLUMNS}
FROM app.saved_meals
WHERE id = %s
"""

_SELECT_MEAL_ITEMS_SQL = f"""
SELECT {_ITEM_COLUMNS}
FROM app.saved_meal_items
WHERE saved_meal_id = %s
ORDER BY item_order ASC
"""

_LOCK_SAVED_MEAL_FOR_UPDATE_SQL = """
SELECT id
FROM app.saved_meals
WHERE id = %s
FOR UPDATE
"""

_LOCK_SAVED_MEAL_FOR_SHARE_SQL = """
SELECT id
FROM app.saved_meals
WHERE id = %s
FOR SHARE
"""

_INSERT_SAVED_MEAL_SQL = """
INSERT INTO app.saved_meals (user_id, name)
VALUES (%s, %s)
RETURNING id
"""

_UPDATE_SAVED_MEAL_NAME_SQL = """
UPDATE app.saved_meals
SET name = %s
WHERE id = %s
"""

_DELETE_SAVED_MEAL_SQL = """
DELETE FROM app.saved_meals
WHERE id = %s
RETURNING id
"""

_DELETE_MEAL_ITEMS_SQL = """
DELETE FROM app.saved_meal_items
WHERE saved_meal_id = %s
"""

_INSERT_MEAL_ITEM_SQL = """
INSERT INTO app.saved_meal_items (
    saved_meal_id,
    user_id,
    item_order,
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
"""

_SELECT_LIVE_CUSTOM_FOOD_SQL = """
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

# Locks the still-existing provenance rows so the composite FK cannot be broken by a
# concurrent Custom Food delete between this check and the INSERT.
_LOCK_EXISTING_CUSTOM_FOODS_SQL = """
SELECT id
FROM app.custom_foods
WHERE id = ANY(%s)
FOR KEY SHARE
"""

_SELECT_SLOT_ENTRIES_SQL = """
SELECT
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
FROM app.nutrition_diary_entries
WHERE entry_date = %s
  AND meal_slot = %s
ORDER BY created_at ASC, id ASC
"""

# All rows of one apply share the transaction's now(); a per-item microsecond offset
# keeps the diary's `created_at ASC, id ASC` order equal to the Saved Meal item order.
_INSERT_DIARY_COPY_SQL = """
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
    quantity_g,
    created_at,
    updated_at
)
VALUES (
    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
    now() + %s::int * interval '1 microsecond',
    now() + %s::int * interval '1 microsecond'
)
"""


# ------------------------------------------------------------------------------ helpers


def _to_decimal(value: float | Decimal) -> Decimal:
    return value if isinstance(value, Decimal) else Decimal(str(value))


def _contribution(
    quantity_g: Any, kcal: Any, protein: Any, carbs: Any, fat: Any
) -> NutritionContribution:
    return compute_entry_totals(
        quantity_g=quantity_g,
        calories_kcal_100g=kcal,
        protein_g_100g=protein,
        carbs_g_100g=carbs,
        fat_g_100g=fat,
    )


def _row_to_item(row: tuple[Any, ...]) -> SavedMealItemResponse:
    return SavedMealItemResponse(
        id=row[0],
        item_order=int(row[1]),
        source_type=row[2],
        custom_food_id=row[3],
        off_code=row[4],
        food_name=row[5],
        brand=row[6],
        barcode=row[7],
        calories_kcal_100g=float(row[8]),
        protein_g_100g=float(row[9]),
        carbs_g_100g=float(row[10]),
        fat_g_100g=float(row[11]),
        quantity_g=float(row[12]),
        totals=sum_nutrition_totals(
            [_contribution(row[12], row[8], row[9], row[10], row[11])]
        ),
    )


def _duplicate_name_error() -> ConflictError:
    return ConflictError("A saved meal with this name already exists.")


def _meal_cap_error() -> ConflictError:
    return ConflictError(f"Maximum of {MAX_SAVED_MEALS_PER_USER} saved meals reached.")


def _missing_item_custom_food_error(index: int) -> ApiError:
    return ApiError(
        status_code=422,
        code="validation_error",
        message="The referenced custom food does not exist or is not accessible.",
        details=[
            {
                "loc": ["body", "items", index, "custom_food_id"],
                "msg": "Custom food was not found or is not accessible.",
                "type": "value_error",
            }
        ],
    )


def _slot_size_error(count: int) -> ApiError:
    if count == 0:
        message = "The selected meal slot has no entries to save."
    else:
        message = (
            f"A saved meal can contain at most {MAX_SAVED_MEAL_ITEMS} items; "
            f"the selected meal slot has {count} entries."
        )
    return ApiError(
        status_code=422,
        code="validation_error",
        message=message,
        details=[{"loc": ["body", "meal_slot"], "msg": message, "type": "value_error"}],
    )


async def _enforce_meal_cap(cur: AsyncCursor[Any], user_id: UUID) -> None:
    # Count in a separate statement after the lock so READ COMMITTED observes a
    # concurrent creation that committed while this request was waiting.
    await cur.execute(_LOCK_USER_SAVED_MEALS_SQL, (user_id,))
    await cur.execute(_COUNT_SAVED_MEALS_SQL)
    count_row = await cur.fetchone()
    if count_row is not None and int(count_row[0]) >= MAX_SAVED_MEALS_PER_USER:
        raise _meal_cap_error()


async def _existing_custom_food_ids(
    cur: AsyncCursor[Any], candidate_ids: set[UUID]
) -> set[UUID]:
    """Lock (`FOR KEY SHARE`) and return the subset of Custom Foods that still exist."""
    if not candidate_ids:
        return set()
    await cur.execute(_LOCK_EXISTING_CUSTOM_FOODS_SQL, (sorted(candidate_ids),))
    return {row[0] for row in await cur.fetchall()}


def _degrade_missing_provenance(
    values: list[_ItemValues], existing_ids: set[UUID]
) -> list[_ItemValues]:
    return [
        (v[0], v[1] if v[1] in existing_ids else None, *v[2:])
        if v[1] is not None
        else v
        for v in values
    ]


def _off_codes_from_items(values: list[_ItemValues]) -> list[str]:
    return [
        v[2]
        for v in values
        if v[0] == "open_food_facts" and isinstance(v[2], str)
    ]


async def _resolve_item_inputs(
    cur: AsyncCursor[Any], items: list[SavedMealItemInput]
) -> list[_ItemValues]:
    """Resolve the three SavedMealItemInput cases into persisted snapshot values."""
    resolved: list[_ItemValues] = []
    preserved_ids: set[UUID] = set()
    for index, item in enumerate(items):
        quantity = _to_decimal(item.quantity_g)
        snapshot = item.snapshot
        if item.source_type == "custom" and snapshot is None:
            # Case 1: new custom food picked live -> snapshot its authoritative row.
            await cur.execute(_SELECT_LIVE_CUSTOM_FOOD_SQL, (item.custom_food_id,))
            food_row = await cur.fetchone()
            if food_row is None:
                raise _missing_item_custom_food_error(index)
            resolved.append(("custom", item.custom_food_id, None, *food_row, quantity))
            continue
        if snapshot is None:  # pragma: no cover - guarded by SavedMealItemInput
            raise RuntimeError("Saved meal item snapshot is required.")
        if item.source_type == "custom" and item.custom_food_id is not None:
            # Case 2: preserved custom snapshot; provenance is kept only if it exists.
            preserved_ids.add(item.custom_food_id)
        resolved.append(
            (
                item.source_type,
                item.custom_food_id,
                item.off_code,
                snapshot.food_name,
                snapshot.brand,
                snapshot.barcode,
                _to_decimal(snapshot.calories_kcal_100g),
                _to_decimal(snapshot.protein_g_100g),
                _to_decimal(snapshot.carbs_g_100g),
                _to_decimal(snapshot.fat_g_100g),
                quantity,
            )
        )
    existing = await _existing_custom_food_ids(cur, preserved_ids)
    live_ids = {
        item.custom_food_id
        for item in items
        if item.source_type == "custom" and item.snapshot is None
    }
    return _degrade_missing_provenance(resolved, existing | live_ids)


async def _insert_meal_items(
    cur: AsyncCursor[Any], meal_id: UUID, user_id: UUID, values: list[_ItemValues]
) -> None:
    for order, item in enumerate(values):
        await cur.execute(_INSERT_MEAL_ITEM_SQL, (meal_id, user_id, order, *item))


async def _insert_new_meal(
    cur: AsyncCursor[Any], user_id: UUID, name: str, values: list[_ItemValues]
) -> UUID:
    try:
        await cur.execute(_INSERT_SAVED_MEAL_SQL, (user_id, name))
        inserted = await cur.fetchone()
    except pg_errors.UniqueViolation as exc:
        raise _duplicate_name_error() from exc
    if inserted is None:
        raise RuntimeError("Saved meal insert did not return an id.")
    meal_id: UUID = inserted[0]
    await _insert_meal_items(cur, meal_id, user_id, values)
    return meal_id


async def _build_meal_detail(
    cur: AsyncCursor[Any], meal_id: UUID
) -> SavedMealDetailResponse:
    await cur.execute(_SELECT_SAVED_MEAL_SQL, (meal_id,))
    meal_row = await cur.fetchone()
    if meal_row is None:
        raise NotFoundError("Saved meal not found.")
    await cur.execute(_SELECT_MEAL_ITEMS_SQL, (meal_id,))
    item_rows = await cur.fetchall()
    return SavedMealDetailResponse(
        id=meal_row[0],
        name=meal_row[1],
        item_count=len(item_rows),
        totals=sum_nutrition_totals(
            _contribution(r[12], r[8], r[9], r[10], r[11]) for r in item_rows
        ),
        items=[_row_to_item(r) for r in item_rows],
        created_at=meal_row[2],
        updated_at=meal_row[3],
    )


# ---------------------------------------------------------------------------- endpoints


@router.get(
    "/saved-meals",
    response_model=list[SavedMealSummaryResponse],
    operation_id="listSavedMeals",
)
async def list_saved_meals(
    _user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> list[SavedMealSummaryResponse]:
    async with db.cursor() as cur:
        await cur.execute(_LIST_SAVED_MEALS_SQL)
        meal_rows = await cur.fetchall()
        await cur.execute(_LIST_ALL_ITEM_TOTALS_SQL)
        item_rows = await cur.fetchall()

    contributions: dict[UUID, list[NutritionContribution]] = defaultdict(list)
    for row in item_rows:
        contributions[row[0]].append(_contribution(*row[1:6]))
    return [
        SavedMealSummaryResponse(
            id=row[0],
            name=row[1],
            item_count=len(contributions.get(row[0], [])),
            totals=sum_nutrition_totals(contributions.get(row[0], [])),
            created_at=row[2],
            updated_at=row[3],
        )
        for row in meal_rows
    ]


@router.post(
    "/saved-meals",
    response_model=SavedMealDetailResponse,
    status_code=status.HTTP_201_CREATED,
    operation_id="createSavedMeal",
    responses={409: {"model": ErrorResponse}},
)
async def create_saved_meal(
    payload: SavedMealWriteRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> SavedMealDetailResponse:
    async with db.cursor() as cur:
        await _enforce_meal_cap(cur, user.user_id)
        values = await _resolve_item_inputs(cur, payload.items)
        meal_id = await _insert_new_meal(cur, user.user_id, payload.name, values)
        detail = await _build_meal_detail(cur, meal_id)

    barcodes_to_refresh = await record_used_off_foods(
        db, user.user_id, _off_codes_from_items(values)
    )
    schedule_library_refresh(background_tasks, request, user, barcodes_to_refresh)
    return detail


@router.post(
    "/saved-meals/from-slot",
    response_model=SavedMealDetailResponse,
    status_code=status.HTTP_201_CREATED,
    operation_id="createSavedMealFromSlot",
    responses={409: {"model": ErrorResponse}},
)
async def create_saved_meal_from_slot(
    payload: CreateSavedMealFromSlotRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> SavedMealDetailResponse:
    async with db.cursor() as cur:
        await _enforce_meal_cap(cur, user.user_id)
        await cur.execute(
            _SELECT_SLOT_ENTRIES_SQL, (payload.entry_date, payload.meal_slot)
        )
        entry_rows = await cur.fetchall()
        if not 1 <= len(entry_rows) <= MAX_SAVED_MEAL_ITEMS:
            raise _slot_size_error(len(entry_rows))

        values: list[_ItemValues] = [tuple(row) for row in entry_rows]
        existing = await _existing_custom_food_ids(
            cur, {v[1] for v in values if v[1] is not None}
        )
        values = _degrade_missing_provenance(values, existing)
        meal_id = await _insert_new_meal(cur, user.user_id, payload.name, values)
        detail = await _build_meal_detail(cur, meal_id)

    barcodes_to_refresh = await record_used_off_foods(
        db, user.user_id, _off_codes_from_items(values)
    )
    schedule_library_refresh(background_tasks, request, user, barcodes_to_refresh)
    return detail


@router.get(
    "/saved-meals/{meal_id}",
    response_model=SavedMealDetailResponse,
    operation_id="getSavedMeal",
    responses={404: {"model": ErrorResponse}},
)
async def get_saved_meal(
    meal_id: UUID,
    _user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> SavedMealDetailResponse:
    async with db.cursor() as cur:
        return await _build_meal_detail(cur, meal_id)


@router.put(
    "/saved-meals/{meal_id}",
    response_model=SavedMealDetailResponse,
    operation_id="updateSavedMeal",
    responses={404: {"model": ErrorResponse}, 409: {"model": ErrorResponse}},
)
async def update_saved_meal(
    meal_id: UUID,
    payload: SavedMealWriteRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> SavedMealDetailResponse:
    async with db.cursor() as cur:
        await cur.execute(_LOCK_SAVED_MEAL_FOR_UPDATE_SQL, (meal_id,))
        if await cur.fetchone() is None:
            raise NotFoundError("Saved meal not found.")

        values = await _resolve_item_inputs(cur, payload.items)
        try:
            await cur.execute(_UPDATE_SAVED_MEAL_NAME_SQL, (payload.name, meal_id))
        except pg_errors.UniqueViolation as exc:
            raise _duplicate_name_error() from exc
        await cur.execute(_DELETE_MEAL_ITEMS_SQL, (meal_id,))
        await _insert_meal_items(cur, meal_id, user.user_id, values)
        detail = await _build_meal_detail(cur, meal_id)

    barcodes_to_refresh = await record_used_off_foods(
        db, user.user_id, _off_codes_from_items(values)
    )
    schedule_library_refresh(background_tasks, request, user, barcodes_to_refresh)
    return detail


@router.delete(
    "/saved-meals/{meal_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteSavedMeal",
    responses={404: {"model": ErrorResponse}},
)
async def delete_saved_meal(
    meal_id: UUID,
    _user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> Response:
    async with db.cursor() as cur:
        await cur.execute(_DELETE_SAVED_MEAL_SQL, (meal_id,))
        deleted_row = await cur.fetchone()

    if deleted_row is None:
        raise NotFoundError("Saved meal not found.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/saved-meals/{meal_id}/apply",
    response_model=NutritionDiaryDayResponse,
    status_code=status.HTTP_201_CREATED,
    operation_id="applySavedMeal",
    responses={404: {"model": ErrorResponse}, 409: {"model": ErrorResponse}},
)
async def apply_saved_meal(
    meal_id: UUID,
    payload: ApplySavedMealRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> NutritionDiaryDayResponse:
    async with db.cursor() as cur:
        await cur.execute(_LOCK_SAVED_MEAL_FOR_SHARE_SQL, (meal_id,))
        if await cur.fetchone() is None:
            raise NotFoundError("Saved meal not found.")
        await cur.execute(_SELECT_MEAL_ITEMS_SQL, (meal_id,))
        item_rows = await cur.fetchall()

        await cur.execute(
            _LOCK_USER_DAY_ENTRIES_SQL, (user.user_id, payload.entry_date)
        )
        await cur.execute(_COUNT_DAY_ENTRIES_SQL, (payload.entry_date,))
        count_row = await cur.fetchone()
        existing_count = int(count_row[0]) if count_row is not None else 0
        if existing_count + len(item_rows) > MAX_DIARY_ENTRIES_PER_DAY:
            raise ConflictError(
                f"Maximum of {MAX_DIARY_ENTRIES_PER_DAY} diary entries per day reached."
            )

        # (source_type, custom_food_id, off_code, food_name, ..., quantity_g)
        values: list[_ItemValues] = [tuple(row[2:13]) for row in item_rows]
        existing = await _existing_custom_food_ids(
            cur, {v[1] for v in values if v[1] is not None}
        )
        values = _degrade_missing_provenance(values, existing)
        for order, item in enumerate(values):
            await cur.execute(
                _INSERT_DIARY_COPY_SQL,
                (
                    user.user_id,
                    payload.entry_date,
                    payload.meal_slot,
                    *item,
                    order,
                    order,
                ),
            )

    barcodes_to_refresh = await record_used_off_foods(
        db, user.user_id, _off_codes_from_items(values)
    )
    tz, today = await _resolve_today(db, user.user_id)
    targets = await _fetch_targets(db, user.user_id)
    rows = await _fetch_day_rows(db, payload.entry_date)
    schedule_library_refresh(background_tasks, request, user, barcodes_to_refresh)
    return NutritionDiaryDayResponse(
        timezone=tz,
        today_date=today,
        date=payload.entry_date,
        targets_configured=targets is not None,
        targets=targets,
        consumed=sum_nutrition_totals(_row_contribution(r) for r in rows),
        slots=_build_slots(rows),
    )
