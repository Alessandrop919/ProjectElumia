import asyncio
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

import httpx
import psycopg
import pytest
from conftest import (
    delete_auth_user,
    get_local_admin_database_url,
    get_local_database_url,
    is_local_supabase_postgres_reachable,
    seed_auth_user,
)
from psycopg import errors as pg_errors
from rls_helpers import (  # noqa: F401 - templates_api is a fixture
    _get_catalog_strength_exercise_id,
    _get_exercise_ids_by_slug,
    _log_strength_session,
    _set_rls_context,
    _TemplatesApi,
    _wait_for_blocked_pids,
    templates_api,
)

from api.routers.workout_templates import _LOCK_USER_TEMPLATE_LIMIT_SQL

pytestmark = pytest.mark.skipif(
    not is_local_supabase_postgres_reachable(),
    reason="Local Supabase PostgreSQL on 127.0.0.1:54322 is unreachable.",
)

_INSERT_TEMPLATE = "INSERT INTO app.workout_templates (id, user_id, name) VALUES (%s, %s, %s)"
_INSERT_TEMPLATE_SET = (
    "INSERT INTO app.workout_template_sets "
    "(template_id, user_id, exercise_id, entry_order, set_number, modality, target_reps_min) "
    "VALUES (%s, %s, %s, 0, %s, 'strength', 5)"
)
_INSERT_LINKED_SESSION = (
    "INSERT INTO app.workout_sessions (id, user_id, title, template_id) "
    "VALUES (%s, %s, 'Linked Session', %s)"
)
_INSERT_SESSION_SET = (
    "INSERT INTO app.workout_sets "
    "(session_id, user_id, exercise_id, entry_order, set_number, modality, reps, weight_kg) "
    "VALUES (%s, %s, %s, 0, %s, 'strength', 5, 100)"
)


async def _seed_custom_exercise(
    admin_conn: psycopg.AsyncConnection[Any], user_id: UUID
) -> UUID:
    exercise_id = uuid4()
    await admin_conn.execute(
        "INSERT INTO app.exercises "
        "(id, user_id, name, modality, muscle_group, equipment) "
        "VALUES (%s, %s, 'Custom Press', 'strength', 'chest', 'barbell')",
        (exercise_id, user_id),
    )
    return exercise_id


async def test_workout_templates_rls_isolation_and_ownership() -> None:
    """Templates are private, and no reference can cross the owner boundary."""
    owner = uuid4()
    intruder = uuid4()
    owner_template_id = uuid4()
    intruder_template_id = uuid4()

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=owner)
        await seed_auth_user(admin_conn, user_id=intruder)
        try:
            catalog_id = await _get_catalog_strength_exercise_id(admin_conn)
            owner_exercise_id = await _seed_custom_exercise(admin_conn, owner)

            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn:
                # The owner can reference both a catalog and their own exercise.
                async with conn.transaction():
                    await _set_rls_context(conn, owner)
                    await conn.execute(
                        _INSERT_TEMPLATE, (owner_template_id, owner, "Push Day")
                    )
                    await conn.execute(
                        _INSERT_TEMPLATE_SET, (owner_template_id, owner, catalog_id, 1)
                    )
                    await conn.execute(
                        _INSERT_TEMPLATE_SET,
                        (owner_template_id, owner, owner_exercise_id, 2),
                    )
                    for table_name, expected_count in (
                        ("app.workout_templates", 1),
                        ("app.workout_template_sets", 2),
                    ):
                        cur = await conn.execute(f"SELECT user_id FROM {table_name}")
                        assert await cur.fetchall() == [(owner,)] * expected_count

                    renamed = await conn.execute(
                        "UPDATE app.workout_templates SET name = 'Push Day A' WHERE id = %s",
                        (owner_template_id,),
                    )
                    assert renamed.rowcount == 1

                    with pytest.raises(
                        pg_errors.InsufficientPrivilege, match="row-level security policy"
                    ):
                        async with conn.transaction():
                            await conn.execute(
                                "UPDATE app.workout_templates SET user_id = %s WHERE id = %s",
                                (intruder, owner_template_id),
                            )

                    # Template sets are replaced, never updated.
                    with pytest.raises(
                        pg_errors.InsufficientPrivilege,
                        match="permission denied for table workout_template_sets",
                    ):
                        async with conn.transaction():
                            await conn.execute(
                                "UPDATE app.workout_template_sets SET target_reps_min = 6"
                            )

                async with conn.transaction():
                    await _set_rls_context(conn, intruder)
                    for table_name in (
                        "app.workout_templates",
                        "app.workout_template_sets",
                    ):
                        cur = await conn.execute(f"SELECT id FROM {table_name}")
                        assert await cur.fetchall() == []
                        deleted = await conn.execute(f"DELETE FROM {table_name}")
                        assert deleted.rowcount == 0
                    updated = await conn.execute(
                        "UPDATE app.workout_templates SET name = 'Tampered'"
                    )
                    assert updated.rowcount == 0

                    # The same name is available to a different user.
                    await conn.execute(
                        _INSERT_TEMPLATE, (intruder_template_id, intruder, "Push Day A")
                    )
                    session_id = uuid4()
                    await conn.execute(
                        _INSERT_LINKED_SESSION,
                        (session_id, intruder, intruder_template_id),
                    )

                    rls_rejections = (
                        (_INSERT_TEMPLATE, (uuid4(), owner, "Planted")),
                        (
                            _INSERT_TEMPLATE_SET,
                            (owner_template_id, owner, catalog_id, 3),
                        ),
                        (
                            _INSERT_TEMPLATE_SET,
                            (intruder_template_id, intruder, owner_exercise_id, 1),
                        ),
                    )
                    for sql, params in rls_rejections:
                        with pytest.raises(
                            pg_errors.InsufficientPrivilege,
                            match="row-level security policy",
                        ):
                            async with conn.transaction():
                                await conn.execute(sql, params)

                    # Foreign keys bypass RLS: only the composite keys reject these.
                    cross_owner_references = (
                        (
                            _INSERT_TEMPLATE_SET,
                            (owner_template_id, intruder, catalog_id, 3),
                            "workout_template_sets_template_owner_fk",
                        ),
                        (
                            _INSERT_LINKED_SESSION,
                            (uuid4(), intruder, owner_template_id),
                            "workout_sessions_template_owner_fk",
                        ),
                        (
                            "UPDATE app.workout_sessions SET template_id = %s WHERE id = %s",
                            (owner_template_id, session_id),
                            "workout_sessions_template_owner_fk",
                        ),
                    )
                    for sql, params, expected_constraint in cross_owner_references:
                        with pytest.raises(pg_errors.ForeignKeyViolation) as exc_info:
                            async with conn.transaction():
                                await conn.execute(sql, params)
                        assert exc_info.value.diag.constraint_name == expected_constraint

            remaining_cur = await admin_conn.execute(
                "SELECT t.name, count(s.id) FROM app.workout_templates t "
                "JOIN app.workout_template_sets s ON s.template_id = t.id "
                "WHERE t.id = %s GROUP BY t.name",
                (owner_template_id,),
            )
            assert await remaining_cur.fetchall() == [("Push Day A", 2)]
        finally:
            await delete_auth_user(admin_conn, intruder)
            await delete_auth_user(admin_conn, owner)


async def test_workout_templates_postgres_constraints() -> None:
    user_id = uuid4()
    template_id = uuid4()

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_id)
        try:
            exercise_id = await _get_catalog_strength_exercise_id(admin_conn)

            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn, conn.transaction():
                await _set_rls_context(conn, user_id)

                for valid_name in ("x", "x" * 80, f"  {'y' * 80}  "):
                    await conn.execute(_INSERT_TEMPLATE, (uuid4(), user_id, valid_name))
                for invalid_name in ("", "   ", "x" * 81):
                    with pytest.raises(pg_errors.CheckViolation) as exc_info:
                        async with conn.transaction():
                            await conn.execute(
                                _INSERT_TEMPLATE, (uuid4(), user_id, invalid_name)
                            )
                    assert (
                        exc_info.value.diag.constraint_name
                        == "workout_templates_name_length_check"
                    )

                await conn.execute(_INSERT_TEMPLATE, (template_id, user_id, "Leg Day"))
                for duplicate_name in ("Leg Day", "LEG day", "  leg day "):
                    with pytest.raises(pg_errors.UniqueViolation) as unique_info:
                        async with conn.transaction():
                            await conn.execute(
                                _INSERT_TEMPLATE, (uuid4(), user_id, duplicate_name)
                            )
                    assert (
                        unique_info.value.diag.constraint_name
                        == "workout_templates_user_name_uq"
                    )

                insert_set = (
                    "INSERT INTO app.workout_template_sets "
                    "(template_id, user_id, exercise_id, entry_order, set_number, modality, "
                    "target_reps_min, target_reps_max, target_duration_seconds, target_distance_km) "
                    "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)"
                )
                # (entry_order, set_number, modality, reps_min, reps_max, duration, distance)
                valid_sets = (
                    (0, 1, "strength", 1, None, None, None),
                    (0, 100, "strength", 1000, None, None, None),
                    (199, 1, "strength", 1, 2, None, None),
                    (199, 2, "strength", 999, 1000, None, None),
                    (1, 1, "cardio", None, None, 1, None),
                    (1, 2, "cardio", None, None, 86400, None),
                    (1, 3, "cardio", None, None, None, "0.001"),
                    (1, 4, "cardio", None, None, None, "1000"),
                    (1, 5, "cardio", None, None, 1800, "5"),
                )
                for values in valid_sets:
                    await conn.execute(
                        insert_set, (template_id, user_id, exercise_id, *values)
                    )

                invalid_sets = (
                    ((-1, 1, "strength", 5, None, None, None), "entry_order_check"),
                    ((200, 1, "strength", 5, None, None, None), "entry_order_check"),
                    ((2, 0, "strength", 5, None, None, None), "set_number_check"),
                    ((2, 101, "strength", 5, None, None, None), "set_number_check"),
                    ((2, 1, "strength", 0, None, None, None), "target_reps_min_check"),
                    ((2, 1, "strength", 1001, None, None, None), "target_reps_min_check"),
                    ((2, 1, "strength", 1, 0, None, None), "target_reps_max_check"),
                    ((2, 1, "strength", 1, 1001, None, None), "target_reps_max_check"),
                    ((2, 1, "cardio", None, None, 0, None), "target_duration_check"),
                    ((2, 1, "cardio", None, None, 86401, None), "target_duration_check"),
                    ((2, 1, "cardio", None, None, None, "0"), "target_distance_km_check"),
                    ((2, 1, "cardio", None, None, None, "1000.001"), "target_distance_km_check"),
                    # Maximum equal to or below the minimum.
                    ((2, 1, "strength", 8, 8, None, None), "targets_check"),
                    ((2, 1, "strength", 8, 7, None, None), "targets_check"),
                    # Missing targets, or targets of the other modality.
                    ((2, 1, "strength", None, None, None, None), "targets_check"),
                    ((2, 1, "strength", None, 8, None, None), "targets_check"),
                    ((2, 1, "strength", 8, None, 60, None), "targets_check"),
                    ((2, 1, "strength", 8, None, None, "1"), "targets_check"),
                    ((2, 1, "cardio", None, None, None, None), "targets_check"),
                    ((2, 1, "cardio", 8, None, 60, None), "targets_check"),
                    ((2, 1, "cardio", None, 8, 60, None), "targets_check"),
                    ((2, 1, "mobility", 8, None, None, None), "targets_check"),
                )
                for values, expected_suffix in invalid_sets:
                    with pytest.raises(pg_errors.CheckViolation) as exc_info:
                        async with conn.transaction():
                            await conn.execute(
                                insert_set, (template_id, user_id, exercise_id, *values)
                            )
                    assert (
                        exc_info.value.diag.constraint_name
                        == f"workout_template_sets_{expected_suffix}"
                    )

                with pytest.raises(pg_errors.UniqueViolation) as unique_info:
                    async with conn.transaction():
                        await conn.execute(
                            insert_set, (template_id, user_id, exercise_id, *valid_sets[0])
                        )
                assert (
                    unique_info.value.diag.constraint_name
                    == "workout_template_sets_position_uq"
                )
        finally:
            await delete_auth_user(admin_conn, user_id)


async def test_workout_template_deletion_clears_origin_and_protects_exercise() -> None:
    user_id = uuid4()
    template_id = uuid4()
    session_id = uuid4()
    session_sql = (
        "SELECT template_id, to_jsonb(s) - 'template_id' - 'updated_at' "
        "FROM app.workout_sessions s WHERE id = %s"
    )
    session_sets_sql = (
        "SELECT to_jsonb(ws) FROM app.workout_sets ws "
        "WHERE session_id = %s ORDER BY set_number"
    )

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_id)
        try:
            catalog_id = await _get_catalog_strength_exercise_id(admin_conn)
            custom_id = await _seed_custom_exercise(admin_conn, user_id)

            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn, conn.transaction():
                await _set_rls_context(conn, user_id)
                await conn.execute(_INSERT_TEMPLATE, (template_id, user_id, "Pull Day"))
                await conn.execute(
                    _INSERT_TEMPLATE_SET, (template_id, user_id, custom_id, 1)
                )
                await conn.execute(
                    _INSERT_LINKED_SESSION, (session_id, user_id, template_id)
                )
                for set_number in (1, 2):
                    await conn.execute(
                        _INSERT_SESSION_SET, (session_id, user_id, catalog_id, set_number)
                    )

                # Only the template references the custom exercise.
                with pytest.raises(pg_errors.ForeignKeyViolation) as exc_info:
                    async with conn.transaction():
                        await conn.execute(
                            "DELETE FROM app.exercises WHERE id = %s", (custom_id,)
                        )
                assert (
                    exc_info.value.diag.constraint_name
                    == "workout_template_sets_exercise_id_fkey"
                )

                session_before = await (
                    await conn.execute(session_sql, (session_id,))
                ).fetchone()
                sets_before = await (
                    await conn.execute(session_sets_sql, (session_id,))
                ).fetchall()
                assert session_before is not None and session_before[0] == template_id
                assert len(sets_before) == 2

                deleted_template = await conn.execute(
                    "DELETE FROM app.workout_templates WHERE id = %s", (template_id,)
                )
                assert deleted_template.rowcount == 1

                session_after = await (
                    await conn.execute(session_sql, (session_id,))
                ).fetchone()
                sets_after = await (
                    await conn.execute(session_sets_sql, (session_id,))
                ).fetchall()
                assert session_after == (None, session_before[1])
                assert sets_after == sets_before

                template_sets_cur = await conn.execute(
                    "SELECT id FROM app.workout_template_sets"
                )
                assert await template_sets_cur.fetchall() == []
                deleted_exercise = await conn.execute(
                    "DELETE FROM app.exercises WHERE id = %s", (custom_id,)
                )
                assert deleted_exercise.rowcount == 1
        finally:
            await delete_auth_user(admin_conn, user_id)


async def test_account_deletion_with_custom_exercise_in_template_and_linked_session() -> (
    None
):
    user_id = uuid4()
    template_id = uuid4()
    session_id = uuid4()
    owned_tables = (
        "app.exercises",
        "app.workout_templates",
        "app.workout_template_sets",
        "app.workout_sessions",
        "app.workout_sets",
    )

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_id)
        try:
            custom_id = await _seed_custom_exercise(admin_conn, user_id)
            await admin_conn.execute(
                _INSERT_TEMPLATE, (template_id, user_id, "Custom Day")
            )
            await admin_conn.execute(
                _INSERT_TEMPLATE_SET, (template_id, user_id, custom_id, 1)
            )
            await admin_conn.execute(
                _INSERT_LINKED_SESSION, (session_id, user_id, template_id)
            )
            await admin_conn.execute(
                _INSERT_SESSION_SET, (session_id, user_id, custom_id, 1)
            )

            async def _count_owned_rows() -> dict[str, int]:
                counts = {}
                for table_name in owned_tables:
                    cur = await admin_conn.execute(
                        f"SELECT count(*) FROM {table_name} WHERE user_id = %s",
                        (user_id,),
                    )
                    row = await cur.fetchone()
                    assert row is not None
                    counts[table_name] = row[0]
                return counts

            assert await _count_owned_rows() == dict.fromkeys(owned_tables, 1)

            # The user_id cascades alone can hide a regression in
            # app.cascade_delete_user_exercise_sets(), so exercise it in isolation:
            # remove only the user row (no cascades), then the exercise.
            async with admin_conn.transaction(force_rollback=True):
                await admin_conn.execute("SET LOCAL session_replication_role = replica")
                await delete_auth_user(admin_conn, user_id)
                await admin_conn.execute("SET LOCAL session_replication_role = origin")
                await admin_conn.execute(
                    "DELETE FROM app.exercises WHERE id = %s", (custom_id,)
                )
                assert await _count_owned_rows() == {
                    "app.exercises": 0,
                    "app.workout_templates": 1,
                    "app.workout_template_sets": 0,
                    "app.workout_sessions": 1,
                    "app.workout_sets": 0,
                }

            await delete_auth_user(admin_conn, user_id)
            assert await _count_owned_rows() == dict.fromkeys(owned_tables, 0)
        finally:
            # Unblocks cleanup if the cascade under test regresses.
            await admin_conn.execute(
                "DELETE FROM app.workout_templates WHERE user_id = %s", (user_id,)
            )
            await delete_auth_user(admin_conn, user_id)


def _template_body(name: str, *exercise_ids: object) -> dict[str, Any]:
    return {
        "name": name,
        "exercises": [
            {"exercise_id": str(exercise_id), "sets": [{"target_reps_min": 5}]}
            for exercise_id in exercise_ids
        ],
    }


async def test_workout_templates_api_crud_names_and_isolation(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    client, admin_conn = templates_api.client, templates_api.admin_conn
    headers_a, headers_b = templates_api.headers
    slugs = await _get_exercise_ids_by_slug(admin_conn)
    bench_id, run_id = slugs["barbell-bench-press"], slugs["outdoor-run"]
    custom_a = await _seed_custom_exercise(admin_conn, templates_api.users[0])
    custom_b = await _seed_custom_exercise(admin_conn, templates_api.users[1])

    created = await client.post(
        "/v1/workout-templates",
        headers=headers_a,
        json={
            "name": "  Push Day ",
            "exercises": [
                {
                    "exercise_id": str(custom_a),
                    "sets": [
                        {"target_reps_min": 8, "target_reps_max": 12},
                        {"target_reps_min": 5, "target_reps_max": 5},
                    ],
                },
                {
                    "exercise_id": str(run_id),
                    "sets": [
                        {"target_duration_seconds": 600, "target_distance_km": 0},
                        {"target_distance_km": 5.125},
                    ],
                },
            ],
        },
    )
    assert created.status_code == 201
    template = created.json()
    path = f"/v1/workout-templates/{template['id']}"
    assert template["name"] == "Push Day"

    def _set(
        reps_min: int | None = None,
        reps_max: int | None = None,
        duration: int | None = None,
        distance: float | None = None,
    ) -> dict[str, Any]:
        return {
            "target_reps_min": reps_min,
            "target_reps_max": reps_max,
            "target_duration_seconds": duration,
            "target_distance_km": distance,
            "suggested_weight_kg": None,
        }

    assert template["exercises"] == [
        {
            "exercise_id": str(custom_a),
            "exercise_slug": None,
            "exercise_name": "Custom Press",
            "modality": "strength",
            "muscle_group": "chest",
            "equipment": "barbell",
            "sets": [_set(8, 12), _set(5)],
        },
        {
            "exercise_id": str(run_id),
            "exercise_slug": "outdoor-run",
            "exercise_name": "Outdoor Run",
            "modality": "cardio",
            "muscle_group": "cardio",
            "equipment": "none",
            "sets": [_set(duration=600), _set(distance=5.125)],
        },
    ]
    stored_cur = await admin_conn.execute(
        "SELECT entry_order, set_number, modality, target_reps_max, target_distance_km "
        "FROM app.workout_template_sets WHERE template_id = %s "
        "ORDER BY entry_order, set_number",
        (template["id"],),
    )
    assert await stored_cur.fetchall() == [
        (0, 1, "strength", 12, None),
        (0, 2, "strength", None, None),
        (1, 1, "cardio", None, None),
        (1, 2, "cardio", None, Decimal("5.125")),
    ]
    fetched = await client.get(path, headers=headers_a)
    assert fetched.status_code == 200
    assert fetched.json() == template

    # Another user's template behaves like a missing one, with the same body.
    missing_path = f"/v1/workout-templates/{uuid4()}"
    for method, body in (
        ("GET", None),
        ("PUT", _template_body("Hijack", bench_id)),
        ("DELETE", None),
    ):
        foreign = await client.request(method, path, headers=headers_b, json=body)
        missing = await client.request(
            method, missing_path, headers=headers_b, json=body
        )
        assert foreign.status_code == missing.status_code == 404
        assert foreign.json() == missing.json()
        assert foreign.json()["error"]["message"] == "Workout template not found."
    foreign_list = await client.get("/v1/workout-templates", headers=headers_b)
    assert foreign_list.status_code == 200
    assert foreign_list.json() == []

    # Names are unique per user, ignoring case.
    same_name_body = _template_body(" pUSH dAY ", bench_id)
    same_name = await client.post(
        "/v1/workout-templates", headers=headers_a, json=same_name_body
    )
    assert same_name.status_code == 409
    assert (
        same_name.json()["error"]["message"]
        == "A template with this name already exists."
    )
    other_user_name = await client.post(
        "/v1/workout-templates", headers=headers_b, json=same_name_body
    )
    assert other_user_name.status_code == 201

    largest = await client.post(
        "/v1/workout-templates",
        headers=headers_a,
        json=_template_body("Pull Day", *[bench_id] * 200),
    )
    assert largest.status_code == 201
    assert len(largest.json()["exercises"]) == 200

    # Rejected updates leave the template unchanged.
    for body, expected_status in (
        (_template_body("PULL DAY", bench_id), 409),
        (_template_body("Foreign", custom_b), 422),
    ):
        rejected = await client.put(path, headers=headers_a, json=body)
        assert rejected.status_code == expected_status
        assert (await client.get(path, headers=headers_a)).json() == template

    # A template can keep its own name; its sets are replaced.
    updated = await client.put(
        path, headers=headers_a, json=_template_body("PUSH DAY", bench_id, custom_a)
    )
    assert updated.status_code == 200
    updated_body = updated.json()
    assert updated_body["id"] == template["id"]
    assert updated_body["name"] == "PUSH DAY"
    assert [(ex["exercise_id"], ex["sets"]) for ex in updated_body["exercises"]] == [
        (str(bench_id), [_set(5)]),
        (str(custom_a), [_set(5)]),
    ]
    assert updated_body["created_at"] == template["created_at"]
    assert datetime.fromisoformat(updated_body["updated_at"]) > datetime.fromisoformat(
        template["updated_at"]
    )

    deleted = await client.delete(path, headers=headers_a)
    assert deleted.status_code == 204
    assert deleted.content == b""
    assert (await client.get(path, headers=headers_a)).status_code == 404
    assert (await client.delete(path, headers=headers_a)).status_code == 404


async def test_workout_templates_api_list_order_and_last_use(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    client, admin_conn = templates_api.client, templates_api.admin_conn
    headers = templates_api.headers[0]
    slugs = await _get_exercise_ids_by_slug(admin_conn)
    bench_id, run_id = slugs["barbell-bench-press"], slugs["outdoor-run"]

    ids: dict[str, str] = {}
    for name in ("Used Recently", "Used Before", "Never 1", "Never 2", "Never 3"):
        resp = await client.post(
            "/v1/workout-templates",
            headers=headers,
            json={
                "name": name,
                "exercises": [
                    {"exercise_id": str(bench_id), "sets": [{"target_reps_min": 5}] * 2},
                    {
                        "exercise_id": str(run_id),
                        "sets": [{"target_duration_seconds": 60}],
                    },
                    {"exercise_id": str(bench_id), "sets": [{"target_reps_min": 5}]},
                ],
            },
        )
        assert resp.status_code == 201
        ids[name] = resp.json()["id"]
    # Equal creation times fall back to the id.
    await admin_conn.execute(
        "UPDATE app.workout_templates SET created_at = now() WHERE id = ANY(%s)",
        ([UUID(ids["Never 2"]), UUID(ids["Never 3"])],),
    )

    now = datetime.now(UTC)
    recent, before = now - timedelta(days=1), now - timedelta(days=2)
    # The latest performed_at counts, not the latest session saved.
    for performed_at, name in (
        (recent, "Used Recently"),
        (before, "Used Before"),
        (now - timedelta(days=9), "Used Recently"),
        (now, None),
    ):
        await _log_strength_session(
            templates_api,
            performed_at,
            [(bench_id, 0, 1, 50.0)],
            template_id=ids[name] if name is not None else None,
        )

    listed = await client.get("/v1/workout-templates", headers=headers)
    assert listed.status_code == 200
    items = listed.json()
    assert [item["id"] for item in items] == [
        ids["Used Recently"],
        ids["Used Before"],
        *sorted((ids["Never 2"], ids["Never 3"]), reverse=True),
        ids["Never 1"],
    ]
    assert [
        item["last_used_at"] and datetime.fromisoformat(item["last_used_at"])
        for item in items
    ] == [recent, before, None, None, None]
    assert set(items[0]) == {
        "id",
        "name",
        "set_count",
        "last_used_at",
        "exercises",
        "created_at",
        "updated_at",
    }
    assert items[0]["set_count"] == 4
    assert [
        (ex["exercise_slug"], ex["set_count"]) for ex in items[0]["exercises"]
    ] == [("barbell-bench-press", 2), ("outdoor-run", 1), ("barbell-bench-press", 1)]
    assert items[0]["exercises"][1] == {
        "exercise_id": str(run_id),
        "exercise_slug": "outdoor-run",
        "exercise_name": "Outdoor Run",
        "modality": "cardio",
        "muscle_group": "cardio",
        "equipment": "none",
        "set_count": 1,
    }


async def test_workout_templates_api_suggested_weights(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    client, admin_conn = templates_api.client, templates_api.admin_conn
    headers = templates_api.headers[0]
    slugs = await _get_exercise_ids_by_slug(admin_conn)
    bench_id, pullup_id = slugs["barbell-bench-press"], slugs["pull-up"]
    run_id = slugs["outdoor-run"]

    async def _create(name: str) -> str:
        bench_block = {
            "exercise_id": str(bench_id),
            "sets": [{"target_reps_min": 5}] * 3,
        }
        resp = await client.post(
            "/v1/workout-templates",
            headers=headers,
            json={
                "name": name,
                "exercises": [
                    bench_block,
                    {"exercise_id": str(pullup_id), "sets": [{"target_reps_min": 5}]},
                    bench_block,
                    {"exercise_id": str(run_id), "sets": [{"target_distance_km": 5}]},
                ],
            },
        )
        assert resp.status_code == 201
        return resp.json()["id"]

    template_id, other_template_id = await _create("Main"), await _create("Other")

    async def _suggestions() -> list[list[float | None]]:
        resp = await client.get(
            f"/v1/workout-templates/{template_id}", headers=headers
        )
        assert resp.status_code == 200
        return [
            [item["suggested_weight_kg"] for item in exercise["sets"]]
            for exercise in resp.json()["exercises"]
        ]

    now = datetime.now(UTC)
    # Another user's history never produces a suggestion.
    await _log_strength_session(
        templates_api, now, [(bench_id, 0, 1, 200.0)], user_index=1
    )
    assert await _suggestions() == [[None] * 3, [None], [None] * 3, [None]]

    # The latest session comes from another template and is saved first, so neither
    # the origin nor the insertion order can select the older one.
    await _log_strength_session(
        templates_api,
        now - timedelta(days=1),
        [
            (bench_id, 0, 1, 100.0),
            (bench_id, 0, 2, 100.0),
            (bench_id, 0, 3, 100.0),
            (bench_id, 0, 4, 105.0),
            (pullup_id, 1, 1, None),
            (bench_id, 2, 1, 80.0),
            (bench_id, 2, 2, 80.5),
        ],
        template_id=other_template_id,
    )
    await _log_strength_session(
        templates_api,
        now - timedelta(days=2),
        [(bench_id, 0, 1, 60.0), (pullup_id, 1, 1, 10.0)],
        template_id=template_id,
    )
    # The pull-up had no weight last time: the older 10 kg is not used.
    assert await _suggestions() == [
        [100.0, 100.0, 100.0],
        [None],
        [80.0, 80.5, 80.5],
        [None],
    ]


async def test_concurrent_template_creation_at_limit_yields_one_conflict(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    client, admin_conn = templates_api.client, templates_api.admin_conn
    user_id, headers = templates_api.users[0], templates_api.headers[0]
    bench_id = await _get_catalog_strength_exercise_id(admin_conn)
    await admin_conn.execute(
        "INSERT INTO app.workout_templates (user_id, name) "
        "SELECT %s, 'Template ' || n FROM generate_series(1, 49) AS n",
        (user_id,),
    )

    async def _create(name: str) -> httpx.Response:
        return await client.post(
            "/v1/workout-templates",
            headers=headers,
            json=_template_body(name, bench_id),
        )

    # Hold the user's lock until both requests wait for it, so they overlap.
    async with (
        asyncio.TaskGroup() as tasks,
        templates_api.pool.connection() as holder,
        holder.transaction(),
    ):
        await holder.execute(_LOCK_USER_TEMPLATE_LIMIT_SQL, (user_id,))
        requests = [
            tasks.create_task(_create(name)) for name in ("Race A", "Race B")
        ]
        await _wait_for_blocked_pids(admin_conn, holder.info.backend_pid, 2)

    created, rejected = sorted(
        (task.result() for task in requests), key=lambda resp: resp.status_code
    )
    assert (created.status_code, rejected.status_code) == (201, 409)
    limit_message = "You cannot have more than 50 workout templates."
    assert rejected.json()["error"]["message"] == limit_message
    listed = await client.get("/v1/workout-templates", headers=headers)
    assert len(listed.json()) == 50

    # The limit applies to creation only, and a deletion frees a slot.
    created_path = f"/v1/workout-templates/{created.json()['id']}"
    renamed = await client.put(
        created_path, headers=headers, json=_template_body("Renamed", bench_id)
    )
    assert renamed.status_code == 200
    assert (await client.delete(created_path, headers=headers)).status_code == 204
    assert (await _create("Race C")).status_code == 201


async def test_template_creation_wins_race_with_custom_exercise_deletion(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    client, admin_conn = templates_api.client, templates_api.admin_conn
    user_id, headers = templates_api.users[0], templates_api.headers[0]
    custom_id = await _seed_custom_exercise(admin_conn, user_id)

    # An uncommitted template with the same name stops the request at its
    # insert, after it has locked the exercise.
    async with (
        asyncio.TaskGroup() as tasks,
        templates_api.pool.connection() as holder,
        holder.transaction(force_rollback=True),
    ):
        await _set_rls_context(holder, user_id)
        await holder.execute(_INSERT_TEMPLATE, (uuid4(), user_id, "Race"))
        creation = tasks.create_task(
            client.post(
                "/v1/workout-templates",
                headers=headers,
                json=_template_body("Race", custom_id),
            )
        )
        (creation_pid,) = await _wait_for_blocked_pids(
            admin_conn, holder.info.backend_pid, 1
        )
        deletion = tasks.create_task(
            client.delete(f"/v1/exercises/{custom_id}", headers=headers)
        )
        await _wait_for_blocked_pids(admin_conn, creation_pid, 1)

    created = creation.result()
    assert created.status_code == 201
    assert deletion.result().status_code == 409
    assert deletion.result().json()["error"]["code"] == "conflict"
    fetched = await client.get(
        f"/v1/workout-templates/{created.json()['id']}", headers=headers
    )
    assert [ex["exercise_id"] for ex in fetched.json()["exercises"]] == [
        str(custom_id)
    ]


async def test_custom_exercise_deletion_wins_race_with_template_creation(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    client, admin_conn = templates_api.client, templates_api.admin_conn
    user_id, headers = templates_api.users[0], templates_api.headers[0]
    custom_id = await _seed_custom_exercise(admin_conn, user_id)
    bench_id = await _get_catalog_strength_exercise_id(admin_conn)

    async with (
        asyncio.TaskGroup() as tasks,
        templates_api.pool.connection() as holder,
        holder.transaction(),
    ):
        await _set_rls_context(holder, user_id)
        await holder.execute(
            "DELETE FROM app.exercises WHERE id = %s", (custom_id,)
        )
        creation = tasks.create_task(
            client.post(
                "/v1/workout-templates",
                headers=headers,
                json=_template_body("Race", bench_id, custom_id),
            )
        )
        await _wait_for_blocked_pids(admin_conn, holder.info.backend_pid, 1)

    rejected = creation.result()
    assert rejected.status_code == 422
    assert rejected.json()["error"]["details"] == [
        {
            "loc": ["body", "exercises", 1, "exercise_id"],
            "msg": "Exercise was not found or is not accessible.",
            "type": "value_error",
        }
    ]
    listed = await client.get("/v1/workout-templates", headers=headers)
    assert listed.json() == []


async def _create_template(
    api: _TemplatesApi, name: str, *, user_index: int = 0
) -> str:
    bench_id = await _get_catalog_strength_exercise_id(api.admin_conn)
    resp = await api.client.post(
        "/v1/workout-templates",
        headers=api.headers[user_index],
        json=_template_body(name, bench_id),
    )
    assert resp.status_code == 201
    return resp.json()["id"]


async def _session_body(api: _TemplatesApi, **extra: object) -> dict[str, Any]:
    bench_id = await _get_catalog_strength_exercise_id(api.admin_conn)
    return {
        "title": "Push Day",
        "performed_at": "2026-01-01T10:00:00Z",
        "sets": [
            {
                "exercise_id": str(bench_id),
                "entry_order": 0,
                "set_number": 1,
                "reps": 5,
            }
        ],
        **extra,
    }


async def _create_linked_session(api: _TemplatesApi, template_id: str) -> str:
    resp = await api.client.post(
        "/v1/workouts",
        headers=api.headers[0],
        json=await _session_body(api, template_id=template_id),
    )
    assert resp.status_code == 201
    assert resp.json()["template_id"] == template_id
    return resp.json()["id"]


async def _get_origin(api: _TemplatesApi, session_id: str) -> str | None:
    resp = await api.client.get(f"/v1/workouts/{session_id}", headers=api.headers[0])
    assert resp.status_code == 200
    return resp.json()["template_id"]


async def test_session_origin_on_create_update_and_duplicate(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    client, headers = templates_api.client, templates_api.headers[0]
    own_id = await _create_template(templates_api, "Own")
    deleted_id = await _create_template(templates_api, "Deleted")
    foreign_id = await _create_template(templates_api, "Foreign", user_index=1)
    deleted = await client.delete(
        f"/v1/workout-templates/{deleted_id}", headers=headers
    )
    assert deleted.status_code == 204

    # Deleted and foreign origins are saved without an origin and look the same.
    unlinked = []
    for template_id in (deleted_id, foreign_id):
        resp = await client.post(
            "/v1/workouts",
            headers=headers,
            json=await _session_body(templates_api, template_id=template_id),
        )
        assert resp.status_code == 201
        detail = resp.json()
        assert detail["template_id"] is None
        # Start the next save from the same state, so that records match too.
        removed = await client.delete(f"/v1/workouts/{detail['id']}", headers=headers)
        assert removed.status_code == 204
        for key in ("id", "created_at", "updated_at"):
            del detail[key]
        for item in detail["sets"]:
            del item["id"]
        unlinked.append(detail)
    assert unlinked[0] == unlinked[1]

    session_id = await _create_linked_session(templates_api, own_id)
    path = f"/v1/workouts/{session_id}"
    for value in (own_id, None):
        rejected = await client.put(
            path,
            headers=headers,
            json=await _session_body(templates_api, template_id=value),
        )
        assert rejected.status_code == 422
        (error,) = rejected.json()["error"]["details"]
        assert (error["loc"], error["type"]) == (
            ["body", "template_id"],
            "extra_forbidden",
        )
    assert await _get_origin(templates_api, session_id) == own_id
    edited = await client.put(
        path, headers=headers, json=await _session_body(templates_api, title="Edited")
    )
    assert edited.status_code == 200
    assert (edited.json()["title"], edited.json()["template_id"]) == ("Edited", own_id)

    # The copy counts as a use of the template.
    copy = await client.post(f"{path}/duplicate", headers=headers)
    assert copy.status_code == 201
    assert copy.json()["template_id"] == own_id
    listed = await client.get("/v1/workout-templates", headers=headers)
    (summary,) = listed.json()
    assert summary["last_used_at"] == copy.json()["performed_at"]

    deleted = await client.delete(f"/v1/workout-templates/{own_id}", headers=headers)
    assert deleted.status_code == 204
    copy_without_origin = await client.post(f"{path}/duplicate", headers=headers)
    assert copy_without_origin.status_code == 201
    assert copy_without_origin.json()["template_id"] is None


async def test_template_deletion_wins_race_with_session_create_and_duplicate(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    client, headers = templates_api.client, templates_api.headers[0]
    template_id = await _create_template(templates_api, "Race")
    session_id = await _create_linked_session(templates_api, template_id)
    body = await _session_body(templates_api, template_id=template_id)

    async with (
        asyncio.TaskGroup() as tasks,
        templates_api.pool.connection() as holder,
        holder.transaction(),
    ):
        await _set_rls_context(holder, templates_api.users[0])
        # Stop between the two locks of a deletion: the template is locked, its
        # sessions are not. A copy that had locked the source session first would
        # deadlock with the DELETE below.
        await holder.execute(
            "SELECT id FROM app.workout_templates WHERE id = %s FOR UPDATE",
            (template_id,),
        )
        duplication = tasks.create_task(
            client.post(f"/v1/workouts/{session_id}/duplicate", headers=headers)
        )
        creation = tasks.create_task(
            client.post("/v1/workouts", headers=headers, json=body)
        )
        await _wait_for_blocked_pids(
            templates_api.admin_conn, holder.info.backend_pid, 2
        )
        deleted = await holder.execute(
            "DELETE FROM app.workout_templates WHERE id = %s", (template_id,)
        )
        assert deleted.rowcount == 1

    for task in (duplication, creation):
        assert task.result().status_code == 201
        assert task.result().json()["template_id"] is None
        assert len(task.result().json()["sets"]) == 1
    assert await _get_origin(templates_api, session_id) is None


async def test_session_duplicate_wins_race_with_template_deletion(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    client, admin_conn = templates_api.client, templates_api.admin_conn
    headers = templates_api.headers[0]
    template_id = await _create_template(templates_api, "Race")
    session_id = await _create_linked_session(templates_api, template_id)

    # The locked source session stops the copy after it has locked the template.
    async with (
        asyncio.TaskGroup() as tasks,
        templates_api.pool.connection() as holder,
        holder.transaction(),
    ):
        await _set_rls_context(holder, templates_api.users[0])
        await holder.execute(
            "SELECT id FROM app.workout_sessions WHERE id = %s FOR UPDATE",
            (session_id,),
        )
        duplication = tasks.create_task(
            client.post(f"/v1/workouts/{session_id}/duplicate", headers=headers)
        )
        (duplication_pid,) = await _wait_for_blocked_pids(
            admin_conn, holder.info.backend_pid, 1
        )
        deletion = tasks.create_task(
            client.delete(f"/v1/workout-templates/{template_id}", headers=headers)
        )
        await _wait_for_blocked_pids(admin_conn, duplication_pid, 1)

    copy = duplication.result()
    assert copy.status_code == 201
    assert copy.json()["template_id"] == template_id
    assert deletion.result().status_code == 204
    # The deletion then clears the origin of both sessions.
    assert await _get_origin(templates_api, session_id) is None
    assert await _get_origin(templates_api, copy.json()["id"]) is None


async def test_session_duplicate_drops_origin_reassigned_before_source_lock(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    client, headers = templates_api.client, templates_api.headers[0]
    old_id = await _create_template(templates_api, "Old")
    new_id = await _create_template(templates_api, "New")
    session_id = await _create_linked_session(templates_api, old_id)

    # No API operation reassigns an origin, so do it directly.
    async with (
        asyncio.TaskGroup() as tasks,
        templates_api.pool.connection() as holder,
        holder.transaction(),
    ):
        await _set_rls_context(holder, templates_api.users[0])
        await holder.execute(
            "UPDATE app.workout_sessions SET template_id = %s WHERE id = %s",
            (new_id, session_id),
        )
        duplication = tasks.create_task(
            client.post(f"/v1/workouts/{session_id}/duplicate", headers=headers)
        )
        await _wait_for_blocked_pids(
            templates_api.admin_conn, holder.info.backend_pid, 1
        )

    assert duplication.result().status_code == 201
    assert duplication.result().json()["template_id"] is None
    assert await _get_origin(templates_api, session_id) == new_id


async def test_custom_exercise_used_only_by_template_is_protected(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    client, headers = templates_api.client, templates_api.headers[0]
    custom_id = await _seed_custom_exercise(
        templates_api.admin_conn, templates_api.users[0]
    )
    path = f"/v1/exercises/{custom_id}"
    body = {
        "name": "Custom Press",
        "modality": "strength",
        "muscle_group": "chest",
        "equipment": "dumbbell",
    }

    async def _is_in_use() -> bool:
        resp = await client.get(
            "/v1/exercises", headers=headers, params={"scope": "custom"}
        )
        assert resp.status_code == 200
        (exercise,) = resp.json()
        return exercise["is_in_use"]

    assert await _is_in_use() is False
    template = await client.post(
        "/v1/workout-templates",
        headers=headers,
        json=_template_body("Custom Day", custom_id),
    )
    assert template.status_code == 201
    assert await _is_in_use() is True

    metadata_edit = await client.put(path, headers=headers, json=body)
    assert metadata_edit.status_code == 200
    assert metadata_edit.json()["is_in_use"] is True
    modality_change = await client.put(
        path, headers=headers, json=body | {"modality": "cardio"}
    )
    assert modality_change.status_code == 409
    assert modality_change.json()["error"]["message"] == (
        "Cannot change modality of an exercise that is already used in workout "
        "sessions or templates."
    )
    rejected_deletion = await client.delete(path, headers=headers)
    assert rejected_deletion.status_code == 409
    assert rejected_deletion.json()["error"]["message"] == (
        "Cannot delete an exercise that is used in existing workout sessions or "
        "templates."
    )

    deleted_template = await client.delete(
        f"/v1/workout-templates/{template.json()['id']}", headers=headers
    )
    assert deleted_template.status_code == 204
    assert await _is_in_use() is False
    assert (await client.delete(path, headers=headers)).status_code == 204
