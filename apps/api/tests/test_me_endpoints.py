import json
import logging
import re
import subprocess
import sys
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, Self, get_args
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
from api.schemas.profile import (
    APPROVED_DICEBEAR_STYLES,
    DarkTheme,
    LightTheme,
    ThemeMode,
    validate_and_normalize_dicebear_url,
)

_DEFAULT_AVATAR_URL_PATTERN = re.compile(
    r"^https://api\.dicebear\.com/9\.x/bottts-neutral/png\?seed=[0-9a-f]{16}&size=128$"
)


@dataclass
class _StoredProfile:
    display_name: str
    locale: str
    timezone: str
    unit_system: str
    avatar_url: str
    theme_mode: str
    dark_theme: str
    light_theme: str
    created_at: datetime
    updated_at: datetime
    weekly_workout_target: int
    daily_step_target: int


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
                    profile.avatar_url,
                    profile.theme_mode,
                    profile.dark_theme,
                    profile.light_theme,
                    profile.created_at,
                    profile.updated_at,
                    profile.weekly_workout_target,
                    profile.daily_step_target,
                )
        elif normalized.startswith("INSERT INTO APP.PROFILES"):
            (
                user_id,
                display_name,
                insert_locale,
                insert_timezone,
                insert_unit_system,
                insert_avatar_url,
                insert_theme_mode,
                insert_dark_theme,
                insert_light_theme,
                insert_workout_target,
                insert_step_target,
                update_locale,
                update_timezone,
                update_unit_system,
                update_avatar_url,
                update_theme_mode,
                update_dark_theme,
                update_light_theme,
                update_workout_target,
                update_step_target,
            ) = params
            assert insert_avatar_url is not None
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
                    avatar_url=insert_avatar_url,
                    theme_mode=(
                        insert_theme_mode if insert_theme_mode is not None else "system"
                    ),
                    dark_theme=(
                        insert_dark_theme if insert_dark_theme is not None else "umbra"
                    ),
                    light_theme=(
                        insert_light_theme
                        if insert_light_theme is not None
                        else "aphelion"
                    ),
                    created_at=now,
                    updated_at=now,
                    weekly_workout_target=(
                        insert_workout_target
                        if insert_workout_target is not None
                        else 4
                    ),
                    daily_step_target=(
                        insert_step_target if insert_step_target is not None else 8000
                    ),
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
                    avatar_url=(
                        update_avatar_url
                        if update_avatar_url is not None
                        else existing.avatar_url
                    ),
                    theme_mode=(
                        update_theme_mode
                        if update_theme_mode is not None
                        else existing.theme_mode
                    ),
                    dark_theme=(
                        update_dark_theme
                        if update_dark_theme is not None
                        else existing.dark_theme
                    ),
                    light_theme=(
                        update_light_theme
                        if update_light_theme is not None
                        else existing.light_theme
                    ),
                    created_at=existing.created_at,
                    updated_at=now,
                    weekly_workout_target=(
                        update_workout_target
                        if update_workout_target is not None
                        else existing.weekly_workout_target
                    ),
                    daily_step_target=(
                        update_step_target
                        if update_step_target is not None
                        else existing.daily_step_target
                    ),
                )
                self._conn.store[user_id] = profile

            self._row = (
                profile.display_name,
                profile.locale,
                profile.timezone,
                profile.unit_system,
                profile.avatar_url,
                profile.theme_mode,
                profile.dark_theme,
                profile.light_theme,
                profile.created_at,
                profile.updated_at,
                profile.weekly_workout_target,
                profile.daily_step_target,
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
        # 1. Create with only display_name -> applies DB/onboarding defaults and trims whitespace.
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
        initial_avatar_url = created["profile"]["avatar_url"]
        assert _DEFAULT_AVATAR_URL_PATTERN.fullmatch(initial_avatar_url)
        assert created["profile"]["theme_mode"] == "system"
        assert created["profile"]["dark_theme"] == "umbra"
        assert created["profile"]["light_theme"] == "aphelion"
        assert "accent_color" not in created["profile"]

        # 2. GET /v1/me now reports completed with persisted profile.
        me_resp = client.get("/v1/me", headers=headers)
        assert me_resp.status_code == 200
        assert me_resp.json()["onboarding_state"] == "completed"
        assert me_resp.json()["profile"]["display_name"] == "Ada Lovelace"
        assert me_resp.json()["profile"]["avatar_url"] == initial_avatar_url
        assert me_resp.json()["profile"]["theme_mode"] == "system"
        assert me_resp.json()["profile"]["dark_theme"] == "umbra"
        assert me_resp.json()["profile"]["light_theme"] == "aphelion"
        assert "accent_color" not in me_resp.json()["profile"]

        # 3. Update optional preferences explicitly (canonicalizing avatar_url without &size=128).
        full_update = client.put(
            "/v1/me/profile",
            headers=headers,
            json={
                "display_name": "Ada L.",
                "locale": "it-IT",
                "timezone": "Europe/Rome",
                "unit_system": "imperial",
                "avatar_url": "  https://api.dicebear.com/9.x/lorelei/png?seed=Ada_Seed-42  ",
                "theme_mode": "dark",
                "dark_theme": "betelgeuse",
                "light_theme": "solstice",
            },
        )
        assert full_update.status_code == 200
        full_profile = full_update.json()["profile"]
        assert full_profile["locale"] == "it-IT"
        assert full_profile["timezone"] == "Europe/Rome"
        assert full_profile["unit_system"] == "imperial"
        assert (
            full_profile["avatar_url"]
            == "https://api.dicebear.com/9.x/lorelei/png?seed=Ada_Seed-42&size=128"
        )
        assert full_profile["theme_mode"] == "dark"
        assert full_profile["dark_theme"] == "betelgeuse"
        assert full_profile["light_theme"] == "solstice"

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
        assert (
            profile["avatar_url"]
            == "https://api.dicebear.com/9.x/lorelei/png?seed=Ada_Seed-42&size=128"
        )
        assert profile["theme_mode"] == "dark"
        assert profile["dark_theme"] == "betelgeuse"
        assert profile["light_theme"] == "solstice"

        # 5. Updating only one space theme preserves the other independently.
        light_only = client.put(
            "/v1/me/profile",
            headers=headers,
            json={"display_name": "Countess Ada", "light_theme": "aurora"},
        )
        assert light_only.status_code == 200
        assert light_only.json()["profile"]["dark_theme"] == "betelgeuse"
        assert light_only.json()["profile"]["light_theme"] == "aurora"

        dark_only = client.put(
            "/v1/me/profile",
            headers=headers,
            json={"display_name": "Countess Ada", "dark_theme": "europa"},
        )
        assert dark_only.status_code == 200
        assert dark_only.json()["profile"]["dark_theme"] == "europa"
        assert dark_only.json()["profile"]["light_theme"] == "aurora"


def test_put_profile_accepts_all_approved_dicebear_styles_and_appearance_presets(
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
    user_a_headers = {
        "Authorization": f"Bearer {make_es256_token(es256_keypair, sub=str(uuid4()))}"
    }
    user_b_headers = {
        "Authorization": f"Bearer {make_es256_token(es256_keypair, sub=str(uuid4()))}"
    }

    with TestClient(test_app) as client:
        # Onboarding two users generates distinct opaque default avatar seeds.
        resp_a = client.put(
            "/v1/me/profile",
            headers=user_a_headers,
            json={"display_name": "User A"},
        )
        resp_b = client.put(
            "/v1/me/profile",
            headers=user_b_headers,
            json={"display_name": "User B"},
        )
        assert resp_a.status_code == 200
        assert resp_b.status_code == 200
        assert _DEFAULT_AVATAR_URL_PATTERN.fullmatch(
            resp_a.json()["profile"]["avatar_url"]
        )
        assert _DEFAULT_AVATAR_URL_PATTERN.fullmatch(
            resp_b.json()["profile"]["avatar_url"]
        )
        assert (
            resp_a.json()["profile"]["avatar_url"]
            != resp_b.json()["profile"]["avatar_url"]
        )

        # Every approved style canonicalizes to ?seed=<seed>&size=128 regardless of query order or omitted size.
        for idx, style in enumerate(sorted(APPROVED_DICEBEAR_STYLES)):
            seed = f"Seed_{idx}-{'x' * 10}"
            raw_url = (
                f"https://api.dicebear.com/9.x/{style}/png?size=128&seed={seed}"
                if idx % 2 == 0
                else f"https://api.dicebear.com/9.x/{style}/png?seed={seed}"
            )
            resp = client.put(
                "/v1/me/profile",
                headers=user_a_headers,
                json={"display_name": "User A", "avatar_url": raw_url},
            )
            assert resp.status_code == 200
            assert (
                resp.json()["profile"]["avatar_url"]
                == f"https://api.dicebear.com/9.x/{style}/png?seed={seed}&size=128"
            )

        # Every theme_mode, dark_theme, and light_theme literal value is accepted and persisted.
        assert get_args(DarkTheme) == (
            "umbra",
            "betelgeuse",
            "cassiopeia",
            "europa",
            "kepler",
        )
        assert get_args(LightTheme) == (
            "aphelion",
            "solstice",
            "lyra",
            "aurora",
            "ares",
        )
        for theme_mode in get_args(ThemeMode):
            for dark_theme in get_args(DarkTheme):
                for light_theme in get_args(LightTheme):
                    resp = client.put(
                        "/v1/me/profile",
                        headers=user_a_headers,
                        json={
                            "display_name": "User A",
                            "theme_mode": theme_mode,
                            "dark_theme": dark_theme,
                            "light_theme": light_theme,
                        },
                    )
                    assert resp.status_code == 200
                    profile = resp.json()["profile"]
                    assert profile["theme_mode"] == theme_mode
                    assert profile["dark_theme"] == dark_theme
                    assert profile["light_theme"] == light_theme


def test_put_profile_briefing_targets_default_accept_bounds_and_preserve_omitted(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=_FakePool(),
    )
    headers = {"Authorization": f"Bearer {make_es256_token(es256_keypair)}"}

    with TestClient(test_app) as client:

        def put_targets(**targets: int) -> tuple[int, int]:
            response = client.put(
                "/v1/me/profile",
                headers=headers,
                json={"display_name": "Ada", **targets},
            )
            assert response.status_code == 200
            profile = response.json()["profile"]
            return profile["weekly_workout_target"], profile["daily_step_target"]

        assert put_targets() == (4, 8000)
        assert put_targets(weekly_workout_target=1, daily_step_target=1000) == (1, 1000)
        assert put_targets(weekly_workout_target=14, daily_step_target=50000) == (
            14,
            50000,
        )
        assert put_targets() == (14, 50000)
        assert put_targets(weekly_workout_target=3) == (3, 50000)
        assert put_targets(daily_step_target=12000) == (3, 12000)

        stored = client.get("/v1/me", headers=headers).json()["profile"]
        assert stored["weekly_workout_target"] == 3
        assert stored["daily_step_target"] == 12000


def test_validate_and_normalize_dicebear_url_canonicalization() -> None:
    max_seed = "A" * 64
    assert (
        validate_and_normalize_dicebear_url(
            f"  https://api.dicebear.com/9.x/shapes/png?seed={max_seed}  "
        )
        == f"https://api.dicebear.com/9.x/shapes/png?seed={max_seed}&size=128"
    )
    assert (
        validate_and_normalize_dicebear_url(
            "https://api.dicebear.com/9.x/pixel-art/png?size=128&seed=retro_01-a"
        )
        == "https://api.dicebear.com/9.x/pixel-art/png?seed=retro_01-a&size=128"
    )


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
        {"display_name": "Ada", "avatar_url": None},
        {"display_name": "Ada", "theme_mode": None},
        {"display_name": "Ada", "dark_theme": None},
        {"display_name": "Ada", "light_theme": None},
        {"display_name": "Ada", "weekly_workout_target": 0},
        {"display_name": "Ada", "weekly_workout_target": 15},
        {"display_name": "Ada", "weekly_workout_target": None},
        {"display_name": "Ada", "weekly_workout_target": True},
        {"display_name": "Ada", "weekly_workout_target": False},
        {"display_name": "Ada", "daily_step_target": 999},
        {"display_name": "Ada", "daily_step_target": 50001},
        {"display_name": "Ada", "daily_step_target": None},
        {"display_name": "Ada", "daily_step_target": True},
        {"display_name": "Ada", "daily_step_target": False},
        {"display_name": "Ada", "theme_mode": "midnight"},
        {"display_name": "Ada", "dark_theme": "midnight"},
        {"display_name": "Ada", "dark_theme": "aphelion"},
        {"display_name": "Ada", "light_theme": "crimson"},
        {"display_name": "Ada", "light_theme": "umbra"},
        {"display_name": "Ada", "accent_color": "indigo"},
        {"display_name": "Ada", "accent_color": None},
        {"display_name": "Ada", "avatar_url": ""},
        {"display_name": "Ada", "avatar_url": "   "},
        {
            "display_name": "Ada",
            "avatar_url": "http://api.dicebear.com/9.x/bottts-neutral/png?seed=abc&size=128",
        },
        {"display_name": "Ada", "avatar_url": "javascript:alert(1)"},
        {"display_name": "Ada", "avatar_url": "data:image/png;base64,AAAA"},
        {
            "display_name": "Ada",
            "avatar_url": "https://evil.example/9.x/bottts-neutral/png?seed=abc&size=128",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com.evil.example/9.x/bottts-neutral/png?seed=abc&size=128",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://sub.api.dicebear.com/9.x/bottts-neutral/png?seed=abc&size=128",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://user@api.dicebear.com/9.x/bottts-neutral/png?seed=abc&size=128",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://user:pass@api.dicebear.com/9.x/bottts-neutral/png?seed=abc&size=128",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com:443/9.x/bottts-neutral/png?seed=abc&size=128",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com:8443/9.x/bottts-neutral/png?seed=abc&size=128",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/svg?seed=abc&size=128",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/png/?seed=abc",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/8.x/bottts-neutral/png?seed=abc&size=128",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/../9.x/bottts-neutral/png?seed=abc&size=128",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/adventurer/png?seed=abc&size=128",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/fun-emoji/png?seed=abc&size=128",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/png",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/png?",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/png?size=128",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/png?seed=abc&size=256",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/png?seed=abc&backgroundColor=ffffff",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/png?seed=abc&seed=def",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/png?seed=abc&size=128&size=128",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/png?seed=abc&",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/png?seed=abc&foo",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/png?seed=",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/png?seed="
            + "a" * 65,
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/png?seed=ada@example.com",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/png?seed=ada%20lovelace",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/png?seed=abc#",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/png?seed=abc&size=128#frag",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/png?seed=abc\n&size=128",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/png?seed=abc\t&size=128",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/png?seed=abc\x00",
        },
        {
            "display_name": "Ada",
            "avatar_url": "https://api.dicebear.com/9.x/bottts-neutral/png?seed="
            + "a" * 160,
        },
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
    for schema_name in ("ProfileResponse", "ProfileUpsertRequest"):
        props = schema["components"]["schemas"][schema_name]["properties"]
        assert {"avatar_url", "theme_mode", "dark_theme", "light_theme"}.issubset(
            props
        )
        assert "accent_color" not in props

    profile_response_props = schema["components"]["schemas"]["ProfileResponse"][
        "properties"
    ]
    assert profile_response_props["dark_theme"]["enum"] == list(get_args(DarkTheme))
    assert profile_response_props["light_theme"]["enum"] == list(get_args(LightTheme))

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
