import json
import logging
import subprocess
import sys
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, Self
from uuid import UUID, uuid4

import httpx
import pytest
from conftest import (
    TEST_JWKS_URL,
    TEST_JWT_AUDIENCE,
    TEST_JWT_ISSUER,
    ES256KeyPair,
    FakeClock,
    make_es256_token,
)
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.auth.jwks import JWKSClient
from api.main import app, create_app


@dataclass
class _StoredProfile:
    display_name: str
    locale: str
    timezone: str
    unit_system: str
    created_at: datetime
    updated_at: datetime


class _FakeCursor:
    def __init__(self, conn: "_FakeConnection") -> None:
        self._conn = conn
        self._row: tuple[Any, ...] | None = None

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(self, *_exc: object) -> None:
        return None

    async def execute(self, query: str, params: tuple[Any, ...] = ()) -> None:
        if self._conn.raise_on_query is not None:
            raise self._conn.raise_on_query

        normalized = " ".join(query.split()).upper()
        if normalized.startswith("SELECT DISPLAY_NAME"):
            user_id = params[0]
            profile = self._conn.store.get(user_id)
            if profile is None:
                self._row = None
            else:
                self._row = (
                    profile.display_name,
                    profile.locale,
                    profile.timezone,
                    profile.unit_system,
                    profile.created_at,
                    profile.updated_at,
                )
        elif normalized.startswith("INSERT INTO APP.PROFILES"):
            (
                user_id,
                display_name,
                insert_locale,
                insert_timezone,
                insert_unit_system,
                update_locale,
                update_timezone,
                update_unit_system,
            ) = params
            existing = self._conn.store.get(user_id)
            if existing is None:
                now = self._conn.next_timestamp()
                profile = _StoredProfile(
                    display_name=display_name,
                    locale=insert_locale if insert_locale is not None else "en",
                    timezone=insert_timezone if insert_timezone is not None else "UTC",
                    unit_system=(
                        insert_unit_system
                        if insert_unit_system is not None
                        else "metric"
                    ),
                    created_at=now,
                    updated_at=now,
                )
                self._conn.store[user_id] = profile
            else:
                now = self._conn.next_timestamp()
                profile = _StoredProfile(
                    display_name=display_name,
                    locale=(
                        update_locale if update_locale is not None else existing.locale
                    ),
                    timezone=(
                        update_timezone
                        if update_timezone is not None
                        else existing.timezone
                    ),
                    unit_system=(
                        update_unit_system
                        if update_unit_system is not None
                        else existing.unit_system
                    ),
                    created_at=existing.created_at,
                    updated_at=now,
                )
                self._conn.store[user_id] = profile

            self._row = (
                profile.display_name,
                profile.locale,
                profile.timezone,
                profile.unit_system,
                profile.created_at,
                profile.updated_at,
            )
        else:
            raise AssertionError(f"Unexpected SQL query in fake cursor: {query}")

    async def fetchone(self) -> tuple[Any, ...] | None:
        return self._row


class _FakeConnection:
    def __init__(
        self,
        store: dict[UUID, _StoredProfile],
        *,
        raise_on_query: Exception | None = None,
    ) -> None:
        self.store = store
        self.raise_on_query = raise_on_query
        self.executed_statements: list[tuple[str, tuple[Any, ...]]] = []
        self._tick = 0

    def next_timestamp(self) -> datetime:
        self._tick += 1
        return datetime(2026, 12, 12, 12, 0, 0, tzinfo=UTC) + timedelta(
            seconds=self._tick
        )

    @asynccontextmanager
    async def transaction(self) -> AsyncIterator[None]:
        yield

    async def execute(self, query: str, params: tuple[Any, ...] = ()) -> None:
        self.executed_statements.append((query, params))

    def cursor(self) -> _FakeCursor:
        return _FakeCursor(self)


class _FakePool:
    def __init__(
        self,
        store: dict[UUID, _StoredProfile] | None = None,
        *,
        raise_on_query: Exception | None = None,
    ) -> None:
        self.store: dict[UUID, _StoredProfile] = store if store is not None else {}
        self.raise_on_query = raise_on_query
        self.checkout_count = 0
        self.last_conn: _FakeConnection | None = None

    @asynccontextmanager
    async def connection(self) -> AsyncIterator[_FakeConnection]:
        self.checkout_count += 1
        conn = _FakeConnection(self.store, raise_on_query=self.raise_on_query)
        self.last_conn = conn
        yield conn


def _build_test_app(
    *,
    jwks_client: JWKSClient,
    db_pool: _FakePool,
    cors_origins: list[str] | None = None,
) -> FastAPI:
    test_app = create_app(cors_origins=cors_origins or [])
    test_app.state.jwks_client = jwks_client
    test_app.state.db_pool = db_pool
    return test_app


def _make_jwks_client(
    transport: httpx.AsyncBaseTransport,
    clock: FakeClock,
) -> JWKSClient:
    return JWKSClient(
        jwks_url=TEST_JWKS_URL,
        issuer=TEST_JWT_ISSUER,
        audience=TEST_JWT_AUDIENCE,
        transport=transport,
        clock=clock,
    )


def test_get_me_returns_needs_profile_when_row_missing(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    pool = _FakePool()
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    user_id = uuid4()
    token = make_es256_token(es256_keypair, sub=str(user_id))

    with TestClient(test_app) as client:
        response = client.get(
            "/v1/me",
            headers={"Authorization": f"Bearer {token}"},
        )

    assert response.status_code == 200
    assert response.json() == {
        "user_id": str(user_id),
        "profile": None,
        "onboarding_state": "needs_profile",
    }
    assert pool.checkout_count == 1
    assert pool.last_conn is not None
    assert any(
        "SET LOCAL ROLE authenticated" in stmt
        for stmt, _ in pool.last_conn.executed_statements
    )


def test_put_profile_creates_with_defaults_and_partial_update_preserves_omitted_fields(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    pool = _FakePool()
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    user_id = uuid4()
    token = make_es256_token(es256_keypair, sub=str(user_id))
    headers = {"Authorization": f"Bearer {token}"}

    with TestClient(test_app) as client:
        # 1. Create with only display_name -> applies DB defaults and trims whitespace.
        create_resp = client.put(
            "/v1/me/profile",
            headers=headers,
            json={"display_name": "  Ada Lovelace  "},
        )
        assert create_resp.status_code == 200
        created = create_resp.json()
        assert created["user_id"] == str(user_id)
        assert created["onboarding_state"] == "completed"
        assert created["profile"]["display_name"] == "Ada Lovelace"
        assert created["profile"]["locale"] == "en"
        assert created["profile"]["timezone"] == "UTC"
        assert created["profile"]["unit_system"] == "metric"

        # 2. GET /v1/me now reports completed with persisted profile.
        me_resp = client.get("/v1/me", headers=headers)
        assert me_resp.status_code == 200
        assert me_resp.json()["onboarding_state"] == "completed"
        assert me_resp.json()["profile"]["display_name"] == "Ada Lovelace"

        # 3. Update optional preferences explicitly.
        full_update = client.put(
            "/v1/me/profile",
            headers=headers,
            json={
                "display_name": "Ada L.",
                "locale": "it-IT",
                "timezone": "Europe/Rome",
                "unit_system": "imperial",
            },
        )
        assert full_update.status_code == 200
        assert full_update.json()["profile"]["locale"] == "it-IT"
        assert full_update.json()["profile"]["timezone"] == "Europe/Rome"
        assert full_update.json()["profile"]["unit_system"] == "imperial"

        # 4. Partial update omitting optional fields preserves existing values.
        partial_update = client.put(
            "/v1/me/profile",
            headers=headers,
            json={"display_name": "Countess Ada"},
        )
        assert partial_update.status_code == 200
        profile = partial_update.json()["profile"]
        assert profile["display_name"] == "Countess Ada"
        assert profile["locale"] == "it-IT"
        assert profile["timezone"] == "Europe/Rome"
        assert profile["unit_system"] == "imperial"


@pytest.mark.parametrize(
    "payload",
    [
        {"display_name": ""},
        {"display_name": "     "},
        {"display_name": "a" * 81},
        {"display_name": "Ada", "locale": "e"},
        {"display_name": "Ada", "locale": "en_US"},
        {"display_name": "Ada", "locale": "123"},
        {"display_name": "Ada", "locale": "en-" + "a" * 35},
        {"display_name": "Ada", "timezone": "Mars/Olympus_Mons"},
        {"display_name": "Ada", "timezone": ""},
        {"display_name": "Ada", "unit_system": "kelvin"},
        {"display_name": "Ada", "locale": None},
        {"display_name": "Ada", "timezone": None},
        {"display_name": "Ada", "unit_system": None},
        {"display_name": "Ada", "unexpected_field": "nope"},
    ],
)
def test_put_profile_rejects_invalid_payloads_with_422_error_response(
    payload: dict[str, Any],
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    pool = _FakePool()
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    token = make_es256_token(es256_keypair)

    with TestClient(test_app) as client:
        response = client.put(
            "/v1/me/profile",
            headers={"Authorization": f"Bearer {token}"},
            json=payload,
        )

    assert response.status_code == 422
    body = response.json()
    assert body["error"]["code"] == "validation_error"
    assert isinstance(body["error"]["message"], str)
    assert isinstance(body["error"]["details"], list)
    assert len(body["error"]["details"]) >= 1
    assert pool.store == {}


def test_unauthorized_requests_fail_401_without_touching_db_pool(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    pool = _FakePool()
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    expired_token = make_es256_token(es256_keypair, exp_offset_seconds=-120)

    with TestClient(test_app) as client:
        missing_resp = client.get("/v1/me")
        expired_resp = client.get(
            "/v1/me",
            headers={"Authorization": f"Bearer {expired_token}"},
        )

    assert missing_resp.status_code == 401
    assert missing_resp.json()["error"]["code"] == "unauthorized"
    assert expired_resp.status_code == 401
    assert expired_resp.json()["error"]["code"] == "unauthorized"
    assert pool.checkout_count == 0


def test_jwks_upstream_failure_returns_503_without_touching_db_pool(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
) -> None:
    async def _failing_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, json={"error": "down"})

    pool = _FakePool()
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(
            httpx.MockTransport(_failing_handler), fake_clock
        ),
        db_pool=pool,
    )
    token = make_es256_token(es256_keypair)

    with TestClient(test_app) as client:
        response = client.get(
            "/v1/me",
            headers={"Authorization": f"Bearer {token}"},
        )

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "auth_service_unavailable"
    assert pool.checkout_count == 0


def test_unhandled_exception_returns_sanitized_500_and_scrubs_authorization_header(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
    caplog: pytest.LogCaptureFixture,
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    pool = _FakePool(raise_on_query=RuntimeError("secret-db-password-leak"))
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    token = make_es256_token(es256_keypair)

    with (
        caplog.at_level(logging.ERROR, logger="api.main"),
        TestClient(test_app, raise_server_exceptions=False) as client,
    ):
        response = client.get(
            "/v1/me",
            headers={"Authorization": f"Bearer {token}"},
        )

    assert response.status_code == 500
    body = response.json()
    assert body == {
        "error": {
            "code": "internal_error",
            "message": "An unexpected internal error occurred.",
            "details": None,
        }
    }
    assert "secret-db-password-leak" not in response.text
    assert token not in response.text
    assert caplog.records
    full_logs = "\n".join(record.getMessage() for record in caplog.records)
    assert token not in full_logs
    assert "[REDACTED]" in full_logs


def test_cors_preflight_allows_configured_origin_only() -> None:
    test_app = create_app(cors_origins=["http://localhost:8081"])
    client = TestClient(test_app)

    allowed = client.options(
        "/v1/me",
        headers={
            "Origin": "http://localhost:8081",
            "Access-Control-Request-Method": "PUT",
            "Access-Control-Request-Headers": "Authorization, Content-Type",
        },
    )
    disallowed = client.options(
        "/v1/me",
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "GET",
        },
    )

    assert allowed.status_code == 200
    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:8081"
    assert allowed.headers.get("access-control-allow-credentials") is None
    assert "access-control-allow-origin" not in disallowed.headers


def test_openapi_schema_uses_error_response_for_422_and_exports_deterministically(
    tmp_path: Path,
) -> None:
    schema = app.openapi()
    assert schema["paths"]["/v1/me"]["get"]["operationId"] == "getMe"
    assert schema["paths"]["/v1/me/profile"]["put"]["operationId"] == "upsertMyProfile"

    for path_key, method in (("/v1/me", "get"), ("/v1/me/profile", "put")):
        resp_422 = schema["paths"][path_key][method]["responses"]["422"]
        schema_ref = resp_422["content"]["application/json"]["schema"]["$ref"]
        assert schema_ref == "#/components/schemas/ErrorResponse"

    assert "ErrorResponse" in schema["components"]["schemas"]
    assert "HTTPValidationError" not in schema["components"]["schemas"]

    # Verify scripts/export_openapi.py works in a subprocess with zero API env vars.
    script_path = Path(__file__).resolve().parents[1] / "scripts" / "export_openapi.py"
    output_file = tmp_path / "openapi.json"
    clean_env = {
        k: v
        for k, v in (
            ("PATH", subprocess.os.environ.get("PATH", "")),
            ("SYSTEMROOT", subprocess.os.environ.get("SYSTEMROOT", "")),
        )
        if v
    }

    export_proc = subprocess.run(
        [sys.executable, str(script_path), "--output", str(output_file)],
        capture_output=True,
        text=True,
        env=clean_env,
        check=False,
    )
    assert export_proc.returncode == 0, export_proc.stderr
    exported_text = output_file.read_text(encoding="utf-8")
    assert exported_text == json.dumps(schema, indent=2, sort_keys=True) + "\n"

    check_ok = subprocess.run(
        [sys.executable, str(script_path), "--check", "--output", str(output_file)],
        capture_output=True,
        text=True,
        env=clean_env,
        check=False,
    )
    assert check_ok.returncode == 0, check_ok.stderr

    output_file.write_text("{}\n", encoding="utf-8")
    check_drift = subprocess.run(
        [sys.executable, str(script_path), "--check", "--output", str(output_file)],
        capture_output=True,
        text=True,
        env=clean_env,
        check=False,
    )
    assert check_drift.returncode == 1
