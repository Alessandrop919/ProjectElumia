import asyncio
import hashlib
import re
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

import httpx
import psycopg
import pytest
from conftest import (
    TEST_JWKS_URL,
    TEST_JWT_AUDIENCE,
    TEST_JWT_ISSUER,
    ES256KeyPair,
    FakeClock,
    delete_auth_user,
    get_local_admin_database_url,
    get_local_database_url,
    is_local_supabase_postgres_reachable,
    make_es256_token,
    seed_auth_user,
)
from psycopg import errors as pg_errors
from psycopg_pool import AsyncConnectionPool

from api.auth.jwks import JWKSClient
from api.main import create_app
from api.schemas.profile import validate_and_normalize_dicebear_url

_DEFAULT_AVATAR_URL_PATTERN = re.compile(
    r"^https://api\.dicebear\.com/9\.x/bottts-neutral/png\?seed=[0-9a-f]{16}&size=128$"
)

pytestmark = pytest.mark.skipif(
    not is_local_supabase_postgres_reachable(),
    reason="Local Supabase PostgreSQL on 127.0.0.1:54322 is unreachable.",
)


async def test_elumia_api_fails_closed_without_set_local_role() -> None:
    async with await psycopg.AsyncConnection.connect(
        get_local_database_url(), autocommit=True
    ) as conn:
        with pytest.raises(pg_errors.InsufficientPrivilege):
            await conn.execute("SELECT * FROM app.profiles LIMIT 1")


async def test_rls_user_isolation_updated_at_trigger_and_cascade_delete(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    jwks_client = JWKSClient(
        jwks_url=TEST_JWKS_URL,
        issuer=TEST_JWT_ISSUER,
        audience=TEST_JWT_AUDIENCE,
        transport=transport,
        clock=fake_clock,
    )
    pool = AsyncConnectionPool(
        conninfo=get_local_database_url(),
        open=False,
        min_size=1,
        max_size=2,
        timeout=5.0,
        kwargs={
            "prepare_threshold": None,
            "options": "-c statement_timeout=5000",
        },
    )
    await pool.open()

    test_app = create_app()
    test_app.state.jwks_client = jwks_client
    test_app.state.db_pool = pool

    user_a = uuid4()
    user_b = uuid4()

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_a)
        await seed_auth_user(admin_conn, user_id=user_b)

        try:
            token_a = make_es256_token(es256_keypair, sub=str(user_a))
            token_b = make_es256_token(es256_keypair, sub=str(user_b))
            headers_a = {"Authorization": f"Bearer {token_a}"}
            headers_b = {"Authorization": f"Bearer {token_b}"}

            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=test_app),
                base_url="http://testserver",
            ) as client:
                # 1. User A starts in needs_profile and creates profile.
                me_a_initial = await client.get("/v1/me", headers=headers_a)
                assert me_a_initial.status_code == 200
                assert me_a_initial.json()["onboarding_state"] == "needs_profile"

                put_a = await client.put(
                    "/v1/me/profile",
                    headers=headers_a,
                    json={
                        "display_name": "Alice",
                        "locale": "en-US",
                        "timezone": "America/New_York",
                        "unit_system": "imperial",
                        "weekly_workout_target": 6,
                        "daily_step_target": 12000,
                    },
                )
                assert put_a.status_code == 200
                created_profile = put_a.json()["profile"]
                updated_at_first = created_profile["updated_at"]
                assert _DEFAULT_AVATAR_URL_PATTERN.fullmatch(
                    created_profile["avatar_url"]
                )
                assert created_profile["theme_mode"] == "system"
                assert created_profile["dark_theme"] == "umbra"
                assert created_profile["light_theme"] == "aphelion"
                assert "accent_color" not in created_profile
                assert created_profile["weekly_workout_target"] == 6
                assert created_profile["daily_step_target"] == 12000

                # 2. User B cannot see User A's profile.
                me_b = await client.get("/v1/me", headers=headers_b)
                assert me_b.status_code == 200
                assert me_b.json()["onboarding_state"] == "needs_profile"
                assert me_b.json()["profile"] is None

                # 3. Direct SQL as User B under RLS cannot SELECT, UPDATE, or INSERT User A's row.
                async with pool.connection() as conn, conn.transaction():
                    await conn.execute(
                        "SELECT pg_catalog.set_config('request.jwt.claims', %s, true), "
                        "pg_catalog.set_config('request.jwt.claim.sub', %s, true)",
                        (
                            f'{{"sub": "{user_b}", "role": "authenticated", "aud": "authenticated"}}',
                            str(user_b),
                        ),
                    )
                    await conn.execute("SET LOCAL ROLE authenticated")
                    cur_select = await conn.execute(
                        "SELECT id, avatar_url, theme_mode, dark_theme, light_theme FROM app.profiles WHERE id = %s",
                        (user_a,),
                    )
                    assert await cur_select.fetchall() == []

                    cur_update = await conn.execute(
                        "UPDATE app.profiles "
                        "SET display_name = 'Tampered', "
                        "avatar_url = 'https://api.dicebear.com/9.x/shapes/png?seed=tamper&size=128', "
                        "theme_mode = 'dark', "
                        "dark_theme = 'kepler', "
                        "light_theme = 'ares', "
                        "weekly_workout_target = 1, "
                        "daily_step_target = 1000 "
                        "WHERE id = %s",
                        (user_a,),
                    )
                    assert cur_update.rowcount == 0

                    cur_targets = await conn.execute(
                        "SELECT weekly_workout_target, daily_step_target "
                        "FROM app.profiles WHERE id = %s",
                        (user_a,),
                    )
                    assert await cur_targets.fetchall() == []

                    with pytest.raises(pg_errors.InsufficientPrivilege):
                        async with conn.transaction():
                            await conn.execute(
                                "INSERT INTO app.profiles "
                                "(id, display_name, avatar_url, theme_mode, dark_theme, light_theme) "
                                "VALUES (%s, 'Intruder', "
                                "'https://api.dicebear.com/9.x/shapes/png?seed=intruder&size=128', "
                                "'dark', 'kepler', 'ares')",
                                (user_a,),
                            )

                # 4. Updating User A persists canonical avatar_url, theme_mode, dark_theme, and light_theme,
                #    and a subsequent partial update preserves omitted fields while advancing updated_at.
                await asyncio.sleep(0.05)
                put_a_appearance = await client.put(
                    "/v1/me/profile",
                    headers=headers_a,
                    json={
                        "display_name": "Alice",
                        "avatar_url": "https://api.dicebear.com/9.x/lorelei/png?seed=AliceSeed_1",
                        "theme_mode": "dark",
                        "dark_theme": "betelgeuse",
                        "light_theme": "solstice",
                    },
                )
                assert put_a_appearance.status_code == 200
                appearance_profile = put_a_appearance.json()["profile"]
                assert (
                    appearance_profile["avatar_url"]
                    == "https://api.dicebear.com/9.x/lorelei/png?seed=AliceSeed_1&size=128"
                )
                assert appearance_profile["theme_mode"] == "dark"
                assert appearance_profile["dark_theme"] == "betelgeuse"
                assert appearance_profile["light_theme"] == "solstice"
                assert appearance_profile["updated_at"] > updated_at_first

                # Legacy accent_color / invalid space theme payloads fail closed with 422 without altering persisted row.
                legacy_reject = await client.put(
                    "/v1/me/profile",
                    headers=headers_a,
                    json={"display_name": "Alice", "accent_color": "indigo"},
                )
                assert legacy_reject.status_code == 422
                assert legacy_reject.json()["error"]["code"] == "validation_error"

                await asyncio.sleep(0.05)
                put_a_update = await client.put(
                    "/v1/me/profile",
                    headers=headers_a,
                    json={"display_name": "Alice Updated"},
                )
                assert put_a_update.status_code == 200
                updated_profile = put_a_update.json()["profile"]
                assert updated_profile["display_name"] == "Alice Updated"
                assert updated_profile["locale"] == "en-US"
                assert updated_profile["timezone"] == "America/New_York"
                assert updated_profile["unit_system"] == "imperial"
                assert (
                    updated_profile["avatar_url"]
                    == "https://api.dicebear.com/9.x/lorelei/png?seed=AliceSeed_1&size=128"
                )
                assert updated_profile["theme_mode"] == "dark"
                assert updated_profile["dark_theme"] == "betelgeuse"
                assert updated_profile["light_theme"] == "solstice"
                assert updated_profile["updated_at"] > appearance_profile["updated_at"]
                # Omitted targets keep the stored values; User B's write was blocked.
                assert updated_profile["weekly_workout_target"] == 6
                assert updated_profile["daily_step_target"] == 12000

            # 5. Deleting User A in auth.users cascades to app.profiles.
            await delete_auth_user(admin_conn, user_a)
            cur_after_delete = await admin_conn.execute(
                "SELECT count(*) FROM app.profiles WHERE id = %s",
                (user_a,),
            )
            row = await cur_after_delete.fetchone()
            assert row is not None and row[0] == 0
        finally:
            await delete_auth_user(admin_conn, user_a)
            await delete_auth_user(admin_conn, user_b)
            await pool.close()
            await jwks_client.aclose()


async def test_single_connection_pool_resets_rls_context_between_users(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    jwks_client = JWKSClient(
        jwks_url=TEST_JWKS_URL,
        issuer=TEST_JWT_ISSUER,
        audience=TEST_JWT_AUDIENCE,
        transport=transport,
        clock=fake_clock,
    )
    pool = AsyncConnectionPool(
        conninfo=get_local_database_url(),
        open=False,
        min_size=1,
        max_size=1,
        timeout=5.0,
        kwargs={
            "prepare_threshold": None,
            "options": "-c statement_timeout=5000",
        },
    )
    await pool.open()

    test_app = create_app()
    test_app.state.jwks_client = jwks_client
    test_app.state.db_pool = pool

    user_a = uuid4()
    user_b = uuid4()

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_a)
        await seed_auth_user(admin_conn, user_id=user_b)

        try:
            headers_a = {
                "Authorization": f"Bearer {make_es256_token(es256_keypair, sub=str(user_a))}"
            }
            headers_b = {
                "Authorization": f"Bearer {make_es256_token(es256_keypair, sub=str(user_b))}"
            }

            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=test_app),
                base_url="http://testserver",
            ) as client:
                resp_a1 = await client.put(
                    "/v1/me/profile",
                    headers=headers_a,
                    json={
                        "display_name": "Pool User A",
                        "avatar_url": "https://api.dicebear.com/9.x/thumbs/png?seed=PoolSeedA&size=128",
                        "theme_mode": "dark",
                        "dark_theme": "cassiopeia",
                        "light_theme": "lyra",
                    },
                )
                assert resp_a1.status_code == 200

                resp_b1 = await client.put(
                    "/v1/me/profile",
                    headers=headers_b,
                    json={
                        "display_name": "Pool User B",
                        "avatar_url": "https://api.dicebear.com/9.x/identicon/png?seed=PoolSeedB&size=128",
                        "theme_mode": "light",
                        "dark_theme": "europa",
                        "light_theme": "aurora",
                    },
                )
                assert resp_b1.status_code == 200

                # Consecutive requests reuse the single pooled connection without leaking auth.uid().
                me_a = await client.get("/v1/me", headers=headers_a)
                me_b = await client.get("/v1/me", headers=headers_b)
                me_a_again = await client.get("/v1/me", headers=headers_a)

                assert me_a.status_code == 200
                assert me_a.json()["profile"]["display_name"] == "Pool User A"
                assert (
                    me_a.json()["profile"]["avatar_url"]
                    == "https://api.dicebear.com/9.x/thumbs/png?seed=PoolSeedA&size=128"
                )
                assert me_a.json()["profile"]["theme_mode"] == "dark"
                assert me_a.json()["profile"]["dark_theme"] == "cassiopeia"
                assert me_a.json()["profile"]["light_theme"] == "lyra"

                assert me_b.status_code == 200
                assert me_b.json()["profile"]["display_name"] == "Pool User B"
                assert (
                    me_b.json()["profile"]["avatar_url"]
                    == "https://api.dicebear.com/9.x/identicon/png?seed=PoolSeedB&size=128"
                )
                assert me_b.json()["profile"]["theme_mode"] == "light"
                assert me_b.json()["profile"]["dark_theme"] == "europa"
                assert me_b.json()["profile"]["light_theme"] == "aurora"

                assert me_a_again.status_code == 200
                assert me_a_again.json()["profile"]["display_name"] == "Pool User A"
                assert me_a_again.json()["profile"]["theme_mode"] == "dark"
                assert me_a_again.json()["profile"]["dark_theme"] == "cassiopeia"
                assert me_a_again.json()["profile"]["light_theme"] == "lyra"
        finally:
            await delete_auth_user(admin_conn, user_a)
            await delete_auth_user(admin_conn, user_b)
            await pool.close()
            await jwks_client.aclose()


async def test_postgres_check_constraints_reject_invalid_avatar_and_space_themes() -> (
    None
):
    pool = AsyncConnectionPool(
        conninfo=get_local_database_url(),
        open=False,
        min_size=1,
        max_size=1,
        timeout=5.0,
        kwargs={
            "prepare_threshold": None,
            "options": "-c statement_timeout=5000",
        },
    )
    await pool.open()
    user_id = uuid4()

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        col_cur = await admin_conn.execute(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_schema = 'app' AND table_name = 'profiles' "
            "AND column_name IN ('accent_color', 'dark_theme', 'light_theme')"
        )
        columns = {row[0] for row in await col_cur.fetchall()}
        assert columns == {"dark_theme", "light_theme"}

        constraint_cur = await admin_conn.execute(
            "SELECT conname FROM pg_catalog.pg_constraint "
            "WHERE conrelid = 'app.profiles'::regclass "
            "AND conname IN ('profiles_accent_color_check', 'profiles_dark_theme_check', 'profiles_light_theme_check')"
        )
        constraints = {row[0] for row in await constraint_cur.fetchall()}
        assert constraints == {
            "profiles_dark_theme_check",
            "profiles_light_theme_check",
        }

        await seed_auth_user(admin_conn, user_id=user_id)
        try:
            async with pool.connection() as conn, conn.transaction():
                await conn.execute(
                    "SELECT pg_catalog.set_config('request.jwt.claims', %s, true), "
                    "pg_catalog.set_config('request.jwt.claim.sub', %s, true)",
                    (
                        f'{{"sub": "{user_id}", "role": "authenticated", "aud": "authenticated"}}',
                        str(user_id),
                    ),
                )
                await conn.execute("SET LOCAL ROLE authenticated")

                insert_url_sql = (
                    "INSERT INTO app.profiles (id, display_name, avatar_url) "
                    "VALUES (%s, 'Check Test', %s)"
                )
                insert_theme_sql = (
                    "INSERT INTO app.profiles (id, display_name, avatar_url, theme_mode) "
                    "VALUES (%s, 'Check Test', "
                    "'https://api.dicebear.com/9.x/shapes/png?seed=valid&size=128', %s)"
                )
                insert_dark_theme_sql = (
                    "INSERT INTO app.profiles (id, display_name, avatar_url, dark_theme) "
                    "VALUES (%s, 'Check Test', "
                    "'https://api.dicebear.com/9.x/shapes/png?seed=valid&size=128', %s)"
                )
                insert_light_theme_sql = (
                    "INSERT INTO app.profiles (id, display_name, avatar_url, light_theme) "
                    "VALUES (%s, 'Check Test', "
                    "'https://api.dicebear.com/9.x/shapes/png?seed=valid&size=128', %s)"
                )

                invalid_inserts = (
                    (
                        insert_url_sql,
                        (
                            user_id,
                            "http://api.dicebear.com/9.x/bottts-neutral/png?seed=abc&size=128",
                        ),
                        "profiles_avatar_url_dicebear_check",
                    ),
                    (
                        insert_url_sql,
                        (
                            user_id,
                            "https://api.dicebear.com/9.x/bottts-neutral/svg?seed=abc&size=128",
                        ),
                        "profiles_avatar_url_dicebear_check",
                    ),
                    (
                        insert_url_sql,
                        (
                            user_id,
                            "https://api.dicebear.com/9.x/bottts-neutral/png?seed=abc",
                        ),
                        "profiles_avatar_url_dicebear_check",
                    ),
                    (
                        insert_url_sql,
                        (
                            user_id,
                            "https://api.dicebear.com/9.x/adventurer/png?seed=abc&size=128",
                        ),
                        "profiles_avatar_url_dicebear_check",
                    ),
                    (
                        insert_url_sql,
                        (
                            user_id,
                            "https://evil.example/9.x/bottts-neutral/png?seed=abc&size=128",
                        ),
                        "profiles_avatar_url_dicebear_check",
                    ),
                    (
                        insert_theme_sql,
                        (user_id, "midnight"),
                        "profiles_theme_mode_check",
                    ),
                    (
                        insert_dark_theme_sql,
                        (user_id, "indigo"),
                        "profiles_dark_theme_check",
                    ),
                    (
                        insert_dark_theme_sql,
                        (user_id, "aphelion"),
                        "profiles_dark_theme_check",
                    ),
                    (
                        insert_light_theme_sql,
                        (user_id, "indigo"),
                        "profiles_light_theme_check",
                    ),
                    (
                        insert_light_theme_sql,
                        (user_id, "umbra"),
                        "profiles_light_theme_check",
                    ),
                )
                for sql, params, expected_constraint in invalid_inserts:
                    with pytest.raises(pg_errors.CheckViolation) as exc_info:
                        async with conn.transaction():
                            await conn.execute(sql, params)
                    assert exc_info.value.diag.constraint_name == expected_constraint

                # Valid INSERT succeeds with DB defaults ('system', 'umbra', 'aphelion') and
                # subsequent invalid UPDATEs are also blocked by CHECK constraints.
                default_cur = await conn.execute(
                    "INSERT INTO app.profiles (id, display_name, avatar_url) "
                    "VALUES (%s, 'Check Test', "
                    "'https://api.dicebear.com/9.x/shapes/png?seed=valid&size=128') "
                    "RETURNING theme_mode, dark_theme, light_theme, "
                    "weekly_workout_target, daily_step_target",
                    (user_id,),
                )
                assert await default_cur.fetchone() == (
                    "system",
                    "umbra",
                    "aphelion",
                    4,
                    8000,
                )

                invalid_updates = (
                    (
                        "UPDATE app.profiles SET avatar_url = %s WHERE id = %s",
                        ("https://evil.example/a.png", user_id),
                        "profiles_avatar_url_dicebear_check",
                    ),
                    (
                        "UPDATE app.profiles SET theme_mode = %s WHERE id = %s",
                        ("sepia", user_id),
                        "profiles_theme_mode_check",
                    ),
                    (
                        "UPDATE app.profiles SET dark_theme = %s WHERE id = %s",
                        ("neon", user_id),
                        "profiles_dark_theme_check",
                    ),
                    (
                        "UPDATE app.profiles SET dark_theme = %s WHERE id = %s",
                        ("solstice", user_id),
                        "profiles_dark_theme_check",
                    ),
                    (
                        "UPDATE app.profiles SET light_theme = %s WHERE id = %s",
                        ("neon", user_id),
                        "profiles_light_theme_check",
                    ),
                    (
                        "UPDATE app.profiles SET light_theme = %s WHERE id = %s",
                        ("kepler", user_id),
                        "profiles_light_theme_check",
                    ),
                    (
                        "UPDATE app.profiles SET weekly_workout_target = %s WHERE id = %s",
                        (0, user_id),
                        "profiles_weekly_workout_target_check",
                    ),
                    (
                        "UPDATE app.profiles SET weekly_workout_target = %s WHERE id = %s",
                        (15, user_id),
                        "profiles_weekly_workout_target_check",
                    ),
                    (
                        "UPDATE app.profiles SET daily_step_target = %s WHERE id = %s",
                        (999, user_id),
                        "profiles_daily_step_target_check",
                    ),
                    (
                        "UPDATE app.profiles SET daily_step_target = %s WHERE id = %s",
                        (50001, user_id),
                        "profiles_daily_step_target_check",
                    ),
                )
                for sql, params, expected_constraint in invalid_updates:
                    with pytest.raises(pg_errors.CheckViolation) as exc_info:
                        async with conn.transaction():
                            await conn.execute(sql, params)
                    assert exc_info.value.diag.constraint_name == expected_constraint
        finally:
            await delete_auth_user(admin_conn, user_id)
            await pool.close()


async def test_deterministic_sha256_backfill_preserves_historical_updated_at() -> None:
    user_id = uuid4()
    historical_ts = datetime(2025, 1, 1, 0, 0, 0, tzinfo=UTC)
    expected_seed = hashlib.sha256(f"elumia-avatar-v1:{user_id}".encode()).hexdigest()[
        :16
    ]
    expected_url = (
        f"https://api.dicebear.com/9.x/bottts-neutral/png?seed={expected_seed}&size=128"
    )

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_id)
        try:
            async with admin_conn.transaction():
                await admin_conn.execute(
                    "INSERT INTO app.profiles "
                    "(id, display_name, avatar_url, created_at, updated_at) "
                    "VALUES (%s, 'Historical User', "
                    "'https://api.dicebear.com/9.x/shapes/png?seed=placeholder&size=128', "
                    "%s, %s)",
                    (user_id, historical_ts, historical_ts),
                )

                await admin_conn.execute(
                    "ALTER TABLE app.profiles DISABLE TRIGGER set_app_profiles_updated_at"
                )
                cur = await admin_conn.execute(
                    """
                    UPDATE app.profiles
                    SET avatar_url = 'https://api.dicebear.com/9.x/bottts-neutral/png?seed='
                        || pg_catalog.substr(
                            pg_catalog.encode(
                                pg_catalog.sha256(
                                    pg_catalog.convert_to('elumia-avatar-v1:' || id::text, 'UTF8')
                                ),
                                'hex'
                            ),
                            1,
                            16
                        )
                        || '&size=128'
                    WHERE id = %s
                    RETURNING avatar_url, updated_at
                    """,
                    (user_id,),
                )
                backfilled_row = await cur.fetchone()
                await admin_conn.execute(
                    "ALTER TABLE app.profiles ENABLE TRIGGER set_app_profiles_updated_at"
                )

                assert backfilled_row is not None
                backfilled_url, backfilled_updated_at = backfilled_row
                assert backfilled_url == expected_url
                assert (
                    validate_and_normalize_dicebear_url(backfilled_url) == expected_url
                )
                assert backfilled_updated_at == historical_ts

                trig_cur = await admin_conn.execute(
                    "SELECT tgenabled FROM pg_catalog.pg_trigger "
                    "WHERE tgname = 'set_app_profiles_updated_at'"
                )
                trig_row = await trig_cur.fetchone()
                assert trig_row is not None and trig_row[0] == "O"

                # Subsequent update after re-enabling trigger advances updated_at normally.
                after_cur = await admin_conn.execute(
                    "UPDATE app.profiles SET display_name = 'Post Backfill' "
                    "WHERE id = %s RETURNING updated_at",
                    (user_id,),
                )
                after_row = await after_cur.fetchone()
                assert after_row is not None and after_row[0] > historical_ts
        finally:
            await delete_auth_user(admin_conn, user_id)
