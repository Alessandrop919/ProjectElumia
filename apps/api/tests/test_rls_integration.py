import asyncio
import hashlib
import json
import re
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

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
from api.routers.nutrition_diary import _LOCK_USER_DAY_ENTRIES_SQL
from api.routers.nutrition_foods import _LOCK_USER_CUSTOM_FOODS_SQL
from api.routers.saved_meals import _LOCK_USER_SAVED_MEALS_SQL
from api.routers.workout_templates import _LOCK_USER_TEMPLATE_LIMIT_SQL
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


async def _set_rls_context(
    conn: psycopg.AsyncConnection[Any],
    user_id: UUID,
) -> None:
    """Apply transaction-scoped Supabase JWT claims and switch to authenticated role."""
    claims_json = json.dumps(
        {
            "sub": str(user_id),
            "role": "authenticated",
            "aud": "authenticated",
        }
    )
    await conn.execute(
        "SELECT pg_catalog.set_config('request.jwt.claims', %s, true), "
        "pg_catalog.set_config('request.jwt.claim.sub', %s, true)",
        (claims_json, str(user_id)),
    )
    await conn.execute("SET LOCAL ROLE authenticated")


async def test_elumia_api_fails_closed_on_workouts_tables_without_set_local_role() -> (
    None
):
    async with await psycopg.AsyncConnection.connect(
        get_local_database_url(), autocommit=True
    ) as conn:
        for table_name in (
            "app.exercises",
            "app.workout_sessions",
            "app.workout_sets",
            "app.workout_templates",
            "app.workout_template_sets",
        ):
            with pytest.raises(pg_errors.InsufficientPrivilege):
                await conn.execute(f"SELECT * FROM {table_name} LIMIT 1")


async def test_exercises_rls_global_read_only_isolation_and_constraints(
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
                # 1. Both users read the 45 seeded global catalog exercises (35 strength, 10 cardio).
                list_a_initial = await client.get("/v1/exercises", headers=headers_a)
                assert list_a_initial.status_code == 200
                catalog_items = list_a_initial.json()
                assert len(catalog_items) == 45
                assert sum(item["modality"] == "strength" for item in catalog_items) == 35
                assert sum(item["modality"] == "cardio" for item in catalog_items) == 10
                assert all(
                    item["is_custom"] is False
                    and item["is_in_use"] is False
                    and item["slug"]
                    for item in catalog_items
                )
                global_bench = next(
                    item
                    for item in catalog_items
                    if item["slug"] == "barbell-bench-press"
                )
                global_bench_id = global_bench["id"]

                # 2. Global catalog exercises return 403 on PUT and DELETE.
                put_global = await client.put(
                    f"/v1/exercises/{global_bench_id}",
                    headers=headers_a,
                    json={
                        "name": "Hacked Bench",
                        "modality": "strength",
                        "muscle_group": "chest",
                        "equipment": "barbell",
                    },
                )
                assert put_global.status_code == 403
                assert put_global.json()["error"]["code"] == "forbidden"

                del_global = await client.delete(
                    f"/v1/exercises/{global_bench_id}",
                    headers=headers_b,
                )
                assert del_global.status_code == 403
                assert del_global.json()["error"]["code"] == "forbidden"

                # 3. User A creates a custom exercise; duplicate name for A returns 409;
                #    same name for B succeeds and remains isolated.
                create_a = await client.post(
                    "/v1/exercises",
                    headers=headers_a,
                    json={
                        "name": "  100% Tempo Squat  ",
                        "modality": "strength",
                        "muscle_group": "legs",
                        "equipment": "barbell",
                    },
                )
                assert create_a.status_code == 201
                ex_a = create_a.json()
                ex_a_id = ex_a["id"]
                assert ex_a["slug"] is None
                assert ex_a["name"] == "100% Tempo Squat"
                assert ex_a["is_custom"] is True
                assert ex_a["is_in_use"] is False

                dup_a = await client.post(
                    "/v1/exercises",
                    headers=headers_a,
                    json={
                        "name": "100% tempo squat",
                        "modality": "strength",
                        "muscle_group": "legs",
                        "equipment": "barbell",
                    },
                )
                assert dup_a.status_code == 409
                assert dup_a.json()["error"]["code"] == "conflict"

                create_b = await client.post(
                    "/v1/exercises",
                    headers=headers_b,
                    json={
                        "name": "100% Tempo Squat",
                        "modality": "strength",
                        "muscle_group": "legs",
                        "equipment": "barbell",
                    },
                )
                assert create_b.status_code == 201
                ex_b_id = create_b.json()["id"]

                # User A search with literal `%` matches only User A's custom exercise.
                search_a = await client.get(
                    "/v1/exercises?scope=custom&search=100%25",
                    headers=headers_a,
                )
                assert search_a.status_code == 200
                assert [item["id"] for item in search_a.json()] == [ex_a_id]

                # User B gets 404 when attempting PUT or DELETE on User A's custom exercise.
                put_cross = await client.put(
                    f"/v1/exercises/{ex_a_id}",
                    headers=headers_b,
                    json={
                        "name": "Stolen",
                        "modality": "strength",
                        "muscle_group": "legs",
                        "equipment": "barbell",
                    },
                )
                del_cross = await client.delete(
                    f"/v1/exercises/{ex_a_id}",
                    headers=headers_b,
                )
                assert put_cross.status_code == 404
                assert del_cross.status_code == 404

                # 4. Direct SQL RLS check: authenticated cannot insert global rows, set slugs,
                #    impersonate another user, or update/delete global or other user's rows.
                async with pool.connection() as conn, conn.transaction():
                    await _set_rls_context(conn, user_a)

                    with pytest.raises(pg_errors.InsufficientPrivilege):
                        async with conn.transaction():
                            await conn.execute(
                                "INSERT INTO app.exercises "
                                "(user_id, slug, name, modality, muscle_group, equipment) "
                                "VALUES (NULL, 'evil-global', 'Evil Global', 'strength', 'chest', 'barbell')"
                            )

                    with pytest.raises(pg_errors.InsufficientPrivilege):
                        async with conn.transaction():
                            await conn.execute(
                                "INSERT INTO app.exercises "
                                "(user_id, slug, name, modality, muscle_group, equipment) "
                                "VALUES (%s, 'evil-slug', 'Evil Slug', 'strength', 'chest', 'barbell')",
                                (user_a,),
                            )

                    with pytest.raises(pg_errors.InsufficientPrivilege):
                        async with conn.transaction():
                            await conn.execute(
                                "INSERT INTO app.exercises "
                                "(user_id, slug, name, modality, muscle_group, equipment) "
                                "VALUES (%s, NULL, 'Impersonated', 'strength', 'chest', 'barbell')",
                                (user_b,),
                            )

                    cur_upd_global = await conn.execute(
                        "UPDATE app.exercises SET name = 'Tampered' WHERE id = %s",
                        (global_bench_id,),
                    )
                    assert cur_upd_global.rowcount == 0

                    cur_del_global = await conn.execute(
                        "DELETE FROM app.exercises WHERE id = %s",
                        (global_bench_id,),
                    )
                    assert cur_del_global.rowcount == 0

                    cur_sel_b = await conn.execute(
                        "SELECT id FROM app.exercises WHERE id = %s",
                        (ex_b_id,),
                    )
                    assert await cur_sel_b.fetchall() == []

                    cur_upd_b = await conn.execute(
                        "UPDATE app.exercises SET name = 'Tampered B' WHERE id = %s",
                        (ex_b_id,),
                    )
                    assert cur_upd_b.rowcount == 0

                    cur_del_b = await conn.execute(
                        "DELETE FROM app.exercises WHERE id = %s",
                        (ex_b_id,),
                    )
                    assert cur_del_b.rowcount == 0

                # 5. Updating unused custom exercise advances updated_at via trigger and allows modality edit.
                await asyncio.sleep(0.05)
                unused_update = await client.put(
                    f"/v1/exercises/{ex_a_id}",
                    headers=headers_a,
                    json={
                        "name": "Sled Push",
                        "modality": "cardio",
                        "muscle_group": "legs",
                        "equipment": "other",
                    },
                )
                assert unused_update.status_code == 200
                assert unused_update.json()["modality"] == "cardio"
                assert unused_update.json()["updated_at"] > ex_a["updated_at"]

                # Revert modality to strength and reference both ex_a_id and global_bench_id in User A's workout_sets.
                revert_update = await client.put(
                    f"/v1/exercises/{ex_a_id}",
                    headers=headers_a,
                    json={
                        "name": "100% Tempo Squat",
                        "modality": "strength",
                        "muscle_group": "legs",
                        "equipment": "barbell",
                    },
                )
                assert revert_update.status_code == 200

                session_id = uuid4()
                async with pool.connection() as conn, conn.transaction():
                    await _set_rls_context(conn, user_a)
                    await conn.execute(
                        "INSERT INTO app.workout_sessions (id, user_id, title) VALUES (%s, %s, 'Leg Day')",
                        (session_id, user_a),
                    )
                    await conn.execute(
                        "INSERT INTO app.workout_sets "
                        "(session_id, user_id, exercise_id, entry_order, set_number, modality, reps, weight_kg) "
                        "VALUES (%s, %s, %s, 0, 1, 'strength', 5, 100.00), "
                        "(%s, %s, %s, 1, 1, 'strength', 8, 80.00)",
                        (session_id, user_a, ex_a_id, session_id, user_a, global_bench_id),
                    )

                # is_in_use is scoped by RLS: True for User A, False for User B on global bench.
                list_a_in_use = await client.get("/v1/exercises", headers=headers_a)
                by_id_a = {item["id"]: item for item in list_a_in_use.json()}
                assert by_id_a[ex_a_id]["is_in_use"] is True
                assert by_id_a[global_bench_id]["is_in_use"] is True

                list_b_catalog = await client.get(
                    "/v1/exercises?scope=catalog", headers=headers_b
                )
                by_id_b = {item["id"]: item for item in list_b_catalog.json()}
                assert by_id_b[global_bench_id]["is_in_use"] is False

                # In-use custom exercise allows metadata edits while keeping modality, and rejects modality change (409).
                in_use_meta_edit = await client.put(
                    f"/v1/exercises/{ex_a_id}",
                    headers=headers_a,
                    json={
                        "name": "Paused Tempo Squat",
                        "modality": "strength",
                        "muscle_group": "full_body",
                        "equipment": "other",
                    },
                )
                assert in_use_meta_edit.status_code == 200
                assert in_use_meta_edit.json()["is_in_use"] is True
                assert in_use_meta_edit.json()["name"] == "Paused Tempo Squat"

                in_use_modality_change = await client.put(
                    f"/v1/exercises/{ex_a_id}",
                    headers=headers_a,
                    json={
                        "name": "Paused Tempo Squat",
                        "modality": "cardio",
                        "muscle_group": "full_body",
                        "equipment": "other",
                    },
                )
                assert in_use_modality_change.status_code == 409
                assert in_use_modality_change.json()["error"]["code"] == "conflict"

                # Deleting an in-use exercise hits ON DELETE RESTRICT (23503 -> 409 conflict).
                del_in_use = await client.delete(
                    f"/v1/exercises/{ex_a_id}", headers=headers_a
                )
                assert del_in_use.status_code == 409
                assert del_in_use.json()["error"]["code"] == "conflict"

                # Removing the referencing session frees the exercise for deletion (204).
                async with pool.connection() as conn, conn.transaction():
                    await _set_rls_context(conn, user_a)
                    await conn.execute(
                        "DELETE FROM app.workout_sessions WHERE id = %s",
                        (session_id,),
                    )

                del_after_cleanup = await client.delete(
                    f"/v1/exercises/{ex_a_id}", headers=headers_a
                )
                assert del_after_cleanup.status_code == 204

                # 6. Deleting auth.users cascades cleanly even when custom exercise is referenced by sets.
                cascade_ex_resp = await client.post(
                    "/v1/exercises",
                    headers=headers_a,
                    json={
                        "name": "Cascade Check Press",
                        "modality": "strength",
                        "muscle_group": "shoulders",
                        "equipment": "dumbbell",
                    },
                )
                assert cascade_ex_resp.status_code == 201
                cascade_ex_id = cascade_ex_resp.json()["id"]

                cascade_session_id = uuid4()
                async with pool.connection() as conn, conn.transaction():
                    await _set_rls_context(conn, user_a)
                    await conn.execute(
                        "INSERT INTO app.workout_sessions (id, user_id, title) VALUES (%s, %s, 'Cascade Day')",
                        (cascade_session_id, user_a),
                    )
                    await conn.execute(
                        "INSERT INTO app.workout_sets "
                        "(session_id, user_id, exercise_id, entry_order, set_number, modality, reps, weight_kg) "
                        "VALUES (%s, %s, %s, 0, 1, 'strength', 10, 20.00)",
                        (cascade_session_id, user_a, cascade_ex_id),
                    )

            await delete_auth_user(admin_conn, user_a)
            remaining_a = await admin_conn.execute(
                "SELECT count(*) FROM app.exercises WHERE user_id = %s",
                (user_a,),
            )
            row = await remaining_a.fetchone()
            assert row is not None and row[0] == 0
        finally:
            await delete_auth_user(admin_conn, user_a)
            await delete_auth_user(admin_conn, user_b)
            await pool.close()
            await jwks_client.aclose()


async def test_put_exercise_for_update_serializes_with_concurrent_workout_set_insert(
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
        min_size=2,
        max_size=4,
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

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_a)
        try:
            headers_a = {
                "Authorization": f"Bearer {make_es256_token(es256_keypair, sub=str(user_a))}"
            }
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=test_app),
                base_url="http://testserver",
            ) as client:
                create_resp = await client.post(
                    "/v1/exercises",
                    headers=headers_a,
                    json={
                        "name": "Concurrent Lock Exercise",
                        "modality": "strength",
                        "muscle_group": "chest",
                        "equipment": "dumbbell",
                    },
                )
                assert create_resp.status_code == 201
                ex_id = create_resp.json()["id"]

                session_id = uuid4()
                async with pool.connection() as setup_conn, setup_conn.transaction():
                    await _set_rls_context(setup_conn, user_a)
                    await setup_conn.execute(
                        "INSERT INTO app.workout_sessions (id, user_id, title) VALUES (%s, %s, 'Race Test')",
                        (session_id, user_a),
                    )

                inserted_event = asyncio.Event()

                async def _concurrent_set_insert() -> None:
                    async with pool.connection() as tx2, tx2.transaction():
                        await _set_rls_context(tx2, user_a)
                        # FK check acquires FOR KEY SHARE on app.exercises(ex_id).
                        await tx2.execute(
                            "INSERT INTO app.workout_sets "
                            "(session_id, user_id, exercise_id, entry_order, set_number, modality, reps, weight_kg) "
                            "VALUES (%s, %s, %s, 0, 1, 'strength', 5, 50.00)",
                            (session_id, user_a, ex_id),
                        )
                        inserted_event.set()
                        for _ in range(200):
                            wait_cur = await admin_conn.execute(
                                "SELECT 1 FROM pg_locks l "
                                "JOIN pg_stat_activity a ON a.pid = l.pid "
                                "WHERE l.locktype = 'transactionid' "
                                "AND NOT l.granted "
                                "AND a.query LIKE '%FOR UPDATE%'"
                            )
                            if await wait_cur.fetchone() is not None:
                                break
                            await asyncio.sleep(0.01)

                insert_task = asyncio.create_task(_concurrent_set_insert())
                await inserted_event.wait()

                put_resp = await client.put(
                    f"/v1/exercises/{ex_id}",
                    headers=headers_a,
                    json={
                        "name": "Concurrent Lock Exercise",
                        "modality": "cardio",
                        "muscle_group": "chest",
                        "equipment": "dumbbell",
                    },
                )
                await insert_task

                assert put_resp.status_code == 409
                assert put_resp.json()["error"]["code"] == "conflict"

                # Verify persisted exercise still has modality='strength'.
                mod_cur = await admin_conn.execute(
                    "SELECT modality FROM app.exercises WHERE id = %s",
                    (ex_id,),
                )
                assert await mod_cur.fetchone() == ("strength",)
        finally:
            await delete_auth_user(admin_conn, user_a)
            await pool.close()
            await jwks_client.aclose()


async def test_workouts_rls_isolation_pr_calculation_summary_and_cascade_delete(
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
                catalog_resp = await client.get("/v1/exercises", headers=headers_a)
                assert catalog_resp.status_code == 200
                by_slug = {item["slug"]: item["id"] for item in catalog_resp.json()}
                bench_id = by_slug["barbell-bench-press"]
                pullup_id = by_slug["pull-up"]
                run_id = by_slug["outdoor-run"]
                row_id = by_slug["rowing-machine"]

                # User A creates a custom exercise; User B cannot reference it.
                custom_a_resp = await client.post(
                    "/v1/exercises",
                    headers=headers_a,
                    json={
                        "name": "RLS Belt Squat",
                        "modality": "strength",
                        "muscle_group": "legs",
                        "equipment": "machine",
                    },
                )
                assert custom_a_resp.status_code == 201
                custom_a_id = custom_a_resp.json()["id"]

                # User A creates a hybrid workout covering all 4 PR rules + custom exercise.
                now = datetime.now(UTC)
                t_earlier = (now - timedelta(hours=2)).isoformat()
                create_a = await client.post(
                    "/v1/workouts",
                    headers=headers_a,
                    json={
                        "title": "Live Hybrid Session",
                        "performed_at": t_earlier,
                        "duration_seconds": 3600,
                        "notes": "Live RLS test",
                        "sets": [
                            {
                                "exercise_id": bench_id,
                                "entry_order": 0,
                                "set_number": 1,
                                "reps": 30,
                                "weight_kg": 0,
                            },
                            {
                                "exercise_id": bench_id,
                                "entry_order": 0,
                                "set_number": 2,
                                "reps": 5,
                                "weight_kg": 100.25,
                                "rpe": 8.5,
                            },
                            {
                                "exercise_id": bench_id,
                                "entry_order": 0,
                                "set_number": 3,
                                "reps": 5,
                                "weight_kg": 100.25,
                            },
                            {
                                "exercise_id": pullup_id,
                                "entry_order": 1,
                                "set_number": 1,
                                "reps": 10,
                                "weight_kg": 0,
                            },
                            {
                                "exercise_id": custom_a_id,
                                "entry_order": 2,
                                "set_number": 1,
                                "reps": 8,
                                "weight_kg": 120.0,
                            },
                            {
                                "exercise_id": run_id,
                                "entry_order": 3,
                                "set_number": 1,
                                "duration_seconds": 600,
                                "distance_km": 0,
                            },
                            {
                                "exercise_id": run_id,
                                "entry_order": 3,
                                "set_number": 2,
                                "duration_seconds": 1500,
                                "distance_km": 5.0,
                            },
                            {
                                "exercise_id": run_id,
                                "entry_order": 3,
                                "set_number": 3,
                                "duration_seconds": 1400,
                                "distance_km": 5.0,
                            },
                            {
                                "exercise_id": row_id,
                                "entry_order": 4,
                                "set_number": 1,
                                "duration_seconds": 1000,
                                "distance_km": 0,
                            },
                            {
                                "exercise_id": row_id,
                                "entry_order": 4,
                                "set_number": 2,
                                "duration_seconds": 1200,
                                "distance_km": 0,
                            },
                        ],
                    },
                )
                assert create_a.status_code == 201
                session_a = create_a.json()
                session_a_id = session_a["id"]
                assert session_a["pr_count"] == 5
                assert [s["is_pr"] for s in session_a["sets"]] == [
                    False,
                    True,
                    False,
                    True,
                    True,
                    False,
                    False,
                    True,
                    False,
                    True,
                ]
                assert session_a["sets"][0]["weight_kg"] is None
                assert session_a["sets"][3]["weight_kg"] is None
                assert session_a["sets"][5]["distance_km"] is None
                assert session_a["sets"][9]["distance_km"] is None

                # User B cannot view, update, duplicate, or delete User A's session,
                # nor reference User A's custom exercise.
                assert (
                    await client.get(
                        f"/v1/workouts/{session_a_id}", headers=headers_b
                    )
                ).status_code == 404
                assert (
                    await client.put(
                        f"/v1/workouts/{session_a_id}",
                        headers=headers_b,
                        json={
                            "title": "Tamper",
                            "sets": [
                                {
                                    "exercise_id": bench_id,
                                    "entry_order": 0,
                                    "set_number": 1,
                                    "reps": 1,
                                }
                            ],
                        },
                    )
                ).status_code == 404
                assert (
                    await client.delete(
                        f"/v1/workouts/{session_a_id}", headers=headers_b
                    )
                ).status_code == 404
                assert (
                    await client.post(
                        f"/v1/workouts/{session_a_id}/duplicate", headers=headers_b
                    )
                ).status_code == 404

                cross_ex_resp = await client.post(
                    "/v1/workouts",
                    headers=headers_b,
                    json={
                        "title": "Cross User Exercise",
                        "sets": [
                            {
                                "exercise_id": custom_a_id,
                                "entry_order": 0,
                                "set_number": 1,
                                "reps": 5,
                                "weight_kg": 50,
                            }
                        ],
                    },
                )
                assert cross_ex_resp.status_code == 422
                assert cross_ex_resp.json()["error"]["code"] == "validation_error"

                # Direct SQL RLS check as User B: zero read/write leakage + composite FK check.
                async with pool.connection() as conn, conn.transaction():
                    await _set_rls_context(conn, user_b)

                    sel_sess = await conn.execute(
                        "SELECT id FROM app.workout_sessions WHERE id = %s",
                        (session_a_id,),
                    )
                    assert await sel_sess.fetchall() == []

                    sel_sets = await conn.execute(
                        "SELECT id FROM app.workout_sets WHERE session_id = %s",
                        (session_a_id,),
                    )
                    assert await sel_sets.fetchall() == []

                    upd_sess = await conn.execute(
                        "UPDATE app.workout_sessions SET title = 'Tampered' WHERE id = %s",
                        (session_a_id,),
                    )
                    assert upd_sess.rowcount == 0

                    del_sess = await conn.execute(
                        "DELETE FROM app.workout_sessions WHERE id = %s",
                        (session_a_id,),
                    )
                    assert del_sess.rowcount == 0

                    with pytest.raises(pg_errors.InsufficientPrivilege):
                        async with conn.transaction():
                            await conn.execute(
                                "INSERT INTO app.workout_sessions (user_id, title) "
                                "VALUES (%s, 'Impersonated Session')",
                                (user_a,),
                            )

                    with pytest.raises(pg_errors.InsufficientPrivilege):
                        async with conn.transaction():
                            await conn.execute(
                                "INSERT INTO app.workout_sets "
                                "(session_id, user_id, exercise_id, entry_order, set_number, modality, reps) "
                                "VALUES (%s, %s, %s, 0, 1, 'strength', 5)",
                                (session_a_id, user_a, bench_id),
                            )

                    # Even with user_id = user_b (passing RLS WITH CHECK), composite FK
                    # (session_id, user_id) -> app.workout_sessions(id, user_id) prevents
                    # attaching sets to User A's session_id!
                    with pytest.raises(pg_errors.ForeignKeyViolation):
                        async with conn.transaction():
                            await conn.execute(
                                "INSERT INTO app.workout_sets "
                                "(session_id, user_id, exercise_id, entry_order, set_number, modality, reps) "
                                "VALUES (%s, %s, %s, 0, 1, 'strength', 5)",
                                (session_a_id, user_b, bench_id),
                            )

                # User A duplicates session -> 201, does not mutate source, exercises[] populated in list.
                dup_resp = await client.post(
                    f"/v1/workouts/{session_a_id}/duplicate",
                    headers=headers_a,
                    json={"title": "Duplicated Live Session"},
                )
                assert dup_resp.status_code == 201
                dup_session = dup_resp.json()
                assert dup_session["id"] != session_a_id
                assert dup_session["title"] == "Duplicated Live Session"
                assert len(dup_session["sets"]) == 10
                assert dup_session["pr_count"] == 0

                list_hybrid = await client.get(
                    "/v1/workouts?session_type=hybrid", headers=headers_a
                )
                assert list_hybrid.status_code == 200
                list_payload = list_hybrid.json()
                assert list_payload["total"] == 2
                assert len(list_payload["items"][0]["exercises"]) == 5

                # Live PUT advances updated_at via trigger, preserves omitted performed_at,
                # and exercises longer slower distance cardio (10km > 5km) in live Postgres.
                await asyncio.sleep(0.05)
                put_dup = await client.put(
                    f"/v1/workouts/{dup_session['id']}",
                    headers=headers_a,
                    json={
                        "title": "Edited Live Duplicate",
                        "sets": [
                            {
                                "exercise_id": bench_id,
                                "entry_order": 0,
                                "set_number": 1,
                                "reps": 6,
                                "weight_kg": 105.0,
                            },
                            {
                                "exercise_id": run_id,
                                "entry_order": 1,
                                "set_number": 1,
                                "duration_seconds": 3000,
                                "distance_km": 10.0,
                            },
                        ],
                    },
                )
                assert put_dup.status_code == 200
                edited_dup = put_dup.json()
                assert edited_dup["performed_at"] == dup_session["performed_at"]
                assert edited_dup["updated_at"] > dup_session["updated_at"]
                assert edited_dup["pr_count"] == 2

                session_a_after_put = await client.get(
                    f"/v1/workouts/{session_a_id}", headers=headers_a
                )
                assert session_a_after_put.status_code == 200
                assert session_a_after_put.json()["pr_count"] == 3

                # Live summary endpoint checks profile timezone + invalid timezone fallback.
                summary_no_profile = await client.get(
                    "/v1/workouts/summary", headers=headers_a
                )
                assert summary_no_profile.status_code == 200
                assert summary_no_profile.json()["timezone"] == "UTC"
                assert summary_no_profile.json()["sessions_count"] == 2
                assert summary_no_profile.json()["weekly_streak_weeks"] == 1
                assert summary_no_profile.json()["pr_count_this_week"] == 5

                await client.put(
                    "/v1/me/profile",
                    headers=headers_a,
                    json={"display_name": "Alice", "timezone": "America/New_York"},
                )
                summary_ny = await client.get("/v1/workouts/summary", headers=headers_a)
                assert summary_ny.status_code == 200
                assert summary_ny.json()["timezone"] == "America/New_York"

                # Force an unrecognized timezone in DB directly (bypassing API check) -> falls back to UTC.
                await admin_conn.execute(
                    "UPDATE app.profiles SET timezone = 'Mars/Invalid' WHERE id = %s",
                    (user_a,),
                )
                summary_fallback = await client.get(
                    "/v1/workouts/summary", headers=headers_a
                )
                assert summary_fallback.status_code == 200
                assert summary_fallback.json()["timezone"] == "UTC"

                # ON DELETE RESTRICT prevents deleting User A's referenced custom exercise.
                del_ex_conflict = await client.delete(
                    f"/v1/exercises/{custom_a_id}", headers=headers_a
                )
                assert del_ex_conflict.status_code == 409
                assert del_ex_conflict.json()["error"]["code"] == "conflict"

                # Deleting the duplicate session cascades to its workout_sets.
                del_dup = await client.delete(
                    f"/v1/workouts/{dup_session['id']}", headers=headers_a
                )
                assert del_dup.status_code == 204
                sets_cur = await admin_conn.execute(
                    "SELECT count(*) FROM app.workout_sets WHERE session_id = %s",
                    (dup_session["id"],),
                )
                sets_row = await sets_cur.fetchone()
                assert sets_row is not None and sets_row[0] == 0

                # User B creates their own session so we verify User A deletion doesn't touch User B.
                create_b = await client.post(
                    "/v1/workouts",
                    headers=headers_b,
                    json={
                        "title": "User B Session",
                        "sets": [
                            {
                                "exercise_id": bench_id,
                                "entry_order": 0,
                                "set_number": 1,
                                "reps": 5,
                                "weight_kg": 70,
                            }
                        ],
                    },
                )
                assert create_b.status_code == 201

            # Deleting User A from auth.users cascades cleanly even when User A owns BOTH
            # custom exercise `custom_a_id` AND logged `app.workout_sets` referencing it.
            await delete_auth_user(admin_conn, user_a)
            for tbl in ("app.workout_sets", "app.workout_sessions", "app.exercises"):
                rem_cur = await admin_conn.execute(
                    f"SELECT count(*) FROM {tbl} WHERE user_id = %s",
                    (user_a,),
                )
                rem_row = await rem_cur.fetchone()
                assert rem_row is not None and rem_row[0] == 0

            b_rem_cur = await admin_conn.execute(
                "SELECT count(*) FROM app.workout_sessions WHERE user_id = %s",
                (user_b,),
            )
            b_rem_row = await b_rem_cur.fetchone()
            assert b_rem_row is not None and b_rem_row[0] == 1
        finally:
            await delete_auth_user(admin_conn, user_a)
            await delete_auth_user(admin_conn, user_b)
            await pool.close()
            await jwks_client.aclose()


async def test_workouts_postgres_check_constraints() -> None:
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
        ex_cur = await admin_conn.execute(
            "SELECT id FROM app.exercises WHERE slug = 'barbell-bench-press'"
        )
        ex_row = await ex_cur.fetchone()
        assert ex_row is not None
        bench_id = ex_row[0]

        await seed_auth_user(admin_conn, user_id=user_id)
        try:
            async with pool.connection() as conn, conn.transaction():
                await _set_rls_context(conn, user_id)

                session_dur_sql = (
                    "INSERT INTO app.workout_sessions (user_id, title, duration_seconds) "
                    "VALUES (%s, 'Test', %s)"
                )
                session_notes_sql = (
                    "INSERT INTO app.workout_sessions (user_id, title, notes) "
                    "VALUES (%s, 'Test', %s)"
                )
                session_title_sql = (
                    "INSERT INTO app.workout_sessions (user_id, title) VALUES (%s, %s)"
                )
                invalid_sessions = (
                    (session_title_sql, (user_id, "   "), "workout_sessions_title_length_check"),
                    (session_title_sql, (user_id, "x" * 121), "workout_sessions_title_length_check"),
                    (session_dur_sql, (user_id, -1), "workout_sessions_duration_check"),
                    (session_dur_sql, (user_id, 86401), "workout_sessions_duration_check"),
                    (session_notes_sql, (user_id, "n" * 2001), "workout_sessions_notes_length_check"),
                )
                for sql, params, expected_constraint in invalid_sessions:
                    with pytest.raises(pg_errors.CheckViolation) as exc_info:
                        async with conn.transaction():
                            await conn.execute(sql, params)
                    assert exc_info.value.diag.constraint_name == expected_constraint

                sess_id = uuid4()
                await conn.execute(
                    "INSERT INTO app.workout_sessions (id, user_id, title) VALUES (%s, %s, 'Valid')",
                    (sess_id, user_id),
                )

                def _set_insert_sql(cols: str, vals: str) -> str:
                    return (
                        f"INSERT INTO app.workout_sets "
                        f"(session_id, user_id, exercise_id, {cols}) "
                        f"VALUES (%s, %s, %s, {vals})"
                    )

                invalid_sets = (
                    (
                        _set_insert_sql("entry_order, set_number, modality, reps", "-1, 1, 'strength', 5"),
                        "workout_sets_entry_order_check",
                    ),
                    (
                        _set_insert_sql("entry_order, set_number, modality, reps", "201, 1, 'strength', 5"),
                        "workout_sets_entry_order_check",
                    ),
                    (
                        _set_insert_sql("entry_order, set_number, modality, reps", "0, 0, 'strength', 5"),
                        "workout_sets_set_number_check",
                    ),
                    (
                        _set_insert_sql("entry_order, set_number, modality, reps", "0, 101, 'strength', 5"),
                        "workout_sets_set_number_check",
                    ),
                    (
                        _set_insert_sql("entry_order, set_number, modality, reps", "0, 1, 'mobility', 5"),
                        "workout_sets_modality_check",
                    ),
                    (
                        _set_insert_sql("entry_order, set_number, modality, reps", "0, 1, 'strength', 0"),
                        "workout_sets_reps_check",
                    ),
                    (
                        _set_insert_sql("entry_order, set_number, modality, reps", "0, 1, 'strength', 1001"),
                        "workout_sets_reps_check",
                    ),
                    (
                        _set_insert_sql(
                            "entry_order, set_number, modality, reps, weight_kg",
                            "0, 1, 'strength', 5, -0.01",
                        ),
                        "workout_sets_weight_kg_check",
                    ),
                    (
                        _set_insert_sql(
                            "entry_order, set_number, modality, reps, weight_kg",
                            "0, 1, 'strength', 5, 2000.01",
                        ),
                        "workout_sets_weight_kg_check",
                    ),
                    (
                        _set_insert_sql("entry_order, set_number, modality, duration_seconds", "0, 1, 'cardio', 0"),
                        "workout_sets_duration_check",
                    ),
                    (
                        _set_insert_sql(
                            "entry_order, set_number, modality, duration_seconds, distance_km",
                            "0, 1, 'cardio', 600, 1000.001",
                        ),
                        "workout_sets_distance_km_check",
                    ),
                    (
                        _set_insert_sql("entry_order, set_number, modality, reps, rpe", "0, 1, 'strength', 5, 7.3"),
                        "workout_sets_rpe_check",
                    ),
                    (
                        _set_insert_sql("entry_order, set_number, modality, reps, rpe", "0, 1, 'strength', 5, 10.5"),
                        "workout_sets_rpe_check",
                    ),
                    (
                        _set_insert_sql("entry_order, set_number, modality, weight_kg", "0, 1, 'strength', 50"),
                        "workout_sets_modality_fields_check",
                    ),
                    (
                        _set_insert_sql(
                            "entry_order, set_number, modality, reps, duration_seconds",
                            "0, 1, 'strength', 5, 60",
                        ),
                        "workout_sets_modality_fields_check",
                    ),
                    (
                        _set_insert_sql(
                            "entry_order, set_number, modality, reps, duration_seconds",
                            "0, 1, 'cardio', 5, 60",
                        ),
                        "workout_sets_modality_fields_check",
                    ),
                )
                for sql, expected_constraint in invalid_sets:
                    with pytest.raises(pg_errors.CheckViolation) as exc_info:
                        async with conn.transaction():
                            await conn.execute(sql, (sess_id, user_id, bench_id))
                    assert exc_info.value.diag.constraint_name == expected_constraint
        finally:
            await delete_auth_user(admin_conn, user_id)
            await pool.close()


async def test_exercises_for_key_share_rls_and_concurrent_workout_create(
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
        min_size=2,
        max_size=4,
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

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_a)
        try:
            headers_a = {
                "Authorization": f"Bearer {make_es256_token(es256_keypair, sub=str(user_a))}"
            }
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=test_app),
                base_url="http://testserver",
            ) as client:
                ex_resp = await client.post(
                    "/v1/exercises",
                    headers=headers_a,
                    json={
                        "name": "Key Share Serialization Lift",
                        "modality": "strength",
                        "muscle_group": "legs",
                        "equipment": "barbell",
                    },
                )
                assert ex_resp.status_code == 201
                custom_ex_id = ex_resp.json()["id"]

                # Confirm empirically under PostgreSQL RLS: FOR KEY SHARE filters out
                # global catalog rows (user_id IS NULL) via UPDATE RLS policy while
                # retaining user-owned custom exercise rows.
                async with pool.connection() as conn, conn.transaction():
                    await _set_rls_context(conn, user_a)
                    cur_global = await conn.execute(
                        "SELECT id FROM app.exercises WHERE user_id IS NULL FOR KEY SHARE"
                    )
                    assert await cur_global.fetchall() == []

                    cur_owned = await conn.execute(
                        "SELECT id FROM app.exercises WHERE id = %s FOR KEY SHARE",
                        (custom_ex_id,),
                    )
                    assert len(await cur_owned.fetchall()) == 1

                # Concurrent PUT /v1/exercises/{id} holding FOR UPDATE serializes with
                # POST /v1/workouts (which locks owned exercise FOR KEY SHARE):
                # once PUT flips modality to cardio and commits, POST sees cardio and rejects 422!
                locked_event = asyncio.Event()

                async def _hold_for_update_then_flip_modality() -> None:
                    async with pool.connection() as tx1, tx1.transaction():
                        await _set_rls_context(tx1, user_a)
                        await tx1.execute(
                            "SELECT id FROM app.exercises WHERE id = %s FOR UPDATE",
                            (custom_ex_id,),
                        )
                        locked_event.set()
                        for _ in range(200):
                            wait_cur = await admin_conn.execute(
                                "SELECT 1 FROM pg_locks l "
                                "JOIN pg_stat_activity a ON a.pid = l.pid "
                                "WHERE l.locktype = 'transactionid' "
                                "AND NOT l.granted "
                                "AND a.query LIKE '%FOR KEY SHARE%'"
                            )
                            if await wait_cur.fetchone() is not None:
                                break
                            await asyncio.sleep(0.01)
                        await tx1.execute(
                            "UPDATE app.exercises SET modality = 'cardio' WHERE id = %s",
                            (custom_ex_id,),
                        )

                flip_task = asyncio.create_task(_hold_for_update_then_flip_modality())
                await locked_event.wait()

                post_workout_resp = await client.post(
                    "/v1/workouts",
                    headers=headers_a,
                    json={
                        "title": "Race With Modality Flip",
                        "sets": [
                            {
                                "exercise_id": custom_ex_id,
                                "entry_order": 0,
                                "set_number": 1,
                                "reps": 8,
                                "weight_kg": 60,
                            }
                        ],
                    },
                )
                await flip_task

                assert post_workout_resp.status_code == 422
                assert post_workout_resp.json()["error"]["code"] == "validation_error"
        finally:
            await delete_auth_user(admin_conn, user_a)
            await pool.close()
            await jwks_client.aclose()




async def test_workout_sets_reject_another_users_custom_exercise() -> None:
    """A set may reference only a catalog exercise or one owned by the caller."""
    owner = uuid4()
    intruder = uuid4()
    insert_set = (
        "INSERT INTO app.workout_sets "
        "(session_id, user_id, exercise_id, entry_order, set_number, modality, reps) "
        "VALUES (%s, %s, %s, 0, 1, 'strength', 5)"
    )

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=owner)
        await seed_auth_user(admin_conn, user_id=intruder)
        try:
            owner_exercise_id = uuid4()
            await admin_conn.execute(
                "INSERT INTO app.exercises "
                "(id, user_id, name, modality, muscle_group, equipment) "
                "VALUES (%s, %s, 'Owner Only Press', 'strength', 'chest', 'barbell')",
                (owner_exercise_id, owner),
            )
            catalog_cur = await admin_conn.execute(
                "SELECT id FROM app.exercises "
                "WHERE user_id IS NULL AND modality = 'strength' LIMIT 1"
            )
            catalog_row = await catalog_cur.fetchone()
            assert catalog_row is not None

            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn, conn.transaction():
                await _set_rls_context(conn, intruder)
                session_id = uuid4()
                await conn.execute(
                    "INSERT INTO app.workout_sessions (id, user_id, title) "
                    "VALUES (%s, %s, 'Intruder Session')",
                    (session_id, intruder),
                )

                with pytest.raises(pg_errors.InsufficientPrivilege):
                    async with conn.transaction():
                        await conn.execute(
                            insert_set, (session_id, intruder, owner_exercise_id)
                        )

                await conn.execute(insert_set, (session_id, intruder, catalog_row[0]))

                with pytest.raises(pg_errors.InsufficientPrivilege):
                    async with conn.transaction():
                        await conn.execute(
                            "UPDATE app.workout_sets SET exercise_id = %s "
                            "WHERE session_id = %s",
                            (owner_exercise_id, session_id),
                        )
        finally:
            await delete_auth_user(admin_conn, intruder)
            await delete_auth_user(admin_conn, owner)


async def test_workout_summary_streak_follows_profile_timezone_weeks(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    """Weeks are ISO weeks in the profile timezone, and a gap ends the streak."""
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
        kwargs={"prepare_threshold": None, "options": "-c statement_timeout=5000"},
    )
    await pool.open()

    test_app = create_app()
    test_app.state.jwks_client = jwks_client
    test_app.state.db_pool = pool

    # UTC+12/+13: Monday 00:00 local is still the previous week in UTC.
    zone = ZoneInfo("Pacific/Auckland")
    now_local = datetime.now(zone)
    week_start = datetime.combine(
        now_local.date() - timedelta(days=now_local.weekday()), time(), tzinfo=zone
    )
    performed_at = [
        week_start,  # current week
        week_start - timedelta(minutes=1),  # previous week, Sunday 23:59
        week_start - timedelta(days=13),  # two weeks ago
        week_start - timedelta(days=27),  # four weeks ago, after a gap
    ]

    user = uuid4()
    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user)
        try:
            headers = {
                "Authorization": f"Bearer {make_es256_token(es256_keypair, sub=str(user))}"
            }
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=test_app),
                base_url="http://testserver",
            ) as client:
                profile = await client.put(
                    "/v1/me/profile",
                    headers=headers,
                    json={"display_name": "Streak", "timezone": "Pacific/Auckland"},
                )
                assert profile.status_code == 200

                exercise = await client.post(
                    "/v1/exercises",
                    headers=headers,
                    json={
                        "name": "Streak Press",
                        "modality": "strength",
                        "muscle_group": "chest",
                        "equipment": "barbell",
                    },
                )
                assert exercise.status_code == 201

                session_ids: list[str] = []
                for moment in performed_at:
                    created = await client.post(
                        "/v1/workouts",
                        headers=headers,
                        json={
                            "title": "Streak Session",
                            "performed_at": moment.isoformat(),
                            "sets": [
                                {
                                    "exercise_id": exercise.json()["id"],
                                    "entry_order": 0,
                                    "set_number": 1,
                                    "reps": 5,
                                    "weight_kg": 50,
                                }
                            ],
                        },
                    )
                    assert created.status_code == 201
                    session_ids.append(created.json()["id"])

                summary = (
                    await client.get("/v1/workouts/summary", headers=headers)
                ).json()
                assert summary["week_start_date"] == week_start.date().isoformat()
                assert summary["sessions_count"] == 1
                assert summary["weekly_streak_weeks"] == 3

                # An empty current week does not break the streak yet.
                deleted = await client.delete(
                    f"/v1/workouts/{session_ids[0]}", headers=headers
                )
                assert deleted.status_code == 204
                summary = (
                    await client.get("/v1/workouts/summary", headers=headers)
                ).json()
                assert summary["sessions_count"] == 0
                assert summary["weekly_streak_weeks"] == 2
        finally:
            await delete_auth_user(admin_conn, user)
            await pool.close()
            await jwks_client.aclose()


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


async def _get_catalog_strength_exercise_id(
    admin_conn: psycopg.AsyncConnection[Any],
) -> UUID:
    cur = await admin_conn.execute(
        "SELECT id FROM app.exercises WHERE slug = 'barbell-bench-press'"
    )
    row = await cur.fetchone()
    assert row is not None
    return row[0]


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


@dataclass(frozen=True)
class _TemplatesApi:
    client: httpx.AsyncClient
    pool: AsyncConnectionPool
    admin_conn: psycopg.AsyncConnection[Any]
    users: tuple[UUID, UUID]
    headers: tuple[dict[str, str], dict[str, str]]


@pytest.fixture
async def templates_api(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> AsyncIterator[_TemplatesApi]:
    """Run the app against local PostgreSQL with two ephemeral users."""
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
        min_size=3,
        max_size=4,
        timeout=5.0,
        kwargs={
            "prepare_threshold": None,
            "options": "-c statement_timeout=5000",
        },
    )
    test_app = create_app()
    test_app.state.jwks_client = jwks_client
    test_app.state.db_pool = pool
    users = (uuid4(), uuid4())
    headers_a, headers_b = (
        {"Authorization": f"Bearer {make_es256_token(es256_keypair, sub=str(uid))}"}
        for uid in users
    )

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        try:
            await pool.open()
            for user_id in users:
                await seed_auth_user(admin_conn, user_id=user_id)
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=test_app),
                base_url="http://testserver",
            ) as client:
                yield _TemplatesApi(
                    client=client,
                    pool=pool,
                    admin_conn=admin_conn,
                    users=users,
                    headers=(headers_a, headers_b),
                )
        finally:
            await pool.close()
            await jwks_client.aclose()
            for user_id in users:
                await delete_auth_user(admin_conn, user_id)


async def _wait_for_blocked_pids(
    admin_conn: psycopg.AsyncConnection[Any], blocker_pid: int, count: int
) -> list[int]:
    """Poll until exactly `count` backends wait for `blocker_pid`, or fail."""
    pids: list[int] = []
    for _ in range(300):
        cur = await admin_conn.execute(
            "SELECT pid FROM pg_stat_activity "
            "WHERE wait_event_type = 'Lock' AND %s = ANY(pg_blocking_pids(pid))",
            (blocker_pid,),
        )
        pids = [row[0] for row in await cur.fetchall()]
        if len(pids) == count:
            return pids
        await asyncio.sleep(0.01)
    raise AssertionError(
        f"Expected {count} backends blocked by {blocker_pid}, found {pids}."
    )


def _template_body(name: str, *exercise_ids: object) -> dict[str, Any]:
    return {
        "name": name,
        "exercises": [
            {"exercise_id": str(exercise_id), "sets": [{"target_reps_min": 5}]}
            for exercise_id in exercise_ids
        ],
    }


async def _get_exercise_ids_by_slug(
    admin_conn: psycopg.AsyncConnection[Any],
) -> dict[str, UUID]:
    cur = await admin_conn.execute(
        "SELECT slug, id FROM app.exercises WHERE user_id IS NULL"
    )
    return dict(await cur.fetchall())


async def test_workout_templates_api_crud_names_and_isolation(
    templates_api: _TemplatesApi,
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


async def _log_strength_session(
    api: _TemplatesApi,
    performed_at: datetime,
    sets: list[tuple[UUID, int, int, float | None]],
    *,
    template_id: str | None = None,
    user_index: int = 0,
) -> None:
    """Log (exercise, entry_order, set_number, weight) sets, optionally linked."""
    resp = await api.client.post(
        "/v1/workouts",
        headers=api.headers[user_index],
        json={
            "title": "History",
            "performed_at": performed_at.isoformat(),
            "sets": [
                {
                    "exercise_id": str(exercise_id),
                    "entry_order": entry_order,
                    "set_number": set_number,
                    "reps": 5,
                    "weight_kg": weight,
                }
                for exercise_id, entry_order, set_number, weight in sets
            ],
        },
    )
    assert resp.status_code == 201
    if template_id is not None:
        linked = await api.admin_conn.execute(
            "UPDATE app.workout_sessions SET template_id = %s WHERE id = %s",
            (template_id, resp.json()["id"]),
        )
        assert linked.rowcount == 1


async def test_workout_templates_api_list_order_and_last_use(
    templates_api: _TemplatesApi,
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
    templates_api: _TemplatesApi,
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
    templates_api: _TemplatesApi,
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
    templates_api: _TemplatesApi,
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
    templates_api: _TemplatesApi,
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
    templates_api: _TemplatesApi,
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
    templates_api: _TemplatesApi,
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
    templates_api: _TemplatesApi,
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
    templates_api: _TemplatesApi,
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
    templates_api: _TemplatesApi,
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


_HEALTH_TABLES = (
    "app.health_data_consents",
    "app.health_records",
    "app.external_activities",
    "app.health_data_imports",
)
_INSERT_CONSENT = "INSERT INTO app.health_data_consents (user_id) VALUES (%s)"
_INSERT_HEALTH_RECORD = (
    "INSERT INTO app.health_records "
    "(id, user_id, source, channel, data_type, source_record_id, "
    "start_at, end_at, utc_offset_minutes, payload) "
    "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 60, %s)"
)
_INSERT_EXTERNAL_ACTIVITY = (
    "INSERT INTO app.external_activities "
    "(record_id, user_id, channel, activity_type, source_type_code, "
    "start_at, end_at, utc_offset_minutes) "
    "VALUES (%s, %s, %s, 'running', 1002, %s, %s, 60)"
)
_INSERT_HEALTH_IMPORT = (
    "INSERT INTO app.health_data_imports (user_id, channel, last_completed_at) "
    "VALUES (%s, %s, now())"
)
_HEALTH_START_AT = datetime(2026, 12, 1, 8, 0, tzinfo=UTC)
_HEALTH_END_AT = _HEALTH_START_AT + timedelta(minutes=30)
_HEALTH_PAYLOAD = json.dumps({"row": {"datauuid": "abc"}, "format_version": "6315001"})


def _health_record_params(
    record_id: UUID,
    user_id: UUID,
    *,
    source: str = "samsung_health",
    channel: str = "export",
    data_type: str = "com.samsung.shealth.exercise",
    source_record_id: str | None = None,
    end_at: datetime | None = _HEALTH_END_AT,
    payload: str = _HEALTH_PAYLOAD,
) -> tuple[object, ...]:
    return (
        record_id,
        user_id,
        source,
        channel,
        data_type,
        source_record_id or record_id.hex,
        _HEALTH_START_AT,
        end_at,
        payload,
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


# --- US-0020 Nutrition Core ----------------------------------------------------------------

_NUTRITION_TABLES = (
    "app.nutrition_targets",
    "app.custom_foods",
    "app.nutrition_diary_entries",
    "app.saved_meals",
    "app.saved_meal_items",
)
_INSERT_TARGETS = (
    "INSERT INTO app.nutrition_targets "
    "(user_id, calories_kcal, protein_g, carbs_g, fat_g) "
    "VALUES (%s, 2200, 150, 250, 70)"
)
_INSERT_CUSTOM_FOOD = (
    "INSERT INTO app.custom_foods "
    "(id, user_id, name, barcode, calories_kcal_100g, protein_g_100g, "
    "carbs_g_100g, fat_g_100g) "
    "VALUES (%s, %s, %s, %s, 120, 10, 15, 2.5)"
)
_INSERT_CUSTOM_DIARY_ENTRY = (
    "INSERT INTO app.nutrition_diary_entries "
    "(id, user_id, entry_date, meal_slot, source_type, custom_food_id, food_name, "
    "calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g, quantity_g) "
    "VALUES (%s, %s, '2026-12-15', 'lunch', 'custom', %s, 'Snapshot food', "
    "120, 10, 15, 2.5, 150)"
)
_INSERT_SAVED_MEAL = (
    "INSERT INTO app.saved_meals (id, user_id, name) VALUES (%s, %s, %s)"
)
_INSERT_CUSTOM_MEAL_ITEM = (
    "INSERT INTO app.saved_meal_items "
    "(saved_meal_id, user_id, item_order, source_type, custom_food_id, food_name, "
    "calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g, quantity_g) "
    "VALUES (%s, %s, %s, 'custom', %s, 'Snapshot food', 120, 10, 15, 2.5, 80)"
)
_NUTRITION_DATE = "2026-12-15"
_OFF_SNAPSHOT: dict[str, Any] = {
    "food_name": "Oat drink",
    "brand": "Brand",
    "barcode": "4006381333931",
    "calories_kcal_100g": 46,
    "protein_g_100g": 1.0,
    "carbs_g_100g": 6.7,
    "fat_g_100g": 1.5,
}


def _custom_food_body(name: str, barcode: str | None = None) -> dict[str, Any]:
    return {
        "name": name,
        "brand": None,
        "barcode": barcode,
        "calories_kcal_100g": 250,
        "protein_g_100g": 12.5,
        "carbs_g_100g": 30,
        "fat_g_100g": 8.25,
    }


def _off_diary_body(entry_date: str = _NUTRITION_DATE) -> dict[str, Any]:
    return {
        "entry_date": entry_date,
        "meal_slot": "breakfast",
        "item": {
            "source_type": "open_food_facts",
            "off_code": "4006381333931",
            "snapshot": _OFF_SNAPSHOT,
            "quantity_g": 200,
        },
    }


def _off_saved_meal_body(name: str) -> dict[str, Any]:
    return {
        "name": name,
        "items": [
            {
                "source_type": "open_food_facts",
                "off_code": "4006381333931",
                "snapshot": _OFF_SNAPSHOT,
                "quantity_g": 250,
            }
        ],
    }


async def _seed_nutrition_rows(
    conn: psycopg.AsyncConnection[Any], user_id: UUID, *, barcode: str | None = None
) -> dict[str, UUID]:
    """Insert one row per nutrition table, cross-referenced, under the user's RLS context."""
    ids = {"food": uuid4(), "entry": uuid4(), "meal": uuid4()}
    await conn.execute(_INSERT_TARGETS, (user_id,))
    await conn.execute(
        _INSERT_CUSTOM_FOOD, (ids["food"], user_id, "Seed food", barcode)
    )
    await conn.execute(_INSERT_CUSTOM_DIARY_ENTRY, (ids["entry"], user_id, ids["food"]))
    await conn.execute(_INSERT_SAVED_MEAL, (ids["meal"], user_id, "Seed meal"))
    await conn.execute(_INSERT_CUSTOM_MEAL_ITEM, (ids["meal"], user_id, 0, ids["food"]))
    return ids


async def _count_user_rows(
    admin_conn: psycopg.AsyncConnection[Any], tables: tuple[str, ...], user_id: UUID
) -> dict[str, int]:
    counts: dict[str, int] = {}
    for table_name in tables:
        cur = await admin_conn.execute(
            f"SELECT count(*) FROM {table_name} WHERE user_id = %s", (user_id,)
        )
        row = await cur.fetchone()
        assert row is not None
        counts[table_name] = int(row[0])
    return counts


async def test_elumia_api_fails_closed_on_nutrition_tables_without_set_local_role() -> (
    None
):
    async with await psycopg.AsyncConnection.connect(
        get_local_database_url(), autocommit=True
    ) as conn:
        for table_name in _NUTRITION_TABLES:
            with pytest.raises(pg_errors.InsufficientPrivilege):
                await conn.execute(f"SELECT * FROM {table_name} LIMIT 1")


async def test_nutrition_rls_isolation_across_all_tables() -> None:
    """User B can neither read, change, delete, nor forge User A's nutrition rows."""
    owner = uuid4()
    intruder = uuid4()

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=owner)
        await seed_auth_user(admin_conn, user_id=intruder)
        try:
            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn:
                async with conn.transaction():
                    await _set_rls_context(conn, owner)
                    ids = await _seed_nutrition_rows(conn, owner)
                    for table_name in _NUTRITION_TABLES:
                        cur = await conn.execute(f"SELECT count(*) FROM {table_name}")
                        assert await cur.fetchone() == (1,)

                async with conn.transaction():
                    await _set_rls_context(conn, intruder)
                    for table_name in _NUTRITION_TABLES:
                        cur = await conn.execute(f"SELECT user_id FROM {table_name}")
                        assert await cur.fetchall() == []
                        deleted = await conn.execute(f"DELETE FROM {table_name}")
                        assert deleted.rowcount == 0
                    for sql in (
                        "UPDATE app.nutrition_targets SET calories_kcal = 900",
                        "UPDATE app.custom_foods SET name = 'Tampered'",
                        "UPDATE app.nutrition_diary_entries SET quantity_g = 1",
                        "UPDATE app.saved_meals SET name = 'Tampered'",
                        "UPDATE app.saved_meal_items SET quantity_g = 1",
                    ):
                        changed = await conn.execute(sql)
                        assert changed.rowcount == 0

                    forged_inserts: list[tuple[str, tuple[object, ...]]] = [
                        (_INSERT_TARGETS, (owner,)),
                        (_INSERT_CUSTOM_FOOD, (uuid4(), owner, "Forged", None)),
                        (_INSERT_CUSTOM_DIARY_ENTRY, (uuid4(), owner, None)),
                        (_INSERT_SAVED_MEAL, (uuid4(), owner, "Forged")),
                        (_INSERT_CUSTOM_MEAL_ITEM, (ids["meal"], owner, 1, None)),
                    ]
                    for sql, params in forged_inserts:
                        with pytest.raises(
                            pg_errors.InsufficientPrivilege,
                            match="row-level security policy",
                        ):
                            async with conn.transaction():
                                await conn.execute(sql, params)

            counts = await _count_user_rows(admin_conn, _NUTRITION_TABLES, owner)
            assert counts == dict.fromkeys(_NUTRITION_TABLES, 1)
            cur = await admin_conn.execute(
                "SELECT n.calories_kcal, f.name, e.quantity_g, m.name, i.quantity_g "
                "FROM app.nutrition_targets n "
                "JOIN app.custom_foods f ON f.user_id = n.user_id "
                "JOIN app.nutrition_diary_entries e ON e.user_id = n.user_id "
                "JOIN app.saved_meals m ON m.user_id = n.user_id "
                "JOIN app.saved_meal_items i ON i.saved_meal_id = m.id "
                "WHERE n.user_id = %s",
                (owner,),
            )
            assert await cur.fetchone() == (
                2200,
                "Seed food",
                Decimal("150.00"),
                "Seed meal",
                Decimal("80.00"),
            )
        finally:
            await delete_auth_user(admin_conn, intruder)
            await delete_auth_user(admin_conn, owner)


async def test_nutrition_api_isolation_between_users(
    templates_api: _TemplatesApi,
) -> None:
    client = templates_api.client
    headers_a, headers_b = templates_api.headers

    food = await client.post(
        "/v1/nutrition/custom-foods",
        headers=headers_a,
        json=_custom_food_body("Private food", "012345678905"),
    )
    assert food.status_code == 201
    food_id = food.json()["id"]
    targets = await client.put(
        "/v1/nutrition/targets",
        headers=headers_a,
        json={"calories_kcal": 2000, "protein_g": 140, "carbs_g": 220, "fat_g": 60},
    )
    assert targets.status_code == 200
    entry = await client.post(
        "/v1/nutrition/diary/entries", headers=headers_a, json=_off_diary_body()
    )
    assert entry.status_code == 201
    entry_id = entry.json()["id"]
    meal = await client.post(
        "/v1/nutrition/saved-meals",
        headers=headers_a,
        json=_off_saved_meal_body("Private meal"),
    )
    assert meal.status_code == 201
    meal_id = meal.json()["id"]

    # User B sees nothing of User A's data.
    listed = await client.get("/v1/nutrition/custom-foods", headers=headers_b)
    assert listed.status_code == 200
    assert listed.json()["total"] == 0
    targets_b = await client.get("/v1/nutrition/targets", headers=headers_b)
    assert targets_b.json() == {"configured": False, "targets": None}
    diary_b = await client.get(
        "/v1/nutrition/diary", headers=headers_b, params={"date": _NUTRITION_DATE}
    )
    assert diary_b.status_code == 200
    assert all(slot["entries"] == [] for slot in diary_b.json()["slots"])
    meals_b = await client.get("/v1/nutrition/saved-meals", headers=headers_b)
    assert meals_b.status_code == 200
    assert meals_b.json() == []

    # User B cannot read, change, delete, or apply User A's rows by id.
    for method, path, body in (
        ("GET", f"/v1/nutrition/saved-meals/{meal_id}", None),
        ("DELETE", f"/v1/nutrition/saved-meals/{meal_id}", None),
        (
            "POST",
            f"/v1/nutrition/saved-meals/{meal_id}/apply",
            {"entry_date": _NUTRITION_DATE, "meal_slot": "dinner"},
        ),
        (
            "PUT",
            f"/v1/nutrition/custom-foods/{food_id}",
            _custom_food_body("Tampered"),
        ),
        ("DELETE", f"/v1/nutrition/custom-foods/{food_id}", None),
        ("PUT", f"/v1/nutrition/diary/entries/{entry_id}", {"quantity_g": 1}),
        ("DELETE", f"/v1/nutrition/diary/entries/{entry_id}", None),
    ):
        response = await client.request(method, path, headers=headers_b, json=body)
        assert response.status_code == 404, (method, path, response.text)

    # User B cannot log or save User A's custom food through the API.
    stolen_entry = await client.post(
        "/v1/nutrition/diary/entries",
        headers=headers_b,
        json={
            "entry_date": _NUTRITION_DATE,
            "meal_slot": "lunch",
            "item": {
                "source_type": "custom",
                "custom_food_id": food_id,
                "quantity_g": 100,
            },
        },
    )
    assert stolen_entry.status_code == 422
    stolen_meal = await client.post(
        "/v1/nutrition/saved-meals",
        headers=headers_b,
        json={
            "name": "Stolen",
            "items": [
                {"source_type": "custom", "custom_food_id": food_id, "quantity_g": 50}
            ],
        },
    )
    assert stolen_meal.status_code == 422

    # User A's rows are untouched.
    meal_a = await client.get(f"/v1/nutrition/saved-meals/{meal_id}", headers=headers_a)
    assert meal_a.status_code == 200
    assert meal_a.json()["name"] == "Private meal"
    foods_a = await client.get("/v1/nutrition/custom-foods", headers=headers_a)
    assert [item["name"] for item in foods_a.json()["items"]] == ["Private food"]


async def test_nutrition_composite_fks_reject_cross_owner_references() -> None:
    """FK checks bypass RLS, so composite owner keys must reject other users' parents."""
    owner = uuid4()
    intruder = uuid4()

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=owner)
        await seed_auth_user(admin_conn, user_id=intruder)
        try:
            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn:
                async with conn.transaction():
                    await _set_rls_context(conn, owner)
                    ids = await _seed_nutrition_rows(conn, owner)

                async with conn.transaction():
                    await _set_rls_context(conn, intruder)
                    own_meal = uuid4()
                    await conn.execute(_INSERT_SAVED_MEAL, (own_meal, intruder, "Mine"))
                    cases: list[tuple[str, tuple[object, ...], str]] = [
                        (
                            _INSERT_CUSTOM_DIARY_ENTRY,
                            (uuid4(), intruder, ids["food"]),
                            "nutrition_diary_entries_custom_food_owner_fk",
                        ),
                        (
                            _INSERT_CUSTOM_MEAL_ITEM,
                            (own_meal, intruder, 0, ids["food"]),
                            "saved_meal_items_custom_food_owner_fk",
                        ),
                        (
                            _INSERT_CUSTOM_MEAL_ITEM,
                            (ids["meal"], intruder, 1, None),
                            "saved_meal_items_meal_owner_fk",
                        ),
                    ]
                    for sql, params, constraint in cases:
                        with pytest.raises(pg_errors.ForeignKeyViolation) as exc_info:
                            async with conn.transaction():
                                await conn.execute(sql, params)
                        assert exc_info.value.diag.constraint_name == constraint

            # The admin connection bypasses RLS: the composite FK alone still refuses.
            with pytest.raises(pg_errors.ForeignKeyViolation):
                await admin_conn.execute(
                    _INSERT_CUSTOM_DIARY_ENTRY, (uuid4(), intruder, ids["food"])
                )
            counts = await _count_user_rows(admin_conn, _NUTRITION_TABLES, intruder)
            assert counts["app.nutrition_diary_entries"] == 0
            assert counts["app.saved_meal_items"] == 0
        finally:
            await delete_auth_user(admin_conn, intruder)
            await delete_auth_user(admin_conn, owner)


async def test_custom_foods_canonical_barcode_unique_index(
    templates_api: _TemplatesApi,
) -> None:
    client, admin_conn = templates_api.client, templates_api.admin_conn
    user_a, user_b = templates_api.users
    headers_a, headers_b = templates_api.headers

    async with await psycopg.AsyncConnection.connect(
        get_local_database_url(), autocommit=True
    ) as conn:
        async with conn.transaction():
            await _set_rls_context(conn, user_a)
            await conn.execute(
                _INSERT_CUSTOM_FOOD, (uuid4(), user_a, "UPC food", "012345678905")
            )
            with pytest.raises(pg_errors.UniqueViolation) as exc_info:
                async with conn.transaction():
                    await conn.execute(
                        _INSERT_CUSTOM_FOOD,
                        (uuid4(), user_a, "EAN food", "0012345678905"),
                    )
            assert (
                exc_info.value.diag.constraint_name
                == "custom_foods_user_canonical_barcode_uq"
            )

        # The same canonical barcode is allowed for a distinct user.
        async with conn.transaction():
            await _set_rls_context(conn, user_b)
            await conn.execute(
                _INSERT_CUSTOM_FOOD, (uuid4(), user_b, "EAN food", "0012345678905")
            )

    # The API maps the canonical collision to 409 in both directions.
    duplicate = await client.post(
        "/v1/nutrition/custom-foods",
        headers=headers_a,
        json=_custom_food_body("Another EAN food", "0012345678905"),
    )
    assert duplicate.status_code == 409
    assert (
        duplicate.json()["error"]["message"]
        == "A custom food with this barcode already exists."
    )
    duplicate_b = await client.post(
        "/v1/nutrition/custom-foods",
        headers=headers_b,
        json=_custom_food_body("Another UPC food", "012345678905"),
    )
    assert duplicate_b.status_code == 409

    # Barcode lookup resolves the other form from the user's own custom food only
    # (no Open Food Facts client is configured, so a miss would be a 503).
    lookup_a = await client.get(
        "/v1/nutrition/foods/barcode/0012345678905", headers=headers_a
    )
    assert lookup_a.status_code == 200
    assert lookup_a.json()["found"] is True
    assert lookup_a.json()["food"]["food_name"] == "UPC food"
    lookup_b = await client.get(
        "/v1/nutrition/foods/barcode/012345678905", headers=headers_b
    )
    assert lookup_b.status_code == 200
    assert lookup_b.json()["food"]["food_name"] == "EAN food"

    cur = await admin_conn.execute(
        "SELECT count(*) FROM app.custom_foods WHERE user_id = ANY(%s)",
        ([user_a, user_b],),
    )
    assert await cur.fetchone() == (2,)


async def test_custom_food_deletion_sets_null_and_preserves_snapshots(
    templates_api: _TemplatesApi,
) -> None:
    client, admin_conn = templates_api.client, templates_api.admin_conn
    user_id, headers = templates_api.users[0], templates_api.headers[0]

    food = await client.post(
        "/v1/nutrition/custom-foods",
        headers=headers,
        json={**_custom_food_body("Greek yogurt", "4006381333931"), "brand": "Farm"},
    )
    assert food.status_code == 201
    food_id = food.json()["id"]
    entry = await client.post(
        "/v1/nutrition/diary/entries",
        headers=headers,
        json={
            "entry_date": _NUTRITION_DATE,
            "meal_slot": "breakfast",
            "item": {
                "source_type": "custom",
                "custom_food_id": food_id,
                "quantity_g": 150,
            },
        },
    )
    assert entry.status_code == 201
    meal = await client.post(
        "/v1/nutrition/saved-meals",
        headers=headers,
        json={
            "name": "Yogurt bowl",
            "items": [
                {"source_type": "custom", "custom_food_id": food_id, "quantity_g": 200}
            ],
        },
    )
    assert meal.status_code == 201
    meal_id = meal.json()["id"]

    snapshot_sql = (
        "SELECT source_type, custom_food_id, off_code, food_name, brand, barcode, "
        "calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g, quantity_g "
        "FROM {table} WHERE user_id = %s"
    )

    async def _snapshots() -> list[tuple[Any, ...]]:
        rows: list[tuple[Any, ...]] = []
        for table_name in ("app.nutrition_diary_entries", "app.saved_meal_items"):
            cur = await admin_conn.execute(
                snapshot_sql.format(table=table_name), (user_id,)
            )
            rows.extend(await cur.fetchall())
        return rows

    before = await _snapshots()
    assert [row[1] for row in before] == [UUID(food_id), UUID(food_id)]

    deleted = await client.delete(
        f"/v1/nutrition/custom-foods/{food_id}", headers=headers
    )
    assert deleted.status_code == 204

    after = await _snapshots()
    assert [row[1] for row in after] == [None, None]
    assert [(row[0], *row[2:]) for row in after] == [
        (row[0], *row[2:]) for row in before
    ]
    assert after[0][3:6] == ("Greek yogurt", "Farm", "4006381333931")

    # The API still returns both snapshots, now detached from the custom food.
    diary = await client.get(
        "/v1/nutrition/diary", headers=headers, params={"date": _NUTRITION_DATE}
    )
    entries = [e for slot in diary.json()["slots"] for e in slot["entries"]]
    assert [(e["custom_food_id"], e["food_name"]) for e in entries] == [
        (None, "Greek yogurt")
    ]
    meal_detail = await client.get(
        f"/v1/nutrition/saved-meals/{meal_id}", headers=headers
    )
    assert meal_detail.status_code == 200
    items = meal_detail.json()["items"]
    assert [(i["custom_food_id"], i["food_name"]) for i in items] == [
        (None, "Greek yogurt")
    ]


async def test_nutrition_tables_cascade_on_account_deletion() -> None:
    user_id = uuid4()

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
                await _seed_nutrition_rows(conn, user_id, barcode="012345678905")
            counts = await _count_user_rows(admin_conn, _NUTRITION_TABLES, user_id)
            assert counts == dict.fromkeys(_NUTRITION_TABLES, 1)
        finally:
            await delete_auth_user(admin_conn, user_id)

        counts = await _count_user_rows(admin_conn, _NUTRITION_TABLES, user_id)
        assert counts == dict.fromkeys(_NUTRITION_TABLES, 0)


async def _race_two_creates(
    api: _TemplatesApi,
    lock_sql: str,
    lock_params: tuple[object, ...],
    create: Callable[[str], Any],
) -> tuple[httpx.Response, httpx.Response]:
    """Hold the advisory lock until both requests wait on it, then release."""
    async with (
        asyncio.TaskGroup() as tasks,
        api.pool.connection() as holder,
        holder.transaction(),
    ):
        await holder.execute(lock_sql, lock_params)
        requests = [tasks.create_task(create(name)) for name in ("Race A", "Race B")]
        await _wait_for_blocked_pids(api.admin_conn, holder.info.backend_pid, 2)
    created, rejected = sorted(
        (task.result() for task in requests), key=lambda resp: resp.status_code
    )
    return created, rejected


async def test_concurrent_custom_food_creation_at_cap_yields_one_conflict(
    templates_api: _TemplatesApi,
) -> None:
    client, admin_conn = templates_api.client, templates_api.admin_conn
    user_id, headers = templates_api.users[0], templates_api.headers[0]
    await admin_conn.execute(
        "INSERT INTO app.custom_foods "
        "(user_id, name, calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g) "
        "SELECT %s, 'Food ' || n, 100, 1, 1, 1 FROM generate_series(1, 499) AS n",
        (user_id,),
    )

    async def _create(name: str) -> httpx.Response:
        return await client.post(
            "/v1/nutrition/custom-foods", headers=headers, json=_custom_food_body(name)
        )

    created, rejected = await _race_two_creates(
        templates_api, _LOCK_USER_CUSTOM_FOODS_SQL, (user_id,), _create
    )
    assert (created.status_code, rejected.status_code) == (201, 409)
    assert rejected.json()["error"]["message"] == "Maximum of 500 custom foods reached."
    counts = await _count_user_rows(admin_conn, ("app.custom_foods",), user_id)
    assert counts == {"app.custom_foods": 500}

    # Other users are unaffected by this user's cap.
    other = await client.post(
        "/v1/nutrition/custom-foods",
        headers=templates_api.headers[1],
        json=_custom_food_body("Other user food"),
    )
    assert other.status_code == 201


async def test_concurrent_saved_meal_creation_at_cap_yields_one_conflict(
    templates_api: _TemplatesApi,
) -> None:
    client, admin_conn = templates_api.client, templates_api.admin_conn
    user_id, headers = templates_api.users[0], templates_api.headers[0]
    await admin_conn.execute(
        "INSERT INTO app.saved_meals (user_id, name) "
        "SELECT %s, 'Meal ' || n FROM generate_series(1, 99) AS n",
        (user_id,),
    )

    async def _create(name: str) -> httpx.Response:
        return await client.post(
            "/v1/nutrition/saved-meals",
            headers=headers,
            json=_off_saved_meal_body(name),
        )

    created, rejected = await _race_two_creates(
        templates_api, _LOCK_USER_SAVED_MEALS_SQL, (user_id,), _create
    )
    assert (created.status_code, rejected.status_code) == (201, 409)
    assert rejected.json()["error"]["message"] == "Maximum of 100 saved meals reached."
    counts = await _count_user_rows(admin_conn, ("app.saved_meals",), user_id)
    assert counts == {"app.saved_meals": 100}

    # The cap also applies to capturing a meal slot as a Saved Meal.
    entry = await client.post(
        "/v1/nutrition/diary/entries", headers=headers, json=_off_diary_body()
    )
    assert entry.status_code == 201
    from_slot = await client.post(
        "/v1/nutrition/saved-meals/from-slot",
        headers=headers,
        json={
            "name": "From slot",
            "entry_date": _NUTRITION_DATE,
            "meal_slot": "breakfast",
        },
    )
    assert from_slot.status_code == 409


async def test_concurrent_diary_entry_creation_at_daily_cap_yields_one_conflict(
    templates_api: _TemplatesApi,
) -> None:
    client, admin_conn = templates_api.client, templates_api.admin_conn
    user_id, headers = templates_api.users[0], templates_api.headers[0]
    await admin_conn.execute(
        "INSERT INTO app.nutrition_diary_entries "
        "(user_id, entry_date, meal_slot, source_type, off_code, food_name, "
        "calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g, quantity_g) "
        "SELECT %s, %s, 'snacks', 'open_food_facts', 'code-' || n, 'Food ' || n, "
        "100, 1, 1, 1, 10 FROM generate_series(1, 99) AS n",
        (user_id, _NUTRITION_DATE),
    )

    async def _create(_name: str) -> httpx.Response:
        return await client.post(
            "/v1/nutrition/diary/entries", headers=headers, json=_off_diary_body()
        )

    created, rejected = await _race_two_creates(
        templates_api,
        _LOCK_USER_DAY_ENTRIES_SQL,
        (user_id, _NUTRITION_DATE),
        _create,
    )
    assert (created.status_code, rejected.status_code) == (201, 409)
    assert (
        rejected.json()["error"]["message"]
        == "Maximum of 100 diary entries per day reached."
    )
    cur = await admin_conn.execute(
        "SELECT entry_date::text, count(*) FROM app.nutrition_diary_entries "
        "WHERE user_id = %s GROUP BY entry_date",
        (user_id,),
    )
    assert await cur.fetchall() == [(_NUTRITION_DATE, 100)]

    # Applying a Saved Meal is capped too, while another day is still free.
    meal = await client.post(
        "/v1/nutrition/saved-meals",
        headers=headers,
        json=_off_saved_meal_body("Capped meal"),
    )
    assert meal.status_code == 201
    apply_path = f"/v1/nutrition/saved-meals/{meal.json()['id']}/apply"
    capped = await client.post(
        apply_path,
        headers=headers,
        json={"entry_date": _NUTRITION_DATE, "meal_slot": "dinner"},
    )
    assert capped.status_code == 409
    next_day = await client.post(
        apply_path,
        headers=headers,
        json={"entry_date": "2026-12-16", "meal_slot": "dinner"},
    )
    assert next_day.status_code == 201


async def test_samsung_health_deletion_and_nutrition_deletes_are_isolated(
    templates_api: _TemplatesApi,
) -> None:
    """AC-11: health data deletion and nutrition deletes never touch each other."""
    client, admin_conn = templates_api.client, templates_api.admin_conn
    user_id, headers = templates_api.users[0], templates_api.headers[0]
    record_id = uuid4()
    nutrition_tables = _NUTRITION_TABLES
    health_tables = ("app.health_records", "app.external_activities")

    async with (
        await psycopg.AsyncConnection.connect(
            get_local_database_url(), autocommit=True
        ) as conn,
        conn.transaction(),
    ):
        await _set_rls_context(conn, user_id)
        ids = await _seed_nutrition_rows(conn, user_id)
        await conn.execute(_INSERT_CONSENT, (user_id,))
        await conn.execute(
            _INSERT_HEALTH_RECORD, _health_record_params(record_id, user_id)
        )
        await conn.execute(
            _INSERT_EXTERNAL_ACTIVITY,
            (record_id, user_id, "export", _HEALTH_START_AT, _HEALTH_END_AT),
        )

    # Nutrition deletes leave Samsung Health data untouched.
    second_entry = await client.post(
        "/v1/nutrition/diary/entries", headers=headers, json=_off_diary_body()
    )
    assert second_entry.status_code == 201
    for path in (
        f"/v1/nutrition/diary/entries/{second_entry.json()['id']}",
        f"/v1/nutrition/saved-meals/{ids['meal']}",
    ):
        assert (await client.delete(path, headers=headers)).status_code == 204
    assert await _count_user_rows(admin_conn, health_tables, user_id) == {
        "app.health_records": 1,
        "app.external_activities": 1,
    }

    before = await _count_user_rows(admin_conn, nutrition_tables, user_id)
    assert before == {
        "app.nutrition_targets": 1,
        "app.custom_foods": 1,
        "app.nutrition_diary_entries": 1,
        "app.saved_meals": 0,
        "app.saved_meal_items": 0,
    }

    # Samsung Health "Delete imported data" leaves every nutrition table untouched.
    deleted = await client.delete("/v1/health/data", headers=headers)
    assert deleted.status_code == 204
    assert await _count_user_rows(admin_conn, health_tables, user_id) == {
        "app.health_records": 0,
        "app.external_activities": 0,
    }
    assert await _count_user_rows(admin_conn, nutrition_tables, user_id) == before
    cur = await admin_conn.execute(
        "SELECT custom_food_id FROM app.nutrition_diary_entries WHERE id = %s",
        (ids["entry"],),
    )
    assert await cur.fetchone() == (ids["food"],)


async def test_exercise_insights_rls_isolation_external_activities_and_pr_consistency(
    templates_api: _TemplatesApi,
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
    templates_api: _TemplatesApi,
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
    templates_api: _TemplatesApi,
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
