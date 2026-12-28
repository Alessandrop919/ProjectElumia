"""Unit tests for /v1/nutrition/library with a fake RLS database (US-0040).

Merge, ordering, search, removal and isolation run against PostgreSQL in
test_rls_integration_nutrition.py.
"""

from collections.abc import AsyncIterator, Callable, Iterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any, Self
from uuid import UUID, uuid4

import httpx
import pytest
from conftest import (
    TEST_JWKS_URL,
    TEST_JWT_AUDIENCE,
    TEST_JWT_ISSUER,
    ES256KeyPair,
    FakeClock,
    make_es256_token,
)
from fastapi.testclient import TestClient

from api.auth.jwks import JWKSClient
from api.main import create_app

_USED_AT = datetime(2026, 12, 15, 12, 0, tzinfo=UTC)
_PATH = "/v1/nutrition/library"


def _row(**overrides: Any) -> tuple[Any, ...]:
    values: dict[str, Any] = {
        "source_type": "open_food_facts",
        "custom_food_id": None,
        "off_code": "3017620422003",
        "food_name": "Nutella",
        "brand": "Ferrero",
        "barcode": "3017620422003",
        "calories_kcal_100g": Decimal("539.00"),
        "protein_g_100g": Decimal("6.30"),
        "carbs_g_100g": Decimal("57.50"),
        "fat_g_100g": Decimal("30.90"),
        "image_url": "https://images.openfoodfacts.org/images/products/1.jpg",
        "last_used_at": _USED_AT,
    }
    values.update(overrides)
    return tuple(values.values())


class _FakeDb:
    """Serves as pool, connection and cursor; records the library statements."""

    def __init__(self) -> None:
        self.total = 0
        self.rows: list[tuple[Any, ...]] = []
        self.statements: list[tuple[str, tuple[Any, ...]]] = []
        self.checkout_count = 0
        self.role_set = False
        self.deleted_row: tuple[Any, ...] | None = ("3017620422003",)

    @asynccontextmanager
    async def connection(self) -> AsyncIterator[Self]:
        self.checkout_count += 1
        self.role_set = False
        yield self

    @asynccontextmanager
    async def transaction(self) -> AsyncIterator[None]:
        yield

    @asynccontextmanager
    async def cursor(self) -> AsyncIterator[Self]:
        yield self

    async def execute(self, query: str, params: tuple[Any, ...] = ()) -> None:
        if "SET LOCAL ROLE authenticated" in query:
            self.role_set = True
        elif "request.jwt.claim.sub" not in query:
            assert self.role_set, "SET LOCAL ROLE authenticated must execute first."
            self.statements.append((" ".join(query.split()), params))

    async def fetchone(self) -> tuple[Any, ...] | None:
        if self.statements[-1][0].startswith("DELETE "):
            return self.deleted_row
        return (self.total,)

    async def fetchall(self) -> list[tuple[Any, ...]]:
        return self.rows


@pytest.fixture
def db() -> _FakeDb:
    return _FakeDb()


@pytest.fixture
def client(
    db: _FakeDb,
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> Iterator[TestClient]:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    app = create_app(cors_origins=[])
    app.state.jwks_client = JWKSClient(
        jwks_url=TEST_JWKS_URL,
        issuer=TEST_JWT_ISSUER,
        audience=TEST_JWT_AUDIENCE,
        transport=transport,
        clock=fake_clock,
    )
    app.state.db_pool = db
    token = make_es256_token(es256_keypair, sub=str(uuid4()))
    with TestClient(app) as test_client:
        test_client.headers["Authorization"] = f"Bearer {token}"
        yield test_client


def test_library_maps_both_sources(client: TestClient, db: _FakeDb) -> None:
    food_id: UUID = uuid4()
    db.total = 2
    db.rows = [
        _row(),
        _row(
            source_type="custom",
            custom_food_id=food_id,
            off_code=None,
            food_name="Overnight Oats",
            brand=None,
            barcode=None,
            image_url=None,
        ),
    ]

    response = client.get(_PATH)

    assert response.status_code == 200
    page = response.json()
    assert (page["total"], page["limit"], page["offset"], page["has_more"]) == (
        2,
        50,
        0,
        False,
    )
    assert page["items"][0] == {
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
        "image_url": "https://images.openfoodfacts.org/images/products/1.jpg",
        "last_used_at": "2026-12-15T12:00:00Z",
    }
    custom = page["items"][1]
    assert (custom["source_type"], custom["custom_food_id"]) == ("custom", str(food_id))
    assert (custom["off_code"], custom["image_url"]) == (None, None)
    # Read-only: exactly one count and one page SELECT.
    assert len(db.statements) == 2
    assert all(sql.startswith("WITH ") for sql, _ in db.statements)


def test_library_has_more_follows_the_total(client: TestClient, db: _FakeDb) -> None:
    db.rows = [_row()]
    db.total = 3

    assert client.get(_PATH, params={"offset": 1}).json()["has_more"] is True
    assert client.get(_PATH, params={"offset": 2}).json()["has_more"] is False


@pytest.mark.parametrize(
    ("search", "pattern"),
    [
        ("  oat  ", "%oat%"),
        ("50%", "%50!%%"),
        ("a_b", "%a!_b%"),
        ("hi!", "%hi!!%"),
        ("x" * 120, f"%{'x' * 120}%"),
    ],
)
def test_library_search_is_trimmed_and_escaped(
    client: TestClient, db: _FakeDb, search: str, pattern: str
) -> None:
    assert client.get(_PATH, params={"search": search}).status_code == 200

    count, page = db.statements
    assert count[1] == (pattern, pattern)
    assert page[1] == (pattern, pattern, 50, 0)
    assert "food_name ILIKE %s ESCAPE '!' OR brand ILIKE %s ESCAPE '!'" in page[0]


@pytest.mark.parametrize("params", [{}, {"search": ""}, {"search": "   "}])
def test_library_blank_search_adds_no_filter(
    client: TestClient, db: _FakeDb, params: dict[str, str]
) -> None:
    assert client.get(_PATH, params=params).status_code == 200

    count, page = db.statements
    assert count[1] == ()
    assert page[1] == (50, 0)
    assert "ILIKE" not in page[0]


@pytest.mark.parametrize(
    "params",
    [{"limit": 1}, {"limit": 100}, {"offset": 0}, {"offset": 2_147_483_647}],
)
def test_library_accepts_exact_page_limits(
    client: TestClient, params: dict[str, int]
) -> None:
    response = client.get(_PATH, params=params)

    assert response.status_code == 200
    body = response.json()
    assert all(body[key] == value for key, value in params.items())


@pytest.mark.parametrize(
    "params",
    [
        {"limit": 0},
        {"limit": 101},
        {"offset": -1},
        {"offset": 2_147_483_648},
        {"search": "x" * 121},
        {"search": "a\x00b"},
        {"search": "a\x1fb"},
        {"search": "a\x7fb"},
    ],
)
def test_library_rejects_values_outside_the_limits(
    client: TestClient, db: _FakeDb, params: dict[str, Any]
) -> None:
    response = client.get(_PATH, params=params)

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"
    assert db.statements == []


def test_library_requires_authentication_before_the_database(
    client: TestClient, db: _FakeDb
) -> None:
    del client.headers["Authorization"]

    assert client.get(_PATH).status_code == 401
    assert db.checkout_count == 0


@pytest.mark.parametrize(
    ("segment", "off_code"),
    [
        ("7", "7"),
        ("x" * 64, "x" * 64),
        (f"%20{'x' * 64}%20", "x" * 64),
        ("a%7Eb", "a~b"),
    ],
)
def test_remove_library_food_deletes_only_the_personal_row(
    client: TestClient, db: _FakeDb, segment: str, off_code: str
) -> None:
    response = client.delete(f"{_PATH}/{segment}")

    assert response.status_code == 204
    assert response.content == b""
    assert db.statements == [
        (
            "DELETE FROM app.personal_foods WHERE off_code = %s RETURNING off_code",
            (off_code,),
        )
    ]


def test_remove_library_food_that_is_not_listed_is_404(
    client: TestClient, db: _FakeDb
) -> None:
    db.deleted_row = None

    response = client.delete(f"{_PATH}/3017620422003")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"


@pytest.mark.parametrize("segment", ["%20%20", "x" * 65, "a%00b", "a%1Fb", "a%7Fb"])
def test_remove_library_food_rejects_invalid_codes(
    client: TestClient, db: _FakeDb, segment: str
) -> None:
    response = client.delete(f"{_PATH}/{segment}")

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"
    assert db.statements == []


def test_remove_library_food_requires_authentication_before_the_database(
    client: TestClient, db: _FakeDb
) -> None:
    del client.headers["Authorization"]

    assert client.delete(f"{_PATH}/3017620422003").status_code == 401
    assert db.checkout_count == 0
