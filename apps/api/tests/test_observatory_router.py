import json
import logging
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest
from conftest import ES256KeyPair, FakeClock, is_local_supabase_postgres_reachable
from fastapi.testclient import TestClient
from rls_helpers import (  # noqa: F401 - templates_api is a fixture
    _TemplatesApi,
    templates_api,
)
from test_activity_history import _exercise_ids
from test_workouts import _build_test_app, _FakeWorkoutsPool, _make_jwks_client

from api.main import app
from api.routers import observatory, workouts

_PATH = "/v1/observatory/weekly-briefing"
# Wednesday; the current ISO week starts on 2026-12-14.
_NOW = datetime(2026, 12, 16, 12, 0, tzinfo=UTC)
_MONDAY = date(2026, 12, 14)

_requires_local_supabase = pytest.mark.skipif(
    not is_local_supabase_postgres_reachable(),
    reason="Local Supabase PostgreSQL on 127.0.0.1:54322 is unreachable.",
)


@pytest.fixture(autouse=True)
def pinned_now(monkeypatch: pytest.MonkeyPatch) -> None:
    _pin(monkeypatch, _NOW)


def _pin(monkeypatch: pytest.MonkeyPatch, now: datetime) -> None:
    monkeypatch.setattr(observatory, "_utc_now", lambda: now)
    monkeypatch.setattr(workouts, "_utc_now", lambda: now)


async def _set_profile(
    api: _TemplatesApi, tz: str = "UTC", workout_target: int = 4
) -> None:
    resp = await api.client.put(
        "/v1/me/profile",
        headers=api.headers[0],
        json={
            "display_name": "Observer",
            "timezone": tz,
            "weekly_workout_target": workout_target,
        },
    )
    assert resp.status_code == 200, resp.text


async def _add_session(
    api: _TemplatesApi, performed_at: str, *, title: str = "Session", user: int = 0
) -> str:
    """Insert directly: the API rejects future sessions, the table does not."""
    cur = await api.admin_conn.execute(
        "INSERT INTO app.workout_sessions "
        "(user_id, title, performed_at, duration_seconds) "
        "VALUES (%s, %s, %s, 1800) RETURNING id",
        (api.users[user], title, performed_at),
    )
    row = await cur.fetchone()
    assert row is not None
    return str(row[0])


async def _add_set(
    api: _TemplatesApi,
    session_id: str,
    exercise_id: UUID,
    order: int,
    *,
    strength: tuple[int, str] | None = None,
    cardio: tuple[int, str] | None = None,
) -> None:
    await api.admin_conn.execute(
        "INSERT INTO app.workout_sets (session_id, user_id, exercise_id, entry_order, "
        "set_number, modality, reps, weight_kg, duration_seconds, distance_km) "
        "VALUES (%s, %s, %s, %s, 1, %s, %s, %s, %s, %s)",
        (
            session_id,
            api.users[0],
            exercise_id,
            order,
            "strength" if strength else "cardio",
            *(strength or (None, None)),
            *(cardio or (None, None)),
        ),
    )


async def _set_nutrition_targets(api: _TemplatesApi) -> None:
    resp = await api.client.put(
        "/v1/nutrition/targets",
        headers=api.headers[0],
        json={"calories_kcal": 2000, "protein_g": 150, "carbs_g": 200, "fat_g": 60},
    )
    assert resp.status_code == 200, resp.text


async def _add_entry(
    api: _TemplatesApi, day: str, quantity_g: str, *, user: int = 0
) -> None:
    """Per 100 g: 200 kcal, 15 g protein, 20 g carbs, 5 g fat."""
    await api.admin_conn.execute(
        "INSERT INTO app.nutrition_diary_entries "
        "(user_id, entry_date, meal_slot, source_type, food_name, calories_kcal_100g, "
        "protein_g_100g, carbs_g_100g, fat_g_100g, quantity_g) "
        "VALUES (%s, %s, 'lunch', 'custom', 'Food', 200, 15, 20, 5, %s)",
        (api.users[user], day, quantity_g),
    )


async def _add_record(
    api: _TemplatesApi,
    category: str,
    start_at: str,
    end_at: str | None = None,
    offset: int | None = 0,
    *,
    row: dict[str, Any] | None = None,
    user: int = 0,
) -> UUID:
    record_id = uuid4()
    await api.admin_conn.execute(
        "INSERT INTO app.health_records (id, user_id, source, channel, data_type, "
        "source_record_id, start_at, end_at, utc_offset_minutes, payload) "
        "VALUES (%s, %s, 'samsung_health', 'export', %s, %s, %s, %s, %s, %s)",
        (
            record_id,
            api.users[user],
            f"com.samsung.{category}",
            record_id.hex,
            start_at,
            end_at,
            offset,
            json.dumps({"row": row or {}}),
        ),
    )
    return record_id


async def _add_steps(
    api: _TemplatesApi, day: str, count: object, *, user: int = 0
) -> None:
    await _add_record(
        api,
        "shealth.step_daily_trend",
        f"{day}T00:00Z",
        offset=None,
        row={"count": count},
        user=user,
    )


async def _add_activity(
    api: _TemplatesApi, start_at: str, offset: int = 0, *, user: int = 0
) -> str:
    record_id = await _add_record(
        api, "shealth.exercise", start_at, start_at, offset, user=user
    )
    await api.admin_conn.execute(
        "INSERT INTO app.external_activities (record_id, user_id, channel, "
        "activity_type, source_type_code, start_at, end_at, utc_offset_minutes, "
        "duration_seconds) VALUES (%s, %s, 'export', 'running', 1002, %s, %s, %s, 900)",
        (record_id, api.users[user], start_at, start_at, offset),
    )
    return str(record_id)


async def _briefing(
    api: _TemplatesApi, week_start: date | None = None
) -> dict[str, Any]:
    params = {"week_start": str(week_start)} if week_start else {}
    resp = await api.client.get(_PATH, headers=api.headers[0], params=params)
    assert resp.status_code == 200, resp.text
    return resp.json()


def _workout_ids(body: dict[str, Any]) -> dict[str, list[str]]:
    return {
        day["date"]: [w["id"] for w in day["workouts"]]
        for day in body["days"]
        if day["workouts"]
    }


def test_briefing_requires_authentication_before_db_checkout(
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
        for headers in ({}, {"Authorization": "Bearer invalid"}):
            resp = client.get(_PATH, headers=headers)
            assert resp.status_code == 401
            assert resp.json()["error"]["code"] == "unauthorized"
    assert pool.checkout_count == 0


def test_briefing_openapi_operation() -> None:
    operation = app.openapi()["paths"][_PATH]["get"]
    assert operation["operationId"] == "getWeeklyObservatoryBriefing"
    assert set(operation["responses"]) == {"200", "401", "422", "500", "503"}
    (param,) = operation["parameters"]
    assert (param["name"], param["required"]) == ("week_start", False)


@_requires_local_supabase
@pytest.mark.parametrize(
    "week_start",
    [
        "2026-12-15",
        "2026-12-20",
        "2026-12-21",
        "1999-12-27",
        "2000-01-04",
        "0001-01-01",
        "9999-12-27",
        "x",
        "",
    ],
)
async def test_briefing_rejects_invalid_week_start(
    templates_api: _TemplatesApi,  # noqa: F811
    week_start: str,
) -> None:
    api = templates_api
    resp = await api.client.get(
        _PATH, headers=api.headers[0], params={"week_start": week_start}
    )
    assert resp.status_code == 422
    error = resp.json()["error"]
    assert error["code"] == "validation_error"
    assert error["details"][0]["loc"] == ["query", "week_start"]


@_requires_local_supabase
async def test_briefing_without_profile_or_data_uses_defaults(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api  # seeded users have no profile row
    body = await _briefing(api)

    days = body.pop("days")
    signal = {"score": None, "effective_weight_pct": 0.0, "days_count": 0}
    assert body == {
        "timezone": "UTC",
        "week_start_date": "2026-12-14",
        "week_end_date": "2026-12-20",
        "is_current_week": True,
        "alignment_score": None,
        "previous_week_alignment_score": None,
        "delta_vs_previous_week": None,
        "training": {
            "score": None,
            "effective_weight_pct": 0.0,
            "sessions_count": 0,
            "weekly_workout_target": 4,
            "total_volume_kg": 0.0,
            "total_distance_km": 0.0,
            "pr_count": 0,
        },
        "nutrition": {
            "score": None,
            "effective_weight_pct": 0.0,
            "targets_configured": False,
            "logged_days": 0,
            "elapsed_days": 2,
            "avg_calories_kcal": None,
            "avg_protein_g": None,
            "target_calories_kcal": None,
            "target_protein_g": None,
        },
        "recovery": {
            "score": None,
            "effective_weight_pct": 0.0,
            "sleep": signal | {"avg_minutes": None},
            "hrv": signal | {"avg_ms": None, "baseline_ms": None},
            "steps": signal | {"avg_steps": None, "daily_step_target": 8000},
        },
    }
    assert [day["date"] for day in days] == [
        str(_MONDAY + timedelta(days=offset)) for offset in range(7)
    ]
    assert [day["status"] for day in days] == (
        ["completed"] * 2 + ["in_progress"] + ["future"] * 4
    )
    assert days[6] == {
        "date": "2026-12-20",
        "status": "future",
        "alignment_score": None,
        "training_score": None,
        "nutrition_score": None,
        "recovery_score": None,
        "workouts": [],
        "external_activities": [],
        "nutrition": {
            "entry_count": 0,
            "consumed": {
                "calories_kcal": 0.0,
                "protein_g": 0.0,
                "carbs_g": 0.0,
                "fat_g": 0.0,
            },
        },
        "recovery": {
            "sleep_minutes": None,
            "hrv_ms": None,
            "steps": None,
            "steps_counted": True,
        },
    }
    past = await _briefing(api, date(2000, 1, 3))
    assert past["is_current_week"] is False
    assert {day["status"] for day in past["days"]} == {"completed"}


@_requires_local_supabase
async def test_briefing_training_totals_and_days_ignore_future_sessions(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    exercises = await _exercise_ids(api)
    lift, run = exercises["strength"], exercises["cardio"]
    monday = await _add_session(api, "2026-12-14T10:00Z", title="Push")
    await _add_set(api, monday, lift, 0, strength=(3, "0.1"))
    await _add_set(api, monday, run, 1, cardio=(600, "2.5"))
    # Later today still counts; tomorrow does not, not even its record.
    today = await _add_session(api, "2026-12-16T23:59Z", title="Pull")
    await _add_set(api, today, lift, 0, strength=(3, "0.2"))
    future = await _add_session(api, "2026-12-17T00:00Z", title="Future")
    await _add_set(api, future, run, 0, cardio=(600, "9"))
    await _add_session(api, "2026-12-14T11:00Z", user=1)

    body = await _briefing(api)

    assert body["training"] == {
        "score": 50,
        "effective_weight_pct": 100.0,
        "sessions_count": 2,
        "weekly_workout_target": 4,
        "total_volume_kg": 0.9,
        "total_distance_km": 2.5,
        "pr_count": 1,
    }
    assert body["alignment_score"] == 50
    assert _workout_ids(body) == {"2026-12-14": [monday], "2026-12-16": [today]}
    assert body["days"][0]["workouts"][0] == {
        "id": monday,
        "title": "Push",
        "duration_seconds": 1800,
        "modalities": ["strength", "cardio"],
        "pr_count": 0,
    }
    assert [day["training_score"] for day in body["days"]] == (
        [100, None, 100] + [None] * 4
    )
    assert [day["alignment_score"] for day in body["days"]] == (
        [100, None, 100] + [None] * 4
    )


@_requires_local_supabase
async def test_briefing_previous_score_change_and_changed_target(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    # Weeks of 2026-11-30, 12-07, and 12-14 hold 2, 3, and 1 sessions.
    for day in ("11-30", "12-06", "12-07", "12-08", "12-13", "12-14"):
        await _add_session(api, f"2026-{day}T12:00Z")

    async def figures(week_start: date) -> tuple[int | None, ...]:
        body = await _briefing(api, week_start)
        return (
            body["alignment_score"],
            body["previous_week_alignment_score"],
            body["delta_vs_previous_week"],
        )

    await _set_profile(api)
    assert await figures(date(2026, 11, 23)) == (None, None, None)
    assert await figures(date(2026, 11, 30)) == (50, None, None)
    assert await figures(date(2026, 12, 7)) == (75, 50, 25)
    assert await figures(_MONDAY) == (25, 75, -50)

    await _set_profile(api, workout_target=2)
    assert await figures(_MONDAY) == (50, 100, -50)
    assert (await _briefing(api))["training"]["weekly_workout_target"] == 2


@_requires_local_supabase
@pytest.mark.parametrize(
    ("tz", "monday", "first", "end"),
    [
        # UTC-8.
        ("America/Los_Angeles", date(2026, 12, 7), "12-07T08:00", "12-14T08:00"),
        # UTC+14.
        ("Pacific/Kiritimati", date(2026, 12, 7), "12-06T10:00", "12-13T10:00"),
        # Daylight saving ends on Sunday 2026-11-01: UTC-7, then UTC-8.
        ("America/Los_Angeles", date(2026, 10, 26), "10-26T07:00", "11-02T08:00"),
        # Daylight saving starts on Sunday 2026-03-29: UTC+1, then UTC+2.
        ("Europe/Rome", date(2026, 3, 23), "03-22T23:00", "03-29T22:00"),
    ],
)
async def test_briefing_week_limits_follow_the_profile_timezone(
    templates_api: _TemplatesApi,  # noqa: F811
    tz: str,
    monday: date,
    first: str,
    end: str,
) -> None:
    api = templates_api
    await _set_profile(api, tz)
    start_at = datetime.fromisoformat(f"2026-{first}+00:00")
    end_at = datetime.fromisoformat(f"2026-{end}+00:00")
    minute = timedelta(minutes=1)
    await _add_session(api, (start_at - minute).isoformat())
    first_id = await _add_session(api, start_at.isoformat())
    last_id = await _add_session(api, (end_at - minute).isoformat())
    next_id = await _add_session(api, end_at.isoformat())

    body = await _briefing(api, monday)

    assert body["timezone"] == tz
    assert _workout_ids(body) == {
        str(monday): [first_id],
        str(monday + timedelta(days=6)): [last_id],
    }
    assert body["training"]["sessions_count"] == 2
    assert body["previous_week_alignment_score"] == 25

    summary_resp = await api.client.get(
        "/v1/workouts/summary",
        headers=api.headers[0],
        params={"week_start": str(monday)},
    )
    assert summary_resp.status_code == 200, summary_resp.text
    summary = summary_resp.json()
    assert summary["timezone"] == tz
    assert summary["week_start_date"] == str(monday)
    assert summary["week_end_date"] == str(monday + timedelta(days=6))
    assert summary["sessions_count"] == 2
    assert summary["weekly_streak_weeks"] == 2
    assert summary["last_session"]["id"] == next_id


@_requires_local_supabase
async def test_briefing_today_and_default_week_follow_the_profile_timezone(
    templates_api: _TemplatesApi,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    api = templates_api
    # Sunday evening in UTC is already Monday in Kiritimati.
    _pin(monkeypatch, datetime(2026, 12, 13, 20, 0, tzinfo=UTC))
    for tz, week_start, today_index in (
        ("America/Los_Angeles", "2026-12-07", 6),
        ("Pacific/Kiritimati", "2026-12-14", 0),
    ):
        await _set_profile(api, tz)
        body = await _briefing(api)
        assert body["week_start_date"] == week_start
        assert body["is_current_week"] is True
        assert body["days"][today_index]["status"] == "in_progress"


@_requires_local_supabase
async def test_briefing_nutrition_scores_both_weeks_and_skips_unreached_today(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    await _set_nutrition_targets(api)
    await _add_entry(api, "2026-12-06", "1000")  # before both weeks
    await _add_entry(api, "2026-12-13", "1000")
    await _add_entry(api, "2026-12-14", "400")
    await _add_entry(api, "2026-12-14", "600")
    await _add_entry(api, "2026-12-14", "1000", user=1)
    await _add_entry(api, "2026-12-15", "500")
    await _add_entry(api, "2026-12-16", "890")  # today, below 90% of the targets
    await _add_entry(api, "2026-12-18", "1000")  # future

    body = await _briefing(api)

    assert body["nutrition"] == {
        "score": 69,
        "effective_weight_pct": 100.0,
        "targets_configured": True,
        "logged_days": 2,
        "elapsed_days": 2,
        "avg_calories_kcal": 1500.0,
        "avg_protein_g": 112.5,
        "target_calories_kcal": 2000,
        "target_protein_g": 150.0,
    }
    assert body["alignment_score"] == 69
    assert body["previous_week_alignment_score"] == 83
    assert body["delta_vs_previous_week"] == -14
    assert body["days"][0]["nutrition"] == {
        "entry_count": 2,
        "consumed": {
            "calories_kcal": 2000.0,
            "protein_g": 150.0,
            "carbs_g": 200.0,
            "fat_g": 50.0,
        },
    }
    assert [d["nutrition"]["consumed"]["calories_kcal"] for d in body["days"]] == (
        [2000.0, 1000.0, 1780.0, 0.0, 2000.0, 0.0, 0.0]
    )
    assert [d["nutrition_score"] for d in body["days"]] == [100, 22] + [None] * 5
    assert [d["alignment_score"] for d in body["days"]] == [100, 22] + [None] * 5


@_requires_local_supabase
async def test_briefing_nutrition_uses_displayed_totals_and_rounds_averages_half_up(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    await _set_nutrition_targets(api)
    await _add_entry(api, "2026-12-14", "900.05")
    # 1799.96 kcal and 134.997 g are shown as 1800.0 and 135.0: exactly 90%.
    await _add_entry(api, "2026-12-16", "899.98")

    body = await _briefing(api)

    today = body["days"][2]
    assert today["nutrition"]["consumed"]["calories_kcal"] == 1800.0
    assert today["nutrition"]["consumed"]["protein_g"] == 135.0
    assert today["nutrition_score"] == 100
    nutrition = body["nutrition"]
    assert (nutrition["logged_days"], nutrition["elapsed_days"]) == (2, 3)
    assert nutrition["score"] == 93
    assert nutrition["avg_calories_kcal"] == 1800.1  # mean of 1800.1 and 1800.0
    assert nutrition["avg_protein_g"] == 135.0


@_requires_local_supabase
async def test_briefing_nutrition_without_targets_returns_totals_without_score(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    await _add_entry(api, "2026-12-14", "1000")
    await _add_entry(api, "2026-12-16", "1000")  # today never counts without targets

    body = await _briefing(api)

    assert body["nutrition"] == {
        "score": None,
        "effective_weight_pct": 0.0,
        "targets_configured": False,
        "logged_days": 1,
        "elapsed_days": 2,
        "avg_calories_kcal": 2000.0,
        "avg_protein_g": 150.0,
        "target_calories_kcal": None,
        "target_protein_g": None,
    }
    assert body["alignment_score"] is None
    assert [d["nutrition"]["entry_count"] for d in body["days"]] == (
        [1, 0, 1, 0, 0, 0, 0]
    )
    assert {d["nutrition_score"] for d in body["days"]} == {None}


@_requires_local_supabase
@pytest.mark.parametrize(
    ("performed_at", "monday", "training", "alignment"),
    [
        # Nutrition is 90 for the current week and 83 for the previous one.
        pytest.param("2026-11-20T12:00Z", _MONDAY, 0, 42, id="earlier"),
        pytest.param("2026-12-08T12:00Z", _MONDAY, 0, 42, id="previous-week"),
        pytest.param(
            "2026-12-14T12:00Z", date(2026, 12, 7), None, 83, id="first-in-later-week"
        ),
        pytest.param("2026-12-17T12:00Z", _MONDAY, None, 90, id="only-after-today"),
    ],
)
async def test_briefing_training_of_a_week_without_workouts(
    templates_api: _TemplatesApi,  # noqa: F811
    performed_at: str,
    monday: date,
    training: int | None,
    alignment: int,
) -> None:
    api = templates_api
    await _set_nutrition_targets(api)
    await _add_entry(api, str(monday), "1000")
    await _add_session(api, performed_at)

    body = await _briefing(api, monday)

    assert body["training"]["sessions_count"] == 0
    assert body["training"]["score"] == training
    assert body["alignment_score"] == alignment


def _day_values(body: dict[str, Any], key: str) -> list[Any]:
    return [day["recovery"][key] for day in body["days"]]


@_requires_local_supabase
async def test_briefing_sleep_and_steps_follow_the_archive_time_rules(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    # The profile timezone must not move archive days.
    await _set_profile(api, "America/Los_Angeles")
    sleep = "shealth.sleep"
    # Ends at local midnight of Tuesday (UTC+1), then one minute before it.
    await _add_record(api, sleep, "2026-12-07T15:00Z", "2026-12-07T23:00Z", 60)
    await _add_record(api, sleep, "2026-12-07T13:59Z", "2026-12-07T22:59Z", 60)
    # Wednesday in UTC-5, although it ends on Thursday in UTC; overlaps count once.
    await _add_record(api, sleep, "2026-12-09T20:00Z", "2026-12-10T02:00Z", -300)
    await _add_record(api, sleep, "2026-12-10T00:00Z", "2026-12-10T04:59Z", -300)
    # First minute of Monday at UTC+14 and last minute of Sunday at UTC-12.
    await _add_record(api, sleep, "2026-12-06T03:00Z", "2026-12-06T10:00Z", 840)
    await _add_record(api, sleep, "2026-12-14T04:59Z", "2026-12-14T11:59Z", -720)
    # No end, no offset, another user, or a category that is not read.
    await _add_record(api, sleep, "2026-12-11T01:00Z", None, 0)
    await _add_record(api, sleep, "2026-12-11T01:00Z", "2026-12-11T08:00Z", None)
    await _add_record(api, sleep, "2026-12-12T00:00Z", "2026-12-12T08:00Z", user=1)
    await _add_record(
        api, "shealth.sleep_combined", "2026-12-12T00:00Z", "2026-12-12T08:00Z"
    )
    # Largest row of the day, never the sum; malformed counts are ignored.
    for count in ("3000", "4000", "200001", "-1", "4e3", None, {"a": 1}):
        await _add_steps(api, "2026-12-07", count)
    await _add_steps(api, "2026-12-06", "9000")
    await _add_steps(api, "2026-12-08", "x")
    await _add_steps(api, "2026-12-09", "9000", user=1)
    await _add_steps(api, "2026-12-13", "8000")
    await _add_steps(api, "2026-12-14", "9000")

    body = await _briefing(api, date(2026, 12, 7))

    # Monday adds the 7 h that end at UTC+14 and the 9 h that end at UTC+1.
    assert _day_values(body, "sleep_minutes") == (
        [960, 480, 539, None, None, None, 420]
    )
    assert _day_values(body, "steps") == [4000] + [None] * 5 + [8000]
    assert _day_values(body, "steps_counted") == [True] * 7
    recovery = body["recovery"]
    assert recovery["sleep"] == {
        "score": 93,  # mean of 70, 100, 100, and 100
        "effective_weight_pct": 71.4,
        "days_count": 4,
        "avg_minutes": 600,
    }
    assert recovery["steps"] == {
        "score": 75,
        "effective_weight_pct": 28.6,
        "days_count": 2,
        "avg_steps": 6000,
        "daily_step_target": 8000,
    }
    assert recovery["hrv"]["score"] is None
    assert recovery["score"] == body["alignment_score"] == 88
    assert recovery["effective_weight_pct"] == 100.0
    # (50 * 70 + 20 * 50) / 70
    assert body["days"][0]["recovery_score"] == 64
    # The same rows feed the previous week of the next briefing.
    assert (await _briefing(api))["previous_week_alignment_score"] == 88


@_requires_local_supabase
@pytest.mark.parametrize(
    ("count", "counted", "score"), [("7999", False, None), ("8000", True, 100)]
)
async def test_briefing_todays_steps_count_once_the_target_is_reached(
    templates_api: _TemplatesApi,  # noqa: F811
    count: str,
    counted: bool,
    score: int | None,
) -> None:
    api = templates_api
    await _add_steps(api, "2026-12-15", "1")  # a completed day always counts
    await _add_steps(api, "2026-12-16", count)

    body = await _briefing(api)

    assert _day_values(body, "steps")[1:3] == [1, int(count)]
    assert _day_values(body, "steps_counted") == [True, True, counted] + [True] * 4
    assert body["days"][2]["recovery_score"] == score
    assert body["recovery"]["steps"]["days_count"] == 1 + counted


@_requires_local_supabase
async def test_briefing_external_activities_are_badges_only(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    await _add_session(api, "2026-12-08T12:00Z")
    monday = date(2026, 12, 7)
    before = await _briefing(api, monday)

    # Monday 00:00 at UTC+14 and Sunday 23:59 at UTC-12, then one minute outside.
    first = await _add_activity(api, "2026-12-06T10:00Z", 840)
    last = await _add_activity(api, "2026-12-14T11:59Z", -720)
    await _add_activity(api, "2026-12-06T09:59Z", 840)
    await _add_activity(api, "2026-12-14T12:00Z", -720)
    late = await _add_activity(api, "2026-12-08T18:00Z")
    early = await _add_activity(api, "2026-12-08T06:00Z")
    await _add_activity(api, "2026-12-08T06:00Z", user=1)

    body = await _briefing(api, monday)

    badges = [day.pop("external_activities") for day in body["days"]]
    assert [[badge["record_id"] for badge in day] for day in badges] == (
        [[first], [early, late], [], [], [], [], [last]]
    )
    assert badges[0][0] == {
        "record_id": first,
        "activity_type": "running",
        "duration_seconds": 900,
    }
    for day in before["days"]:
        assert day.pop("external_activities") == []
    # Training score, session count, pr_count, and everything else are unchanged.
    assert body == before


@_requires_local_supabase
@pytest.mark.parametrize(
    "statement",
    [
        "_SELECT_SLEEP_AND_STEPS_SQL",
        "_SELECT_HRV_SQL",
        "_SELECT_EXTERNAL_ACTIVITIES_SQL",
    ],
)
async def test_briefing_health_read_error_is_generic_and_logs_only_the_sqlstate(
    templates_api: _TemplatesApi,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
    statement: str,
) -> None:
    api = templates_api
    secret = "health-value-must-not-leak"
    await _add_steps(api, "2026-12-14", secret)
    # A failing cast makes the driver message quote the stored value.
    monkeypatch.setattr(
        observatory,
        statement,
        "SELECT (payload #>> '{row,count}')::int FROM app.health_records "
        "WHERE user_id = %(user_id)s",
    )

    with caplog.at_level(logging.DEBUG):
        resp = await api.client.get(_PATH, headers=api.headers[0])

    assert resp.status_code == 500
    assert resp.json()["error"]["code"] == "internal_error"
    assert secret not in resp.text
    assert "sqlstate=22P02" in caplog.text
    assert secret not in caplog.text
