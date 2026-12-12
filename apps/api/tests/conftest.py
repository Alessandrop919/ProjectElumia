import asyncio
import json
import os
import socket
import sys
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlparse
from uuid import UUID, uuid4

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from jwt.algorithms import ECAlgorithm
from psycopg import AsyncConnection

if sys.platform == "win32":

    def pytest_asyncio_loop_factories() -> dict[
        str, Callable[[], asyncio.AbstractEventLoop]
    ]:
        """Use SelectorEventLoop on Windows so psycopg async connections work."""
        return {"selector": asyncio.SelectorEventLoop}

TEST_SUPABASE_URL = "http://127.0.0.1:54321"
TEST_JWT_ISSUER = f"{TEST_SUPABASE_URL}/auth/v1"
TEST_JWT_AUDIENCE = "authenticated"
TEST_JWKS_URL = f"{TEST_SUPABASE_URL}/auth/v1/.well-known/jwks.json"

DEFAULT_LOCAL_DATABASE_URL = (
    "postgresql://elumia_api:elumia_local_dev_password@127.0.0.1:54322/postgres"
)
DEFAULT_LOCAL_ADMIN_DATABASE_URL = (
    "postgresql://postgres:postgres@127.0.0.1:54322/postgres"
)


def get_local_database_url() -> str:
    return os.environ.get("DATABASE_URL", DEFAULT_LOCAL_DATABASE_URL)


def get_local_admin_database_url() -> str:
    return os.environ.get("TEST_ADMIN_DATABASE_URL", DEFAULT_LOCAL_ADMIN_DATABASE_URL)


def is_local_supabase_postgres_reachable(timeout_seconds: float = 0.5) -> bool:
    """Return True if local Supabase PostgreSQL TCP port (default 127.0.0.1:54322) accepts connections."""
    parsed = urlparse(get_local_database_url())
    host = parsed.hostname or "127.0.0.1"
    port = parsed.port or 54322
    try:
        with socket.create_connection((host, port), timeout=timeout_seconds):
            return True
    except OSError:
        return False


async def seed_auth_user(
    admin_conn: AsyncConnection[Any],
    *,
    user_id: UUID | None = None,
    email: str | None = None,
) -> UUID:
    """Insert an ephemeral user into auth.users using the local admin connection."""
    uid = user_id or uuid4()
    user_email = email or f"rls-test-{uid.hex[:12]}@example.test"
    await admin_conn.execute(
        """
        INSERT INTO auth.users (
            id,
            instance_id,
            aud,
            role,
            email,
            encrypted_password,
            email_confirmed_at,
            raw_app_meta_data,
            raw_user_meta_data,
            created_at,
            updated_at
        )
        VALUES (
            %s,
            '00000000-0000-0000-0000-000000000000',
            'authenticated',
            'authenticated',
            %s,
            '$2a$10$testplaceholderhashnotforproductionlogin0000000000000000',
            now(),
            '{"provider":"email","providers":["email"]}'::jsonb,
            '{}'::jsonb,
            now(),
            now()
        )
        """,
        (uid, user_email),
    )
    return uid


async def delete_auth_user(admin_conn: AsyncConnection[Any], user_id: UUID) -> None:
    """Delete an ephemeral auth.users row (cascading to app.profiles)."""
    await admin_conn.execute("DELETE FROM auth.users WHERE id = %s", (user_id,))


@dataclass(frozen=True, slots=True)
class ES256KeyPair:
    """Ephemeral ES256 keypair and matching public JWK dict for unit tests."""

    kid: str
    private_key: ec.EllipticCurvePrivateKey
    public_jwk: dict[str, Any]


def generate_es256_keypair(kid: str = "test-key-1") -> ES256KeyPair:
    private_key = ec.generate_private_key(ec.SECP256R1())
    public_jwk = json.loads(ECAlgorithm.to_jwk(private_key.public_key()))
    public_jwk["kid"] = kid
    public_jwk["use"] = "sig"
    public_jwk["alg"] = "ES256"
    return ES256KeyPair(kid=kid, private_key=private_key, public_jwk=public_jwk)


def make_es256_token(
    keypair: ES256KeyPair,
    *,
    sub: str | None = None,
    role: str = "authenticated",
    aud: str = TEST_JWT_AUDIENCE,
    iss: str = TEST_JWT_ISSUER,
    exp_offset_seconds: int = 3600,
    nbf_offset_seconds: int = 0,
    include_exp: bool = True,
    include_nbf: bool = True,
    include_sub: bool = True,
    kid_override: str | None = None,
    omit_kid: bool = False,
    extra_claims: dict[str, Any] | None = None,
) -> str:
    now = int(time.time())
    payload: dict[str, Any] = {
        "iss": iss,
        "aud": aud,
        "role": role,
    }
    if include_sub:
        payload["sub"] = sub if sub is not None else str(uuid4())
    if include_exp:
        payload["exp"] = now + exp_offset_seconds
    if include_nbf:
        payload["nbf"] = now + nbf_offset_seconds
    if extra_claims:
        payload.update(extra_claims)

    headers: dict[str, Any] = {}
    if not omit_kid:
        headers["kid"] = kid_override if kid_override is not None else keypair.kid

    return jwt.encode(
        payload,
        keypair.private_key,
        algorithm="ES256",
        headers=headers,
    )


class FakeClock:
    """Deterministic monotonic clock for testing TTL and cooldown windows."""

    def __init__(self, initial: float = 1000.0) -> None:
        self.now = initial

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


@pytest.fixture
def es256_keypair() -> ES256KeyPair:
    return generate_es256_keypair(kid="kid-primary")


@pytest.fixture
def fake_clock() -> FakeClock:
    return FakeClock()


@pytest.fixture
def jwks_transport_factory() -> Callable[
    [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
]:
    """Build an httpx.MockTransport serving a mutable list of public JWKs and counting requests."""

    def _factory(keys: list[dict[str, Any]]) -> tuple[httpx.MockTransport, list[int]]:
        call_count = [0]

        async def _handler(request: httpx.Request) -> httpx.Response:
            call_count[0] += 1
            assert str(request.url) == TEST_JWKS_URL
            return httpx.Response(200, json={"keys": list(keys)})

        return httpx.MockTransport(_handler), call_count

    return _factory
