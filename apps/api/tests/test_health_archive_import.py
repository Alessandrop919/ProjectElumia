"""US-0019 archive import endpoints: start, chunk (csv and files), complete."""

import json
import logging
from collections.abc import AsyncIterator, Callable
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

import httpx
import psycopg
import pytest
from rls_helpers import _TemplatesApi, templates_api  # noqa: F401
from test_health_import import (  # noqa: F401 - unit_api_factory is a fixture
    _consent,
    _count,
    _csv,
    _requires_local_supabase,
    _row,
    _store_consent,
    unit_api_factory,
)

from api.health import samsung_exercise_csv as exercise_csv
from api.routers import health as health_router
from api.routers.health import MAX_IMPORT_BODY_BYTES

_BASE = "/v1/health/samsung-health/archive-imports"
_STATUS_PATH = "/v1/health/integrations/samsung-health"
_DATA_PATH = "/v1/health/data"
_CATEGORY = "com.samsung.health.test_category"
_EXPORT_NEW = "20261217120000"
_EXPORT_OLD = "20261101120000"
_COLUMNS = ("datauuid", "start_time", "end_time", "time_offset", "pkg_name", "update_time", "blob")


def _cat_row(index: int, **overrides: str) -> dict[str, str]:
    uid = f"rec-{index:04d}"
    row = {
        "datauuid": uid,
        "start_time": "2026-11-01 07:00:00.000",
        "end_time": "2026-11-01 07:30:00.000",
        "time_offset": "UTC+0100",
        "pkg_name": exercise_csv.SAMSUNG_HEALTH_PACKAGE,
        "update_time": "2026-11-01 08:00:00.000",
        "blob": f"{uid}.blob.json",
    }
    row.update(overrides)
    return row


def _cat_csv(rows: list[dict[str, str]], category: str = _CATEGORY) -> str:
    lines = [f"{category},7014003,1", ",".join(_COLUMNS)]
    lines += [",".join(row.get(c, "") for c in _COLUMNS) for row in rows]
    return "\n".join(lines) + "\n"


def _csv_chunk(rows: list[dict[str, str]], export_id: str = _EXPORT_NEW) -> dict[str, Any]:
    return {"kind": "csv", "export_id": export_id, "csv": _cat_csv(rows)}


def _files_chunk(
    files: dict[str, Any], export_id: str = _EXPORT_NEW, category: str = _CATEGORY
) -> dict[str, Any]:
    return {
        "kind": "files",
        "export_id": export_id,
        "category": category,
        "files": [{"name": n, "content": c} for n, c in files.items()],
    }


# ---------------------------------------------------------------------------
# Unit tests: fake pool, no database.
# ---------------------------------------------------------------------------


async def test_archive_endpoints_require_authentication(
    unit_api_factory: Callable[..., Any],  # noqa: F811
) -> None:
    async with unit_api_factory(consented=True) as api:
        for path in (_BASE, f"{_BASE}/{uuid4()}/chunks", f"{_BASE}/{uuid4()}/complete"):
            resp = await api.client.post(path, json={})
            assert resp.status_code == 401
        assert api.pool.checkout_count == 0


async def test_archive_chunk_body_cap_and_invalid_body_never_take_a_connection(
    unit_api_factory: Callable[..., Any],  # noqa: F811
) -> None:
    secret = "SECRET-CELL-9c1d"
    async with unit_api_factory(consented=True) as api:
        path = f"{_BASE}/{uuid4()}/chunks"
        over = await api.client.post(
            path, content=b"x" * (MAX_IMPORT_BODY_BYTES + 1), headers=api.headers
        )
        assert over.status_code == 422
        assert over.json()["error"]["details"]["reason"] == "too_large"

        for body in (
            b"not json " + secret.encode(),
            json.dumps({"kind": "other", "export_id": secret}).encode(),
            json.dumps({"kind": "csv", "export_id": "1", "csv": 5, "x": secret}).encode(),
        ):
            bad = await api.client.post(path, content=body, headers=api.headers)
            assert bad.status_code == 422
            assert bad.json()["error"]["details"]["reason"] == "invalid_body"
            assert secret not in bad.text
        assert api.pool.checkout_count == 0


async def test_archive_start_and_chunk_without_consent_are_403(
    unit_api_factory: Callable[..., Any],  # noqa: F811
) -> None:
    async with unit_api_factory(consented=False) as api:
        start = await api.client.post(_BASE, headers=api.headers)
        chunk = await api.client.post(
            f"{_BASE}/{uuid4()}/chunks", json=_csv_chunk([_cat_row(0)]), headers=api.headers
        )
        complete = await api.client.post(f"{_BASE}/{uuid4()}/complete", headers=api.headers)
        for resp in (start, chunk, complete):
            assert resp.status_code == 403
            assert resp.json()["error"]["code"] == "health_consent_required"


# ---------------------------------------------------------------------------
# Integration tests against local Supabase PostgreSQL with RLS.
# ---------------------------------------------------------------------------


async def _start(api: _TemplatesApi, user_index: int = 0) -> UUID:
    resp = await api.client.post(_BASE, headers=api.headers[user_index])
    assert resp.status_code == 200, resp.text
    return UUID(resp.json()["generation"])


async def _chunk(
    api: _TemplatesApi, generation: UUID, body: dict[str, Any], user_index: int = 0
) -> httpx.Response:
    return await api.client.post(
        f"{_BASE}/{generation}/chunks", json=body, headers=api.headers[user_index]
    )


async def _payload(api: _TemplatesApi, user_id: UUID, source_id: str) -> dict[str, Any] | None:
    cur = await api.admin_conn.execute(
        "SELECT payload FROM app.health_records WHERE user_id = %s AND source_record_id = %s",
        (user_id, source_id),
    )
    row = await cur.fetchone()
    return None if row is None else row[0]


@_requires_local_supabase
@pytest.mark.parametrize("version", [1, 3])
async def test_archive_import_with_only_another_consent_version_is_403(
    templates_api: _TemplatesApi,  # noqa: F811
    version: int,
) -> None:
    api = templates_api
    owner = api.users[0]
    await _store_consent(api, owner, version, datetime(2026, 12, 1, tzinfo=UTC))
    start = await api.client.post(_BASE, headers=api.headers[0])
    chunk = await _chunk(api, uuid4(), _csv_chunk([_cat_row(0)]))
    complete = await api.client.post(f"{_BASE}/{uuid4()}/complete", headers=api.headers[0])
    for resp in (start, chunk, complete):
        assert resp.status_code == 403
        assert resp.json()["error"]["code"] == "health_consent_required"
    assert await _count(api, "app.health_archive_imports", owner) == 0
    assert await _count(api, "app.health_records", owner) == 0

    # Holding both versions, the caller may import.
    await _consent(api, 0)
    allowed = await _chunk(api, await _start(api), _csv_chunk([_cat_row(0)]))
    assert allowed.status_code == 200
    assert allowed.json()["added"] == 1


@pytest.fixture
async def consented(templates_api: _TemplatesApi) -> AsyncIterator[_TemplatesApi]:  # noqa: F811
    await _consent(templates_api, 0)
    await _consent(templates_api, 1)
    yield templates_api


@_requires_local_supabase
async def test_archive_import_csv_files_and_complete(consented: _TemplatesApi) -> None:
    api = consented
    owner, other = api.users
    other_gen = await _start(api, 1)
    wrong_user = await _chunk(api, other_gen, _csv_chunk([_cat_row(9)]))
    assert wrong_user.status_code == 409  # another user's generation: nothing written
    other_ok = await _chunk(api, other_gen, _csv_chunk([_cat_row(9)]), user_index=1)
    assert other_ok.status_code == 200

    gen = await _start(api)
    rows = [
        _cat_row(0),
        _cat_row(1, pkg_name="com.example.other"),
        _cat_row(2, start_time="bad"),
        _cat_row(3, time_offset=""),
    ]
    first = await _chunk(api, gen, _csv_chunk(rows))
    assert first.status_code == 200, first.text
    assert first.json() == {
        "kind": "csv",
        "category": _CATEGORY,
        "added": 1,
        "updated": 0,
        "unchanged": 0,
        "skipped": {
            "invalid_row": 0,
            "invalid_id": 0,
            "invalid_time": 1,
            "invalid_offset": 1,
            "other_source": 1,
            "excluded_category": 0,
        },
    }
    # A re-sent chunk adds nothing.
    again = (await _chunk(api, gen, _csv_chunk(rows))).json()
    assert (again["added"], again["updated"], again["unchanged"]) == (0, 0, 1)

    # Files: one valid, one orphan, one with a wrong field, one with an invalid name.
    files = {
        "rec-0000.blob.json": {"a": [1, 2]},
        "rec-0099.blob.json": {"a": 1},
        "rec-0000.other.json": {"a": 1},
        "bad name.json": {},
    }
    resp = await _chunk(api, gen, _files_chunk(files))
    assert resp.json() == {
        "kind": "files",
        "category": _CATEGORY,
        "files_added": 1,
        "files_updated": 0,
        "files_unchanged": 0,
        "skipped": {"no_record": 3, "invalid_json": 0, "older_export": 0, "record_too_large": 0},
    }
    nul = await _chunk(api, gen, _files_chunk({"rec-0000.blob.json": {"a": "x\u0000"}}))
    assert nul.json()["skipped"]["invalid_json"] == 1
    stored = await _payload(api, owner, "rec-0000")
    assert stored is not None
    assert stored["files"] == {"blob": {"a": [1, 2]}}
    assert stored["export_id"] == _EXPORT_NEW

    # Identical re-import rewrites nothing; an older export leaves files and row alone.
    same = (await _chunk(api, gen, _files_chunk({"rec-0000.blob.json": {"a": [1, 2]}}))).json()
    assert same["files_unchanged"] == 1
    older = (
        await _chunk(
            api, gen, _files_chunk({"rec-0000.blob.json": {"a": "old"}}, export_id=_EXPORT_OLD)
        )
    ).json()
    assert older["skipped"]["older_export"] == 1
    older_row = _cat_row(0, update_time="2026-10-01 08:00:00.000", pkg_name="com.sec.android.app.shealth")
    older_csv = (await _chunk(api, gen, _csv_chunk([older_row], export_id=_EXPORT_OLD))).json()
    assert older_csv["updated"] == 0
    stored = await _payload(api, owner, "rec-0000")
    assert stored is not None
    assert stored["files"] == {"blob": {"a": [1, 2]}}
    assert stored["export_id"] == _EXPORT_NEW
    assert stored["row"]["update_time"] == "2026-11-01 08:00:00.000"

    # A newer file replaces the stored one.
    newer = (
        await _chunk(
            api, gen, _files_chunk({"rec-0000.blob.json": {"a": "new"}}, export_id="20270101000000")
        )
    ).json()
    assert newer["files_updated"] == 1

    complete = await api.client.post(f"{_BASE}/{gen}/complete", headers=api.headers[0])
    assert complete.status_code == 200
    status = (await api.client.get(_STATUS_PATH, headers=api.headers[0])).json()
    assert status["archived_record_count"] == 1
    assert status["last_import_at"] == complete.json()["last_completed_at"]

    # The other user's data and generation are untouched.
    assert await _payload(api, other, "rec-0009") is not None
    assert await _count(api, "app.health_records", other) == 1
    assert await _count(api, "app.health_archive_imports", other) == 1


@_requires_local_supabase
async def test_archive_chunk_after_delete_or_newer_generation_is_409_and_writes_nothing(
    consented: _TemplatesApi,
) -> None:
    api = consented
    owner = api.users[0]
    old = await _start(api)
    assert (await _chunk(api, old, _csv_chunk([_cat_row(0)]))).status_code == 200

    new = await _start(api)
    assert new != old
    stale = await _chunk(api, old, _csv_chunk([_cat_row(1)]))
    assert stale.status_code == 409
    assert stale.json()["error"]["code"] == "import_superseded"
    assert (await api.client.post(f"{_BASE}/{old}/complete", headers=api.headers[0])).status_code == 409
    assert await _payload(api, owner, "rec-0001") is None

    deleted = await api.client.delete(_DATA_PATH, headers=api.headers[0])
    assert deleted.status_code == 204
    assert await _count(api, "app.health_archive_imports", owner) == 0
    gone = await _chunk(api, new, _csv_chunk([_cat_row(2)]))
    assert gone.status_code == 409
    assert await _count(api, "app.health_records", owner) == 0
    assert (await api.client.post(f"{_BASE}/{new}/complete", headers=api.headers[0])).status_code == 409
    unknown = await _chunk(api, uuid4(), _files_chunk({}))
    assert unknown.status_code == 409


@_requires_local_supabase
async def test_archive_files_attach_to_us0014_rows_and_keep_their_data(
    consented: _TemplatesApi,
) -> None:
    api = consented
    owner = api.users[0]
    field = exercise_csv.COLUMN_PREFIX + "live_data"
    name = f"uuid-00000.{field}.json"
    body = _csv([_row(0, live_data=name)], extra_columns=("live_data",))
    legacy = await api.client.post(
        "/v1/health/samsung-health/exercise-imports",
        content=body,
        headers={**api.headers[0], "Content-Type": "text/csv"},
    )
    assert legacy.status_code == 200
    before = await _payload(api, owner, "uuid-00000")
    assert before is not None and "export_id" not in before

    gen = await _start(api)
    resp = await _chunk(
        api, gen, _files_chunk({name: {"hr": [1, 2, 3]}}, category=exercise_csv.DATA_TYPE)
    )
    assert resp.json()["files_added"] == 1
    after = await _payload(api, owner, "uuid-00000")
    assert after is not None
    assert after["row"] == before["row"]
    assert after["files"] == {field: {"hr": [1, 2, 3]}}

    # An exercise CSV through the archive endpoint keeps the files and the activity projection.
    csv_text = body.decode()
    resp = await _chunk(api, gen, {"kind": "csv", "export_id": _EXPORT_NEW, "csv": csv_text})
    assert resp.json()["unchanged"] == 1
    kept = await _payload(api, owner, "uuid-00000")
    assert kept is not None and kept["files"] == after["files"]
    assert await _count(api, "app.external_activities", owner) == 1


@_requires_local_supabase
async def test_archive_errors_and_database_failures_leak_no_content(
    consented: _TemplatesApi, monkeypatch: pytest.MonkeyPatch
) -> None:
    api = consented
    gen = await _start(api)
    secret = "SECRET-CELL-5e2b"
    bad = await _chunk(
        api, gen, {"kind": "csv", "export_id": _EXPORT_NEW, "csv": f"{_CATEGORY},x,1\n{secret}\n"}
    )
    assert bad.status_code == 422
    assert bad.json()["error"]["details"]["reason"] == "invalid_metadata"
    assert secret not in bad.text
    bad_id = await _chunk(api, gen, _csv_chunk([_cat_row(0)], export_id="2026"))
    assert bad_id.status_code == 422
    assert bad_id.json()["error"]["details"]["reason"] == "invalid_export_id"

    excluded = await _chunk(
        api,
        gen,
        {
            "kind": "csv",
            "export_id": _EXPORT_NEW,
            "csv": _cat_csv([_cat_row(0)], "com.samsung.shealth.badge"),
        },
    )
    assert excluded.json()["skipped"]["excluded_category"] == 1
    assert await _count(api, "app.health_records", api.users[0]) == 0

    # A cell the database refuses (offset out of range) is skipped by the parser, never a 500.
    huge = await _chunk(api, gen, _csv_chunk([_cat_row(0, time_offset="UTC+9999")]))
    assert huge.status_code == 200


async def test_archive_files_chunk_rejects_duplicate_names_and_bad_category_before_a_connection(
    unit_api_factory: Callable[..., Any],  # noqa: F811
) -> None:
    async with unit_api_factory(consented=True) as api:
        path = f"{_BASE}/{uuid4()}/chunks"
        duplicate = _files_chunk({"rec-0000.blob.json": {}})
        duplicate["files"] *= 2
        bad_category = _files_chunk({}, category="bad\u0000category")
        for body, reason in ((duplicate, "duplicate_files"), (bad_category, "invalid_body")):
            resp = await api.client.post(path, json=body, headers=api.headers)
            assert resp.status_code == 422
            assert resp.json()["error"]["details"]["reason"] == reason
        assert api.pool.checkout_count == 0


@_requires_local_supabase
async def test_archive_files_chunk_over_the_work_budget_is_rejected_and_writes_nothing(
    consented: _TemplatesApi, monkeypatch: pytest.MonkeyPatch
) -> None:
    api = consented
    gen = await _start(api)
    assert (await _chunk(api, gen, _csv_chunk([_cat_row(0)]))).status_code == 200
    monkeypatch.setattr(health_router, "_MAX_FILES_WORK_BYTES", 10)
    first = await _chunk(api, gen, _files_chunk({"rec-0000.blob.json": {"a": 1}}))
    assert first.status_code == 200  # stored files are empty: no work yet
    second = await _chunk(api, gen, _files_chunk({"rec-0000.blob.json": {"a": 2}}))
    assert second.status_code == 422
    assert second.json()["error"]["details"]["reason"] == "payload_too_large"
    stored = await _payload(api, api.users[0], "rec-0000")
    assert stored is not None and stored["files"] == {"blob": {"a": 1}}


@_requires_local_supabase
async def test_archive_database_errors_are_generic_500_without_content_in_logs(
    consented: _TemplatesApi, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    api = consented
    gen = await _start(api)
    secret = "SECRET-ROW-3a9f"

    async def _boom(*_args: Any, **_kwargs: Any) -> None:
        raise psycopg.DataError(f"invalid input: {secret}")

    monkeypatch.setattr(health_router, "_import_csv_chunk", _boom)
    with caplog.at_level(logging.DEBUG):
        resp = await _chunk(api, gen, _csv_chunk([_cat_row(0)]))
    assert resp.status_code == 500
    assert resp.json()["error"]["code"] == "internal_error"
    assert secret not in resp.text
    assert secret not in caplog.text


@_requires_local_supabase
async def test_archive_files_budget_counts_incoming_bytes_and_stored_bytes_before_loading(
    consented: _TemplatesApi, monkeypatch: pytest.MonkeyPatch
) -> None:
    api = consented
    gen = await _start(api)
    assert (await _chunk(api, gen, _csv_chunk([_cat_row(0)]))).status_code == 200

    # Stored files are empty, but the chunk's own bytes exceed the work budget.
    monkeypatch.setattr(health_router, "_MAX_FILES_WORK_BYTES", 1000)
    big = await _chunk(api, gen, _files_chunk({"rec-0000.blob.json": {"a": "x" * 2000}}))
    assert big.status_code == 422
    assert big.json()["error"]["details"]["reason"] == "payload_too_large"
    monkeypatch.undo()

    assert (await _chunk(api, gen, _files_chunk({"rec-0000.blob.json": {"a": 1}}))).status_code == 200
    # The loaded-bytes check rejects before the stored files are selected.
    monkeypatch.setattr(health_router, "_MAX_FILES_LOADED_BYTES", 5)
    monkeypatch.setattr(health_router, "_SELECT_ARCHIVE_FILE_RECORDS_SQL", "SELECT broken(")
    loaded = await _chunk(api, gen, _files_chunk({"rec-0000.blob.json": {"a": 2}}))
    assert loaded.status_code == 422
    assert loaded.json()["error"]["details"]["reason"] == "payload_too_large"


def test_openapi_documents_archive_chunk_request_body() -> None:
    from api.main import create_app

    spec = create_app(cors_origins=[]).openapi()
    operation = spec["paths"][f"{_BASE}/{{generation}}/chunks"]["post"]
    body = operation["requestBody"]
    assert body["required"] is True
    schema = body["content"]["application/json"]["schema"]
    refs = {item["$ref"] for item in schema["oneOf"]}
    assert refs == {
        "#/components/schemas/HealthArchiveCsvChunkRequest",
        "#/components/schemas/HealthArchiveFilesChunkRequest",
    }
    assert "HealthArchiveFile" in spec["components"]["schemas"]
