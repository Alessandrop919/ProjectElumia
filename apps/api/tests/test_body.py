import logging
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any, Self
from uuid import UUID, uuid4

import httpx
import psycopg
import pytest
from conftest import (
    TEST_JWKS_URL,
    TEST_JWT_AUDIENCE,
    TEST_JWT_ISSUER,
    ES256KeyPair,
    FakeClock,
    is_local_supabase_postgres_reachable,
    make_es256_token,
)
from fastapi import FastAPI
from fastapi.testclient import TestClient
from rls_helpers import (  # noqa: F401 - templates_api is a fixture
    _TemplatesApi,
    templates_api,
)

from api.auth.jwks import JWKSClient
from api.main import create_app
from api.routers import body as body_router

_PATH = "/v1/me/body"
_PINNED_NOW = datetime(2026, 6, 15, 12, 0, 0, tzinfo=UTC)

_VALID_BODY: dict[str, Any] = {
    "weight_kg": 72.55,
    "height_cm": 178.5,
    "birth_year": 1994,
    "sex": "female",
    "activity_level": "moderately_active",
    "goal": "maintain",
}

_requires_local_supabase = pytest.mark.skipif(
    not is_local_supabase_postgres_reachable(),
    reason="Local Supabase PostgreSQL on 127.0.0.1:54322 is unreachable.",
)


@dataclass
class _StoredBodyData:
    weight_kg: Decimal | None
    height_cm: Decimal | None
    birth_year: int | None
    sex: str | None
    activity_level: str | None
    goal: str | None
    updated_at: datetime


@dataclass
class _FakeBodyStore:
    rows: dict[UUID, _StoredBodyData] = field(default_factory=dict)
    profile_timezones: dict[UUID, str | None] = field(default_factory=dict)
    executed_queries: list[str] = field(default_factory=list)
    tick: int = 0

    def next_timestamp(self) -> datetime:
        self.tick += 1
        return datetime(2026, 6, 15, 12, 0, 0, tzinfo=UTC) + timedelta(
            seconds=self.tick
        )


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

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(self, *_exc: object) -> None:
        return None

    async def execute(self, query: str, params: tuple[Any, ...] = ()) -> None:
        self._conn.store.executed_queries.append(query)
        if self._conn.raise_on_query is not None:
            raise self._conn.raise_on_query

        normalized = " ".join(query.split()).upper()
        if normalized.startswith("SELECT TIMEZONE FROM APP.PROFILES"):
            user_id = params[0]
            if user_id in self._conn.store.profile_timezones:
                self._row = (self._conn.store.profile_timezones[user_id],)
            else:
                self._row = None
        elif normalized.startswith("DELETE FROM APP.BODY_DATA"):
            user_id = params[0]
            self._conn.store.rows.pop(user_id, None)
            self._row = None
        elif normalized.startswith("SELECT WEIGHT_KG") and "FROM APP.BODY_DATA" in normalized:
            user_id = params[0]
            stored = self._conn.store.rows.get(user_id)
            if stored is None:
                self._row = None
            else:
                self._row = (
                    stored.weight_kg,
                    stored.height_cm,
                    stored.birth_year,
                    stored.sex,
                    stored.activity_level,
                    stored.goal,
                    stored.updated_at,
                )
        elif normalized.startswith("INSERT INTO APP.BODY_DATA"):
            (
                user_id,
                weight_kg,
                height_cm,
                birth_year,
                sex,
                activity_level,
                goal,
            ) = params
            stored = _StoredBodyData(
                weight_kg=weight_kg,
                height_cm=height_cm,
                birth_year=birth_year,
                sex=sex,
                activity_level=activity_level,
                goal=goal,
                updated_at=self._conn.store.next_timestamp(),
            )
            self._conn.store.rows[user_id] = stored
            self._row = (
                stored.weight_kg,
                stored.height_cm,
                stored.birth_year,
                stored.sex,
                stored.activity_level,
                stored.goal,
                stored.updated_at,
            )
        else:
            raise AssertionError(f"Unexpected SQL query in fake cursor: {query}")

    async def fetchone(self) -> tuple[Any, ...] | None:
        return self._row


class _FakeConnection:
    def __init__(
        self,
        store: _FakeBodyStore,
        *,
        raise_on_query: Exception | None = None,
        raise_on_commit: Exception | None = None,
    ) -> None:
        self.store = store
        self.raise_on_query = raise_on_query
        self.raise_on_commit = raise_on_commit

    @asynccontextmanager
    async def transaction(self) -> AsyncIterator[None]:
        yield
        if self.raise_on_commit is not None:
            raise self.raise_on_commit

    async def execute(self, _query: str, _params: tuple[Any, ...] = ()) -> None:
        return None

    def cursor(self) -> _FakeCursor:
        return _FakeCursor(self)


class _FakePool:
    def __init__(
        self,
        store: _FakeBodyStore | None = None,
        *,
        raise_on_query: Exception | None = None,
        raise_on_commit: Exception | None = None,
    ) -> None:
        self.store = store if store is not None else _FakeBodyStore()
        self.raise_on_query = raise_on_query
        self.raise_on_commit = raise_on_commit
        self.checkout_count = 0

    @asynccontextmanager
    async def connection(self) -> AsyncIterator[_FakeConnection]:
        self.checkout_count += 1
        yield _FakeConnection(
            self.store,
            raise_on_query=self.raise_on_query,
            raise_on_commit=self.raise_on_commit,
        )


def _make_jwks_client(
    transport: httpx.AsyncBaseTransport,
    clock: FakeClock,
) -> JWKSClient:
    return JWKSClient(
        jwks_url=TEST_JWKS_URL,
        issuer=TEST_JWT_ISSUER,
        audience=TEST_JWT_AUDIENCE,
        transport=transport,
        clock=clock,
    )


def _build_test_app(
    *,
    jwks_client: JWKSClient,
    db_pool: _FakePool,
) -> FastAPI:
    test_app = create_app(cors_origins=[])
    test_app.state.jwks_client = jwks_client
    test_app.state.db_pool = db_pool
    return test_app


def _auth_headers(keypair: ES256KeyPair, user_id: UUID) -> dict[str, str]:
    token = make_es256_token(keypair, sub=str(user_id))
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(autouse=True)
def pinned_now(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(body_router, "_utc_now", lambda: _PINNED_NOW)


def _make_client(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
    *,
    store: _FakeBodyStore | None = None,
    raise_on_query: Exception | None = None,
    raise_on_commit: Exception | None = None,
) -> tuple[TestClient, _FakePool]:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    pool = _FakePool(
        store,
        raise_on_query=raise_on_query,
        raise_on_commit=raise_on_commit,
    )
    app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    return TestClient(app, raise_server_exceptions=False), pool


def _assert_sanitized_422(resp: httpx.Response, *forbidden_substrings: str) -> None:
    assert resp.status_code == 422, resp.text
    payload = resp.json()
    assert payload["error"]["code"] == "validation_error"
    details = payload["error"]["details"]
    assert isinstance(details, list) and len(details) >= 1
    for item in details:
        assert isinstance(item, dict)
        assert set(item.keys()).issubset({"loc", "type", "msg"})
        assert "input" not in item
        assert "ctx" not in item
        assert "url" not in item
    for forbidden in forbidden_substrings:
        assert forbidden not in resp.text


def test_get_body_requires_auth_before_db(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    client, pool = _make_client(es256_keypair, fake_clock, jwks_transport_factory)
    with client:
        missing = client.get(_PATH)
        assert missing.status_code == 401
        assert missing.json()["error"]["code"] == "unauthorized"

        bad = client.get(
            _PATH,
            headers={"Authorization": "Bearer not-a-jwt"},
        )
        assert bad.status_code == 401
        assert bad.json()["error"]["code"] == "unauthorized"

    assert pool.checkout_count == 0


def test_get_body_returns_empty_snapshot_when_no_row(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    user_id = uuid4()
    headers = _auth_headers(es256_keypair, user_id)
    client, _ = _make_client(es256_keypair, fake_clock, jwks_transport_factory)

    with client:
        resp = client.get(_PATH, headers=headers)

    assert resp.status_code == 200, resp.text
    assert resp.json() == {
        "weight_kg": None,
        "height_cm": None,
        "birth_year": None,
        "sex": None,
        "activity_level": None,
        "goal": None,
        "updated_at": None,
    }


def test_get_body_returns_full_and_partial_rows_and_isolates_other_users(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    user_a = uuid4()
    user_b = uuid4()
    store = _FakeBodyStore()
    headers_a = _auth_headers(es256_keypair, user_a)
    headers_b = _auth_headers(es256_keypair, user_b)
    client, _ = _make_client(
        es256_keypair, fake_clock, jwks_transport_factory, store=store
    )

    with client:
        assert client.put(_PATH, headers=headers_a, json=_VALID_BODY).status_code == 200
        assert (
            client.put(
                _PATH,
                headers=headers_b,
                json={"weight_kg": 95.25, "sex": "male", "goal": "lose"},
            ).status_code
            == 200
        )

        # User A reads their full row; User B's values never appear.
        resp_a_full = client.get(_PATH, headers=headers_a)
        assert resp_a_full.status_code == 200, resp_a_full.text
        data_a_full = resp_a_full.json()
        assert data_a_full["weight_kg"] == 72.55
        assert data_a_full["height_cm"] == 178.5
        assert data_a_full["birth_year"] == 1994
        assert data_a_full["sex"] == "female"
        assert data_a_full["activity_level"] == "moderately_active"
        assert data_a_full["goal"] == "maintain"
        assert isinstance(data_a_full["updated_at"], str)

        # User B reads their partial row; omitted fields are null.
        resp_b_partial = client.get(_PATH, headers=headers_b)
        assert resp_b_partial.status_code == 200, resp_b_partial.text
        data_b_partial = resp_b_partial.json()
        assert data_b_partial["weight_kg"] == 95.25
        assert data_b_partial["height_cm"] is None
        assert data_b_partial["birth_year"] is None
        assert data_b_partial["sex"] == "male"
        assert data_b_partial["activity_level"] is None
        assert data_b_partial["goal"] == "lose"
        assert isinstance(data_b_partial["updated_at"], str)


def test_get_body_db_error_returns_generic_500_and_logs_only_sqlstate(
    caplog: pytest.LogCaptureFixture,
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    user_id = uuid4()
    headers = _auth_headers(es256_keypair, user_id)
    leaky_err = _FakePsycopgError(
        "Read failure leaking (88.75, 182.5, 1991, female, very_active, lose)",
        sqlstate="42P01",
    )
    client, _ = _make_client(
        es256_keypair,
        fake_clock,
        jwks_transport_factory,
        raise_on_query=leaky_err,
    )

    with caplog.at_level(logging.ERROR), client:
        resp = client.get(_PATH, headers=headers)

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


def test_put_body_requires_auth_before_db(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    client, pool = _make_client(es256_keypair, fake_clock, jwks_transport_factory)
    with client:
        missing = client.put(_PATH, json=_VALID_BODY)
        assert missing.status_code == 401
        assert missing.json()["error"]["code"] == "unauthorized"

        bad = client.put(
            _PATH,
            headers={"Authorization": "Bearer not-a-jwt"},
            json=_VALID_BODY,
        )
        assert bad.status_code == 401
        assert bad.json()["error"]["code"] == "unauthorized"

    assert pool.checkout_count == 0


def test_put_body_saves_valid_values_and_never_touches_nutrition_targets(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    user_id = uuid4()
    headers = _auth_headers(es256_keypair, user_id)
    client, pool = _make_client(es256_keypair, fake_clock, jwks_transport_factory)

    with client:
        resp = client.put(_PATH, headers=headers, json=_VALID_BODY)

    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["weight_kg"] == 72.55
    assert data["height_cm"] == 178.5
    assert data["birth_year"] == 1994
    assert data["sex"] == "female"
    assert data["activity_level"] == "moderately_active"
    assert data["goal"] == "maintain"
    assert isinstance(data["updated_at"], str)
    assert user_id in pool.store.rows
    assert all(
        "nutrition_targets" not in q.lower() for q in pool.store.executed_queries
    )


@pytest.mark.parametrize(
    ("overrides", "expected_field", "expected_value"),
    [
        ({"weight_kg": 20}, "weight_kg", 20.0),
        ({"weight_kg": 20.00}, "weight_kg", 20.0),
        ({"weight_kg": 350}, "weight_kg", 350.0),
        ({"weight_kg": 350.00}, "weight_kg", 350.0),
        ({"weight_kg": 72.25}, "weight_kg", 72.25),
        ({"height_cm": 100}, "height_cm", 100.0),
        ({"height_cm": 100.0}, "height_cm", 100.0),
        ({"height_cm": 250}, "height_cm", 250.0),
        ({"height_cm": 250.0}, "height_cm", 250.0),
        ({"height_cm": 175.5}, "height_cm", 175.5),
        ({"birth_year": 1900}, "birth_year", 1900),
        ({"birth_year": 2015}, "birth_year", 2015),
        ({"birth_year": 2026}, "birth_year", 2026),
        ({"sex": "female"}, "sex", "female"),
        ({"sex": "male"}, "sex", "male"),
        ({"sex": "prefer_not_to_say"}, "sex", "prefer_not_to_say"),
        ({"activity_level": "sedentary"}, "activity_level", "sedentary"),
        ({"activity_level": "lightly_active"}, "activity_level", "lightly_active"),
        (
            {"activity_level": "moderately_active"},
            "activity_level",
            "moderately_active",
        ),
        ({"activity_level": "very_active"}, "activity_level", "very_active"),
        ({"activity_level": "extra_active"}, "activity_level", "extra_active"),
        ({"goal": "lose"}, "goal", "lose"),
        ({"goal": "maintain"}, "goal", "maintain"),
        ({"goal": "gain"}, "goal", "gain"),
    ],
)
def test_put_body_accepts_exact_limits_and_enums(
    overrides: dict[str, Any],
    expected_field: str,
    expected_value: Any,
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    user_id = uuid4()
    headers = _auth_headers(es256_keypair, user_id)
    client, _ = _make_client(es256_keypair, fake_clock, jwks_transport_factory)

    with client:
        resp = client.put(_PATH, headers=headers, json={**_VALID_BODY, **overrides})

    assert resp.status_code == 200, resp.text
    assert resp.json()[expected_field] == expected_value


@pytest.mark.parametrize(
    ("overrides", "forbidden"),
    [
        # One invalid field at a time: just outside numeric bounds
        ({"weight_kg": 19.99}, "19.99"),
        ({"weight_kg": 350.01}, "350.01"),
        ({"height_cm": 99.9}, "99.9"),
        ({"height_cm": 250.1}, "250.1"),
        ({"birth_year": 1899}, "1899"),
        ({"birth_year": 2027}, "2027"),
        ({"birth_year": 2101}, "2101"),
        # Excessive decimal precision
        ({"weight_kg": 20.001}, "20.001"),
        ({"weight_kg": 72.555}, "72.555"),
        ({"height_cm": 100.01}, "100.01"),
        ({"height_cm": 178.55}, "178.55"),
        # Invalid enums
        ({"sex": "secret_sex_val"}, "secret_sex_val"),
        ({"sex": ""}, None),
        ({"sex": "Female"}, "Female"),
        ({"activity_level": "secret_activity_val"}, "secret_activity_val"),
        ({"activity_level": ""}, None),
        ({"goal": "secret_goal_val"}, "secret_goal_val"),
        ({"goal": ""}, None),
        # Strict type violations
        ({"weight_kg": True}, None),
        ({"weight_kg": False}, None),
        ({"weight_kg": "88.75"}, "88.75"),
        ({"height_cm": True}, None),
        ({"height_cm": False}, None),
        ({"height_cm": "182.5"}, "182.5"),
        ({"birth_year": True}, None),
        ({"birth_year": False}, None),
        ({"birth_year": "1991"}, "1991"),
        ({"birth_year": 1991.0}, "1991"),
        ({"birth_year": 1991.5}, "1991.5"),
        ({"sex": 12345}, "12345"),
        ({"activity_level": 67890}, "67890"),
        ({"goal": 54321}, "54321"),
        # Unknown extra field
        ({"body_fat_pct": 14.75}, "14.75"),
    ],
)
def test_put_body_rejects_invalid_values_without_storing_or_echoing(
    overrides: dict[str, Any],
    forbidden: str | None,
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    user_id = uuid4()
    headers = _auth_headers(es256_keypair, user_id)
    client, pool = _make_client(es256_keypair, fake_clock, jwks_transport_factory)

    # Also ensure other valid submitted fields in the same payload are never echoed.
    sentinels = ["72.55", "178.5", "1994"]
    if forbidden is not None:
        sentinels.append(forbidden)

    with client:
        resp = client.put(_PATH, headers=headers, json={**_VALID_BODY, **overrides})

    _assert_sanitized_422(resp, *sentinels)
    assert user_id not in pool.store.rows


def test_put_body_rejects_malformed_and_non_object_json_without_echoing(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    user_id = uuid4()
    headers = {
        **_auth_headers(es256_keypair, user_id),
        "Content-Type": "application/json",
    }
    client, pool = _make_client(es256_keypair, fake_clock, jwks_transport_factory)

    with client:
        malformed = client.put(_PATH, headers=headers, content=b'{"weight_kg": 88.88')
        _assert_sanitized_422(malformed, "88.88")

        non_obj = client.put(_PATH, headers=headers, json=[88.88, 182.5])
        _assert_sanitized_422(non_obj, "88.88", "182.5")

    assert user_id not in pool.store.rows


def test_put_body_clears_omitted_and_null_fields_and_deletes_on_all_null(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    user_id = uuid4()
    headers = _auth_headers(es256_keypair, user_id)
    client, pool = _make_client(es256_keypair, fake_clock, jwks_transport_factory)

    with client:
        # All-null when no row exists returns all nulls with updated_at: null.
        empty_initial = client.put(_PATH, headers=headers, json={})
        assert empty_initial.status_code == 200
        assert empty_initial.json() == {
            "weight_kg": None,
            "height_cm": None,
            "birth_year": None,
            "sex": None,
            "activity_level": None,
            "goal": None,
            "updated_at": None,
        }
        assert user_id not in pool.store.rows

        # Save full row.
        saved = client.put(_PATH, headers=headers, json=_VALID_BODY)
        assert saved.status_code == 200
        assert user_id in pool.store.rows

        # Partial replacement clears omitted and explicit-null fields.
        partial = client.put(
            _PATH,
            headers=headers,
            json={"weight_kg": 74.0, "height_cm": None, "sex": None},
        )
        assert partial.status_code == 200
        partial_data = partial.json()
        assert partial_data["weight_kg"] == 74.0
        assert partial_data["height_cm"] is None
        assert partial_data["birth_year"] is None
        assert partial_data["sex"] is None
        assert partial_data["activity_level"] is None
        assert partial_data["goal"] is None
        assert isinstance(partial_data["updated_at"], str)

        # Explicit all-null deletes existing row.
        cleared_explicit = client.put(
            _PATH,
            headers=headers,
            json={
                "weight_kg": None,
                "height_cm": None,
                "birth_year": None,
                "sex": None,
                "activity_level": None,
                "goal": None,
            },
        )
        assert cleared_explicit.status_code == 200
        assert cleared_explicit.json() == {
            "weight_kg": None,
            "height_cm": None,
            "birth_year": None,
            "sex": None,
            "activity_level": None,
            "goal": None,
            "updated_at": None,
        }
        assert user_id not in pool.store.rows

        # Save again and clear via omitted-all (`{}`).
        assert client.put(_PATH, headers=headers, json={"goal": "lose"}).status_code == 200
        assert user_id in pool.store.rows
        cleared_empty = client.put(_PATH, headers=headers, json={})
        assert cleared_empty.status_code == 200
        assert cleared_empty.json()["updated_at"] is None
        assert user_id not in pool.store.rows


@pytest.mark.parametrize(
    ("utc_instant", "profile_tz", "has_profile", "year_accepted", "year_rejected"),
    [
        # 2026-12-31T11:00Z is already 2027-01-01 in Pacific/Kiritimati (UTC+14)
        (
            datetime(2026, 12, 31, 11, 0, 0, tzinfo=UTC),
            "Pacific/Kiritimati",
            True,
            2027,
            2028,
        ),
        # Same instant is still 2026 in UTC
        (
            datetime(2026, 12, 31, 11, 0, 0, tzinfo=UTC),
            "UTC",
            True,
            2026,
            2027,
        ),
        # Missing profile falls back to UTC
        (
            datetime(2026, 12, 31, 11, 0, 0, tzinfo=UTC),
            None,
            False,
            2026,
            2027,
        ),
        # Invalid timezone falls back to UTC
        (
            datetime(2026, 12, 31, 11, 0, 0, tzinfo=UTC),
            "Not/A_Timezone",
            True,
            2026,
            2027,
        ),
        # 2027-01-01T05:00Z is still 2026-12-31 in Pacific/Honolulu (UTC-10)
        (
            datetime(2027, 1, 1, 5, 0, 0, tzinfo=UTC),
            "Pacific/Honolulu",
            True,
            2026,
            2027,
        ),
    ],
)
def test_put_body_birth_year_respects_profile_timezone_boundary(
    utc_instant: datetime,
    profile_tz: str | None,
    has_profile: bool,
    year_accepted: int,
    year_rejected: int,
    monkeypatch: pytest.MonkeyPatch,
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    monkeypatch.setattr(body_router, "_utc_now", lambda: utc_instant)
    user_id = uuid4()
    store = _FakeBodyStore()
    if has_profile:
        store.profile_timezones[user_id] = profile_tz
    headers = _auth_headers(es256_keypair, user_id)
    client, _ = _make_client(
        es256_keypair, fake_clock, jwks_transport_factory, store=store
    )

    with client:
        rejected = client.put(
            _PATH, headers=headers, json={"birth_year": year_rejected}
        )
        _assert_sanitized_422(rejected, str(year_rejected))
        assert user_id not in store.rows

        accepted = client.put(
            _PATH, headers=headers, json={"birth_year": year_accepted}
        )
        assert accepted.status_code == 200, accepted.text
        assert accepted.json()["birth_year"] == year_accepted


def test_put_body_db_error_returns_generic_500_and_logs_only_sqlstate(
    caplog: pytest.LogCaptureFixture,
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    user_id = uuid4()
    headers = _auth_headers(es256_keypair, user_id)
    leaky_err = _FakePsycopgError(
        "Failing row contains (88.75, 182.5, 1991, female, very_active, lose)",
        sqlstate="23514",
    )
    client, _ = _make_client(
        es256_keypair,
        fake_clock,
        jwks_transport_factory,
        raise_on_query=leaky_err,
    )

    with caplog.at_level(logging.ERROR), client:
        resp = client.put(
            _PATH,
            headers=headers,
            json={
                "weight_kg": 88.75,
                "height_cm": 182.5,
                "birth_year": 1991,
                "sex": "female",
                "activity_level": "very_active",
                "goal": "lose",
            },
        )

    assert resp.status_code == 500
    assert resp.json() == {
        "error": {
            "code": "internal_error",
            "message": "An unexpected internal error occurred.",
            "details": None,
        }
    }
    combined_logs = "\n".join(rec.getMessage() for rec in caplog.records)
    assert "23514" in combined_logs
    for sensitive in ("88.75", "182.5", "1991", "female", "very_active", "lose"):
        assert sensitive not in resp.text
        assert sensitive not in combined_logs


def test_put_body_commit_db_error_logs_only_sqlstate(
    caplog: pytest.LogCaptureFixture,
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    user_id = uuid4()
    headers = _auth_headers(es256_keypair, user_id)
    leaky_err = _FakePsycopgError(
        "Commit failure with (88.75, 182.5, 1991)",
        sqlstate="40001",
    )
    client, _ = _make_client(
        es256_keypair,
        fake_clock,
        jwks_transport_factory,
        raise_on_commit=leaky_err,
    )

    with caplog.at_level(logging.ERROR), client:
        resp = client.put(
            _PATH,
            headers=headers,
            json={"weight_kg": 88.75, "height_cm": 182.5, "birth_year": 1991},
        )

    assert resp.status_code == 500
    assert resp.json()["error"]["code"] == "internal_error"
    combined_logs = "\n".join(rec.getMessage() for rec in caplog.records)
    assert "40001" in combined_logs
    for sensitive in ("88.75", "182.5", "1991"):
        assert sensitive not in resp.text
        assert sensitive not in combined_logs


def test_delete_body_requires_auth_before_db(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    client, pool = _make_client(es256_keypair, fake_clock, jwks_transport_factory)
    with client:
        missing = client.delete(_PATH)
        assert missing.status_code == 401
        assert missing.json()["error"]["code"] == "unauthorized"

        bad = client.delete(
            _PATH,
            headers={"Authorization": "Bearer not-a-jwt"},
        )
        assert bad.status_code == 401
        assert bad.json()["error"]["code"] == "unauthorized"

    assert pool.checkout_count == 0


def test_delete_body_removes_row_is_idempotent_and_never_touches_nutrition_targets(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    user_a = uuid4()
    user_b = uuid4()
    store = _FakeBodyStore()
    headers_a = _auth_headers(es256_keypair, user_a)
    headers_b = _auth_headers(es256_keypair, user_b)
    client, _ = _make_client(
        es256_keypair, fake_clock, jwks_transport_factory, store=store
    )

    with client:
        # Deleting before any row exists succeeds with empty 204.
        initial_delete = client.delete(_PATH, headers=headers_a)
        assert initial_delete.status_code == 204
        assert initial_delete.content == b""

        # Save rows for both User A and User B.
        assert client.put(_PATH, headers=headers_a, json=_VALID_BODY).status_code == 200
        assert (
            client.put(
                _PATH,
                headers=headers_b,
                json={"weight_kg": 92.5, "goal": "gain"},
            ).status_code
            == 200
        )

        # Delete User A's row -> 204 No Content, subsequent GET returns all nulls.
        first_delete = client.delete(_PATH, headers=headers_a)
        assert first_delete.status_code == 204
        assert first_delete.content == b""
        assert user_a not in store.rows

        after_delete = client.get(_PATH, headers=headers_a)
        assert after_delete.status_code == 200
        assert after_delete.json() == {
            "weight_kg": None,
            "height_cm": None,
            "birth_year": None,
            "sex": None,
            "activity_level": None,
            "goal": None,
            "updated_at": None,
        }

        # Second delete when no row exists is idempotent -> 204 No Content.
        second_delete = client.delete(_PATH, headers=headers_a)
        assert second_delete.status_code == 204
        assert second_delete.content == b""

        # User B's row remains untouched.
        read_b = client.get(_PATH, headers=headers_b)
        assert read_b.status_code == 200
        assert read_b.json()["weight_kg"] == 92.5
        assert read_b.json()["goal"] == "gain"

    assert all("nutrition_targets" not in q.lower() for q in store.executed_queries)


def test_delete_body_db_error_returns_generic_500_and_logs_only_sqlstate(
    caplog: pytest.LogCaptureFixture,
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    user_id = uuid4()
    headers = _auth_headers(es256_keypair, user_id)
    leaky_err = _FakePsycopgError(
        "Delete failure leaking (88.75, 182.5, 1991, female, very_active, lose)",
        sqlstate="42P01",
    )
    client, _ = _make_client(
        es256_keypair,
        fake_clock,
        jwks_transport_factory,
        raise_on_query=leaky_err,
    )

    with caplog.at_level(logging.ERROR), client:
        resp = client.delete(_PATH, headers=headers)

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


def test_delete_body_commit_db_error_logs_only_sqlstate(
    caplog: pytest.LogCaptureFixture,
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    user_id = uuid4()
    headers = _auth_headers(es256_keypair, user_id)
    leaky_err = _FakePsycopgError(
        "Commit failure with (88.75, 182.5, 1991)",
        sqlstate="40001",
    )
    client, _ = _make_client(
        es256_keypair,
        fake_clock,
        jwks_transport_factory,
        raise_on_commit=leaky_err,
    )

    with caplog.at_level(logging.ERROR), client:
        resp = client.delete(_PATH, headers=headers)

    assert resp.status_code == 500
    assert resp.json()["error"]["code"] == "internal_error"
    combined_logs = "\n".join(rec.getMessage() for rec in caplog.records)
    assert "40001" in combined_logs
    for sensitive in ("88.75", "182.5", "1991"):
        assert sensitive not in resp.text
        assert sensitive not in combined_logs


@_requires_local_supabase
async def test_put_body_integration_upsert_clear_delete_and_targets_untouched(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    """End-to-end against local PostgreSQL RLS: upsert, clear, all-null delete, targets intact."""
    headers_a, headers_b = templates_api.headers
    user_a, user_b = templates_api.users

    # Seed nutrition targets for User A and record exact stored values + updated_at.
    target_resp = await templates_api.client.put(
        "/v1/nutrition/targets",
        headers=headers_a,
        json={"calories_kcal": 2150, "protein_g": 160.0, "carbs_g": 220.0, "fat_g": 70.0},
    )
    assert target_resp.status_code == 200, target_resp.text
    targets_before = target_resp.json()

    # User A saves full body data; User B saves different values.
    resp_a = await templates_api.client.put(_PATH, headers=headers_a, json=_VALID_BODY)
    assert resp_a.status_code == 200, resp_a.text
    body_a = resp_a.json()
    assert body_a["weight_kg"] == 72.55
    assert body_a["height_cm"] == 178.5
    assert body_a["birth_year"] == 1994
    assert body_a["sex"] == "female"
    assert body_a["activity_level"] == "moderately_active"
    assert body_a["goal"] == "maintain"
    assert body_a["updated_at"] is not None

    resp_b = await templates_api.client.put(
        _PATH,
        headers=headers_b,
        json={"weight_kg": 85.0, "sex": "male", "goal": "gain"},
    )
    assert resp_b.status_code == 200, resp_b.text
    assert resp_b.json()["weight_kg"] == 85.0

    # GET /v1/me never returns body data.
    me_resp = await templates_api.client.get("/v1/me", headers=headers_a)
    assert me_resp.status_code == 200
    assert "weight_kg" not in me_resp.text
    assert "72.55" not in me_resp.text

    # Partial update clears omitted fields for User A without affecting User B.
    clear_some = await templates_api.client.put(
        _PATH, headers=headers_a, json={"weight_kg": 71.25}
    )
    assert clear_some.status_code == 200, clear_some.text
    assert clear_some.json()["weight_kg"] == 71.25
    assert clear_some.json()["height_cm"] is None
    assert clear_some.json()["birth_year"] is None

    # All-null deletes User A's row while keeping User B's row intact.
    clear_all = await templates_api.client.put(_PATH, headers=headers_a, json={})
    assert clear_all.status_code == 200, clear_all.text
    assert clear_all.json() == {
        "weight_kg": None,
        "height_cm": None,
        "birth_year": None,
        "sex": None,
        "activity_level": None,
        "goal": None,
        "updated_at": None,
    }

    cur_a = await templates_api.admin_conn.execute(
        "SELECT count(*) FROM app.body_data WHERE user_id = %s", (user_a,)
    )
    assert await cur_a.fetchone() == (0,)
    cur_b = await templates_api.admin_conn.execute(
        "SELECT weight_kg FROM app.body_data WHERE user_id = %s", (user_b,)
    )
    assert await cur_b.fetchone() == (Decimal("85.00"),)

    # Nutrition targets remain completely untouched.
    targets_after_resp = await templates_api.client.get(
        "/v1/nutrition/targets", headers=headers_a
    )
    assert targets_after_resp.status_code == 200
    assert targets_after_resp.json()["targets"] == targets_before


@_requires_local_supabase
async def test_get_body_integration_read_and_rls_isolation(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    """End-to-end against local PostgreSQL RLS: empty read, full/partial rows, and isolation."""
    headers_a, headers_b = templates_api.headers

    # No row yet -> 200 with all nulls + updated_at: null.
    empty_a = await templates_api.client.get(_PATH, headers=headers_a)
    assert empty_a.status_code == 200, empty_a.text
    assert empty_a.json() == {
        "weight_kg": None,
        "height_cm": None,
        "birth_year": None,
        "sex": None,
        "activity_level": None,
        "goal": None,
        "updated_at": None,
    }

    # User A saves full row; User B saves partial row.
    assert (
        await templates_api.client.put(_PATH, headers=headers_a, json=_VALID_BODY)
    ).status_code == 200
    assert (
        await templates_api.client.put(
            _PATH,
            headers=headers_b,
            json={"weight_kg": 91.5, "goal": "gain"},
        )
    ).status_code == 200

    # User A reads full row; User B reads partial row; neither sees the other's data.
    read_a = await templates_api.client.get(_PATH, headers=headers_a)
    assert read_a.status_code == 200, read_a.text
    assert read_a.json()["weight_kg"] == 72.55
    assert read_a.json()["height_cm"] == 178.5
    assert read_a.json()["birth_year"] == 1994
    assert read_a.json()["sex"] == "female"
    assert read_a.json()["activity_level"] == "moderately_active"
    assert read_a.json()["goal"] == "maintain"
    assert isinstance(read_a.json()["updated_at"], str)
    assert "91.5" not in read_a.text

    read_b = await templates_api.client.get(_PATH, headers=headers_b)
    assert read_b.status_code == 200, read_b.text
    assert read_b.json()["weight_kg"] == 91.5
    assert read_b.json()["height_cm"] is None
    assert read_b.json()["birth_year"] is None
    assert read_b.json()["sex"] is None
    assert read_b.json()["activity_level"] is None
    assert read_b.json()["goal"] == "gain"
    assert isinstance(read_b.json()["updated_at"], str)
    assert "72.55" not in read_b.text

    # After User A clears all data, GET returns empty while User B remains intact.
    assert (
        await templates_api.client.put(_PATH, headers=headers_a, json={})
    ).status_code == 200
    read_a_after = await templates_api.client.get(_PATH, headers=headers_a)
    assert read_a_after.status_code == 200
    assert read_a_after.json()["updated_at"] is None
    read_b_after = await templates_api.client.get(_PATH, headers=headers_b)
    assert read_b_after.status_code == 200
    assert read_b_after.json()["weight_kg"] == 91.5


@_requires_local_supabase
async def test_delete_body_integration_idempotent_rls_and_targets_untouched(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    """End-to-end against local PostgreSQL RLS: delete, idempotent retry, other user & targets intact."""
    headers_a, headers_b = templates_api.headers
    user_a, user_b = templates_api.users

    # Seed nutrition targets for User A and snapshot exact stored values + updated_at.
    target_resp = await templates_api.client.put(
        "/v1/nutrition/targets",
        headers=headers_a,
        json={"calories_kcal": 2150, "protein_g": 160.0, "carbs_g": 220.0, "fat_g": 70.0},
    )
    assert target_resp.status_code == 200, target_resp.text
    targets_before = target_resp.json()

    # Save body data for both User A and User B.
    assert (
        await templates_api.client.put(_PATH, headers=headers_a, json=_VALID_BODY)
    ).status_code == 200
    assert (
        await templates_api.client.put(
            _PATH,
            headers=headers_b,
            json={"weight_kg": 87.25, "sex": "male", "goal": "lose"},
        )
    ).status_code == 200

    # First DELETE removes User A's row with empty 204.
    first_del = await templates_api.client.delete(_PATH, headers=headers_a)
    assert first_del.status_code == 204, first_del.text
    assert first_del.content == b""

    # Subsequent GET returns all nulls; DB confirms User A's row is gone.
    read_a = await templates_api.client.get(_PATH, headers=headers_a)
    assert read_a.status_code == 200, read_a.text
    assert read_a.json() == {
        "weight_kg": None,
        "height_cm": None,
        "birth_year": None,
        "sex": None,
        "activity_level": None,
        "goal": None,
        "updated_at": None,
    }
    cur_a = await templates_api.admin_conn.execute(
        "SELECT count(*) FROM app.body_data WHERE user_id = %s", (user_a,)
    )
    assert await cur_a.fetchone() == (0,)

    # Second DELETE when no row exists still returns empty 204.
    second_del = await templates_api.client.delete(_PATH, headers=headers_a)
    assert second_del.status_code == 204, second_del.text
    assert second_del.content == b""

    # User B's row remains untouched (API + DB).
    read_b = await templates_api.client.get(_PATH, headers=headers_b)
    assert read_b.status_code == 200, read_b.text
    assert read_b.json()["weight_kg"] == 87.25
    assert read_b.json()["sex"] == "male"
    assert read_b.json()["goal"] == "lose"
    cur_b = await templates_api.admin_conn.execute(
        "SELECT weight_kg, sex, goal FROM app.body_data WHERE user_id = %s", (user_b,)
    )
    assert await cur_b.fetchone() == (Decimal("87.25"), "male", "lose")

    # User A's nutrition targets remain completely unchanged.
    targets_after_resp = await templates_api.client.get(
        "/v1/nutrition/targets", headers=headers_a
    )
    assert targets_after_resp.status_code == 200, targets_after_resp.text
    assert targets_after_resp.json()["targets"] == targets_before
