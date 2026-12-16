import asyncio
import json
import time
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from typing import Annotated, Any
from uuid import UUID, uuid4

import httpx
import jwt
import pytest
from conftest import (
    TEST_JWKS_URL,
    TEST_JWT_AUDIENCE,
    TEST_JWT_ISSUER,
    TEST_SUPABASE_URL,
    ES256KeyPair,
    FakeClock,
    generate_es256_keypair,
    make_es256_token,
)
from fastapi import Depends, FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient

from api.auth.dependencies import get_current_user
from api.auth.jwks import AuthenticatedUser, JWKSClient
from api.config import CorsSettings, Settings
from api.db.session import AuthenticatedDb, create_db_pool, get_authenticated_db
from api.schemas.errors import (
    ApiError,
    AuthServiceUnavailableError,
    UnauthorizedError,
)


def _build_client(
    transport: httpx.AsyncBaseTransport,
    clock: FakeClock,
    *,
    cache_ttl_seconds: int = 600,
    unknown_kid_cooldown_seconds: int = 60,
) -> JWKSClient:
    return JWKSClient(
        jwks_url=TEST_JWKS_URL,
        issuer=TEST_JWT_ISSUER,
        audience=TEST_JWT_AUDIENCE,
        cache_ttl_seconds=cache_ttl_seconds,
        unknown_kid_cooldown_seconds=unknown_kid_cooldown_seconds,
        transport=transport,
        clock=clock,
    )


def test_settings_jwks_url_and_defaults() -> None:
    cors = CorsSettings(_env_file=None)
    assert cors.cors_origins == []

    settings = Settings(
        _env_file=None,
        database_url="postgresql://elumia_api:pw@127.0.0.1:54322/postgres",
        supabase_url="http://127.0.0.1:54321/",
        supabase_jwt_issuer="http://127.0.0.1:54321/auth/v1",
    )
    assert settings.jwks_url == TEST_JWKS_URL
    assert settings.supabase_jwt_audience == "authenticated"
    assert settings.jwks_cache_ttl_seconds == 600
    assert settings.jwks_unknown_kid_cooldown_seconds == 60
    assert settings.db_pool_min_size == 1
    assert settings.db_pool_max_size == 10
    assert settings.db_pool_timeout_seconds == 5.0

    pool = create_db_pool(settings)
    assert pool.min_size == 1
    assert pool.max_size == 10
    assert pool.timeout == 5.0


async def test_verify_valid_es256_token_and_ttl_cache_hit(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, call_count = jwks_transport_factory([es256_keypair.public_jwk])
    client = _build_client(transport, fake_clock)
    user_id = uuid4()
    token = make_es256_token(es256_keypair, sub=str(user_id))

    try:
        user_1 = await client.verify_token(token)
        assert user_1.user_id == user_id
        assert user_1.role == "authenticated"
        assert user_1.aud == "authenticated"
        assert user_1.raw_claims["sub"] == str(user_id)
        assert call_count[0] == 1

        # Second call within 600s TTL hits in-memory cache with no upstream fetch.
        fake_clock.advance(599.0)
        user_2 = await client.verify_token(token)
        assert user_2.user_id == user_id
        assert call_count[0] == 1

        # Advancing past TTL triggers a single refresh.
        fake_clock.advance(2.0)
        user_3 = await client.verify_token(token)
        assert user_3.user_id == user_id
        assert call_count[0] == 2
    finally:
        await client.aclose()


async def test_verify_supabase_shaped_token_without_nbf(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, call_count = jwks_transport_factory([es256_keypair.public_jwk])
    client = _build_client(transport, fake_clock)
    user_id = uuid4()
    issued_at = int(time.time())
    token = make_es256_token(
        es256_keypair,
        sub=str(user_id),
        include_nbf=False,
        extra_claims={"iat": issued_at},
    )

    try:
        user = await client.verify_token(token)
        assert user.user_id == user_id
        assert user.role == "authenticated"
        assert user.aud == "authenticated"
        assert user.raw_claims["sub"] == str(user_id)
        assert user.raw_claims["iat"] == issued_at
        assert "nbf" not in user.raw_claims
        assert call_count[0] == 1
    finally:
        await client.aclose()


async def test_verify_token_accepts_leeway_window(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    client = _build_client(transport, fake_clock)
    user_id = uuid4()

    try:
        slightly_expired = make_es256_token(
            es256_keypair, sub=str(user_id), exp_offset_seconds=-10
        )
        user = await client.verify_token(slightly_expired)
        assert user.user_id == user_id

        slightly_future_nbf = make_es256_token(
            es256_keypair, sub=str(user_id), nbf_offset_seconds=10
        )
        user = await client.verify_token(slightly_future_nbf)
        assert user.user_id == user_id
    finally:
        await client.aclose()


async def test_key_rotation_and_unknown_kid_cooldown(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    active_keys = [es256_keypair.public_jwk]
    transport, call_count = jwks_transport_factory(active_keys)
    client = _build_client(transport, fake_clock)

    try:
        # Warm cache with primary key.
        await client.verify_token(make_es256_token(es256_keypair))
        assert call_count[0] == 1

        # First unknown kid triggers one refetch, fails with 401, and starts 60s cooldown.
        unknown_key = generate_es256_keypair(kid="kid-unknown")
        with pytest.raises(UnauthorizedError):
            await client.verify_token(make_es256_token(unknown_key))
        assert call_count[0] == 2

        # Flood of unknown kids during the 60s cooldown must NOT trigger upstream fetches.
        fake_clock.advance(30.0)
        for idx in range(5):
            flood_key = generate_es256_keypair(kid=f"kid-flood-{idx}")
            with pytest.raises(UnauthorizedError):
                await client.verify_token(make_es256_token(flood_key))
        assert call_count[0] == 2

        # Key rotation occurs on Supabase; once cooldown elapses, new kid triggers refetch and succeeds.
        rotated_key = generate_es256_keypair(kid="kid-rotated")
        active_keys.append(rotated_key.public_jwk)
        fake_clock.advance(31.0)

        rotated_user_id = uuid4()
        user = await client.verify_token(
            make_es256_token(rotated_key, sub=str(rotated_user_id))
        )
        assert user.user_id == rotated_user_id
        assert call_count[0] == 3
    finally:
        await client.aclose()


async def test_rejects_hs256_and_none_algorithms_without_fetching_jwks(
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, call_count = jwks_transport_factory([])
    client = _build_client(transport, fake_clock)
    now = int(time.time())
    payload = {
        "sub": str(uuid4()),
        "iss": TEST_JWT_ISSUER,
        "aud": TEST_JWT_AUDIENCE,
        "role": "authenticated",
        "exp": now + 3600,
        "nbf": now,
    }

    try:
        hs256_token = jwt.encode(
            payload,
            "super-secret-symmetric-key-that-must-be-rejected",
            algorithm="HS256",
            headers={"kid": "kid-hs"},
        )
        with pytest.raises(UnauthorizedError) as exc_info:
            await client.verify_token(hs256_token)
        assert exc_info.value.status_code == 401
        assert exc_info.value.code == "unauthorized"

        none_token = jwt.encode(payload, key=None, algorithm="none")
        with pytest.raises(UnauthorizedError) as exc_info:
            await client.verify_token(none_token)
        assert exc_info.value.status_code == 401
        assert call_count[0] == 0
    finally:
        await client.aclose()


@pytest.mark.parametrize(
    "token_kwargs",
    [
        {"iss": "https://wrong.example.com/auth/v1"},
        {"aud": "wrong-audience"},
        {"role": "anon"},
        {"role": "service_role"},
        {"exp_offset_seconds": -60},
        {"nbf_offset_seconds": 60},
        {"include_exp": False},
        {"include_sub": False},
        {"sub": "not-a-uuid"},
        {"omit_kid": True},
    ],
)
async def test_rejects_invalid_claims_with_401(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
    token_kwargs: dict[str, Any],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    client = _build_client(transport, fake_clock)
    token = make_es256_token(es256_keypair, **token_kwargs)

    try:
        with pytest.raises(UnauthorizedError) as exc_info:
            await client.verify_token(token)
        assert exc_info.value.status_code == 401
        assert exc_info.value.code == "unauthorized"
    finally:
        await client.aclose()


async def test_rejects_tampered_signature_with_401(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    client = _build_client(transport, fake_clock)
    other_keypair = generate_es256_keypair(kid=es256_keypair.kid)
    forged_token = make_es256_token(other_keypair, kid_override=es256_keypair.kid)

    try:
        with pytest.raises(UnauthorizedError) as exc_info:
            await client.verify_token(forged_token)
        assert exc_info.value.status_code == 401
    finally:
        await client.aclose()


async def test_singleflight_deduplicates_concurrent_cold_cache_fetches(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
) -> None:
    call_count = 0

    async def _slow_handler(request: httpx.Request) -> httpx.Response:
        nonlocal call_count
        call_count += 1
        await asyncio.sleep(0.02)
        return httpx.Response(200, json={"keys": [es256_keypair.public_jwk]})

    client = _build_client(httpx.MockTransport(_slow_handler), fake_clock)
    tokens = [make_es256_token(es256_keypair) for _ in range(15)]

    try:
        users = await asyncio.gather(*(client.verify_token(t) for t in tokens))
        assert len(users) == 15
        assert call_count == 1
    finally:
        await client.aclose()


async def test_singleflight_and_cooldown_deduplicate_concurrent_unknown_kid_flood(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
) -> None:
    call_count = 0

    async def _slow_handler(request: httpx.Request) -> httpx.Response:
        nonlocal call_count
        call_count += 1
        await asyncio.sleep(0.02)
        return httpx.Response(200, json={"keys": [es256_keypair.public_jwk]})

    client = _build_client(httpx.MockTransport(_slow_handler), fake_clock)

    try:
        # Warm cache first.
        await client.verify_token(make_es256_token(es256_keypair))
        assert call_count == 1

        # 15 concurrent unknown-kid tokens should cause only 1 upstream refetch total.
        bad_tokens = [
            make_es256_token(generate_es256_keypair(kid=f"bad-{i}")) for i in range(15)
        ]
        results = await asyncio.gather(
            *(client.verify_token(t) for t in bad_tokens),
            return_exceptions=True,
        )
        assert all(isinstance(r, UnauthorizedError) for r in results)
        assert call_count == 2
    finally:
        await client.aclose()


@pytest.mark.parametrize(
    "handler",
    [
        lambda _req: (_ for _ in ()).throw(httpx.ReadTimeout("JWKS timed out")),
        lambda _req: (_ for _ in ()).throw(httpx.ConnectError("Connection refused")),
        lambda _req: httpx.Response(500, json={"error": "upstream down"}),
        lambda _req: httpx.Response(503, text="service unavailable"),
        lambda _req: httpx.Response(200, content=b"not-valid-json"),
        lambda _req: httpx.Response(200, json={"keys": []}),
        lambda _req: httpx.Response(200, json={"unexpected": "schema"}),
    ],
)
async def test_upstream_jwks_failures_map_to_503(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    handler: Callable[[httpx.Request], httpx.Response],
) -> None:
    async def _async_handler(request: httpx.Request) -> httpx.Response:
        return handler(request)

    client = _build_client(httpx.MockTransport(_async_handler), fake_clock)
    token = make_es256_token(es256_keypair)

    try:
        with pytest.raises(AuthServiceUnavailableError) as exc_info:
            await client.verify_token(token)
        assert exc_info.value.status_code == 503
        assert exc_info.value.code == "auth_service_unavailable"
    finally:
        await client.aclose()


def test_get_current_user_and_get_authenticated_db_dependency_order(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    executed_statements: list[tuple[str, tuple[Any, ...] | None]] = []
    pool_checkouts = 0

    class FakeConn:
        def __init__(self) -> None:
            self.in_transaction = False

        @asynccontextmanager
        async def transaction(self) -> AsyncIterator[None]:
            self.in_transaction = True
            try:
                yield
            finally:
                self.in_transaction = False

        async def execute(
            self, query: str, params: tuple[Any, ...] | None = None
        ) -> None:
            assert self.in_transaction is True
            executed_statements.append((query, params))

    class FakePool:
        @asynccontextmanager
        async def connection(self) -> AsyncIterator[FakeConn]:
            nonlocal pool_checkouts
            pool_checkouts += 1
            yield FakeConn()

    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    jwks_client = _build_client(transport, fake_clock)

    test_app = FastAPI()
    test_app.state.jwks_client = jwks_client
    test_app.state.db_pool = FakePool()

    @test_app.exception_handler(ApiError)
    async def _api_error_handler(_request: Request, exc: ApiError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content=exc.to_response_model().model_dump(),
        )

    @test_app.get("/protected")
    async def _protected(
        user: Annotated[AuthenticatedUser, Depends(get_current_user)],
        _db: Annotated[Any, Depends(get_authenticated_db)],
    ) -> dict[str, str]:
        return {"user_id": str(user.user_id)}

    http = TestClient(test_app)

    # Missing Bearer header returns 401 before touching DB pool.
    resp = http.get("/protected")
    assert resp.status_code == 401
    assert resp.json()["error"]["code"] == "unauthorized"
    assert pool_checkouts == 0

    # Malformed Bearer header returns 401 before touching DB pool.
    resp = http.get("/protected", headers={"Authorization": "Basic abc123"})
    assert resp.status_code == 401
    assert resp.json()["error"]["code"] == "unauthorized"
    assert pool_checkouts == 0

    resp = http.get("/protected", headers={"Authorization": "Bearer   "})
    assert resp.status_code == 401
    assert pool_checkouts == 0

    # Valid Bearer token checks out DB connection inside a transaction and configures RLS claims + role.
    expected_user_id = uuid4()
    token = make_es256_token(es256_keypair, sub=str(expected_user_id))
    resp = http.get("/protected", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    assert resp.json() == {"user_id": str(expected_user_id)}
    assert pool_checkouts == 1
    assert len(executed_statements) == 2

    set_config_sql, set_config_params = executed_statements[0]
    assert "pg_catalog.set_config('request.jwt.claims', %s, true)" in set_config_sql
    assert "pg_catalog.set_config('request.jwt.claim.sub', %s, true)" in set_config_sql
    assert set_config_params is not None
    claims_payload = json.loads(set_config_params[0])
    assert claims_payload == {
        "sub": str(expected_user_id),
        "role": "authenticated",
        "aud": "authenticated",
    }
    assert UUID(set_config_params[1]) == expected_user_id
    assert executed_statements[1] == ("SET LOCAL ROLE authenticated", None)


async def test_jwks_client_from_settings(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    settings = Settings(
        _env_file=None,
        database_url="postgresql://elumia_api:pw@127.0.0.1:54322/postgres",
        supabase_url=TEST_SUPABASE_URL,
        supabase_jwt_issuer=TEST_JWT_ISSUER,
    )
    client = JWKSClient.from_settings(settings, transport=transport, clock=fake_clock)
    try:
        user_id = uuid4()
        user = await client.verify_token(
            make_es256_token(es256_keypair, sub=str(user_id))
        )
        assert user.user_id == user_id
    finally:
        await client.aclose()


def test_authenticated_db_commit_failure_is_not_reported_as_success(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    class CommitFailsConn:
        @asynccontextmanager
        async def transaction(self) -> AsyncIterator[None]:
            yield
            raise RuntimeError("commit failed")

        async def execute(
            self, query: str, params: tuple[Any, ...] | None = None
        ) -> None:
            return None

    class FakePool:
        @asynccontextmanager
        async def connection(self) -> AsyncIterator[CommitFailsConn]:
            yield CommitFailsConn()

    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    test_app = FastAPI()
    test_app.state.jwks_client = _build_client(transport, fake_clock)
    test_app.state.db_pool = FakePool()

    @test_app.post("/write", status_code=201)
    async def _write(_db: AuthenticatedDb) -> dict[str, bool]:
        return {"saved": True}

    token = make_es256_token(es256_keypair, sub=str(uuid4()))
    http = TestClient(test_app, raise_server_exceptions=False)
    resp = http.post("/write", headers={"Authorization": f"Bearer {token}"})

    assert resp.status_code == 500
