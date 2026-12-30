import json
import logging
import subprocess
import sys
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any, Self, get_args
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
    make_es256_token,
)
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.auth.jwks import JWKSClient
from api.main import app, create_app
from api.routers import workouts
from api.schemas.exercises import Equipment, Modality, MuscleGroup
from api.schemas.workouts import SessionTypeFilter

BENCH_ID = UUID("11111111-1111-1111-1111-111111111101")
PULLUP_ID = UUID("11111111-1111-1111-1111-111111111102")
RUN_ID = UUID("11111111-1111-1111-1111-111111111103")
PLANK_CARDO_ID = UUID("11111111-1111-1111-1111-111111111104")


@dataclass
class _StoredExercise:
    id: UUID
    user_id: UUID | None
    slug: str | None
    name: str
    modality: Modality
    muscle_group: MuscleGroup
    equipment: Equipment


@dataclass
class _StoredSession:
    id: UUID
    user_id: UUID
    title: str
    performed_at: datetime
    duration_seconds: int | None
    notes: str | None
    template_id: UUID | None
    created_at: datetime
    updated_at: datetime


@dataclass
class _StoredSet:
    id: UUID
    session_id: UUID
    user_id: UUID
    exercise_id: UUID
    entry_order: int
    set_number: int
    modality: Modality
    reps: int | None
    weight_kg: Decimal | None
    duration_seconds: int | None
    distance_km: Decimal | None
    rpe: Decimal | None


def _default_exercises() -> dict[UUID, _StoredExercise]:
    return {
        BENCH_ID: _StoredExercise(
            id=BENCH_ID,
            user_id=None,
            slug="barbell-bench-press",
            name="Barbell Bench Press",
            modality="strength",
            muscle_group="chest",
            equipment="barbell",
        ),
        PULLUP_ID: _StoredExercise(
            id=PULLUP_ID,
            user_id=None,
            slug="pull-up",
            name="Pull-Up",
            modality="strength",
            muscle_group="back",
            equipment="bodyweight",
        ),
        RUN_ID: _StoredExercise(
            id=RUN_ID,
            user_id=None,
            slug="outdoor-run",
            name="Outdoor Run",
            modality="cardio",
            muscle_group="cardio",
            equipment="none",
        ),
        PLANK_CARDO_ID: _StoredExercise(
            id=PLANK_CARDO_ID,
            user_id=None,
            slug="rowing-machine",
            name="Rowing Machine",
            modality="cardio",
            muscle_group="cardio",
            equipment="cardio_machine",
        ),
    }


def _iso_week_start(dt: datetime, tz_name: str) -> date:
    local_date = dt.astimezone(ZoneInfo(tz_name)).date()
    return local_date - timedelta(days=local_date.weekday())


def _local_date(dt: datetime, tz_name: str) -> date:
    return dt.astimezone(ZoneInfo(tz_name)).date()


@dataclass
class _FakeStore:
    exercises: dict[UUID, _StoredExercise] = field(default_factory=_default_exercises)
    profiles: dict[UUID, str] = field(default_factory=dict)
    body_weights: dict[UUID, Decimal | None] = field(default_factory=dict)
    sessions: dict[UUID, _StoredSession] = field(default_factory=dict)
    sets: list[_StoredSet] = field(default_factory=list)
    # Template id -> owner id.
    templates: dict[UUID, UUID] = field(default_factory=dict)
    now: datetime = field(
        default_factory=lambda: datetime(2026, 12, 16, 12, 0, 0, tzinfo=UTC)
    )
    _tick: int = 0

    def next_timestamp(self) -> datetime:
        self._tick += 1
        return self.now + timedelta(seconds=self._tick)


class _FakeWorkoutsCursor:
    def __init__(self, conn: "_FakeWorkoutsConnection") -> None:
        self._conn = conn
        self._rows: list[tuple[Any, ...]] = []
        self._row: tuple[Any, ...] | None = None

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(self, *_exc: object) -> None:
        return None

    def _caller_sessions(self) -> list[_StoredSession]:
        return [
            s
            for s in self._conn.store.sessions.values()
            if s.user_id == self._conn.current_user_id
        ]

    def _session_modalities(self, session_id: UUID) -> set[Modality]:
        return {
            ws.modality
            for ws in self._conn.store.sets
            if ws.session_id == session_id and ws.user_id == self._conn.current_user_id
        }

    async def execute(self, query: str, params: tuple[Any, ...] = ()) -> None:
        if self._conn.raise_on_query is not None:
            raise self._conn.raise_on_query

        assert self._conn.role_set, "SET LOCAL ROLE authenticated must execute first."
        self._conn.cursor_statements.append((query, params))
        normalized = " ".join(query.split()).upper()
        store = self._conn.store
        uid = self._conn.current_user_id
        assert uid is not None

        if "FROM APP.EXERCISES" in normalized and "FOR KEY SHARE" not in normalized:
            target_ids = set(params[0])
            self._rows = [
                (ex.id, ex.modality, ex.user_id)
                for ex in store.exercises.values()
                if ex.id in target_ids
                and (ex.user_id is None or ex.user_id == uid)
            ]
            self._row = self._rows[0] if self._rows else None

        elif "FROM APP.EXERCISES" in normalized and "FOR KEY SHARE" in normalized:
            target_ids = set(params[0])
            # Mirror PostgreSQL RLS UPDATE policy on FOR KEY SHARE: global rows hidden.
            matched = [
                ex
                for ex in store.exercises.values()
                if ex.id in target_ids and ex.user_id == uid
            ]
            matched.sort(key=lambda ex: str(ex.id))
            self._rows = [(ex.id, ex.modality) for ex in matched]
            self._row = self._rows[0] if self._rows else None

        elif normalized.startswith("INSERT INTO APP.WORKOUT_SESSIONS"):
            user_id, title, performed_at, duration_seconds, notes, template_id = params
            assert user_id == uid
            # Mirror the composite owner foreign key.
            assert template_id is None or store.templates.get(template_id) == uid
            ts = store.next_timestamp()
            sid = uuid4()
            store.sessions[sid] = _StoredSession(
                id=sid,
                user_id=user_id,
                title=title,
                performed_at=performed_at if performed_at is not None else store.now,
                duration_seconds=duration_seconds,
                notes=notes,
                template_id=template_id,
                created_at=ts,
                updated_at=ts,
            )
            self._row = (sid,)
            self._rows = [self._row]

        elif "FROM APP.WORKOUT_TEMPLATES" in normalized:
            assert normalized.endswith("FOR KEY SHARE")
            (template_id,) = params
            self._row = (
                (template_id,) if store.templates.get(template_id) == uid else None
            )
            self._rows = [self._row] if self._row is not None else []

        elif normalized.startswith("SELECT TEMPLATE_ID FROM APP.WORKOUT_SESSIONS"):
            sess = store.sessions.get(params[0])
            self._row = (
                (sess.template_id,)
                if sess is not None and sess.user_id == uid
                else None
            )
            self._rows = [self._row] if self._row is not None else []

        elif (
            "FROM APP.WORKOUT_SESSIONS" in normalized
            and "FOR UPDATE" in normalized
        ):
            sid = params[0]
            sess = store.sessions.get(sid)
            self._row = (sess.id,) if sess is not None and sess.user_id == uid else None
            self._rows = [self._row] if self._row is not None else []

        elif (
            "FROM APP.WORKOUT_SESSIONS" in normalized
            and "FOR SHARE" in normalized
        ):
            sid = params[0]
            sess = store.sessions.get(sid)
            self._row = (
                (sess.title, sess.duration_seconds, sess.notes, sess.template_id)
                if sess is not None and sess.user_id == uid
                else None
            )
            self._rows = [self._row] if self._row is not None else []

        elif normalized.startswith("UPDATE APP.WORKOUT_SESSIONS"):
            title, performed_at, duration_seconds, notes, sid = params
            sess = store.sessions.get(sid)
            if sess is not None and sess.user_id == uid:
                sess.title = title
                if performed_at is not None:
                    sess.performed_at = performed_at
                sess.duration_seconds = duration_seconds
                sess.notes = notes
                sess.updated_at = store.next_timestamp()

        elif normalized.startswith("DELETE FROM APP.WORKOUT_SETS"):
            sid = params[0]
            store.sets = [
                ws
                for ws in store.sets
                if not (ws.session_id == sid and ws.user_id == uid)
            ]

        elif normalized.startswith("DELETE FROM APP.WORKOUT_SESSIONS"):
            sid = params[0]
            sess = store.sessions.get(sid)
            if sess is None or sess.user_id != uid:
                self._row = None
                self._rows = []
            else:
                del store.sessions[sid]
                store.sets = [ws for ws in store.sets if ws.session_id != sid]
                self._row = (sid,)
                self._rows = [self._row]

        elif normalized.startswith("INSERT INTO APP.WORKOUT_SETS") and "SELECT" in normalized:
            new_sid, user_id, source_sid = params
            assert user_id == uid
            source_sets = [
                ws
                for ws in store.sets
                if ws.session_id == source_sid and ws.user_id == uid
            ]
            source_sets.sort(key=lambda ws: (ws.entry_order, ws.set_number, str(ws.id)))
            for ws in source_sets:
                store.sets.append(
                    _StoredSet(
                        id=uuid4(),
                        session_id=new_sid,
                        user_id=user_id,
                        exercise_id=ws.exercise_id,
                        entry_order=ws.entry_order,
                        set_number=ws.set_number,
                        modality=ws.modality,
                        reps=ws.reps,
                        weight_kg=ws.weight_kg,
                        duration_seconds=ws.duration_seconds,
                        distance_km=ws.distance_km,
                        rpe=ws.rpe,
                    )
                )

        elif (
            "FROM APP.WORKOUT_SESSIONS" in normalized
            and "WHERE ID = %S" in normalized
            and "WITH FILTERED" not in normalized
        ):
            sid = params[0]
            sess = store.sessions.get(sid)
            if sess is None or sess.user_id != uid:
                self._row = None
                self._rows = []
            else:
                self._row = (
                    sess.id,
                    sess.title,
                    sess.performed_at,
                    sess.duration_seconds,
                    sess.notes,
                    sess.created_at,
                    sess.updated_at,
                    sess.template_id,
                )
                self._rows = [self._row]

        elif "FROM APP.WORKOUT_SETS WS JOIN APP.EXERCISES E" in normalized:
            session_ids = set(params[0])
            matched_sets = [
                ws
                for ws in store.sets
                if ws.session_id in session_ids and ws.user_id == uid
            ]
            matched_sets.sort(
                key=lambda ws: (
                    str(ws.session_id),
                    ws.entry_order,
                    ws.set_number,
                    str(ws.id),
                )
            )
            self._rows = []
            for ws in matched_sets:
                ex = store.exercises[ws.exercise_id]
                self._rows.append(
                    (
                        ws.id,
                        ws.session_id,
                        ws.exercise_id,
                        ex.slug,
                        ex.name,
                        ex.muscle_group,
                        ex.equipment,
                        ws.modality,
                        ws.entry_order,
                        ws.set_number,
                        ws.reps,
                        ws.weight_kg,
                        ws.duration_seconds,
                        ws.distance_km,
                        ws.rpe,
                    )
                )
            self._row = self._rows[0] if self._rows else None

        elif "SELECT DISTINCT ON (WS.EXERCISE_ID)" in normalized:
            target_ex_ids = set(params[0])
            winners: list[tuple[UUID, UUID]] = []
            for ex_id in sorted(target_ex_ids, key=str):
                candidates = [
                    ws
                    for ws in store.sets
                    if ws.user_id == uid and ws.exercise_id == ex_id
                ]
                if not candidates:
                    continue

                def _pr_sort_key(ws: _StoredSet) -> tuple[Any, ...]:
                    sess = store.sessions[ws.session_id]
                    chrono = (
                        sess.performed_at,
                        ws.entry_order,
                        ws.set_number,
                        str(ws.id),
                    )
                    if ws.modality == "strength":
                        weight = (
                            ws.weight_kg
                            if ws.weight_kg is not None and ws.weight_kg > 0
                            else None
                        )
                        return (
                            0 if weight is not None else 1,
                            -(weight if weight is not None else Decimal(0)),
                            -(ws.reps or 0),
                            *chrono,
                        )
                    dist = (
                        ws.distance_km
                        if ws.distance_km is not None and ws.distance_km > 0
                        else None
                    )
                    return (
                        0 if dist is not None else 1,
                        -(dist if dist is not None else Decimal(0)),
                        (ws.duration_seconds or 0)
                        if dist is not None
                        else -(ws.duration_seconds or 0),
                        *chrono,
                    )

                candidates.sort(key=_pr_sort_key)
                winners.append((ex_id, candidates[0].id))
            self._rows = winners
            self._row = self._rows[0] if self._rows else None

        elif normalized.startswith("WITH FILTERED AS"):
            limit, offset = params
            sessions = self._caller_sessions()
            filtered: list[_StoredSession] = []
            for sess in sessions:
                mods = self._session_modalities(sess.id)
                if "AND NOT EXISTS (SELECT 1 FROM APP.WORKOUT_SETS WS WHERE WS.SESSION_ID = S.ID AND WS.MODALITY = 'CARDIO')" in normalized:
                    if mods != {"strength"}:
                        continue
                elif "AND NOT EXISTS (SELECT 1 FROM APP.WORKOUT_SETS WS WHERE WS.SESSION_ID = S.ID AND WS.MODALITY = 'STRENGTH')" in normalized:
                    if mods != {"cardio"}:
                        continue
                elif (
                    "WHERE EXISTS" in normalized
                    and "AND EXISTS" in normalized
                    and mods != {"strength", "cardio"}
                ):
                    continue
                filtered.append(sess)

            filtered.sort(key=lambda s: (s.performed_at, str(s.id)), reverse=True)
            total = len(filtered)
            paged = filtered[offset : offset + limit]
            if not paged:
                self._rows = [(total, None, None, None, None, None, None)]
            else:
                self._rows = [
                    (
                        total,
                        s.id,
                        s.title,
                        s.performed_at,
                        s.duration_seconds,
                        s.created_at,
                        s.updated_at,
                    )
                    for s in paged
                ]
            self._row = self._rows[0]

        elif normalized.startswith("SELECT TIMEZONE FROM APP.PROFILES"):
            profile_uid = params[0]
            assert profile_uid == uid
            tz = store.profiles.get(profile_uid)
            self._row = (tz,) if tz is not None else None
            self._rows = [self._row] if self._row is not None else []

        elif normalized.startswith("SELECT WEIGHT_KG FROM APP.BODY_DATA"):
            if self._conn.raise_on_body_query is not None:
                raise self._conn.raise_on_body_query
            body_uid = params[0]
            assert body_uid == uid
            if body_uid in store.body_weights:
                self._row = (store.body_weights[body_uid],)
                self._rows = [self._row]
            else:
                self._row = None
                self._rows = []

        elif normalized.startswith("WITH PREV_SESSION AS"):
            (
                template_id,
                session_user_id,
                performed_at,
                performed_at_eq,
                session_id,
                sets_user_id,
            ) = params
            assert performed_at == performed_at_eq
            assert session_user_id == uid
            assert sets_user_id == uid
            candidates = [
                s
                for s in self._caller_sessions()
                if s.template_id == template_id
                and (
                    s.performed_at < performed_at
                    or (
                        s.performed_at == performed_at
                        and str(s.id) < str(session_id)
                    )
                )
            ]
            if not candidates:
                self._rows = []
                self._row = None
            else:
                candidates.sort(
                    key=lambda s: (s.performed_at, str(s.id)),
                    reverse=True,
                )
                prev = candidates[0]
                total_volume = Decimal(0)
                for ws in store.sets:
                    if (
                        ws.session_id == prev.id
                        and ws.user_id == uid
                        and ws.modality == "strength"
                        and ws.reps is not None
                        and ws.weight_kg is not None
                    ):
                        total_volume += Decimal(ws.reps) * ws.weight_kg
                self._row = (total_volume,)
                self._rows = [self._row]

        elif normalized.startswith("WITH BOUNDS AS"):
            tz, week_start = params
            week_end = week_start + timedelta(days=6)
            week_session_ids = {
                s.id
                for s in self._caller_sessions()
                if week_start <= _local_date(s.performed_at, tz) <= week_end
            }
            total_volume = Decimal(0)
            total_distance = Decimal(0)
            for ws in store.sets:
                if ws.user_id == uid and ws.session_id in week_session_ids:
                    if (
                        ws.modality == "strength"
                        and ws.reps is not None
                        and ws.weight_kg is not None
                    ):
                        total_volume += Decimal(ws.reps) * ws.weight_kg
                    elif ws.modality == "cardio" and ws.distance_km is not None:
                        total_distance += ws.distance_km
            self._row = (
                week_start,
                week_end,
                len(week_session_ids),
                total_volume,
                total_distance,
            )
            self._rows = [self._row]

        elif "SELECT DISTINCT DATE_TRUNC('WEEK'" in normalized:
            tz, _tz_filter, week_end, limit_weeks = params
            weeks = sorted(
                {
                    _iso_week_start(s.performed_at, tz)
                    for s in self._caller_sessions()
                    if _local_date(s.performed_at, tz) <= week_end
                },
                reverse=True,
            )[:limit_weeks]
            self._rows = [(wk,) for wk in weeks]
            self._row = self._rows[0] if self._rows else None

        elif "FROM APP.WORKOUT_SESSIONS S ORDER BY S.PERFORMED_AT DESC, S.ID DESC LIMIT 1" in normalized:
            sessions = sorted(
                self._caller_sessions(),
                key=lambda s: (s.performed_at, str(s.id)),
                reverse=True,
            )
            if not sessions:
                self._row = None
                self._rows = []
            else:
                last = sessions[0]
                self._row = (
                    last.id,
                    last.title,
                    last.performed_at,
                    last.duration_seconds,
                )
                self._rows = [self._row]

        elif "SELECT WS.ID, WS.EXERCISE_ID FROM APP.WORKOUT_SETS WS" in normalized:
            tz, week_start, week_end = params
            week_session_ids = {
                s.id
                for s in self._caller_sessions()
                if week_start <= _local_date(s.performed_at, tz) <= week_end
            }
            self._rows = [
                (ws.id, ws.exercise_id)
                for ws in store.sets
                if ws.user_id == uid and ws.session_id in week_session_ids
            ]
            self._row = self._rows[0] if self._rows else None

        else:
            raise AssertionError(f"Unexpected SQL query in fake cursor: {query}")

    async def executemany(
        self, query: str, params_seq: list[tuple[Any, ...]]
    ) -> None:
        if self._conn.raise_on_query is not None:
            raise self._conn.raise_on_query
        assert self._conn.role_set, "SET LOCAL ROLE authenticated must execute first."
        normalized = " ".join(query.split()).upper()
        assert normalized.startswith("INSERT INTO APP.WORKOUT_SETS")
        for params in params_seq:
            self._conn.cursor_statements.append((query, params))
            (
                session_id,
                user_id,
                exercise_id,
                entry_order,
                set_number,
                modality,
                reps,
                weight_kg,
                duration_seconds,
                distance_km,
                rpe,
            ) = params
            assert user_id == self._conn.current_user_id
            self._conn.store.sets.append(
                _StoredSet(
                    id=uuid4(),
                    session_id=session_id,
                    user_id=user_id,
                    exercise_id=exercise_id,
                    entry_order=entry_order,
                    set_number=set_number,
                    modality=modality,
                    reps=reps,
                    weight_kg=weight_kg,
                    duration_seconds=duration_seconds,
                    distance_km=distance_km,
                    rpe=rpe,
                )
            )

    async def fetchone(self) -> tuple[Any, ...] | None:
        return self._row

    async def fetchall(self) -> list[tuple[Any, ...]]:
        return list(self._rows)


class _FakeWorkoutsConnection:
    def __init__(
        self,
        store: _FakeStore,
        *,
        raise_on_query: Exception | None = None,
        raise_on_body_query: Exception | None = None,
    ) -> None:
        self.store = store
        self.raise_on_query = raise_on_query
        self.raise_on_body_query = raise_on_body_query
        self.executed_statements: list[tuple[str, tuple[Any, ...]]] = []
        self.cursor_statements: list[tuple[str, tuple[Any, ...]]] = []
        self.current_user_id: UUID | None = None
        self.role_set = False

    @asynccontextmanager
    async def transaction(self) -> AsyncIterator[None]:
        yield

    async def execute(self, query: str, params: tuple[Any, ...] = ()) -> None:
        self.executed_statements.append((query, params))
        if "request.jwt.claim.sub" in query and len(params) >= 2:
            self.current_user_id = UUID(params[1])
        if "SET LOCAL ROLE authenticated" in query:
            self.role_set = True

    def cursor(self) -> _FakeWorkoutsCursor:
        return _FakeWorkoutsCursor(self)


class _FakeWorkoutsPool:
    def __init__(
        self,
        store: _FakeStore | None = None,
        *,
        raise_on_query: Exception | None = None,
        raise_on_body_query: Exception | None = None,
    ) -> None:
        self.store = store if store is not None else _FakeStore()
        self.raise_on_query = raise_on_query
        self.raise_on_body_query = raise_on_body_query
        self.checkout_count = 0
        self.last_conn: _FakeWorkoutsConnection | None = None

    @asynccontextmanager
    async def connection(self) -> AsyncIterator[_FakeWorkoutsConnection]:
        self.checkout_count += 1
        conn = _FakeWorkoutsConnection(
            self.store,
            raise_on_query=self.raise_on_query,
            raise_on_body_query=self.raise_on_body_query,
        )
        self.last_conn = conn
        yield conn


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


def _build_test_app(
    *,
    jwks_client: JWKSClient,
    db_pool: _FakeWorkoutsPool,
) -> FastAPI:
    test_app = create_app(cors_origins=[])
    test_app.state.jwks_client = jwks_client
    test_app.state.db_pool = db_pool
    return test_app


def _auth_headers(keypair: ES256KeyPair, user_id: UUID) -> dict[str, str]:
    return {"Authorization": f"Bearer {make_es256_token(keypair, sub=str(user_id))}"}


def test_hybrid_workout_crud_normalization_and_put_preserves_performed_at(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    store = _FakeStore()
    user_a = uuid4()
    user_b = uuid4()
    custom_ex_id = uuid4()
    store.exercises[custom_ex_id] = _StoredExercise(
        id=custom_ex_id,
        user_id=user_a,
        slug=None,
        name="Paused Squat",
        modality="strength",
        muscle_group="legs",
        equipment="barbell",
    )
    pool = _FakeWorkoutsPool(store)
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    headers_a = _auth_headers(es256_keypair, user_a)
    headers_b = _auth_headers(es256_keypair, user_b)

    performed = datetime(2026, 12, 15, 19, 30, 0, tzinfo=ZoneInfo("Europe/Rome"))
    expected_utc = performed.astimezone(UTC)

    with TestClient(test_app) as client:
        create_resp = client.post(
            "/v1/workouts",
            headers=headers_a,
            json={
                "title": "  Hybrid Upper + Run  ",
                "performed_at": performed.isoformat(),
                "duration_seconds": 3600,
                "notes": "  Solid session\nFelt strong  ",
                "sets": [
                    {
                        "exercise_id": str(BENCH_ID),
                        "entry_order": 0,
                        "set_number": 1,
                        "reps": 8,
                        "weight_kg": 80.126,
                        "rpe": 8.5,
                    },
                    {
                        "exercise_id": str(PULLUP_ID),
                        "entry_order": 1,
                        "set_number": 1,
                        "reps": 12,
                        "weight_kg": 0,
                    },
                    {
                        "exercise_id": str(custom_ex_id),
                        "entry_order": 2,
                        "set_number": 1,
                        "reps": 5,
                        "weight_kg": 100.0,
                    },
                    {
                        "exercise_id": str(RUN_ID),
                        "entry_order": 3,
                        "set_number": 1,
                        "duration_seconds": 1500,
                        "distance_km": 0.0,
                        "rpe": 7,
                    },
                ],
            },
        )
        assert create_resp.status_code == 201
        created = create_resp.json()
        sid = created["id"]
        assert created["title"] == "Hybrid Upper + Run"
        assert datetime.fromisoformat(created["performed_at"]) == expected_utc
        assert created["duration_seconds"] == 3600
        assert created["notes"] == "Solid session\nFelt strong"
        # Volume: (8 * 80.13) + (5 * 100.00) = 641.04 + 500.00 = 1141.04
        assert created["total_volume_kg"] == pytest.approx(1141.04)
        assert created["total_distance_km"] == 0.0
        assert created["pr_count"] == 4
        assert len(created["sets"]) == 4

        s0, s1, s2, s3 = created["sets"]
        assert s0["exercise_slug"] == "barbell-bench-press"
        assert s0["weight_kg"] == 80.13
        assert s0["rpe"] == 8.5
        assert s0["is_pr"] is True
        assert s1["weight_kg"] is None  # 0 normalized to null
        assert s2["exercise_slug"] is None  # custom exercise
        assert s3["distance_km"] is None  # 0.0 normalized to null
        assert s3["rpe"] == 7.0

        # GET detail works for owner and returns 404 for other user or missing UUID.
        get_ok = client.get(f"/v1/workouts/{sid}", headers=headers_a)
        assert get_ok.status_code == 200
        assert get_ok.json()["id"] == sid

        assert client.get(f"/v1/workouts/{sid}", headers=headers_b).status_code == 404
        assert client.get(f"/v1/workouts/{uuid4()}", headers=headers_a).status_code == 404

        # PUT omitting performed_at preserves existing performed_at; clearing notes works.
        put_resp = client.put(
            f"/v1/workouts/{sid}",
            headers=headers_a,
            json={
                "title": "Updated Hybrid",
                "duration_seconds": None,
                "notes": "   ",
                "sets": [
                    {
                        "exercise_id": str(RUN_ID),
                        "entry_order": 0,
                        "set_number": 1,
                        "duration_seconds": 1200,
                        "distance_km": 5.125,
                    }
                ],
            },
        )
        assert put_resp.status_code == 200
        updated = put_resp.json()
        assert updated["title"] == "Updated Hybrid"
        assert datetime.fromisoformat(updated["performed_at"]) == expected_utc
        assert updated["duration_seconds"] is None
        assert updated["notes"] is None
        assert updated["total_volume_kg"] == 0.0
        assert updated["total_distance_km"] == pytest.approx(5.125)
        assert updated["pr_count"] == 1
        assert len(updated["sets"]) == 1
        assert updated["updated_at"] > updated["created_at"]

        # PUT/DELETE on other user's session -> 404.
        assert (
            client.put(
                f"/v1/workouts/{sid}",
                headers=headers_b,
                json={
                    "title": "Hijack",
                    "sets": [
                        {
                            "exercise_id": str(BENCH_ID),
                            "entry_order": 0,
                            "set_number": 1,
                            "reps": 5,
                        }
                    ],
                },
            ).status_code
            == 404
        )
        assert client.delete(f"/v1/workouts/{sid}", headers=headers_b).status_code == 404

        del_resp = client.delete(f"/v1/workouts/{sid}", headers=headers_a)
        assert del_resp.status_code == 204
        assert del_resp.content == b""
        assert client.get(f"/v1/workouts/{sid}", headers=headers_a).status_code == 404


def test_workout_write_validation_boundaries_modality_mismatch_and_rls_exercise_isolation(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    store = _FakeStore()
    user_a = uuid4()
    user_b = uuid4()
    user_b_custom = uuid4()
    store.exercises[user_b_custom] = _StoredExercise(
        id=user_b_custom,
        user_id=user_b,
        slug=None,
        name="Secret Lift",
        modality="strength",
        muscle_group="chest",
        equipment="dumbbell",
    )
    pool = _FakeWorkoutsPool(store)
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    headers_a = _auth_headers(es256_keypair, user_a)

    now = datetime.now(UTC)
    valid_set = {
        "exercise_id": str(BENCH_ID),
        "entry_order": 0,
        "set_number": 1,
        "reps": 8,
        "weight_kg": 60,
    }

    with TestClient(test_app) as client:
        # 1. Boundary: exactly 200 sets succeeds; 201 sets and 0 sets fail with 422.
        max_sets_resp = client.post(
            "/v1/workouts",
            headers=headers_a,
            json={
                "title": "Max Volume",
                "performed_at": (now + timedelta(minutes=4)).isoformat(),
                "sets": [
                    {
                        "exercise_id": str(BENCH_ID),
                        "entry_order": i,
                        "set_number": 1,
                        "reps": 5,
                        "weight_kg": 50,
                    }
                    for i in range(200)
                ],
            },
        )
        assert max_sets_resp.status_code == 201
        assert len(max_sets_resp.json()["sets"]) == 200

        invalid_payloads: list[dict[str, Any]] = [
            # Empty sets & > 200 sets
            {"title": "Empty", "sets": []},
            {"title": "Too Many", "sets": [valid_set] * 201},
            # Future > +5 min, naive timestamp, and UTC conversion overflows
            {
                "title": "Future",
                "performed_at": (now + timedelta(minutes=6)).isoformat(),
                "sets": [valid_set],
            },
            {
                "title": "Naive",
                "performed_at": "2026-12-15T12:00:00",
                "sets": [valid_set],
            },
            {
                "title": "UTC Min Overflow",
                "performed_at": "0001-01-01T00:00:00+05:00",
                "sets": [valid_set],
            },
            {
                "title": "UTC Max Overflow",
                "performed_at": "9999-12-31T23:59:59-05:00",
                "sets": [valid_set],
            },
            # extra="forbid" on session and set
            {"title": "Extra", "sets": [valid_set], "user_id": str(user_a)},
            {"title": "Set Extra", "sets": [{**valid_set, "is_pr": True}]},
            # Title & notes checks
            {"title": "   ", "sets": [valid_set]},
            {"title": "x" * 121, "sets": [valid_set]},
            {"title": "Bad\nTitle", "sets": [valid_set]},
            {"title": "Notes", "notes": "n" * 2001, "sets": [valid_set]},
            {"title": "Notes Nul", "notes": "bad\x00note", "sets": [valid_set]},
            # Numeric bounds, booleans, and 0.5-step RPE
            {
                "title": "Bad RPE",
                "sets": [{**valid_set, "rpe": 7.3}],
            },
            {
                "title": "Low RPE",
                "sets": [{**valid_set, "rpe": 0.5}],
            },
            {
                "title": "High RPE",
                "sets": [{**valid_set, "rpe": 10.5}],
            },
            {
                "title": "Bool Reps",
                "sets": [{**valid_set, "reps": True}],
            },
            # Mixed or empty set fields
            {
                "title": "Mixed Fields",
                "sets": [{**valid_set, "duration_seconds": 60}],
            },
            {
                "title": "No Metric",
                "sets": [{"exercise_id": str(BENCH_ID), "entry_order": 0, "set_number": 1}],
            },
            # Modality mismatch (cardio payload for strength exercise and vice versa)
            {
                "title": "Strength Ex Cardio Set",
                "sets": [
                    {
                        "exercise_id": str(BENCH_ID),
                        "entry_order": 0,
                        "set_number": 1,
                        "duration_seconds": 300,
                        "distance_km": 1.0,
                    }
                ],
            },
            {
                "title": "Cardio Ex Strength Set",
                "sets": [
                    {
                        "exercise_id": str(RUN_ID),
                        "entry_order": 0,
                        "set_number": 1,
                        "reps": 10,
                        "weight_kg": 40,
                    }
                ],
            },
        ]

        for bad_payload in invalid_payloads:
            resp = client.post("/v1/workouts", headers=headers_a, json=bad_payload)
            assert resp.status_code == 422, bad_payload
            body = resp.json()
            assert body["error"]["code"] == "validation_error"
            assert isinstance(body["error"]["details"], list)
            assert len(body["error"]["details"]) >= 1

        # Unknown exercise_id vs another user's custom exercise_id produce identical 422 without leaking existence.
        unknown_resp = client.post(
            "/v1/workouts",
            headers=headers_a,
            json={"title": "Unknown", "sets": [{**valid_set, "exercise_id": str(uuid4())}]},
        )
        other_user_resp = client.post(
            "/v1/workouts",
            headers=headers_a,
            json={
                "title": "Other User",
                "sets": [{**valid_set, "exercise_id": str(user_b_custom)}],
            },
        )
        assert unknown_resp.status_code == 422
        assert other_user_resp.status_code == 422
        assert unknown_resp.json() == other_user_resp.json()

        # Boundary UTC datetime overflows on duplicate endpoint also return 422.
        created_sid = max_sets_resp.json()["id"]
        for overflow_ts in (
            "0001-01-01T00:00:00+05:00",
            "9999-12-31T23:59:59-05:00",
        ):
            dup_overflow = client.post(
                f"/v1/workouts/{created_sid}/duplicate",
                headers=headers_a,
                json={"performed_at": overflow_ts},
            )
            assert dup_overflow.status_code == 422
            assert dup_overflow.json()["error"]["code"] == "validation_error"


def test_list_workouts_filtering_pagination_and_embedded_exercise_summaries(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    store = _FakeStore()
    user_a = uuid4()
    user_b = uuid4()
    pool = _FakeWorkoutsPool(store)
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    headers_a = _auth_headers(es256_keypair, user_a)
    headers_b = _auth_headers(es256_keypair, user_b)

    t1 = datetime(2026, 12, 10, 10, 0, tzinfo=UTC)
    t2 = datetime(2026, 12, 12, 10, 0, tzinfo=UTC)
    t3 = datetime(2026, 12, 14, 10, 0, tzinfo=UTC)

    with TestClient(test_app) as client:
        # User B session should never appear for User A.
        client.post(
            "/v1/workouts",
            headers=headers_b,
            json={
                "title": "User B Session",
                "performed_at": t3.isoformat(),
                "sets": [
                    {
                        "exercise_id": str(BENCH_ID),
                        "entry_order": 0,
                        "set_number": 1,
                        "reps": 5,
                        "weight_kg": 150,
                    }
                ],
            },
        )

        # Session 1 (oldest): pure strength
        s1 = client.post(
            "/v1/workouts",
            headers=headers_a,
            json={
                "title": "Strength Day",
                "performed_at": t1.isoformat(),
                "sets": [
                    {
                        "exercise_id": str(BENCH_ID),
                        "entry_order": 0,
                        "set_number": 1,
                        "reps": 8,
                        "weight_kg": 80,
                    },
                    {
                        "exercise_id": str(BENCH_ID),
                        "entry_order": 0,
                        "set_number": 2,
                        "reps": 5,
                        "weight_kg": 90,
                    },
                    {
                        "exercise_id": str(PULLUP_ID),
                        "entry_order": 1,
                        "set_number": 1,
                        "reps": 10,
                    },
                ],
            },
        ).json()

        # Session 2 (middle): pure cardio
        s2 = client.post(
            "/v1/workouts",
            headers=headers_a,
            json={
                "title": "Cardio Day",
                "performed_at": t2.isoformat(),
                "sets": [
                    {
                        "exercise_id": str(RUN_ID),
                        "entry_order": 0,
                        "set_number": 1,
                        "duration_seconds": 1500,
                        "distance_km": 5.0,
                    }
                ],
            },
        ).json()

        # Session 3 (newest): hybrid
        s3 = client.post(
            "/v1/workouts",
            headers=headers_a,
            json={
                "title": "Hybrid Day",
                "performed_at": t3.isoformat(),
                "sets": [
                    {
                        "exercise_id": str(BENCH_ID),
                        "entry_order": 0,
                        "set_number": 1,
                        "reps": 3,
                        "weight_kg": 100,
                    },
                    {
                        "exercise_id": str(RUN_ID),
                        "entry_order": 1,
                        "set_number": 1,
                        "duration_seconds": 1400,
                        "distance_km": 5.0,
                    },
                ],
            },
        ).json()

        # All paginated: limit=2 offset=0 -> newest first (s3, s2), has_more=True
        page1 = client.get("/v1/workouts?limit=2&offset=0", headers=headers_a)
        assert page1.status_code == 200
        p1 = page1.json()
        assert [item["id"] for item in p1["items"]] == [s3["id"], s2["id"]]
        assert p1["total"] == 3
        assert p1["limit"] == 2
        assert p1["offset"] == 0
        assert p1["has_more"] is True

        # Check ordered exercises[] inside Hybrid Day (s3)
        hybrid_item = p1["items"][0]
        assert hybrid_item["modalities"] == ["strength", "cardio"]
        assert hybrid_item["exercise_count"] == 2
        assert hybrid_item["set_count"] == 2
        assert hybrid_item["pr_count"] == 2  # bench 100kg AND run 5.0 in 1400s (< 1500s)
        ex0, ex1 = hybrid_item["exercises"]
        assert ex0["exercise_slug"] == "barbell-bench-press"
        assert ex0["entry_order"] == 0
        assert ex0["min_reps"] == 3
        assert ex0["max_reps"] == 3
        assert ex0["top_weight_kg"] == 100.0
        assert ex0["has_pr"] is True
        assert ex1["exercise_slug"] == "outdoor-run"
        assert ex1["entry_order"] == 1
        assert ex1["top_distance_km"] == 5.0
        assert ex1["top_duration_seconds"] == 1400
        assert ex1["has_pr"] is True

        # Page 2 -> [s1], has_more=False
        page2 = client.get("/v1/workouts?limit=2&offset=2", headers=headers_a)
        assert page2.status_code == 200
        p2 = page2.json()
        assert [item["id"] for item in p2["items"]] == [s1["id"]]
        assert p2["total"] == 3
        assert p2["has_more"] is False
        s1_ex0, s1_ex1 = p2["items"][0]["exercises"]
        assert s1_ex0["min_reps"] == 5
        assert s1_ex0["max_reps"] == 8
        assert s1_ex0["top_weight_kg"] == 90.0
        assert s1_ex0["has_pr"] is False  # superseded by s3 100kg
        assert len(s1_ex0["sets"]) == 2
        assert s1_ex1["has_pr"] is True  # Pull-Up bodyweight PR

        # Offset past total -> empty items, preserves total=3, has_more=False
        past_end = client.get("/v1/workouts?limit=20&offset=10", headers=headers_a)
        assert past_end.status_code == 200
        assert past_end.json() == {
            "items": [],
            "total": 3,
            "limit": 20,
            "offset": 10,
            "has_more": False,
        }

        # Server-side session_type filtering
        for stype, expected_ids in (
            ("strength", [s1["id"]]),
            ("cardio", [s2["id"]]),
            ("hybrid", [s3["id"]]),
        ):
            filtered = client.get(
                f"/v1/workouts?session_type={stype}", headers=headers_a
            )
            assert filtered.status_code == 200
            assert [item["id"] for item in filtered.json()["items"]] == expected_ids
            assert filtered.json()["total"] == 1
            assert filtered.json()["has_more"] is False


@pytest.mark.parametrize(
    "query_string",
    [
        "limit=0",
        "limit=101",
        "offset=-1",
        "offset=99999999999999999999",
        "session_type=invalid",
    ],
)
def test_list_workouts_rejects_invalid_query_params_with_422(
    query_string: str,
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    pool = _FakeWorkoutsPool()
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    headers = _auth_headers(es256_keypair, uuid4())

    with TestClient(test_app) as client:
        resp = client.get(f"/v1/workouts?{query_string}", headers=headers)

    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "validation_error"
    assert pool.last_conn is None or pool.last_conn.cursor_statements == []


def test_pr_calculation_all_four_rules_ties_and_recalculation_on_edit_delete(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    store = _FakeStore()
    user_a = uuid4()
    pool = _FakeWorkoutsPool(store)
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    headers = _auth_headers(es256_keypair, user_a)

    t1 = datetime(2026, 12, 10, 9, 0, tzinfo=UTC)
    t2 = datetime(2026, 12, 11, 9, 0, tzinfo=UTC)
    t3 = datetime(2026, 12, 12, 9, 0, tzinfo=UTC)

    with TestClient(test_app) as client:
        # Session 1 covers all 4 PR modalities with intra-session ties and mixed NULL/non-NULL sets:
        # 1) Weighted strength (Bench): 80.15x5 wins over bodyweight (NULL weight x25), 80.14x10, and tie
        # 2) Bodyweight strength (Pull-Up): 12 reps wins over later 12 reps
        # 3) Distance cardio (Run): 5.000km in 1250s wins over NULL distance (600s), 5.000km in 1300s, and tie
        # 4) Duration-only cardio (Rowing): 1800s wins over earlier 1500s and later 1800s
        s1_resp = client.post(
            "/v1/workouts",
            headers=headers,
            json={
                "title": "Baseline PRs",
                "performed_at": t1.isoformat(),
                "sets": [
                    {
                        "exercise_id": str(BENCH_ID),
                        "entry_order": 0,
                        "set_number": 1,
                        "reps": 25,
                        "weight_kg": None,
                    },
                    {
                        "exercise_id": str(BENCH_ID),
                        "entry_order": 0,
                        "set_number": 2,
                        "reps": 10,
                        "weight_kg": 80.14,
                    },
                    {
                        "exercise_id": str(BENCH_ID),
                        "entry_order": 0,
                        "set_number": 3,
                        "reps": 5,
                        "weight_kg": 80.15,
                    },
                    {
                        "exercise_id": str(BENCH_ID),
                        "entry_order": 0,
                        "set_number": 4,
                        "reps": 5,
                        "weight_kg": 80.15,
                    },
                    {
                        "exercise_id": str(PULLUP_ID),
                        "entry_order": 1,
                        "set_number": 1,
                        "reps": 12,
                    },
                    {
                        "exercise_id": str(PULLUP_ID),
                        "entry_order": 1,
                        "set_number": 2,
                        "reps": 12,
                    },
                    {
                        "exercise_id": str(RUN_ID),
                        "entry_order": 2,
                        "set_number": 1,
                        "duration_seconds": 600,
                        "distance_km": None,
                    },
                    {
                        "exercise_id": str(RUN_ID),
                        "entry_order": 2,
                        "set_number": 2,
                        "duration_seconds": 1300,
                        "distance_km": 5.0,
                    },
                    {
                        "exercise_id": str(RUN_ID),
                        "entry_order": 2,
                        "set_number": 3,
                        "duration_seconds": 1250,
                        "distance_km": 5.0,
                    },
                    {
                        "exercise_id": str(RUN_ID),
                        "entry_order": 2,
                        "set_number": 4,
                        "duration_seconds": 1250,
                        "distance_km": 5.0,
                    },
                    {
                        "exercise_id": str(PLANK_CARDO_ID),
                        "entry_order": 3,
                        "set_number": 1,
                        "duration_seconds": 1500,
                    },
                    {
                        "exercise_id": str(PLANK_CARDO_ID),
                        "entry_order": 3,
                        "set_number": 2,
                        "duration_seconds": 1800,
                    },
                    {
                        "exercise_id": str(PLANK_CARDO_ID),
                        "entry_order": 3,
                        "set_number": 3,
                        "duration_seconds": 1800,
                    },
                ],
            },
        )
        assert s1_resp.status_code == 201
        s1 = s1_resp.json()
        assert s1["pr_count"] == 4
        assert [s["is_pr"] for s in s1["sets"]] == [
            False,
            False,
            True,
            False,
            True,
            False,
            False,
            False,
            True,
            False,
            False,
            True,
            False,
        ]

        # Session 2: exact ties yield 0 PRs, while faster 5km (1200s) wins Run PR.
        s2_resp = client.post(
            "/v1/workouts",
            headers=headers,
            json={
                "title": "Follow-up",
                "performed_at": t2.isoformat(),
                "sets": [
                    {
                        "exercise_id": str(BENCH_ID),
                        "entry_order": 0,
                        "set_number": 1,
                        "reps": 5,
                        "weight_kg": 80.15,
                    },
                    {
                        "exercise_id": str(PULLUP_ID),
                        "entry_order": 1,
                        "set_number": 1,
                        "reps": 12,
                    },
                    {
                        "exercise_id": str(RUN_ID),
                        "entry_order": 2,
                        "set_number": 1,
                        "duration_seconds": 1200,
                        "distance_km": 5.0,
                    },
                    {
                        "exercise_id": str(PLANK_CARDO_ID),
                        "entry_order": 3,
                        "set_number": 1,
                        "duration_seconds": 1800,
                    },
                ],
            },
        )
        assert s2_resp.status_code == 201
        s2 = s2_resp.json()
        assert s2["pr_count"] == 1
        assert [s["is_pr"] for s in s2["sets"]] == [False, False, True, False]

        # Longer slower run (10.0 km in 3000s) beats faster shorter run (5.0 km in 1200s).
        s3_resp = client.post(
            "/v1/workouts",
            headers=headers,
            json={
                "title": "Long Run",
                "performed_at": t3.isoformat(),
                "sets": [
                    {
                        "exercise_id": str(RUN_ID),
                        "entry_order": 0,
                        "set_number": 1,
                        "duration_seconds": 3000,
                        "distance_km": 10.0,
                    }
                ],
            },
        )
        assert s3_resp.status_code == 201
        s3 = s3_resp.json()
        assert s3["pr_count"] == 1
        assert s3["sets"][0]["is_pr"] is True

        s2_while_s3 = client.get(f"/v1/workouts/{s2['id']}", headers=headers).json()
        assert s2_while_s3["pr_count"] == 0
        assert s2_while_s3["sets"][2]["is_pr"] is False

        assert client.delete(f"/v1/workouts/{s3['id']}", headers=headers).status_code == 204

        # Re-read s1: Run PR is False (superseded by faster 1200s in s2).
        s1_after_s2 = client.get(f"/v1/workouts/{s1['id']}", headers=headers).json()
        assert s1_after_s2["pr_count"] == 3
        assert s1_after_s2["sets"][8]["is_pr"] is False

        # Edit s2 via PUT to beat Bench with reps tie-breaker (80.15x6) and slower Run (1400s).
        s2_edited = client.put(
            f"/v1/workouts/{s2['id']}",
            headers=headers,
            json={
                "title": "Follow-up Edited",
                "sets": [
                    {
                        "exercise_id": str(BENCH_ID),
                        "entry_order": 0,
                        "set_number": 1,
                        "reps": 6,
                        "weight_kg": 80.15,
                    },
                    {
                        "exercise_id": str(RUN_ID),
                        "entry_order": 1,
                        "set_number": 1,
                        "duration_seconds": 1400,
                        "distance_km": 5.0,
                    },
                ],
            },
        ).json()
        assert s2_edited["pr_count"] == 1
        assert [s["is_pr"] for s in s2_edited["sets"]] == [True, False]

        # Re-read s1: Bench PR moved to s2, Run PR reverted to s1!
        s1_after_edit = client.get(f"/v1/workouts/{s1['id']}", headers=headers).json()
        assert s1_after_edit["pr_count"] == 3
        assert s1_after_edit["sets"][2]["is_pr"] is False
        assert s1_after_edit["sets"][8]["is_pr"] is True

        # Delete s2 -> s1 reclaims Bench PR automatically!
        assert client.delete(f"/v1/workouts/{s2['id']}", headers=headers).status_code == 204
        s1_after_delete = client.get(f"/v1/workouts/{s1['id']}", headers=headers).json()
        assert s1_after_delete["pr_count"] == 4
        assert s1_after_delete["sets"][2]["is_pr"] is True


def test_duplicate_workout_clones_atomically_without_mutating_source(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    store = _FakeStore()
    user_a = uuid4()
    user_b = uuid4()
    pool = _FakeWorkoutsPool(store)
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    headers_a = _auth_headers(es256_keypair, user_a)
    headers_b = _auth_headers(es256_keypair, user_b)

    source_ts = datetime(2026, 12, 10, 8, 0, tzinfo=UTC)
    with TestClient(test_app) as client:
        src = client.post(
            "/v1/workouts",
            headers=headers_a,
            json={
                "title": "Push A",
                "performed_at": source_ts.isoformat(),
                "duration_seconds": 2700,
                "notes": "Keep elbows tucked",
                "sets": [
                    {
                        "exercise_id": str(BENCH_ID),
                        "entry_order": 0,
                        "set_number": 1,
                        "reps": 8,
                        "weight_kg": 80,
                        "rpe": 8.0,
                    },
                    {
                        "exercise_id": str(RUN_ID),
                        "entry_order": 1,
                        "set_number": 1,
                        "duration_seconds": 600,
                        "distance_km": 2.0,
                    },
                ],
            },
        ).json()

        # Duplicate with no body -> clones title, duration, notes, sets; performed_at defaults to now().
        dup_default = client.post(
            f"/v1/workouts/{src['id']}/duplicate", headers=headers_a
        )
        assert dup_default.status_code == 201
        d1 = dup_default.json()
        assert d1["id"] != src["id"]
        assert d1["title"] == "Push A"
        assert d1["duration_seconds"] == 2700
        assert d1["notes"] == "Keep elbows tucked"
        assert datetime.fromisoformat(d1["performed_at"]) == store.now
        assert d1["pr_count"] == 0  # Tied with earlier source session -> source keeps PRs
        assert len(d1["sets"]) == 2
        assert d1["sets"][0]["weight_kg"] == 80.0
        assert d1["sets"][0]["rpe"] == 8.0
        assert d1["sets"][1]["distance_km"] == 2.0

        # Duplicate with custom title & earlier performed_at -> clones cleanly and claims PRs.
        earlier_ts = source_ts - timedelta(days=2)
        dup_override = client.post(
            f"/v1/workouts/{src['id']}/duplicate",
            headers=headers_a,
            json={
                "title": "  Push A (Backdated)  ",
                "performed_at": earlier_ts.isoformat(),
            },
        )
        assert dup_override.status_code == 201
        d2 = dup_override.json()
        assert d2["title"] == "Push A (Backdated)"
        assert datetime.fromisoformat(d2["performed_at"]) == earlier_ts
        assert d2["pr_count"] == 2

        # Source session remained completely unchanged.
        src_after = client.get(f"/v1/workouts/{src['id']}", headers=headers_a).json()
        assert src_after["title"] == src["title"]
        assert src_after["performed_at"] == src["performed_at"]
        assert src_after["updated_at"] == src["updated_at"]
        assert [s["weight_kg"] for s in src_after["sets"]] == [80.0, None]

        # Future > +5 min & extra="forbid" rejected with 422; cross-user/missing -> 404.
        bad_future = client.post(
            f"/v1/workouts/{src['id']}/duplicate",
            headers=headers_a,
            json={"performed_at": (datetime.now(UTC) + timedelta(minutes=6)).isoformat()},
        )
        assert bad_future.status_code == 422
        assert bad_future.json()["error"]["code"] == "validation_error"

        bad_extra = client.post(
            f"/v1/workouts/{src['id']}/duplicate",
            headers=headers_a,
            json={"unexpected": True},
        )
        assert bad_extra.status_code == 422

        assert (
            client.post(
                f"/v1/workouts/{src['id']}/duplicate", headers=headers_b
            ).status_code
            == 404
        )
        assert (
            client.post(
                f"/v1/workouts/{uuid4()}/duplicate", headers=headers_a
            ).status_code
            == 404
        )


def test_session_origin_is_resolved_on_create_and_copied_on_duplicate(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    user_a = uuid4()
    own_id, foreign_id = uuid4(), uuid4()
    store = _FakeStore(templates={own_id: user_a, foreign_id: uuid4()})
    pool = _FakeWorkoutsPool(store)
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    headers = _auth_headers(es256_keypair, user_a)
    body = {
        "title": "Push Day",
        "sets": [
            {
                "exercise_id": str(BENCH_ID),
                "entry_order": 0,
                "set_number": 1,
                "reps": 5,
            }
        ],
    }

    with TestClient(test_app) as client:
        for sent, stored in (
            ({}, None),
            ({"template_id": None}, None),
            ({"template_id": str(foreign_id)}, None),
            ({"template_id": str(uuid4())}, None),
            ({"template_id": str(own_id)}, str(own_id)),
        ):
            resp = client.post("/v1/workouts", headers=headers, json=body | sent)
            assert resp.status_code == 201
            assert resp.json()["template_id"] == stored
        sid = resp.json()["id"]

        malformed = client.post(
            "/v1/workouts", headers=headers, json=body | {"template_id": "nope"}
        )
        assert malformed.status_code == 422

        # An edit cannot set or clear the origin, and leaves it stored.
        for value in (str(own_id), None):
            rejected = client.put(
                f"/v1/workouts/{sid}",
                headers=headers,
                json=body | {"template_id": value},
            )
            assert rejected.status_code == 422
            (detail,) = rejected.json()["error"]["details"]
            assert detail["loc"] == ["body", "template_id"]
            assert detail["type"] == "extra_forbidden"
        edited = client.put(f"/v1/workouts/{sid}", headers=headers, json=body)
        assert edited.status_code == 200
        assert edited.json()["template_id"] == str(own_id)

        copy = client.post(f"/v1/workouts/{sid}/duplicate", headers=headers)
        assert copy.status_code == 201
        assert copy.json()["template_id"] == str(own_id)
        # The template is locked before the source session.
        assert pool.last_conn is not None
        assert [
            (stmt.split()[stmt.split().index("FROM") + 1], params)
            for stmt, params in pool.last_conn.cursor_statements
            if stmt.rstrip().endswith("SHARE")
        ] == [
            ("app.workout_templates", (own_id,)),
            ("app.workout_sessions", (UUID(sid),)),
        ]


def test_workout_summary_timezone_fallback_iso_week_monday_streak_and_weekly_prs(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    # Monday 2026-12-14 02:30:00 UTC:
    # - In UTC: Monday of week 2026-12-14 .. 2026-12-20
    # - In America/New_York (UTC-5): Sunday 2026-12-13 21:30:00 -> week 2026-12-07 .. 2026-12-13!
    store = _FakeStore(now=datetime(2026, 12, 14, 2, 30, 0, tzinfo=UTC))
    monkeypatch.setattr(workouts, "_utc_now", lambda: store.now)
    user_a = uuid4()
    pool = _FakeWorkoutsPool(store)
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    headers = _auth_headers(es256_keypair, user_a)

    with TestClient(test_app) as client:
        # 1. Missing profile -> fallback to "UTC", empty summary.
        empty_summary = client.get("/v1/workouts/summary", headers=headers)
        assert empty_summary.status_code == 200
        assert empty_summary.json() == {
            "timezone": "UTC",
            "week_start_date": "2026-12-14",
            "week_end_date": "2026-12-20",
            "sessions_count": 0,
            "total_volume_kg": 0.0,
            "total_distance_km": 0.0,
            "weekly_streak_weeks": 0,
            "pr_count_this_week": 0,
            "last_session": None,
        }

        # 2. Invalid/empty profile timezone -> safe fallback to "UTC".
        for bad_tz in ("", "   ", "Mars/Olympus_Mons"):
            store.profiles[user_a] = bad_tz
            resp = client.get("/v1/workouts/summary", headers=headers)
            assert resp.status_code == 200
            assert resp.json()["timezone"] == "UTC"

        # 3. Log sessions across 2 prior consecutive weeks + 1 older disconnected week:
        #    Week -2 (2026-11-30..2026-12-06): Bench 120kgx5 (all-time Bench PR!)
        #    Week -1 (2026-12-07..2026-12-13): Run 5.0km in 1300s (on Sunday 2026-12-13 23:00 UTC = 18:00 NY)
        #    Week -4 (2026-11-16..2026-11-22): disconnected older week (must NOT extend streak past gap)
        client.post(
            "/v1/workouts",
            headers=headers,
            json={
                "title": "Old Disconnected",
                "performed_at": "2026-11-18T12:00:00Z",
                "sets": [
                    {
                        "exercise_id": str(PULLUP_ID),
                        "entry_order": 0,
                        "set_number": 1,
                        "reps": 8,
                    }
                ],
            },
        )
        client.post(
            "/v1/workouts",
            headers=headers,
            json={
                "title": "Two Weeks Ago",
                "performed_at": "2026-12-02T12:00:00Z",
                "sets": [
                    {
                        "exercise_id": str(BENCH_ID),
                        "entry_order": 0,
                        "set_number": 1,
                        "reps": 5,
                        "weight_kg": 120,
                    }
                ],
            },
        )
        last_created = client.post(
            "/v1/workouts",
            headers=headers,
            json={
                "title": "Sunday Night Run",
                "performed_at": "2026-12-13T23:00:00Z",
                "duration_seconds": 1500,
                "sets": [
                    {
                        "exercise_id": str(RUN_ID),
                        "entry_order": 0,
                        "set_number": 1,
                        "duration_seconds": 1300,
                        "distance_km": 5.0,
                    }
                ],
            },
        ).json()

        # Monday morning in UTC: 0 sessions this week, yet weekly_streak_weeks == 2 preserved!
        monday_utc = client.get("/v1/workouts/summary", headers=headers).json()
        assert monday_utc["timezone"] == "UTC"
        assert monday_utc["week_start_date"] == "2026-12-14"
        assert monday_utc["week_end_date"] == "2026-12-20"
        assert monday_utc["sessions_count"] == 0
        assert monday_utc["weekly_streak_weeks"] == 2
        assert monday_utc["pr_count_this_week"] == 0
        assert monday_utc["last_session"]["id"] == last_created["id"]
        assert monday_utc["last_session"]["title"] == "Sunday Night Run"
        assert monday_utc["last_session"]["pr_count"] == 1

        # Same UTC instant in America/New_York is Sunday night (week 2026-12-07..2026-12-13)!
        store.profiles[user_a] = "America/New_York"
        ny_summary = client.get("/v1/workouts/summary", headers=headers).json()
        assert ny_summary["timezone"] == "America/New_York"
        assert ny_summary["week_start_date"] == "2026-12-07"
        assert ny_summary["week_end_date"] == "2026-12-13"
        assert ny_summary["sessions_count"] == 1
        assert ny_summary["total_distance_km"] == pytest.approx(5.0)
        assert ny_summary["weekly_streak_weeks"] == 2
        assert ny_summary["pr_count_this_week"] == 1

        # Switch back to UTC on Monday and log a session:
        # - Bench 100kgx5 (below Week -2's 120kgx5 -> NOT a PR!)
        # - Pull-Up 15 reps (beats Old Disconnected's 8 reps -> 1 PR!)
        # - Pull-Up 15 reps again in same week -> still counts 1 distinct exercise PR!
        store.profiles[user_a] = "UTC"
        client.post(
            "/v1/workouts",
            headers=headers,
            json={
                "title": "Monday UTC Lift",
                "performed_at": "2026-12-14T02:00:00Z",
                "sets": [
                    {
                        "exercise_id": str(BENCH_ID),
                        "entry_order": 0,
                        "set_number": 1,
                        "reps": 5,
                        "weight_kg": 100,
                    },
                    {
                        "exercise_id": str(PULLUP_ID),
                        "entry_order": 1,
                        "set_number": 1,
                        "reps": 15,
                    },
                    {
                        "exercise_id": str(PULLUP_ID),
                        "entry_order": 1,
                        "set_number": 2,
                        "reps": 15,
                    },
                ],
            },
        )

        utc_after_log = client.get("/v1/workouts/summary", headers=headers).json()
        assert utc_after_log["sessions_count"] == 1
        assert utc_after_log["total_volume_kg"] == pytest.approx(500.0)
        assert utc_after_log["total_distance_km"] == 0.0
        assert utc_after_log["weekly_streak_weeks"] == 3
        assert utc_after_log["pr_count_this_week"] == 1
        assert utc_after_log["last_session"]["title"] == "Monday UTC Lift"
        assert utc_after_log["last_session"]["pr_count"] == 1

        # Passing the current week explicitly matches omitting week_start.
        assert (
            client.get(
                "/v1/workouts/summary",
                headers=headers,
                params={"week_start": "2026-12-14"},
            ).json()
            == utc_after_log
        )

        # Past week (Week -2: 2026-11-30..2026-12-06):
        # - totals & records reflect that week
        # - streak is as of Week -2 (1 week; gap before it at Week -4, Week -1/0 ignored)
        # - last_session stays the latest session as of today
        week_minus_2 = client.get(
            "/v1/workouts/summary",
            headers=headers,
            params={"week_start": "2026-11-30"},
        ).json()
        assert week_minus_2 == {
            "timezone": "UTC",
            "week_start_date": "2026-11-30",
            "week_end_date": "2026-12-06",
            "sessions_count": 1,
            "total_volume_kg": 600.0,
            "total_distance_km": 0.0,
            "weekly_streak_weeks": 1,
            "pr_count_this_week": 1,
            "last_session": utc_after_log["last_session"],
        }

        # Past week (Week -1: 2026-12-07..2026-12-13): streak is 2 as of Week -1.
        week_minus_1 = client.get(
            "/v1/workouts/summary",
            headers=headers,
            params={"week_start": "2026-12-07"},
        ).json()
        assert week_minus_1["sessions_count"] == 1
        assert week_minus_1["total_distance_km"] == pytest.approx(5.0)
        assert week_minus_1["weekly_streak_weeks"] == 2
        assert week_minus_1["pr_count_this_week"] == 1
        assert week_minus_1["last_session"] == utc_after_log["last_session"]

        # Empty past week right after an active week preserves streak as of that week.
        week_minus_3 = client.get(
            "/v1/workouts/summary",
            headers=headers,
            params={"week_start": "2026-11-23"},
        ).json()
        assert week_minus_3["sessions_count"] == 0
        assert week_minus_3["weekly_streak_weeks"] == 1
        assert week_minus_3["pr_count_this_week"] == 0
        assert week_minus_3["last_session"] == utc_after_log["last_session"]


@pytest.mark.parametrize(
    ("week_start", "expected_status"),
    [
        ("2000-01-03", 200),
        ("2026-12-14", 200),
        ("1999-12-27", 422),
        ("2000-01-04", 422),
        ("2026-12-15", 422),
        ("2026-12-20", 422),
        ("2026-12-21", 422),
        ("0001-01-01", 422),
        ("9999-12-27", 422),
        ("not-a-date", 422),
        ("", 422),
    ],
)
def test_workout_summary_week_start_bounds_and_validation(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
    monkeypatch: pytest.MonkeyPatch,
    week_start: str,
    expected_status: int,
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    store = _FakeStore(now=datetime(2026, 12, 16, 12, 0, tzinfo=UTC))
    monkeypatch.setattr(workouts, "_utc_now", lambda: store.now)
    user_a = uuid4()
    pool = _FakeWorkoutsPool(store)
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    headers = _auth_headers(es256_keypair, user_a)

    with TestClient(test_app) as client:
        resp = client.get(
            "/v1/workouts/summary",
            headers=headers,
            params={"week_start": week_start},
        )
    assert resp.status_code == expected_status
    if expected_status == 200:
        body = resp.json()
        assert body["week_start_date"] == week_start
        assert body["week_end_date"] == str(
            date.fromisoformat(week_start) + timedelta(days=6)
        )
    else:
        error = resp.json()["error"]
        assert error["code"] == "validation_error"
        assert error["details"][0]["loc"] == ["query", "week_start"]


def test_workout_summary_week_start_limit_follows_profile_timezone_and_dst(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    # Sunday 2026-12-13 20:00 UTC: still Sunday in Los Angeles, already Monday in Kiritimati.
    store = _FakeStore(now=datetime(2026, 12, 13, 20, 0, tzinfo=UTC))
    monkeypatch.setattr(workouts, "_utc_now", lambda: store.now)
    user_a = uuid4()
    pool = _FakeWorkoutsPool(store)
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    headers = _auth_headers(es256_keypair, user_a)

    with TestClient(test_app) as client:
        store.profiles[user_a] = "America/Los_Angeles"
        assert (
            client.get(
                "/v1/workouts/summary",
                headers=headers,
                params={"week_start": "2026-12-07"},
            ).status_code
            == 200
        )
        assert (
            client.get(
                "/v1/workouts/summary",
                headers=headers,
                params={"week_start": "2026-12-14"},
            ).status_code
            == 422
        )

        store.profiles[user_a] = "Pacific/Kiritimati"
        assert (
            client.get(
                "/v1/workouts/summary",
                headers=headers,
                params={"week_start": "2026-12-14"},
            ).status_code
            == 200
        )
        assert (
            client.get(
                "/v1/workouts/summary",
                headers=headers,
                params={"week_start": "2026-12-21"},
            ).status_code
            == 422
        )

        # DST transitions: Europe/Rome spring-forward (2026-03-29) and America/Los_Angeles fall-back (2026-11-01).
        for tz, monday, first_iso, end_iso in (
            ("Europe/Rome", "2026-03-23", "2026-03-22T23:00:00Z", "2026-03-29T22:00:00Z"),
            ("America/Los_Angeles", "2026-10-26", "2026-10-26T07:00:00Z", "2026-11-02T08:00:00Z"),
        ):
            store.sessions.clear()
            store.sets.clear()
            store.profiles[user_a] = tz
            start_at = datetime.fromisoformat(first_iso)
            end_at = datetime.fromisoformat(end_iso)
            minute = timedelta(minutes=1)
            for ts, reps in (
                (start_at - minute, 1),
                (start_at, 2),
                (end_at - minute, 3),
                (end_at, 4),
            ):
                client.post(
                    "/v1/workouts",
                    headers=headers,
                    json={
                        "title": "DST Boundary",
                        "performed_at": ts.isoformat(),
                        "sets": [
                            {
                                "exercise_id": str(BENCH_ID),
                                "entry_order": 0,
                                "set_number": 1,
                                "reps": reps,
                                "weight_kg": 100,
                            }
                        ],
                    },
                )
            summary = client.get(
                "/v1/workouts/summary",
                headers=headers,
                params={"week_start": monday},
            )
            assert summary.status_code == 200
            body = summary.json()
            assert body["sessions_count"] == 2
            assert body["total_volume_kg"] == pytest.approx(500.0)
            assert body["weekly_streak_weeks"] == 2
            assert body["last_session"]["performed_at"] == end_at.isoformat().replace("+00:00", "Z")


def test_workouts_auth_and_503_guards_do_not_touch_db_pool(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
) -> None:
    async def _failing_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, json={"error": "down"})

    pool = _FakeWorkoutsPool()
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(
            httpx.MockTransport(_failing_handler), fake_clock
        ),
        db_pool=pool,
    )
    token = make_es256_token(es256_keypair)
    sid = uuid4()
    valid_body = {
        "title": "Push",
        "sets": [
            {
                "exercise_id": str(BENCH_ID),
                "entry_order": 0,
                "set_number": 1,
                "reps": 5,
                "weight_kg": 80,
            }
        ],
    }

    with TestClient(test_app) as client:
        assert client.get("/v1/workouts/summary").status_code == 401
        assert client.get("/v1/workouts").status_code == 401
        assert client.post("/v1/workouts", json=valid_body).status_code == 401
        assert client.get(f"/v1/workouts/{sid}").status_code == 401
        assert client.put(f"/v1/workouts/{sid}", json=valid_body).status_code == 401
        assert client.delete(f"/v1/workouts/{sid}").status_code == 401
        assert client.post(f"/v1/workouts/{sid}/duplicate").status_code == 401

        resp_503 = client.get(
            "/v1/workouts/summary", headers={"Authorization": f"Bearer {token}"}
        )
        assert resp_503.status_code == 503
        assert resp_503.json()["error"]["code"] == "auth_service_unavailable"

    assert pool.checkout_count == 0


def test_workouts_unhandled_exception_returns_500_and_redacts_token(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
    caplog: pytest.LogCaptureFixture,
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    pool = _FakeWorkoutsPool(raise_on_query=RuntimeError("workouts-db-secret"))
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
            "/v1/workouts",
            headers={"Authorization": f"Bearer {token}"},
        )

    assert response.status_code == 500
    assert response.json() == {
        "error": {
            "code": "internal_error",
            "message": "An unexpected internal error occurred.",
            "details": None,
        }
    }
    assert "workouts-db-secret" not in response.text
    assert token not in response.text
    full_logs = "\n".join(record.getMessage() for record in caplog.records)
    assert token not in full_logs
    assert "[REDACTED]" in full_logs


def test_workouts_openapi_schema_operation_ids_enums_and_zero_env_export(
    tmp_path: Path,
) -> None:
    schema = app.openapi()
    summary_get = schema["paths"]["/v1/workouts/summary"]["get"]
    assert summary_get["operationId"] == "getWorkoutSummary"
    (week_param,) = summary_get["parameters"]
    assert (week_param["name"], week_param["required"]) == ("week_start", False)
    assert schema["paths"]["/v1/workouts"]["get"]["operationId"] == "listWorkouts"
    assert schema["paths"]["/v1/workouts"]["post"]["operationId"] == "createWorkout"
    assert schema["paths"]["/v1/workouts/{session_id}"]["get"]["operationId"] == "getWorkout"
    assert schema["paths"]["/v1/workouts/{session_id}"]["put"]["operationId"] == "updateWorkout"
    assert schema["paths"]["/v1/workouts/{session_id}"]["delete"]["operationId"] == "deleteWorkout"
    assert (
        schema["paths"]["/v1/workouts/{session_id}/duplicate"]["post"]["operationId"]
        == "duplicateWorkout"
    )
    assert "HTTPValidationError" not in schema["components"]["schemas"]

    session_type_param = next(
        param
        for param in schema["paths"]["/v1/workouts"]["get"]["parameters"]
        if param["name"] == "session_type"
    )
    assert session_type_param["schema"]["enum"] == list(get_args(SessionTypeFilter))

    for path_key, method in (
        ("/v1/workouts/{session_id}", "get"),
        ("/v1/workouts/{session_id}", "put"),
        ("/v1/workouts/{session_id}", "delete"),
        ("/v1/workouts/{session_id}/duplicate", "post"),
    ):
        resp_404 = schema["paths"][path_key][method]["responses"]["404"]
        assert (
            resp_404["content"]["application/json"]["schema"]["$ref"]
            == "#/components/schemas/ErrorResponse"
        )

    detail_schema = schema["components"]["schemas"]["WorkoutSessionDetailResponse"]
    assert "estimated_kcal" in detail_schema["properties"]
    assert "calories_missing_weight_only" in detail_schema["properties"]
    assert "previous_template_volume_kg" in detail_schema["properties"]
    assert "weight_kg" not in detail_schema["properties"]
    assert "estimated_kcal" not in detail_schema.get("required", [])
    assert "calories_missing_weight_only" not in detail_schema.get("required", [])
    assert "previous_template_volume_kg" not in detail_schema.get("required", [])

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
    proc = subprocess.run(
        [sys.executable, str(script_path), "--output", str(output_file)],
        capture_output=True,
        text=True,
        env=clean_env,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    assert output_file.read_text(encoding="utf-8") == json.dumps(
        schema, indent=2, sort_keys=True
    ) + "\n"


def test_session_calories_across_create_read_update_duplicate_privacy_and_weight_updates(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    store = _FakeStore()
    user_a = uuid4()
    user_b = uuid4()
    # User B has a body weight saved; User A has none yet.
    store.body_weights[user_b] = Decimal("120.00")
    pool = _FakeWorkoutsPool(store)
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    headers_a = _auth_headers(es256_keypair, user_a)

    strength_payload = {
        "title": "Strength 45m",
        "duration_seconds": 2700,
        "sets": [
            {
                "exercise_id": str(BENCH_ID),
                "entry_order": 0,
                "set_number": 1,
                "reps": 8,
                "weight_kg": 80.0,
                "rpe": 7.0,
            }
        ],
    }

    with TestClient(test_app) as client:
        # 1. Missing body weight (no row): all four detail endpoints flag weight-only missing.
        created = client.post("/v1/workouts", headers=headers_a, json=strength_payload)
        assert created.status_code == 201
        created_body = created.json()
        sid = created_body["id"]
        assert created_body["estimated_kcal"] is None
        assert created_body["calories_missing_weight_only"] is True
        assert "weight_kg" not in created_body

        read_missing = client.get(f"/v1/workouts/{sid}", headers=headers_a)
        assert read_missing.status_code == 200
        assert read_missing.json()["estimated_kcal"] is None
        assert read_missing.json()["calories_missing_weight_only"] is True
        assert "weight_kg" not in read_missing.json()

        # Body row exists with weight_kg=NULL -> still missing weight only.
        store.body_weights[user_a] = None
        updated_missing = client.put(
            f"/v1/workouts/{sid}", headers=headers_a, json=strength_payload
        )
        assert updated_missing.status_code == 200
        assert updated_missing.json()["estimated_kcal"] is None
        assert updated_missing.json()["calories_missing_weight_only"] is True

        dup_missing = client.post(
            f"/v1/workouts/{sid}/duplicate", headers=headers_a
        )
        assert dup_missing.status_code == 201
        assert dup_missing.json()["estimated_kcal"] is None
        assert dup_missing.json()["calories_missing_weight_only"] is True

        # 2. Save caller body weight 75.00 kg: existing past session updates on read!
        store.body_weights[user_a] = Decimal("75.00")
        read_with_weight = client.get(f"/v1/workouts/{sid}", headers=headers_a)
        assert read_with_weight.status_code == 200
        detail = read_with_weight.json()
        assert detail["estimated_kcal"] == 300
        assert detail["calories_missing_weight_only"] is False
        assert "weight_kg" not in detail

        # Create cardio high-RPE session (1800s, RPE 8.5 -> 310 kcal)
        cardio_created = client.post(
            "/v1/workouts",
            headers=headers_a,
            json={
                "title": "Tempo Run",
                "duration_seconds": 1800,
                "sets": [
                    {
                        "exercise_id": str(RUN_ID),
                        "entry_order": 0,
                        "set_number": 1,
                        "duration_seconds": 1800,
                        "distance_km": 5.0,
                        "rpe": 8.5,
                    }
                ],
            },
        )
        assert cardio_created.status_code == 201
        assert cardio_created.json()["estimated_kcal"] == 310
        assert cardio_created.json()["calories_missing_weight_only"] is False
        assert "weight_kg" not in cardio_created.json()

        # Update to mixed session (3600s, sets RPE 7.5 + 6.5 + None -> avg_rpe 7.0 -> 480 kcal)
        mixed_updated = client.put(
            f"/v1/workouts/{sid}",
            headers=headers_a,
            json={
                "title": "Mixed 60m",
                "duration_seconds": 3600,
                "sets": [
                    {
                        "exercise_id": str(BENCH_ID),
                        "entry_order": 0,
                        "set_number": 1,
                        "reps": 8,
                        "weight_kg": 80.0,
                        "rpe": 7.5,
                    },
                    {
                        "exercise_id": str(PULLUP_ID),
                        "entry_order": 1,
                        "set_number": 1,
                        "reps": 10,
                    },
                    {
                        "exercise_id": str(RUN_ID),
                        "entry_order": 2,
                        "set_number": 1,
                        "duration_seconds": 1200,
                        "distance_km": 3.0,
                        "rpe": 6.5,
                    },
                ],
            },
        )
        assert mixed_updated.status_code == 200
        assert mixed_updated.json()["estimated_kcal"] == 480
        assert mixed_updated.json()["calories_missing_weight_only"] is False
        assert "weight_kg" not in mixed_updated.json()

        # Duplicate mixed session -> same 480 kcal estimate
        dup_mixed = client.post(
            f"/v1/workouts/{sid}/duplicate", headers=headers_a
        )
        assert dup_mixed.status_code == 201
        dup_id = dup_mixed.json()["id"]
        assert dup_mixed.json()["estimated_kcal"] == 480
        assert dup_mixed.json()["calories_missing_weight_only"] is False
        assert "weight_kg" not in dup_mixed.json()

        # 3. Updating body weight changes future reads of past sessions (never persisted)
        # 6.15 * 3.5 * 90.0 * 60 / 200 = 581.175 -> 580 kcal
        store.body_weights[user_a] = Decimal("90.00")
        reread_orig = client.get(f"/v1/workouts/{sid}", headers=headers_a)
        reread_dup = client.get(f"/v1/workouts/{dup_id}", headers=headers_a)
        assert reread_orig.json()["estimated_kcal"] == 580
        assert reread_orig.json()["calories_missing_weight_only"] is False
        assert reread_dup.json()["estimated_kcal"] == 580
        assert reread_dup.json()["calories_missing_weight_only"] is False

        # 4. Missing or zero duration -> null kcal and calories_missing_weight_only=False
        # even when body weight is also missing.
        for body_weight in (Decimal("90.00"), None):
            if body_weight is None:
                store.body_weights.pop(user_a, None)
            else:
                store.body_weights[user_a] = body_weight

            for dur in (None, 0):
                no_dur_payload = {
                    "title": f"No Duration ({dur})",
                    "duration_seconds": dur,
                    "sets": strength_payload["sets"],
                }
                c_resp = client.post(
                    "/v1/workouts", headers=headers_a, json=no_dur_payload
                )
                assert c_resp.status_code == 201
                no_dur_id = c_resp.json()["id"]
                g_resp = client.get(f"/v1/workouts/{no_dur_id}", headers=headers_a)
                u_resp = client.put(
                    f"/v1/workouts/{no_dur_id}",
                    headers=headers_a,
                    json=no_dur_payload,
                )
                d_resp = client.post(
                    f"/v1/workouts/{no_dur_id}/duplicate", headers=headers_a
                )
                for resp in (c_resp, g_resp, u_resp, d_resp):
                    body = resp.json()
                    assert body["estimated_kcal"] is None
                    assert body["calories_missing_weight_only"] is False


def test_session_detail_body_weight_db_error_logs_only_sqlstate(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
    caplog: pytest.LogCaptureFixture,
) -> None:
    class _SqlStateError(psycopg.OperationalError):
        @property
        def sqlstate(self) -> str:
            return "53300"

    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    store = _FakeStore()
    user_a = uuid4()
    sid = uuid4()
    now = store.now
    store.sessions[sid] = _StoredSession(
        id=sid,
        user_id=user_a,
        title="Push",
        performed_at=now,
        duration_seconds=2700,
        notes=None,
        template_id=None,
        created_at=now,
        updated_at=now,
    )
    store.sets.append(
        _StoredSet(
            id=uuid4(),
            session_id=sid,
            user_id=user_a,
            exercise_id=BENCH_ID,
            entry_order=0,
            set_number=1,
            modality="strength",
            reps=8,
            weight_kg=Decimal("80.00"),
            duration_seconds=None,
            distance_km=None,
            rpe=Decimal("7.0"),
        )
    )
    pool = _FakeWorkoutsPool(
        store,
        raise_on_body_query=_SqlStateError("sensitive row detail weight_kg=75.00"),
    )
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    headers = _auth_headers(es256_keypair, user_a)

    with (
        caplog.at_level(logging.ERROR, logger="api.routers.workouts"),
        TestClient(test_app) as client,
    ):
        resp = client.get(f"/v1/workouts/{sid}", headers=headers)

    assert resp.status_code == 500
    assert resp.json() == {
        "error": {
            "code": "internal_error",
            "message": "An unexpected internal error occurred.",
            "details": None,
        }
    }
    assert "75.00" not in resp.text
    logs = "\n".join(record.getMessage() for record in caplog.records)
    assert "53300" in logs
    assert "75.00" not in logs
    assert "sensitive row detail" not in logs


def test_previous_template_volume_across_detail_endpoints_ordering_null_cases_and_isolation(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    store = _FakeStore()
    user_a = uuid4()
    user_b = uuid4()
    template_a1 = uuid4()
    template_a2 = uuid4()
    template_b = uuid4()
    store.templates[template_a1] = user_a
    store.templates[template_a2] = user_a
    store.templates[template_b] = user_b

    pool = _FakeWorkoutsPool(store)
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    headers_a = _auth_headers(es256_keypair, user_a)
    headers_b = _auth_headers(es256_keypair, user_b)

    def _strength_set(reps: int, weight_kg: float | None) -> list[dict[str, Any]]:
        item: dict[str, Any] = {
            "exercise_id": str(BENCH_ID if weight_kg is not None else PULLUP_ID),
            "entry_order": 0,
            "set_number": 1,
            "reps": reps,
        }
        if weight_kg is not None:
            item["weight_kg"] = weight_kg
        return [item]

    t1 = datetime(2026, 12, 1, 10, 0, tzinfo=UTC)
    t2 = datetime(2026, 12, 5, 10, 0, tzinfo=UTC)
    t3 = datetime(2026, 12, 10, 10, 0, tzinfo=UTC)
    t4 = datetime(2026, 12, 12, 10, 0, tzinfo=UTC)
    t5 = datetime(2026, 12, 14, 10, 0, tzinfo=UTC)
    t_tie = datetime(2026, 12, 15, 10, 0, tzinfo=UTC)

    with TestClient(test_app) as client:
        # 1. User B creates an earlier session on User B's template; must stay isolated.
        b_sess = client.post(
            "/v1/workouts",
            headers=headers_b,
            json={
                "title": "User B Template Session",
                "template_id": str(template_b),
                "performed_at": t1.isoformat(),
                "sets": _strength_set(10, 200.0),
            },
        )
        assert b_sess.status_code == 201
        assert b_sess.json()["previous_template_volume_kg"] is None

        # 2. Session without template_id -> null without running the prev-session query.
        no_tmpl = client.post(
            "/v1/workouts",
            headers=headers_a,
            json={
                "title": "Freestyle",
                "performed_at": t2.isoformat(),
                "sets": _strength_set(10, 80.0),
            },
        )
        assert no_tmpl.status_code == 201
        assert no_tmpl.json()["previous_template_volume_kg"] is None
        assert pool.last_conn is not None
        assert not any(
            "WITH prev_session AS" in sql
            for sql, _params in pool.last_conn.cursor_statements
        )

        # User A passing User B's template_id drops template_id to None -> null.
        cross_user_tmpl = client.post(
            "/v1/workouts",
            headers=headers_a,
            json={
                "title": "Cross User Template Ignored",
                "template_id": str(template_b),
                "performed_at": t2.isoformat(),
                "sets": _strength_set(10, 80.0),
            },
        )
        assert cross_user_tmpl.status_code == 201
        assert cross_user_tmpl.json()["template_id"] is None
        assert cross_user_tmpl.json()["previous_template_volume_kg"] is None

        # Another template of User A must not interfere with template_a1.
        other_tmpl = client.post(
            "/v1/workouts",
            headers=headers_a,
            json={
                "title": "Other Template",
                "template_id": str(template_a2),
                "performed_at": t1.isoformat(),
                "sets": _strength_set(10, 120.0),
            },
        )
        assert other_tmpl.status_code == 201
        assert other_tmpl.json()["previous_template_volume_kg"] is None

        # 3. Out-of-order entry on template_a1:
        #    Create t3 first (volume 900.0) -> no earlier session yet -> null.
        s_t3 = client.post(
            "/v1/workouts",
            headers=headers_a,
            json={
                "title": "Template A1 Day 3",
                "template_id": str(template_a1),
                "performed_at": t3.isoformat(),
                "sets": _strength_set(10, 90.0),
            },
        )
        assert s_t3.status_code == 201
        s_t3_id = s_t3.json()["id"]
        assert s_t3.json()["previous_template_volume_kg"] is None

        #    Insert t1 later (backdated, volume 500.0) -> t1 gets null, t3 now sees 500.0.
        s_t1 = client.post(
            "/v1/workouts",
            headers=headers_a,
            json={
                "title": "Template A1 Day 1",
                "template_id": str(template_a1),
                "performed_at": t1.isoformat(),
                "sets": _strength_set(10, 50.0),
            },
        )
        assert s_t1.status_code == 201
        assert s_t1.json()["previous_template_volume_kg"] is None
        assert (
            client.get(f"/v1/workouts/{s_t3_id}", headers=headers_a).json()[
                "previous_template_volume_kg"
            ]
            == pytest.approx(500.0)
        )

        #    Insert t2 between t1 and t3 (volume 750.0) -> t2 sees t1 (500.0), t3 now sees t2 (750.0).
        s_t2 = client.post(
            "/v1/workouts",
            headers=headers_a,
            json={
                "title": "Template A1 Day 2",
                "template_id": str(template_a1),
                "performed_at": t2.isoformat(),
                "sets": _strength_set(10, 75.0),
            },
        )
        assert s_t2.status_code == 201
        s_t2_id = s_t2.json()["id"]
        assert s_t2.json()["previous_template_volume_kg"] == pytest.approx(500.0)
        assert (
            client.get(f"/v1/workouts/{s_t3_id}", headers=headers_a).json()[
                "previous_template_volume_kg"
            ]
            == pytest.approx(750.0)
        )

        #    Update t2's volume to 825.0 -> update response still sees t1 (500.0), t3 now sees 825.0.
        s_t2_updated = client.put(
            f"/v1/workouts/{s_t2_id}",
            headers=headers_a,
            json={
                "title": "Template A1 Day 2 Updated",
                "sets": _strength_set(11, 75.0),
            },
        )
        assert s_t2_updated.status_code == 200
        assert s_t2_updated.json()["previous_template_volume_kg"] == pytest.approx(
            500.0
        )
        assert (
            client.get(f"/v1/workouts/{s_t3_id}", headers=headers_a).json()[
                "previous_template_volume_kg"
            ]
            == pytest.approx(825.0)
        )

        #    Duplicate t3 to t4 -> duplicate response sees t3's volume (900.0).
        dup_t4 = client.post(
            f"/v1/workouts/{s_t3_id}/duplicate",
            headers=headers_a,
            json={"performed_at": t4.isoformat()},
        )
        assert dup_t4.status_code == 201
        assert dup_t4.json()["template_id"] == str(template_a1)
        assert dup_t4.json()["previous_template_volume_kg"] == pytest.approx(900.0)

        # 4. Latest earlier session exists with zero volume (bodyweight-only or cardio-only):
        #    Must return null rather than skipping back to an older non-zero session.
        s_bw = client.post(
            "/v1/workouts",
            headers=headers_a,
            json={
                "title": "Template A1 Bodyweight Only",
                "template_id": str(template_a1),
                "performed_at": (t4 + timedelta(hours=1)).isoformat(),
                "sets": _strength_set(12, None),
            },
        )
        assert s_bw.status_code == 201
        assert s_bw.json()["total_volume_kg"] == 0.0
        assert s_bw.json()["previous_template_volume_kg"] == pytest.approx(900.0)

        s_after_bw = client.post(
            "/v1/workouts",
            headers=headers_a,
            json={
                "title": "Template A1 After Bodyweight",
                "template_id": str(template_a1),
                "performed_at": t5.isoformat(),
                "sets": _strength_set(10, 95.0),
            },
        )
        assert s_after_bw.status_code == 201
        assert s_after_bw.json()["previous_template_volume_kg"] is None

        # Cardio-only latest earlier session also returns null for the next session.
        s_cardio = client.post(
            "/v1/workouts",
            headers=headers_a,
            json={
                "title": "Template A1 Cardio Only",
                "template_id": str(template_a1),
                "performed_at": (t5 + timedelta(hours=1)).isoformat(),
                "sets": [
                    {
                        "exercise_id": str(RUN_ID),
                        "entry_order": 0,
                        "set_number": 1,
                        "duration_seconds": 1200,
                        "distance_km": 4.0,
                    }
                ],
            },
        )
        assert s_cardio.status_code == 201
        assert s_cardio.json()["previous_template_volume_kg"] == pytest.approx(950.0)

        s_after_cardio = client.post(
            "/v1/workouts",
            headers=headers_a,
            json={
                "title": "Template A1 After Cardio",
                "template_id": str(template_a1),
                "performed_at": (t5 + timedelta(hours=2)).isoformat(),
                "sets": _strength_set(10, 100.0),
            },
        )
        assert s_after_cardio.status_code == 201
        assert s_after_cardio.json()["previous_template_volume_kg"] is None

        # 5. Deterministic tie-breaker when multiple sessions share identical performed_at.
        tied_ids_and_vols = [
            (
                UUID("00000000-0000-0000-0000-000000000001"),
                110.0,
                1100.0,
            ),
            (
                UUID("00000000-0000-0000-0000-000000000002"),
                120.0,
                1200.0,
            ),
            (
                UUID("00000000-0000-0000-0000-000000000003"),
                130.0,
                1300.0,
            ),
        ]
        # Insert in reverse id order to verify tie-breaker uses id, not insertion order.
        for sid, weight, _vol in reversed(tied_ids_and_vols):
            store.sessions[sid] = _StoredSession(
                id=sid,
                user_id=user_a,
                title=f"Tied {sid}",
                performed_at=t_tie,
                duration_seconds=1800,
                notes=None,
                template_id=template_a1,
                created_at=store.next_timestamp(),
                updated_at=store.next_timestamp(),
            )
            store.sets.append(
                _StoredSet(
                    id=uuid4(),
                    session_id=sid,
                    user_id=user_a,
                    exercise_id=BENCH_ID,
                    entry_order=0,
                    set_number=1,
                    modality="strength",
                    reps=10,
                    weight_kg=Decimal(str(weight)),
                    duration_seconds=None,
                    distance_km=None,
                    rpe=None,
                )
            )

        # ...0001 sees s_after_cardio (1000.0); ...0002 sees ...0001 (1100.0); ...0003 sees ...0002 (1200.0).
        assert (
            client.get(
                f"/v1/workouts/{tied_ids_and_vols[0][0]}", headers=headers_a
            ).json()["previous_template_volume_kg"]
            == pytest.approx(1000.0)
        )
        assert (
            client.get(
                f"/v1/workouts/{tied_ids_and_vols[1][0]}", headers=headers_a
            ).json()["previous_template_volume_kg"]
            == pytest.approx(1100.0)
        )
        assert (
            client.get(
                f"/v1/workouts/{tied_ids_and_vols[2][0]}", headers=headers_a
            ).json()["previous_template_volume_kg"]
            == pytest.approx(1200.0)
        )
