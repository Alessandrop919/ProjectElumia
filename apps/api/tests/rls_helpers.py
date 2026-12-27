import asyncio
import json
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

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
    make_es256_token,
    seed_auth_user,
)
from psycopg_pool import AsyncConnectionPool

from api.auth.jwks import JWKSClient
from api.main import create_app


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


async def _get_catalog_strength_exercise_id(
    admin_conn: psycopg.AsyncConnection[Any],
) -> UUID:
    cur = await admin_conn.execute(
        "SELECT id FROM app.exercises WHERE slug = 'barbell-bench-press'"
    )
    row = await cur.fetchone()
    assert row is not None
    return row[0]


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


async def _get_exercise_ids_by_slug(
    admin_conn: psycopg.AsyncConnection[Any],
) -> dict[str, UUID]:
    cur = await admin_conn.execute(
        "SELECT slug, id FROM app.exercises WHERE user_id IS NULL"
    )
    return dict(await cur.fetchall())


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


_INSERT_CONSENT = "INSERT INTO app.health_data_consents (user_id, version) VALUES (%s, 2)"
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
