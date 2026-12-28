"""Nutrition library router: the user's Open Food Facts and Custom Foods in one list.

ADR-0005: app.personal_foods (with app.food_library, or else the caller's latest
diary / Saved Meal snapshot) merged with app.custom_foods, read through RLS.
Removing a library food deletes only the caller's app.personal_foods row.
"""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Response, status

from api.auth.dependencies import get_current_user
from api.auth.jwks import AuthenticatedUser
from api.db.session import AuthenticatedDb
from api.routers.nutrition_foods import ListSearchParam
from api.schemas.errors import ErrorResponse, NotFoundError
from api.schemas.nutrition import (
    LibraryFoodListResponse,
    LibraryFoodResponse,
    OffCode,
)

router = APIRouter(
    prefix="/v1/nutrition",
    tags=["nutrition-library"],
    responses={
        401: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
)

# Not a product limit: the personal list is unbounded, so this only keeps an absurd
# offset a 422 instead of a database error.
MAX_LIBRARY_OFFSET = 2_147_483_647

# A library row supplies every value, including a NULL brand or barcode: never mix it
# with snapshot values. A code with neither source is left out.
_LIBRARY_FOODS_CTE = """
WITH snapshots AS (
    SELECT
        btrim(off_code) AS off_code, food_name, brand, barcode,
        calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g,
        updated_at AS used_at, id
    FROM app.nutrition_diary_entries
    WHERE off_code IS NOT NULL
    UNION ALL
    SELECT
        btrim(off_code) AS off_code, food_name, brand, barcode,
        calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g,
        created_at AS used_at, id
    FROM app.saved_meal_items
    WHERE off_code IS NOT NULL
),
latest_snapshots AS (
    SELECT DISTINCT ON (off_code) *
    FROM snapshots
    ORDER BY off_code, used_at DESC, id DESC
),
foods AS (
    SELECT
        'open_food_facts' AS source_type,
        NULL::uuid AS custom_food_id,
        p.off_code,
        CASE WHEN l.off_code IS NULL THEN s.food_name ELSE l.food_name END
            AS food_name,
        CASE WHEN l.off_code IS NULL THEN s.brand ELSE l.brand END AS brand,
        CASE WHEN l.off_code IS NULL THEN s.barcode ELSE l.barcode END AS barcode,
        CASE WHEN l.off_code IS NULL THEN s.calories_kcal_100g
            ELSE l.calories_kcal_100g END AS calories_kcal_100g,
        CASE WHEN l.off_code IS NULL THEN s.protein_g_100g
            ELSE l.protein_g_100g END AS protein_g_100g,
        CASE WHEN l.off_code IS NULL THEN s.carbs_g_100g
            ELSE l.carbs_g_100g END AS carbs_g_100g,
        CASE WHEN l.off_code IS NULL THEN s.fat_g_100g
            ELSE l.fat_g_100g END AS fat_g_100g,
        l.image_url,
        p.last_used_at
    FROM app.personal_foods AS p
    LEFT JOIN app.food_library AS l ON l.off_code = p.off_code
    LEFT JOIN latest_snapshots AS s ON s.off_code = p.off_code
    WHERE l.off_code IS NOT NULL OR s.off_code IS NOT NULL
    UNION ALL
    SELECT
        'custom', id, NULL, name, brand, barcode,
        calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g,
        NULL, updated_at
    FROM app.custom_foods
)
"""


_DELETE_PERSONAL_FOOD_SQL = """
DELETE FROM app.personal_foods
WHERE off_code = %s
RETURNING off_code
"""


def _row_to_library_item(row: tuple[Any, ...]) -> LibraryFoodResponse:
    return LibraryFoodResponse(
        source_type=row[0],
        custom_food_id=row[1],
        off_code=row[2],
        food_name=row[3],
        brand=row[4],
        barcode=row[5],
        calories_kcal_100g=float(row[6]),
        protein_g_100g=float(row[7]),
        carbs_g_100g=float(row[8]),
        fat_g_100g=float(row[9]),
        image_url=row[10],
        last_used_at=row[11],
    )


@router.get(
    "/library",
    response_model=LibraryFoodListResponse,
    operation_id="listLibraryFoods",
)
async def list_library_foods(
    _user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
    search: ListSearchParam = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0, le=MAX_LIBRARY_OFFSET)] = 0,
) -> LibraryFoodListResponse:
    where_clause = ""
    filter_params: list[Any] = []
    trimmed_search = search.strip() if search is not None else ""
    if trimmed_search:
        escaped = (
            trimmed_search.replace("!", "!!").replace("%", "!%").replace("_", "!_")
        )
        where_clause = (
            "WHERE food_name ILIKE %s ESCAPE '!' OR brand ILIKE %s ESCAPE '!'\n"
        )
        filter_params = [f"%{escaped}%", f"%{escaped}%"]

    async with db.cursor() as cur:
        await cur.execute(
            f"{_LIBRARY_FOODS_CTE}SELECT COUNT(*) FROM foods\n{where_clause}",
            tuple(filter_params),
        )
        count_row = await cur.fetchone()
        total = int(count_row[0]) if count_row is not None else 0
        await cur.execute(
            f"{_LIBRARY_FOODS_CTE}SELECT * FROM foods\n"
            f"{where_clause}"
            "ORDER BY last_used_at DESC, source_type, off_code, custom_food_id\n"
            "LIMIT %s OFFSET %s\n",
            (*filter_params, limit, offset),
        )
        rows = await cur.fetchall()

    items = [_row_to_library_item(row) for row in rows]
    return LibraryFoodListResponse(
        items=items,
        total=total,
        limit=limit,
        offset=offset,
        has_more=offset + len(items) < total,
    )


@router.delete(
    "/library/{off_code}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="removeLibraryFood",
    responses={404: {"model": ErrorResponse}},
)
async def remove_library_food(
    off_code: OffCode,
    _user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> Response:
    async with db.cursor() as cur:
        await cur.execute(_DELETE_PERSONAL_FOOD_SQL, (off_code,))
        deleted_row = await cur.fetchone()

    if deleted_row is None:
        raise NotFoundError("Library food not found.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
