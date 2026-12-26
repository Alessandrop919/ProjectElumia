import asyncio
import dataclasses
import json
import logging
import time
from collections.abc import AsyncIterator, Callable, Iterable
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any, Self
from uuid import UUID, uuid4

import httpx
import pytest
from conftest import ES256KeyPair, FakeClock, is_local_supabase_postgres_reachable
from fastapi import FastAPI
from rls_helpers import (  # noqa: F401 - templates_api is a fixture
    _TemplatesApi,
    _wait_for_blocked_pids,
    templates_api,
)
from test_workouts import _auth_headers, _make_jwks_client

from api.health import samsung_exercise_csv as exercise_csv
from api.main import app, create_app
from api.routers.health import LOCK_USER_HEALTH_DATA_SQL, MAX_IMPORT_BODY_BYTES

_IMPORT_PATH = "/v1/health/samsung-health/exercise-imports"
_CONSENT_PATH = "/v1/health/consent"
_STATUS_PATH = "/v1/health/integrations/samsung-health"
_DATA_PATH = "/v1/health/data"
_CSV_HEADERS = {"Content-Type": "text/csv"}
_COLUMNS = (
    "datauuid",
    "start_time",
    "end_time",
    "time_offset",
    "exercise_type",
    "pkg_name",
    "duration",
    "distance",
    "calorie",
    "mean_heart_rate",
    "min_heart_rate",
    "max_heart_rate",
    "update_time",
)
_NO_SKIPS = dict.fromkeys(exercise_csv.SKIP_REASONS, 0)

_requires_local_supabase = pytest.mark.skipif(
    not is_local_supabase_postgres_reachable(),
    reason="Local Supabase PostgreSQL on 127.0.0.1:54322 is unreachable.",
)


def _row(index: int, **overrides: str) -> dict[str, str]:
    row = {
        "datauuid": f"uuid-{index:05d}",
        "start_time": "2026-11-01 07:00:00.000",
        "end_time": "2026-11-01 07:30:00.000",
        "time_offset": "UTC+0100",
        "exercise_type": "1002",
        "pkg_name": exercise_csv.SAMSUNG_HEALTH_PACKAGE,
        "duration": "1800000",
        "distance": "5000",
        "calorie": "320.5",
        "mean_heart_rate": "150",
        "min_heart_rate": "90",
        "max_heart_rate": "175",
        "update_time": "2026-11-01 08:00:00.000",
    }
    row.update(overrides)
    return row


def _csv(
    rows: Iterable[dict[str, str]],
    *,
    extra_columns: tuple[str, ...] = (),
    raw_lines: tuple[str, ...] = (),
) -> bytes:
    columns = _COLUMNS + extra_columns
    lines = [
        f"{exercise_csv.DATA_TYPE},6315001,24",
        ",".join(exercise_csv.COLUMN_PREFIX + name for name in columns) + ",",
    ]
    lines.extend(",".join(row.get(name, "") for name in columns) + "," for row in rows)
    lines.extend(raw_lines)
    return ("\n".join(lines) + "\n").encode()


def _assert_no_values(text: str, values: Iterable[str]) -> None:
    for value in values:
        assert value not in text


# ---------------------------------------------------------------------------
# Unit tests: a fake pool records checkouts and allows only the consent read.
# ---------------------------------------------------------------------------


class _FakeCursor:
    def __init__(self, pool: "_FakePool") -> None:
        self._pool = pool
        self._row: tuple[Any, ...] | None = None

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(self, *_exc: object) -> None:
        return None

    async def execute(self, query: str, _params: Any = None) -> None:
        if "FROM app.health_data_consents" not in query:
            raise AssertionError("unexpected statement in a unit test")
        self._row = (1,) if self._pool.consented else None

    async def fetchone(self) -> tuple[Any, ...] | None:
        return self._row


class _FakeConnection:
    def __init__(self, pool: "_FakePool") -> None:
        self._pool = pool

    @asynccontextmanager
    async def transaction(self) -> AsyncIterator[None]:
        yield

    async def execute(self, _query: str, _params: Any = None) -> None:
        return None

    def cursor(self) -> _FakeCursor:
        return _FakeCursor(self._pool)


class _FakePool:
    def __init__(self, *, consented: bool) -> None:
        self.consented = consented
        self.checkout_count = 0

    @asynccontextmanager
    async def connection(self) -> AsyncIterator[_FakeConnection]:
        self.checkout_count += 1
        yield _FakeConnection(self)


@dataclasses.dataclass
class _UnitApi:
    client: httpx.AsyncClient
    pool: _FakePool
    headers: dict[str, str]


@asynccontextmanager
async def _unit_api(
    keypair: ES256KeyPair,
    clock: FakeClock,
    transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
    *,
    consented: bool,
) -> AsyncIterator[_UnitApi]:
    transport, _ = transport_factory([keypair.public_jwk])
    jwks_client = _make_jwks_client(transport, clock)
    pool = _FakePool(consented=consented)
    test_app: FastAPI = create_app(cors_origins=[])
    test_app.state.jwks_client = jwks_client
    test_app.state.db_pool = pool
    headers = {**_auth_headers(keypair, uuid4()), **_CSV_HEADERS}
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=test_app), base_url="http://testserver"
        ) as client:
            yield _UnitApi(client=client, pool=pool, headers=headers)
    finally:
        await jwks_client.aclose()


@pytest.fixture
def unit_api_factory(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> Callable[..., Any]:
    def _factory(*, consented: bool) -> Any:
        return _unit_api(
            es256_keypair, fake_clock, jwks_transport_factory, consented=consented
        )

    return _factory


def _assert_rejected(resp: httpx.Response, reason: str) -> dict[str, Any]:
    assert resp.status_code == 422
    error = resp.json()["error"]
    assert error["code"] == "validation_error"
    assert error["details"]["reason"] == reason
    return error


async def test_import_requires_authentication_before_reading_or_db_checkout(
    unit_api_factory: Callable[..., Any],
) -> None:
    async with unit_api_factory(consented=True) as api:
        resp = await api.client.post(
            _IMPORT_PATH, content=_csv([_row(0)]), headers=_CSV_HEADERS
        )
        assert resp.status_code == 401
        assert resp.json()["error"]["code"] == "unauthorized"
        assert api.pool.checkout_count == 0


async def test_import_without_consent_is_403_and_nothing_is_parsed(
    unit_api_factory: Callable[..., Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    def _fail(_text: str) -> None:
        raise AssertionError("parsed without consent")

    monkeypatch.setattr(exercise_csv, "parse_exercise_csv", _fail)
    async with unit_api_factory(consented=False) as api:
        resp = await api.client.post(
            _IMPORT_PATH, content=_csv([_row(0)]), headers=api.headers
        )
        assert resp.status_code == 403
        assert resp.json()["error"]["code"] == "health_consent_required"
        assert api.pool.checkout_count == 1


async def test_import_holds_no_db_connection_while_the_body_is_read(
    unit_api_factory: Callable[..., Any],
) -> None:
    async with unit_api_factory(consented=False) as api:
        body = _csv(_row(i) for i in range(50))
        reads: list[int] = []

        async def _chunks() -> AsyncIterator[bytes]:
            for start in range(0, len(body), 512):
                reads.append(api.pool.checkout_count)
                yield body[start : start + 512]
            # Runs when the handler asks for more after the last chunk.
            reads.append(api.pool.checkout_count)

        resp = await api.client.post(_IMPORT_PATH, content=_chunks(), headers=api.headers)
        assert resp.status_code == 403
        assert len(reads) > 2
        assert set(reads) == {0}
        assert api.pool.checkout_count == 1


async def test_import_body_cap_is_enforced_before_parsing_and_db_checkout(
    unit_api_factory: Callable[..., Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    def _fail(_text: str) -> None:
        raise AssertionError("parsed an oversized body")

    monkeypatch.setattr(exercise_csv, "parse_exercise_csv", _fail)
    assert MAX_IMPORT_BODY_BYTES == 5 * 1024 * 1024

    async def _stream(size: int) -> AsyncIterator[bytes]:
        chunk = b"x" * 65536
        sent = 0
        while sent < size:
            part = chunk[: size - sent]
            sent += len(part)
            yield part

    async with unit_api_factory(consented=False) as api:
        # Declared Content-Length over the cap.
        over = await api.client.post(
            _IMPORT_PATH, content=b"x" * (MAX_IMPORT_BODY_BYTES + 1), headers=api.headers
        )
        _assert_rejected(over, "too_large")
        # Chunked upload without Content-Length, one byte over the cap.
        streamed_over = await api.client.post(
            _IMPORT_PATH, content=_stream(MAX_IMPORT_BODY_BYTES + 1), headers=api.headers
        )
        _assert_rejected(streamed_over, "too_large")
        assert api.pool.checkout_count == 0

        # Exactly 5 MiB passes the cap and reaches the consent check.
        at_cap = await api.client.post(
            _IMPORT_PATH, content=_stream(MAX_IMPORT_BODY_BYTES), headers=api.headers
        )
        assert at_cap.status_code == 403
        assert api.pool.checkout_count == 1


async def test_import_file_level_rejections_carry_no_cell_values(
    unit_api_factory: Callable[..., Any],
) -> None:
    secret = "SECRET-CELL-7f3a"
    async with unit_api_factory(consented=True) as api:
        invalid_utf8 = await api.client.post(
            _IMPORT_PATH, content=b"\xff\xfe" + _csv([_row(0)]), headers=api.headers
        )
        _assert_rejected(invalid_utf8, "invalid_encoding")

        too_many = await api.client.post(
            _IMPORT_PATH,
            content=_csv(_row(i) for i in range(exercise_csv.MAX_ROWS + 1)),
            headers=api.headers,
        )
        error = _assert_rejected(too_many, "too_many_rows")
        assert error["details"]["line"] == exercise_csv.MAX_ROWS + 3

        malformed = await api.client.post(
            _IMPORT_PATH,
            # A cell over the csv module's field size limit (128 KiB).
            content=_csv([_row(0)], raw_lines=(secret + "x" * 140_000,)),
            headers=api.headers,
        )
        _assert_rejected(malformed, "malformed_csv")

        header = (
            f"{exercise_csv.DATA_TYPE},6315001,24\n"
            f"{exercise_csv.COLUMN_PREFIX}datauuid,{secret}\n"
            f"{secret},{secret}\n"
        ).encode()
        missing = await api.client.post(_IMPORT_PATH, content=header, headers=api.headers)
        error = _assert_rejected(missing, "missing_columns")
        assert error["details"]["line"] == 2
        for response in (invalid_utf8, too_many, malformed, missing):
            _assert_no_values(response.text, (secret, "uuid-00000"))
        # The fake pool allows only the consent read, so nothing was written.
        assert api.pool.checkout_count == 4


async def test_import_rejects_oversized_record_and_aggregate_payloads(
    unit_api_factory: Callable[..., Any],
) -> None:
    async with unit_api_factory(consented=True) as api:
        big_cell = "a" * 70_000
        record = await api.client.post(
            _IMPORT_PATH,
            content=_csv(
                [_row(0), _row(1, comment=big_cell)], extra_columns=("comment",)
            ),
            headers=api.headers,
        )
        _assert_rejected(record, "record_too_large")
        assert big_cell not in record.text

        # Long header names repeat in every row's payload: 400 one-character cells
        # serialize to ~54 KiB per row, under the record cap but over 32 MiB in all.
        names = tuple(
            f"{i:03d}".ljust(
                exercise_csv.MAX_HEADER_NAME_LENGTH - len(exercise_csv.COLUMN_PREFIX), "n"
            )
            for i in range(400)
        )
        amplified = _csv(
            (_row(i, **dict.fromkeys(names, "1")) for i in range(700)),
            extra_columns=names,
        )
        assert len(amplified) < MAX_IMPORT_BODY_BYTES
        aggregate = await api.client.post(
            _IMPORT_PATH, content=amplified, headers=api.headers
        )
        _assert_rejected(aggregate, "payload_too_large")


def test_import_openapi_declares_csv_body_and_errors() -> None:
    operation = app.openapi()["paths"][_IMPORT_PATH]["post"]
    assert operation["operationId"] == "importSamsungHealthExercises"
    assert operation["requestBody"] == {
        "required": True,
        "content": {"text/csv": {"schema": {"type": "string"}}},
    }
    assert set(operation["responses"]) == {"200", "401", "403", "422", "500", "503"}


# ---------------------------------------------------------------------------
# Integration tests against local Supabase PostgreSQL with RLS.
# ---------------------------------------------------------------------------


async def _post(api: _TemplatesApi, user_index: int, body: bytes) -> httpx.Response:
    return await api.client.post(
        _IMPORT_PATH, content=body, headers={**api.headers[user_index], **_CSV_HEADERS}
    )


async def _consent(api: _TemplatesApi, user_index: int) -> None:
    resp = await api.client.put(
        _CONSENT_PATH, json={"version": 2}, headers=api.headers[user_index]
    )
    assert resp.status_code == 200


async def _store_consent(
    api: _TemplatesApi, user_id: UUID, version: int, consented_at: datetime
) -> None:
    """Store an acceptance the API itself cannot write (another version or time)."""
    await api.admin_conn.execute(
        "INSERT INTO app.health_data_consents (user_id, version, consented_at) "
        "VALUES (%s, %s, %s)",
        (user_id, version, consented_at),
    )


async def _activities(api: _TemplatesApi, user_id: UUID) -> dict[str, tuple[Any, ...]]:
    cur = await api.admin_conn.execute(
        "SELECT r.source_record_id, a.activity_type, a.source_type_code, "
        "a.utc_offset_minutes, a.duration_seconds, a.distance_km, a.calories_kcal, "
        "a.heart_rate_avg, a.heart_rate_min, a.heart_rate_max "
        "FROM app.health_records r "
        "JOIN app.external_activities a ON a.record_id = r.id AND a.user_id = r.user_id "
        "WHERE r.user_id = %s",
        (user_id,),
    )
    return {row[0]: row[1:] for row in await cur.fetchall()}


async def _count(api: _TemplatesApi, table_name: str, user_id: UUID) -> int:
    cur = await api.admin_conn.execute(
        f"SELECT COUNT(*) FROM {table_name} WHERE user_id = %s", (user_id,)
    )
    row = await cur.fetchone()
    assert row is not None
    return row[0]


@_requires_local_supabase
@pytest.mark.parametrize("version", [1, 3])
async def test_import_with_only_another_consent_version_is_403_before_parsing(
    templates_api: _TemplatesApi,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
    version: int,
) -> None:
    def _fail(_text: str) -> None:
        raise AssertionError("parsed without consent")

    api = templates_api
    owner = api.users[0]
    await _store_consent(api, owner, version, datetime(2026, 12, 1, tzinfo=UTC))
    with monkeypatch.context() as patch:
        patch.setattr(exercise_csv, "parse_exercise_csv", _fail)
        denied = await _post(api, 0, _csv([_row(0)]))
    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "health_consent_required"
    assert await _count(api, "app.health_records", owner) == 0
    assert await _count(api, "app.health_data_imports", owner) == 0

    # Holding both versions, the caller may import.
    await _consent(api, 0)
    allowed = await _post(api, 0, _csv([_row(0)]))
    assert allowed.status_code == 200
    assert allowed.json()["added"] == 1


@_requires_local_supabase
async def test_import_writes_archive_projection_and_counts_reimports(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    owner, other = api.users
    body = _csv(
        [
            _row(0),
            _row(1, distance="0", mean_heart_rate="0", calorie=""),
            _row(2, exercise_type="abc"),
            _row(3, exercise_type="123456"),
            _row(4, pkg_name="com.example.other"),
            _row(5, end_time="2026-11-01 06:00:00.000"),
            _row(6, time_offset="UTC+1500"),
            _row(7, datauuid=""),
        ],
        raw_lines=("only,two",),
    )

    assert (await _post(api, 0, body)).status_code == 403
    await _consent(api, 0)
    first = await _post(api, 0, body)
    assert first.status_code == 200
    assert first.json() == {
        "added": 4,
        "updated": 0,
        "unchanged": 0,
        "skipped": dict.fromkeys(exercise_csv.SKIP_REASONS, 1),
    }

    activities = await _activities(api, owner)
    assert activities["uuid-00000"] == (
        "running", 1002, 60, 1800, Decimal("5.000"), Decimal("320.5"), 150, 90, 175
    )
    assert activities["uuid-00001"] == (
        "running", 1002, 60, 1800, Decimal("0.000"), None, None, 90, 175
    )
    assert activities["uuid-00002"][:2] == ("other", 0)
    assert activities["uuid-00003"][:2] == ("other", 0)

    cur = await api.admin_conn.execute(
        "SELECT jsonb_typeof(payload -> 'row'), payload -> 'format_version', "
        "payload -> 'row' ? %s "
        "FROM app.health_records WHERE user_id = %s AND source_record_id = 'uuid-00001'",
        (exercise_csv.COLUMN_PREFIX + "calorie", owner),
    )
    assert await cur.fetchone() == ("object", "6315001", False)
    status_resp = await api.client.get(_STATUS_PATH, headers=api.headers[0])
    assert status_resp.json()["external_activity_count"] == 4
    assert status_resp.json()["last_import_at"] is not None

    again = await _post(api, 0, body)
    assert again.json() == {
        "added": 0, "updated": 0, "unchanged": 4, "skipped": first.json()["skipped"]
    }

    changed = _csv(
        [
            _row(0, calorie="400", update_time="2026-11-02 08:00:00.000"),
            _row(1, distance="0", mean_heart_rate="0", calorie=""),
            _row(2, exercise_type="abc"),
            _row(3, exercise_type="123456"),
            _row(8),
        ]
    )
    third = await _post(api, 0, changed)
    assert third.json() == {
        "added": 1, "updated": 1, "unchanged": 3, "skipped": _NO_SKIPS
    }
    assert (await _activities(api, owner))["uuid-00000"][5] == Decimal("400.0")

    # The other user is denied without consent, then imports the same ids apart.
    assert (await _post(api, 1, changed)).status_code == 403
    assert await _count(api, "app.health_records", other) == 0
    await _consent(api, 1)
    assert (await _post(api, 1, changed)).json()["added"] == 5
    assert await _count(api, "app.health_records", owner) == 5
    assert await _count(api, "app.external_activities", owner) == 5
    assert await _count(api, "app.external_activities", other) == 5


@_requires_local_supabase
async def test_import_never_downgrades_and_keeps_existing_payload_keys(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    owner = api.users[0]
    await _consent(api, 0)
    current = _csv([_row(0, calorie="300", update_time="2026-11-05 08:00:00.000")])
    assert (await _post(api, 0, current)).json()["added"] == 1
    await api.admin_conn.execute(
        "UPDATE app.health_records "
        "SET payload = payload || '{\"files\": {\"live_data\": \"a.json\"}}' "
        "WHERE user_id = %s",
        (owner,),
    )

    older = _csv([_row(0, calorie="100", update_time="2026-11-04 08:00:00.000")])
    resp = await _post(api, 0, older)
    assert resp.json() == {"added": 0, "updated": 0, "unchanged": 1, "skipped": _NO_SKIPS}
    assert (await _activities(api, owner))["uuid-00000"][5] == Decimal("300.0")

    newer = _csv([_row(0, calorie="450", update_time="2026-11-06 08:00:00.000")])
    resp = await _post(api, 0, newer)
    assert resp.json() == {"added": 0, "updated": 1, "unchanged": 0, "skipped": _NO_SKIPS}
    assert (await _activities(api, owner))["uuid-00000"][5] == Decimal("450.0")
    cur = await api.admin_conn.execute(
        "SELECT payload FROM app.health_records WHERE user_id = %s", (owner,)
    )
    row = await cur.fetchone()
    assert row is not None
    payload = row[0]
    assert payload["files"] == {"live_data": "a.json"}
    assert payload["format_version"] == "6315001"
    assert payload["row"][exercise_csv.COLUMN_PREFIX + "calorie"] == "450"


@_requires_local_supabase
async def test_import_database_error_is_generic_atomic_and_leaks_no_cell_value(
    templates_api: _TemplatesApi,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    api = templates_api
    owner = api.users[0]
    await _consent(api, 0)
    assert (await _post(api, 0, _csv([_row(0)]))).json()["added"] == 1
    cur = await api.admin_conn.execute(
        "SELECT last_completed_at FROM app.health_data_imports WHERE user_id = %s",
        (owner,),
    )
    imported_at = await cur.fetchone()

    real_parse = exercise_csv.parse_exercise_csv

    def _parse_out_of_range(text: str) -> exercise_csv.ParseResult:
        result = real_parse(text)
        # The last row violates the archive offset CHECK after earlier rows wrote.
        last = result.rows[-1]
        result.rows[-1] = dataclasses.replace(last, utc_offset_minutes=900)
        return result

    monkeypatch.setattr(exercise_csv, "parse_exercise_csv", _parse_out_of_range)
    secret_id = "SECRET-ID-91c2"
    secret_value = "98765.4"
    body = _csv(
        [*(_row(i) for i in range(1, 600)), _row(600, datauuid=secret_id, calorie=secret_value)]
    )
    with caplog.at_level(logging.DEBUG):
        resp = await _post(api, 0, body)
    assert resp.status_code == 500
    assert resp.json() == {
        "error": {
            "code": "internal_error",
            "message": "An unexpected internal error occurred.",
            "details": None,
        }
    }
    _assert_no_values(resp.text + caplog.text, (secret_id, secret_value, "Failing row"))
    assert "sqlstate=23514" in caplog.text

    assert await _count(api, "app.health_records", owner) == 1
    assert await _count(api, "app.external_activities", owner) == 1
    cur = await api.admin_conn.execute(
        "SELECT last_completed_at FROM app.health_data_imports WHERE user_id = %s",
        (owner,),
    )
    assert await cur.fetchone() == imported_at


@_requires_local_supabase
async def test_import_of_20000_rows_finishes_within_10_seconds(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    # A one-row import by the other user warms shared buffers and Python code paths,
    # so the budget measures the import rather than cold start (reported apart).
    await _consent(api, 1)
    started = time.perf_counter()
    assert (await _post(api, 1, _csv([_row(0)]))).json()["added"] == 1
    warm_up = time.perf_counter() - started

    await _consent(api, 0)
    body = _csv(_row(i) for i in range(exercise_csv.MAX_ROWS))
    assert len(body) <= MAX_IMPORT_BODY_BYTES

    started = time.perf_counter()
    resp = await _post(api, 0, body)
    elapsed = time.perf_counter() - started

    assert resp.status_code == 200
    assert resp.json()["added"] == exercise_csv.MAX_ROWS
    timings = {"elapsed_seconds": round(elapsed, 2), "warm_up_seconds": round(warm_up, 2)}
    print(f"20,000-row synthetic import (warm): {json.dumps(timings)}")  # Section 6.
    assert elapsed < 10, json.dumps(timings)


@_requires_local_supabase
async def test_import_update_time_guard_accepts_missing_and_equal_update_times(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    owner = api.users[0]
    stamp = "2026-11-05 08:00:00.000"
    update_time_key = exercise_csv.COLUMN_PREFIX + "update_time"
    await _consent(api, 0)

    async def _stored() -> dict[str, tuple[Decimal, str | None]]:
        activities = await _activities(api, owner)
        cur = await api.admin_conn.execute(
            "SELECT source_record_id, payload #>> ARRAY['row', %s] "
            "FROM app.health_records WHERE user_id = %s",
            (update_time_key, owner),
        )
        return {
            source_id: (activities[source_id][5], update_time)
            for source_id, update_time in await cur.fetchall()
        }

    # uuid-00001 is seeded by an import that omits `update_time`.
    seed = _csv([_row(0, calorie="300", update_time=stamp), _row(1, calorie="300", update_time="")])
    assert (await _post(api, 0, seed)).json()["added"] == 2
    assert await _stored() == {
        "uuid-00000": (Decimal("300.0"), stamp),
        "uuid-00001": (Decimal("300.0"), None),
    }

    # (a) Incoming without `update_time` over a stored one; (b) the reverse.
    nulls = _csv([_row(0, calorie="310", update_time=""), _row(1, calorie="320", update_time=stamp)])
    resp = await _post(api, 0, nulls)
    assert resp.json() == {"added": 0, "updated": 2, "unchanged": 0, "skipped": _NO_SKIPS}
    assert await _stored() == {
        "uuid-00000": (Decimal("310.0"), None),
        "uuid-00001": (Decimal("320.0"), stamp),
    }

    # (c) Equal `update_time` with a different value.
    equal = _csv([_row(1, calorie="340", update_time=stamp)])
    resp = await _post(api, 0, equal)
    assert resp.json() == {"added": 0, "updated": 1, "unchanged": 0, "skipped": _NO_SKIPS}
    assert (await _stored())["uuid-00001"] == (Decimal("340.0"), stamp)


@_requires_local_supabase
async def test_delete_never_leaves_rows_from_a_concurrent_import(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    owner = api.users[0]
    await _consent(api, 0)
    body = _csv(_row(i) for i in range(50))

    # Hold the user's lock so the import waits before writing, then queue the delete
    # behind it: the delete runs only after the import commits.
    async with (
        asyncio.TaskGroup() as tasks,
        api.pool.connection() as holder,
        holder.transaction(),
    ):
        await holder.execute(LOCK_USER_HEALTH_DATA_SQL, (owner,))
        imported = tasks.create_task(_post(api, 0, body))
        await _wait_for_blocked_pids(api.admin_conn, holder.info.backend_pid, 1)
        deleted = tasks.create_task(api.client.delete(_DATA_PATH, headers=api.headers[0]))
        await _wait_for_blocked_pids(api.admin_conn, holder.info.backend_pid, 2)

    assert imported.result().json()["added"] == 50
    assert deleted.result().status_code == 204
    for table_name in (
        "app.health_records",
        "app.external_activities",
        "app.health_data_imports",
    ):
        assert await _count(api, table_name, owner) == 0
    assert await _count(api, "app.health_data_consents", owner) == 1
