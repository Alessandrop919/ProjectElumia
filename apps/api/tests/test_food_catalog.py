from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace
from typing import Any, Self
from uuid import UUID, uuid4

import psycopg
import pytest
from conftest import (
    delete_auth_user,
    get_local_admin_database_url,
    get_local_database_url,
    is_local_supabase_postgres_reachable,
    seed_auth_user,
)
from rls_helpers import _set_rls_context

from api.auth.jwks import AuthenticatedUser
from api.schemas.errors import ApiError, ExternalServiceUnavailableError
from api.schemas.nutrition import (
    CustomFoodWriteRequest,
    FoodCandidateResponse,
    NutritionSnapshotFields,
)
from api.services.food_catalog import (
    FOOD_LIBRARY_FRESH_DAYS,
    LibraryFood,
    find_library_food_by_barcode,
    record_used_off_foods,
    refresh_library_foods_in_background,
    schedule_library_refresh,
    search_library_foods,
    upsert_food_library,
    upsert_personal_food,
)
from api.services.open_food_facts import BarcodeLookupCacheEntry, NormalizedOffFood


class _FakeCursor:
    def __init__(self, row: tuple[Any, ...] | None = None) -> None:
        self._row = row
        self.executed: list[tuple[str, tuple[Any, ...]]] = []

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(self, *_exc: object) -> None:
        return None

    async def execute(self, query: str, params: tuple[Any, ...] = ()) -> None:
        self.executed.append((" ".join(query.split()), params))

    async def fetchone(self) -> tuple[Any, ...] | None:
        return self._row


class _FakeConn:
    def __init__(self, row: tuple[Any, ...] | None = None) -> None:
        self.cursor_obj = _FakeCursor(row)
        self.cursor_opened = 0

    def cursor(self) -> _FakeCursor:
        self.cursor_opened += 1
        return self.cursor_obj


def _sample_off_food(
    *,
    off_code: str = "3017620422003",
    barcode: str | None = "3017620422003",
    image_url: str | None = (
        "https://images.openfoodfacts.org/images/products/301/762/042/2003/front_en.633.200.jpg"
    ),
) -> NormalizedOffFood:
    return NormalizedOffFood(
        off_code=off_code,
        barcode=barcode,
        name="Nutella",
        brand="Ferrero",
        kcal_per_100g=Decimal("539.00"),
        protein_g_per_100g=Decimal("6.30"),
        carbs_g_per_100g=Decimal("57.50"),
        fat_g_per_100g=Decimal("30.90"),
        image_url=image_url,
    )


async def test_upsert_food_library_accepts_only_normalized_off_food() -> None:
    conn = _FakeConn()
    food = _sample_off_food()
    await upsert_food_library(conn, food)  # type: ignore[arg-type]

    assert len(conn.cursor_obj.executed) == 1
    sql, params = conn.cursor_obj.executed[0]
    assert sql == "SELECT app.upsert_food_library(%s, %s, %s, %s, %s, %s, %s, %s, %s)"
    assert params == (
        "3017620422003",
        "3017620422003",
        "Nutella",
        "Ferrero",
        Decimal("539.00"),
        Decimal("6.30"),
        Decimal("57.50"),
        Decimal("30.90"),
        food.image_url,
    )


@pytest.mark.parametrize(
    "client_payload",
    [
        None,
        "Nutella",
        {
            "off_code": "3017620422003",
            "food_name": "Client Hacked",
            "calories_kcal_100g": 1.0,
        },
        NutritionSnapshotFields(
            food_name="Client Snapshot",
            brand="Client Brand",
            barcode="3017620422003",
            calories_kcal_100g=100.0,
            protein_g_100g=10.0,
            carbs_g_100g=10.0,
            fat_g_100g=2.0,
        ),
        CustomFoodWriteRequest(
            name="Client Custom Food",
            brand=None,
            barcode="3017620422003",
            calories_kcal_100g=200.0,
            protein_g_100g=20.0,
            carbs_g_100g=20.0,
            fat_g_100g=5.0,
        ),
        FoodCandidateResponse(
            source_type="open_food_facts",
            custom_food_id=None,
            off_code="3017620422003",
            food_name="Client Candidate",
            brand=None,
            barcode="3017620422003",
            calories_kcal_100g=10.0,
            protein_g_100g=1.0,
            carbs_g_100g=1.0,
            fat_g_100g=1.0,
            image_url=None,
        ),
        SimpleNamespace(
            off_code="3017620422003",
            barcode="3017620422003",
            name="Spoofed",
            brand=None,
            kcal_per_100g=Decimal(10),
            protein_g_per_100g=Decimal(1),
            carbs_g_per_100g=Decimal(1),
            fat_g_per_100g=Decimal(1),
            image_url=None,
        ),
    ],
)
async def test_upsert_food_library_rejects_non_normalized_client_values(
    client_payload: Any,
) -> None:
    conn = _FakeConn()
    with pytest.raises(TypeError, match="NormalizedOffFood"):
        await upsert_food_library(conn, client_payload)  # type: ignore[arg-type]
    assert conn.cursor_opened == 0
    assert conn.cursor_obj.executed == []


async def test_find_library_food_by_barcode_maps_row_and_canonical_key() -> None:
    fetched_at = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)
    row = (
        "012345678905",
        "012345678905",
        "Oat Milk",
        "Oatly",
        Decimal("46.00"),
        Decimal("1.00"),
        Decimal("6.50"),
        Decimal("1.50"),
        None,
        fetched_at,
        True,
    )
    conn = _FakeConn(row)

    found = await find_library_food_by_barcode(conn, " 0012345678905 ")  # type: ignore[arg-type]
    assert found == LibraryFood(
        off_code="012345678905",
        barcode="012345678905",
        food_name="Oat Milk",
        brand="Oatly",
        calories_kcal_100g=Decimal("46.00"),
        protein_g_100g=Decimal("1.00"),
        carbs_g_100g=Decimal("6.50"),
        fat_g_100g=Decimal("1.50"),
        image_url=None,
        fetched_at=fetched_at,
        is_fresh=True,
    )
    assert found.to_candidate() == FoodCandidateResponse(
        source_type="open_food_facts",
        custom_food_id=None,
        off_code="012345678905",
        food_name="Oat Milk",
        brand="Oatly",
        barcode="012345678905",
        calories_kcal_100g=46.0,
        protein_g_100g=1.0,
        carbs_g_100g=6.5,
        fat_g_100g=1.5,
        image_url=None,
    )
    sql, params = conn.cursor_obj.executed[0]
    assert f"interval '{FOOD_LIBRARY_FRESH_DAYS} days'" in sql
    assert "ORDER BY (off_code = %s) DESC, fetched_at DESC" in sql
    assert params == ("0012345678905", "0012345678905")


async def test_find_library_food_rejects_invalid_barcode_before_db() -> None:
    conn = _FakeConn()
    with pytest.raises(ApiError) as exc_info:
        await find_library_food_by_barcode(conn, "123")  # type: ignore[arg-type]
    assert exc_info.value.status_code == 422
    assert conn.cursor_opened == 0


async def test_search_library_foods_binds_escaped_pattern_and_limit() -> None:
    class _ListCursor(_FakeCursor):
        async def fetchall(self) -> list[tuple[Any, ...]]:
            return []

    conn = _FakeConn()
    conn.cursor_obj = _ListCursor()
    assert await search_library_foods(conn, "5!0%_", 7) == []  # type: ignore[arg-type]

    sql, params = conn.cursor_obj.executed[0]
    assert "FROM app.food_library" in sql
    assert "food_name ILIKE %s ESCAPE '!' OR brand ILIKE %s ESCAPE '!'" in sql
    assert sql.endswith("LIMIT %s")
    assert params == ("%5!!0!%!_%", "%5!!0!%!_%", 7)


async def test_upsert_personal_food_validates_off_code_and_runs_upsert() -> None:
    conn = _FakeConn()
    user_id = uuid4()
    await upsert_personal_food(conn, user_id, " 3017620422003 ")  # type: ignore[arg-type]
    sql, params = conn.cursor_obj.executed[0]
    assert "INSERT INTO app.personal_foods" in sql
    assert "ON CONFLICT (user_id, off_code) DO UPDATE" in sql
    assert params == (user_id, "3017620422003")

    for bad_code in ("", "   ", "x" * 65):
        with pytest.raises(ValueError, match="off_code"):
            await upsert_personal_food(conn, user_id, bad_code)  # type: ignore[arg-type]


class _SequenceCursor(_FakeCursor):
    def __init__(self, rows: list[tuple[Any, ...] | None]) -> None:
        super().__init__(None)
        self._rows_seq = list(rows)

    async def fetchone(self) -> tuple[Any, ...] | None:
        return self._rows_seq.pop(0) if self._rows_seq else None


class _SequenceConn(_FakeConn):
    def __init__(self, rows: list[tuple[Any, ...] | None]) -> None:
        super().__init__(None)
        self.cursor_obj = _SequenceCursor(rows)


async def test_record_used_off_foods_deduplicates_validates_and_checks_freshness() -> (
    None
):
    fetched_at = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)
    fresh_13_row = (
        "0012345678905",
        "0012345678905",
        "Oat Milk",
        "Oatly",
        Decimal("46.00"),
        Decimal("1.00"),
        Decimal("6.50"),
        Decimal("1.50"),
        None,
        fetched_at,
        True,
    )
    stale_row = (
        "3017620422003",
        "3017620422003",
        "Nutella",
        "Ferrero",
        Decimal("539.00"),
        Decimal("6.30"),
        Decimal("57.50"),
        Decimal("30.90"),
        None,
        fetched_at - timedelta(days=31),
        False,
    )
    # 4 valid distinct canonical barcodes queried:
    # 1) 012345678905 -> matches fresh 0012345678905 (skipped)
    # 2) 3017620422003 -> stale (queued)
    # 3) 12345678 -> missing (queued)
    # 4) 03017620422003 -> missing (queued)
    # Note: 0012345678905 is NOT skipped when 012345678905 was fresh (it checks its own
    # row), whereas a missing 12+13 pair is deduplicated once queued.
    conn = _SequenceConn([fresh_13_row, stale_row, None, None])
    user_id = uuid4()

    queued = await record_used_off_foods(
        conn,  # type: ignore[arg-type]
        user_id,
        [
            " 012345678905 ",
            "012345678905",  # duplicate off_code
            "../x",  # path traversal -> personal_foods yes, library query/download no
            "1234567",  # 7 digits (too short)
            "123456789",  # 9 digits
            "12345678901",  # 11 digits
            "123456789012345",  # 15 digits (too long)
            "not-a-barcode",
            "3017620422003",  # stale 13-digit
            "12345678",  # missing 8-digit
            "03017620422003",  # missing 14-digit
            "099999999999",  # missing 12-digit
            "0099999999999",  # canonical twin of missing 12-digit -> deduplicated!
        ],
    )

    assert queued == (
        "3017620422003",
        "12345678",
        "03017620422003",
        "099999999999",
    )
    personal_upserts = [
        params[1]
        for sql, params in conn.cursor_obj.executed
        if sql.startswith("INSERT INTO app.personal_foods")
    ]
    assert personal_upserts == [
        "012345678905",
        "../x",
        "1234567",
        "123456789",
        "12345678901",
        "123456789012345",
        "not-a-barcode",
        "3017620422003",
        "12345678",
        "03017620422003",
        "099999999999",
        "0099999999999",
    ]
    library_queries = [
        params
        for sql, params in conn.cursor_obj.executed
        if "FROM app.food_library" in sql
    ]
    assert library_queries == [
        ("0012345678905", "012345678905"),
        ("3017620422003", "3017620422003"),
        ("12345678", "12345678"),
        ("03017620422003", "03017620422003"),
        ("0099999999999", "099999999999"),
    ]


async def test_refresh_library_foods_in_background_zero_db_on_http_and_ignores_errors() -> (
    None
):
    from fastapi import BackgroundTasks

    active_db = 0
    upserted: list[tuple[Any, ...]] = []
    active_during_http: list[int] = []
    looked_up: list[str] = []

    class _MiniCursor:
        async def __aenter__(self) -> Self:
            return self

        async def __aexit__(self, *_exc: object) -> None:
            return None

        async def execute(self, sql: str, params: tuple[Any, ...] = ()) -> None:
            if "upsert_food_library" in sql:
                if params[0] == "12345678":
                    raise psycopg.OperationalError("transient db blip")
                upserted.append(params)

    class _MiniConn:
        @asynccontextmanager
        async def transaction(self):
            yield

        async def execute(self, _sql: str, _params: tuple[Any, ...] = ()) -> None:
            return None

        def cursor(self) -> _MiniCursor:
            return _MiniCursor()

    class _MiniPool:
        @asynccontextmanager
        async def connection(self):
            nonlocal active_db
            active_db += 1
            try:
                yield _MiniConn()
            finally:
                active_db -= 1

    class _MiniOffClient:
        async def lookup_barcode(self, barcode: str) -> BarcodeLookupCacheEntry:
            looked_up.append(barcode)
            active_during_http.append(active_db)
            if barcode == "8000000000001":
                raise ExternalServiceUnavailableError()
            if barcode == "8000000000002":
                return BarcodeLookupCacheEntry(None, "Stub", None, 0.0)
            return BarcodeLookupCacheEntry(
                food=_sample_off_food(off_code=barcode, barcode=barcode),
                prefill_name=None,
                prefill_brand=None,
                expires_at=0.0,
            )

    uid = uuid4()
    user = AuthenticatedUser(
        user_id=uid,
        aud="authenticated",
        role="authenticated",
        raw_claims={"sub": str(uid), "aud": "authenticated", "role": "authenticated"},
    )
    request_no_client = SimpleNamespace(app=SimpleNamespace(state=SimpleNamespace()))
    await refresh_library_foods_in_background(
        request_no_client,  # type: ignore[arg-type]
        user,
        ("3017620422003",),
    )
    assert looked_up == []

    request = SimpleNamespace(
        app=SimpleNamespace(
            state=SimpleNamespace(db_pool=_MiniPool(), off_client=_MiniOffClient())
        )
    )
    tasks = BackgroundTasks()
    schedule_library_refresh(tasks, request, user, ())  # type: ignore[arg-type]
    assert tasks.tasks == []

    barcodes = (
        "../x",  # rejected by defense-in-depth validate_barcode before lookup_barcode
        "8000000000001",  # OFF down -> ignored
        "8000000000002",  # OFF not found / stub -> skipped
        "12345678",  # DB error on upsert -> ignored
        "3017620422003",  # succeeds!
    )
    schedule_library_refresh(tasks, request, user, barcodes)  # type: ignore[arg-type]
    assert len(tasks.tasks) == 1
    await tasks()

    assert looked_up == [
        "8000000000001",
        "8000000000002",
        "12345678",
        "3017620422003",
    ]
    assert active_during_http == [0, 0, 0, 0]
    assert [row[0] for row in upserted] == ["3017620422003"]


# --------------------------------------------- local Supabase PostgreSQL (FORCE RLS)

_requires_local_db = pytest.mark.skipif(
    not is_local_supabase_postgres_reachable(),
    reason="Local Supabase PostgreSQL on 127.0.0.1:54322 is unreachable.",
)


@asynccontextmanager
async def _rls_tx(conn: psycopg.AsyncConnection[Any], user_id: UUID):
    async with conn.transaction():
        await _set_rls_context(conn, user_id)
        yield conn


@_requires_local_db
async def test_search_library_foods_matches_name_and_brand_in_postgres() -> None:
    user_id = uuid4()
    token = f"zq{uuid4().hex[:10]}"
    codes = [f"{token}-{index}" for index in range(3)]
    foods = [
        NormalizedOffFood(
            off_code=code,
            barcode=None,
            name=name,
            brand=brand,
            kcal_per_100g=Decimal("100.00"),
            protein_g_per_100g=Decimal("10.00"),
            carbs_g_per_100g=Decimal("10.00"),
            fat_g_per_100g=Decimal("2.00"),
            image_url=None,
        )
        for code, name, brand in (
            (codes[0], f"{token} 100%_!", None),
            (codes[1], f"{token} 100xy!", None),
            (codes[2], "Plain", token.upper()),
        )
    ]

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_id)
        try:
            async with (
                await psycopg.AsyncConnection.connect(
                    get_local_database_url(), autocommit=True
                ) as conn,
                _rls_tx(conn, user_id),
            ):
                for food in foods:
                    await upsert_food_library(conn, food)

                async def found(query: str, limit: int = 25) -> set[str]:
                    rows = await search_library_foods(conn, query, limit)
                    return {row.off_code for row in rows}

                assert await found(token) == set(codes)
                assert await found(f"{token} 100%") == {codes[0]}
                assert await found(f"{token} 100%_!") == {codes[0]}
                assert await found(f"{token} 100_") == set()
                assert len(await found(token, 2)) == 2
        finally:
            await admin_conn.execute(
                "DELETE FROM app.food_library WHERE off_code = ANY(%s)", (codes,)
            )
            await delete_auth_user(admin_conn, user_id)


@_requires_local_db
async def test_food_catalog_round_trip_and_freshness_boundary_in_postgres() -> None:
    user_id = uuid4()
    code_12 = "019999888877"
    code_13 = "0019999888877"
    food_12 = NormalizedOffFood(
        off_code=code_12,
        barcode=code_12,
        name="Canonical 12 Oats",
        brand=None,
        kcal_per_100g=Decimal("365.00"),
        protein_g_per_100g=Decimal("12.00"),
        carbs_g_per_100g=Decimal("60.00"),
        fat_g_per_100g=Decimal("7.00"),
        image_url=None,
    )
    food_13 = NormalizedOffFood(
        off_code=code_13,
        barcode=code_13,
        name="Canonical 13 Oats",
        brand="Brand 13",
        kcal_per_100g=Decimal("370.00"),
        protein_g_per_100g=Decimal("13.00"),
        carbs_g_per_100g=Decimal("61.00"),
        fat_g_per_100g=Decimal("7.50"),
        image_url="https://images.openfoodfacts.org/images/products/test.jpg",
    )

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_id)
        try:
            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn:
                async with _rls_tx(conn, user_id):
                    await upsert_food_library(conn, food_12)
                    await upsert_personal_food(conn, user_id, food_12.off_code)

                    # 13-digit scan matches 12-digit stored row cleanly.
                    matched_from_13 = await find_library_food_by_barcode(conn, code_13)
                    assert matched_from_13 is not None
                    assert matched_from_13.off_code == code_12
                    assert matched_from_13.is_fresh is True

                    # Upsert a second row with 13-digit off_code; exact off_code wins tie.
                    await upsert_food_library(conn, food_13)
                    exact_12 = await find_library_food_by_barcode(conn, code_12)
                    exact_13 = await find_library_food_by_barcode(conn, code_13)
                    assert exact_12 is not None and exact_12.off_code == code_12
                    assert exact_13 is not None and exact_13.off_code == code_13

                # Verify personal_foods row exists for user_id.
                async with _rls_tx(conn, user_id):
                    cur = await conn.execute(
                        "SELECT off_code FROM app.personal_foods WHERE user_id = %s",
                        (user_id,),
                    )
                    assert await cur.fetchall() == [(code_12,)]

                # Exact 30-day boundary (within one transaction where now() is constant)
                # and just over 30 days.
                async with _rls_tx(conn, user_id):
                    tx_now_row = await (
                        await conn.execute("SELECT pg_catalog.now()")
                    ).fetchone()
                    assert tx_now_row is not None
                    tx_now = tx_now_row[0]
                    await admin_conn.execute(
                        "UPDATE app.food_library SET fetched_at = %s WHERE off_code = %s",
                        (tx_now - timedelta(days=30), code_12),
                    )
                    at_30_days = await find_library_food_by_barcode(conn, code_12)
                    assert at_30_days is not None
                    assert at_30_days.is_fresh is True

                    await admin_conn.execute(
                        "UPDATE app.food_library SET fetched_at = %s WHERE off_code = %s",
                        (tx_now - timedelta(days=30, microseconds=1), code_12),
                    )
                    over_30_days = await find_library_food_by_barcode(conn, code_12)
                    assert over_30_days is not None
                    assert over_30_days.is_fresh is False
        finally:
            await admin_conn.execute(
                "DELETE FROM app.food_library WHERE off_code = ANY(%s)",
                ([code_12, code_13],),
            )
            await delete_auth_user(admin_conn, user_id)
