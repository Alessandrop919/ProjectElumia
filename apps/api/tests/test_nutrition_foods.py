import asyncio
import re
from collections.abc import AsyncIterator, Callable, Iterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace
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
from api.schemas.errors import ExternalServiceUnavailableError
from api.services.open_food_facts import BarcodeLookupCacheEntry, NormalizedOffFood

_NAME_BRAND_UQ = "custom_foods_user_name_brand_uq"
_BARCODE_UQ = "custom_foods_user_canonical_barcode_uq"
_BASE_TIME = datetime(2026, 12, 19, 8, 0, 0, tzinfo=UTC)


class _FakeUniqueViolation(pg_errors.UniqueViolation):
    def __init__(self, constraint_name: str) -> None:
        super().__init__("duplicate key value violates unique constraint")
        self._constraint_name = constraint_name

    @property
    def diag(self) -> Any:  # type: ignore[override]
        return SimpleNamespace(constraint_name=self._constraint_name)


@dataclass
class _StoredFood:
    id: UUID
    user_id: UUID
    name: str
    brand: str | None
    barcode: str | None
    macros: tuple[Decimal, Decimal, Decimal, Decimal]
    created_at: datetime
    updated_at: datetime

    def row(self) -> tuple[Any, ...]:
        return (
            self.id,
            self.name,
            self.brand,
            self.barcode,
            *self.macros,
            self.created_at,
            self.updated_at,
        )


def _canonical(barcode: str) -> str:
    return "0" + barcode if len(barcode) == 12 else barcode


def _ilike(pattern: str, value: str) -> bool:
    """PostgreSQL ILIKE with ESCAPE '!'."""
    parts: list[str] = []
    for token in re.findall(r"!.|.", pattern, re.DOTALL):
        if token == "%":
            parts.append(".*")
        elif token == "_":
            parts.append(".")
        else:
            parts.append(re.escape(token[-1]))
    return re.fullmatch("".join(parts), value, re.IGNORECASE | re.DOTALL) is not None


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
    foods: dict[UUID, _StoredFood] = field(default_factory=dict)
    library: dict[str, _StoredLibraryFood] = field(default_factory=dict)
    personal_foods: dict[tuple[UUID, str], datetime] = field(default_factory=dict)
    clock: datetime = _BASE_TIME
    count_override: int | None = None
    tick: int = 0

    def now(self) -> datetime:
        self.tick += 1
        return self.clock + timedelta(seconds=self.tick)

    def owned(self, user_id: UUID | None) -> list[_StoredFood]:
        return [f for f in self.foods.values() if f.user_id == user_id]

    def check_unique(self, candidate: _StoredFood) -> None:
        for other in self.owned(candidate.user_id):
            if other.id == candidate.id:
                continue
            if (other.name.strip().lower(), (other.brand or "").strip().lower()) == (
                candidate.name.strip().lower(),
                (candidate.brand or "").strip().lower(),
            ):
                raise _FakeUniqueViolation(_NAME_BRAND_UQ)
            if (
                other.barcode is not None
                and candidate.barcode is not None
                and _canonical(other.barcode) == _canonical(candidate.barcode)
            ):
                raise _FakeUniqueViolation(_BARCODE_UQ)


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
        owned = store.owned(conn.current_user_id)
        self._row = None
        self._rows = []
        if "PG_ADVISORY_XACT_LOCK" in normalized:
            return
        if normalized.startswith("SELECT COUNT(*)"):
            matching = self._filter(owned, params)
            count = store.count_override
            self._row = (count if count is not None else len(matching),)
        elif normalized.startswith("INSERT INTO APP.CUSTOM_FOODS"):
            user_id, name, brand, barcode, *macros = params
            assert user_id == conn.current_user_id
            now = store.now()
            food = _StoredFood(
                id=uuid4(),
                user_id=user_id,
                name=name,
                brand=brand,
                barcode=barcode,
                macros=tuple(Decimal(str(m)) for m in macros),  # type: ignore[arg-type]
                created_at=now,
                updated_at=now,
            )
            store.check_unique(food)
            store.foods[food.id] = food
            self._row = food.row()
        elif normalized.startswith("UPDATE APP.CUSTOM_FOODS"):
            name, brand, barcode, *macros, food_id = params
            existing = next((f for f in owned if f.id == food_id), None)
            if existing is None:
                return
            updated = _StoredFood(
                id=existing.id,
                user_id=existing.user_id,
                name=name,
                brand=brand,
                barcode=barcode,
                macros=tuple(Decimal(str(m)) for m in macros),  # type: ignore[arg-type]
                created_at=existing.created_at,
                updated_at=store.now(),
            )
            store.check_unique(updated)
            store.foods[food_id] = updated
            self._row = updated.row()
        elif normalized.startswith("DELETE FROM APP.CUSTOM_FOODS"):
            food = next((f for f in owned if f.id == params[0]), None)
            if food is not None:
                del store.foods[food.id]
                self._row = (food.id,)
        elif "FROM APP.CUSTOM_FOODS" in normalized and "CHAR_LENGTH(BARCODE) = 12" in normalized:
            assert "BARCODE IS NOT NULL" in normalized
            self._row = next(
                (
                    f.row()
                    for f in owned
                    if f.barcode is not None and _canonical(f.barcode) == params[0]
                ),
                None,
            )
        elif "FROM APP.FOOD_LIBRARY" in normalized and "ILIKE" in normalized:
            assert "FOOD_NAME ILIKE %S ESCAPE '!' OR BRAND ILIKE %S ESCAPE '!'" in (
                normalized
            )
            name_pattern, brand_pattern, limit = params
            assert name_pattern == brand_pattern
            matches = sorted(
                (
                    f
                    for f in store.library.values()
                    if _ilike(name_pattern, f.food_name)
                    or (f.brand is not None and _ilike(brand_pattern, f.brand))
                ),
                key=lambda f: (f.food_name.lower(), f.off_code),
            )
            self._rows = [
                (
                    f.off_code,
                    f.barcode,
                    f.food_name,
                    f.brand,
                    *f.macros,
                    f.image_url,
                    f.fetched_at,
                    True,
                )
                for f in matches[:limit]
            ]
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
            assert conn.current_user_id is not None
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
            assert user_id == conn.current_user_id
            store.personal_foods[(user_id, off_code)] = store.clock
        elif normalized.startswith("SELECT"):
            assert "ORDER BY UPDATED_AT DESC, ID DESC" in normalized
            *filter_params, limit, offset = params
            matching = self._filter(owned, tuple(filter_params))
            matching.sort(key=lambda f: (f.updated_at, f.id.int), reverse=True)
            self._rows = [f.row() for f in matching[offset : offset + limit]]
        else:
            raise AssertionError(f"Unexpected SQL: {normalized}")

    @staticmethod
    def _filter(foods: list[_StoredFood], params: tuple[Any, ...]) -> list[_StoredFood]:
        if not params:
            return list(foods)
        needle = (
            params[0][1:-1]
            .replace("!%", "%")
            .replace("!_", "_")
            .replace("!!", "!")
            .lower()
        )
        return [
            f
            for f in foods
            if needle in f.name.lower() or needle in (f.brand or "").lower()
        ]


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
        self.active = 0
        self.last_conn: _FakeConnection | None = None

    @asynccontextmanager
    async def connection(self) -> AsyncIterator[_FakeConnection]:
        self.checkout_count += 1
        self.active += 1
        conn = _FakeConnection(self.store)
        self.last_conn = conn
        try:
            yield conn
        finally:
            self.active -= 1


def _off_food(
    code: str = "3017620422003", image_url: str | None = None
) -> NormalizedOffFood:
    return NormalizedOffFood(
        off_code=code,
        barcode=code,
        name="Nutella",
        brand="Ferrero",
        kcal_per_100g=Decimal("539.00"),
        protein_g_per_100g=Decimal("6.30"),
        carbs_g_per_100g=Decimal("57.50"),
        fat_g_per_100g=Decimal("30.90"),
        image_url=image_url,
    )


class _FakeOffClient:
    """Records calls and the number of checked-out DB connections at call time."""

    def __init__(self, pool: _FakePool | None = None) -> None:
        self.pool = pool
        self.calls: list[tuple[Any, ...]] = []
        self.active_connections_at_call: list[int] = []
        self.fail = False
        self.lookup_hook: Callable[[str], Any] | None = None
        self.search_result: tuple[NormalizedOffFood, ...] = (_off_food(),)
        self.lookup_result = BarcodeLookupCacheEntry(
            food=None, prefill_name=None, prefill_brand=None, expires_at=0.0
        )

    def _record(self, *call: Any) -> None:
        self.calls.append(call)
        if self.pool is not None:
            self.active_connections_at_call.append(self.pool.active)
        if self.fail:
            raise ExternalServiceUnavailableError()

    async def search(self, q: str, limit: int) -> tuple[NormalizedOffFood, ...]:
        self._record("search", q, limit)
        return self.search_result

    async def lookup_barcode(self, barcode: str) -> BarcodeLookupCacheEntry:
        self._record("barcode", barcode)
        if self.lookup_hook is not None:
            result = self.lookup_hook(barcode)
            if asyncio.iscoroutine(result):
                return await result
        return self.lookup_result


def _build_app(jwks_client: Any, db_pool: Any, off_client: Any | None) -> FastAPI:
    test_app = create_app(cors_origins=[])
    test_app.state.jwks_client = jwks_client
    test_app.state.db_pool = db_pool
    if off_client is not None:
        test_app.state.off_client = off_client
    return test_app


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


def _food_body(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "name": "Overnight Oats",
        "brand": "Home",
        "barcode": None,
        "calories_kcal_100g": 150.5,
        "protein_g_100g": 6.25,
        "carbs_g_100g": 24.0,
        "fat_g_100g": 3.0,
    }
    body.update(overrides)
    return body


def _conflict(message: str) -> dict[str, Any]:
    return {"code": "conflict", "message": message, "details": None}


# ------------------------------------------------------------------- custom foods CRUD


def test_custom_food_crud_round_trip(
    client: TestClient, pool: _FakePool, user_id: UUID
) -> None:
    created = client.post("/v1/nutrition/custom-foods", json=_food_body(name="  Oats "))
    assert created.status_code == 201
    food = created.json()
    assert food["name"] == "Oats"
    assert food["calories_kcal_100g"] == 150.5
    assert food["protein_g_100g"] == 6.25
    assert pool.last_conn is not None
    lock_sql, lock_params = pool.last_conn.cursor_statements[0]
    assert "HASHTEXTEXTENDED('APP.CUSTOM_FOODS:'" in lock_sql
    assert lock_params == (user_id,)
    assert pool.last_conn.cursor_statements[1][0].startswith("SELECT COUNT(*)")

    second = client.post("/v1/nutrition/custom-foods", json=_food_body(name="Rice"))
    assert second.status_code == 201

    listed = client.get("/v1/nutrition/custom-foods", params={"limit": 1})
    assert listed.status_code == 200
    page = listed.json()
    assert [item["name"] for item in page["items"]] == ["Rice"]
    assert (page["total"], page["limit"], page["offset"], page["has_more"]) == (
        2,
        1,
        0,
        True,
    )

    searched = client.get("/v1/nutrition/custom-foods", params={"search": " oat "})
    assert [item["name"] for item in searched.json()["items"]] == ["Oats"]
    assert searched.json()["has_more"] is False

    updated = client.put(
        f"/v1/nutrition/custom-foods/{food['id']}",
        json=_food_body(name="Oats", barcode="012345678905", fat_g_100g=4.5),
    )
    assert updated.status_code == 200
    assert updated.json()["barcode"] == "012345678905"
    assert updated.json()["fat_g_100g"] == 4.5
    assert updated.json()["created_at"] == food["created_at"]

    deleted = client.delete(f"/v1/nutrition/custom-foods/{food['id']}")
    assert deleted.status_code == 204
    assert deleted.content == b""
    missing = client.delete(f"/v1/nutrition/custom-foods/{food['id']}")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "not_found"
    put_missing = client.put(
        f"/v1/nutrition/custom-foods/{food['id']}", json=_food_body()
    )
    assert put_missing.status_code == 404


def test_custom_food_cap_is_counted_under_the_user_lock(
    client: TestClient, store: _FakeStore, pool: _FakePool
) -> None:
    store.count_override = 500
    resp = client.post("/v1/nutrition/custom-foods", json=_food_body())
    assert resp.status_code == 409
    assert resp.json()["error"] == _conflict("Maximum of 500 custom foods reached.")
    assert store.foods == {}
    assert pool.last_conn is not None
    statements = [sql for sql, _ in pool.last_conn.cursor_statements]
    assert len(statements) == 2
    assert "PG_ADVISORY_XACT_LOCK" in statements[0]

    store.count_override = 499
    assert (
        client.post("/v1/nutrition/custom-foods", json=_food_body()).status_code == 201
    )


def test_duplicate_name_brand_and_canonical_barcode_map_to_409(
    client: TestClient,
) -> None:
    first = client.post(
        "/v1/nutrition/custom-foods",
        json=_food_body(name="Granola", brand="Acme", barcode="012345678905"),
    )
    assert first.status_code == 201
    other = client.post("/v1/nutrition/custom-foods", json=_food_body(name="Muesli"))
    assert other.status_code == 201

    name_dup = client.post(
        "/v1/nutrition/custom-foods", json=_food_body(name="granola ", brand="ACME")
    )
    assert name_dup.status_code == 409
    assert name_dup.json()["error"] == _conflict(
        "A custom food with this name and brand already exists."
    )

    # 12-digit UPC-A and its zero-padded EAN-13 form are the same canonical barcode.
    barcode_dup = client.post(
        "/v1/nutrition/custom-foods",
        json=_food_body(name="Granola 2", barcode="0012345678905"),
    )
    assert barcode_dup.status_code == 409
    assert barcode_dup.json()["error"] == _conflict(
        "A custom food with this barcode already exists."
    )

    put_dup = client.put(
        f"/v1/nutrition/custom-foods/{other.json()['id']}",
        json=_food_body(name="Muesli", barcode="0012345678905"),
    )
    assert put_dup.status_code == 409
    assert put_dup.json()["error"]["message"] == (
        "A custom food with this barcode already exists."
    )


@pytest.mark.parametrize(
    ("method", "path", "kwargs"),
    [
        ("POST", "/v1/nutrition/custom-foods", {"json": _food_body(name="")}),
        ("POST", "/v1/nutrition/custom-foods", {"json": _food_body(barcode="123")}),
        (
            "POST",
            "/v1/nutrition/custom-foods",
            {"json": _food_body(calories_kcal_100g=1200.01)},
        ),
        ("POST", "/v1/nutrition/custom-foods", {"json": _food_body(extra=1)}),
        ("PUT", "/v1/nutrition/custom-foods/not-a-uuid", {"json": _food_body()}),
        ("GET", "/v1/nutrition/custom-foods", {"params": {"limit": 0}}),
        ("GET", "/v1/nutrition/custom-foods", {"params": {"limit": 101}}),
        ("GET", "/v1/nutrition/custom-foods", {"params": {"offset": 501}}),
        ("GET", "/v1/nutrition/custom-foods", {"params": {"search": "a\x00b"}}),
        ("GET", "/v1/nutrition/custom-foods", {"params": {"search": "x" * 121}}),
    ],
)
def test_custom_food_validation_fails_before_any_query(
    client: TestClient,
    pool: _FakePool,
    method: str,
    path: str,
    kwargs: dict[str, Any],
) -> None:
    resp = client.request(method, path, **kwargs)
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "validation_error"
    # FastAPI enters the AuthenticatedDb dependency while collecting validation errors,
    # so assert that no SQL statement ran rather than zero checkouts.
    assert pool.last_conn is None or pool.last_conn.cursor_statements == []


# ------------------------------------------------------------------------- OFF search


def test_search_releases_db_before_off_and_maps_results(
    client: TestClient, pool: _FakePool, off_client: _FakeOffClient
) -> None:
    photo = "https://images.openfoodfacts.org/images/products/301/762/042/2003/front_en.633.200.jpg"
    off_client.search_result = (_off_food(image_url=photo), _off_food(code="40000000"))
    resp = client.get(
        "/v1/nutrition/foods/search", params={"q": "  nutella ", "limit": 5}
    )
    assert resp.status_code == 200
    assert resp.json() == {
        "items": [
            {
                "source_type": "open_food_facts",
                "custom_food_id": None,
                "off_code": "3017620422003",
                "food_name": "Nutella",
                "brand": "Ferrero",
                "barcode": "3017620422003",
                "calories_kcal_100g": 539.0,
                "protein_g_100g": 6.3,
                "carbs_g_100g": 57.5,
                "fat_g_100g": 30.9,
                "image_url": photo,
            },
            {
                "source_type": "open_food_facts",
                "custom_food_id": None,
                "off_code": "40000000",
                "food_name": "Nutella",
                "brand": "Ferrero",
                "barcode": "40000000",
                "calories_kcal_100g": 539.0,
                "protein_g_100g": 6.3,
                "carbs_g_100g": 57.5,
                "fat_g_100g": 30.9,
                "image_url": None,
            },
        ]
    }
    assert off_client.calls == [("search", "nutella", 5)]
    assert off_client.active_connections_at_call == [0]
    assert pool.checkout_count == 1
    # Results that are not used are not stored.
    assert pool.store.library == {}
    assert pool.store.personal_foods == {}

    assert client.get("/v1/nutrition/foods/search", params={"q": "milk"}).status_code
    assert off_client.calls[-1] == ("search", "milk", 20)
    assert off_client.active_connections_at_call == [0, 0]


def _add_library_food(
    store: _FakeStore, code: str, name: str, brand: str | None = None
) -> None:
    store.library[code] = _StoredLibraryFood(
        off_code=code,
        barcode=code,
        food_name=name,
        brand=brand,
        macros=(Decimal(100), Decimal(10), Decimal(10), Decimal(2)),
        image_url=None,
        fetched_at=_BASE_TIME,
    )


def _search_codes(client: TestClient, **params: Any) -> list[str]:
    resp = client.get("/v1/nutrition/foods/search", params=params)
    assert resp.status_code == 200, resp.text
    return [item["off_code"] for item in resp.json()["items"]]


def test_search_lists_library_name_and_brand_matches_first_without_duplicates(
    client: TestClient, store: _FakeStore, off_client: _FakeOffClient
) -> None:
    _add_library_food(store, "012345678905", "Oat Drink")
    _add_library_food(store, "40000000", "Porridge", brand="OATLY")
    _add_library_food(store, "50000000", "Water")
    off_client.search_result = (
        _off_food(code="40000000"),
        _off_food(code="0012345678905"),  # 13-digit form of a library code
        _off_food(code="3017620422003"),
    )
    assert _search_codes(client, q="oat") == [
        "012345678905",
        "40000000",
        "3017620422003",
    ]
    assert set(store.library) == {"012345678905", "40000000", "50000000"}
    assert store.personal_foods == {}


def test_search_keeps_one_of_two_library_forms_of_a_code(
    client: TestClient, store: _FakeStore, off_client: _FakeOffClient
) -> None:
    _add_library_food(store, "012345678905", "Oat A")
    _add_library_food(store, "0012345678905", "Oat B")
    off_client.search_result = ()
    assert _search_codes(client, q="oat") == ["012345678905"]


@pytest.mark.parametrize(
    ("library_count", "expected"),
    [
        (2, ["10000000", "10000001", "90000000"]),
        (3, ["10000000", "10000001", "10000002"]),
        (4, ["10000000", "10000001", "10000002"]),
    ],
)
def test_search_keeps_library_and_off_results_within_limit(
    client: TestClient,
    store: _FakeStore,
    off_client: _FakeOffClient,
    library_count: int,
    expected: list[str],
) -> None:
    for index in range(library_count):
        _add_library_food(store, f"1000000{index}", f"Oat {index}")
    off_client.search_result = (
        _off_food(code="90000000"),
        _off_food(code="90000001"),
    )
    assert _search_codes(client, q="oat", limit=3) == expected


@pytest.mark.parametrize(
    ("q", "expected"),
    [
        ("0%", ["10000000"]),
        ("a_b", ["20000000"]),
        ("y!", ["30000000"]),
    ],
)
def test_search_treats_wildcards_in_text_literally(
    client: TestClient,
    store: _FakeStore,
    off_client: _FakeOffClient,
    q: str,
    expected: list[str],
) -> None:
    _add_library_food(store, "10000000", "100% Juice")
    _add_library_food(store, "11000000", "100 Grams")
    _add_library_food(store, "20000000", "A_B Bar")
    _add_library_food(store, "21000000", "AxB Bar")
    _add_library_food(store, "30000000", "Yummy!")
    off_client.search_result = ()
    assert _search_codes(client, q=q) == expected


@pytest.mark.parametrize(
    "params",
    [
        {"q": "oa"},
        {"q": "x" * 80},
        {"q": "milk", "limit": 1},
        {"q": "milk", "limit": 25},
    ],
)
def test_search_accepts_exact_q_and_limit_bounds(
    client: TestClient, off_client: _FakeOffClient, params: dict[str, Any]
) -> None:
    assert client.get("/v1/nutrition/foods/search", params=params).status_code == 200
    assert off_client.calls == [("search", params["q"], params.get("limit", 20))]


@pytest.mark.parametrize(
    "params",
    [
        {},
        {"q": "a"},
        {"q": " a "},
        {"q": "x" * 81},
        {"q": "ok\x07"},
        {"q": "milk", "limit": 0},
        {"q": "milk", "limit": 26},
    ],
)
def test_search_bounds_q_and_limit_before_calling_off(
    client: TestClient,
    pool: _FakePool,
    off_client: _FakeOffClient,
    params: dict[str, Any],
) -> None:
    resp = client.get("/v1/nutrition/foods/search", params=params)
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "validation_error"
    assert off_client.calls == []
    assert pool.checkout_count == 0


def test_search_maps_off_outage_and_missing_client_to_503(
    client: TestClient,
    off_client: _FakeOffClient,
    jwks_client: Any,
    pool: _FakePool,
    es256_keypair: ES256KeyPair,
    user_id: UUID,
) -> None:
    off_client.fail = True
    resp = client.get("/v1/nutrition/foods/search", params={"q": "milk"})
    assert resp.status_code == 503
    assert resp.json()["error"]["code"] == "external_service_unavailable"

    # No context manager: skip lifespan so no real OFF client is constructed.
    bare = TestClient(_build_app(jwks_client, pool, None))
    bare.headers.update(_auth_headers(es256_keypair, user_id))
    missing = bare.get("/v1/nutrition/foods/search", params={"q": "milk"})
    assert missing.status_code == 503
    assert missing.json()["error"]["code"] == "external_service_unavailable"


def test_search_returns_library_matches_when_off_is_down_or_missing(
    client: TestClient,
    store: _FakeStore,
    off_client: _FakeOffClient,
    jwks_client: Any,
    pool: _FakePool,
    es256_keypair: ES256KeyPair,
    user_id: UUID,
) -> None:
    _add_library_food(store, "40000000", "Oat Drink")
    off_client.fail = True
    assert _search_codes(client, q="oat") == ["40000000"]
    assert off_client.active_connections_at_call == [0]

    bare = TestClient(_build_app(jwks_client, pool, None))
    bare.headers.update(_auth_headers(es256_keypair, user_id))
    assert _search_codes(bare, q="oat") == ["40000000"]
    assert store.personal_foods == {}


# ---------------------------------------------------------------------- barcode lookup


def test_barcode_lookup_short_circuits_on_custom_food_during_off_outage(
    client: TestClient, pool: _FakePool, off_client: _FakeOffClient
) -> None:
    created = client.post(
        "/v1/nutrition/custom-foods",
        json=_food_body(name="Protein Bar", brand=None, barcode="012345678905"),
    ).json()
    off_client.fail = True

    for scanned in ("012345678905", "0012345678905", " 0012345678905 "):
        resp = client.get(f"/v1/nutrition/foods/barcode/{scanned}")
        assert resp.status_code == 200
        body = resp.json()
        assert body["barcode"] == scanned.strip()
        assert body["found"] is True
        assert body["prefill_name"] is None
        assert body["food"]["source_type"] == "custom"
        assert body["food"]["custom_food_id"] == created["id"]
        assert body["food"]["barcode"] == "012345678905"
        assert body["food"]["off_code"] is None
        assert body["food"]["image_url"] is None
        sql, params = pool.last_conn.cursor_statements[-1]  # type: ignore[union-attr]
        assert params == ("0012345678905",)
        assert "CHAR_LENGTH(BARCODE) = 12 THEN '0' || BARCODE" in sql
    assert off_client.calls == []


def test_barcode_lookup_closes_db_before_off_and_maps_results(
    client: TestClient,
    store: _FakeStore,
    pool: _FakePool,
    off_client: _FakeOffClient,
    user_id: UUID,
) -> None:
    photo = "https://images.openfoodfacts.org/images/products/301/762/042/2003/front_en.633.200.jpg"
    off_client.lookup_result = BarcodeLookupCacheEntry(
        food=_off_food(image_url=photo),
        prefill_name=None,
        prefill_brand=None,
        expires_at=1.0,
    )
    found = client.get("/v1/nutrition/foods/barcode/3017620422003")
    assert found.status_code == 200
    assert found.json()["found"] is True
    assert found.json()["food"]["source_type"] == "open_food_facts"
    assert found.json()["food"]["calories_kcal_100g"] == 539.0
    assert found.json()["food"]["image_url"] == photo
    assert off_client.calls == [("barcode", "3017620422003")]
    assert off_client.active_connections_at_call == [0]
    assert pool.checkout_count == 2
    assert pool.active == 0
    assert pool.last_conn is not None and pool.last_conn.role_set
    assert "3017620422003" in store.library
    assert (user_id, "3017620422003") in store.personal_foods

    off_client.lookup_result = BarcodeLookupCacheEntry(
        food=None, prefill_name="Mystery Snack", prefill_brand="Acme", expires_at=1.0
    )
    stub = client.get("/v1/nutrition/foods/barcode/40000000")
    assert stub.json() == {
        "barcode": "40000000",
        "found": False,
        "food": None,
        "prefill_name": "Mystery Snack",
        "prefill_brand": "Acme",
    }
    assert off_client.active_connections_at_call == [0, 0]
    assert "40000000" not in store.library
    assert (user_id, "40000000") not in store.personal_foods

    off_client.fail = True
    outage = client.get("/v1/nutrition/foods/barcode/40000000")
    assert outage.status_code == 503
    assert outage.json()["error"]["code"] == "external_service_unavailable"
    assert off_client.active_connections_at_call == [0, 0, 0]


def test_barcode_lookup_fresh_library_skips_off_at_exact_30_days(
    client: TestClient,
    store: _FakeStore,
    pool: _FakePool,
    off_client: _FakeOffClient,
    user_id: UUID,
) -> None:
    photo = "https://images.openfoodfacts.org/images/products/301/762/042/2003/front_en.633.200.jpg"
    store.library["3017620422003"] = _StoredLibraryFood(
        off_code="3017620422003",
        barcode="3017620422003",
        food_name="Stored Nutella",
        brand="Ferrero",
        macros=(Decimal("539.00"), Decimal("6.30"), Decimal("57.50"), Decimal("30.90")),
        image_url=photo,
        fetched_at=store.clock - timedelta(days=30),
    )
    off_client.fail = True

    resp = client.get("/v1/nutrition/foods/barcode/3017620422003")
    assert resp.status_code == 200
    body = resp.json()
    assert body["found"] is True
    assert body["food"]["food_name"] == "Stored Nutella"
    assert body["food"]["image_url"] == photo
    assert off_client.calls == []
    assert pool.checkout_count == 1
    assert store.personal_foods[(user_id, "3017620422003")] == store.clock


def test_barcode_lookup_stale_library_refreshes_just_over_30_days(
    client: TestClient,
    store: _FakeStore,
    pool: _FakePool,
    off_client: _FakeOffClient,
    user_id: UUID,
) -> None:
    stale_time = store.clock - timedelta(days=30, seconds=1)
    store.library["3017620422003"] = _StoredLibraryFood(
        off_code="3017620422003",
        barcode="3017620422003",
        food_name="Old Nutella",
        brand="Old Ferrero",
        macros=(Decimal("500.00"), Decimal("5.00"), Decimal("50.00"), Decimal("25.00")),
        image_url=None,
        fetched_at=stale_time,
    )
    new_photo = "https://images.openfoodfacts.org/images/products/301/762/042/2003/front_en.999.200.jpg"
    off_client.lookup_result = BarcodeLookupCacheEntry(
        food=_off_food(image_url=new_photo),
        prefill_name=None,
        prefill_brand=None,
        expires_at=1.0,
    )

    resp = client.get("/v1/nutrition/foods/barcode/3017620422003")
    assert resp.status_code == 200
    body = resp.json()
    assert body["found"] is True
    assert body["food"]["food_name"] == "Nutella"
    assert body["food"]["calories_kcal_100g"] == 539.0
    assert body["food"]["image_url"] == new_photo
    assert off_client.calls == [("barcode", "3017620422003")]
    assert off_client.active_connections_at_call == [0]
    assert pool.checkout_count == 2
    assert store.library["3017620422003"].food_name == "Nutella"
    assert store.library["3017620422003"].fetched_at == store.clock
    assert store.personal_foods[(user_id, "3017620422003")] == store.clock


@pytest.mark.parametrize("off_down", [True, False])
def test_barcode_lookup_stale_library_falls_back_on_off_failure_or_miss(
    client: TestClient,
    store: _FakeStore,
    pool: _FakePool,
    off_client: _FakeOffClient,
    user_id: UUID,
    off_down: bool,
) -> None:
    stale_time = store.clock - timedelta(days=31)
    store.library["3017620422003"] = _StoredLibraryFood(
        off_code="3017620422003",
        barcode="3017620422003",
        food_name="Stored Stale Oats",
        brand="Mill",
        macros=(Decimal("370.00"), Decimal("13.00"), Decimal("60.00"), Decimal("7.00")),
        image_url=None,
        fetched_at=stale_time,
    )
    off_client.fail = off_down
    off_client.lookup_result = BarcodeLookupCacheEntry(
        food=None,
        prefill_name=None,
        prefill_brand=None,
        expires_at=1.0,
    )

    resp = client.get("/v1/nutrition/foods/barcode/3017620422003")
    assert resp.status_code == 200
    body = resp.json()
    assert body["found"] is True
    assert body["food"]["off_code"] == "3017620422003"
    assert body["food"]["food_name"] == "Stored Stale Oats"
    assert body["food"]["calories_kcal_100g"] == 370.0
    assert off_client.calls == [("barcode", "3017620422003")]
    assert off_client.active_connections_at_call == [0]
    assert pool.checkout_count == 2
    assert store.library["3017620422003"].fetched_at == stale_time
    assert store.personal_foods[(user_id, "3017620422003")] == store.clock


def test_barcode_lookup_custom_food_wins_over_library_without_personal_food_write(
    client: TestClient,
    store: _FakeStore,
    off_client: _FakeOffClient,
    user_id: UUID,
) -> None:
    created = client.post(
        "/v1/nutrition/custom-foods",
        json=_food_body(name="My Custom Oats", brand="Home", barcode="012345678905"),
    ).json()
    store.library["0012345678905"] = _StoredLibraryFood(
        off_code="0012345678905",
        barcode="0012345678905",
        food_name="Library Oats",
        brand="Other",
        macros=(Decimal("350.00"), Decimal("10.00"), Decimal("60.00"), Decimal("5.00")),
        image_url=None,
        fetched_at=store.clock,
    )
    off_client.fail = True

    resp = client.get("/v1/nutrition/foods/barcode/0012345678905")
    assert resp.status_code == 200
    body = resp.json()
    assert body["food"]["source_type"] == "custom"
    assert body["food"]["custom_food_id"] == created["id"]
    assert off_client.calls == []
    assert (user_id, "0012345678905") not in store.personal_foods


def test_barcode_lookup_canonical_12_and_13_digit_library_matching(
    client: TestClient,
    store: _FakeStore,
    off_client: _FakeOffClient,
    user_id: UUID,
) -> None:
    store.library["012345678905"] = _StoredLibraryFood(
        off_code="012345678905",
        barcode="012345678905",
        food_name="UPC-A Stored",
        brand="Acme",
        macros=(Decimal("100.00"), Decimal("4.00"), Decimal("18.00"), Decimal("1.50")),
        image_url=None,
        fetched_at=store.clock,
    )
    store.library["0098765432109"] = _StoredLibraryFood(
        off_code="0098765432109",
        barcode="0098765432109",
        food_name="EAN-13 Stored",
        brand="Beta",
        macros=(Decimal("200.00"), Decimal("8.00"), Decimal("20.00"), Decimal("9.00")),
        image_url=None,
        fetched_at=store.clock,
    )
    off_client.fail = True

    hit_13 = client.get("/v1/nutrition/foods/barcode/0012345678905")
    assert hit_13.status_code == 200
    assert hit_13.json()["barcode"] == "0012345678905"
    assert hit_13.json()["food"]["off_code"] == "012345678905"
    assert hit_13.json()["food"]["food_name"] == "UPC-A Stored"
    assert (user_id, "012345678905") in store.personal_foods

    hit_12 = client.get("/v1/nutrition/foods/barcode/098765432109")
    assert hit_12.status_code == 200
    assert hit_12.json()["barcode"] == "098765432109"
    assert hit_12.json()["food"]["off_code"] == "0098765432109"
    assert hit_12.json()["food"]["food_name"] == "EAN-13 Stored"
    assert (user_id, "0098765432109") in store.personal_foods


async def test_barcode_lookup_concurrent_scans_do_not_hold_db_or_fail(
    jwks_client: Any,
    store: _FakeStore,
    pool: _FakePool,
    off_client: _FakeOffClient,
    es256_keypair: ES256KeyPair,
) -> None:
    user_a = uuid4()
    user_b = uuid4()
    arrivals = 0
    both_in_http = asyncio.Event()

    async def slow_lookup(barcode: str) -> BarcodeLookupCacheEntry:
        nonlocal arrivals
        assert pool.active == 0
        arrivals += 1
        if arrivals == 2:
            both_in_http.set()
        await asyncio.wait_for(both_in_http.wait(), timeout=2.0)
        return BarcodeLookupCacheEntry(
            food=_off_food(code=barcode),
            prefill_name=None,
            prefill_brand=None,
            expires_at=1.0,
        )

    off_client.lookup_hook = slow_lookup
    test_app = _build_app(jwks_client, pool, off_client)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=test_app),
        base_url="http://testserver",
    ) as api:
        resp_a, resp_b = await asyncio.gather(
            api.get(
                "/v1/nutrition/foods/barcode/3017620422003",
                headers=_auth_headers(es256_keypair, user_a),
            ),
            api.get(
                "/v1/nutrition/foods/barcode/3017620422003",
                headers=_auth_headers(es256_keypair, user_b),
            ),
        )

    assert resp_a.status_code == 200
    assert resp_b.status_code == 200
    assert resp_a.json()["food"]["off_code"] == "3017620422003"
    assert resp_b.json()["food"]["off_code"] == "3017620422003"
    assert off_client.active_connections_at_call == [0, 0]
    assert pool.active == 0
    assert len(store.library) == 1
    assert (user_a, "3017620422003") in store.personal_foods
    assert (user_b, "3017620422003") in store.personal_foods


@pytest.mark.parametrize("barcode", ["1234567", "123456789", "abcdefgh", "1" * 15])
def test_barcode_lookup_rejects_invalid_barcodes_before_db(
    client: TestClient, pool: _FakePool, off_client: _FakeOffClient, barcode: str
) -> None:
    resp = client.get(f"/v1/nutrition/foods/barcode/{barcode}")
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "validation_error"
    assert pool.checkout_count == 0
    assert off_client.calls == []


def test_nutrition_foods_require_authentication_before_db_or_off(
    client: TestClient, pool: _FakePool, off_client: _FakeOffClient
) -> None:
    del client.headers["Authorization"]
    item = f"/v1/nutrition/custom-foods/{uuid4()}"
    for method, url, kwargs in (
        ("GET", "/v1/nutrition/custom-foods", {}),
        ("POST", "/v1/nutrition/custom-foods", {"json": _food_body()}),
        ("PUT", item, {"json": _food_body()}),
        ("DELETE", item, {}),
        ("GET", "/v1/nutrition/foods/search", {"params": {"q": "milk"}}),
        ("GET", "/v1/nutrition/foods/barcode/3017620422003", {}),
    ):
        resp = client.request(method, url, **kwargs)
        assert resp.status_code == 401
        assert resp.json()["error"]["code"] == "unauthorized"
    assert pool.checkout_count == 0
    assert off_client.calls == []


def test_nutrition_foods_openapi_operations_and_documented_errors(
    jwks_client: Any, pool: _FakePool
) -> None:
    paths = _build_app(jwks_client, pool, None).openapi()["paths"]
    item = "/v1/nutrition/custom-foods/{food_id}"
    common = {"401", "422", "500", "503"}
    for path, method, operation_id, statuses in (
        ("/v1/nutrition/custom-foods", "get", "listCustomFoods", {"200"}),
        ("/v1/nutrition/custom-foods", "post", "createCustomFood", {"201", "409"}),
        (item, "put", "updateCustomFood", {"200", "404", "409"}),
        (item, "delete", "deleteCustomFood", {"204", "404"}),
        ("/v1/nutrition/foods/search", "get", "searchOpenFoodFacts", {"200"}),
        (
            "/v1/nutrition/foods/barcode/{barcode}",
            "get",
            "lookupFoodByBarcode",
            {"200"},
        ),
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
async def test_custom_foods_against_local_postgres_rls(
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
    off = _FakeOffClient()
    test_app = _build_app(jwks_client, db_pool, off)
    users = (uuid4(), uuid4())
    headers_a, headers_b = (_auth_headers(es256_keypair, uid) for uid in users)

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        try:
            await db_pool.open()
            for uid in users:
                await seed_auth_user(admin_conn, user_id=uid)
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=test_app),
                base_url="http://testserver",
            ) as api:
                url = "/v1/nutrition/custom-foods"
                created = await api.post(
                    url,
                    headers=headers_a,
                    json=_food_body(name="Skyr", brand="Farm", barcode="012345678905"),
                )
                assert created.status_code == 201, created.text
                food = created.json()
                assert food["calories_kcal_100g"] == 150.5

                name_dup = await api.post(
                    url, headers=headers_a, json=_food_body(name=" skyr", brand="FARM")
                )
                assert name_dup.status_code == 409
                assert name_dup.json()["error"]["message"] == (
                    "A custom food with this name and brand already exists."
                )
                barcode_dup = await api.post(
                    url,
                    headers=headers_a,
                    json=_food_body(name="Other", barcode="0012345678905"),
                )
                assert barcode_dup.status_code == 409
                assert barcode_dup.json()["error"]["message"] == (
                    "A custom food with this barcode already exists."
                )

                # Same name and barcode are allowed for another user (owner-scoped).
                other = await api.post(
                    url,
                    headers=headers_b,
                    json=_food_body(name="Skyr", brand="Farm", barcode="012345678905"),
                )
                assert other.status_code == 201

                off.fail = True
                hit = await api.get(
                    "/v1/nutrition/foods/barcode/0012345678905", headers=headers_a
                )
                assert hit.status_code == 200
                assert hit.json()["food"]["custom_food_id"] == food["id"]
                assert off.calls == []

                listed_b = (await api.get(url, headers=headers_b)).json()
                assert [i["id"] for i in listed_b["items"]] == [other.json()["id"]]
                assert listed_b["total"] == 1

                foreign_put = await api.put(
                    f"{url}/{food['id']}", headers=headers_b, json=_food_body()
                )
                assert foreign_put.status_code == 404
                foreign_delete = await api.delete(
                    f"{url}/{food['id']}", headers=headers_b
                )
                assert foreign_delete.status_code == 404

                updated = await api.put(
                    f"{url}/{food['id']}",
                    headers=headers_a,
                    json=_food_body(name="Skyr", brand="Farm", barcode=None),
                )
                assert updated.status_code == 200
                assert updated.json()["barcode"] is None
                assert updated.json()["updated_at"] >= food["updated_at"]

                off.fail = False
                miss = await api.get(
                    "/v1/nutrition/foods/barcode/012345678905", headers=headers_a
                )
                assert miss.status_code == 200
                assert miss.json()["found"] is False
                assert off.calls == [("barcode", "012345678905")]

                deleted = await api.delete(f"{url}/{food['id']}", headers=headers_a)
                assert deleted.status_code == 204
                assert (await api.get(url, headers=headers_a)).json()["total"] == 0
        finally:
            await db_pool.close()
            for uid in users:
                await delete_auth_user(admin_conn, uid)


@_requires_local_db
async def test_barcode_library_persistence_against_local_postgres_rls(
    jwks_client: Any, es256_keypair: ES256KeyPair
) -> None:
    db_pool = AsyncConnectionPool(
        conninfo=get_local_database_url(),
        open=False,
        min_size=1,
        max_size=4,
        timeout=5.0,
        kwargs={"prepare_threshold": None, "options": "-c statement_timeout=5000"},
    )
    off = _FakeOffClient()
    test_app = _build_app(jwks_client, db_pool, off)
    users = (uuid4(), uuid4())
    headers_a, headers_b = (_auth_headers(es256_keypair, uid) for uid in users)
    barcode_12 = "018888777766"
    barcode_13 = "0018888777766"
    concurrent_code = "018888777755"
    photo = "https://images.openfoodfacts.org/images/products/test-barcode.jpg"

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        try:
            await db_pool.open()
            for uid in users:
                await seed_auth_user(admin_conn, user_id=uid)

            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=test_app),
                base_url="http://testserver",
            ) as api:
                # 1. New food scan writes app.food_library and user A's personal_foods.
                off.lookup_result = BarcodeLookupCacheEntry(
                    food=_off_food(code=barcode_12, image_url=photo),
                    prefill_name=None,
                    prefill_brand=None,
                    expires_at=1.0,
                )
                first = await api.get(
                    f"/v1/nutrition/foods/barcode/{barcode_12}", headers=headers_a
                )
                assert first.status_code == 200, first.text
                assert first.json()["found"] is True
                assert first.json()["food"]["off_code"] == barcode_12
                assert first.json()["food"]["image_url"] == photo
                assert off.calls == [("barcode", barcode_12)]

                # 2. User B scans 13-digit equivalent while OFF is down -> fresh library hit.
                off.fail = True
                second = await api.get(
                    f"/v1/nutrition/foods/barcode/{barcode_13}", headers=headers_b
                )
                assert second.status_code == 200, second.text
                assert second.json()["food"]["off_code"] == barcode_12
                assert off.calls == [("barcode", barcode_12)]

                # 3. Age the library row past 30 days: OFF down -> stale fallback (200 OK).
                await admin_conn.execute(
                    "UPDATE app.food_library "
                    "SET fetched_at = now() - interval '30 days 1 minute' "
                    "WHERE off_code = %s",
                    (barcode_12,),
                )
                stale_down = await api.get(
                    f"/v1/nutrition/foods/barcode/{barcode_12}", headers=headers_a
                )
                assert stale_down.status_code == 200
                assert stale_down.json()["food"]["food_name"] == "Nutella"
                assert off.calls == [
                    ("barcode", barcode_12),
                    ("barcode", barcode_12),
                ]

                # 4. Stale row with OFF healthy -> refreshes library row.
                off.fail = False
                off.lookup_result = BarcodeLookupCacheEntry(
                    food=NormalizedOffFood(
                        off_code=barcode_12,
                        barcode=barcode_12,
                        name="Nutella Refreshed",
                        brand="Ferrero",
                        kcal_per_100g=Decimal("540.00"),
                        protein_g_per_100g=Decimal("6.50"),
                        carbs_g_per_100g=Decimal("57.00"),
                        fat_g_per_100g=Decimal("31.00"),
                        image_url=photo,
                    ),
                    prefill_name=None,
                    prefill_brand=None,
                    expires_at=1.0,
                )
                refreshed = await api.get(
                    f"/v1/nutrition/foods/barcode/{barcode_12}", headers=headers_a
                )
                assert refreshed.status_code == 200
                assert refreshed.json()["food"]["food_name"] == "Nutella Refreshed"

                # 5. Concurrent scans for same user on uncached barcode against Postgres.
                off.lookup_result = BarcodeLookupCacheEntry(
                    food=_off_food(code=concurrent_code, image_url=None),
                    prefill_name=None,
                    prefill_brand=None,
                    expires_at=1.0,
                )
                c1, c2 = await asyncio.gather(
                    api.get(
                        f"/v1/nutrition/foods/barcode/{concurrent_code}",
                        headers=headers_a,
                    ),
                    api.get(
                        f"/v1/nutrition/foods/barcode/{concurrent_code}",
                        headers=headers_a,
                    ),
                )
                assert c1.status_code == 200
                assert c2.status_code == 200

            pf_cur = await admin_conn.execute(
                "SELECT user_id, off_code FROM app.personal_foods "
                "WHERE user_id = ANY(%s) ORDER BY user_id, off_code",
                (list(users),),
            )
            pf_rows = await pf_cur.fetchall()
            assert (users[0], barcode_12) in pf_rows
            assert (users[0], concurrent_code) in pf_rows
            assert (users[1], barcode_12) in pf_rows
        finally:
            await db_pool.close()
            await admin_conn.execute(
                "DELETE FROM app.food_library WHERE off_code = ANY(%s)",
                ([barcode_12, concurrent_code],),
            )
            for uid in users:
                await delete_auth_user(admin_conn, uid)
