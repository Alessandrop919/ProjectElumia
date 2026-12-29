from datetime import UTC, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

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
from rls_helpers import _set_rls_context

pytestmark = pytest.mark.skipif(
    not is_local_supabase_postgres_reachable(),
    reason="Local Supabase PostgreSQL on 127.0.0.1:54322 is unreachable.",
)

_INSERT_BODY_DATA_SQL = (
    "INSERT INTO app.body_data "
    "(user_id, weight_kg, height_cm, birth_year, sex, activity_level, goal) "
    "VALUES (%s, %s, %s, %s, %s, %s, %s)"
)
_SELECT_BODY_DATA_SQL = (
    "SELECT user_id, weight_kg, height_cm, birth_year, sex, activity_level, goal "
    "FROM app.body_data"
)

_VALID_ROW: dict[str, Any] = {
    "weight_kg": Decimal("72.50"),
    "height_cm": Decimal("178.5"),
    "birth_year": 1994,
    "sex": "female",
    "activity_level": "moderately_active",
    "goal": "maintain",
}


def _body_data_params(user_id: UUID, **overrides: Any) -> tuple[object, ...]:
    row = {**_VALID_ROW, **overrides}
    return (
        user_id,
        row["weight_kg"],
        row["height_cm"],
        row["birth_year"],
        row["sex"],
        row["activity_level"],
        row["goal"],
    )


async def test_body_data_schema_zero_seeded_rows_and_all_nullable_row() -> None:
    """Table starts empty, forces RLS, cascades from auth.users, and allows all-NULL domain fields."""
    user_id = uuid4()

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        count_cur = await admin_conn.execute("SELECT count(*) FROM app.body_data")
        assert await count_cur.fetchone() == (0,)

        col_cur = await admin_conn.execute(
            "SELECT column_name, is_nullable FROM information_schema.columns "
            "WHERE table_schema = 'app' AND table_name = 'body_data' "
            "ORDER BY ordinal_position"
        )
        assert await col_cur.fetchall() == [
            ("user_id", "NO"),
            ("weight_kg", "YES"),
            ("height_cm", "YES"),
            ("birth_year", "YES"),
            ("sex", "YES"),
            ("activity_level", "YES"),
            ("goal", "YES"),
            ("created_at", "NO"),
            ("updated_at", "NO"),
        ]

        rls_cur = await admin_conn.execute(
            "SELECT c.relrowsecurity, c.relforcerowsecurity "
            "FROM pg_catalog.pg_class c "
            "JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace "
            "WHERE n.nspname = 'app' AND c.relname = 'body_data'"
        )
        assert await rls_cur.fetchone() == (True, True)

        fk_cur = await admin_conn.execute(
            "SELECT rn.nspname, rc.relname, c.confdeltype "
            "FROM pg_catalog.pg_constraint c "
            "JOIN pg_catalog.pg_class t ON t.oid = c.conrelid "
            "JOIN pg_catalog.pg_namespace tn ON tn.oid = t.relnamespace "
            "JOIN pg_catalog.pg_class rc ON rc.oid = c.confrelid "
            "JOIN pg_catalog.pg_namespace rn ON rn.oid = rc.relnamespace "
            "WHERE tn.nspname = 'app' AND t.relname = 'body_data' "
            "AND c.contype = 'f'"
        )
        assert await fk_cur.fetchall() == [("auth", "users", "c")]

        await seed_auth_user(admin_conn, user_id=user_id)
        try:
            async with (
                await psycopg.AsyncConnection.connect(
                    get_local_database_url(), autocommit=True
                ) as conn,
                conn.transaction(),
            ):
                await _set_rls_context(conn, user_id)
                await conn.execute(
                    "INSERT INTO app.body_data (user_id) VALUES (%s)",
                    (user_id,),
                )
                cur = await conn.execute(
                    "SELECT user_id, weight_kg, height_cm, birth_year, sex, "
                    "activity_level, goal, created_at, updated_at "
                    "FROM app.body_data WHERE user_id = %s",
                    (user_id,),
                )
                row = await cur.fetchone()
                assert row is not None
                assert row[:7] == (user_id, None, None, None, None, None, None)
                assert isinstance(row[7], datetime)
                assert isinstance(row[8], datetime)
        finally:
            await delete_auth_user(admin_conn, user_id)


async def test_body_data_check_constraint_boundaries_and_enum_values() -> None:
    """Exact limits and every valid enum value pass; one out-of-range/invalid field at a time fails."""
    user_id = uuid4()

    valid_cases: tuple[dict[str, Any], ...] = (
        {"weight_kg": Decimal("20.00")},
        {"weight_kg": Decimal("350.00")},
        {"height_cm": Decimal("100.0")},
        {"height_cm": Decimal("250.0")},
        {"birth_year": 1900},
        {"birth_year": 2100},
        {"sex": "female"},
        {"sex": "male"},
        {"sex": "prefer_not_to_say"},
        {"activity_level": "sedentary"},
        {"activity_level": "lightly_active"},
        {"activity_level": "moderately_active"},
        {"activity_level": "very_active"},
        {"activity_level": "extra_active"},
        {"goal": "lose"},
        {"goal": "maintain"},
        {"goal": "gain"},
    )

    invalid_cases: tuple[tuple[dict[str, Any], str], ...] = (
        ({"weight_kg": Decimal("19.99")}, "body_data_weight_kg_check"),
        ({"weight_kg": Decimal("350.01")}, "body_data_weight_kg_check"),
        ({"height_cm": Decimal("99.9")}, "body_data_height_cm_check"),
        ({"height_cm": Decimal("250.1")}, "body_data_height_cm_check"),
        ({"birth_year": 1899}, "body_data_birth_year_check"),
        ({"birth_year": 2101}, "body_data_birth_year_check"),
        ({"sex": "other"}, "body_data_sex_check"),
        ({"sex": ""}, "body_data_sex_check"),
        ({"sex": "Female"}, "body_data_sex_check"),
        ({"activity_level": "active"}, "body_data_activity_level_check"),
        ({"activity_level": ""}, "body_data_activity_level_check"),
        ({"goal": "cut"}, "body_data_goal_check"),
        ({"goal": ""}, "body_data_goal_check"),
    )

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_id)
        try:
            async with (
                await psycopg.AsyncConnection.connect(
                    get_local_database_url(), autocommit=True
                ) as conn,
                conn.transaction(),
            ):
                await _set_rls_context(conn, user_id)

                for overrides in valid_cases:
                    async with conn.transaction():
                        await conn.execute(
                            _INSERT_BODY_DATA_SQL,
                            _body_data_params(user_id, **overrides),
                        )
                        await conn.execute(
                            "DELETE FROM app.body_data WHERE user_id = %s",
                            (user_id,),
                        )

                for overrides, expected_constraint in invalid_cases:
                    with pytest.raises(pg_errors.CheckViolation) as exc_info:
                        async with conn.transaction():
                            await conn.execute(
                                _INSERT_BODY_DATA_SQL,
                                _body_data_params(user_id, **overrides),
                            )
                    assert exc_info.value.diag.constraint_name == expected_constraint
        finally:
            await delete_auth_user(admin_conn, user_id)


async def test_body_data_updated_at_trigger_advances_on_update() -> None:
    """set_app_body_data_updated_at advances updated_at on UPDATE while preserving created_at."""
    user_id = uuid4()
    initial_ts = datetime(2020, 1, 1, 0, 0, tzinfo=UTC)

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_id)
        try:
            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn:
                async with conn.transaction():
                    await _set_rls_context(conn, user_id)
                    await conn.execute(
                        "INSERT INTO app.body_data "
                        "(user_id, weight_kg, created_at, updated_at) "
                        "VALUES (%s, %s, %s, %s)",
                        (user_id, Decimal("70.00"), initial_ts, initial_ts),
                    )

                async with conn.transaction():
                    await _set_rls_context(conn, user_id)
                    updated = await conn.execute(
                        "UPDATE app.body_data SET weight_kg = %s WHERE user_id = %s",
                        (Decimal("71.25"), user_id),
                    )
                    assert updated.rowcount == 1
                    cur = await conn.execute(
                        "SELECT weight_kg, created_at, updated_at "
                        "FROM app.body_data WHERE user_id = %s",
                        (user_id,),
                    )
                    row = await cur.fetchone()
                    assert row is not None
                    weight_kg, created_at, updated_at = row
                    assert weight_kg == Decimal("71.25")
                    assert created_at == initial_ts
                    assert updated_at > initial_ts
        finally:
            await delete_auth_user(admin_conn, user_id)


async def test_body_data_two_user_rls_isolation() -> None:
    """Two users can SELECT/INSERT/UPDATE/DELETE only their own app.body_data row."""
    user_a = uuid4()
    user_b = uuid4()

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_a)
        await seed_auth_user(admin_conn, user_id=user_b)
        try:
            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn:
                # User A inserts, reads, and updates their own row.
                async with conn.transaction():
                    await _set_rls_context(conn, user_a)
                    await conn.execute(
                        _INSERT_BODY_DATA_SQL,
                        _body_data_params(user_a, weight_kg=Decimal("80.00")),
                    )
                    cur_a = await conn.execute(_SELECT_BODY_DATA_SQL)
                    assert await cur_a.fetchall() == [
                        _body_data_params(user_a, weight_kg=Decimal("80.00"))
                    ]

                    upd_a = await conn.execute(
                        "UPDATE app.body_data SET weight_kg = %s, sex = NULL "
                        "WHERE user_id = %s",
                        (Decimal("79.50"), user_a),
                    )
                    assert upd_a.rowcount == 1
                    cur_a_after = await conn.execute(_SELECT_BODY_DATA_SQL)
                    assert await cur_a_after.fetchall() == [
                        _body_data_params(
                            user_a, weight_kg=Decimal("79.50"), sex=None
                        )
                    ]

                # User B sees 0 rows initially, manages only their own row, and cannot
                # SELECT, INSERT, UPDATE, or DELETE User A's row.
                async with conn.transaction():
                    await _set_rls_context(conn, user_b)
                    cur_b_empty = await conn.execute(_SELECT_BODY_DATA_SQL)
                    assert await cur_b_empty.fetchall() == []

                    await conn.execute(
                        _INSERT_BODY_DATA_SQL,
                        _body_data_params(
                            user_b,
                            weight_kg=Decimal("65.00"),
                            sex="male",
                            goal="gain",
                        ),
                    )
                    cur_b = await conn.execute(_SELECT_BODY_DATA_SQL)
                    assert await cur_b.fetchall() == [
                        _body_data_params(
                            user_b,
                            weight_kg=Decimal("65.00"),
                            sex="male",
                            goal="gain",
                        )
                    ]

                    # Cross-user SELECT returns 0 rows.
                    cross_select = await conn.execute(
                        f"{_SELECT_BODY_DATA_SQL} WHERE user_id = %s",
                        (user_a,),
                    )
                    assert await cross_select.fetchall() == []

                    # Cross-user INSERT fails WITH CHECK.
                    with pytest.raises(
                        pg_errors.InsufficientPrivilege,
                        match="row-level security policy",
                    ):
                        async with conn.transaction():
                            await conn.execute(
                                _INSERT_BODY_DATA_SQL,
                                _body_data_params(user_a),
                            )

                    # Cross-user UPDATE targeting User A affects 0 rows.
                    cross_update = await conn.execute(
                        "UPDATE app.body_data SET weight_kg = %s WHERE user_id = %s",
                        (Decimal("50.00"), user_a),
                    )
                    assert cross_update.rowcount == 0

                    # Cross-user UPDATE trying to reassign own row to User A fails WITH CHECK.
                    with pytest.raises(
                        pg_errors.InsufficientPrivilege,
                        match="row-level security policy",
                    ):
                        async with conn.transaction():
                            await conn.execute(
                                "UPDATE app.body_data SET user_id = %s "
                                "WHERE user_id = %s",
                                (user_a, user_b),
                            )

                    # Cross-user DELETE targeting User A affects 0 rows.
                    cross_delete = await conn.execute(
                        "DELETE FROM app.body_data WHERE user_id = %s",
                        (user_a,),
                    )
                    assert cross_delete.rowcount == 0

                    # User B can delete their own row.
                    own_delete_b = await conn.execute(
                        "DELETE FROM app.body_data WHERE user_id = %s",
                        (user_b,),
                    )
                    assert own_delete_b.rowcount == 1
                    cur_b_deleted = await conn.execute(_SELECT_BODY_DATA_SQL)
                    assert await cur_b_deleted.fetchall() == []

                # User A's row is intact and User A can delete their own row.
                async with conn.transaction():
                    await _set_rls_context(conn, user_a)
                    cur_a_intact = await conn.execute(_SELECT_BODY_DATA_SQL)
                    assert await cur_a_intact.fetchall() == [
                        _body_data_params(
                            user_a, weight_kg=Decimal("79.50"), sex=None
                        )
                    ]
                    own_delete_a = await conn.execute(
                        "DELETE FROM app.body_data WHERE user_id = %s",
                        (user_a,),
                    )
                    assert own_delete_a.rowcount == 1
                    cur_a_deleted = await conn.execute(_SELECT_BODY_DATA_SQL)
                    assert await cur_a_deleted.fetchall() == []
        finally:
            await delete_auth_user(admin_conn, user_b)
            await delete_auth_user(admin_conn, user_a)


async def test_body_data_fail_closed_roles_and_missing_jwt() -> None:
    """Raw elumia_api, anon, and authenticated without JWT claims all fail closed."""
    user_id = uuid4()

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_id)
        try:
            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn:
                async with conn.transaction():
                    await _set_rls_context(conn, user_id)
                    await conn.execute(
                        _INSERT_BODY_DATA_SQL, _body_data_params(user_id)
                    )

                # authenticated without JWT claims (auth.uid() IS NULL) fails closed.
                async with conn.transaction():
                    await conn.execute(
                        "SELECT pg_catalog.set_config('request.jwt.claims', '', true), "
                        "pg_catalog.set_config('request.jwt.claim.sub', '', true)"
                    )
                    await conn.execute("SET LOCAL ROLE authenticated")
                    uid_cur = await conn.execute("SELECT auth.uid()")
                    assert await uid_cur.fetchone() == (None,)

                    sel = await conn.execute(_SELECT_BODY_DATA_SQL)
                    assert await sel.fetchall() == []

                    with pytest.raises(
                        pg_errors.InsufficientPrivilege,
                        match="row-level security policy",
                    ):
                        async with conn.transaction():
                            await conn.execute(
                                _INSERT_BODY_DATA_SQL,
                                _body_data_params(user_id),
                            )

                    upd = await conn.execute(
                        "UPDATE app.body_data SET weight_kg = 55.00"
                    )
                    assert upd.rowcount == 0
                    deleted = await conn.execute("DELETE FROM app.body_data")
                    assert deleted.rowcount == 0

                # Raw elumia_api (without SET LOCAL ROLE authenticated) fails closed.
                raw_statements: tuple[tuple[str, tuple[object, ...]], ...] = (
                    (_SELECT_BODY_DATA_SQL, ()),
                    (_INSERT_BODY_DATA_SQL, _body_data_params(user_id)),
                    ("UPDATE app.body_data SET weight_kg = 55.00", ()),
                    ("DELETE FROM app.body_data", ()),
                )
                for sql, params in raw_statements:
                    with pytest.raises(pg_errors.InsufficientPrivilege):
                        await conn.execute(sql, params)

            # anon fails closed on every operation.
            async with admin_conn.transaction():
                await admin_conn.execute("SET LOCAL ROLE anon")
                for sql, params in raw_statements:
                    with pytest.raises(pg_errors.InsufficientPrivilege):
                        async with admin_conn.transaction():
                            await admin_conn.execute(sql, params)

            # Stored row remains intact.
            cur = await admin_conn.execute(
                f"{_SELECT_BODY_DATA_SQL} WHERE user_id = %s",
                (user_id,),
            )
            assert await cur.fetchall() == [_body_data_params(user_id)]
        finally:
            await delete_auth_user(admin_conn, user_id)


async def test_body_data_cascades_on_account_deletion() -> None:
    """Deleting a user from auth.users removes only that user's app.body_data row."""
    deleted_user = uuid4()
    surviving_user = uuid4()

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=deleted_user)
        await seed_auth_user(admin_conn, user_id=surviving_user)
        try:
            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn:
                for uid in (deleted_user, surviving_user):
                    async with conn.transaction():
                        await _set_rls_context(conn, uid)
                        await conn.execute(
                            _INSERT_BODY_DATA_SQL, _body_data_params(uid)
                        )

            await delete_auth_user(admin_conn, deleted_user)

            del_cur = await admin_conn.execute(
                "SELECT count(*) FROM app.body_data WHERE user_id = %s",
                (deleted_user,),
            )
            assert await del_cur.fetchone() == (0,)

            surv_cur = await admin_conn.execute(
                "SELECT count(*) FROM app.body_data WHERE user_id = %s",
                (surviving_user,),
            )
            assert await surv_cur.fetchone() == (1,)
        finally:
            await delete_auth_user(admin_conn, surviving_user)
            await delete_auth_user(admin_conn, deleted_user)
