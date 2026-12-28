"""Shared food library and personal food list database helpers (ADR-0005).

shortcut: post-response in-process FastAPI BackgroundTasks for logged-food library population; upgrade trigger: ASGI worker restarts drop uncached first-log library downloads noticeably in multi-worker deployments — evaluate a durable DB-backed retry queue or worker in a future ADR (personal_foods snapshot fallback already prevents user-visible data loss).
"""

from collections.abc import Iterable, Sequence
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

import httpx
import psycopg
from fastapi import BackgroundTasks, Request
from psycopg import AsyncConnection

from api.auth.jwks import AuthenticatedUser
from api.db.session import get_authenticated_db
from api.schemas.errors import ApiError
from api.schemas.nutrition import FoodCandidateResponse
from api.services.open_food_facts import (
    NormalizedOffFood,
    OpenFoodFactsClient,
    canonical_barcode_key,
    validate_barcode,
)

FOOD_LIBRARY_FRESH_DAYS = 30

_LIBRARY_FOOD_COLUMNS = f"""
    off_code,
    barcode,
    food_name,
    brand,
    calories_kcal_100g,
    protein_g_100g,
    carbs_g_100g,
    fat_g_100g,
    image_url,
    fetched_at,
    (pg_catalog.now() - fetched_at <= interval '{FOOD_LIBRARY_FRESH_DAYS} days') AS is_fresh
"""

# shortcut: unindexed ILIKE scan; upgrade trigger (ADR-0005): library past 100,000 rows
# or search p95 above 25 ms -> pg_trgm GIN index through an approved migration.
_SEARCH_LIBRARY_FOODS_SQL = f"""
SELECT {_LIBRARY_FOOD_COLUMNS}
FROM app.food_library
WHERE food_name ILIKE %s ESCAPE '!' OR brand ILIKE %s ESCAPE '!'
ORDER BY pg_catalog.lower(food_name), off_code
LIMIT %s
"""

_SELECT_LIBRARY_FOOD_BY_BARCODE_SQL = f"""
SELECT {_LIBRARY_FOOD_COLUMNS}
FROM app.food_library
WHERE barcode IS NOT NULL
  AND (CASE WHEN char_length(barcode) = 12 THEN '0' || barcode ELSE barcode END) = %s
ORDER BY (off_code = %s) DESC, fetched_at DESC
LIMIT 1
"""

_UPSERT_FOOD_LIBRARY_SQL = (
    "SELECT app.upsert_food_library(%s, %s, %s, %s, %s, %s, %s, %s, %s)"
)

_UPSERT_PERSONAL_FOOD_SQL = """
INSERT INTO app.personal_foods (user_id, off_code, last_used_at)
VALUES (%s, %s, pg_catalog.now())
ON CONFLICT (user_id, off_code) DO UPDATE
SET last_used_at = pg_catalog.now()
"""


@dataclass(frozen=True)
class LibraryFood:
    """Row from app.food_library with its 30-day freshness flag."""

    off_code: str
    barcode: str | None
    food_name: str
    brand: str | None
    calories_kcal_100g: Decimal
    protein_g_100g: Decimal
    carbs_g_100g: Decimal
    fat_g_100g: Decimal
    image_url: str | None
    fetched_at: datetime
    is_fresh: bool

    def to_candidate(self) -> FoodCandidateResponse:
        """Convert this shared library row into an API FoodCandidateResponse."""
        return FoodCandidateResponse(
            source_type="open_food_facts",
            custom_food_id=None,
            off_code=self.off_code,
            food_name=self.food_name,
            brand=self.brand,
            barcode=self.barcode,
            calories_kcal_100g=float(self.calories_kcal_100g),
            protein_g_100g=float(self.protein_g_100g),
            carbs_g_100g=float(self.carbs_g_100g),
            fat_g_100g=float(self.fat_g_100g),
            image_url=self.image_url,
        )


def _row_to_library_food(row: tuple[Any, ...]) -> LibraryFood:
    return LibraryFood(
        off_code=row[0],
        barcode=row[1],
        food_name=row[2],
        brand=row[3],
        calories_kcal_100g=Decimal(str(row[4])),
        protein_g_100g=Decimal(str(row[5])),
        carbs_g_100g=Decimal(str(row[6])),
        fat_g_100g=Decimal(str(row[7])),
        image_url=row[8],
        fetched_at=row[9],
        is_fresh=bool(row[10]),
    )


async def find_library_food_by_barcode(
    conn: AsyncConnection[Any],
    barcode: str,
) -> LibraryFood | None:
    """Look up a shared library food using canonical 12 <-> 13 digit barcode matching."""
    normalized = validate_barcode(barcode)
    canonical = canonical_barcode_key(normalized)
    async with conn.cursor() as cur:
        await cur.execute(_SELECT_LIBRARY_FOOD_BY_BARCODE_SQL, (canonical, normalized))
        row = await cur.fetchone()
    return _row_to_library_food(row) if row is not None else None


async def search_library_foods(
    conn: AsyncConnection[Any],
    query: str,
    limit: int,
) -> list[LibraryFood]:
    """Find library foods whose name or brand contains the literal query text."""
    escaped = query.replace("!", "!!").replace("%", "!%").replace("_", "!_")
    pattern = f"%{escaped}%"
    async with conn.cursor() as cur:
        await cur.execute(_SEARCH_LIBRARY_FOODS_SQL, (pattern, pattern, limit))
        rows = await cur.fetchall()
    return [_row_to_library_food(row) for row in rows]


async def upsert_food_library(
    conn: AsyncConnection[Any],
    food: NormalizedOffFood,
) -> None:
    """Persist a server-normalized Open Food Facts food into app.food_library.

    Rejects non-NormalizedOffFood inputs (e.g. client nutrition snapshots) so client
    values can never reach the shared library (ADR-0005 AC-3).
    """
    if not isinstance(food, NormalizedOffFood):
        raise TypeError(
            "upsert_food_library accepts only server-normalized NormalizedOffFood objects."
        )
    async with conn.cursor() as cur:
        await cur.execute(
            _UPSERT_FOOD_LIBRARY_SQL,
            (
                food.off_code,
                food.barcode,
                food.name,
                food.brand,
                food.kcal_per_100g,
                food.protein_g_per_100g,
                food.carbs_g_per_100g,
                food.fat_g_per_100g,
                food.image_url,
            ),
        )


async def upsert_personal_food(
    conn: AsyncConnection[Any],
    user_id: UUID,
    off_code: str,
) -> None:
    """Insert or bump last_used_at for an Open Food Facts code in app.personal_foods."""
    normalized_code = off_code.strip() if isinstance(off_code, str) else ""
    if not 1 <= len(normalized_code) <= 64:
        raise ValueError("off_code must be between 1 and 64 characters.")
    async with conn.cursor() as cur:
        await cur.execute(_UPSERT_PERSONAL_FOOD_SQL, (user_id, normalized_code))


async def record_used_off_foods(
    conn: AsyncConnection[Any],
    user_id: UUID,
    off_codes: Iterable[str],
) -> tuple[str, ...]:
    """Upsert personal_foods in the caller's transaction and list barcodes to download.

    Every distinct Open Food Facts off_code is recorded in app.personal_foods at once.
    Only codes passing strict digit-only barcode validation that lack a fresh (<= 30d)
    canonical 12 <-> 13 match in app.food_library are returned for background refresh.
    """
    distinct_codes: list[str] = []
    seen_codes: set[str] = set()
    for raw_code in off_codes:
        code = raw_code.strip() if isinstance(raw_code, str) else ""
        if code in seen_codes:
            continue
        seen_codes.add(code)
        await upsert_personal_food(conn, user_id, code)
        distinct_codes.append(code)

    barcodes_to_download: list[str] = []
    queued_canonical: set[str] = set()
    for code in distinct_codes:
        try:
            barcode = validate_barcode(code)
        except ApiError:
            continue
        canonical = canonical_barcode_key(barcode)
        if canonical in queued_canonical:
            continue
        library_row = await find_library_food_by_barcode(conn, barcode)
        if library_row is None or not library_row.is_fresh:
            queued_canonical.add(canonical)
            barcodes_to_download.append(barcode)
    return tuple(barcodes_to_download)


async def refresh_library_foods_in_background(
    request: Request,
    user: AuthenticatedUser,
    barcodes: Sequence[str],
) -> None:
    """Download missing/stale barcodes post-commit with zero DB connection held on HTTP."""
    off_client: OpenFoodFactsClient | None = getattr(
        request.app.state, "off_client", None
    )
    if off_client is None:
        return

    for raw_barcode in barcodes:
        try:
            barcode = validate_barcode(raw_barcode)
        except ApiError:
            continue

        try:
            entry = await off_client.lookup_barcode(barcode)
        except (ApiError, httpx.HTTPError):
            continue

        if entry.food is None:
            continue

        try:
            async with asynccontextmanager(get_authenticated_db)(request, user) as conn:
                await upsert_food_library(conn, entry.food)
        except (ApiError, psycopg.Error):
            continue


def schedule_library_refresh(
    background_tasks: BackgroundTasks,
    request: Request,
    user: AuthenticatedUser,
    barcodes: Sequence[str],
) -> None:
    """Schedule a post-response BackgroundTasks download when barcodes need refreshing."""
    if barcodes:
        background_tasks.add_task(
            refresh_library_foods_in_background,
            request,
            user,
            tuple(barcodes),
        )
