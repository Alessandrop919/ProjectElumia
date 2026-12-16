import json
import logging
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
from psycopg import errors as pg_errors

from api.auth.jwks import JWKSClient
from api.main import app, create_app
from api.schemas.errors import ConflictError, ForbiddenError, NotFoundError
from api.schemas.exercises import Equipment, ExerciseScope, Modality, MuscleGroup


@dataclass
class _StoredExercise:
    id: UUID
    user_id: UUID | None
    slug: str | None
    name: str
    modality: Modality
    muscle_group: MuscleGroup
    equipment: Equipment
    created_at: datetime
    updated_at: datetime


def _default_catalog() -> dict[UUID, _StoredExercise]:
    now = datetime(2026, 12, 14, 0, 0, 0, tzinfo=UTC)
    seeds: tuple[tuple[str, str, str, Modality, MuscleGroup, Equipment], ...] = (
        (
            "11111111-1111-1111-1111-111111111101",
            "barbell-bench-press",
            "Barbell Bench Press",
            "strength",
            "chest",
            "barbell",
        ),
        (
            "11111111-1111-1111-1111-111111111102",
            "pull-up",
            "Pull-Up",
            "strength",
            "back",
            "bodyweight",
        ),
        (
            "11111111-1111-1111-1111-111111111103",
            "outdoor-run",
            "Outdoor Run",
            "cardio",
            "cardio",
            "none",
        ),
        (
            "11111111-1111-1111-1111-111111111104",
            "rowing-machine",
            "Rowing Machine",
            "cardio",
            "cardio",
            "cardio_machine",
        ),
    )
    return {
        UUID(ex_id): _StoredExercise(
            id=UUID(ex_id),
            user_id=None,
            slug=slug,
            name=name,
            modality=modality,
            muscle_group=muscle_group,
            equipment=equipment,
            created_at=now,
            updated_at=now,
        )
        for ex_id, slug, name, modality, muscle_group, equipment in seeds
    }


def _unescape_ilike_literal(pattern: str, escape_char: str = "!") -> str:
    """Convert a `%escaped%` LIKE pattern used by /v1/exercises back to raw substring."""
    assert pattern.startswith("%") and pattern.endswith("%")
    inner = pattern[1:-1]
    out: list[str] = []
    idx = 0
    while idx < len(inner):
        if inner[idx] == escape_char and idx + 1 < len(inner):
            out.append(inner[idx + 1])
            idx += 2
        else:
            out.append(inner[idx])
            idx += 1
    return "".join(out)


class _FakeExercisesCursor:
    def __init__(self, conn: "_FakeExercisesConnection") -> None:
        self._conn = conn
        self._rows: list[tuple[Any, ...]] = []
        self._row: tuple[Any, ...] | None = None

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(self, *_exc: object) -> None:
        return None

    def _is_in_use_for_caller(self, exercise_id: UUID) -> bool:
        # Count only the tables that the current query reads.
        query = self._conn.cursor_statements[-1][0]
        references = [
            *(self._conn.workout_sets if "app.workout_sets" in query else []),
            *(self._conn.template_sets if "app.workout_template_sets" in query else []),
        ]
        return (self._conn.current_user_id, exercise_id) in references

    def _to_row(self, ex: _StoredExercise) -> tuple[Any, ...]:
        return (
            ex.id,
            ex.slug,
            ex.name,
            ex.modality,
            ex.muscle_group,
            ex.equipment,
            ex.user_id is not None,
            self._is_in_use_for_caller(ex.id),
            ex.created_at,
            ex.updated_at,
        )

    async def execute(self, query: str, params: tuple[Any, ...] = ()) -> None:
        if self._conn.raise_on_query is not None:
            raise self._conn.raise_on_query

        assert self._conn.role_set, "SET LOCAL ROLE authenticated must execute first."
        self._conn.cursor_statements.append((query, params))
        normalized = " ".join(query.split()).upper()

        if normalized.startswith("SELECT E.ID, E.SLUG, E.NAME"):
            idx = 0
            modality_filter: str | None = None
            muscle_group_filter: str | None = None
            catalog_only = False
            custom_user_id: UUID | None = None
            search_substring: str | None = None

            if "E.MODALITY = %S" in normalized:
                modality_filter = params[idx]
                idx += 1
            if "E.MUSCLE_GROUP = %S" in normalized:
                muscle_group_filter = params[idx]
                idx += 1
            if "E.USER_ID IS NULL" in normalized:
                catalog_only = True
            elif "E.USER_ID = %S" in normalized:
                custom_user_id = params[idx]
                idx += 1
            if "E.NAME ILIKE %S ESCAPE '!'" in normalized:
                search_substring = _unescape_ilike_literal(params[idx]).lower()
                idx += 1

            assert idx == len(params)

            matched: list[_StoredExercise] = []
            for ex in self._conn.exercises.values():
                if ex.user_id is not None and ex.user_id != self._conn.current_user_id:
                    continue
                if modality_filter is not None and ex.modality != modality_filter:
                    continue
                if (
                    muscle_group_filter is not None
                    and ex.muscle_group != muscle_group_filter
                ):
                    continue
                if catalog_only and ex.user_id is not None:
                    continue
                if custom_user_id is not None and ex.user_id != custom_user_id:
                    continue
                if (
                    search_substring is not None
                    and search_substring not in ex.name.lower()
                ):
                    continue
                matched.append(ex)

            matched.sort(
                key=lambda ex: (
                    ex.user_id is not None,
                    ex.name.strip().lower(),
                    str(ex.id),
                )
            )
            self._rows = [self._to_row(ex) for ex in matched]
            self._row = self._rows[0] if self._rows else None

        elif normalized.startswith("INSERT INTO APP.EXERCISES"):
            user_id, name, modality, muscle_group, equipment = params
            assert user_id == self._conn.current_user_id
            normalized_name = name.strip().lower()
            for existing in self._conn.exercises.values():
                if (
                    existing.user_id == user_id
                    and existing.name.strip().lower() == normalized_name
                ):
                    raise pg_errors.UniqueViolation(
                        'duplicate key value violates unique constraint "exercises_user_name_uq"'
                    )
            now = self._conn.next_timestamp()
            ex = _StoredExercise(
                id=uuid4(),
                user_id=user_id,
                slug=None,
                name=name,
                modality=modality,
                muscle_group=muscle_group,
                equipment=equipment,
                created_at=now,
                updated_at=now,
            )
            self._conn.exercises[ex.id] = ex
            self._row = self._to_row(ex)

        elif normalized.startswith("SELECT USER_ID FROM APP.EXERCISES WHERE ID = %S"):
            exercise_id = params[0]
            ex = self._conn.exercises.get(exercise_id)
            if ex is None or (
                ex.user_id is not None and ex.user_id != self._conn.current_user_id
            ):
                self._row = None
            else:
                self._row = (ex.user_id,)

        elif (
            normalized.startswith("SELECT MODALITY FROM APP.EXERCISES WHERE ID = %S")
            and "FOR UPDATE" in normalized
        ):
            exercise_id = params[0]
            ex = self._conn.exercises.get(exercise_id)
            # Simulate PostgreSQL RLS UPDATE policy on FOR UPDATE: global rows are not updatable.
            if ex is None or ex.user_id != self._conn.current_user_id:
                self._row = None
            else:
                self._row = (ex.modality,)

        elif normalized.startswith("SELECT EXISTS ( SELECT 1 FROM APP.WORKOUT_SETS"):
            exercise_id = params[0]
            self._row = (self._is_in_use_for_caller(exercise_id),)

        elif normalized.startswith("UPDATE APP.EXERCISES"):
            name, modality, muscle_group, equipment, exercise_id = params
            ex = self._conn.exercises.get(exercise_id)
            if ex is None or ex.user_id != self._conn.current_user_id:
                self._row = None
                return

            normalized_name = name.strip().lower()
            for existing in self._conn.exercises.values():
                if (
                    existing.id != exercise_id
                    and existing.user_id == self._conn.current_user_id
                    and existing.name.strip().lower() == normalized_name
                ):
                    raise pg_errors.UniqueViolation(
                        'duplicate key value violates unique constraint "exercises_user_name_uq"'
                    )

            ex.name = name
            ex.modality = modality
            ex.muscle_group = muscle_group
            ex.equipment = equipment
            ex.updated_at = self._conn.next_timestamp()
            self._row = self._to_row(ex)

        elif normalized.startswith("DELETE FROM APP.EXERCISES"):
            exercise_id = params[0]
            ex = self._conn.exercises.get(exercise_id)
            if ex is None or ex.user_id != self._conn.current_user_id:
                self._row = None
                return
            if any(
                ws_exercise_id == exercise_id
                for _, ws_exercise_id in (
                    *self._conn.workout_sets,
                    *self._conn.template_sets,
                )
            ):
                raise pg_errors.ForeignKeyViolation(
                    'update or delete on table "exercises" violates foreign key constraint'
                )
            del self._conn.exercises[exercise_id]
            self._row = (exercise_id,)

        else:
            raise AssertionError(f"Unexpected SQL query in fake cursor: {query}")

    async def fetchone(self) -> tuple[Any, ...] | None:
        return self._row

    async def fetchall(self) -> list[tuple[Any, ...]]:
        return list(self._rows)


class _FakeExercisesConnection:
    def __init__(
        self,
        exercises: dict[UUID, _StoredExercise],
        workout_sets: list[tuple[UUID, UUID]],
        template_sets: list[tuple[UUID, UUID]],
        *,
        raise_on_query: Exception | None = None,
    ) -> None:
        self.exercises = exercises
        self.workout_sets = workout_sets
        self.template_sets = template_sets
        self.raise_on_query = raise_on_query
        self.executed_statements: list[tuple[str, tuple[Any, ...]]] = []
        self.cursor_statements: list[tuple[str, tuple[Any, ...]]] = []
        self.current_user_id: UUID | None = None
        self.role_set = False
        self._tick = 0

    def next_timestamp(self) -> datetime:
        self._tick += 1
        return datetime(2026, 12, 15, 12, 0, 0, tzinfo=UTC) + timedelta(
            seconds=self._tick
        )

    @asynccontextmanager
    async def transaction(self) -> AsyncIterator[None]:
        yield

    async def execute(self, query: str, params: tuple[Any, ...] = ()) -> None:
        self.executed_statements.append((query, params))
        if "request.jwt.claim.sub" in query and len(params) >= 2:
            self.current_user_id = UUID(params[1])
        if "SET LOCAL ROLE authenticated" in query:
            self.role_set = True

    def cursor(self) -> _FakeExercisesCursor:
        return _FakeExercisesCursor(self)


class _FakeExercisesPool:
    def __init__(
        self,
        exercises: dict[UUID, _StoredExercise] | None = None,
        workout_sets: list[tuple[UUID, UUID]] | None = None,
        *,
        raise_on_query: Exception | None = None,
    ) -> None:
        self.exercises = (
            exercises if exercises is not None else _default_catalog()
        )
        self.workout_sets: list[tuple[UUID, UUID]] = (
            workout_sets if workout_sets is not None else []
        )
        self.template_sets: list[tuple[UUID, UUID]] = []
        self.raise_on_query = raise_on_query
        self.checkout_count = 0
        self.last_conn: _FakeExercisesConnection | None = None

    @asynccontextmanager
    async def connection(self) -> AsyncIterator[_FakeExercisesConnection]:
        self.checkout_count += 1
        conn = _FakeExercisesConnection(
            self.exercises,
            self.workout_sets,
            self.template_sets,
            raise_on_query=self.raise_on_query,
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
    db_pool: _FakeExercisesPool,
    cors_origins: list[str] | None = None,
) -> FastAPI:
    test_app = create_app(cors_origins=cors_origins or [])
    test_app.state.jwks_client = jwks_client
    test_app.state.db_pool = db_pool
    return test_app


def test_typed_error_exceptions_produce_canonical_envelopes() -> None:
    forbidden = ForbiddenError()
    not_found = NotFoundError("Missing item", details={"id": "abc"})
    conflict = ConflictError("Already exists")

    assert forbidden.status_code == 403
    assert forbidden.to_response_model().model_dump() == {
        "error": {
            "code": "forbidden",
            "message": "You do not have permission to perform this action.",
            "details": None,
        }
    }
    assert not_found.status_code == 404
    assert not_found.to_response_model().model_dump() == {
        "error": {
            "code": "not_found",
            "message": "Missing item",
            "details": {"id": "abc"},
        }
    }
    assert conflict.status_code == 409
    assert conflict.to_response_model().model_dump() == {
        "error": {
            "code": "conflict",
            "message": "Already exists",
            "details": None,
        }
    }


def test_list_exercises_filters_search_wildcard_escaping_and_rls_is_in_use(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    pool = _FakeExercisesPool()
    user_a = uuid4()
    user_b = uuid4()
    bench_id = UUID("11111111-1111-1111-1111-111111111101")
    run_id = UUID("11111111-1111-1111-1111-111111111103")

    now = datetime(2026, 12, 15, 8, 0, 0, tzinfo=UTC)
    custom_a_id = uuid4()
    custom_a_percent_id = uuid4()
    custom_b_id = uuid4()
    pool.exercises[custom_a_id] = _StoredExercise(
        id=custom_a_id,
        user_id=user_a,
        slug=None,
        name="Zercher Squat",
        modality="strength",
        muscle_group="legs",
        equipment="barbell",
        created_at=now,
        updated_at=now,
    )
    pool.exercises[custom_a_percent_id] = _StoredExercise(
        id=custom_a_percent_id,
        user_id=user_a,
        slug=None,
        name="100% Tempo Push-Up",
        modality="strength",
        muscle_group="chest",
        equipment="bodyweight",
        created_at=now,
        updated_at=now,
    )
    pool.exercises[custom_b_id] = _StoredExercise(
        id=custom_b_id,
        user_id=user_b,
        slug=None,
        name="User B Secret Lift",
        modality="strength",
        muscle_group="back",
        equipment="cable",
        created_at=now,
        updated_at=now,
    )
    # User A logged bench_id and custom_a_id; User B logged run_id.
    pool.workout_sets.extend([(user_a, bench_id), (user_a, custom_a_id), (user_b, run_id)])

    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    headers_a = {"Authorization": f"Bearer {make_es256_token(es256_keypair, sub=str(user_a))}"}
    headers_b = {"Authorization": f"Bearer {make_es256_token(es256_keypair, sub=str(user_b))}"}

    with TestClient(test_app) as client:
        # 1. Default list for User A includes 4 global + 2 custom A, never User B's custom.
        all_a = client.get("/v1/exercises", headers=headers_a)
        assert all_a.status_code == 200
        items_a = all_a.json()
        assert {item["id"] for item in items_a} == {
            str(bench_id),
            "11111111-1111-1111-1111-111111111102",
            str(run_id),
            "11111111-1111-1111-1111-111111111104",
            str(custom_a_id),
            str(custom_a_percent_id),
        }
        by_id_a = {item["id"]: item for item in items_a}
        assert by_id_a[str(bench_id)]["slug"] == "barbell-bench-press"
        assert by_id_a[str(bench_id)]["is_custom"] is False
        assert by_id_a[str(bench_id)]["is_in_use"] is True
        assert by_id_a[str(run_id)]["is_in_use"] is False  # User B's sets do not leak to User A
        assert by_id_a[str(custom_a_id)]["slug"] is None
        assert by_id_a[str(custom_a_id)]["is_custom"] is True
        assert by_id_a[str(custom_a_id)]["is_in_use"] is True
        assert by_id_a[str(custom_a_percent_id)]["is_in_use"] is False

        # User B sees run_id as in use, bench_id as not in use, and no User A custom rows.
        all_b = client.get("/v1/exercises", headers=headers_b)
        assert all_b.status_code == 200
        by_id_b = {item["id"]: item for item in all_b.json()}
        assert str(custom_a_id) not in by_id_b
        assert str(custom_b_id) in by_id_b
        assert by_id_b[str(run_id)]["is_in_use"] is True
        assert by_id_b[str(bench_id)]["is_in_use"] is False

        # 2. Filters: modality, muscle_group, scope=catalog|custom, case-insensitive search.
        cardio_resp = client.get("/v1/exercises?modality=cardio", headers=headers_a)
        assert cardio_resp.status_code == 200
        assert {item["name"] for item in cardio_resp.json()} == {
            "Outdoor Run",
            "Rowing Machine",
        }

        chest_resp = client.get("/v1/exercises?muscle_group=chest", headers=headers_a)
        assert chest_resp.status_code == 200
        assert {item["name"] for item in chest_resp.json()} == {
            "Barbell Bench Press",
            "100% Tempo Push-Up",
        }

        catalog_resp = client.get("/v1/exercises?scope=catalog", headers=headers_a)
        assert catalog_resp.status_code == 200
        assert all(item["is_custom"] is False for item in catalog_resp.json())
        assert len(catalog_resp.json()) == 4

        custom_resp = client.get("/v1/exercises?scope=custom", headers=headers_a)
        assert custom_resp.status_code == 200
        assert all(item["is_custom"] is True for item in custom_resp.json())
        assert {item["id"] for item in custom_resp.json()} == {
            str(custom_a_id),
            str(custom_a_percent_id),
        }

        search_resp = client.get("/v1/exercises?search=%20zercher%20", headers=headers_a)
        assert search_resp.status_code == 200
        assert [item["id"] for item in search_resp.json()] == [str(custom_a_id)]

        # Literal `%` in search only matches the exercise containing `%`, not all rows.
        wildcard_resp = client.get("/v1/exercises?search=100%25", headers=headers_a)
        assert wildcard_resp.status_code == 200
        assert [item["id"] for item in wildcard_resp.json()] == [str(custom_a_percent_id)]

        # Empty/whitespace search returns all visible exercises.
        empty_search = client.get("/v1/exercises?search=%20%20%20", headers=headers_a)
        assert empty_search.status_code == 200
        assert len(empty_search.json()) == 6


@pytest.mark.parametrize(
    "query_string",
    [
        "modality=pilates",
        "muscle_group=calves",
        "scope=team",
        f"search={'a' * 121}",
    ],
)
def test_list_exercises_rejects_invalid_query_params_with_422(
    query_string: str,
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    pool = _FakeExercisesPool()
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    token = make_es256_token(es256_keypair)

    with TestClient(test_app) as client:
        resp = client.get(
            f"/v1/exercises?{query_string}",
            headers={"Authorization": f"Bearer {token}"},
        )

    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "validation_error"
    assert pool.last_conn is None or pool.last_conn.cursor_statements == []


def test_create_update_delete_custom_exercise_and_conflict_rules(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    pool = _FakeExercisesPool()
    user_a = uuid4()
    user_b = uuid4()
    headers_a = {"Authorization": f"Bearer {make_es256_token(es256_keypair, sub=str(user_a))}"}
    headers_b = {"Authorization": f"Bearer {make_es256_token(es256_keypair, sub=str(user_b))}"}
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )

    with TestClient(test_app) as client:
        # 1. Create custom exercise with leading/trailing spaces -> trimmed 201.
        create_resp = client.post(
            "/v1/exercises",
            headers=headers_a,
            json={
                "name": "  Paused Bench Press  ",
                "modality": "strength",
                "muscle_group": "chest",
                "equipment": "barbell",
            },
        )
        assert create_resp.status_code == 201
        created = create_resp.json()
        ex_id = UUID(created["id"])
        assert created["slug"] is None
        assert created["name"] == "Paused Bench Press"
        assert created["modality"] == "strength"
        assert created["muscle_group"] == "chest"
        assert created["equipment"] == "barbell"
        assert created["is_custom"] is True
        assert created["is_in_use"] is False

        # 2. Duplicate custom name (case-insensitive) for same user -> 409 conflict.
        dup_resp = client.post(
            "/v1/exercises",
            headers=headers_a,
            json={
                "name": "  paused bench press ",
                "modality": "strength",
                "muscle_group": "chest",
                "equipment": "dumbbell",
            },
        )
        assert dup_resp.status_code == 409
        assert dup_resp.json()["error"]["code"] == "conflict"

        # 3. Same custom name for User B OR matching a global catalog name succeeds -> 201.
        b_same_name = client.post(
            "/v1/exercises",
            headers=headers_b,
            json={
                "name": "Paused Bench Press",
                "modality": "strength",
                "muscle_group": "chest",
                "equipment": "barbell",
            },
        )
        assert b_same_name.status_code == 201

        a_global_name = client.post(
            "/v1/exercises",
            headers=headers_a,
            json={
                "name": "Barbell Bench Press",
                "modality": "strength",
                "muscle_group": "chest",
                "equipment": "barbell",
            },
        )
        assert a_global_name.status_code == 201
        second_ex_id = UUID(a_global_name.json()["id"])

        # 4. Update unused custom exercise (including modality) -> 200 and executes FOR UPDATE.
        unused_update = client.put(
            f"/v1/exercises/{ex_id}",
            headers=headers_a,
            json={
                "name": "Tempo Assault Bike",
                "modality": "cardio",
                "muscle_group": "cardio",
                "equipment": "cardio_machine",
            },
        )
        assert unused_update.status_code == 200
        assert unused_update.json()["modality"] == "cardio"
        assert unused_update.json()["is_in_use"] is False
        assert pool.last_conn is not None
        assert any(
            "FOR UPDATE" in stmt.upper()
            for stmt, _ in pool.last_conn.cursor_statements
        )

        # Updating to duplicate name of User A's other custom exercise -> 409 conflict.
        dup_put = client.put(
            f"/v1/exercises/{ex_id}",
            headers=headers_a,
            json={
                "name": "barbell bench press",
                "modality": "cardio",
                "muscle_group": "cardio",
                "equipment": "cardio_machine",
            },
        )
        assert dup_put.status_code == 409
        assert dup_put.json()["error"]["code"] == "conflict"

        # 5. Once referenced by workout_sets, metadata edits succeed while modality change -> 409.
        pool.workout_sets.append((user_a, ex_id))

        metadata_edit = client.put(
            f"/v1/exercises/{ex_id}",
            headers=headers_a,
            json={
                "name": "Assault AirBike Intervals",
                "modality": "cardio",
                "muscle_group": "full_body",
                "equipment": "other",
            },
        )
        assert metadata_edit.status_code == 200
        assert metadata_edit.json()["name"] == "Assault AirBike Intervals"
        assert metadata_edit.json()["muscle_group"] == "full_body"
        assert metadata_edit.json()["equipment"] == "other"
        assert metadata_edit.json()["is_in_use"] is True

        modality_change = client.put(
            f"/v1/exercises/{ex_id}",
            headers=headers_a,
            json={
                "name": "Assault AirBike Intervals",
                "modality": "strength",
                "muscle_group": "full_body",
                "equipment": "other",
            },
        )
        assert modality_change.status_code == 409
        assert modality_change.json()["error"] == {
            "code": "conflict",
            "message": "Cannot change modality of an exercise that is already used in workout sessions or templates.",
            "details": None,
        }

        # 6. Deleting an in-use exercise -> 409 conflict; unused custom exercise -> 204.
        delete_in_use = client.delete(f"/v1/exercises/{ex_id}", headers=headers_a)
        assert delete_in_use.status_code == 409
        assert delete_in_use.json()["error"] == {
            "code": "conflict",
            "message": "Cannot delete an exercise that is used in existing workout sessions or templates.",
            "details": None,
        }

        delete_unused = client.delete(f"/v1/exercises/{second_ex_id}", headers=headers_a)
        assert delete_unused.status_code == 204
        assert delete_unused.content == b""


def test_exercise_used_only_by_a_template_is_protected(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    pool = _FakeExercisesPool()
    user_id = uuid4()
    headers = {
        "Authorization": f"Bearer {make_es256_token(es256_keypair, sub=str(user_id))}"
    }
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    body = {
        "name": "Template Press",
        "modality": "strength",
        "muscle_group": "chest",
        "equipment": "barbell",
    }

    with TestClient(test_app) as client:
        created = client.post("/v1/exercises", headers=headers, json=body)
        assert created.status_code == 201
        path = f"/v1/exercises/{created.json()['id']}"
        pool.template_sets.append((user_id, UUID(created.json()["id"])))

        (listed,) = client.get(
            "/v1/exercises", headers=headers, params={"scope": "custom"}
        ).json()
        assert listed["is_in_use"] is True

        metadata_edit = client.put(
            path, headers=headers, json=body | {"equipment": "dumbbell"}
        )
        assert metadata_edit.status_code == 200
        assert metadata_edit.json()["is_in_use"] is True

        modality_change = client.put(
            path, headers=headers, json=body | {"modality": "cardio"}
        )
        assert modality_change.status_code == 409
        assert client.delete(path, headers=headers).status_code == 409


def test_global_403_and_missing_or_other_user_404_distinction(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    pool = _FakeExercisesPool()
    user_a = uuid4()
    user_b = uuid4()
    headers_a = {"Authorization": f"Bearer {make_es256_token(es256_keypair, sub=str(user_a))}"}
    headers_b = {"Authorization": f"Bearer {make_es256_token(es256_keypair, sub=str(user_b))}"}
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    global_id = "11111111-1111-1111-1111-111111111101"
    missing_id = str(uuid4())
    valid_body = {
        "name": "Attempted Override",
        "modality": "strength",
        "muscle_group": "chest",
        "equipment": "barbell",
    }

    with TestClient(test_app) as client:
        created = client.post("/v1/exercises", headers=headers_a, json=valid_body)
        assert created.status_code == 201
        user_a_ex_id = created.json()["id"]

        put_global = client.put(
            f"/v1/exercises/{global_id}", headers=headers_a, json=valid_body
        )
        del_global = client.delete(f"/v1/exercises/{global_id}", headers=headers_a)
        assert put_global.status_code == 403
        assert put_global.json()["error"]["code"] == "forbidden"
        assert del_global.status_code == 403
        assert del_global.json()["error"]["code"] == "forbidden"

        for target_id in (missing_id, user_a_ex_id):
            put_nf = client.put(
                f"/v1/exercises/{target_id}", headers=headers_b, json=valid_body
            )
            del_nf = client.delete(
                f"/v1/exercises/{target_id}", headers=headers_b
            )
            assert put_nf.status_code == 404
            assert put_nf.json()["error"]["code"] == "not_found"
            assert del_nf.status_code == 404
            assert del_nf.json()["error"]["code"] == "not_found"


@pytest.mark.parametrize(
    "valid_name",
    [
        "A",
        "  " + ("x" * 80) + "  ",
        "Farmer's Carry (Heavy)",
    ],
)
def test_create_exercise_accepts_boundary_valid_names(
    valid_name: str,
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    pool = _FakeExercisesPool()
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    token = make_es256_token(es256_keypair)

    with TestClient(test_app) as client:
        resp = client.post(
            "/v1/exercises",
            headers={"Authorization": f"Bearer {token}"},
            json={
                "name": valid_name,
                "modality": "strength",
                "muscle_group": "full_body",
                "equipment": "other",
            },
        )

    assert resp.status_code == 201
    assert resp.json()["name"] == valid_name.strip()


@pytest.mark.parametrize(
    "payload",
    [
        {
            "name": "",
            "modality": "strength",
            "muscle_group": "chest",
            "equipment": "barbell",
        },
        {
            "name": "     ",
            "modality": "strength",
            "muscle_group": "chest",
            "equipment": "barbell",
        },
        {
            "name": "a" * 81,
            "modality": "strength",
            "muscle_group": "chest",
            "equipment": "barbell",
        },
        {
            "name": "Bad\x00Name",
            "modality": "strength",
            "muscle_group": "chest",
            "equipment": "barbell",
        },
        {
            "name": "Bad\nName",
            "modality": "strength",
            "muscle_group": "chest",
            "equipment": "barbell",
        },
        {
            "name": "Valid Name",
            "modality": "pilates",
            "muscle_group": "chest",
            "equipment": "barbell",
        },
        {
            "name": "Valid Name",
            "modality": "strength",
            "muscle_group": "calves",
            "equipment": "barbell",
        },
        {
            "name": "Valid Name",
            "modality": "strength",
            "muscle_group": "chest",
            "equipment": "sandbag",
        },
        {
            "name": "Valid Name",
            "modality": "strength",
            "muscle_group": "chest",
            "equipment": "barbell",
            "slug": "custom-slug",
        },
        {
            "name": "Valid Name",
            "modality": "strength",
            "muscle_group": "chest",
            "equipment": "barbell",
            "is_custom": False,
        },
        {
            "name": "Valid Name",
            "modality": "strength",
            "muscle_group": "chest",
            "equipment": "barbell",
            "unexpected": "nope",
        },
        {
            "name": "Valid Name",
            "modality": "strength",
            "muscle_group": "chest",
        },
    ],
)
def test_create_and_update_exercise_reject_invalid_payloads_with_422(
    payload: dict[str, Any],
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    pool = _FakeExercisesPool()
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock),
        db_pool=pool,
    )
    token = make_es256_token(es256_keypair)
    headers = {"Authorization": f"Bearer {token}"}

    with TestClient(test_app) as client:
        post_resp = client.post("/v1/exercises", headers=headers, json=payload)
        put_resp = client.put(
            f"/v1/exercises/{uuid4()}", headers=headers, json=payload
        )

    for resp in (post_resp, put_resp):
        assert resp.status_code == 422
        body = resp.json()
        assert body["error"]["code"] == "validation_error"
        assert isinstance(body["error"]["details"], list)
        assert len(body["error"]["details"]) >= 1
    assert pool.exercises == _default_catalog()
    assert pool.last_conn is None or pool.last_conn.cursor_statements == []


def test_exercises_auth_and_503_guards_do_not_touch_db_pool(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
) -> None:
    async def _failing_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, json={"error": "down"})

    pool = _FakeExercisesPool()
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(
            httpx.MockTransport(_failing_handler), fake_clock
        ),
        db_pool=pool,
    )
    token = make_es256_token(es256_keypair)
    ex_id = uuid4()
    valid_body = {
        "name": "Split Squat",
        "modality": "strength",
        "muscle_group": "legs",
        "equipment": "dumbbell",
    }

    with TestClient(test_app) as client:
        assert client.get("/v1/exercises").status_code == 401
        assert client.post("/v1/exercises", json=valid_body).status_code == 401
        assert client.put(f"/v1/exercises/{ex_id}", json=valid_body).status_code == 401
        assert client.delete(f"/v1/exercises/{ex_id}").status_code == 401

        resp_503 = client.get(
            "/v1/exercises", headers={"Authorization": f"Bearer {token}"}
        )
        assert resp_503.status_code == 503
        assert resp_503.json()["error"]["code"] == "auth_service_unavailable"

    assert pool.checkout_count == 0


def test_exercises_unhandled_exception_returns_500_and_redacts_token(
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
    caplog: pytest.LogCaptureFixture,
) -> None:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    pool = _FakeExercisesPool(raise_on_query=RuntimeError("db-secret-boom"))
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
            "/v1/exercises",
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
    assert "db-secret-boom" not in response.text
    assert token not in response.text
    full_logs = "\n".join(record.getMessage() for record in caplog.records)
    assert token not in full_logs
    assert "[REDACTED]" in full_logs


@pytest.mark.parametrize("method", ["GET", "POST", "PUT", "DELETE"])
def test_cors_preflight_allows_post_and_delete_for_configured_origin_only(
    method: str,
) -> None:
    test_app = create_app(cors_origins=["http://localhost:8081"])
    client = TestClient(test_app)

    allowed = client.options(
        "/v1/exercises",
        headers={
            "Origin": "http://localhost:8081",
            "Access-Control-Request-Method": method,
            "Access-Control-Request-Headers": "Authorization, Content-Type",
        },
    )
    disallowed = client.options(
        "/v1/exercises",
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": method,
        },
    )

    assert allowed.status_code == 200
    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:8081"
    allow_methods = allowed.headers.get("access-control-allow-methods", "")
    assert method in allow_methods
    assert allowed.headers.get("access-control-allow-credentials") is None
    assert "access-control-allow-origin" not in disallowed.headers


def test_exercises_openapi_schema_operation_ids_enums_and_zero_env_export(
    tmp_path: Path,
) -> None:
    schema = app.openapi()
    assert schema["paths"]["/v1/exercises"]["get"]["operationId"] == "listExercises"
    assert schema["paths"]["/v1/exercises"]["post"]["operationId"] == "createExercise"
    assert (
        schema["paths"]["/v1/exercises/{exercise_id}"]["put"]["operationId"]
        == "updateExercise"
    )
    assert (
        schema["paths"]["/v1/exercises/{exercise_id}"]["delete"]["operationId"]
        == "deleteExercise"
    )
    assert "HTTPValidationError" not in schema["components"]["schemas"]

    for path_key, method in (
        ("/v1/exercises", "get"),
        ("/v1/exercises", "post"),
        ("/v1/exercises/{exercise_id}", "put"),
        ("/v1/exercises/{exercise_id}", "delete"),
    ):
        resp_422 = schema["paths"][path_key][method]["responses"]["422"]
        assert (
            resp_422["content"]["application/json"]["schema"]["$ref"]
            == "#/components/schemas/ErrorResponse"
        )

    ex_resp_props = schema["components"]["schemas"]["ExerciseResponse"]["properties"]
    assert ex_resp_props["modality"]["enum"] == list(get_args(Modality))
    assert ex_resp_props["muscle_group"]["enum"] == list(get_args(MuscleGroup))
    assert ex_resp_props["equipment"]["enum"] == list(get_args(Equipment))
    assert "slug" in ex_resp_props
    assert "is_custom" in ex_resp_props
    assert "is_in_use" in ex_resp_props

    scope_param = next(
        param
        for param in schema["paths"]["/v1/exercises"]["get"]["parameters"]
        if param["name"] == "scope"
    )
    assert scope_param["schema"]["enum"] == list(get_args(ExerciseScope))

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
