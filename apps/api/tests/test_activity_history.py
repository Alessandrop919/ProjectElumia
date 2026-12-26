import json
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any, get_args
from uuid import UUID, uuid4

import httpx
import pytest
from conftest import ES256KeyPair, FakeClock, is_local_supabase_postgres_reachable
from fastapi.testclient import TestClient
from rls_helpers import (  # noqa: F401 - templates_api is a fixture
    _get_catalog_strength_exercise_id,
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
from api.schemas.workouts import SessionTypeFilter

_HISTORY_PATH = "/v1/activity-history"
_DETAIL_PATH = "/v1/external-activities/{}"
_CONSENT_PATH = "/v1/health/consent"
_PAYLOAD_MARKER = "payload-marker-must-not-leak"

_requires_local_supabase = pytest.mark.skipif(
    not is_local_supabase_postgres_reachable(),
    reason="Local Supabase PostgreSQL on 127.0.0.1:54322 is unreachable.",
)


def test_activity_history_endpoints_require_authentication_before_db_checkout(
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
        for path in (_HISTORY_PATH, _DETAIL_PATH.format(uuid4())):
            resp = client.get(path)
            assert resp.status_code == 401
            assert resp.json()["error"]["code"] == "unauthorized"
            bad = client.get(
                path,
                headers={"Authorization": f"{token_headers['Authorization']}x"},
            )
            assert bad.status_code == 401
    assert pool.checkout_count == 0


@pytest.mark.parametrize(
    "path",
    [
        f"{_HISTORY_PATH}?limit=0",
        f"{_HISTORY_PATH}?limit=101",
        f"{_HISTORY_PATH}?limit=abc",
        f"{_HISTORY_PATH}?offset=-1",
        f"{_HISTORY_PATH}?offset=9223372036854775808",
        f"{_HISTORY_PATH}?session_type=invalid",
        f"{_HISTORY_PATH}?session_type=external_activity",
        "/v1/external-activities/not-a-uuid",
    ],
)
def test_activity_history_rejects_invalid_params_with_422_before_any_query(
    path: str,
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
    with TestClient(test_app) as client:
        resp = client.get(path, headers=_auth_headers(es256_keypair, uuid4()))
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "validation_error"
    assert pool.last_conn is None or pool.last_conn.cursor_statements == []


def test_activity_history_openapi_operations_parameters_and_union() -> None:
    schema = app.openapi()
    paths = schema["paths"]
    common = {"401", "422", "500", "503"}

    detail = paths["/v1/external-activities/{record_id}"]["get"]
    assert detail["operationId"] == "getExternalActivity"
    assert set(detail["responses"]) == {"200", "404"} | common

    history = paths[_HISTORY_PATH]["get"]
    assert history["operationId"] == "listActivityHistory"
    assert set(history["responses"]) == {"200"} | common
    params = {param["name"]: param["schema"] for param in history["parameters"]}
    assert params["session_type"]["enum"] == list(get_args(SessionTypeFilter))
    assert params["session_type"]["default"] == "all"
    assert (params["limit"]["minimum"], params["limit"]["maximum"]) == (1, 100)
    assert params["limit"]["default"] == 20
    assert params["offset"]["minimum"] == 0
    assert params["offset"]["default"] == 0

    components = schema["components"]["schemas"]
    items = components["ActivityHistoryListResponse"]["properties"]["items"]["items"]
    assert items["discriminator"]["propertyName"] == "kind"
    assert set(items["discriminator"]["mapping"]) == {"workout", "external_activity"}
    assert "payload" not in components["ExternalActivityResponse"]["properties"]


async def _accept_consent(api: _TemplatesApi, user_index: int) -> None:
    resp = await api.client.put(
        _CONSENT_PATH, json={"version": 2}, headers=api.headers[user_index]
    )
    assert resp.status_code == 200


async def _seed_external_activity(
    api: _TemplatesApi,
    user_index: int,
    start_at: datetime,
    *,
    record_id: UUID | None = None,
    activity_type: str = "running",
    source_type_code: int = 1002,
    metrics: tuple[Any, ...] = (None, None, None, None, None, None),
) -> UUID:
    """Insert an archive row and its projection as the owner (consent required).

    `metrics` is (duration_seconds, distance_km, calories_kcal, heart_rate_avg,
    heart_rate_min, heart_rate_max).
    """
    user_id = api.users[user_index]
    record_id = record_id or uuid4()
    end_at = start_at + timedelta(minutes=30)
    payload = json.dumps({"row": {"datauuid": _PAYLOAD_MARKER}, "format_version": "1"})
    async with api.pool.connection() as conn, conn.transaction():
        await _set_rls_context(conn, user_id)
        await conn.execute(
            "INSERT INTO app.health_records "
            "(id, user_id, source, channel, data_type, source_record_id, "
            "start_at, end_at, utc_offset_minutes, payload) "
            "VALUES (%s, %s, 'samsung_health', 'export', "
            "'com.samsung.shealth.exercise', %s, %s, %s, 60, %s)",
            (record_id, user_id, record_id.hex, start_at, end_at, payload),
        )
        await conn.execute(
            "INSERT INTO app.external_activities "
            "(record_id, user_id, channel, activity_type, source_type_code, "
            "start_at, end_at, utc_offset_minutes, duration_seconds, distance_km, "
            "calories_kcal, heart_rate_avg, heart_rate_min, heart_rate_max) "
            "VALUES (%s, %s, 'export', %s, %s, %s, %s, 60, %s, %s, %s, %s, %s, %s)",
            (
                record_id,
                user_id,
                activity_type,
                source_type_code,
                start_at,
                end_at,
                *metrics,
            ),
        )
    return record_id


async def _log_session(
    api: _TemplatesApi,
    performed_at: datetime | None,
    exercise_ids: dict[str, UUID],
    modalities: tuple[str, ...] = ("strength",),
    *,
    user_index: int = 0,
) -> UUID:
    sets: list[dict[str, Any]] = []
    for entry_order, modality in enumerate(modalities):
        if modality == "strength":
            sets.append(
                {
                    "exercise_id": str(exercise_ids["strength"]),
                    "entry_order": entry_order,
                    "set_number": 1,
                    "reps": 5,
                    "weight_kg": 60.0,
                }
            )
        else:
            sets.append(
                {
                    "exercise_id": str(exercise_ids["cardio"]),
                    "entry_order": entry_order,
                    "set_number": 1,
                    "duration_seconds": 600,
                    "distance_km": 2.5,
                }
            )
    body: dict[str, Any] = {"title": f"Session {'+'.join(modalities)}", "sets": sets}
    if performed_at is not None:
        body["performed_at"] = performed_at.isoformat()
    resp = await api.client.post(
        "/v1/workouts", headers=api.headers[user_index], json=body
    )
    assert resp.status_code == 201
    return UUID(resp.json()["id"])


async def _exercise_ids(api: _TemplatesApi) -> dict[str, UUID]:
    cur = await api.admin_conn.execute(
        "SELECT id FROM app.exercises WHERE slug = 'outdoor-run'"
    )
    row = await cur.fetchone()
    assert row is not None
    return {
        "strength": await _get_catalog_strength_exercise_id(api.admin_conn),
        "cardio": row[0],
    }


async def _history(
    api: _TemplatesApi, user_index: int = 0, **params: Any
) -> dict[str, Any]:
    resp = await api.client.get(
        _HISTORY_PATH, headers=api.headers[user_index], params=params
    )
    assert resp.status_code == 200
    return resp.json()


def _item_id(item: dict[str, Any]) -> str:
    if item["kind"] == "workout":
        return item["workout"]["id"]
    return item["external_activity"]["record_id"]


@_requires_local_supabase
async def test_activity_history_merges_kinds_orders_pages_and_filters(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    exercise_ids = await _exercise_ids(api)

    # Empty history for a user with no data.
    assert await _history(api) == {
        "items": [],
        "total": 0,
        "limit": 20,
        "offset": 0,
        "has_more": False,
    }

    await _accept_consent(api, 0)
    await _accept_consent(api, 1)
    base = datetime(2026, 12, 1, 8, 0, tzinfo=UTC)
    tie = base + timedelta(days=3)

    expected: list[tuple[datetime, UUID, str]] = []
    for offset_days, modalities in (
        (0, ("strength",)),
        (1, ("cardio",)),
        (2, ("strength", "cardio")),
    ):
        when = base + timedelta(days=offset_days, hours=1)
        sid = await _log_session(api, when, exercise_ids, modalities)
        expected.append((when, sid, "workout"))
    # A workout and two External Activities share one timestamp: `id DESC` breaks the tie.
    expected.append((tie, await _log_session(api, tie, exercise_ids), "workout"))
    for _ in range(2):
        rid = await _seed_external_activity(api, 0, tie)
        expected.append((tie, rid, "external_activity"))
    for offset_days in (-1, 1):
        when = base + timedelta(days=offset_days)
        rid = await _seed_external_activity(api, 0, when)
        expected.append((when, rid, "external_activity"))

    # Another user's data never appears in the owner's history.
    other_session = await _log_session(api, tie, exercise_ids, user_index=1)
    other_record = await _seed_external_activity(api, 1, tie)

    expected.sort(key=lambda entry: (entry[0], entry[1]), reverse=True)
    expected_ids = [str(entry[1]) for entry in expected]
    total = len(expected)

    full = await _history(api, limit=100)
    assert full["total"] == total
    assert full["has_more"] is False
    assert [_item_id(item) for item in full["items"]] == expected_ids
    assert [item["kind"] for item in full["items"]] == [e[2] for e in expected]
    assert str(other_session) not in expected_ids
    assert str(other_record) not in expected_ids

    # Workout items are the exact `listWorkouts` cards.
    workouts = await api.client.get(
        "/v1/workouts", headers=api.headers[0], params={"limit": 100}
    )
    cards = {card["id"]: card for card in workouts.json()["items"]}
    for item in full["items"]:
        if item["kind"] == "workout":
            assert item == {"kind": "workout", "workout": cards[item["workout"]["id"]]}
        else:
            assert set(item) == {"kind", "external_activity"}

    # Paging walks the same order with no gaps or repeats.
    walked: list[str] = []
    for page_offset in range(0, total, 2):
        page = await _history(api, limit=2, offset=page_offset)
        assert page["total"] == total
        assert page["limit"] == 2
        assert page["offset"] == page_offset
        assert page["has_more"] is (page_offset + 2 < total)
        walked.extend(_item_id(item) for item in page["items"])
    assert walked == expected_ids

    last = await _history(api, limit=1, offset=total - 1)
    assert [_item_id(item) for item in last["items"]] == expected_ids[-1:]
    assert last["has_more"] is False
    before_last = await _history(api, limit=1, offset=total - 2)
    assert before_last["has_more"] is True
    for beyond in (total, total + 5, 9_223_372_036_854_775_807):
        page = await _history(api, offset=beyond)
        assert page["items"] == []
        assert page["total"] == total
        assert page["has_more"] is False

    # Non-`all` filters return Elumia sessions only.
    by_type = {
        session_type: [
            _item_id(item)
            for item in (await _history(api, session_type=session_type))["items"]
        ]
        for session_type in ("strength", "cardio", "hybrid")
    }
    workout_ids = [e for e in expected if e[2] == "workout"]
    assert by_type == {
        "strength": [str(workout_ids[0][1]), str(workout_ids[3][1])],
        "cardio": [str(workout_ids[2][1])],
        "hybrid": [str(workout_ids[1][1])],
    }
    strength_page = await _history(api, session_type="strength", limit=1)
    assert strength_page["total"] == 2
    assert strength_page["has_more"] is True
    assert all(
        item["kind"] == "workout"
        for item in (await _history(api, session_type="strength"))["items"]
    )

    other = await _history(api, 1)
    assert other["total"] == 2
    assert {_item_id(item) for item in other["items"]} == {
        str(other_session),
        str(other_record),
    }


@_requires_local_supabase
async def test_get_external_activity_returns_projection_without_payload_and_404s(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    await _accept_consent(api, 0)
    start_at = datetime(2026, 12, 2, 7, 30, tzinfo=UTC)
    full_id = await _seed_external_activity(
        api,
        0,
        start_at,
        activity_type="cycling",
        source_type_code=11007,
        metrics=(1800, "12.345", "310.5", 142, 95, 171),
    )
    sparse_id = await _seed_external_activity(
        api, 0, start_at, activity_type="other", source_type_code=0
    )

    resp = await api.client.get(_DETAIL_PATH.format(full_id), headers=api.headers[0])
    assert resp.status_code == 200
    assert resp.json() == {
        "record_id": str(full_id),
        "source": "samsung_health",
        "channel": "export",
        "activity_type": "cycling",
        "source_type_code": 11007,
        "start_at": "2026-12-02T07:30:00Z",
        "end_at": "2026-12-02T08:00:00Z",
        "utc_offset_minutes": 60,
        "duration_seconds": 1800,
        "distance_km": 12.345,
        "calories_kcal": 310.5,
        "heart_rate_avg": 142,
        "heart_rate_min": 95,
        "heart_rate_max": 171,
    }
    assert _PAYLOAD_MARKER not in resp.text

    sparse = await api.client.get(
        _DETAIL_PATH.format(sparse_id), headers=api.headers[0]
    )
    assert sparse.status_code == 200
    body = sparse.json()
    assert body["activity_type"] == "other"
    for field in (
        "duration_seconds",
        "distance_km",
        "calories_kcal",
        "heart_rate_avg",
        "heart_rate_min",
        "heart_rate_max",
    ):
        assert body[field] is None

    # The history item carries the same projection, also without the payload.
    history = await api.client.get(_HISTORY_PATH, headers=api.headers[0])
    assert _PAYLOAD_MARKER not in history.text
    history_items = {
        _item_id(item): item["external_activity"] for item in history.json()["items"]
    }
    assert history_items[str(full_id)] == resp.json()

    # Another user's record and a missing record are indistinguishable (AC-15).
    for record_id, headers in (
        (full_id, api.headers[1]),
        (uuid4(), api.headers[0]),
    ):
        missing = await api.client.get(_DETAIL_PATH.format(record_id), headers=headers)
        assert missing.status_code == 404
        assert missing.json()["error"]["code"] == "not_found"
        assert _PAYLOAD_MARKER not in missing.text


@_requires_local_supabase
async def test_summary_streak_and_records_ignore_external_activities(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    exercise_ids = await _exercise_ids(api)
    now = datetime.now(UTC)
    await _log_session(api, now - timedelta(minutes=10), exercise_ids)
    await _log_session(
        api, now - timedelta(minutes=5), exercise_ids, ("strength", "cardio")
    )

    async def _snapshot() -> tuple[Any, Any]:
        summary = await api.client.get("/v1/workouts/summary", headers=api.headers[0])
        workouts = await api.client.get("/v1/workouts", headers=api.headers[0])
        assert summary.status_code == 200
        assert workouts.status_code == 200
        return summary.json(), workouts.json()

    before = await _snapshot()
    await _accept_consent(api, 0)
    # Imported activities this week, last week, and two weeks ago would extend the
    # streak and the weekly count if they were counted.
    for weeks_ago in (0, 1, 2):
        await _seed_external_activity(
            api,
            0,
            now - timedelta(weeks=weeks_ago, minutes=1),
            activity_type="strength_training",
            source_type_code=15002,
            metrics=(3600, "20.000", "500.0", 120, 80, 160),
        )
    assert await _snapshot() == before
    assert (await _history(api))["total"] == 5
