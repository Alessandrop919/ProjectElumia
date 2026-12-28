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
from psycopg import errors as pg_errors
from psycopg_pool import AsyncConnectionPool
from test_workouts import _auth_headers, _make_jwks_client

from api.main import create_app
from api.routers import nutrition_diary
from api.schemas.errors import ExternalServiceUnavailableError
from api.services.open_food_facts import BarcodeLookupCacheEntry, NormalizedOffFood

_BASE_TIME = datetime(2026, 12, 19, 8, 0, 0, tzinfo=UTC)
_PINNED_NOW = datetime(2026, 12, 19, 12, 0, 0, tzinfo=UTC)
_SLOTS = ["breakfast", "lunch", "dinner", "snacks"]
_DAY = date(2026, 12, 19)


class _FakeUniqueViolation(pg_errors.UniqueViolation):
    pass


@dataclass
class _Meal:
    id: UUID
    user_id: UUID
    name: str
    created_at: datetime
    updated_at: datetime


@dataclass
class _Item:
    id: UUID
    meal_id: UUID
    user_id: UUID
    order: int
    values: tuple[Any, ...]  # source_type .. quantity_g (11 values)


@dataclass
class _Entry:
    id: UUID
    user_id: UUID
    entry_date: date
    meal_slot: str
    values: tuple[Any, ...]  # source_type .. quantity_g (11 values)
    created_at: datetime

    def row(self) -> tuple[Any, ...]:
        return (
            self.id,
            self.entry_date,
            self.meal_slot,
            *self.values,
            self.created_at,
            self.created_at,
            None,  # image_url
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
    custom_foods: dict[UUID, tuple[UUID, tuple[Any, ...]]] = field(default_factory=dict)
    meals: dict[UUID, _Meal] = field(default_factory=dict)
    items: dict[UUID, _Item] = field(default_factory=dict)
    entries: dict[UUID, _Entry] = field(default_factory=dict)
    library: dict[str, _StoredLibraryFood] = field(default_factory=dict)
    personal_foods: dict[tuple[UUID, str], datetime] = field(default_factory=dict)
    clock: datetime = _BASE_TIME
    meal_count_override: int | None = None
    day_count_override: int | None = None
    tick: int = 0

    def now(self) -> datetime:
        self.tick += 1
        return self.clock + timedelta(seconds=self.tick)


def _name_key(name: str) -> str:
    return name.strip().lower()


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

    def _item_row(self, item: _Item) -> tuple[Any, ...]:
        return (item.id, item.order, *item.values)

    async def execute(self, query: str, params: Any = ()) -> None:
        conn = self._conn
        assert conn.role_set, "SET LOCAL ROLE authenticated must execute first."
        sql = " ".join(query.split()).upper()
        conn.cursor_statements.append((sql, params))
        store = conn.store
        uid = conn.current_user_id
        meals = {m.id: m for m in store.meals.values() if m.user_id == uid}
        self._row = None
        self._rows = []
        if "PG_ADVISORY_XACT_LOCK" in sql:
            return
        if "FROM APP.PROFILES" in sql or "FROM APP.NUTRITION_TARGETS" in sql:
            return
        if sql.startswith("SELECT COUNT(*) FROM APP.SAVED_MEALS"):
            override = store.meal_count_override
            self._row = (override if override is not None else len(meals),)
        elif sql.startswith("SELECT COUNT(*) FROM APP.NUTRITION_DIARY_ENTRIES"):
            override = store.day_count_override
            day = [
                e
                for e in store.entries.values()
                if e.user_id == uid and e.entry_date == params[0]
            ]
            self._row = (override if override is not None else len(day),)
        elif "FROM APP.CUSTOM_FOODS WHERE ID = ANY" in sql:
            assert "FOR KEY SHARE" in sql
            self._rows = [
                (fid,)
                for fid in params[0]
                if fid in store.custom_foods and store.custom_foods[fid][0] == uid
            ]
        elif "FROM APP.CUSTOM_FOODS" in sql:
            assert "FOR KEY SHARE" in sql
            food = store.custom_foods.get(params[0])
            self._row = food[1] if food is not None and food[0] == uid else None
        elif sql.startswith("INSERT INTO APP.SAVED_MEALS"):
            user_id, name = params
            assert user_id == uid
            if any(_name_key(m.name) == _name_key(name) for m in meals.values()):
                raise _FakeUniqueViolation("duplicate")
            now = store.now()
            meal = _Meal(uuid4(), user_id, name, now, now)
            store.meals[meal.id] = meal
            self._row = (meal.id,)
        elif sql.startswith("UPDATE APP.SAVED_MEALS"):
            name, meal_id = params
            if any(
                _name_key(m.name) == _name_key(name) and m.id != meal_id
                for m in meals.values()
            ):
                raise _FakeUniqueViolation("duplicate")
            meals[meal_id].name = name
            meals[meal_id].updated_at = store.now()
        elif sql.startswith("DELETE FROM APP.SAVED_MEAL_ITEMS"):
            for item in list(store.items.values()):
                if item.meal_id == params[0] and item.user_id == uid:
                    del store.items[item.id]
        elif sql.startswith("DELETE FROM APP.SAVED_MEALS"):
            meal = meals.get(params[0])
            if meal is not None:
                del store.meals[meal.id]
                for item in list(store.items.values()):
                    if item.meal_id == meal.id:
                        del store.items[item.id]
                self._row = (meal.id,)
        elif sql.startswith("INSERT INTO APP.SAVED_MEAL_ITEMS"):
            meal_id, user_id, order, *values = params
            assert user_id == uid and meal_id in meals
            assert values[0] != "custom" or values[2] is None
            if values[1] is not None:
                food = store.custom_foods.get(values[1])
                assert food is not None and food[0] == uid, "composite FK violated"
            item = _Item(uuid4(), meal_id, user_id, order, tuple(values))
            store.items[item.id] = item
        elif sql.startswith("INSERT INTO APP.NUTRITION_DIARY_ENTRIES"):
            user_id, entry_date, slot, *values = params
            created_at = store.now()
            if len(values) == 13:  # Saved Meal apply copy carries explicit offsets.
                *values, created_offset, updated_offset = values
                assert created_offset == updated_offset
                created_at = _PINNED_NOW + timedelta(microseconds=created_offset)
            assert user_id == uid
            if values[1] is not None:
                food = store.custom_foods.get(values[1])
                assert food is not None and food[0] == uid, "composite FK violated"
            entry = _Entry(
                uuid4(),
                user_id,
                entry_date,
                slot,
                tuple(values),
                created_at,
            )
            store.entries[entry.id] = entry
            self._row = entry.row()
        elif sql.startswith("UPDATE APP.NUTRITION_DIARY_ENTRIES"):
            quantity, _slot, entry_id = params
            entry = store.entries[entry_id]
            entry.values = (*entry.values[:10], quantity)
            self._row = entry.row()
        elif "FROM APP.SAVED_MEALS WHERE ID = %S FOR" in sql:
            assert sql.endswith(("FOR UPDATE", "FOR SHARE"))
            self._row = (params[0],) if params[0] in meals else None
        elif "FROM APP.SAVED_MEALS WHERE ID = %S" in sql:
            meal = meals.get(params[0])
            if meal is not None:
                self._row = (meal.id, meal.name, meal.created_at, meal.updated_at)
        elif "FROM APP.SAVED_MEALS" in sql:
            assert "ORDER BY UPDATED_AT DESC, ID DESC" in sql
            ordered = sorted(
                meals.values(), key=lambda m: (m.updated_at, m.id.int), reverse=True
            )
            self._rows = [(m.id, m.name, m.created_at, m.updated_at) for m in ordered]
        elif "FROM APP.SAVED_MEAL_ITEMS WHERE SAVED_MEAL_ID" in sql:
            assert "ORDER BY ITEM_ORDER ASC" in sql
            items = [
                i
                for i in store.items.values()
                if i.meal_id == params[0] and i.user_id == uid
            ]
            self._rows = [
                self._item_row(i) for i in sorted(items, key=lambda i: i.order)
            ]
        elif "FROM APP.SAVED_MEAL_ITEMS" in sql:
            self._rows = [
                (i.meal_id, i.values[10], *i.values[6:10])
                for i in store.items.values()
                if i.user_id == uid
            ]
        elif "FROM APP.NUTRITION_DIARY_ENTRIES" in sql:
            assert "ORDER BY CREATED_AT ASC, ID ASC" in sql
            matching = [
                e
                for e in store.entries.values()
                if e.user_id == uid
                and e.entry_date == params[0]
                and ("MEAL_SLOT = %S" not in sql or e.meal_slot == params[1])
            ]
            matching.sort(key=lambda e: (e.created_at, e.id.int))
            if "MEAL_SLOT = %S" in sql:
                self._rows = [e.values for e in matching]
            else:
                self._rows = [e.row() for e in matching]
        elif "FROM APP.FOOD_LIBRARY" in sql:
            assert "BARCODE IS NOT NULL" in sql
            assert "ORDER BY (OFF_CODE = %S) DESC, FETCHED_AT DESC" in sql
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
        elif sql.startswith("SELECT APP.UPSERT_FOOD_LIBRARY"):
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
        elif sql.startswith("INSERT INTO APP.PERSONAL_FOODS"):
            user_id, off_code = params
            assert user_id == uid
            store.personal_foods[(user_id, off_code)] = store.clock
        else:
            raise AssertionError(f"Unexpected SQL: {sql}")


class _FakeConnection:
    def __init__(self, store: _FakeStore) -> None:
        self.store = store
        self.cursor_statements: list[tuple[str, Any]] = []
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
        self.active = 0
        self.last_conn: _FakeConnection | None = None
        self.connections: list[_FakeConnection] = []

    @asynccontextmanager
    async def connection(self) -> AsyncIterator[_FakeConnection]:
        self.checkout_count += 1
        self.active += 1
        conn = _FakeConnection(self.store)
        self.last_conn = conn
        self.connections.append(conn)
        try:
            yield conn
        finally:
            self.active -= 1


def _server_off_food(
    code: str = "8001234567890",
    *,
    name: str = "Server Downloaded Yogurt",
    brand: str | None = "Fage Official",
    kcal: str = "59.00",
    protein: str = "10.30",
    carbs: str = "3.60",
    fat: str = "0.40",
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
        image_url="https://images.openfoodfacts.org/images/products/test/front.jpg",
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


_OATS = ("Overnight Oats", None, None, *map(Decimal, ("150.50", "6.25", "24", "3")))


def _snapshot(name: str = "Greek Yogurt 0%", kcal: float = 59.0) -> dict[str, Any]:
    return {
        "food_name": name,
        "brand": "Fage",
        "barcode": "8001234567890",
        "calories_kcal_100g": kcal,
        "protein_g_100g": 10.3,
        "carbs_g_100g": 3.6,
        "fat_g_100g": 0.4,
    }


def _off_item(quantity: float = 170.0) -> dict[str, Any]:
    return {
        "source_type": "open_food_facts",
        "off_code": "8001234567890",
        "snapshot": _snapshot(),
        "quantity_g": quantity,
    }


def _live_custom_item(food_id: UUID, quantity: float = 50.0) -> dict[str, Any]:
    return {
        "source_type": "custom",
        "custom_food_id": str(food_id),
        "quantity_g": quantity,
    }


def _preserved_custom_item(food_id: UUID | None) -> dict[str, Any]:
    return {
        "source_type": "custom",
        "custom_food_id": str(food_id) if food_id is not None else None,
        "snapshot": _snapshot("Homemade Granola", 450.0),
        "quantity_g": 60.0,
    }


def _off_entry(slot: str = "breakfast", quantity: float = 170.0) -> dict[str, Any]:
    return {"entry_date": "2026-12-19", "meal_slot": slot, "item": _off_item(quantity)}


def _add_food(store: _FakeStore, owner: UUID, values: tuple[Any, ...] = _OATS) -> UUID:
    food_id = uuid4()
    store.custom_foods[food_id] = (owner, values)
    return food_id


def _create(client: TestClient, name: str, items: list[dict[str, Any]]) -> Any:
    return client.post("/v1/nutrition/saved-meals", json={"name": name, "items": items})


# ------------------------------------------------------------------------- CRUD


def test_create_resolves_all_three_item_cases(
    client: TestClient, store: _FakeStore, pool: _FakePool, user_id: UUID
) -> None:
    live_id = _add_food(store, user_id)
    preserved_id = _add_food(
        store, user_id, ("Granola v2", None, None, *(Decimal(1),) * 4)
    )
    resp = _create(
        client,
        "  Breakfast A  ",
        [_live_custom_item(live_id), _preserved_custom_item(preserved_id), _off_item()],
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["name"] == "Breakfast A"
    assert body["item_count"] == 3
    live, preserved, off = body["items"]
    assert [i["item_order"] for i in body["items"]] == [0, 1, 2]
    # Case 1: live custom food snapshot from app.custom_foods.
    assert (live["food_name"], live["custom_food_id"]) == (
        "Overnight Oats",
        str(live_id),
    )
    assert live["totals"]["calories_kcal"] == 75.3
    # Case 2: submitted snapshot preserved (never overwritten by the live row).
    assert preserved["food_name"] == "Homemade Granola"
    assert preserved["calories_kcal_100g"] == 450.0
    assert preserved["custom_food_id"] == str(preserved_id)
    # Case 3: OFF snapshot.
    assert (off["source_type"], off["off_code"]) == ("open_food_facts", "8001234567890")
    assert body["totals"]["calories_kcal"] == 445.6

    assert pool.last_conn is not None
    lock_sql, lock_params = pool.last_conn.cursor_statements[0]
    assert "HASHTEXTEXTENDED('APP.SAVED_MEALS:'" in lock_sql
    assert lock_params == (user_id,)


def test_preserved_item_degrades_deleted_custom_food_to_none_on_put(
    client: TestClient, store: _FakeStore, user_id: UUID
) -> None:
    food_id = _add_food(store, user_id)
    created = _create(client, "Granola Bowl", [_preserved_custom_item(food_id)]).json()
    del store.custom_foods[food_id]  # concurrently deleted Custom Food

    resp = client.put(
        f"/v1/nutrition/saved-meals/{created['id']}",
        json={"name": "Granola Bowl", "items": [_preserved_custom_item(food_id)]},
    )
    assert resp.status_code == 200, resp.text
    item = resp.json()["items"][0]
    assert item["custom_food_id"] is None
    assert item["source_type"] == "custom"
    assert item["calories_kcal_100g"] == 450.0
    foreign_food = _add_food(store, uuid4())
    other = _create(client, "Foreign", [_preserved_custom_item(foreign_food)])
    assert other.status_code == 201
    assert other.json()["items"][0]["custom_food_id"] is None


def test_live_custom_item_missing_or_foreign_returns_422(
    client: TestClient, store: _FakeStore
) -> None:
    foreign = _add_food(store, uuid4())
    for food_id in (uuid4(), foreign):
        resp = _create(client, "Bad", [_off_item(), _live_custom_item(food_id)])
        assert resp.status_code == 422
        error = resp.json()["error"]
        assert error["code"] == "validation_error"
        assert error["details"][0]["loc"] == ["body", "items", 1, "custom_food_id"]
    assert store.meals == {} and store.items == {}


def test_duplicate_name_maps_to_409_on_create_and_update(client: TestClient) -> None:
    first = _create(client, "Lunch", [_off_item()])
    assert first.status_code == 201
    dup = _create(client, "  lunch ", [_off_item()])
    assert dup.status_code == 409
    assert (
        dup.json()["error"]["message"] == "A saved meal with this name already exists."
    )

    second = _create(client, "Dinner", [_off_item()]).json()
    rename = client.put(
        f"/v1/nutrition/saved-meals/{second['id']}",
        json={"name": "LUNCH", "items": [_off_item()]},
    )
    assert rename.status_code == 409
    assert rename.json()["error"]["code"] == "conflict"


def test_meal_cap_returns_409(client: TestClient, store: _FakeStore) -> None:
    store.meal_count_override = 100
    resp = _create(client, "Cap", [_off_item()])
    assert resp.status_code == 409
    assert resp.json()["error"] == {
        "code": "conflict",
        "message": "Maximum of 100 saved meals reached.",
        "details": None,
    }
    store.meal_count_override = 99
    assert _create(client, "Cap", [_off_item()]).status_code == 201


def test_list_get_update_delete(client: TestClient, store: _FakeStore) -> None:
    assert client.get("/v1/nutrition/saved-meals").json() == []
    a = _create(client, "A", [_off_item(100.0)]).json()
    b = _create(client, "B", [_off_item(100.0), _off_item(50.0)]).json()

    listed = client.get("/v1/nutrition/saved-meals").json()
    assert [m["name"] for m in listed] == ["B", "A"]
    assert listed[0]["item_count"] == 2
    assert listed[0]["totals"]["calories_kcal"] == 88.5
    assert "items" not in listed[0]

    got = client.get(f"/v1/nutrition/saved-meals/{a['id']}").json()
    assert got == a

    updated = client.put(
        f"/v1/nutrition/saved-meals/{a['id']}",
        json={"name": "A2", "items": [_off_item(10.0), _off_item(20.0), _off_item()]},
    ).json()
    assert updated["name"] == "A2"
    assert [i["quantity_g"] for i in updated["items"]] == [10.0, 20.0, 170.0]
    assert len(store.items) == 5

    deleted = client.delete(f"/v1/nutrition/saved-meals/{b['id']}")
    assert deleted.status_code == 204 and deleted.content == b""
    assert len(store.items) == 3


def test_unknown_or_foreign_meal_ids_return_404(
    client: TestClient, store: _FakeStore
) -> None:
    foreign = _create(client, "Foreign", [_off_item()]).json()
    store.meals[UUID(foreign["id"])].user_id = uuid4()
    for meal_id in (str(uuid4()), foreign["id"]):
        url = f"/v1/nutrition/saved-meals/{meal_id}"
        for method, kwargs in (
            ("GET", {}),
            ("PUT", {"json": {"name": "X", "items": [_off_item()]}}),
            ("DELETE", {}),
            ("POST", {"json": {"entry_date": "2026-12-19", "meal_slot": "lunch"}}),
        ):
            path = f"{url}/apply" if method == "POST" else url
            resp = client.request(method, path, **kwargs)
            assert resp.status_code == 404, (method, resp.text)
            assert resp.json()["error"]["code"] == "not_found"


# -------------------------------------------------------------------- from-slot


def test_from_slot_copies_snapshots_without_mutating_slot(
    client: TestClient, store: _FakeStore, user_id: UUID
) -> None:
    food_id = _add_food(store, user_id)
    client.post("/v1/nutrition/diary/entries", json=_off_entry("lunch", 100.0))
    client.post(
        "/v1/nutrition/diary/entries",
        json={
            "entry_date": "2026-12-19",
            "meal_slot": "lunch",
            "item": _live_custom_item(food_id),
        },
    )
    client.post("/v1/nutrition/diary/entries", json=_off_entry("dinner"))
    before = {k: (e.meal_slot, e.values) for k, e in store.entries.items()}

    resp = client.post(
        "/v1/nutrition/saved-meals/from-slot",
        json={"name": "Lunch Combo", "entry_date": "2026-12-19", "meal_slot": "lunch"},
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert [i["food_name"] for i in body["items"]] == [
        "Greek Yogurt 0%",
        "Overnight Oats",
    ]
    assert [i["quantity_g"] for i in body["items"]] == [100.0, 50.0]
    assert body["items"][1]["custom_food_id"] == str(food_id)
    assert {k: (e.meal_slot, e.values) for k, e in store.entries.items()} == before


def test_from_slot_degrades_deleted_custom_food_provenance(
    client: TestClient, store: _FakeStore, user_id: UUID
) -> None:
    food_id = _add_food(store, user_id)
    client.post(
        "/v1/nutrition/diary/entries",
        json={
            "entry_date": "2026-12-19",
            "meal_slot": "snacks",
            "item": _live_custom_item(food_id),
        },
    )
    del store.custom_foods[food_id]  # diary row keeps its (stale) id in the fake
    resp = client.post(
        "/v1/nutrition/saved-meals/from-slot",
        json={"name": "Snack", "entry_date": "2026-12-19", "meal_slot": "snacks"},
    )
    assert resp.status_code == 201, resp.text
    assert resp.json()["items"][0]["custom_food_id"] is None
    assert resp.json()["items"][0]["food_name"] == "Overnight Oats"


@pytest.mark.parametrize("entry_count", [0, 31])
def test_from_slot_rejects_empty_or_oversized_slot(
    client: TestClient, store: _FakeStore, entry_count: int
) -> None:
    for _ in range(entry_count):
        client.post("/v1/nutrition/diary/entries", json=_off_entry("dinner"))
    resp = client.post(
        "/v1/nutrition/saved-meals/from-slot",
        json={"name": "Dinner", "entry_date": "2026-12-19", "meal_slot": "dinner"},
    )
    assert resp.status_code == 422
    error = resp.json()["error"]
    assert error["code"] == "validation_error"
    assert error["details"][0]["loc"] == ["body", "meal_slot"]
    assert store.meals == {}


def test_from_slot_accepts_exactly_30_entries(client: TestClient) -> None:
    for _ in range(30):
        client.post("/v1/nutrition/diary/entries", json=_off_entry("dinner", 10.0))
    resp = client.post(
        "/v1/nutrition/saved-meals/from-slot",
        json={"name": "Dinner", "entry_date": "2026-12-19", "meal_slot": "dinner"},
    )
    assert resp.status_code == 201
    assert resp.json()["item_count"] == 30


def test_from_slot_duplicate_name_or_cap_returns_409(
    client: TestClient, store: _FakeStore
) -> None:
    client.post("/v1/nutrition/diary/entries", json=_off_entry("lunch"))
    _create(client, "Taken", [_off_item()])
    body = {"name": "taken", "entry_date": "2026-12-19", "meal_slot": "lunch"}
    assert client.post(
        "/v1/nutrition/saved-meals/from-slot", json=body
    ).status_code == (409)
    store.meal_count_override = 100
    body["name"] = "Fresh"
    capped = client.post("/v1/nutrition/saved-meals/from-slot", json=body)
    assert capped.status_code == 409
    assert capped.json()["error"]["message"] == "Maximum of 100 saved meals reached."


# ------------------------------------------------------------------------ apply


def test_apply_inserts_independent_copies_and_returns_day(
    client: TestClient, store: _FakeStore, pool: _FakePool, user_id: UUID
) -> None:
    food_id = _add_food(store, user_id)
    meal = _create(
        client, "Combo", [_off_item(100.0), _live_custom_item(food_id), _off_item(30.0)]
    ).json()
    url = f"/v1/nutrition/saved-meals/{meal['id']}/apply"
    resp = client.post(url, json={"entry_date": "2026-12-19", "meal_slot": "dinner"})
    assert resp.status_code == 201, resp.text
    day = resp.json()
    assert (day["date"], day["today_date"], day["timezone"]) == (
        "2026-12-19",
        "2026-12-19",
        "UTC",
    )
    assert [s["meal_slot"] for s in day["slots"]] == _SLOTS
    dinner = day["slots"][2]["entries"]
    assert [e["quantity_g"] for e in dinner] == [100.0, 50.0, 30.0]
    assert dinner[1]["custom_food_id"] == str(food_id)
    assert day["consumed"]["calories_kcal"] == meal["totals"]["calories_kcal"]

    assert pool.last_conn is not None
    statements = [s for s, _ in pool.last_conn.cursor_statements]
    assert statements[0].endswith("FOR SHARE")
    lock_index = next(
        i for i, s in enumerate(statements) if "'APP.NUTRITION_DIARY_ENTRIES:'" in s
    )
    assert pool.last_conn.cursor_statements[lock_index][1] == (user_id, _DAY)

    # Independent copies: editing the diary never touches the Saved Meal and vice versa.
    entry_url = f"/v1/nutrition/diary/entries/{dinner[0]['id']}"
    assert client.put(entry_url, json={"quantity_g": 1.0}).status_code == 200
    assert client.get(f"/v1/nutrition/saved-meals/{meal['id']}").json() == meal
    assert client.delete(f"/v1/nutrition/saved-meals/{meal['id']}").status_code == 204
    after = client.get("/v1/nutrition/diary", params={"date": "2026-12-19"}).json()
    assert len(after["slots"][2]["entries"]) == 3


def test_apply_degrades_deleted_custom_food_provenance(
    client: TestClient, store: _FakeStore, user_id: UUID
) -> None:
    food_id = _add_food(store, user_id)
    meal = _create(client, "Oats", [_live_custom_item(food_id)]).json()
    del store.custom_foods[food_id]
    resp = client.post(
        f"/v1/nutrition/saved-meals/{meal['id']}/apply",
        json={"entry_date": "2026-12-19", "meal_slot": "breakfast"},
    )
    assert resp.status_code == 201, resp.text
    entry = resp.json()["slots"][0]["entries"][0]
    assert entry["custom_food_id"] is None
    assert entry["food_name"] == "Overnight Oats"


def test_apply_daily_cap_overflow_returns_409(
    client: TestClient, store: _FakeStore
) -> None:
    meal = _create(client, "Two", [_off_item(), _off_item()]).json()
    url = f"/v1/nutrition/saved-meals/{meal['id']}/apply"
    body = {"entry_date": "2026-12-19", "meal_slot": "lunch"}

    store.day_count_override = 99
    resp = client.post(url, json=body)
    assert resp.status_code == 409
    assert resp.json()["error"]["message"] == (
        "Maximum of 100 diary entries per day reached."
    )
    assert store.entries == {}

    store.day_count_override = 98
    assert client.post(url, json=body).status_code == 201
    assert len(store.entries) == 2


# ------------------------------------------------ library & personal_foods on use


def _spoofed_off_item(code: str, quantity: float = 100.0) -> dict[str, Any]:
    return {
        "source_type": "open_food_facts",
        "off_code": code,
        "snapshot": {
            "food_name": f"Client Spoofed {code}",
            "brand": "EvilClient",
            "barcode": None,
            "calories_kcal_100g": 999.0,
            "protein_g_100g": 99.0,
            "carbs_g_100g": 0.0,
            "fat_g_100g": 0.0,
        },
        "quantity_g": quantity,
    }


@pytest.mark.parametrize("route_kind", ["create", "update", "from_slot", "apply"])
def test_saved_meal_routes_record_personal_food_and_download_trusted_library_values(
    client: TestClient,
    store: _FakeStore,
    pool: _FakePool,
    off_client: _FakeOffClient,
    user_id: UUID,
    route_kind: str,
) -> None:
    code = "3017620422003"
    seed_id = _add_food(store, user_id)

    # Set up prerequisite state before resetting tracking counters for the target route.
    meal_id: str | None = None
    if route_kind == "update":
        created = _create(client, "Editable", [_live_custom_item(seed_id)])
        assert created.status_code == 201
        meal_id = created.json()["id"]
    elif route_kind == "from_slot":
        # Seed a diary entry directly in the fake store (with falsified client values)
        # so from-slot is the first route to touch personal_foods & library for `code`.
        entry_id = uuid4()
        store.entries[entry_id] = _Entry(
            id=entry_id,
            user_id=user_id,
            entry_date=_DAY,
            meal_slot="lunch",
            values=(
                "open_food_facts",
                None,
                code,
                "Client Spoofed Slot Food",
                "EvilClient",
                code,
                Decimal("999.0"),
                Decimal("99.0"),
                Decimal("0.0"),
                Decimal("0.0"),
                Decimal("120.0"),
            ),
            created_at=store.now(),
        )
    elif route_kind == "apply":
        # Seed a Saved Meal without library row yet, then clear personal_foods so
        # apply itself proves same-tx personal_foods re-insert + library download.
        created = _create(client, "ApplyTarget", [_spoofed_off_item(code)])
        assert created.status_code == 201
        meal_id = created.json()["id"]
        store.personal_foods.clear()
        store.library.clear()

    pool.connections.clear()
    off_client.calls.clear()
    off_client.active_connections_at_call.clear()
    off_client.foods_by_code[code] = _server_off_food(
        code,
        name="Nutella Official",
        brand="Ferrero",
        kcal="539.00",
        protein="6.30",
        carbs="57.50",
        fat="30.90",
    )
    store.clock = _BASE_TIME + timedelta(hours=2)

    if route_kind == "create":
        resp = _create(
            client,
            "Trusted Meal",
            [_live_custom_item(seed_id), _spoofed_off_item(code)],
        )
        assert resp.status_code == 201
    elif route_kind == "update":
        assert meal_id is not None
        resp = client.put(
            f"/v1/nutrition/saved-meals/{meal_id}",
            json={"name": "Editable", "items": [_spoofed_off_item(code)]},
        )
        assert resp.status_code == 200
    elif route_kind == "from_slot":
        resp = client.post(
            "/v1/nutrition/saved-meals/from-slot",
            json={
                "name": "Captured Lunch",
                "entry_date": "2026-12-19",
                "meal_slot": "lunch",
            },
        )
        assert resp.status_code == 201
    else:
        assert meal_id is not None
        resp = client.post(
            f"/v1/nutrition/saved-meals/{meal_id}/apply",
            json={"entry_date": "2026-12-19", "meal_slot": "dinner"},
        )
        assert resp.status_code == 201

    # Personal list row written in the primary write transaction (connection 0).
    assert store.personal_foods == {(user_id, code): store.clock}
    assert len(pool.connections) == 2
    primary_sql = [sql for sql, _ in pool.connections[0].cursor_statements]
    assert any(sql.startswith("INSERT INTO APP.PERSONAL_FOODS") for sql in primary_sql)
    assert not any(
        sql.startswith("SELECT APP.UPSERT_FOOD_LIBRARY") for sql in primary_sql
    )

    # Zero DB connection held during outbound HTTP download.
    assert off_client.calls == [("barcode", code)]
    assert off_client.active_connections_at_call == [0]

    # Shared library stores ONLY server-downloaded OFF values, never client spoofed 999 kcal.
    lib = store.library[code]
    assert (lib.food_name, lib.brand) == ("Nutella Official", "Ferrero")
    assert lib.macros == (
        Decimal("539.00"),
        Decimal("6.30"),
        Decimal("57.50"),
        Decimal("30.90"),
    )


def test_saved_meals_freshness_canonical_dedup_invalid_codes_off_down_and_custom_only(
    client: TestClient,
    store: _FakeStore,
    off_client: _FakeOffClient,
    user_id: UUID,
) -> None:
    # 1) Custom-only meal (live + preserved): zero personal_foods, zero library, zero OFF.
    custom_id = _add_food(
        store,
        user_id,
        ("Custom Bar", "Home", "3017620422003", *map(Decimal, ("200", "15", "20", "6"))),
    )
    custom_meal = _create(
        client,
        "Custom Only",
        [_live_custom_item(custom_id), _preserved_custom_item(custom_id)],
    )
    assert custom_meal.status_code == 201
    assert store.personal_foods == {}
    assert store.library == {}
    assert off_client.calls == []

    # 2) Seed library freshness boundaries:
    # - 12345678 at exact 30 days (fresh -> skipped)
    # - 0012345678905 at exact 30 days (fresh 13-digit -> 12-digit 012345678905 skipped)
    # - 8001234567890 at 30 days + 1 microsecond (stale -> downloaded)
    # - 099999999999 + 0099999999999 both missing -> both in personal_foods, 1 OFF call
    # - invalid off_codes (../x, 1234567, 12345678901, 123456789012345, slug) -> skipped
    store.library["12345678"] = _StoredLibraryFood(
        off_code="12345678",
        barcode="12345678",
        food_name="Fresh 8",
        brand=None,
        macros=(Decimal(50), Decimal(1), Decimal(10), Decimal(0)),
        image_url=None,
        fetched_at=store.clock - timedelta(days=30),
    )
    store.library["0012345678905"] = _StoredLibraryFood(
        off_code="0012345678905",
        barcode="0012345678905",
        food_name="Fresh 13",
        brand=None,
        macros=(Decimal(46), Decimal(1), Decimal(6), Decimal(1)),
        image_url=None,
        fetched_at=store.clock - timedelta(days=30),
    )
    store.library["8001234567890"] = _StoredLibraryFood(
        off_code="8001234567890",
        barcode="8001234567890",
        food_name="Stale Yogurt",
        brand=None,
        macros=(Decimal(59), Decimal(10), Decimal(3), Decimal(0)),
        image_url=None,
        fetched_at=store.clock - timedelta(days=30, microseconds=1),
    )

    codes = [
        "12345678",
        "012345678905",
        "8001234567890",
        "099999999999",
        "0099999999999",
        "../x",
        "1234567",
        "12345678901",
        "123456789012345",
        "non-barcode-code",
    ]
    off_client.foods_by_code["8001234567890"] = _server_off_food(
        "8001234567890", name="Refreshed Yogurt"
    )
    off_client.foods_by_code["099999999999"] = _server_off_food(
        "099999999999", name="Downloaded Twin"
    )

    mixed = _create(client, "Mixed Boundaries", [_spoofed_off_item(c) for c in codes])
    assert mixed.status_code == 201
    assert set(store.personal_foods) == {(user_id, c) for c in codes}
    assert off_client.calls == [
        ("barcode", "8001234567890"),
        ("barcode", "099999999999"),
    ]
    assert store.library["8001234567890"].food_name == "Refreshed Yogurt"
    assert store.library["099999999999"].food_name == "Downloaded Twin"

    # 3) Open Food Facts down + removed personal_foods item comes back on apply.
    store.personal_foods.pop((user_id, "03017620422003"), None)
    off_client.calls.clear()
    off_client.fail = True
    t_down = store.clock + timedelta(hours=1)
    store.clock = t_down

    down_meal = _create(client, "While OFF Down", [_spoofed_off_item("03017620422003")])
    assert down_meal.status_code == 201
    assert store.personal_foods[(user_id, "03017620422003")] == t_down
    assert "03017620422003" not in store.library

    # Remove from personal_foods, advance clock, and apply while OFF is still down.
    del store.personal_foods[(user_id, "03017620422003")]
    t_reused = t_down + timedelta(hours=2)
    store.clock = t_reused
    applied = client.post(
        f"/v1/nutrition/saved-meals/{down_meal.json()['id']}/apply",
        json={"entry_date": "2026-12-19", "meal_slot": "snacks"},
    )
    assert applied.status_code == 201
    assert store.personal_foods[(user_id, "03017620422003")] == t_reused
    assert "03017620422003" not in store.library


# ------------------------------------------------------------------- validation


_ITEMS_31 = [_off_item()] * 31


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("POST", "/v1/nutrition/saved-meals", {"name": "X", "items": []}),
        ("POST", "/v1/nutrition/saved-meals", {"name": "X", "items": _ITEMS_31}),
        ("POST", "/v1/nutrition/saved-meals", {"name": " ", "items": [_off_item()]}),
        (
            "POST",
            "/v1/nutrition/saved-meals",
            {"name": "x" * 81, "items": [_off_item()]},
        ),
        (
            "POST",
            "/v1/nutrition/saved-meals",
            {"name": "X", "items": [{**_off_item(), "custom_food_id": str(uuid4())}]},
        ),
        (
            "POST",
            "/v1/nutrition/saved-meals",
            {"name": "X", "items": [{"source_type": "custom", "quantity_g": 1.0}]},
        ),
        (
            "POST",
            "/v1/nutrition/saved-meals/from-slot",
            {"name": "X", "entry_date": "1999-12-31", "meal_slot": "lunch"},
        ),
        (
            "POST",
            "/v1/nutrition/saved-meals/from-slot",
            {"name": "X", "entry_date": "2026-12-19", "meal_slot": "brunch"},
        ),
        (
            "POST",
            f"/v1/nutrition/saved-meals/{uuid4()}/apply",
            {"entry_date": "2101-01-01", "meal_slot": "lunch"},
        ),
        ("PUT", "/v1/nutrition/saved-meals/not-a-uuid", {"name": "X", "items": []}),
    ],
)
def test_validation_fails_before_any_query(
    client: TestClient, pool: _FakePool, method: str, path: str, body: Any
) -> None:
    resp = client.request(method, path, json=body)
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "validation_error"
    assert pool.last_conn is None or pool.last_conn.cursor_statements == []


def test_saved_meals_require_authentication_before_db(
    client: TestClient, pool: _FakePool
) -> None:
    del client.headers["Authorization"]
    item = f"/v1/nutrition/saved-meals/{uuid4()}"
    write = {"name": "X", "items": [_off_item()]}
    slot = {"name": "X", "entry_date": "2026-12-19", "meal_slot": "lunch"}
    for method, url, body in (
        ("GET", "/v1/nutrition/saved-meals", None),
        ("POST", "/v1/nutrition/saved-meals", write),
        ("POST", "/v1/nutrition/saved-meals/from-slot", slot),
        ("GET", item, None),
        ("PUT", item, write),
        ("DELETE", item, None),
        ("POST", f"{item}/apply", {"entry_date": "2026-12-19", "meal_slot": "lunch"}),
    ):
        resp = client.request(method, url, json=body)
        assert resp.status_code == 401
        assert resp.json()["error"]["code"] == "unauthorized"
    assert pool.checkout_count == 0


def test_saved_meals_openapi_operations_and_documented_errors(
    jwks_client: Any, pool: _FakePool
) -> None:
    paths = _build_app(jwks_client, pool).openapi()["paths"]
    base = "/v1/nutrition/saved-meals"
    item = f"{base}/{{meal_id}}"
    common = {"401", "422", "500", "503"}
    for path, method, operation_id, statuses in (
        (base, "get", "listSavedMeals", {"200"}),
        (base, "post", "createSavedMeal", {"201", "409"}),
        (f"{base}/from-slot", "post", "createSavedMealFromSlot", {"201", "409"}),
        (item, "get", "getSavedMeal", {"200", "404"}),
        (item, "put", "updateSavedMeal", {"200", "404", "409"}),
        (item, "delete", "deleteSavedMeal", {"204", "404"}),
        (f"{item}/apply", "post", "applySavedMeal", {"201", "404", "409"}),
    ):
        operation = paths[path][method]
        assert operation["operationId"] == operation_id
        assert set(operation["responses"]) == statuses | common


# --------------------------------------------- local Supabase PostgreSQL (FORCE RLS)

_requires_local_db = pytest.mark.skipif(
    not is_local_supabase_postgres_reachable(),
    reason="Local Supabase PostgreSQL on 127.0.0.1:54322 is unreachable.",
)


@_requires_local_db
async def test_saved_meals_against_local_postgres_rls(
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
            food_cur = await admin_conn.execute(
                "INSERT INTO app.custom_foods (user_id, name, "
                "calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g) "
                "VALUES (%s, 'Oats', 389, 16.9, 66.3, 6.9) RETURNING id",
                (users[0],),
            )
            food_row = await food_cur.fetchone()
            assert food_row is not None
            food_id: UUID = food_row[0]
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=test_app),
                base_url="http://testserver",
            ) as api:
                created = await api.post(
                    "/v1/nutrition/saved-meals",
                    headers=headers_a,
                    json={
                        "name": "Oats Bowl",
                        "items": [_live_custom_item(food_id), _off_item()],
                    },
                )
                assert created.status_code == 201, created.text
                meal = created.json()
                meal_url = f"/v1/nutrition/saved-meals/{meal['id']}"
                assert meal["items"][0]["custom_food_id"] == str(food_id)

                foreign_live = await api.post(
                    "/v1/nutrition/saved-meals",
                    headers=headers_b,
                    json={"name": "Steal", "items": [_live_custom_item(food_id)]},
                )
                assert foreign_live.status_code == 422
                foreign_preserved = await api.post(
                    "/v1/nutrition/saved-meals",
                    headers=headers_b,
                    json={"name": "Steal", "items": [_preserved_custom_item(food_id)]},
                )
                assert foreign_preserved.status_code == 201, foreign_preserved.text
                assert foreign_preserved.json()["items"][0]["custom_food_id"] is None
                dup = await api.post(
                    "/v1/nutrition/saved-meals",
                    headers=headers_a,
                    json={"name": "oats bowl", "items": [_off_item()]},
                )
                assert dup.status_code == 409

                listed_b = (
                    await api.get("/v1/nutrition/saved-meals", headers=headers_b)
                ).json()
                assert [m["name"] for m in listed_b] == ["Steal"]
                for method in ("GET", "DELETE"):
                    resp = await api.request(method, meal_url, headers=headers_b)
                    assert resp.status_code == 404
                apply_b = await api.post(
                    f"{meal_url}/apply",
                    headers=headers_b,
                    json={"entry_date": "2026-12-19", "meal_slot": "lunch"},
                )
                assert apply_b.status_code == 404

                applied = await api.post(
                    f"{meal_url}/apply",
                    headers=headers_a,
                    json={"entry_date": "2026-12-19", "meal_slot": "lunch"},
                )
                assert applied.status_code == 201, applied.text
                lunch = applied.json()["slots"][1]["entries"]
                assert [e["food_name"] for e in lunch] == ["Oats", "Greek Yogurt 0%"]

                captured = await api.post(
                    "/v1/nutrition/saved-meals/from-slot",
                    headers=headers_a,
                    json={
                        "name": "Lunch Copy",
                        "entry_date": "2026-12-19",
                        "meal_slot": "lunch",
                    },
                )
                assert captured.status_code == 201, captured.text
                assert captured.json()["item_count"] == 2
                empty_b = await api.post(
                    "/v1/nutrition/saved-meals/from-slot",
                    headers=headers_b,
                    json={
                        "name": "Nothing",
                        "entry_date": "2026-12-19",
                        "meal_slot": "lunch",
                    },
                )
                assert empty_b.status_code == 422

                # CUJ 4: deleting the Custom Food keeps snapshots and never blocks PUT.
                await admin_conn.execute(
                    "DELETE FROM app.custom_foods WHERE id = %s", (food_id,)
                )
                edited = await api.put(
                    meal_url,
                    headers=headers_a,
                    json={
                        "name": "Oats Bowl",
                        "items": [
                            {
                                "source_type": "custom",
                                "custom_food_id": str(food_id),
                                "snapshot": {
                                    "food_name": "Oats",
                                    "calories_kcal_100g": 389.0,
                                    "protein_g_100g": 16.9,
                                    "carbs_g_100g": 66.3,
                                    "fat_g_100g": 6.9,
                                },
                                "quantity_g": 80.0,
                            }
                        ],
                    },
                )
                assert edited.status_code == 200, edited.text
                assert edited.json()["items"][0]["custom_food_id"] is None
                assert edited.json()["totals"]["calories_kcal"] == 311.2

                deleted = await api.delete(meal_url, headers=headers_a)
                assert deleted.status_code == 204
                day = (
                    await api.get(
                        "/v1/nutrition/diary",
                        headers=headers_a,
                        params={"date": "2026-12-19"},
                    )
                ).json()
                assert len(day["slots"][1]["entries"]) == 2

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
                    "Server Downloaded Yogurt",
                    "Fage Official",
                )
        finally:
            await db_pool.close()
            await admin_conn.execute(
                "DELETE FROM app.food_library WHERE off_code = '8001234567890'"
            )
            for uid in users:
                await delete_auth_user(admin_conn, uid)
