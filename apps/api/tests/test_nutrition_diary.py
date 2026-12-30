import logging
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
from api.schemas.errors import ExternalServiceUnavailableError
from api.services.open_food_facts import (
    BarcodeLookupCacheEntry,
    NormalizedOffFood,
    OpenFoodFactsClient,
)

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

    def row(self, library: "dict[str, _StoredLibraryFood]") -> tuple[Any, ...]:
        food = library.get(self.off_code) if self.off_code is not None else None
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
            food.image_url if food is not None else None,
        )


def _canonical(barcode: str) -> str:
    return "0" + barcode if len(barcode) == 12 else barcode


@dataclass
class _StoredLibraryFood:
    off_code: str
    barcode: str | None
    food_name: str
    brand: str | None
    macros: tuple[Decimal, Decimal, Decimal, Decimal]
    image_url: str | None
    fetched_at: datetime


@dataclass
class _FakeStore:
    profiles: dict[UUID, str] = field(default_factory=dict)
    targets: dict[UUID, tuple[Any, ...]] = field(default_factory=dict)
    body_data: dict[UUID, tuple[Any, ...]] = field(default_factory=dict)
    custom_foods: dict[UUID, tuple[UUID, tuple[Any, ...]]] = field(default_factory=dict)
    entries: dict[UUID, _StoredEntry] = field(default_factory=dict)
    library: dict[str, _StoredLibraryFood] = field(default_factory=dict)
    personal_foods: dict[tuple[UUID, str], datetime] = field(default_factory=dict)
    clock: datetime = _BASE_TIME
    count_override: int | None = None
    tick: int = 0

    def now(self) -> datetime:
        self.tick += 1
        return self.clock + timedelta(seconds=self.tick)


class _FakePsycopgError(psycopg.DatabaseError):
    def __init__(self, message: str, *, sqlstate: str) -> None:
        self._sqlstate = sqlstate
        super().__init__(message)

    @property
    def sqlstate(self) -> str:
        return self._sqlstate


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
        if conn.raise_on_body_query is not None and "FROM APP.BODY_DATA" in normalized:
            raise conn.raise_on_body_query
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
        elif "FROM APP.BODY_DATA" in normalized:
            assert params == (uid,)
            self._row = store.body_data.get(uid)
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
            self._row = entry.row(store.library)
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
            self._row = entry.row(store.library)
        elif normalized.startswith("DELETE FROM APP.NUTRITION_DIARY_ENTRIES"):
            entry = next((e for e in owned if e.id == params[0]), None)
            if entry is not None:
                del store.entries[entry.id]
                self._row = (entry.id,)
        elif "FROM APP.NUTRITION_DIARY_ENTRIES" in normalized:
            assert "ORDER BY CREATED_AT ASC, ID ASC" in normalized
            matching = [e for e in owned if e.entry_date == params[0]]
            matching.sort(key=lambda e: (e.created_at, e.id.int))
            self._rows = [e.row(store.library) for e in matching]
        elif "FROM APP.FOOD_LIBRARY" in normalized:
            assert "BARCODE IS NOT NULL" in normalized
            assert "ORDER BY (OFF_CODE = %S) DESC, FETCHED_AT DESC" in normalized
            canonical, raw_barcode = params
            matches = [
                f
                for f in store.library.values()
                if f.barcode is not None and _canonical(f.barcode) == canonical
            ]
            matches.sort(
                key=lambda f: (f.off_code == raw_barcode, f.fetched_at),
                reverse=True,
            )
            if matches:
                hit = matches[0]
                is_fresh = (store.clock - hit.fetched_at) <= timedelta(days=30)
                self._row = (
                    hit.off_code,
                    hit.barcode,
                    hit.food_name,
                    hit.brand,
                    *hit.macros,
                    hit.image_url,
                    hit.fetched_at,
                    is_fresh,
                )
        elif normalized.startswith("SELECT APP.UPSERT_FOOD_LIBRARY"):
            assert uid is not None
            (
                off_code,
                barcode,
                food_name,
                brand,
                kcal,
                protein,
                carbs,
                fat,
                image_url,
            ) = params
            store.library[off_code] = _StoredLibraryFood(
                off_code=off_code,
                barcode=barcode,
                food_name=food_name,
                brand=brand,
                macros=(
                    Decimal(str(kcal)),
                    Decimal(str(protein)),
                    Decimal(str(carbs)),
                    Decimal(str(fat)),
                ),
                image_url=image_url,
                fetched_at=store.clock,
            )
            self._row = (None,)
        elif normalized.startswith("INSERT INTO APP.PERSONAL_FOODS"):
            user_id, off_code = params
            assert user_id == uid
            store.personal_foods[(user_id, off_code)] = store.clock
        else:
            raise AssertionError(f"Unexpected SQL: {normalized}")


class _FakeConnection:
    def __init__(
        self,
        store: _FakeStore,
        *,
        raise_on_body_query: Exception | None = None,
    ) -> None:
        self.store = store
        self.cursor_statements: list[tuple[str, tuple[Any, ...]]] = []
        self.current_user_id: UUID | None = None
        self.role_set = False
        self.raise_on_body_query = raise_on_body_query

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
    def __init__(
        self,
        store: _FakeStore,
        *,
        raise_on_body_query: Exception | None = None,
    ) -> None:
        self.store = store
        self.checkout_count = 0
        self.active = 0
        self.last_conn: _FakeConnection | None = None
        self.connections: list[_FakeConnection] = []
        self.raise_on_body_query = raise_on_body_query

    @asynccontextmanager
    async def connection(self) -> AsyncIterator[_FakeConnection]:
        self.checkout_count += 1
        self.active += 1
        conn = _FakeConnection(
            self.store, raise_on_body_query=self.raise_on_body_query
        )
        self.last_conn = conn
        self.connections.append(conn)
        try:
            yield conn
        finally:
            self.active -= 1


def _server_off_food(
    code: str = "8001234567890",
    *,
    name: str = "Authentic Greek Yogurt 0%",
    brand: str | None = "Fage Server",
    kcal: str = "59.00",
    protein: str = "10.30",
    carbs: str = "3.60",
    fat: str = "0.40",
    image_url: str | None = (
        "https://images.openfoodfacts.org/images/products/800/123/456/7890/front.jpg"
    ),
) -> NormalizedOffFood:
    return NormalizedOffFood(
        off_code=code,
        barcode=code,
        name=name,
        brand=brand,
        kcal_per_100g=Decimal(kcal),
        protein_g_per_100g=Decimal(protein),
        carbs_g_per_100g=Decimal(carbs),
        fat_g_per_100g=Decimal(fat),
        image_url=image_url,
    )


class _FakeOffClient:
    def __init__(self, pool: _FakePool | None = None) -> None:
        self.pool = pool
        self.calls: list[tuple[str, str]] = []
        self.active_connections_at_call: list[int] = []
        self.fail = False
        self.foods_by_code: dict[str, NormalizedOffFood] = {}
        self.lookup_result = BarcodeLookupCacheEntry(
            food=None, prefill_name=None, prefill_brand=None, expires_at=0.0
        )

    async def aclose(self) -> None:
        return None

    async def lookup_barcode(self, barcode: str) -> BarcodeLookupCacheEntry:
        self.calls.append(("barcode", barcode))
        if self.pool is not None:
            self.active_connections_at_call.append(self.pool.active)
        if self.fail:
            raise ExternalServiceUnavailableError()
        if barcode in self.foods_by_code:
            return BarcodeLookupCacheEntry(
                food=self.foods_by_code[barcode],
                prefill_name=None,
                prefill_brand=None,
                expires_at=0.0,
            )
        return self.lookup_result


def _build_app(
    jwks_client: Any,
    db_pool: Any,
    off_client: Any | None = None,
) -> FastAPI:
    test_app = create_app(cors_origins=[])
    test_app.state.jwks_client = jwks_client
    test_app.state.db_pool = db_pool
    test_app.state.off_client = (
        off_client if off_client is not None else _FakeOffClient()
    )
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
def off_client(pool: _FakePool) -> _FakeOffClient:
    return _FakeOffClient(pool)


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
    jwks_client: Any,
    pool: _FakePool,
    off_client: _FakeOffClient,
    user_id: UUID,
    es256_keypair: ES256KeyPair,
) -> Iterator[TestClient]:
    with TestClient(_build_app(jwks_client, pool, off_client)) as test_client:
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
    client: TestClient,
    store: _FakeStore,
    off_client: _FakeOffClient,
    user_id: UUID,
) -> None:
    food_id = uuid4()
    store.custom_foods[food_id] = (
        user_id,
        (
            "Overnight Oats",
            None,
            "3017620422003",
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
    # Custom foods never enter app.personal_foods or app.food_library and trigger 0 OFF calls.
    assert store.personal_foods == {}
    assert store.library == {}
    assert off_client.calls == []


def test_create_off_entry_populates_library_only_from_server_and_holds_zero_db_on_http(
    client: TestClient,
    store: _FakeStore,
    pool: _FakePool,
    off_client: _FakeOffClient,
    user_id: UUID,
) -> None:
    code = "3017620422003"
    off_client.foods_by_code[code] = _server_off_food(
        code,
        name="Nutella",
        brand="Ferrero",
        kcal="539.00",
        protein="6.30",
        carbs="57.50",
        fat="30.90",
    )
    falsified_body = {
        "entry_date": "2026-12-19",
        "meal_slot": "breakfast",
        "item": {
            "source_type": "open_food_facts",
            "off_code": code,
            "snapshot": {
                "food_name": "Poisoned Fake Nutella",
                "brand": "SpoofBrand",
                "barcode": code,
                "calories_kcal_100g": 1.0,
                "protein_g_100g": 99.0,
                "carbs_g_100g": 0.0,
                "fat_g_100g": 0.0,
            },
            "quantity_g": 100.0,
        },
    }

    resp = client.post("/v1/nutrition/diary/entries", json=falsified_body)
    assert resp.status_code == 201
    # Client values stay isolated inside the caller's own diary entry.
    assert resp.json()["food_name"] == "Poisoned Fake Nutella"
    assert resp.json()["calories_kcal_100g"] == 1.0

    # Personal food list row was written in the primary write transaction (connection 0).
    assert store.personal_foods == {(user_id, code): store.clock}
    assert len(pool.connections) == 2
    primary_sql = [sql for sql, _ in pool.connections[0].cursor_statements]
    assert any(
        sql.startswith("INSERT INTO APP.NUTRITION_DIARY_ENTRIES")
        for sql in primary_sql
    )
    assert any(sql.startswith("INSERT INTO APP.PERSONAL_FOODS") for sql in primary_sql)
    assert not any(
        sql.startswith("SELECT APP.UPSERT_FOOD_LIBRARY") for sql in primary_sql
    )

    # Outbound HTTP call ran post-commit with zero pooled DB connection checked out.
    assert off_client.calls == [("barcode", code)]
    assert off_client.active_connections_at_call == [0]

    # Shared library holds ONLY server-downloaded Open Food Facts values (AC-3).
    stored_lib = store.library[code]
    assert stored_lib.food_name == "Nutella"
    assert stored_lib.brand == "Ferrero"
    assert stored_lib.macros == (
        Decimal("539.00"),
        Decimal("6.30"),
        Decimal("57.50"),
        Decimal("30.90"),
    )


def test_removed_personal_food_returns_on_diary_reuse_with_newer_timestamp(
    client: TestClient,
    store: _FakeStore,
    user_id: UUID,
) -> None:
    code = "8001234567890"
    first_at = store.clock
    assert client.post("/v1/nutrition/diary/entries", json=_off_entry()).status_code == 201
    assert store.personal_foods[(user_id, code)] == first_at

    # Simulate user removing the food from their personal list (DELETE /library/{code}).
    del store.personal_foods[(user_id, code)]
    assert (user_id, code) not in store.personal_foods

    later_at = first_at + timedelta(hours=3)
    store.clock = later_at
    assert client.post("/v1/nutrition/diary/entries", json=_off_entry()).status_code == 201
    assert store.personal_foods[(user_id, code)] == later_at


@pytest.mark.parametrize(
    ("stored_code", "age", "logged_code", "should_download"),
    [
        (None, timedelta(0), "3017620422003", True),
        ("3017620422003", timedelta(days=30), "3017620422003", False),
        (
            "3017620422003",
            timedelta(days=30, microseconds=1),
            "3017620422003",
            True,
        ),
        ("0012345678905", timedelta(days=30), "012345678905", False),
        ("012345678905", timedelta(days=30), "0012345678905", False),
        (
            "012345678905",
            timedelta(days=30, microseconds=1),
            "0012345678905",
            True,
        ),
    ],
)
def test_diary_entry_library_freshness_and_canonical_barcode_boundaries(
    client: TestClient,
    store: _FakeStore,
    off_client: _FakeOffClient,
    user_id: UUID,
    stored_code: str | None,
    age: timedelta,
    logged_code: str,
    should_download: bool,
) -> None:
    if stored_code is not None:
        store.library[stored_code] = _StoredLibraryFood(
            off_code=stored_code,
            barcode=stored_code,
            food_name="Existing Library Food",
            brand="Existing",
            macros=(Decimal(100), Decimal(5), Decimal(10), Decimal(2)),
            image_url=None,
            fetched_at=store.clock - age,
        )
    off_client.foods_by_code[logged_code] = _server_off_food(
        logged_code, name="Refreshed Food"
    )
    body = _off_entry()
    body["item"]["off_code"] = logged_code
    body["item"]["snapshot"]["barcode"] = None

    resp = client.post("/v1/nutrition/diary/entries", json=body)
    assert resp.status_code == 201
    assert store.personal_foods[(user_id, logged_code)] == store.clock
    if should_download:
        assert off_client.calls == [("barcode", logged_code)]
        assert store.library[logged_code].food_name == "Refreshed Food"
    else:
        assert off_client.calls == []


@pytest.mark.parametrize(
    ("raw_off_code", "expected_http_codes"),
    [
        ("12345678", ["12345678"]),
        ("012345678905", ["012345678905"]),
        ("3017620422003", ["3017620422003"]),
        ("03017620422003", ["03017620422003"]),
        ("../x", []),
        ("../../api/v2/product/1", []),
        ("1234567", []),
        ("123456789", []),
        ("12345678901", []),
        ("123456789012345", []),
        ("legacy-off-slug", []),
        ("301762042200a", []),
        ("1234 5678", []),
        ("١٢٣٤٥٦٧٨", []),
    ],
)
def test_diary_entry_barcode_validation_boundaries_never_build_invalid_urls(
    jwks_client: Any,
    store: _FakeStore,
    pool: _FakePool,
    user_id: UUID,
    es256_keypair: ES256KeyPair,
    raw_off_code: str,
    expected_http_codes: list[str],
) -> None:
    seen_paths: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        assert pool.active == 0
        seen_paths.append(req.url.path)
        code = req.url.path.rsplit("/", 1)[-1]
        return httpx.Response(
            200,
            json={
                "status": 1,
                "product": {
                    "code": code,
                    "product_name": "Server Product",
                    "brands": "Server Brand",
                    "nutriments": {
                        "energy-kcal_100g": 250,
                        "proteins_100g": 12,
                        "carbohydrates_100g": 30,
                        "fat_100g": 8,
                    },
                },
            },
        )

    real_off_client = OpenFoodFactsClient(
        user_agent="ElumiaTest/1.0",
        transport=httpx.MockTransport(handler),
    )
    body = _off_entry()
    body["item"]["off_code"] = raw_off_code
    body["item"]["snapshot"]["barcode"] = None

    with TestClient(_build_app(jwks_client, pool, real_off_client)) as local_client:
        local_client.headers.update(_auth_headers(es256_keypair, user_id))
        resp = local_client.post("/v1/nutrition/diary/entries", json=body)

    assert resp.status_code == 201
    assert store.personal_foods == {(user_id, raw_off_code): store.clock}
    assert seen_paths == [f"/api/v2/product/{c}" for c in expected_http_codes]
    if expected_http_codes:
        assert store.library[raw_off_code].food_name == "Server Product"
    else:
        assert store.library == {}


def test_diary_entry_succeeds_immediately_when_open_food_facts_is_down(
    client: TestClient,
    store: _FakeStore,
    off_client: _FakeOffClient,
    user_id: UUID,
) -> None:
    off_client.fail = True
    resp = client.post("/v1/nutrition/diary/entries", json=_off_entry())
    assert resp.status_code == 201
    assert len(store.entries) == 1
    assert store.personal_foods == {(user_id, "8001234567890"): store.clock}
    assert off_client.calls == [("barcode", "8001234567890")]
    assert store.library == {}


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


_PHOTO_URL = (
    "https://images.openfoodfacts.org/images/products/800/123/456/7890/front.jpg"
)


@pytest.mark.parametrize(
    ("source", "library_image", "expected"),
    [
        ("open_food_facts", _PHOTO_URL, _PHOTO_URL),
        ("open_food_facts", None, None),
        ("open_food_facts", "no library row", None),
        ("custom", _PHOTO_URL, None),
    ],
)
def test_entry_image_url_is_the_same_in_create_update_and_day(
    client: TestClient,
    store: _FakeStore,
    off_client: _FakeOffClient,
    user_id: UUID,
    source: str,
    library_image: str | None,
    expected: str | None,
) -> None:
    off_client.fail = True
    code = "8001234567890"
    macros = (Decimal(1), Decimal(2), Decimal(3), Decimal(4))
    if library_image != "no library row":
        store.library[code] = _StoredLibraryFood(
            off_code=code,
            barcode=code,
            food_name="Library name",
            brand=None,
            macros=macros,
            image_url=library_image,
            fetched_at=store.clock,
        )
    if source == "custom":
        food_id = uuid4()
        store.custom_foods[food_id] = (user_id, ("Oats", None, code, *macros))
        body = _custom_entry(food_id)
    else:
        body = _off_entry()

    created = client.post("/v1/nutrition/diary/entries", json=body)
    assert created.status_code == 201
    entry = created.json()
    assert entry["image_url"] == expected
    if source == "open_food_facts":
        # The library adds only the photo: the entry keeps its own snapshot.
        assert entry["food_name"] == "Greek Yogurt 0%"
        assert entry["calories_kcal_100g"] == 59.0

    updated = client.put(
        f"/v1/nutrition/diary/entries/{entry['id']}", json={"meal_slot": "snacks"}
    )
    assert updated.status_code == 200
    assert updated.json() == {
        **entry,
        "meal_slot": "snacks",
        "updated_at": updated.json()["updated_at"],
    }

    day = client.get("/v1/nutrition/diary", params={"date": "2026-12-19"}).json()
    assert day["slots"][3]["entries"] == [updated.json()]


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
        ("GET", "/v1/nutrition/targets/suggestion", {}),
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
        (
            "/v1/nutrition/targets/suggestion",
            "get",
            "getNutritionTargetsSuggestion",
            {"200"},
        ),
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


# ------------------------------------------------------------------ targets suggestion


_SUGGESTION_PATH = "/v1/nutrition/targets/suggestion"
_RAW_BODY_DATA_KEYS = ("weight_kg", "height_cm", "birth_year", "sex")


def test_targets_suggestion_available_hides_raw_body_fields_and_leaves_targets_untouched(
    client: TestClient, store: _FakeStore, pool: _FakePool, user_id: UUID
) -> None:
    client.put("/v1/nutrition/targets", json=_targets_body())
    targets_before = dict(store.targets)
    store.body_data[user_id] = (
        Decimal("80.00"),
        Decimal("180.0"),
        1996,
        "male",
        "moderately_active",
        "lose",
    )

    resp = client.get(_SUGGESTION_PATH)
    assert resp.status_code == 200, resp.text
    payload = resp.json()
    assert payload == {
        "status": "available",
        "missing_fields": [],
        "suggestion": {
            "calories_kcal": 2260,
            "protein_g": 170.0,
            "carbs_g": 254.0,
            "fat_g": 63.0,
            "bmr_kcal": 1780,
            "tdee_kcal": 2759,
            "activity_level": "moderately_active",
            "activity_multiplier": 1.55,
            "goal": "lose",
            "goal_delta_kcal": -500,
            "protein_pct": 30,
            "carbs_pct": 45,
            "fat_pct": 25,
            "sex_averaged": False,
            "calorie_floor_applied": False,
            "calorie_floor_kcal": 1500,
        },
    }
    for raw_key in _RAW_BODY_DATA_KEYS:
        assert raw_key not in payload
        assert raw_key not in payload["suggestion"]
    assert store.targets == targets_before
    assert pool.last_conn is not None
    assert all(
        "NUTRITION_TARGETS" not in sql
        for sql, _ in pool.last_conn.cursor_statements
    )


def test_targets_suggestion_missing_data_and_under_18(
    client: TestClient, store: _FakeStore, user_id: UUID
) -> None:
    # No row in app.body_data -> missing_data with all 5 required fields in canonical order.
    empty_resp = client.get(_SUGGESTION_PATH)
    assert empty_resp.status_code == 200
    assert empty_resp.json() == {
        "status": "missing_data",
        "missing_fields": [
            "weight_kg",
            "height_cm",
            "birth_year",
            "activity_level",
            "goal",
        ],
        "suggestion": None,
    }

    # Partial row -> only missing required fields reported; sex is optional.
    store.body_data[user_id] = (Decimal("75.00"), None, None, None, None, None)
    partial_resp = client.get(_SUGGESTION_PATH)
    assert partial_resp.status_code == 200
    assert partial_resp.json() == {
        "status": "missing_data",
        "missing_fields": ["height_cm", "birth_year", "activity_level", "goal"],
        "suggestion": None,
    }

    # Under 18 takes precedence even when other fields are missing.
    store.body_data[user_id] = (None, None, 2009, None, None, None)
    under_18_resp = client.get(_SUGGESTION_PATH)
    assert under_18_resp.status_code == 200
    assert under_18_resp.json() == {
        "status": "under_18",
        "missing_fields": [],
        "suggestion": None,
    }


@pytest.mark.parametrize(
    ("utc_instant", "profile_tz", "has_profile", "expected_status"),
    [
        # 2026-12-31T11:00Z is already 2027-01-01 in Pacific/Kiritimati (UTC+14) -> birth_year 2009 is 18.
        (
            datetime(2026, 12, 31, 11, 0, 0, tzinfo=UTC),
            "Pacific/Kiritimati",
            True,
            "available",
        ),
        # Same instant is still 2026 in UTC -> birth_year 2009 is 17 -> under_18.
        (
            datetime(2026, 12, 31, 11, 0, 0, tzinfo=UTC),
            "UTC",
            True,
            "under_18",
        ),
        # Missing profile or invalid timezone falls back to UTC -> 2026 -> under_18.
        (
            datetime(2026, 12, 31, 11, 0, 0, tzinfo=UTC),
            None,
            False,
            "under_18",
        ),
        (
            datetime(2026, 12, 31, 11, 0, 0, tzinfo=UTC),
            "Invalid/Timezone",
            True,
            "under_18",
        ),
        # 2027-01-01T05:00Z is still 2026-12-31 in Pacific/Honolulu (UTC-10) -> under_18.
        (
            datetime(2027, 1, 1, 5, 0, 0, tzinfo=UTC),
            "Pacific/Honolulu",
            True,
            "under_18",
        ),
    ],
)
def test_targets_suggestion_uses_profile_timezone_year_with_utc_fallback(
    utc_instant: datetime,
    profile_tz: str | None,
    has_profile: bool,
    expected_status: str,
    monkeypatch: pytest.MonkeyPatch,
    client: TestClient,
    store: _FakeStore,
    user_id: UUID,
) -> None:
    monkeypatch.setattr(nutrition_diary, "_utc_now", lambda: utc_instant)
    if has_profile and profile_tz is not None:
        store.profiles[user_id] = profile_tz
    store.body_data[user_id] = (
        Decimal("65.00"),
        Decimal("172.0"),
        2009,
        "male",
        "moderately_active",
        "maintain",
    )

    resp = client.get(_SUGGESTION_PATH)
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == expected_status
    if expected_status == "available":
        assert resp.json()["suggestion"]["calories_kcal"] == 2540
    else:
        assert resp.json()["suggestion"] is None


def test_targets_suggestion_db_error_returns_generic_500_and_logs_only_sqlstate(
    caplog: pytest.LogCaptureFixture,
    jwks_client: Any,
    store: _FakeStore,
    user_id: UUID,
    es256_keypair: ES256KeyPair,
) -> None:
    leaky_err = _FakePsycopgError(
        "Read failed leaking (88.75, 182.5, 1991, female, very_active, lose)",
        sqlstate="42P01",
    )
    failing_pool = _FakePool(store, raise_on_body_query=leaky_err)
    with (
        caplog.at_level(logging.ERROR),
        TestClient(_build_app(jwks_client, failing_pool)) as failing_client,
    ):
        failing_client.headers.update(_auth_headers(es256_keypair, user_id))
        resp = failing_client.get(_SUGGESTION_PATH)

    assert resp.status_code == 500
    assert resp.json() == {
        "error": {
            "code": "internal_error",
            "message": "An unexpected internal error occurred.",
            "details": None,
        }
    }
    combined_logs = "\n".join(rec.getMessage() for rec in caplog.records)
    assert "42P01" in combined_logs
    for sensitive in ("88.75", "182.5", "1991", "female", "very_active", "lose"):
        assert sensitive not in resp.text
        assert sensitive not in combined_logs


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
    local_off = _FakeOffClient()
    local_off.foods_by_code["8001234567890"] = _server_off_food("8001234567890")
    test_app = _build_app(jwks_client, db_pool, local_off)
    users = (uuid4(), uuid4())
    headers_a, headers_b = (_auth_headers(es256_keypair, uid) for uid in users)

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        try:
            await admin_conn.execute(
                "DELETE FROM app.food_library WHERE off_code = '8001234567890'"
            )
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

                personal_cur = await admin_conn.execute(
                    "SELECT off_code FROM app.personal_foods WHERE user_id = %s",
                    (users[0],),
                )
                assert await personal_cur.fetchall() == [("8001234567890",)]
                lib_cur = await admin_conn.execute(
                    "SELECT food_name, brand FROM app.food_library WHERE off_code = %s",
                    ("8001234567890",),
                )
                assert await lib_cur.fetchone() == (
                    "Authentic Greek Yogurt 0%",
                    "Fage Server",
                )
        finally:
            await db_pool.close()
            await admin_conn.execute(
                "DELETE FROM app.food_library WHERE off_code = '8001234567890'"
            )
            for uid in users:
                await delete_auth_user(admin_conn, uid)


@_requires_local_db
async def test_targets_suggestion_against_local_postgres_rls(
    jwks_client: Any,
    es256_keypair: ES256KeyPair,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # 2026-12-31T23:30Z is already 2027-01-01 in Europe/Rome and still 2026-12-31 in UTC.
    monkeypatch.setattr(
        nutrition_diary,
        "_utc_now",
        lambda: datetime(2026, 12, 31, 23, 30, 0, tzinfo=UTC),
    )
    db_pool = AsyncConnectionPool(
        conninfo=get_local_database_url(),
        open=False,
        min_size=1,
        max_size=2,
        timeout=5.0,
        kwargs={"prepare_threshold": None, "options": "-c statement_timeout=5000"},
    )
    test_app = _build_app(jwks_client, db_pool)
    user_a, user_b = uuid4(), uuid4()
    headers_a = _auth_headers(es256_keypair, user_a)
    headers_b = _auth_headers(es256_keypair, user_b)

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        try:
            await db_pool.open()
            for uid in (user_a, user_b):
                await seed_auth_user(admin_conn, user_id=uid)
            avatar = "https://api.dicebear.com/9.x/shapes/png?seed=suggest&size=128"
            await admin_conn.execute(
                "INSERT INTO app.profiles (id, display_name, avatar_url, timezone) "
                "VALUES (%s, 'Suggest A', %s, 'Europe/Rome'), "
                "(%s, 'Suggest B', %s, 'Bad/Zone')",
                (user_a, avatar, user_b, avatar),
            )

            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=test_app),
                base_url="http://testserver",
            ) as api:
                # Seed nutrition targets for User A and verify suggestion never writes them.
                targets_put = await api.put(
                    "/v1/nutrition/targets",
                    headers=headers_a,
                    json=_targets_body(),
                )
                assert targets_put.status_code == 200
                targets_before = targets_put.json()

                # No body data -> missing_data.
                empty_a = await api.get(_SUGGESTION_PATH, headers=headers_a)
                assert empty_a.status_code == 200, empty_a.text
                assert empty_a.json()["status"] == "missing_data"
                assert empty_a.json()["missing_fields"] == [
                    "weight_kg",
                    "height_cm",
                    "birth_year",
                    "activity_level",
                    "goal",
                ]

                # Save body data with birth_year=2009 for both users:
                # User A (Europe/Rome -> 2027) is 18 -> available;
                # User B (Bad/Zone -> UTC fallback -> 2026) is 17 -> under_18.
                await admin_conn.execute(
                    "INSERT INTO app.body_data "
                    "(user_id, weight_kg, height_cm, birth_year, sex, activity_level, goal) "
                    "VALUES (%s, 65.00, 172.0, 2009, 'male', 'moderately_active', 'maintain'), "
                    "(%s, 65.00, 172.0, 2009, 'male', 'moderately_active', 'maintain')",
                    (user_a, user_b),
                )

                sugg_a = await api.get(_SUGGESTION_PATH, headers=headers_a)
                assert sugg_a.status_code == 200, sugg_a.text
                sugg_a_json = sugg_a.json()
                assert sugg_a_json["status"] == "available"
                assert sugg_a_json["suggestion"]["calories_kcal"] == 2540
                for raw_key in _RAW_BODY_DATA_KEYS:
                    assert raw_key not in sugg_a_json
                    assert raw_key not in sugg_a_json["suggestion"]

                sugg_b = await api.get(_SUGGESTION_PATH, headers=headers_b)
                assert sugg_b.status_code == 200, sugg_b.text
                assert sugg_b.json() == {
                    "status": "under_18",
                    "missing_fields": [],
                    "suggestion": None,
                }

                # Verify app.nutrition_targets for User A remained untouched.
                targets_after = await api.get("/v1/nutrition/targets", headers=headers_a)
                assert targets_after.status_code == 200
                assert targets_after.json()["targets"] == targets_before
                # Verify User B still has no nutrition_targets row.
                targets_b = await api.get("/v1/nutrition/targets", headers=headers_b)
                assert targets_b.status_code == 200
                assert targets_b.json() == {"configured": False, "targets": None}

                # Delete User A's body data and verify RLS isolation doesn't leak User B's.
                await admin_conn.execute(
                    "DELETE FROM app.body_data WHERE user_id = %s", (user_a,)
                )
                after_delete_a = await api.get(_SUGGESTION_PATH, headers=headers_a)
                assert after_delete_a.status_code == 200
                assert after_delete_a.json()["status"] == "missing_data"
        finally:
            await db_pool.close()
            await delete_auth_user(admin_conn, user_b)
            await delete_auth_user(admin_conn, user_a)
