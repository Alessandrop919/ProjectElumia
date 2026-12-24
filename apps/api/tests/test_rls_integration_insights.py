import json
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

import psycopg
import pytest
from conftest import get_local_database_url, is_local_supabase_postgres_reachable
from rls_helpers import (  # noqa: F401 - templates_api is a fixture
    _HEALTH_END_AT,
    _HEALTH_START_AT,
    _INSERT_CONSENT,
    _INSERT_EXTERNAL_ACTIVITY,
    _INSERT_HEALTH_RECORD,
    _OFF_SNAPSHOT,
    _get_exercise_ids_by_slug,
    _health_record_params,
    _log_strength_session,
    _off_diary_body,
    _set_rls_context,
    _TemplatesApi,
    templates_api,
)

pytestmark = pytest.mark.skipif(
    not is_local_supabase_postgres_reachable(),
    reason="Local Supabase PostgreSQL on 127.0.0.1:54322 is unreachable.",
)


async def test_exercise_insights_rls_isolation_external_activities_and_pr_consistency(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    """US-0024 AC-1, AC-2, AC-7: RLS isolation, External Activities exclusion, and PR parity."""
    client, admin_conn = templates_api.client, templates_api.admin_conn
    user_a, _user_b = templates_api.users
    headers_a, headers_b = templates_api.headers

    ids = await _get_exercise_ids_by_slug(admin_conn)
    bench_id = str(ids["barbell-bench-press"])
    run_id = str(ids["outdoor-run"])

    # User A creates a custom exercise; User B gets 404 on its insights.
    custom_resp = await client.post(
        "/v1/exercises",
        headers=headers_a,
        json={
            "name": "Insights Custom Press",
            "modality": "strength",
            "muscle_group": "chest",
            "equipment": "dumbbell",
        },
    )
    assert custom_resp.status_code == 201
    custom_id = custom_resp.json()["id"]

    assert (
        await client.get(f"/v1/exercises/{custom_id}/insights", headers=headers_a)
    ).status_code == 200
    hidden_resp = await client.get(
        f"/v1/exercises/{custom_id}/insights", headers=headers_b
    )
    assert hidden_resp.status_code == 404
    assert hidden_resp.json()["error"]["code"] == "not_found"

    custom_hist_a = await client.get(
        f"/v1/exercises/{custom_id}/history", headers=headers_a
    )
    assert custom_hist_a.status_code == 200
    assert custom_hist_a.json() == {
        "items": [],
        "total": 0,
        "limit": 20,
        "offset": 0,
        "has_more": False,
    }
    hidden_hist_resp = await client.get(
        f"/v1/exercises/{custom_id}/history", headers=headers_b
    )
    assert hidden_hist_resp.status_code == 404
    assert hidden_hist_resp.json()["error"]["code"] == "not_found"

    # Both users log the same catalog exercise; neither sees the other's sessions.
    t0 = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)
    shared_time = t0 + timedelta(days=10)
    a_sess_1 = await client.post(
        "/v1/workouts",
        headers=headers_a,
        json={
            "title": "A Session 1",
            "performed_at": t0.isoformat(),
            "sets": [
                {
                    "exercise_id": bench_id,
                    "entry_order": 0,
                    "set_number": 1,
                    "reps": 20,
                    "weight_kg": 0,
                },
                {
                    "exercise_id": bench_id,
                    "entry_order": 0,
                    "set_number": 2,
                    "reps": 5,
                    "weight_kg": 80,
                },
            ],
        },
    )
    assert a_sess_1.status_code == 201

    a_sess_repeat = await client.post(
        "/v1/workouts",
        headers=headers_a,
        json={
            "title": "A Equal Repeat",
            "performed_at": (t0 + timedelta(days=3)).isoformat(),
            "sets": [
                {
                    "exercise_id": bench_id,
                    "entry_order": 0,
                    "set_number": 1,
                    "reps": 5,
                    "weight_kg": 80,
                }
            ],
        },
    )
    assert a_sess_repeat.status_code == 201

    # Two sessions sharing performed_at with interleaved entry_order (0 wins over 1).
    a_sess_tie_later_block = await client.post(
        "/v1/workouts",
        headers=headers_a,
        json={
            "title": "A Tie Entry 1",
            "performed_at": shared_time.isoformat(),
            "sets": [
                {
                    "exercise_id": run_id,
                    "entry_order": 0,
                    "set_number": 1,
                    "duration_seconds": 600,
                    "distance_km": 2.0,
                },
                {
                    "exercise_id": bench_id,
                    "entry_order": 1,
                    "set_number": 1,
                    "reps": 3,
                    "weight_kg": 95,
                },
            ],
        },
    )
    assert a_sess_tie_later_block.status_code == 201

    a_sess_tie_earlier_block = await client.post(
        "/v1/workouts",
        headers=headers_a,
        json={
            "title": "A Tie Entry 0",
            "performed_at": shared_time.isoformat(),
            "sets": [
                {
                    "exercise_id": bench_id,
                    "entry_order": 0,
                    "set_number": 1,
                    "reps": 3,
                    "weight_kg": 95,
                }
            ],
        },
    )
    assert a_sess_tie_earlier_block.status_code == 201
    winning_session_id = a_sess_tie_earlier_block.json()["id"]

    # User B logs a heavier bench set; User A must not see it.
    b_sess = await client.post(
        "/v1/workouts",
        headers=headers_b,
        json={
            "title": "B Heavy Bench",
            "performed_at": (t0 + timedelta(days=1)).isoformat(),
            "sets": [
                {
                    "exercise_id": bench_id,
                    "entry_order": 0,
                    "set_number": 1,
                    "reps": 1,
                    "weight_kg": 180,
                }
            ],
        },
    )
    assert b_sess.status_code == 201

    # External Activity for User A must not affect cardio or strength insights.
    record_id = uuid4()
    async with (
        await psycopg.AsyncConnection.connect(
            get_local_database_url(), autocommit=True
        ) as conn,
        conn.transaction(),
    ):
        await _set_rls_context(conn, user_a)
        await conn.execute(_INSERT_CONSENT, (user_a,))
        await conn.execute(
            _INSERT_HEALTH_RECORD, _health_record_params(record_id, user_a)
        )
        await conn.execute(
            _INSERT_EXTERNAL_ACTIVITY,
            (record_id, user_a, "export", _HEALTH_START_AT, _HEALTH_END_AT),
        )

    insights_a_resp = await client.get(
        f"/v1/exercises/{bench_id}/insights", headers=headers_a
    )
    assert insights_a_resp.status_code == 200
    insights_a = insights_a_resp.json()
    assert insights_a["session_count"] == 4
    assert insights_a["strength"]["heaviest_weight_kg"] == 95.0
    assert insights_a["strength"]["max_reps"] == 20
    assert insights_a["record_events"][-1]["session_id"] == winning_session_id

    workout_detail = await client.get(
        f"/v1/workouts/{winning_session_id}", headers=headers_a
    )
    assert workout_detail.status_code == 200
    pr_set_ids = [s["id"] for s in workout_detail.json()["sets"] if s["is_pr"]]
    assert pr_set_ids == [insights_a["record_events"][-1]["record_set"]["set_id"]]

    insights_b_resp = await client.get(
        f"/v1/exercises/{bench_id}/insights", headers=headers_b
    )
    assert insights_b_resp.status_code == 200
    assert insights_b_resp.json()["session_count"] == 1
    assert insights_b_resp.json()["strength"]["heaviest_weight_kg"] == 180.0

    run_insights_a = await client.get(
        f"/v1/exercises/{run_id}/insights", headers=headers_a
    )
    assert run_insights_a.status_code == 200
    assert run_insights_a.json()["session_count"] == 1
    assert run_insights_a.json()["cardio"]["longest_distance_km"] == 2.0

    # History endpoint: RLS isolation, newest-first order, pagination, best set, and event parity.
    hist_a_resp = await client.get(
        f"/v1/exercises/{bench_id}/history", headers=headers_a
    )
    assert hist_a_resp.status_code == 200
    hist_a = hist_a_resp.json()
    assert hist_a["total"] == 4
    assert hist_a["has_more"] is False
    expected_order_a = sorted(
        [
            (t0, a_sess_1.json()["id"]),
            (t0 + timedelta(days=3), a_sess_repeat.json()["id"]),
            (shared_time, a_sess_tie_later_block.json()["id"]),
            (shared_time, winning_session_id),
        ],
        reverse=True,
    )
    assert [item["session_id"] for item in hist_a["items"]] == [
        sid for _, sid in expected_order_a
    ]
    for item in hist_a["items"]:
        assert sum(1 for s in item["sets"] if s["is_best"]) == 1
    assert [
        item["session_id"]
        for item in reversed(hist_a["items"])
        if item["is_record_event"]
    ] == [event["session_id"] for event in insights_a["record_events"]]

    hist_a_p1 = (
        await client.get(
            f"/v1/exercises/{bench_id}/history?limit=2&offset=0", headers=headers_a
        )
    ).json()
    assert hist_a_p1["total"] == 4
    assert hist_a_p1["has_more"] is True
    assert len(hist_a_p1["items"]) == 2

    hist_a_p2 = (
        await client.get(
            f"/v1/exercises/{bench_id}/history?limit=2&offset=2", headers=headers_a
        )
    ).json()
    assert hist_a_p2["total"] == 4
    assert hist_a_p2["has_more"] is False
    assert len(hist_a_p2["items"]) == 2

    hist_b = (
        await client.get(f"/v1/exercises/{bench_id}/history", headers=headers_b)
    ).json()
    assert hist_b["total"] == 1
    assert len(hist_b["items"]) == 1
    assert hist_b["items"][0]["sets"][0]["weight_kg"] == 180.0

    run_hist_a = (
        await client.get(f"/v1/exercises/{run_id}/history", headers=headers_a)
    ).json()
    assert run_hist_a["total"] == 1
    assert run_hist_a["items"][0]["sets"][0]["distance_km"] == 2.0


async def test_weekly_briefing_hrv_medians_from_stored_json_are_owner_only(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    """US-0028 AC-1, AC-4: daily RMSSD medians, malformed files, and RLS isolation."""
    owner, other = templates_api.users
    monday = datetime(2026, 11, 2, tzinfo=UTC)  # a completed week

    async def add_hrv(
        conn: psycopg.AsyncConnection[Any],
        user_id: UUID,
        end_at: datetime,
        files: object,
        offset: int | None = 0,
    ) -> None:
        payload: dict[str, object] = {"row": {}}
        if files is not None:
            payload["files"] = files
        record_id = uuid4()
        await conn.execute(
            "INSERT INTO app.health_records (id, user_id, source, channel, data_type, "
            "source_record_id, start_at, end_at, utc_offset_minutes, payload) VALUES "
            "(%s, %s, 'samsung_health', 'export', 'com.samsung.health.hrv', "
            "%s, %s, %s, %s, %s)",
            (
                record_id,
                user_id,
                record_id.hex,
                end_at - timedelta(minutes=10),
                end_at,
                offset,
                json.dumps(payload),
            ),
        )

    def bins(*values: object) -> dict[str, object]:
        return {"binning_data": [{"rmssd": value} for value in values]}

    def at(day: int, hour: int = 6, minute: int = 0) -> datetime:
        return monday + timedelta(days=day, hours=hour, minutes=minute)

    async with (
        await psycopg.AsyncConnection.connect(
            get_local_database_url(), autocommit=True
        ) as conn,
        conn.transaction(),
    ):
        await _set_rls_context(conn, owner)
        await conn.execute(_INSERT_CONSENT, (owner,))
        # Seven baseline days; day -28 is the first one inside Monday's window.
        for day in (-28, -6, -5, -4, -3, -2, -1):
            await add_hrv(conn, owner, at(day), bins(50))
        # Monday: the median of 30, 40, and 300 spans two records. Samples outside
        # 1-300 ms, other JSON types, and bins without the field are ignored.
        await add_hrv(conn, owner, at(0), bins(30, 0.99, 300.01, "40", None, True))
        mixed_bins = {"binning_data": [{"rmssd": 40}, {}, 7, {"rmssd": 300}]}
        await add_hrv(conn, owner, at(0, 7), mixed_bins)
        # Tuesday: both limits are valid; an even count takes the lower middle value.
        await add_hrv(conn, owner, at(1), bins(1, 300))
        # Wednesday: no usable file, or no offset.
        for files in (None, {}, [], "x", {"binning_data": {"rmssd": 50}}, bins()):
            await add_hrv(conn, owner, at(2), files)
        await add_hrv(conn, owner, at(2), bins(50), offset=None)
        # Thursday 23:59 and Friday 00:00 in the recorded local time (UTC-5).
        await add_hrv(conn, owner, at(4, 4, 59), bins(45.25), offset=-300)
        await add_hrv(conn, owner, at(4, 5), bins(60), offset=-300)
    async with (
        await psycopg.AsyncConnection.connect(
            get_local_database_url(), autocommit=True
        ) as conn,
        conn.transaction(),
    ):
        await _set_rls_context(conn, other)
        await conn.execute(_INSERT_CONSENT, (other,))
        await add_hrv(conn, other, at(5), bins(99))

    bodies = []
    for headers in templates_api.headers:
        resp = await templates_api.client.get(
            "/v1/observatory/weekly-briefing",
            headers=headers,
            params={"week_start": "2026-11-02"},
        )
        assert resp.status_code == 200, resp.text
        bodies.append(resp.json())

    assert [day["recovery"]["hrv_ms"] for day in bodies[0]["days"]] == (
        [40.0, 1.0, None, 45.3, 60.0, None, None]
    )
    assert [day["recovery"]["hrv_ms"] for day in bodies[1]["days"]] == (
        [None] * 5 + [99.0, None]
    )
    # Every scored day has a baseline of 50.
    assert [day["recovery_score"] for day in bodies[0]["days"]] == (
        [57, 0, None, 87, 100, None, None]
    )
    assert bodies[0]["recovery"]["hrv"] == {
        "score": 61,
        "effective_weight_pct": 100.0,
        "days_count": 4,
        "avg_ms": 36.6,
        "baseline_ms": 50.0,
    }
    # Without a baseline the value is shown but not scored.
    assert bodies[1]["recovery"]["hrv"]["days_count"] == 0
    assert bodies[1]["recovery"]["score"] is None


async def test_weekly_briefing_ignores_every_source_of_another_user(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    """US-0028 AC-1: no data of a second user changes the first user's briefing."""
    client, users = templates_api.client, templates_api.users
    bench = (await _get_exercise_ids_by_slug(templates_api.admin_conn))[
        "barbell-bench-press"
    ]
    monday = datetime(2026, 11, 2, tzinfo=UTC)  # a completed week

    def at(day: int, hour: int = 12) -> datetime:
        return monday + timedelta(days=day, hours=hour)

    async def execute_as(
        user: int, *statements: tuple[str, tuple[object, ...]]
    ) -> None:
        async with templates_api.pool.connection() as conn, conn.transaction():
            await _set_rls_context(conn, users[user])
            for sql, params in statements:
                cur = await conn.execute(sql, params)
                assert cur.rowcount > 0, sql

    async def put_targets(
        user: int, timezone: str, workouts: int, steps: int, calories: int, protein: int
    ) -> None:
        profile = {
            "display_name": "Briefing",
            "timezone": timezone,
            "weekly_workout_target": workouts,
            "daily_step_target": steps,
        }
        nutrition = {
            "calories_kcal": calories,
            "protein_g": protein,
            "carbs_g": 200,
            "fat_g": 60,
        }
        for path, body in (
            ("/v1/me/profile", profile),
            ("/v1/nutrition/targets", nutrition),
        ):
            resp = await client.put(
                path, headers=templates_api.headers[user], json=body
            )
            assert resp.status_code == 200, resp.text

    async def log_meal(user: int, day: int, quantity_g: int) -> None:
        body = _off_diary_body(at(day).date().isoformat())
        body["item"] |= {
            "quantity_g": quantity_g,
            "snapshot": _OFF_SNAPSHOT
            | {"calories_kcal_100g": 460, "protein_g_100g": 30},
        }
        resp = await client.post(
            "/v1/nutrition/diary/entries",
            headers=templates_api.headers[user],
            json=body,
        )
        assert resp.status_code == 201, resp.text

    def health_record(
        user: int,
        data_type: str,
        start_at: datetime,
        end_at: datetime | None,
        payload: dict[str, object],
    ) -> tuple[str, tuple[object, ...]]:
        record_id = uuid4()
        return _INSERT_HEALTH_RECORD, (
            record_id,
            users[user],
            "samsung_health",
            "export",
            data_type,
            record_id.hex,
            start_at,
            end_at,
            json.dumps(payload),
        )

    def sleep(user: int, day: int, from_hour: int, to_hour: int) -> Any:
        return health_record(
            user,
            "com.samsung.shealth.sleep",
            at(day, from_hour),
            at(day, to_hour),
            {"row": {}},
        )

    def hrv(user: int, day: int, rmssd: int) -> Any:
        return health_record(
            user,
            "com.samsung.health.hrv",
            at(day, 4),
            at(day, 5),
            {"row": {}, "files": {"binning_data": [{"rmssd": rmssd}]}},
        )

    def steps(user: int, day: int, count: int) -> Any:
        return health_record(
            user,
            "com.samsung.shealth.step_daily_trend",
            at(day, 0),
            None,
            {"row": {"count": str(count)}},
        )

    def external_activity(user: int, day: int) -> Any:
        span = (at(day, 17), at(day, 18))
        record = health_record(user, "com.samsung.shealth.exercise", *span, {"row": {}})
        record_id = record[1][0]
        return (
            record,
            (_INSERT_EXTERNAL_ACTIVITY, (record_id, users[user], "export", *span)),
        )

    async def briefing(user: int) -> dict[str, Any]:
        resp = await client.get(
            "/v1/observatory/weekly-briefing",
            headers=templates_api.headers[user],
            params={"week_start": monday.date().isoformat()},
        )
        assert resp.status_code == 200, resp.text
        return resp.json()

    # User 1's targets are stored first, so an unfiltered read would likely return them.
    await put_targets(1, "Pacific/Auckland", 7, 20000, 3000, 200)
    await put_targets(0, "Europe/Rome", 3, 9000, 2000, 140)
    # User 0 has no workout before this week: one would score the previous week.
    await _log_strength_session(templates_api, at(0), [(bench, 0, 1, 80)])
    await _log_strength_session(templates_api, at(2), [(bench, 0, 1, 85)])
    for day in (-7, 0, 1):
        await log_meal(0, day, 350)
    await execute_as(
        0,
        (_INSERT_CONSENT, (users[0],)),
        *(hrv(0, day, 50) for day in range(-7, 0)),
        *(hrv(0, day, 40) for day in (0, 1)),
        *(sleep(0, day, 0, 5) for day in (0, 1)),
        *(steps(0, day, 6000) for day in (0, 1)),
        *external_activity(0, 0),
    )

    expected = await briefing(0)
    # Every pillar is scored below its maximum, from user 0's own targets.
    assert expected["timezone"] == "Europe/Rome"
    assert expected["training"]["weekly_workout_target"] == 3
    assert expected["training"]["score"] == 67
    assert expected["training"]["pr_count"] == 1
    assert expected["nutrition"]["target_calories_kcal"] == 2000
    assert expected["nutrition"]["logged_days"] == 2
    assert 0 < expected["nutrition"]["score"] < 100
    assert expected["recovery"]["steps"]["daily_step_target"] == 9000
    for signal in ("sleep", "hrv", "steps"):
        assert 0 < expected["recovery"][signal]["score"] < 100
        assert expected["recovery"][signal]["days_count"] == 2
    assert len(expected["days"][0]["external_activities"]) == 1
    assert expected["previous_week_alignment_score"] is not None

    # Training stays N/A in an empty week, so user 1 needs a meal to be affected by
    # an earlier workout.
    await log_meal(1, 0, 300)
    other = await briefing(1)
    assert await briefing(0) == expected, "first meal"

    async def assert_only_user_1_changed(source: str) -> None:
        nonlocal other
        previous, other = other, await briefing(1)
        assert other != previous, f"{source}: no effect on user 1"
        assert await briefing(0) == expected, source

    # Add user 1's data, one source at a time, on the same dates.
    await _log_strength_session(
        templates_api, at(-21), [(bench, 0, 1, 180)], user_index=1
    )
    await assert_only_user_1_changed("earlier workout")
    for day in (-7, 0, 2):
        await _log_strength_session(
            templates_api, at(day), [(bench, 0, 1, 190)], user_index=1
        )
    await assert_only_user_1_changed("workouts")
    for day in (-7, 0, 1):
        await log_meal(1, day, 300)
    await assert_only_user_1_changed("meals")
    await execute_as(
        1,
        (_INSERT_CONSENT, (users[1],)),
        *(sleep(1, day, 5, 9) for day in (-7, 0, 1)),
    )
    await assert_only_user_1_changed("sleep")
    # Lower than user 0's values: the median of a mixed day takes the lower one.
    await execute_as(1, *(hrv(1, day, 20) for day in range(-7, 2)))
    await assert_only_user_1_changed("HRV")
    # Higher than user 0's values: a mixed day takes the largest count.
    await execute_as(1, *(steps(1, day, 15000) for day in (-7, 0, 1)))
    await assert_only_user_1_changed("steps")
    await execute_as(1, *external_activity(1, 0))
    await assert_only_user_1_changed("External Activities")

    # Change user 1's stored data.
    await put_targets(1, "UTC", 14, 30000, 2500, 180)
    await assert_only_user_1_changed("changed targets")
    for table, change, data_type in (
        ("workout_sessions", "title = 'Changed'", None),
        ("workout_sets", "weight_kg = 200", None),
        ("nutrition_diary_entries", "quantity_g = 500", None),
        (
            "health_records",
            "end_at = end_at + interval '1 hour'",
            "com.samsung.shealth.sleep",
        ),
        (
            "health_records",
            "payload = jsonb_set(payload, '{files,binning_data,0,rmssd}', '10')",
            "com.samsung.health.hrv",
        ),
        (
            "health_records",
            "payload = jsonb_set(payload, '{row,count}', '\"18000\"')",
            "com.samsung.shealth.step_daily_trend",
        ),
        ("external_activities", "activity_type = 'other'", None),
    ):
        sql = f"UPDATE app.{table} SET {change} WHERE user_id = %s"
        params: tuple[object, ...] = (users[1],)
        if data_type is not None:
            sql += " AND data_type = %s"
            params += (data_type,)
        await execute_as(1, (sql, params))
        await assert_only_user_1_changed(sql)
