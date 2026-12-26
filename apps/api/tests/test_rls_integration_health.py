import json
from datetime import timedelta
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
from rls_helpers import (
    _HEALTH_END_AT,
    _HEALTH_START_AT,
    _INSERT_CONSENT,
    _INSERT_EXTERNAL_ACTIVITY,
    _INSERT_HEALTH_IMPORT,
    _INSERT_HEALTH_RECORD,
    _health_record_params,
    _set_rls_context,
)

pytestmark = pytest.mark.skipif(
    not is_local_supabase_postgres_reachable(),
    reason="Local Supabase PostgreSQL on 127.0.0.1:54322 is unreachable.",
)

_HEALTH_TABLES = (
    "app.health_data_consents",
    "app.health_records",
    "app.external_activities",
    "app.health_data_imports",
)


async def test_health_data_archive_rls_isolation_and_consent() -> None:
    """Health data is private per owner and needs consent for archive writes."""
    owner = uuid4()
    intruder = uuid4()
    record_id = uuid4()
    unprojected_record_id = uuid4()

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=owner)
        await seed_auth_user(admin_conn, user_id=intruder)
        try:
            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn:
                for table_name in _HEALTH_TABLES:
                    with pytest.raises(pg_errors.InsufficientPrivilege):
                        await conn.execute(f"SELECT * FROM {table_name} LIMIT 1")

                async with conn.transaction():
                    await _set_rls_context(conn, owner)
                    # No consent yet: the archive rejects writes.
                    with pytest.raises(
                        pg_errors.InsufficientPrivilege, match="row-level security policy"
                    ):
                        async with conn.transaction():
                            await conn.execute(
                                _INSERT_HEALTH_RECORD,
                                _health_record_params(record_id, owner),
                            )

                    await conn.execute(_INSERT_CONSENT, (owner,))
                    await conn.execute(
                        _INSERT_HEALTH_RECORD, _health_record_params(record_id, owner)
                    )
                    await conn.execute(
                        _INSERT_EXTERNAL_ACTIVITY,
                        (record_id, owner, "export", _HEALTH_START_AT, _HEALTH_END_AT),
                    )
                    await conn.execute(_INSERT_HEALTH_IMPORT, (owner, "export"))
                    for table_name in _HEALTH_TABLES:
                        cur = await conn.execute(f"SELECT user_id FROM {table_name}")
                        assert await cur.fetchall() == [(owner,)]
                    await conn.execute(
                        _INSERT_HEALTH_RECORD,
                        _health_record_params(unprojected_record_id, owner),
                    )

                    # Consent is inserted once and never changed.
                    for sql in (
                        "UPDATE app.health_data_consents SET consented_at = now()",
                        "DELETE FROM app.health_data_consents",
                    ):
                        with pytest.raises(
                            pg_errors.InsufficientPrivilege,
                            match="permission denied for table health_data_consents",
                        ):
                            async with conn.transaction():
                                await conn.execute(sql)

                # A later transaction advances updated_at through the trigger.
                async with conn.transaction():
                    await _set_rls_context(conn, owner)
                    for sql in (
                        "UPDATE app.health_records SET end_at = end_at WHERE id = %s",
                        (
                            "UPDATE app.external_activities SET distance_km = 5 "
                            "WHERE record_id = %s"
                        ),
                    ):
                        updated = await conn.execute(sql, (record_id,))
                        assert updated.rowcount == 1
                    updated = await conn.execute(
                        "UPDATE app.health_data_imports SET last_completed_at = now()"
                    )
                    assert updated.rowcount == 1
                    cur = await conn.execute(
                        "SELECT updated_at > created_at FROM app.health_records WHERE id = %s",
                        (record_id,),
                    )
                    assert await cur.fetchone() == (True,)

                    with pytest.raises(
                        pg_errors.InsufficientPrivilege, match="row-level security policy"
                    ):
                        async with conn.transaction():
                            await conn.execute(
                                "UPDATE app.health_records SET user_id = %s WHERE id = %s",
                                (intruder, record_id),
                            )

                async with conn.transaction():
                    await _set_rls_context(conn, intruder)
                    for table_name in _HEALTH_TABLES:
                        cur = await conn.execute(f"SELECT user_id FROM {table_name}")
                        assert await cur.fetchall() == []
                    for sql in (
                        "UPDATE app.health_records SET data_type = 'tampered'",
                        "UPDATE app.external_activities SET activity_type = 'other'",
                        "UPDATE app.health_data_imports SET last_completed_at = now()",
                        "DELETE FROM app.health_records",
                        "DELETE FROM app.external_activities",
                        "DELETE FROM app.health_data_imports",
                    ):
                        changed = await conn.execute(sql)
                        assert changed.rowcount == 0

                    await conn.execute(_INSERT_CONSENT, (intruder,))
                    rls_rejections = (
                        (_INSERT_CONSENT, (owner,)),
                        (_INSERT_HEALTH_RECORD, _health_record_params(uuid4(), owner)),
                        (
                            _INSERT_EXTERNAL_ACTIVITY,
                            (record_id, owner, "export", _HEALTH_START_AT, _HEALTH_END_AT),
                        ),
                        (_INSERT_HEALTH_IMPORT, (owner, "export")),
                    )
                    for sql, params in rls_rejections:
                        with pytest.raises(
                            pg_errors.InsufficientPrivilege,
                            match="row-level security policy",
                        ):
                            async with conn.transaction():
                                await conn.execute(sql, params)

                    # Foreign keys bypass RLS: only the composite key rejects this.
                    with pytest.raises(pg_errors.ForeignKeyViolation) as exc_info:
                        async with conn.transaction():
                            await conn.execute(
                                _INSERT_EXTERNAL_ACTIVITY,
                                (
                                    unprojected_record_id,
                                    intruder,
                                    "export",
                                    _HEALTH_START_AT,
                                    _HEALTH_END_AT,
                                ),
                            )
                    assert (
                        exc_info.value.diag.constraint_name
                        == "external_activities_record_owner_fk"
                    )

                # Without a consent row, inserts and updates are rejected again.
                await admin_conn.execute(
                    "DELETE FROM app.health_data_consents WHERE user_id = %s", (owner,)
                )
                async with conn.transaction():
                    await _set_rls_context(conn, owner)
                    for sql, params in (
                        (_INSERT_HEALTH_RECORD, _health_record_params(uuid4(), owner)),
                        (
                            "UPDATE app.health_records SET end_at = end_at WHERE id = %s",
                            (record_id,),
                        ),
                    ):
                        with pytest.raises(
                            pg_errors.InsufficientPrivilege,
                            match="row-level security policy",
                        ):
                            async with conn.transaction():
                                await conn.execute(sql, params)

                    # Owners can delete their own projection and import rows.
                    await conn.execute(
                        _INSERT_EXTERNAL_ACTIVITY,
                        (
                            unprojected_record_id,
                            owner,
                            "export",
                            _HEALTH_START_AT,
                            _HEALTH_END_AT,
                        ),
                    )
                    for sql, params in (
                        (
                            "DELETE FROM app.external_activities WHERE record_id = %s",
                            (unprojected_record_id,),
                        ),
                        ("DELETE FROM app.health_data_imports WHERE user_id = %s", (owner,)),
                    ):
                        deleted = await conn.execute(sql, params)
                        assert deleted.rowcount == 1

                    # Deleting an archive row removes its projection.
                    deleted = await conn.execute(
                        "DELETE FROM app.health_records WHERE id = %s", (record_id,)
                    )
                    assert deleted.rowcount == 1
                    cur = await conn.execute("SELECT count(*) FROM app.external_activities")
                    assert await cur.fetchone() == (0,)
        finally:
            await delete_auth_user(admin_conn, intruder)
            await delete_auth_user(admin_conn, owner)


_INSERT_CONSENT_VERSION = (
    "INSERT INTO app.health_data_consents (user_id, version) VALUES (%s, %s)"
)


async def test_health_consent_versions_gate_archive_writes() -> None:
    """Only the caller's own version 2 consent allows archive writes."""
    owner = uuid4()
    other = uuid4()
    record_id = uuid4()
    other_record_id = uuid4()
    update_record = "UPDATE app.health_records SET end_at = end_at WHERE id = %s"

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=owner)
        await seed_auth_user(admin_conn, user_id=other)
        try:
            # Rows written before the version 2 gate, for the UPDATE policy.
            for existing_id, user_id in ((record_id, owner), (other_record_id, other)):
                await admin_conn.execute(
                    _INSERT_HEALTH_RECORD, _health_record_params(existing_id, user_id)
                )

            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn:

                async def assert_writes_rejected(user_id: UUID, existing_id: UUID) -> None:
                    for sql, params in (
                        (_INSERT_HEALTH_RECORD, _health_record_params(uuid4(), user_id)),
                        (update_record, (existing_id,)),
                    ):
                        with pytest.raises(
                            pg_errors.InsufficientPrivilege,
                            match="row-level security policy",
                        ):
                            async with conn.transaction():
                                await conn.execute(sql, params)

                async with conn.transaction():
                    await _set_rls_context(conn, owner)
                    with pytest.raises(pg_errors.CheckViolation) as check_info:
                        async with conn.transaction():
                            await conn.execute(_INSERT_CONSENT_VERSION, (owner, 0))
                    assert (
                        check_info.value.diag.constraint_name
                        == "health_data_consents_version_check"
                    )
                    # The backfill default is gone: a version must be stated.
                    with pytest.raises(pg_errors.NotNullViolation) as null_info:
                        async with conn.transaction():
                            await conn.execute(
                                "INSERT INTO app.health_data_consents (user_id) VALUES (%s)",
                                (owner,),
                            )
                    assert null_info.value.diag.column_name == "version"

                    await conn.execute(_INSERT_CONSENT_VERSION, (owner, 1))
                    await assert_writes_rejected(owner, record_id)

                    await conn.execute(_INSERT_CONSENT_VERSION, (owner, 2))
                    await conn.execute(
                        _INSERT_HEALTH_RECORD, _health_record_params(uuid4(), owner)
                    )
                    updated = await conn.execute(update_record, (record_id,))
                    assert updated.rowcount == 1

                    with pytest.raises(pg_errors.UniqueViolation) as unique_info:
                        async with conn.transaction():
                            await conn.execute(_INSERT_CONSENT_VERSION, (owner, 2))
                    assert (
                        unique_info.value.diag.constraint_name
                        == "health_data_consents_pkey"
                    )
                    cur = await conn.execute(
                        "SELECT user_id, version FROM app.health_data_consents "
                        "ORDER BY version"
                    )
                    assert await cur.fetchall() == [(owner, 1), (owner, 2)]

                # Another user's version 2 is hidden and does not open the gate.
                async with conn.transaction():
                    await _set_rls_context(conn, other)
                    await conn.execute(_INSERT_CONSENT_VERSION, (other, 1))
                    cur = await conn.execute(
                        "SELECT user_id, version FROM app.health_data_consents"
                    )
                    assert await cur.fetchall() == [(other, 1)]
                    await assert_writes_rejected(other, other_record_id)
                    with pytest.raises(
                        pg_errors.InsufficientPrivilege, match="row-level security policy"
                    ):
                        async with conn.transaction():
                            await conn.execute(_INSERT_CONSENT_VERSION, (owner, 3))
        finally:
            await delete_auth_user(admin_conn, other)
            await delete_auth_user(admin_conn, owner)


async def test_health_data_archive_postgres_constraints() -> None:
    user_id = uuid4()
    record_id = uuid4()

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_id)
        try:
            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn, conn.transaction():
                await _set_rls_context(conn, user_id)
                await conn.execute(_INSERT_CONSENT, (user_id,))
                await conn.execute(
                    _INSERT_HEALTH_RECORD,
                    _health_record_params(record_id, user_id, source_record_id="uuid-1"),
                )
                # The same identifier is a different key under another data type,
                # and records without an end time are allowed.
                await conn.execute(
                    _INSERT_HEALTH_RECORD,
                    _health_record_params(
                        uuid4(),
                        user_id,
                        data_type="com.samsung.health.step_count",
                        source_record_id="uuid-1",
                        end_at=None,
                    ),
                )

                with pytest.raises(pg_errors.UniqueViolation) as unique_info:
                    async with conn.transaction():
                        await conn.execute(
                            _INSERT_HEALTH_RECORD,
                            _health_record_params(
                                uuid4(), user_id, source_record_id="uuid-1"
                            ),
                        )
                assert (
                    unique_info.value.diag.constraint_name
                    == "health_records_source_key_uq"
                )

                early = _HEALTH_START_AT - timedelta(seconds=1)
                invalid_records = (
                    ({"source": "health_connect"}, "health_records_source_check"),
                    ({"channel": "health_connect"}, "health_records_channel_check"),
                    ({"data_type": ""}, "health_records_data_type_check"),
                    ({"data_type": "x" * 129}, "health_records_data_type_check"),
                    ({"source_record_id": "x" * 129}, "health_records_source_record_id_check"),
                    ({"end_at": early}, "health_records_time_order_check"),
                    ({"payload": json.dumps({"row": []})}, "health_records_payload_check"),
                    # A missing `row` makes the check NULL, which must still fail.
                    ({"payload": json.dumps({})}, "health_records_payload_check"),
                    ({"payload": json.dumps({"row": "x"})}, "health_records_payload_check"),
                )
                for overrides, expected_constraint in invalid_records:
                    with pytest.raises(pg_errors.CheckViolation) as exc_info:
                        async with conn.transaction():
                            await conn.execute(
                                _INSERT_HEALTH_RECORD,
                                _health_record_params(uuid4(), user_id, **overrides),
                            )
                    assert exc_info.value.diag.constraint_name == expected_constraint

                invalid_activities = (
                    (
                        _INSERT_EXTERNAL_ACTIVITY,
                        (record_id, user_id, "health_connect", _HEALTH_START_AT, _HEALTH_END_AT),
                        "external_activities_channel_check",
                    ),
                    (
                        _INSERT_EXTERNAL_ACTIVITY,
                        (record_id, user_id, "export", _HEALTH_START_AT, early),
                        "external_activities_time_order_check",
                    ),
                    (
                        _INSERT_HEALTH_IMPORT,
                        (user_id, "health_connect"),
                        "health_data_imports_channel_check",
                    ),
                )
                for sql, params, expected_constraint in invalid_activities:
                    with pytest.raises(pg_errors.CheckViolation) as exc_info:
                        async with conn.transaction():
                            await conn.execute(sql, params)
                    assert exc_info.value.diag.constraint_name == expected_constraint
        finally:
            await delete_auth_user(admin_conn, user_id)


async def test_health_data_archive_cascades_on_account_deletion() -> None:
    user_id = uuid4()
    record_id = uuid4()

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_id)
        try:
            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn, conn.transaction():
                await _set_rls_context(conn, user_id)
                await conn.execute(_INSERT_CONSENT, (user_id,))
                await conn.execute(
                    _INSERT_HEALTH_RECORD, _health_record_params(record_id, user_id)
                )
                await conn.execute(
                    _INSERT_EXTERNAL_ACTIVITY,
                    (record_id, user_id, "export", _HEALTH_START_AT, _HEALTH_END_AT),
                )
                await conn.execute(_INSERT_HEALTH_IMPORT, (user_id, "export"))
        finally:
            await delete_auth_user(admin_conn, user_id)

        for table_name in _HEALTH_TABLES:
            cur = await admin_conn.execute(
                f"SELECT count(*) FROM {table_name} WHERE user_id = %s", (user_id,)
            )
            assert await cur.fetchone() == (0,)


_INSERT_ARCHIVE_IMPORT = (
    "INSERT INTO app.health_archive_imports (user_id, generation) VALUES (%s, %s)"
)


async def test_health_archive_imports_rls_pk_and_cascade() -> None:
    """The import generation is owner-only, one per user, and cascades."""
    owner = uuid4()
    intruder = uuid4()
    generation = uuid4()

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=owner)
        await seed_auth_user(admin_conn, user_id=intruder)
        try:
            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn:
                # elumia_api without SET ROLE authenticated has no grants.
                with pytest.raises(pg_errors.InsufficientPrivilege):
                    await conn.execute("SELECT * FROM app.health_archive_imports")

                async with conn.transaction():
                    await _set_rls_context(conn, owner)
                    await conn.execute(_INSERT_ARCHIVE_IMPORT, (owner, generation))
                    cur = await conn.execute(
                        "SELECT user_id, generation, started_at IS NOT NULL "
                        "FROM app.health_archive_imports"
                    )
                    assert await cur.fetchall() == [(owner, generation, True)]

                    # A second row for the same user is refused by the primary key.
                    with pytest.raises(pg_errors.UniqueViolation):
                        async with conn.transaction():
                            await conn.execute(_INSERT_ARCHIVE_IMPORT, (owner, uuid4()))

                    new_generation = uuid4()
                    updated = await conn.execute(
                        "UPDATE app.health_archive_imports SET generation = %s",
                        (new_generation,),
                    )
                    assert updated.rowcount == 1

                async with conn.transaction():
                    await _set_rls_context(conn, intruder)
                    cur = await conn.execute(
                        "SELECT user_id FROM app.health_archive_imports"
                    )
                    assert await cur.fetchall() == []
                    for sql in (
                        "UPDATE app.health_archive_imports SET generation = gen_random_uuid()",
                        "DELETE FROM app.health_archive_imports",
                    ):
                        changed = await conn.execute(sql)
                        assert changed.rowcount == 0
                    with pytest.raises(
                        pg_errors.InsufficientPrivilege,
                        match="row-level security policy",
                    ):
                        async with conn.transaction():
                            await conn.execute(
                                _INSERT_ARCHIVE_IMPORT, (owner, uuid4())
                            )

                async with conn.transaction():
                    await _set_rls_context(conn, owner)
                    deleted = await conn.execute(
                        "DELETE FROM app.health_archive_imports WHERE user_id = %s",
                        (owner,),
                    )
                    assert deleted.rowcount == 1
                    await conn.execute(_INSERT_ARCHIVE_IMPORT, (owner, uuid4()))
        finally:
            await delete_auth_user(admin_conn, intruder)
            await delete_auth_user(admin_conn, owner)

        cur = await admin_conn.execute(
            "SELECT count(*) FROM app.health_archive_imports WHERE user_id = %s",
            (owner,),
        )
        assert await cur.fetchone() == (0,)
