import asyncio
from collections.abc import Callable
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
                    },
                )
                assert put_a.status_code == 200
                updated_at_first = put_a.json()["profile"]["updated_at"]

                # 2. User B cannot see User A's profile.
                me_b = await client.get("/v1/me", headers=headers_b)
                assert me_b.status_code == 200
                assert me_b.json()["onboarding_state"] == "needs_profile"
                assert me_b.json()["profile"] is None

                # 3. Direct SQL as User B under RLS cannot SELECT or UPDATE User A's row.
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
                        "SELECT id FROM app.profiles WHERE id = %s",
                        (user_a,),
                    )
                    assert await cur_select.fetchall() == []

                    cur_update = await conn.execute(
                        "UPDATE app.profiles SET display_name = 'Tampered' WHERE id = %s",
                        (user_a,),
                    )
                    assert cur_update.rowcount == 0

                # 4. Updating User A advances updated_at via trigger and preserves omitted fields.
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
                assert updated_profile["updated_at"] > updated_at_first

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
                    json={"display_name": "Pool User A"},
                )
                assert resp_a1.status_code == 200

                resp_b1 = await client.put(
                    "/v1/me/profile",
                    headers=headers_b,
                    json={"display_name": "Pool User B"},
                )
                assert resp_b1.status_code == 200

                # Consecutive requests reuse the single pooled connection without leaking auth.uid().
                me_a = await client.get("/v1/me", headers=headers_a)
                me_b = await client.get("/v1/me", headers=headers_b)
                me_a_again = await client.get("/v1/me", headers=headers_a)

                assert me_a.status_code == 200
                assert me_a.json()["profile"]["display_name"] == "Pool User A"
                assert me_b.status_code == 200
                assert me_b.json()["profile"]["display_name"] == "Pool User B"
                assert me_a_again.status_code == 200
                assert me_a_again.json()["profile"]["display_name"] == "Pool User A"
        finally:
            await delete_auth_user(admin_conn, user_a)
            await delete_auth_user(admin_conn, user_b)
            await pool.close()
            await jwks_client.aclose()
