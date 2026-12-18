from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest
from conftest import ES256KeyPair, FakeClock, is_local_supabase_postgres_reachable
from fastapi.testclient import TestClient
from test_rls_integration import (  # noqa: F401 - templates_api is a fixture
    _HEALTH_END_AT,
    _HEALTH_START_AT,
    _INSERT_EXTERNAL_ACTIVITY,
    _INSERT_HEALTH_IMPORT,
    _INSERT_HEALTH_RECORD,
    _get_catalog_strength_exercise_id,
    _health_record_params,
    _log_strength_session,
    _set_rls_context,
    _TemplatesApi,
    templates_api,
)
from test_workouts import (
    _auth_headers,
    _build_test_app,
    _FakeWorkoutsPool,
    _make_jwks_client,
)

from api.main import app

_STATUS_PATH = "/v1/health/integrations/samsung-health"
_CONSENT_PATH = "/v1/health/consent"
_DATA_PATH = "/v1/health/data"

_requires_local_supabase = pytest.mark.skipif(
    not is_local_supabase_postgres_reachable(),
    reason="Local Supabase PostgreSQL on 127.0.0.1:54322 is unreachable.",
)


def test_health_endpoints_require_authentication_before_db_checkout(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    pool = _FakeWorkoutsPool()
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock), db_pool=pool
    )
    token_headers = _auth_headers(es256_keypair, uuid4())
    with TestClient(test_app) as client:
        for method, path in (
            ("GET", _STATUS_PATH),
            ("PUT", _CONSENT_PATH),
            ("DELETE", _DATA_PATH),
        ):
            resp = client.request(method, path)
            assert resp.status_code == 401
            assert resp.json()["error"]["code"] == "unauthorized"
            bad = client.request(
                method,
                path,
                headers={"Authorization": f"{token_headers['Authorization']}x"},
            )
            assert bad.status_code == 401
    assert pool.checkout_count == 0


def test_health_openapi_operations_and_documented_errors() -> None:
    paths = app.openapi()["paths"]
    common = {"401", "422", "500", "503"}
    for path, method, operation_id, success in (
        (_STATUS_PATH, "get", "getSamsungHealthIntegration", "200"),
        (_CONSENT_PATH, "put", "acceptHealthConsent", "200"),
        (_DATA_PATH, "delete", "deleteHealthData", "204"),
    ):
        operation = paths[path][method]
        assert operation["operationId"] == operation_id
        assert set(operation["responses"]) == {success} | common
        assert "requestBody" not in operation


async def _seed_archive(
    api: _TemplatesApi, user_id: UUID, *, projected: int, unprojected: int
) -> None:
    """Insert archive rows (some with a projection) and an import row as the owner."""
    async with api.pool.connection() as conn, conn.transaction():
        await _set_rls_context(conn, user_id)
        for index in range(projected + unprojected):
            record_id = uuid4()
            await conn.execute(
                _INSERT_HEALTH_RECORD, _health_record_params(record_id, user_id)
            )
            if index < projected:
                await conn.execute(
                    _INSERT_EXTERNAL_ACTIVITY,
                    (record_id, user_id, "export", _HEALTH_START_AT, _HEALTH_END_AT),
                )
        await conn.execute(_INSERT_HEALTH_IMPORT, (user_id, "export"))


async def _count_rows(api: _TemplatesApi, user_id: UUID) -> dict[str, int]:
    counts: dict[str, int] = {}
    for table_name in (
        "app.health_data_consents",
        "app.health_records",
        "app.external_activities",
        "app.health_data_imports",
        "app.workout_sessions",
    ):
        cur = await api.admin_conn.execute(
            f"SELECT COUNT(*) FROM {table_name} WHERE user_id = %s", (user_id,)
        )
        row = await cur.fetchone()
        assert row is not None
        counts[table_name] = row[0]
    return counts


async def _status(api: _TemplatesApi, user_index: int) -> dict[str, Any]:
    resp = await api.client.get(_STATUS_PATH, headers=api.headers[user_index])
    assert resp.status_code == 200
    return resp.json()


@_requires_local_supabase
async def test_health_consent_is_idempotent_and_status_reflects_each_stage(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    assert await _status(api, 0) == {
        "consented_at": None,
        "last_import_at": None,
        "external_activity_count": 0,
        "archived_record_count": 0,
    }

    first = await api.client.put(_CONSENT_PATH, headers=api.headers[0])
    assert first.status_code == 200
    consented_at = first.json()["consented_at"]
    assert datetime.fromisoformat(consented_at).tzinfo is not None
    second = await api.client.put(_CONSENT_PATH, headers=api.headers[0])
    assert second.status_code == 200
    assert second.json() == {"consented_at": consented_at}

    assert await _status(api, 0) == {
        "consented_at": consented_at,
        "last_import_at": None,
        "external_activity_count": 0,
        "archived_record_count": 0,
    }
    # Consent is per user.
    assert (await _status(api, 1))["consented_at"] is None

    await _seed_archive(api, api.users[0], projected=2, unprojected=1)
    imported = await _status(api, 0)
    assert imported["consented_at"] == consented_at
    assert imported["last_import_at"] is not None
    # Only projected records are External Activities.
    assert imported["external_activity_count"] == 2


@_requires_local_supabase
async def test_delete_health_data_keeps_consent_workouts_and_other_users_data(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    owner, other = api.users
    consents = []
    for headers in api.headers:
        resp = await api.client.put(_CONSENT_PATH, headers=headers)
        assert resp.status_code == 200
        consents.append(resp.json()["consented_at"])
    await _seed_archive(api, owner, projected=2, unprojected=1)
    await _seed_archive(api, other, projected=1, unprojected=0)
    exercise_id = await _get_catalog_strength_exercise_id(api.admin_conn)
    await _log_strength_session(
        api, datetime(2026, 12, 2, 9, 0, tzinfo=UTC), [(exercise_id, 0, 1, 60.0)]
    )

    other_before = await _count_rows(api, other)
    assert other_before == {
        "app.health_data_consents": 1,
        "app.health_records": 1,
        "app.external_activities": 1,
        "app.health_data_imports": 1,
        "app.workout_sessions": 0,
    }
    assert (await _status(api, 1))["external_activity_count"] == 1

    deleted = await api.client.delete(_DATA_PATH, headers=api.headers[0])
    assert deleted.status_code == 204
    assert deleted.content == b""

    assert await _count_rows(api, owner) == {
        "app.health_data_consents": 1,
        "app.health_records": 0,
        "app.external_activities": 0,
        "app.health_data_imports": 0,
        "app.workout_sessions": 1,
    }
    assert await _status(api, 0) == {
        "consented_at": consents[0],
        "last_import_at": None,
        "external_activity_count": 0,
        "archived_record_count": 0,
    }
    assert await _count_rows(api, other) == other_before
    other_status = await _status(api, 1)
    assert other_status["consented_at"] == consents[1]
    assert other_status["external_activity_count"] == 1

    # Deleting again with nothing stored still succeeds.
    again = await api.client.delete(_DATA_PATH, headers=api.headers[0])
    assert again.status_code == 204
    assert (await _count_rows(api, owner))["app.health_data_consents"] == 1
