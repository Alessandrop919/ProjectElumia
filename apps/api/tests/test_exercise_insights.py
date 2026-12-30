from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta, timezone
from decimal import Decimal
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
from api.schemas.exercise_insights import (
    CardioInsights,
    ExerciseHistoryEntry,
    ExerciseHistoryResponse,
    ExerciseHistorySet,
    ExerciseInsightsExercise,
    ExerciseInsightsResponse,
    ExerciseRecordEvent,
    StrengthInsights,
)
from api.schemas.exercises import Equipment, Modality, MuscleGroup

BENCH_ID = UUID("11111111-1111-1111-1111-111111111101")
PULLUP_ID = UUID("11111111-1111-1111-1111-111111111102")
RUN_ID = UUID("11111111-1111-1111-1111-111111111103")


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
    }


@dataclass
class _FakeStore:
    exercises: dict[UUID, _StoredExercise] = field(default_factory=_default_exercises)
    sessions: dict[UUID, _StoredSession] = field(default_factory=dict)
    sets: list[_StoredSet] = field(default_factory=list)


class _FakeInsightsCursor:
    def __init__(self, conn: "_FakeInsightsConnection") -> None:
        self._conn = conn
        self._rows: list[tuple[Any, ...]] = []
        self._row: tuple[Any, ...] | None = None

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(self, *_exc: object) -> None:
        return None

    async def execute(self, query: str, params: tuple[Any, ...] = ()) -> None:
        assert self._conn.role_set, "SET LOCAL ROLE authenticated must execute first."
        self._conn.cursor_statements.append((query, params))
        normalized = " ".join(query.split()).upper()
        store = self._conn.store
        uid = self._conn.current_user_id
        assert uid is not None

        if (
            normalized.startswith(
                "SELECT ID, SLUG, NAME, MODALITY, MUSCLE_GROUP, EQUIPMENT, USER_ID FROM APP.EXERCISES"
            )
            and "WHERE ID = %S" in normalized
        ):
            (exercise_id,) = params
            ex = store.exercises.get(exercise_id)
            if ex is not None and (ex.user_id is None or ex.user_id == uid):
                self._row = (
                    ex.id,
                    ex.slug,
                    ex.name,
                    ex.modality,
                    ex.muscle_group,
                    ex.equipment,
                    ex.user_id,
                )
                self._rows = [self._row]
            else:
                self._row = None
                self._rows = []

        elif (
            "FROM APP.WORKOUT_SETS WS JOIN APP.WORKOUT_SESSIONS S" in normalized
            and "WHERE WS.EXERCISE_ID = %S AND WS.USER_ID = %S" in normalized
        ):
            exercise_id, user_id = params
            assert user_id == uid
            matched = [
                (ws, store.sessions[ws.session_id])
                for ws in store.sets
                if ws.exercise_id == exercise_id
                and ws.user_id == uid
                and store.sessions[ws.session_id].user_id == uid
            ]
            matched.sort(
                key=lambda pair: (
                    pair[1].performed_at,
                    pair[1].id,
                    pair[0].entry_order,
                    pair[0].set_number,
                    pair[0].id,
                )
            )
            self._rows = [
                (
                    ws.id,
                    ws.session_id,
                    sess.title,
                    sess.performed_at,
                    ws.entry_order,
                    ws.set_number,
                    ws.reps,
                    ws.weight_kg,
                    ws.duration_seconds,
                    ws.distance_km,
                    ws.rpe,
                )
                for ws, sess in matched
            ]
            self._row = self._rows[0] if self._rows else None

        elif (
            "FROM APP.WORKOUT_SESSIONS" in normalized
            and "WHERE ID = %S" in normalized
            and "FOR UPDATE" not in normalized
            and "FOR SHARE" not in normalized
        ):
            (sid,) = params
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
            self._rows = [
                (
                    ws.id,
                    ws.session_id,
                    ws.exercise_id,
                    store.exercises[ws.exercise_id].slug,
                    store.exercises[ws.exercise_id].name,
                    store.exercises[ws.exercise_id].muscle_group,
                    store.exercises[ws.exercise_id].equipment,
                    ws.modality,
                    ws.entry_order,
                    ws.set_number,
                    ws.reps,
                    ws.weight_kg,
                    ws.duration_seconds,
                    ws.distance_km,
                    ws.rpe,
                )
                for ws in matched_sets
            ]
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
                        ws.id,
                    )
                    if ws.modality == "strength":
                        weight = (
                            ws.weight_kg
                            if ws.weight_kg is not None and ws.weight_kg > 0
                            else None
                        )
                        return (
                            weight is None,
                            -(weight if weight is not None else Decimal(0)),
                            ws.reps is None,
                            -(ws.reps or 0),
                            *chrono,
                        )
                    dist = (
                        ws.distance_km
                        if ws.distance_km is not None and ws.distance_km > 0
                        else None
                    )
                    return (
                        dist is None,
                        -(dist if dist is not None else Decimal(0)),
                        ws.duration_seconds is None,
                        (ws.duration_seconds or 0)
                        if dist is not None
                        else -(ws.duration_seconds or 0),
                        *chrono,
                    )

                candidates.sort(key=_pr_sort_key)
                winners.append((ex_id, candidates[0].id))
            self._rows = winners
            self._row = self._rows[0] if self._rows else None

        elif normalized.startswith("SELECT WEIGHT_KG FROM APP.BODY_DATA"):
            (body_uid,) = params
            assert body_uid == uid
            self._row = None
            self._rows = []

        else:
            raise AssertionError(f"Unexpected SQL query in fake cursor: {query}")

    async def fetchone(self) -> tuple[Any, ...] | None:
        return self._row

    async def fetchall(self) -> list[tuple[Any, ...]]:
        return list(self._rows)


class _FakeInsightsConnection:
    def __init__(self, store: _FakeStore) -> None:
        self.store = store
        self.cursor_statements: list[tuple[str, tuple[Any, ...]]] = []
        self.current_user_id: UUID | None = None
        self.role_set = False

    @asynccontextmanager
    async def transaction(self) -> AsyncIterator[None]:
        yield

    async def execute(self, query: str, params: tuple[Any, ...] = ()) -> None:
        if "request.jwt.claim.sub" in query and len(params) >= 2:
            self.current_user_id = UUID(params[1])
        if "SET LOCAL ROLE authenticated" in query:
            self.role_set = True

    def cursor(self) -> _FakeInsightsCursor:
        return _FakeInsightsCursor(self)


class _FakeInsightsPool:
    def __init__(self, store: _FakeStore | None = None) -> None:
        self.store = store if store is not None else _FakeStore()
        self.checkout_count = 0
        self.last_conn: _FakeInsightsConnection | None = None

    @asynccontextmanager
    async def connection(self) -> AsyncIterator[_FakeInsightsConnection]:
        self.checkout_count += 1
        conn = _FakeInsightsConnection(self.store)
        self.last_conn = conn
        yield conn


def _make_jwks_client(
    transport: httpx.MockTransport,
    fake_clock: FakeClock,
) -> JWKSClient:
    return JWKSClient(
        jwks_url=TEST_JWKS_URL,
        issuer=TEST_JWT_ISSUER,
        audience=TEST_JWT_AUDIENCE,
        transport=transport,
        clock=fake_clock,
    )


def _build_test_app(
    *,
    jwks_client: JWKSClient,
    db_pool: _FakeInsightsPool,
) -> FastAPI:
    test_app = create_app(cors_origins=[])
    test_app.state.jwks_client = jwks_client
    test_app.state.db_pool = db_pool
    return test_app


def _auth_headers(keypair: ES256KeyPair, user_id: UUID) -> dict[str, str]:
    token = make_es256_token(keypair, sub=str(user_id))
    return {"Authorization": f"Bearer {token}"}


def _add_session(
    store: _FakeStore,
    *,
    user_id: UUID,
    title: str,
    performed_at: datetime,
    session_id: UUID | None = None,
) -> _StoredSession:
    sid = session_id or uuid4()
    sess = _StoredSession(
        id=sid,
        user_id=user_id,
        title=title,
        performed_at=performed_at,
        duration_seconds=1800,
        notes=None,
        template_id=None,
        created_at=performed_at,
        updated_at=performed_at,
    )
    store.sessions[sid] = sess
    return sess


def _add_set(
    store: _FakeStore,
    *,
    session: _StoredSession,
    exercise_id: UUID,
    modality: Modality,
    entry_order: int = 0,
    set_number: int = 1,
    reps: int | None = None,
    weight_kg: Decimal | None = None,
    duration_seconds: int | None = None,
    distance_km: Decimal | None = None,
    rpe: Decimal | None = None,
    set_id: UUID | None = None,
) -> _StoredSet:
    ws = _StoredSet(
        id=set_id or uuid4(),
        session_id=session.id,
        user_id=session.user_id,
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
    store.sets.append(ws)
    return ws


def test_exercise_insights_requires_auth_before_db_checkout(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    pool = _FakeInsightsPool()
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    token_headers = _auth_headers(es256_keypair, uuid4())

    with TestClient(test_app) as client:
        missing = client.get(f"/v1/exercises/{BENCH_ID}/insights")
        assert missing.status_code == 401
        assert missing.json()["error"]["code"] == "unauthorized"

        bad = client.get(
            f"/v1/exercises/{BENCH_ID}/insights",
            headers={"Authorization": f"{token_headers['Authorization']}tamper"},
        )
        assert bad.status_code == 401
        assert bad.json()["error"]["code"] == "unauthorized"

    assert pool.checkout_count == 0


def test_exercise_insights_malformed_uuid_returns_422_before_db_query(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    pool = _FakeInsightsPool()
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )

    with TestClient(test_app) as client:
        resp = client.get(
            "/v1/exercises/not-a-uuid/insights",
            headers=_auth_headers(es256_keypair, uuid4()),
        )

    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "validation_error"
    assert pool.last_conn is None or pool.last_conn.cursor_statements == []


def test_exercise_insights_openapi_and_extra_forbid() -> None:
    schema = app.openapi()
    path_item = schema["paths"]["/v1/exercises/{exercise_id}/insights"]["get"]
    assert path_item["operationId"] == "getExerciseInsights"
    assert path_item["tags"] == ["exercises"]
    assert (
        path_item["responses"]["404"]["content"]["application/json"]["schema"]["$ref"]
        == "#/components/schemas/ErrorResponse"
    )
    route_paths = list(schema["paths"].keys())
    assert route_paths.index("/v1/exercises/{exercise_id}/insights") > route_paths.index(
        "/v1/exercises/{exercise_id}"
    )

    sample_set = {
        "set_id": str(uuid4()),
        "entry_order": 0,
        "set_number": 1,
        "reps": 5,
        "weight_kg": 100.0,
        "duration_seconds": None,
        "distance_km": None,
        "rpe": 8.5,
        "is_best": True,
    }
    sample_exercise = {
        "id": str(BENCH_ID),
        "slug": "barbell-bench-press",
        "name": "Barbell Bench Press",
        "modality": "strength",
        "muscle_group": "chest",
        "equipment": "barbell",
        "is_custom": False,
    }
    sample_event = {
        "session_id": str(uuid4()),
        "session_title": "Push",
        "performed_at": "2026-12-10T10:00:00Z",
        "record_set": sample_set,
    }
    for model_cls, payload in (
        (ExerciseInsightsExercise, sample_exercise),
        (
            StrengthInsights,
            {"heaviest_weight_kg": 100.0, "max_reps": 8, "best_e1rm_kg": 116.67},
        ),
        (
            CardioInsights,
            {
                "longest_distance_km": 5.0,
                "longest_duration_seconds": 1500,
                "best_pace_seconds_per_km": 300.0,
            },
        ),
        (ExerciseHistorySet, sample_set),
        (ExerciseRecordEvent, sample_event),
        (
            ExerciseInsightsResponse,
            {
                "exercise": sample_exercise,
                "session_count": 1,
                "first_performed_at": "2026-12-10T10:00:00Z",
                "last_performed_at": "2026-12-10T10:00:00Z",
                "strength": {
                    "heaviest_weight_kg": 100.0,
                    "max_reps": 8,
                    "best_e1rm_kg": 116.67,
                },
                "cardio": None,
                "record_events": [sample_event],
            },
        ),
    ):
        with pytest.raises(Exception, match="extra_forbidden"):
            model_cls.model_validate({**payload, "unexpected_field": 1})


def test_exercise_insights_empty_missing_and_other_users_custom_exercise(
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
    custom_b = _StoredExercise(
        id=uuid4(),
        user_id=user_b,
        slug=None,
        name="User B Cable Fly",
        modality="strength",
        muscle_group="chest",
        equipment="cable",
    )
    store.exercises[custom_b.id] = custom_b

    pool = _FakeInsightsPool(store)
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )

    with TestClient(test_app) as client:
        headers_a = _auth_headers(es256_keypair, user_a)
        headers_b = _auth_headers(es256_keypair, user_b)

        empty_strength = client.get(
            f"/v1/exercises/{BENCH_ID}/insights", headers=headers_a
        )
        assert empty_strength.status_code == 200
        assert empty_strength.json() == {
            "exercise": {
                "id": str(BENCH_ID),
                "slug": "barbell-bench-press",
                "name": "Barbell Bench Press",
                "modality": "strength",
                "muscle_group": "chest",
                "equipment": "barbell",
                "is_custom": False,
            },
            "session_count": 0,
            "first_performed_at": None,
            "last_performed_at": None,
            "strength": {
                "heaviest_weight_kg": None,
                "max_reps": None,
                "best_e1rm_kg": None,
            },
            "cardio": None,
            "record_events": [],
        }

        empty_cardio = client.get(
            f"/v1/exercises/{RUN_ID}/insights", headers=headers_a
        )
        assert empty_cardio.status_code == 200
        assert empty_cardio.json()["strength"] is None
        assert empty_cardio.json()["cardio"] == {
            "longest_distance_km": None,
            "longest_duration_seconds": None,
            "best_pace_seconds_per_km": None,
        }
        assert empty_cardio.json()["session_count"] == 0

        unknown = client.get(
            f"/v1/exercises/{uuid4()}/insights", headers=headers_a
        )
        assert unknown.status_code == 404
        assert unknown.json()["error"]["code"] == "not_found"

        other_custom = client.get(
            f"/v1/exercises/{custom_b.id}/insights", headers=headers_a
        )
        assert other_custom.status_code == 404
        assert other_custom.json()["error"]["code"] == "not_found"

        own_custom = client.get(
            f"/v1/exercises/{custom_b.id}/insights", headers=headers_b
        )
        assert own_custom.status_code == 200
        assert own_custom.json()["exercise"]["is_custom"] is True


def test_exercise_insights_strength_e1rm_boundaries_and_bodyweight_only(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    store = _FakeStore()
    user_id = uuid4()
    t0 = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)

    # Bench Press: test reps=1, reps=12, reps=13, weight=0, and half-up rounding.
    s1 = _add_session(store, user_id=user_id, title="Heavy Day", performed_at=t0)
    _add_set(
        store,
        session=s1,
        exercise_id=BENCH_ID,
        modality="strength",
        set_number=1,
        reps=1,
        weight_kg=Decimal("100.00"),
    )
    _add_set(
        store,
        session=s1,
        exercise_id=BENCH_ID,
        modality="strength",
        set_number=2,
        reps=13,
        weight_kg=Decimal("99.00"),  # 99*(1+13/30)=141.90 if wrongly included
    )
    _add_set(
        store,
        session=s1,
        exercise_id=BENCH_ID,
        modality="strength",
        set_number=3,
        reps=20,
        weight_kg=Decimal("0.00"),
    )

    s2 = _add_session(
        store,
        user_id=user_id,
        title="Rep Max Day",
        performed_at=t0 + timedelta(days=3),
    )
    _add_set(
        store,
        session=s2,
        exercise_id=BENCH_ID,
        modality="strength",
        set_number=1,
        reps=12,
        weight_kg=Decimal("80.25"),  # 80.25 * 1.4 = 112.35
    )

    # Pull-Up: bodyweight only (None and 0 weights).
    _add_set(
        store,
        session=s1,
        exercise_id=PULLUP_ID,
        modality="strength",
        entry_order=1,
        set_number=1,
        reps=8,
        weight_kg=None,
    )
    _add_set(
        store,
        session=s2,
        exercise_id=PULLUP_ID,
        modality="strength",
        entry_order=1,
        set_number=1,
        reps=15,
        weight_kg=Decimal(0),
    )

    pool = _FakeInsightsPool(store)
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )

    with TestClient(test_app) as client:
        headers = _auth_headers(es256_keypair, user_id)

        bench_resp = client.get(
            f"/v1/exercises/{BENCH_ID}/insights", headers=headers
        )
        assert bench_resp.status_code == 200
        bench = bench_resp.json()
        assert bench["session_count"] == 2
        assert bench["strength"] == {
            "heaviest_weight_kg": 100.0,
            "max_reps": 20,
            "best_e1rm_kg": 112.35,
        }

        pullup_resp = client.get(
            f"/v1/exercises/{PULLUP_ID}/insights", headers=headers
        )
        assert pullup_resp.status_code == 200
        assert pullup_resp.json()["strength"] == {
            "heaviest_weight_kg": None,
            "max_reps": 15,
            "best_e1rm_kg": None,
        }

        # Verify reps=1 equals weight (100.0, not 103.33) and reps=13 produces None.
        store.sets = [
            ws
            for ws in store.sets
            if ws.session_id == s1.id and ws.exercise_id == BENCH_ID
        ]
        one_rep_resp = client.get(
            f"/v1/exercises/{BENCH_ID}/insights", headers=headers
        )
        assert one_rep_resp.status_code == 200
        assert one_rep_resp.json()["strength"]["best_e1rm_kg"] == 100.0

        # Keep only reps=13 and weight=0 sets -> best_e1rm_kg must be None.
        store.sets = [ws for ws in store.sets if ws.reps != 1]
        ineligible_resp = client.get(
            f"/v1/exercises/{BENCH_ID}/insights", headers=headers
        )
        assert ineligible_resp.status_code == 200
        assert ineligible_resp.json()["strength"] == {
            "heaviest_weight_kg": 99.0,
            "max_reps": 20,
            "best_e1rm_kg": None,
        }

        # Half-up rounding check: 100.05 * (1 + 5/30) = 116.725 -> 116.73.
        store.sets.append(
            _StoredSet(
                id=uuid4(),
                session_id=s1.id,
                user_id=user_id,
                exercise_id=BENCH_ID,
                entry_order=0,
                set_number=4,
                modality="strength",
                reps=5,
                weight_kg=Decimal("100.05"),
                duration_seconds=None,
                distance_km=None,
                rpe=None,
            )
        )
        half_up_resp = client.get(
            f"/v1/exercises/{BENCH_ID}/insights", headers=headers
        )
        assert half_up_resp.json()["strength"]["best_e1rm_kg"] == 116.73


def test_exercise_insights_cardio_variants_and_record_events(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    store = _FakeStore()
    user_id = uuid4()
    t0 = datetime(2026, 12, 1, 7, 0, tzinfo=UTC)

    # 1) Duration only (no distance) + zero-distance set (treated as None).
    s1 = _add_session(store, user_id=user_id, title="Treadmill Time", performed_at=t0)
    s1_set = _add_set(
        store,
        session=s1,
        exercise_id=RUN_ID,
        modality="cardio",
        duration_seconds=1200,
        distance_km=None,
    )
    s1_zero = _add_session(
        store,
        user_id=user_id,
        title="Zero Distance Time",
        performed_at=t0 + timedelta(days=1),
    )
    _add_set(
        store,
        session=s1_zero,
        exercise_id=RUN_ID,
        modality="cardio",
        duration_seconds=900,
        distance_km=Decimal("0.000"),
    )

    pool = _FakeInsightsPool(store)
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    headers = _auth_headers(es256_keypair, user_id)

    with TestClient(test_app) as client:
        duration_only = client.get(
            f"/v1/exercises/{RUN_ID}/insights", headers=headers
        )
        assert duration_only.status_code == 200
        assert duration_only.json()["cardio"] == {
            "longest_distance_km": None,
            "longest_duration_seconds": 1200,
            "best_pace_seconds_per_km": None,
        }
        assert [e["record_set"]["set_id"] for e in duration_only.json()["record_events"]] == [
            str(s1_set.id)
        ]

        # 2) Distance only (duration_seconds is None).
        s2 = _add_session(
            store,
            user_id=user_id,
            title="Track Distance",
            performed_at=t0 + timedelta(days=2),
        )
        s2_set = _add_set(
            store,
            session=s2,
            exercise_id=RUN_ID,
            modality="cardio",
            duration_seconds=None,
            distance_km=Decimal("4.000"),
        )
        dist_only = client.get(
            f"/v1/exercises/{RUN_ID}/insights", headers=headers
        )
        assert dist_only.status_code == 200
        assert dist_only.json()["cardio"] == {
            "longest_distance_km": 4.0,
            "longest_duration_seconds": 1200,
            "best_pace_seconds_per_km": None,
        }
        assert [e["record_set"]["set_id"] for e in dist_only.json()["record_events"]] == [
            str(s1_set.id),
            str(s2_set.id),
        ]

        # 3) Equal-distance duration tie-breaking (faster wins, slower does not),
        #    pace rounding (1001 / 4 = 250.25 -> 250.3), and longer distance win.
        s2b = _add_session(
            store,
            user_id=user_id,
            title="Moderate 4K",
            performed_at=t0 + timedelta(days=3),
        )
        s2b_set = _add_set(
            store,
            session=s2b,
            exercise_id=RUN_ID,
            modality="cardio",
            duration_seconds=1500,
            distance_km=Decimal("4.000"),
        )
        s3 = _add_session(
            store,
            user_id=user_id,
            title="Fast 4K",
            performed_at=t0 + timedelta(days=4),
        )
        s3_set = _add_set(
            store,
            session=s3,
            exercise_id=RUN_ID,
            modality="cardio",
            duration_seconds=1001,
            distance_km=Decimal("4.000"),
        )
        s3_slower = _add_session(
            store,
            user_id=user_id,
            title="Slower 4K",
            performed_at=t0 + timedelta(days=5),
        )
        _add_set(
            store,
            session=s3_slower,
            exercise_id=RUN_ID,
            modality="cardio",
            duration_seconds=1200,
            distance_km=Decimal("4.000"),
        )
        s4 = _add_session(
            store,
            user_id=user_id,
            title="Easy 6K",
            performed_at=t0 + timedelta(days=6),
        )
        s4_set = _add_set(
            store,
            session=s4,
            exercise_id=RUN_ID,
            modality="cardio",
            duration_seconds=2100,
            distance_km=Decimal("6.000"),
        )
        both = client.get(f"/v1/exercises/{RUN_ID}/insights", headers=headers)
        assert both.status_code == 200
        data = both.json()
        assert data["session_count"] == 7
        assert data["cardio"] == {
            "longest_distance_km": 6.0,
            "longest_duration_seconds": 2100,
            "best_pace_seconds_per_km": 250.3,
        }
        assert [e["record_set"]["set_id"] for e in data["record_events"]] == [
            str(s1_set.id),
            str(s2_set.id),
            str(s2b_set.id),
            str(s3_set.id),
            str(s4_set.id),
        ]


def test_exercise_insights_record_events_ties_interleaved_entry_order_and_get_workout_pr(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    store = _FakeStore()
    user_id = uuid4()
    other_user = uuid4()
    t0 = datetime(2026, 12, 1, 10, 0, tzinfo=UTC)

    # Another user's heavier set must never affect this user's insights.
    other_sess = _add_session(
        store, user_id=other_user, title="Other User", performed_at=t0
    )
    _add_set(
        store,
        session=other_sess,
        exercise_id=BENCH_ID,
        modality="strength",
        reps=1,
        weight_kg=Decimal("200.00"),
    )

    # Session 1 (Jan 1): zero weight set and 85x5 -> best is 85x5 (event 1).
    s1 = _add_session(store, user_id=user_id, title="Session 1", performed_at=t0)
    _add_set(
        store,
        session=s1,
        exercise_id=BENCH_ID,
        modality="strength",
        entry_order=0,
        set_number=1,
        reps=25,
        weight_kg=Decimal(0),
    )
    s1_best = _add_set(
        store,
        session=s1,
        exercise_id=BENCH_ID,
        modality="strength",
        entry_order=0,
        set_number=2,
        reps=5,
        weight_kg=Decimal("85.00"),
        rpe=Decimal("8.0"),
    )

    # Session 2 (Jan 8): equal repeat 85x5 + 85x4 -> NOT a record event.
    s2 = _add_session(
        store,
        user_id=user_id,
        title="Session 2",
        performed_at=t0 + timedelta(days=7),
    )
    _add_set(
        store,
        session=s2,
        exercise_id=BENCH_ID,
        modality="strength",
        entry_order=0,
        set_number=1,
        reps=5,
        weight_kg=Decimal("85.00"),
    )
    _add_set(
        store,
        session=s2,
        exercise_id=BENCH_ID,
        modality="strength",
        entry_order=0,
        set_number=2,
        reps=4,
        weight_kg=Decimal("85.00"),
    )

    # Sessions 3 & 4 share performed_at (Jan 15). Session 3 has smaller UUID,
    # entry_order=1; Session 4 has larger UUID, entry_order=0, same 90x3.
    # Walk visits Session 3 then Session 4; Session 4 beats Session 3 on entry_order!
    shared_time = t0 + timedelta(days=14)
    s3_id = UUID("00000000-0000-0000-0000-000000000001")
    s4_id = UUID("00000000-0000-0000-0000-000000000002")
    s3 = _add_session(
        store,
        user_id=user_id,
        title="Session 3 Later Block",
        performed_at=shared_time,
        session_id=s3_id,
    )
    s3_best = _add_set(
        store,
        session=s3,
        exercise_id=BENCH_ID,
        modality="strength",
        entry_order=1,
        set_number=1,
        reps=3,
        weight_kg=Decimal("90.00"),
    )
    s4 = _add_session(
        store,
        user_id=user_id,
        title="Session 4 Earlier Block",
        performed_at=shared_time,
        session_id=s4_id,
    )
    s4_best = _add_set(
        store,
        session=s4,
        exercise_id=BENCH_ID,
        modality="strength",
        entry_order=0,
        set_number=1,
        reps=3,
        weight_kg=Decimal("90.00"),
        rpe=Decimal("9.5"),
    )
    # Also add a second block of Bench Press inside s4 with worse weight so
    # multiple blocks in one session count as one session.
    _add_set(
        store,
        session=s4,
        exercise_id=BENCH_ID,
        modality="strength",
        entry_order=2,
        set_number=1,
        reps=8,
        weight_kg=Decimal("70.00"),
    )

    pool = _FakeInsightsPool(store)
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )

    with TestClient(test_app) as client:
        headers = _auth_headers(es256_keypair, user_id)
        insights_resp = client.get(
            f"/v1/exercises/{BENCH_ID}/insights", headers=headers
        )
        assert insights_resp.status_code == 200
        insights = insights_resp.json()

        assert insights["session_count"] == 4
        assert insights["first_performed_at"] == s1.performed_at.isoformat().replace(
            "+00:00", "Z"
        )
        assert insights["last_performed_at"] == shared_time.isoformat().replace(
            "+00:00", "Z"
        )

        events = insights["record_events"]
        assert [e["session_id"] for e in events] == [
            str(s1.id),
            str(s3.id),
            str(s4.id),
        ]
        assert [e["record_set"]["set_id"] for e in events] == [
            str(s1_best.id),
            str(s3_best.id),
            str(s4_best.id),
        ]
        assert all(e["record_set"]["is_best"] is True for e in events)
        assert events[-1]["record_set"]["rpe"] == 9.5

        workout_resp = client.get(f"/v1/workouts/{s4.id}", headers=headers)
        assert workout_resp.status_code == 200
        pr_sets = [s for s in workout_resp.json()["sets"] if s["is_pr"]]
        assert len(pr_sets) == 1
        assert pr_sets[0]["id"] == events[-1]["record_set"]["set_id"]


def test_exercise_history_auth_validation_openapi_and_extra_forbid(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    pool = _FakeInsightsPool()
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    headers = _auth_headers(es256_keypair, uuid4())

    with TestClient(test_app) as client:
        missing = client.get(f"/v1/exercises/{BENCH_ID}/history")
        assert missing.status_code == 401
        assert missing.json()["error"]["code"] == "unauthorized"

        bad = client.get(
            f"/v1/exercises/{BENCH_ID}/history",
            headers={"Authorization": f"{headers['Authorization']}tamper"},
        )
        assert bad.status_code == 401
        assert bad.json()["error"]["code"] == "unauthorized"
        assert pool.checkout_count == 0

        for path in (
            "/v1/exercises/not-a-uuid/history",
            f"/v1/exercises/{BENCH_ID}/history?limit=0",
            f"/v1/exercises/{BENCH_ID}/history?limit=101",
            f"/v1/exercises/{BENCH_ID}/history?offset=-1",
            f"/v1/exercises/{BENCH_ID}/history?offset=9223372036854775808",
            f"/v1/exercises/{BENCH_ID}/history?until=2026-12-10T10:00:00",
            f"/v1/exercises/{BENCH_ID}/history?until=2026-12-10",
            f"/v1/exercises/{BENCH_ID}/history?until=not-a-datetime",
            f"/v1/exercises/{BENCH_ID}/history?until=",
        ):
            resp = client.get(path, headers=headers)
            assert resp.status_code == 422, path
            assert resp.json()["error"]["code"] == "validation_error"

    assert pool.last_conn is None or pool.last_conn.cursor_statements == []

    schema = app.openapi()
    path_item = schema["paths"]["/v1/exercises/{exercise_id}/history"]["get"]
    assert path_item["operationId"] == "listExerciseHistory"
    assert path_item["tags"] == ["exercises"]
    params = {param["name"]: param for param in path_item["parameters"]}
    assert params["until"]["in"] == "query"
    assert params["until"]["required"] is False
    assert params["until"]["schema"]["anyOf"] == [
        {"type": "string", "format": "date-time"},
        {"type": "null"},
    ]
    assert (
        path_item["responses"]["404"]["content"]["application/json"]["schema"]["$ref"]
        == "#/components/schemas/ErrorResponse"
    )
    route_paths = list(schema["paths"].keys())
    assert route_paths.index("/v1/exercises/{exercise_id}/history") > route_paths.index(
        "/v1/exercises/{exercise_id}"
    )

    sample_entry = {
        "session_id": str(uuid4()),
        "session_title": "Push",
        "performed_at": "2026-12-10T10:00:00Z",
        "is_record_event": True,
        "sets": [
            {
                "set_id": str(uuid4()),
                "entry_order": 0,
                "set_number": 1,
                "reps": 5,
                "weight_kg": 100.0,
                "duration_seconds": None,
                "distance_km": None,
                "rpe": 8.5,
                "is_best": True,
            }
        ],
    }
    for model_cls, payload in (
        (ExerciseHistoryEntry, sample_entry),
        (
            ExerciseHistoryResponse,
            {
                "items": [sample_entry],
                "total": 1,
                "limit": 20,
                "offset": 0,
                "has_more": False,
            },
        ),
    ):
        with pytest.raises(Exception, match="extra_forbidden"):
            model_cls.model_validate({**payload, "unexpected_field": 1})


def test_exercise_history_empty_missing_and_other_users_custom_exercise(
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
    custom_b = _StoredExercise(
        id=uuid4(),
        user_id=user_b,
        slug=None,
        name="User B Cable Fly",
        modality="strength",
        muscle_group="chest",
        equipment="cable",
    )
    store.exercises[custom_b.id] = custom_b

    pool = _FakeInsightsPool(store)
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )

    with TestClient(test_app) as client:
        headers_a = _auth_headers(es256_keypair, user_a)
        headers_b = _auth_headers(es256_keypair, user_b)

        empty_resp = client.get(f"/v1/exercises/{BENCH_ID}/history", headers=headers_a)
        assert empty_resp.status_code == 200
        assert empty_resp.json() == {
            "items": [],
            "total": 0,
            "limit": 20,
            "offset": 0,
            "has_more": False,
        }

        unknown = client.get(f"/v1/exercises/{uuid4()}/history", headers=headers_a)
        assert unknown.status_code == 404
        assert unknown.json()["error"]["code"] == "not_found"

        other_custom = client.get(
            f"/v1/exercises/{custom_b.id}/history", headers=headers_a
        )
        assert other_custom.status_code == 404
        assert other_custom.json()["error"]["code"] == "not_found"

        own_custom = client.get(
            f"/v1/exercises/{custom_b.id}/history", headers=headers_b
        )
        assert own_custom.status_code == 200
        assert own_custom.json()["total"] == 0


def test_exercise_history_ordering_pagination_blocks_best_set_and_record_events(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    store = _FakeStore()
    user_id = uuid4()
    other_user = uuid4()
    t0 = datetime(2026, 12, 1, 10, 0, tzinfo=UTC)

    other_sess = _add_session(
        store, user_id=other_user, title="Other User", performed_at=t0
    )
    _add_set(
        store,
        session=other_sess,
        exercise_id=BENCH_ID,
        modality="strength",
        reps=1,
        weight_kg=Decimal("220.00"),
    )

    s1 = _add_session(store, user_id=user_id, title="Session 1", performed_at=t0)
    _add_set(
        store,
        session=s1,
        exercise_id=BENCH_ID,
        modality="strength",
        entry_order=0,
        set_number=1,
        reps=20,
        weight_kg=Decimal(0),
    )
    s1_best = _add_set(
        store,
        session=s1,
        exercise_id=BENCH_ID,
        modality="strength",
        entry_order=0,
        set_number=2,
        reps=5,
        weight_kg=Decimal("85.00"),
    )

    s2 = _add_session(
        store,
        user_id=user_id,
        title="Session 2 Equal",
        performed_at=t0 + timedelta(days=7),
    )
    s2_best = _add_set(
        store,
        session=s2,
        exercise_id=BENCH_ID,
        modality="strength",
        entry_order=0,
        set_number=1,
        reps=5,
        weight_kg=Decimal("85.00"),
    )
    _add_set(
        store,
        session=s2,
        exercise_id=BENCH_ID,
        modality="strength",
        entry_order=0,
        set_number=2,
        reps=4,
        weight_kg=Decimal("85.00"),
    )

    shared_time = t0 + timedelta(days=14)
    s3_id = UUID("00000000-0000-0000-0000-000000000001")
    s4_id = UUID("00000000-0000-0000-0000-000000000002")
    s3 = _add_session(
        store,
        user_id=user_id,
        title="Session 3 Tie Older ID",
        performed_at=shared_time,
        session_id=s3_id,
    )
    s3_best = _add_set(
        store,
        session=s3,
        exercise_id=BENCH_ID,
        modality="strength",
        entry_order=1,
        set_number=1,
        reps=3,
        weight_kg=Decimal("90.00"),
    )

    # Session 4 repeats Bench Press in entry_order=0 and entry_order=2.
    s4 = _add_session(
        store,
        user_id=user_id,
        title="Session 4 Two Blocks",
        performed_at=shared_time,
        session_id=s4_id,
    )
    s4_b0_s1 = _add_set(
        store,
        session=s4,
        exercise_id=BENCH_ID,
        modality="strength",
        entry_order=0,
        set_number=1,
        reps=5,
        weight_kg=Decimal("80.00"),
    )
    s4_b0_s2 = _add_set(
        store,
        session=s4,
        exercise_id=BENCH_ID,
        modality="strength",
        entry_order=0,
        set_number=2,
        reps=3,
        weight_kg=Decimal("90.00"),
        rpe=Decimal("9.5"),
    )
    s4_b2_s1 = _add_set(
        store,
        session=s4,
        exercise_id=BENCH_ID,
        modality="strength",
        entry_order=2,
        set_number=1,
        reps=8,
        weight_kg=Decimal("70.00"),
    )

    pool = _FakeInsightsPool(store)
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )

    with TestClient(test_app) as client:
        headers = _auth_headers(es256_keypair, user_id)

        full_resp = client.get(f"/v1/exercises/{BENCH_ID}/history", headers=headers)
        assert full_resp.status_code == 200
        full = full_resp.json()
        assert full["total"] == 4
        assert full["limit"] == 20
        assert full["offset"] == 0
        assert full["has_more"] is False
        assert [item["session_id"] for item in full["items"]] == [
            str(s4.id),
            str(s3.id),
            str(s2.id),
            str(s1.id),
        ]

        # Exactly one is_best set per entry; multi-block session lists all sets in order.
        for item in full["items"]:
            assert sum(1 for s in item["sets"] if s["is_best"]) == 1

        s4_entry = full["items"][0]
        assert [(s["entry_order"], s["set_number"]) for s in s4_entry["sets"]] == [
            (0, 1),
            (0, 2),
            (2, 1),
        ]
        assert [s["set_id"] for s in s4_entry["sets"]] == [
            str(s4_b0_s1.id),
            str(s4_b0_s2.id),
            str(s4_b2_s1.id),
        ]
        assert [s["set_id"] for s in s4_entry["sets"] if s["is_best"]] == [
            str(s4_b0_s2.id)
        ]
        assert [s["set_id"] for s in full["items"][1]["sets"] if s["is_best"]] == [
            str(s3_best.id)
        ]
        assert [s["set_id"] for s in full["items"][2]["sets"] if s["is_best"]] == [
            str(s2_best.id)
        ]
        assert [s["set_id"] for s in full["items"][3]["sets"] if s["is_best"]] == [
            str(s1_best.id)
        ]

        # is_record_event matches getExerciseInsights record_events exactly.
        insights = client.get(
            f"/v1/exercises/{BENCH_ID}/insights", headers=headers
        ).json()
        assert [
            item["session_id"]
            for item in reversed(full["items"])
            if item["is_record_event"]
        ] == [event["session_id"] for event in insights["record_events"]]
        assert [item["is_record_event"] for item in full["items"]] == [
            True,
            True,
            False,
            True,
        ]

        # Pagination: first page, exact last page, and past-end offsets.
        p1 = client.get(
            f"/v1/exercises/{BENCH_ID}/history?limit=2&offset=0", headers=headers
        ).json()
        assert p1["total"] == 4
        assert p1["limit"] == 2
        assert p1["offset"] == 0
        assert p1["has_more"] is True
        assert [item["session_id"] for item in p1["items"]] == [str(s4.id), str(s3.id)]

        p2 = client.get(
            f"/v1/exercises/{BENCH_ID}/history?limit=2&offset=2", headers=headers
        ).json()
        assert p2["total"] == 4
        assert p2["limit"] == 2
        assert p2["offset"] == 2
        assert p2["has_more"] is False
        assert [item["session_id"] for item in p2["items"]] == [str(s2.id), str(s1.id)]

        past_end = client.get(
            f"/v1/exercises/{BENCH_ID}/history?limit=2&offset=4", headers=headers
        ).json()
        assert past_end == {
            "items": [],
            "total": 4,
            "limit": 2,
            "offset": 4,
            "has_more": False,
        }

        max_offset = client.get(
            f"/v1/exercises/{BENCH_ID}/history?limit=20&offset=9223372036854775807",
            headers=headers,
        ).json()
        assert max_offset == {
            "items": [],
            "total": 4,
            "limit": 20,
            "offset": 9223372036854775807,
            "has_more": False,
        }


def test_exercise_history_cardio_sets_and_record_events(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    store = _FakeStore()
    user_id = uuid4()
    t0 = datetime(2026, 12, 1, 7, 0, tzinfo=UTC)

    s1 = _add_session(store, user_id=user_id, title="5K Run", performed_at=t0)
    s1_best = _add_set(
        store,
        session=s1,
        exercise_id=RUN_ID,
        modality="cardio",
        set_number=1,
        duration_seconds=1500,
        distance_km=Decimal("5.000"),
    )
    _add_set(
        store,
        session=s1,
        exercise_id=RUN_ID,
        modality="cardio",
        set_number=2,
        duration_seconds=1600,
        distance_km=Decimal("5.000"),
    )

    s2 = _add_session(
        store,
        user_id=user_id,
        title="Slower 5K",
        performed_at=t0 + timedelta(days=2),
    )
    _add_set(
        store,
        session=s2,
        exercise_id=RUN_ID,
        modality="cardio",
        set_number=1,
        duration_seconds=1650,
        distance_km=Decimal("5.000"),
    )

    pool = _FakeInsightsPool(store)
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )

    with TestClient(test_app) as client:
        headers = _auth_headers(es256_keypair, user_id)
        hist = client.get(f"/v1/exercises/{RUN_ID}/history", headers=headers).json()
        insights = client.get(
            f"/v1/exercises/{RUN_ID}/insights", headers=headers
        ).json()

        assert hist["total"] == 2
        assert [item["session_id"] for item in hist["items"]] == [str(s2.id), str(s1.id)]
        assert [item["is_record_event"] for item in hist["items"]] == [False, True]
        assert [
            item["session_id"]
            for item in reversed(hist["items"])
            if item["is_record_event"]
        ] == [event["session_id"] for event in insights["record_events"]]
        assert [s["set_id"] for s in hist["items"][1]["sets"] if s["is_best"]] == [
            str(s1_best.id)
        ]


def test_exercise_history_until_filtering_boundaries_and_pagination(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    store = _FakeStore()
    user_id = uuid4()
    other_user = uuid4()
    custom_other = _StoredExercise(
        id=uuid4(),
        user_id=other_user,
        slug=None,
        name="Other Custom Press",
        modality="strength",
        muscle_group="chest",
        equipment="dumbbell",
    )
    store.exercises[custom_other.id] = custom_other

    t1 = datetime(2026, 12, 1, 10, 0, 0, tzinfo=UTC)
    t2 = t1 + timedelta(days=3)
    t3 = t1 + timedelta(days=6)
    t4 = t3 + timedelta(microseconds=1)

    s1 = _add_session(store, user_id=user_id, title="Session 1", performed_at=t1)
    _add_set(
        store,
        session=s1,
        exercise_id=BENCH_ID,
        modality="strength",
        reps=5,
        weight_kg=Decimal("80.00"),
    )

    s2 = _add_session(store, user_id=user_id, title="Session 2 Equal", performed_at=t2)
    _add_set(
        store,
        session=s2,
        exercise_id=BENCH_ID,
        modality="strength",
        reps=5,
        weight_kg=Decimal("80.00"),
    )

    # Two sessions sharing the exact cutoff timestamp t3.
    s3a = _add_session(
        store,
        user_id=user_id,
        title="Session 3a",
        performed_at=t3,
        session_id=UUID("00000000-0000-0000-0000-000000000011"),
    )
    _add_set(
        store,
        session=s3a,
        exercise_id=BENCH_ID,
        modality="strength",
        reps=5,
        weight_kg=Decimal("90.00"),
    )

    s3b = _add_session(
        store,
        user_id=user_id,
        title="Session 3b",
        performed_at=t3,
        session_id=UUID("00000000-0000-0000-0000-000000000012"),
    )
    _add_set(
        store,
        session=s3b,
        exercise_id=BENCH_ID,
        modality="strength",
        reps=5,
        weight_kg=Decimal("85.00"),
    )

    # One microsecond after t3 -> excluded when until == t3.
    s4 = _add_session(store, user_id=user_id, title="Session 4 After", performed_at=t4)
    _add_set(
        store,
        session=s4,
        exercise_id=BENCH_ID,
        modality="strength",
        reps=5,
        weight_kg=Decimal("100.00"),
    )

    pool = _FakeInsightsPool(store)
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )

    with TestClient(test_app) as client:
        headers = _auth_headers(es256_keypair, user_id)

        # Omitting until returns all 5 sessions unchanged.
        unfiltered = client.get(
            f"/v1/exercises/{BENCH_ID}/history", headers=headers
        )
        assert unfiltered.status_code == 200
        assert unfiltered.json()["total"] == 5
        assert [item["session_id"] for item in unfiltered.json()["items"]] == [
            str(s4.id),
            str(s3b.id),
            str(s3a.id),
            str(s2.id),
            str(s1.id),
        ]

        # Just before earliest session -> empty result.
        before_all = client.get(
            f"/v1/exercises/{BENCH_ID}/history",
            params={"until": (t1 - timedelta(microseconds=1)).isoformat()},
            headers=headers,
        )
        assert before_all.status_code == 200
        assert before_all.json() == {
            "items": [],
            "total": 0,
            "limit": 20,
            "offset": 0,
            "has_more": False,
        }

        # Exact boundary at t1 -> includes only s1.
        at_first = client.get(
            f"/v1/exercises/{BENCH_ID}/history",
            params={"until": t1.isoformat()},
            headers=headers,
        )
        assert at_first.status_code == 200
        assert at_first.json()["total"] == 1
        assert at_first.json()["has_more"] is False
        assert [item["session_id"] for item in at_first.json()["items"]] == [str(s1.id)]
        assert at_first.json()["items"][0]["is_record_event"] is True

        # Exact boundary at t3 via non-UTC offset (+02:00) -> includes s1, s2, s3a, s3b; excludes s4 (t3 + 1us).
        t3_plus_2 = t3.astimezone(timezone(timedelta(hours=2))).isoformat()
        at_t3_offset = client.get(
            f"/v1/exercises/{BENCH_ID}/history",
            params={"until": t3_plus_2},
            headers=headers,
        )
        assert at_t3_offset.status_code == 200
        at_t3_data = at_t3_offset.json()
        assert at_t3_data["total"] == 4
        assert at_t3_data["has_more"] is False
        assert [item["session_id"] for item in at_t3_data["items"]] == [
            str(s3b.id),
            str(s3a.id),
            str(s2.id),
            str(s1.id),
        ]
        assert [item["is_record_event"] for item in at_t3_data["items"]] == [
            False,
            True,
            False,
            True,
        ]

        # Pagination combined with until: total and has_more reflect filtered sessions.
        page_1 = client.get(
            f"/v1/exercises/{BENCH_ID}/history",
            params={"until": t3.isoformat(), "limit": 2, "offset": 0},
            headers=headers,
        )
        assert page_1.status_code == 200
        assert page_1.json()["total"] == 4
        assert page_1.json()["has_more"] is True
        assert [item["session_id"] for item in page_1.json()["items"]] == [
            str(s3b.id),
            str(s3a.id),
        ]

        page_2 = client.get(
            f"/v1/exercises/{BENCH_ID}/history",
            params={"until": t3.isoformat(), "limit": 2, "offset": 2},
            headers=headers,
        )
        assert page_2.status_code == 200
        assert page_2.json()["total"] == 4
        assert page_2.json()["has_more"] is False
        assert [item["session_id"] for item in page_2.json()["items"]] == [
            str(s2.id),
            str(s1.id),
        ]

        past_end = client.get(
            f"/v1/exercises/{BENCH_ID}/history",
            params={"until": t3.isoformat(), "limit": 2, "offset": 4},
            headers=headers,
        )
        assert past_end.status_code == 200
        assert past_end.json() == {
            "items": [],
            "total": 4,
            "limit": 2,
            "offset": 4,
            "has_more": False,
        }

        # Exact boundary at t4 -> includes all 5 sessions.
        at_t4 = client.get(
            f"/v1/exercises/{BENCH_ID}/history",
            params={"until": t4.isoformat()},
            headers=headers,
        )
        assert at_t4.status_code == 200
        assert at_t4.json()["total"] == 5
        assert [item["session_id"] for item in at_t4.json()["items"]] == [
            str(s4.id),
            str(s3b.id),
            str(s3a.id),
            str(s2.id),
            str(s1.id),
        ]

        # Other user's custom exercise still returns 404 even with valid until.
        hidden = client.get(
            f"/v1/exercises/{custom_other.id}/history",
            params={"until": t3.isoformat()},
            headers=headers,
        )
        assert hidden.status_code == 404
        assert hidden.json()["error"]["code"] == "not_found"
