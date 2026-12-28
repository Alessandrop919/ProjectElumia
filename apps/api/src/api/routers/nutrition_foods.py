"""Nutrition foods router: Custom Foods CRUD, Open Food Facts search and barcode lookup.

ADR-0004, ADR-0005: search and barcode lookup close their RLS-scoped DB
transaction before any outbound Open Food Facts HTTP call.
"""

from contextlib import asynccontextmanager
from decimal import Decimal
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response, status
from psycopg import errors as pg_errors
from pydantic import AfterValidator

from api.auth.dependencies import get_current_user
from api.auth.jwks import AuthenticatedUser
from api.db.session import AuthenticatedDb, get_authenticated_db
from api.schemas.errors import (
    ConflictError,
    ErrorResponse,
    ExternalServiceUnavailableError,
    NotFoundError,
)
from api.schemas.nutrition import (
    BarcodeLookupResponse,
    CustomFoodListResponse,
    CustomFoodResponse,
    CustomFoodWriteRequest,
    FoodCandidateResponse,
    FoodSearchResponse,
    validate_search_query,
)
from api.services.food_catalog import (
    LibraryFood,
    find_library_food_by_barcode,
    search_library_foods,
    upsert_food_library,
    upsert_personal_food,
)
from api.services.open_food_facts import (
    BarcodeLookupCacheEntry,
    NormalizedOffFood,
    OpenFoodFactsClient,
    canonical_barcode_key,
    validate_barcode,
)

router = APIRouter(
    prefix="/v1/nutrition",
    tags=["nutrition-foods"],
    responses={
        401: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
)

MAX_CUSTOM_FOODS_PER_USER = 500
_NAME_BRAND_CONSTRAINT = "custom_foods_user_name_brand_uq"
_BARCODE_CONSTRAINT = "custom_foods_user_canonical_barcode_uq"

_CUSTOM_FOOD_COLUMNS = """
    id,
    name,
    brand,
    barcode,
    calories_kcal_100g,
    protein_g_100g,
    carbs_g_100g,
    fat_g_100g,
    created_at,
    updated_at
"""

_LOCK_USER_CUSTOM_FOODS_SQL = """
SELECT pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('app.custom_foods:' || %s::text, 0)
)
"""

_COUNT_CUSTOM_FOODS_SQL = """
SELECT COUNT(*)
FROM app.custom_foods
"""

_INSERT_CUSTOM_FOOD_SQL = f"""
INSERT INTO app.custom_foods (
    user_id,
    name,
    brand,
    barcode,
    calories_kcal_100g,
    protein_g_100g,
    carbs_g_100g,
    fat_g_100g
)
VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
RETURNING {_CUSTOM_FOOD_COLUMNS}
"""

_UPDATE_CUSTOM_FOOD_SQL = f"""
UPDATE app.custom_foods
SET
    name = %s,
    brand = %s,
    barcode = %s,
    calories_kcal_100g = %s,
    protein_g_100g = %s,
    carbs_g_100g = %s,
    fat_g_100g = %s
WHERE id = %s
RETURNING {_CUSTOM_FOOD_COLUMNS}
"""

_DELETE_CUSTOM_FOOD_SQL = """
DELETE FROM app.custom_foods
WHERE id = %s
RETURNING id
"""

# Matches the partial expression index custom_foods_user_canonical_barcode_uq.
_SELECT_CUSTOM_FOOD_BY_CANONICAL_BARCODE_SQL = f"""
SELECT {_CUSTOM_FOOD_COLUMNS}
FROM app.custom_foods
WHERE barcode IS NOT NULL
  AND (CASE WHEN char_length(barcode) = 12 THEN '0' || barcode ELSE barcode END) = %s
LIMIT 1
"""


def get_off_client(request: Request) -> OpenFoodFactsClient:
    """Return the lifespan-managed Open Food Facts client or fail with 503."""
    client: OpenFoodFactsClient | None = getattr(request.app.state, "off_client", None)
    if client is None:
        raise ExternalServiceUnavailableError()
    return client


def _validate_list_search(value: str | None) -> str | None:
    if value is not None and any(ord(ch) < 0x20 or ord(ch) == 0x7F for ch in value):
        raise ValueError("search must not contain control characters.")
    return value


ListSearchParam = Annotated[
    str | None,
    Query(max_length=120),
    AfterValidator(_validate_list_search),
]
OffSearchQueryParam = Annotated[str, Query(), AfterValidator(validate_search_query)]


def _to_float(value: Decimal | float) -> float:
    return float(value)


def _row_to_custom_food(row: tuple[Any, ...]) -> CustomFoodResponse:
    return CustomFoodResponse(
        id=row[0],
        name=row[1],
        brand=row[2],
        barcode=row[3],
        calories_kcal_100g=_to_float(row[4]),
        protein_g_100g=_to_float(row[5]),
        carbs_g_100g=_to_float(row[6]),
        fat_g_100g=_to_float(row[7]),
        created_at=row[8],
        updated_at=row[9],
    )


def _custom_food_candidate(food: CustomFoodResponse) -> FoodCandidateResponse:
    return FoodCandidateResponse(
        source_type="custom",
        custom_food_id=food.id,
        off_code=None,
        food_name=food.name,
        brand=food.brand,
        barcode=food.barcode,
        calories_kcal_100g=food.calories_kcal_100g,
        protein_g_100g=food.protein_g_100g,
        carbs_g_100g=food.carbs_g_100g,
        fat_g_100g=food.fat_g_100g,
        image_url=None,
    )


def _off_candidate(food: NormalizedOffFood) -> FoodCandidateResponse:
    return FoodCandidateResponse(
        source_type="open_food_facts",
        custom_food_id=None,
        off_code=food.off_code,
        food_name=food.name,
        brand=food.brand,
        barcode=food.barcode,
        calories_kcal_100g=_to_float(food.kcal_per_100g),
        protein_g_100g=_to_float(food.protein_g_per_100g),
        carbs_g_100g=_to_float(food.carbs_g_per_100g),
        fat_g_100g=_to_float(food.fat_g_per_100g),
        image_url=food.image_url,
    )


def _without_duplicate_codes(
    candidates: list[FoodCandidateResponse],
) -> list[FoodCandidateResponse]:
    """Keep the first candidate of each code, treating 12 and 13 digit forms as one."""
    unique: dict[str, FoodCandidateResponse] = {}
    for candidate in candidates:
        assert candidate.off_code is not None
        unique.setdefault(canonical_barcode_key(candidate.off_code), candidate)
    return list(unique.values())


def _write_params(payload: CustomFoodWriteRequest) -> tuple[Any, ...]:
    return (
        payload.name,
        payload.brand,
        payload.barcode,
        payload.calories_kcal_100g,
        payload.protein_g_100g,
        payload.carbs_g_100g,
        payload.fat_g_100g,
    )


def _conflict_from_unique_violation(exc: pg_errors.UniqueViolation) -> ConflictError:
    if exc.diag.constraint_name == _BARCODE_CONSTRAINT:
        return ConflictError("A custom food with this barcode already exists.")
    return ConflictError("A custom food with this name and brand already exists.")


# --------------------------------------------------------------------------- custom foods


@router.get(
    "/custom-foods",
    response_model=CustomFoodListResponse,
    operation_id="listCustomFoods",
)
async def list_custom_foods(
    _user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
    search: ListSearchParam = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0, le=500)] = 0,
) -> CustomFoodListResponse:
    where_clause = ""
    filter_params: list[Any] = []
    trimmed_search = search.strip() if search is not None else ""
    if trimmed_search:
        escaped = (
            trimmed_search.replace("!", "!!").replace("%", "!%").replace("_", "!_")
        )
        where_clause = "WHERE name ILIKE %s ESCAPE '!' OR brand ILIKE %s ESCAPE '!'\n"
        filter_params = [f"%{escaped}%", f"%{escaped}%"]

    async with db.cursor() as cur:
        await cur.execute(
            f"{_COUNT_CUSTOM_FOODS_SQL}{where_clause}", tuple(filter_params)
        )
        count_row = await cur.fetchone()
        total = int(count_row[0]) if count_row is not None else 0
        await cur.execute(
            f"SELECT {_CUSTOM_FOOD_COLUMNS}\nFROM app.custom_foods\n"
            f"{where_clause}"
            "ORDER BY updated_at DESC, id DESC\nLIMIT %s OFFSET %s\n",
            (*filter_params, limit, offset),
        )
        rows = await cur.fetchall()

    items = [_row_to_custom_food(row) for row in rows]
    return CustomFoodListResponse(
        items=items,
        total=total,
        limit=limit,
        offset=offset,
        has_more=offset + len(items) < total,
    )


@router.post(
    "/custom-foods",
    response_model=CustomFoodResponse,
    status_code=status.HTTP_201_CREATED,
    operation_id="createCustomFood",
    responses={409: {"model": ErrorResponse}},
)
async def create_custom_food(
    payload: CustomFoodWriteRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> CustomFoodResponse:
    async with db.cursor() as cur:
        await cur.execute(_LOCK_USER_CUSTOM_FOODS_SQL, (user.user_id,))
        await cur.execute(_COUNT_CUSTOM_FOODS_SQL)
        count_row = await cur.fetchone()
        if count_row is not None and int(count_row[0]) >= MAX_CUSTOM_FOODS_PER_USER:
            raise ConflictError(
                f"Maximum of {MAX_CUSTOM_FOODS_PER_USER} custom foods reached."
            )
        try:
            await cur.execute(
                _INSERT_CUSTOM_FOOD_SQL, (user.user_id, *_write_params(payload))
            )
            row = await cur.fetchone()
        except pg_errors.UniqueViolation as exc:
            raise _conflict_from_unique_violation(exc) from exc

    if row is None:
        raise RuntimeError("Custom food insert did not return a row.")
    return _row_to_custom_food(row)


@router.put(
    "/custom-foods/{food_id}",
    response_model=CustomFoodResponse,
    operation_id="updateCustomFood",
    responses={404: {"model": ErrorResponse}, 409: {"model": ErrorResponse}},
)
async def update_custom_food(
    food_id: UUID,
    payload: CustomFoodWriteRequest,
    _user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> CustomFoodResponse:
    async with db.cursor() as cur:
        try:
            await cur.execute(
                _UPDATE_CUSTOM_FOOD_SQL, (*_write_params(payload), food_id)
            )
            row = await cur.fetchone()
        except pg_errors.UniqueViolation as exc:
            raise _conflict_from_unique_violation(exc) from exc

    if row is None:
        raise NotFoundError("Custom food not found.")
    return _row_to_custom_food(row)


@router.delete(
    "/custom-foods/{food_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteCustomFood",
    responses={404: {"model": ErrorResponse}},
)
async def delete_custom_food(
    food_id: UUID,
    _user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> Response:
    async with db.cursor() as cur:
        await cur.execute(_DELETE_CUSTOM_FOOD_SQL, (food_id,))
        deleted_row = await cur.fetchone()

    if deleted_row is None:
        raise NotFoundError("Custom food not found.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ----------------------------------------------------------------- food search & barcode


@router.get(
    "/foods/search",
    response_model=FoodSearchResponse,
    operation_id="searchOpenFoodFacts",
)
async def search_open_food_facts(
    request: Request,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    q: OffSearchQueryParam,
    limit: Annotated[int, Query(ge=1, le=25)] = 20,
) -> FoodSearchResponse:
    # Close the RLS transaction before calling Open Food Facts (ADR-0005).
    async with asynccontextmanager(get_authenticated_db)(request, user) as conn:
        library = await search_library_foods(conn, q, limit)
    items = [food.to_candidate() for food in library]

    try:
        foods = await get_off_client(request).search(q, limit)
    except ExternalServiceUnavailableError:
        if not items:
            raise
    else:
        items += [_off_candidate(food) for food in foods]

    return FoodSearchResponse(items=_without_duplicate_codes(items)[:limit])


@router.get(
    "/foods/barcode/{barcode}",
    response_model=BarcodeLookupResponse,
    operation_id="lookupFoodByBarcode",
)
async def lookup_food_by_barcode(
    barcode: str,
    request: Request,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> BarcodeLookupResponse:
    normalized = validate_barcode(barcode)
    canonical = canonical_barcode_key(normalized)

    custom_row: tuple[Any, ...] | None = None
    library_row: LibraryFood | None = None

    # Scope the RLS transaction to this block so the pooled connection is returned
    # before any outbound Open Food Facts request (ADR-0004, ADR-0005).
    async with asynccontextmanager(get_authenticated_db)(request, user) as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                _SELECT_CUSTOM_FOOD_BY_CANONICAL_BARCODE_SQL,
                (canonical,),
            )
            custom_row = await cur.fetchone()
        if custom_row is None:
            library_row = await find_library_food_by_barcode(conn, normalized)
            if library_row is not None and library_row.is_fresh:
                await upsert_personal_food(conn, user.user_id, library_row.off_code)

    if custom_row is not None:
        return BarcodeLookupResponse(
            barcode=normalized,
            found=True,
            food=_custom_food_candidate(_row_to_custom_food(custom_row)),
            prefill_name=None,
            prefill_brand=None,
        )

    if library_row is not None and library_row.is_fresh:
        return BarcodeLookupResponse(
            barcode=normalized,
            found=True,
            food=library_row.to_candidate(),
            prefill_name=None,
            prefill_brand=None,
        )

    entry: BarcodeLookupCacheEntry | None = None
    try:
        entry = await get_off_client(request).lookup_barcode(normalized)
    except ExternalServiceUnavailableError:
        if library_row is None:
            raise

    if entry is not None and entry.food is not None:
        async with asynccontextmanager(get_authenticated_db)(request, user) as conn:
            await upsert_food_library(conn, entry.food)
            await upsert_personal_food(conn, user.user_id, entry.food.off_code)
        return BarcodeLookupResponse(
            barcode=normalized,
            found=True,
            food=_off_candidate(entry.food),
            prefill_name=None,
            prefill_brand=None,
        )

    if library_row is not None:
        async with asynccontextmanager(get_authenticated_db)(request, user) as conn:
            await upsert_personal_food(conn, user.user_id, library_row.off_code)
        return BarcodeLookupResponse(
            barcode=normalized,
            found=True,
            food=library_row.to_candidate(),
            prefill_name=None,
            prefill_brand=None,
        )

    assert entry is not None
    return BarcodeLookupResponse(
        barcode=normalized,
        found=False,
        food=None,
        prefill_name=entry.prefill_name,
        prefill_brand=entry.prefill_brand,
    )
