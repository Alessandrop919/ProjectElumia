from collections.abc import AsyncIterator, Callable, Iterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any, Self
from uuid import UUID, uuid4

import httpx
import psycopg
import pytest
from conftest import (
    ES256KeyPair,
    FakeClock,
    delete_auth_user,
    get_local_admin_database_url,
    get_local_database_url,
    is_local_supabase_postgres_reachable,
    seed_auth_user,
)
from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg_pool import AsyncConnectionPool
from test_workouts import _auth_headers, _make_jwks_client

from api.main import create_app
from api.routers import nutrition_diary

_BASE_TIME = datetime(2026, 12, 19, 8, 0, 0, tzinfo=UTC)
# 2026-12-19T23:30Z is already 2026-12-20 in Europe/Rome and still 12-19 in UTC.
_PINNED_NOW = datetime(2026, 12, 19, 23, 30, 0, tzinfo=UTC)
_SLOTS = ["breakfast", "lunch", "dinner", "snacks"]


@dataclass
class _StoredEntry:
    id: UUID
    user_id: UUID
    entry_date: date
    meal_slot: str
    source_type: str
    custom_food_id: UUID | None
    off_code: str | None
    food_name: str
    brand: str | None
    barcode: str | None
    per_100g: tuple[Decimal, Decimal, Decimal, Decimal]
    quantity_g: Decimal
    created_at: datetime
    updated_at: datetime

    def row(self) -> tuple[Any, ...]:
        return (
            self.id,
            self.entry_date,
            self.meal_slot,
            self.source_type,
            self.custom_food_id,
            self.off_code,
            self.food_name,
            self.brand,
            self.barcode,
            *self.per_100g,
            self.quantity_g,
            self.created_at,
            self.updated_at,
        )


@dataclass
class _FakeStore:
    profiles: dict[UUID, str] = field(default_factory=dict)
    targets: dict[UUID, tuple[Any, ...]] = field(default_factory=dict)
    custom_foods: dict[UUID, tuple[UUID, tuple[Any, ...]]] = field(default_factory=dict)
    entries: dict[UUID, _StoredEntry] = field(default_factory=dict)
    count_override: int | None = None
    tick: int = 0

    def now(self) -> datetime:
        self.tick += 1
        return _BASE_TIME + timedelta(seconds=self.tick)


class _FakeCursor:
    def __init__(self, conn: "_FakeConnection") -> None:
        self._conn = conn
        self._row: tuple[Any, ...] | None = None
        self._rows: list[tuple[Any, ...]] = []

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(self, *_exc: object) -> None:
        return None

    async def fetchone(self) -> tuple[Any, ...] | None:
        return self._row

    async def fetchall(self) -> list[tuple[Any, ...]]:
        return self._rows

    async def execute(self, query: str, params: tuple[Any, ...] = ()) -> None:
        conn = self._conn
        assert conn.role_set, "SET LOCAL ROLE authenticated must execute first."
        normalized = " ".join(query.split()).upper()
        conn.cursor_statements.append((normalized, params))
        store = conn.store
        uid = conn.current_user_id
        owned = [e for e in store.entries.values() if e.user_id == uid]
        self._row = None
        self._rows = []
        if "PG_ADVISORY_XACT_LOCK" in normalized:
            return
        if "FROM APP.PROFILES" in normalized:
            assert params == (uid,)
            tz = store.profiles.get(uid)
            self._row = (tz,) if tz is not None else None
        elif normalized.startswith("INSERT INTO APP.NUTRITION_TARGETS"):
            assert "ON CONFLICT (USER_ID) DO UPDATE" in normalized
            user_id, *values = params
            assert user_id == uid
            existing = store.targets.get(uid)
            created = existing[4] if existing is not None else store.now()
            store.targets[uid] = (*values, created, store.now())
            self._row = store.targets[uid]
        elif "FROM APP.NUTRITION_TARGETS" in normalized:
            assert params == (uid,)
            self._row = store.targets.get(uid)
        elif normalized.startswith("SELECT COUNT(*)"):
            matching = [e for e in owned if e.entry_date == params[0]]
            count = store.count_override
            self._row = (count if count is not None else len(matching),)
        elif "FROM APP.CUSTOM_FOODS" in normalized:
            assert "FOR KEY SHARE" in normalized
            food = store.custom_foods.get(params[0])
            self._row = food[1] if food is not None and food[0] == uid else None
        elif normalized.startswith("INSERT INTO APP.NUTRITION_DIARY_ENTRIES"):
            user_id, entry_date, slot, source, cf_id, off_code, *rest = params
            name, brand, barcode, kcal, prot, carbs, fat, qty = rest
            assert user_id == uid
            now = store.now()
            entry = _StoredEntry(
                id=uuid4(),
                user_id=user_id,
                entry_date=entry_date,
                meal_slot=slot,
                source_type=source,
                custom_food_id=cf_id,
                off_code=off_code,
                food_name=name,
                brand=brand,
                barcode=barcode,
                per_100g=(Decimal(kcal), Decimal(prot), Decimal(carbs), Decimal(fat)),
                quantity_g=Decimal(qty),
                created_at=now,
                updated_at=now,
            )
            store.entries[entry.id] = entry
            self._row = entry.row()
        elif normalized.startswith("UPDATE APP.NUTRITION_DIARY_ENTRIES"):
            quantity, slot, entry_id = params
            entry = next((e for e in owned if e.id == entry_id), None)
            if entry is None:
                return
            if quantity is not None:
                entry.quantity_g = quantity
            if slot is not None:
                entry.meal_slot = slot
            entry.updated_at = store.now()
            self._row = entry.row()
        elif normalized.startswith("DELETE FROM APP.NUTRITION_DIARY_ENTRIES"):
            entry = next((e for e in owned if e.id == params[0]), None)
            if entry is not None:
                del store.entries[entry.id]
                self._row = (entry.id,)
        elif "FROM APP.NUTRITION_DIARY_ENTRIES" in normalized:
            assert "ORDER BY CREATED_AT ASC, ID ASC" in normalized
            matching = [e for e in owned if e.entry_date == params[0]]
            matching.sort(key=lambda e: (e.created_at, e.id.int))
            self._rows = [e.row() for e in matching]
        else:
            raise AssertionError(f"Unexpected SQL: {normalized}")


class _FakeConnection:
    def __init__(self, store: _FakeStore) -> None:
        self.store = store
        self.cursor_statements: list[tuple[str, tuple[Any, ...]]] = []
        self.current_user_id: UUID | None = None
        self.role_set = False

    @asynccontextmanager
    async def transaction(self) -> AsyncIterator[None]:
        yield

    async def execute(self, query: str, params: tuple[Any, ...] = ()) -> None:
        if "request.jwt.claim.sub" in query:
            self.current_user_id = UUID(params[1])
        if "SET LOCAL ROLE authenticated" in query:
            self.role_set = True

    def cursor(self) -> _FakeCursor:
        return _FakeCursor(self)


class _FakePool:
    def __init__(self, store: _FakeStore) -> None:
        self.store = store
        self.checkout_count = 0
        self.last_conn: _FakeConnection | None = None

    @asynccontextmanager
    async def connection(self) -> AsyncIterator[_FakeConnection]:
        self.checkout_count += 1
        conn = _FakeConnection(self.store)
        self.last_conn = conn
        yield conn


def _build_app(jwks_client: Any, db_pool: Any) -> FastAPI:
    test_app = create_app(cors_origins=[])
    test_app.include_router(nutrition_diary.router)
    test_app.state.jwks_client = jwks_client
    test_app.state.db_pool = db_pool
    return test_app


@pytest.fixture(autouse=True)
def pinned_now(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(nutrition_diary, "_utc_now", lambda: _PINNED_NOW)


@pytest.fixture
def store() -> _FakeStore:
    return _FakeStore()


@pytest.fixture
def pool(store: _FakeStore) -> _FakePool:
    return _FakePool(store)


@pytest.fixture
def user_id() -> UUID:
    return uuid4()


@pytest.fixture
def jwks_client(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> Any:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    return _make_jwks_client(transport, fake_clock)


@pytest.fixture
def client(
    jwks_client: Any, pool: _FakePool, user_id: UUID, es256_keypair: ES256KeyPair
) -> Iterator[TestClient]:
    with TestClient(_build_app(jwks_client, pool)) as test_client:
        test_client.headers.update(_auth_headers(es256_keypair, user_id))
        yield test_client


def _targets_body(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "calories_kcal": 2200,
        "protein_g": 165.0,
        "carbs_g": 230.0,
        "fat_g": 65.0,
    }
    body.update(overrides)
    return body


def _off_entry(
    entry_date: str = "2026-12-19", slot: str = "breakfast", quantity: float = 170.0
) -> dict[str, Any]:
    return {
        "entry_date": entry_date,
        "meal_slot": slot,
        "item": {
            "source_type": "open_food_facts",
            "off_code": "8001234567890",
            "snapshot": {
                "food_name": "Greek Yogurt 0%",
                "brand": "Fage",
                "barcode": "8001234567890",
                "calories_kcal_100g": 59.0,
                "protein_g_100g": 10.3,
                "carbs_g_100g": 3.6,
                "fat_g_100g": 0.4,
            },
            "quantity_g": quantity,
        },
    }


def _custom_entry(food_id: UUID, slot: str = "lunch") -> dict[str, Any]:
    return {
        "entry_date": "2026-12-19",
        "meal_slot": slot,
        "item": {
            "source_type": "custom",
            "custom_food_id": str(food_id),
            "quantity_g": 50.0,
        },
    }


def _zero() -> dict[str, float]:
    return {"calories_kcal": 0.0, "protein_g": 0.0, "carbs_g": 0.0, "fat_g": 0.0}


# ------------------------------------------------------------------------------ targets


def test_unconfigured_targets_return_200_never_404(client: TestClient) -> None:
    resp = client.get("/v1/nutrition/targets")
    assert resp.status_code == 200
    assert resp.json() == {"configured": False, "targets": None}

    summary = client.get("/v1/nutrition/summary")
    assert summary.status_code == 200
    body = summary.json()
    assert body["targets_configured"] is False
    assert body["targets"] is None
    assert body["consumed"] == _zero()
    assert body["entry_count"] == 0


def test_upsert_targets_inserts_then_updates(
    client: TestClient, store: _FakeStore, user_id: UUID
) -> None:
    first = client.put("/v1/nutrition/targets", json=_targets_body())
    assert first.status_code == 200
    created = first.json()
    assert (created["calories_kcal"], created["protein_g"]) == (2200, 165.0)

    second = client.put(
        "/v1/nutrition/targets", json=_targets_body(calories_kcal=2500, fat_g=70.5)
    )
    assert second.status_code == 200
    assert second.json()["calories_kcal"] == 2500
    assert second.json()["fat_g"] == 70.5
    assert second.json()["created_at"] == created["created_at"]
    assert len(store.targets) == 1 and user_id in store.targets

    got = client.get("/v1/nutrition/targets").json()
    assert got["configured"] is True
    assert got["targets"]["calories_kcal"] == 2500


# ---------------------------------------------------------------------- timezone & today


@pytest.mark.parametrize("raw_tz", [None, "", "  ", "Mars/Olympus", "../etc/passwd"])
def test_invalid_or_missing_timezone_falls_back_to_utc(
    client: TestClient, store: _FakeStore, user_id: UUID, raw_tz: str | None
) -> None:
    if raw_tz is not None:
        store.profiles[user_id] = raw_tz
    summary = client.get("/v1/nutrition/summary")
    assert summary.status_code == 200
    assert summary.json()["timezone"] == "UTC"
    assert summary.json()["date"] == "2026-12-19"

    day = client.get("/v1/nutrition/diary")
    assert day.status_code == 200
    assert (day.json()["timezone"], day.json()["today_date"]) == ("UTC", "2026-12-19")


def test_today_resolves_in_profile_timezone(
    client: TestClient, store: _FakeStore, user_id: UUID
) -> None:
    store.profiles[user_id] = " Europe/Rome "
    client.post("/v1/nutrition/diary/entries", json=_off_entry("2026-12-20"))
    client.post("/v1/nutrition/diary/entries", json=_off_entry("2026-12-19"))

    summary = client.get("/v1/nutrition/summary").json()
    assert (summary["timezone"], summary["date"]) == ("Europe/Rome", "2026-12-20")
    assert summary["entry_count"] == 1

    day = client.get("/v1/nutrition/diary").json()
    assert (day["today_date"], day["date"]) == ("2026-12-20", "2026-12-20")

    other = client.get("/v1/nutrition/diary", params={"date": "2026-12-19"}).json()
    assert (other["today_date"], other["date"]) == ("2026-12-20", "2026-12-19")


# ------------------------------------------------------------------------- diary day


def test_diary_day_returns_all_four_slots_in_canonical_order(
    client: TestClient, store: _FakeStore, user_id: UUID
) -> None:
    empty = client.get("/v1/nutrition/diary", params={"date": "2026-12-19"}).json()
    assert [s["meal_slot"] for s in empty["slots"]] == _SLOTS
    assert all(s["entries"] == [] and s["subtotal"] == _zero() for s in empty["slots"])
    assert empty["consumed"] == _zero()
    assert empty["targets_configured"] is False

    client.put("/v1/nutrition/targets", json=_targets_body())
    client.post("/v1/nutrition/diary/entries", json=_off_entry(slot="snacks"))
    client.post("/v1/nutrition/diary/entries", json=_off_entry(slot="breakfast"))
    client.post(
        "/v1/nutrition/diary/entries", json=_off_entry(slot="breakfast", quantity=30.0)
    )

    day = client.get("/v1/nutrition/diary", params={"date": "2026-12-19"}).json()
    assert [s["meal_slot"] for s in day["slots"]] == _SLOTS
    breakfast, lunch, dinner, snacks = day["slots"]
    assert [e["quantity_g"] for e in breakfast["entries"]] == [170.0, 30.0]
    assert lunch["entries"] == [] and dinner["entries"] == []
    assert len(snacks["entries"]) == 1
    # 170 g of a 59 kcal / 10.3 P / 3.6 C / 0.4 F per 100 g product.
    assert breakfast["entries"][0]["consumed"] == {
        "calories_kcal": 100.3,
        "protein_g": 17.5,
        "carbs_g": 6.1,
        "fat_g": 0.7,
    }
    # 200 g total: unrounded sum then round once (0.8 fat, not 0.7 + 0.1 rounding).
    assert breakfast["subtotal"] == {
        "calories_kcal": 118.0,
        "protein_g": 20.6,
        "carbs_g": 7.2,
        "fat_g": 0.8,
    }
    assert day["consumed"]["calories_kcal"] == 218.3
    assert day["targets_configured"] is True
    assert day["targets"]["calories_kcal"] == 2200


def test_daily_totals_sum_unrounded_contributions(client: TestClient) -> None:
    # 3 x 0.15 g fat (37.5 g of 0.4 g/100g) each rounds to 0.2 but sums to 0.45 -> 0.5.
    for _ in range(3):
        client.post("/v1/nutrition/diary/entries", json=_off_entry(quantity=37.5))
    summary = client.get("/v1/nutrition/summary").json()
    assert summary["entry_count"] == 3
    assert summary["consumed"]["fat_g"] == 0.5


# ---------------------------------------------------------------------- diary entries


def test_create_off_entry_persists_inline_snapshot(
    client: TestClient, store: _FakeStore, pool: _FakePool, user_id: UUID
) -> None:
    resp = client.post("/v1/nutrition/diary/entries", json=_off_entry())
    assert resp.status_code == 201
    body = resp.json()
    assert body["source_type"] == "open_food_facts"
    assert body["off_code"] == "8001234567890"
    assert body["custom_food_id"] is None
    assert body["food_name"] == "Greek Yogurt 0%"
    assert body["calories_kcal_100g"] == 59.0
    assert body["consumed"]["calories_kcal"] == 100.3

    assert pool.last_conn is not None
    lock_sql, lock_params = pool.last_conn.cursor_statements[0]
    assert "HASHTEXTEXTENDED( 'APP.NUTRITION_DIARY_ENTRIES:'" in lock_sql
    assert lock_params == (user_id, date(2026, 12, 19))
    assert pool.last_conn.cursor_statements[1][0].startswith("SELECT COUNT(*)")
    stored = next(iter(store.entries.values()))
    assert stored.per_100g == (
        Decimal("59.0"),
        Decimal("10.3"),
        Decimal("3.6"),
        Decimal("0.4"),
    )


def test_create_custom_entry_snapshots_owned_custom_food(
    client: TestClient, store: _FakeStore, user_id: UUID
) -> None:
    food_id = uuid4()
    store.custom_foods[food_id] = (
        user_id,
        (
            "Overnight Oats",
            None,
            None,
            Decimal("150.50"),
            Decimal("6.25"),
            Decimal("24.00"),
            Decimal("3.00"),
        ),
    )
    resp = client.post("/v1/nutrition/diary/entries", json=_custom_entry(food_id))
    assert resp.status_code == 201
    body = resp.json()
    assert body["source_type"] == "custom"
    assert body["custom_food_id"] == str(food_id)
    assert body["off_code"] is None
    assert body["food_name"] == "Overnight Oats"
    assert body["protein_g_100g"] == 6.25
    assert body["consumed"] == {
        "calories_kcal": 75.3,
        "protein_g": 3.1,
        "carbs_g": 12.0,
        "fat_g": 1.5,
    }


def test_create_custom_entry_returns_422_when_food_missing_or_foreign(
    client: TestClient, store: _FakeStore
) -> None:
    foreign_id = uuid4()
    store.custom_foods[foreign_id] = (uuid4(), ("X", None, None, *(Decimal(1),) * 4))
    for food_id in (uuid4(), foreign_id):
        resp = client.post("/v1/nutrition/diary/entries", json=_custom_entry(food_id))
        assert resp.status_code == 422
        error = resp.json()["error"]
        assert error["code"] == "validation_error"
        assert error["details"][0]["loc"] == ["body", "item", "custom_food_id"]
    assert store.entries == {}


def test_daily_entry_cap_returns_409(client: TestClient, store: _FakeStore) -> None:
    store.count_override = 100
    resp = client.post("/v1/nutrition/diary/entries", json=_off_entry())
    assert resp.status_code == 409
    assert resp.json()["error"] == {
        "code": "conflict",
        "message": "Maximum of 100 diary entries per day reached.",
        "details": None,
    }
    assert store.entries == {}

    store.count_override = 99
    assert (
        client.post("/v1/nutrition/diary/entries", json=_off_entry()).status_code == 201
    )


def test_update_and_delete_entry(client: TestClient, store: _FakeStore) -> None:
    created = client.post("/v1/nutrition/diary/entries", json=_off_entry()).json()
    url = f"/v1/nutrition/diary/entries/{created['id']}"

    moved = client.put(url, json={"meal_slot": "dinner"})
    assert moved.status_code == 200
    assert moved.json()["meal_slot"] == "dinner"
    assert moved.json()["quantity_g"] == 170.0

    resized = client.put(url, json={"quantity_g": 100.0})
    assert resized.status_code == 200
    assert resized.json()["meal_slot"] == "dinner"
    assert resized.json()["consumed"]["calories_kcal"] == 59.0
    assert resized.json()["food_name"] == "Greek Yogurt 0%"

    deleted = client.delete(url)
    assert deleted.status_code == 204
    assert deleted.content == b""
    assert store.entries == {}


def test_unknown_entry_ids_return_404(client: TestClient, store: _FakeStore) -> None:
    foreign = client.post("/v1/nutrition/diary/entries", json=_off_entry()).json()
    store.entries[UUID(foreign["id"])].user_id = uuid4()
    for entry_id in (str(uuid4()), foreign["id"]):
        url = f"/v1/nutrition/diary/entries/{entry_id}"
        put = client.put(url, json={"quantity_g": 10.0})
        assert put.status_code == 404
        assert put.json()["error"]["code"] == "not_found"
        delete = client.delete(url)
        assert delete.status_code == 404
        assert delete.json()["error"]["code"] == "not_found"


@pytest.mark.parametrize(
    ("method", "path", "kwargs"),
    [
        ("PUT", "/v1/nutrition/targets", {"json": _targets_body(calories_kcal=499)}),
        ("PUT", "/v1/nutrition/targets", {"json": _targets_body(protein_g=10.25)}),
        ("PUT", "/v1/nutrition/targets", {"json": _targets_body(extra=1)}),
        ("GET", "/v1/nutrition/diary", {"params": {"date": "1999-12-31"}}),
        ("GET", "/v1/nutrition/diary", {"params": {"date": "2101-01-01"}}),
        ("GET", "/v1/nutrition/diary", {"params": {"date": "not-a-date"}}),
        ("POST", "/v1/nutrition/diary/entries", {"json": _off_entry("1999-01-01")}),
        ("POST", "/v1/nutrition/diary/entries", {"json": _off_entry(slot="brunch")}),
        ("POST", "/v1/nutrition/diary/entries", {"json": _off_entry(quantity=0.05)}),
        (
            "POST",
            "/v1/nutrition/diary/entries",
            {
                "json": {
                    **_custom_entry(uuid4()),
                    "item": {
                        **_custom_entry(uuid4())["item"],
                        "calories_kcal_100g": 1,
                    },
                }
            },
        ),
        ("PUT", f"/v1/nutrition/diary/entries/{uuid4()}", {"json": {}}),
        ("PUT", "/v1/nutrition/diary/entries/not-a-uuid", {"json": {"quantity_g": 1}}),
        ("DELETE", "/v1/nutrition/diary/entries/not-a-uuid", {}),
    ],
)
def test_validation_fails_before_any_query(
    client: TestClient,
    pool: _FakePool,
    method: str,
    path: str,
    kwargs: dict[str, Any],
) -> None:
    resp = client.request(method, path, **kwargs)
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "validation_error"
    assert pool.last_conn is None or pool.last_conn.cursor_statements == []


def test_nutrition_diary_requires_authentication_before_db(
    client: TestClient, pool: _FakePool
) -> None:
    del client.headers["Authorization"]
    item = f"/v1/nutrition/diary/entries/{uuid4()}"
    for method, url, kwargs in (
        ("GET", "/v1/nutrition/targets", {}),
        ("PUT", "/v1/nutrition/targets", {"json": _targets_body()}),
        ("GET", "/v1/nutrition/summary", {}),
        ("GET", "/v1/nutrition/diary", {}),
        ("POST", "/v1/nutrition/diary/entries", {"json": _off_entry()}),
        ("PUT", item, {"json": {"quantity_g": 10.0}}),
        ("DELETE", item, {}),
    ):
        resp = client.request(method, url, **kwargs)
        assert resp.status_code == 401
        assert resp.json()["error"]["code"] == "unauthorized"
    assert pool.checkout_count == 0


def test_nutrition_diary_openapi_operations_and_documented_errors(
    jwks_client: Any, pool: _FakePool
) -> None:
    paths = _build_app(jwks_client, pool).openapi()["paths"]
    item = "/v1/nutrition/diary/entries/{entry_id}"
    common = {"401", "422", "500", "503"}
    for path, method, operation_id, statuses in (
        ("/v1/nutrition/targets", "get", "getNutritionTargets", {"200"}),
        ("/v1/nutrition/targets", "put", "upsertNutritionTargets", {"200"}),
        ("/v1/nutrition/summary", "get", "getNutritionDailySummary", {"200"}),
        ("/v1/nutrition/diary", "get", "getNutritionDiaryDay", {"200"}),
        (
            "/v1/nutrition/diary/entries",
            "post",
            "createNutritionDiaryEntry",
            {"201", "409"},
        ),
        (item, "put", "updateNutritionDiaryEntry", {"200", "404"}),
        (item, "delete", "deleteNutritionDiaryEntry", {"204", "404"}),
    ):
        operation = paths[path][method]
        assert operation["operationId"] == operation_id
        assert set(operation["responses"]) == statuses | common
    diary_params = paths["/v1/nutrition/diary"]["get"]["parameters"]
    assert [p["name"] for p in diary_params] == ["date"]


# --------------------------------------------- local Supabase PostgreSQL (FORCE RLS)

_requires_local_db = pytest.mark.skipif(
    not is_local_supabase_postgres_reachable(),
    reason="Local Supabase PostgreSQL on 127.0.0.1:54322 is unreachable.",
)


@_requires_local_db
async def test_nutrition_diary_against_local_postgres_rls(
    jwks_client: Any, es256_keypair: ES256KeyPair
) -> None:
    db_pool = AsyncConnectionPool(
        conninfo=get_local_database_url(),
        open=False,
        min_size=1,
        max_size=2,
        timeout=5.0,
        kwargs={"prepare_threshold": None, "options": "-c statement_timeout=5000"},
    )
    test_app = _build_app(jwks_client, db_pool)
    users = (uuid4(), uuid4())
    headers_a, headers_b = (_auth_headers(es256_keypair, uid) for uid in users)

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        try:
            await db_pool.open()
            for uid in users:
                await seed_auth_user(admin_conn, user_id=uid)
            avatar = "https://api.dicebear.com/9.x/shapes/png?seed=diary&size=128"
            await admin_conn.execute(
                "INSERT INTO app.profiles (id, display_name, avatar_url, timezone) "
                "VALUES (%s, 'Diary A', %s, 'Europe/Rome'), "
                "(%s, 'Diary B', %s, 'Bad/Zone')",
                (users[0], avatar, users[1], avatar),
            )
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=test_app),
                base_url="http://testserver",
            ) as api:
                unconfigured = await api.get("/v1/nutrition/targets", headers=headers_a)
                assert unconfigured.json() == {"configured": False, "targets": None}
                for _ in range(2):
                    put = await api.put(
                        "/v1/nutrition/targets",
                        headers=headers_a,
                        json=_targets_body(),
                    )
                    assert put.status_code == 200, put.text
                assert put.json()["protein_g"] == 165.0

                summary_b = (
                    await api.get("/v1/nutrition/summary", headers=headers_b)
                ).json()
                assert summary_b["timezone"] == "UTC"
                assert summary_b["targets_configured"] is False
                summary_a = (
                    await api.get("/v1/nutrition/summary", headers=headers_a)
                ).json()
                assert (summary_a["timezone"], summary_a["date"]) == (
                    "Europe/Rome",
                    "2026-12-20",
                )

                food_cur = await admin_conn.execute(
                    "INSERT INTO app.custom_foods (user_id, name, "
                    "calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g) "
                    "VALUES (%s, 'Oats', 389, 16.9, 66.3, 6.9) RETURNING id",
                    (users[0],),
                )
                food_id = await food_cur.fetchone()
                assert food_id is not None
                custom = await api.post(
                    "/v1/nutrition/diary/entries",
                    headers=headers_a,
                    json=_custom_entry(food_id[0]),
                )
                assert custom.status_code == 201, custom.text
                assert custom.json()["consumed"]["calories_kcal"] == 194.5
                foreign_food = await api.post(
                    "/v1/nutrition/diary/entries",
                    headers=headers_b,
                    json=_custom_entry(food_id[0]),
                )
                assert foreign_food.status_code == 422

                off = await api.post(
                    "/v1/nutrition/diary/entries", headers=headers_a, json=_off_entry()
                )
                assert off.status_code == 201, off.text
                entry_url = f"/v1/nutrition/diary/entries/{off.json()['id']}"

                day = (
                    await api.get(
                        "/v1/nutrition/diary",
                        headers=headers_a,
                        params={"date": "2026-12-19"},
                    )
                ).json()
                assert [s["meal_slot"] for s in day["slots"]] == _SLOTS
                assert [len(s["entries"]) for s in day["slots"]] == [1, 1, 0, 0]
                day_b = (
                    await api.get(
                        "/v1/nutrition/diary",
                        headers=headers_b,
                        params={"date": "2026-12-19"},
                    )
                ).json()
                assert all(s["entries"] == [] for s in day_b["slots"])

                assert (
                    await api.put(
                        entry_url, headers=headers_b, json={"quantity_g": 1.0}
                    )
                ).status_code == 404
                assert (await api.delete(entry_url, headers=headers_b)).status_code == (
                    404
                )

                moved = await api.put(
                    entry_url,
                    headers=headers_a,
                    json={"meal_slot": "snacks", "quantity_g": 100.0},
                )
                assert moved.status_code == 200, moved.text
                assert moved.json()["meal_slot"] == "snacks"
                assert moved.json()["consumed"]["calories_kcal"] == 59.0

                deleted = await api.delete(entry_url, headers=headers_a)
                assert deleted.status_code == 204
        finally:
            await db_pool.close()
            for uid in users:
                await delete_auth_user(admin_conn, uid)
