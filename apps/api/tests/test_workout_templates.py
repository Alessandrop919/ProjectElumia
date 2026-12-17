from collections.abc import AsyncIterator, Callable, Iterator
from contextlib import asynccontextmanager
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest
from conftest import ES256KeyPair, FakeClock
from fastapi.testclient import TestClient
from psycopg import errors as pg_errors
from test_workouts import (
    BENCH_ID,
    PULLUP_ID,
    RUN_ID,
    _auth_headers,
    _build_test_app,
    _FakeStore,
    _FakeWorkoutsConnection,
    _FakeWorkoutsCursor,
    _FakeWorkoutsPool,
    _make_jwks_client,
    _StoredExercise,
)

from api.main import app
from api.routers.workout_templates import _suggest_block_weights
from api.schemas.workout_templates import (
    WorkoutTemplateSetInput,
    WorkoutTemplateWriteRequest,
)

_NO_TARGETS = dict.fromkeys(
    (
        "target_reps_min",
        "target_reps_max",
        "target_duration_seconds",
        "target_distance_km",
    )
)


class _FakeTemplatesCursor(_FakeWorkoutsCursor):
    """Support template writes up to a name conflict.

    Successful writes and reads are covered by test_rls_integration.py.
    """

    async def execute(self, query: str, params: tuple[Any, ...] = ()) -> None:
        normalized = " ".join(query.split()).upper()
        if "APP.WORKOUT_TEMPLATES" not in normalized:
            await super().execute(query, params)
            return
        conn = self._conn
        assert isinstance(conn, _FakeTemplatesConnection)
        assert conn.role_set, "SET LOCAL ROLE authenticated must execute first."
        conn.cursor_statements.append((query, params))
        if normalized.startswith(
            ("INSERT INTO APP.WORKOUT_TEMPLATES", "UPDATE APP.WORKOUT_TEMPLATES")
        ):
            raise pg_errors.UniqueViolation("duplicate key")
        if "COUNT(*)" in normalized:
            self._row = (conn.template_count,)
        elif "FOR UPDATE" in normalized:
            self._row = params
        else:
            assert "PG_ADVISORY_XACT_LOCK" in normalized


class _FakeTemplatesConnection(_FakeWorkoutsConnection):
    template_count = 0

    def cursor(self) -> _FakeTemplatesCursor:
        return _FakeTemplatesCursor(self)


class _FakeTemplatesPool(_FakeWorkoutsPool):
    template_count = 0

    @asynccontextmanager
    async def connection(self) -> AsyncIterator[_FakeTemplatesConnection]:
        self.checkout_count += 1
        conn = _FakeTemplatesConnection(self.store)
        conn.template_count = self.template_count
        self.last_conn = conn
        yield conn

    def statements(self) -> list[str]:
        assert self.last_conn is not None
        return [
            " ".join(query.split()).upper()
            for query, _params in self.last_conn.cursor_statements
        ]


@pytest.fixture
def pool() -> _FakeTemplatesPool:
    return _FakeTemplatesPool(_FakeStore())


@pytest.fixture
def user_id() -> UUID:
    return uuid4()


@pytest.fixture
def client(
    pool: _FakeTemplatesPool,
    user_id: UUID,
    es256_keypair: ES256KeyPair,
    fake_clock: FakeClock,
    jwks_transport_factory: Callable[
        [list[dict[str, Any]]], tuple[httpx.MockTransport, list[int]]
    ],
) -> Iterator[TestClient]:
    transport, _ = jwks_transport_factory([es256_keypair.public_jwk])
    test_app = _build_test_app(
        jwks_client=_make_jwks_client(transport, fake_clock), db_pool=pool
    )
    with TestClient(test_app) as test_client:
        test_client.headers.update(_auth_headers(es256_keypair, user_id))
        yield test_client


def _strength(count: int = 1, exercise_id: UUID = BENCH_ID) -> dict[str, Any]:
    return {"exercise_id": str(exercise_id), "sets": [{"target_reps_min": 5}] * count}


def _with_set(item: dict[str, Any]) -> dict[str, Any]:
    return {
        "name": "Push",
        "exercises": [{"exercise_id": str(BENCH_ID), "sets": [item]}],
    }


@pytest.mark.parametrize(
    ("item", "expected"),
    [
        ({"target_reps_min": 1}, {"target_reps_min": 1}),
        (
            {"target_reps_min": 8, "target_reps_max": 12},
            {"target_reps_min": 8, "target_reps_max": 12},
        ),
        # A maximum equal to the minimum is a fixed target.
        ({"target_reps_min": 1000, "target_reps_max": 1000}, {"target_reps_min": 1000}),
        ({"target_duration_seconds": 86400}, {"target_duration_seconds": 86400}),
        (
            {"target_duration_seconds": 60, "target_distance_km": 0},
            {"target_duration_seconds": 60},
        ),
        ({"target_distance_km": 1000}, {"target_distance_km": 1000.0}),
        ({"target_distance_km": 5.1235}, {"target_distance_km": 5.124}),
    ],
)
def test_template_set_accepts_and_normalizes_targets(
    item: dict[str, Any], expected: dict[str, Any]
) -> None:
    parsed = WorkoutTemplateSetInput.model_validate(item)
    assert parsed.model_dump() == {**_NO_TARGETS, **expected}


def test_template_request_accepts_upper_bounds_and_trims_name() -> None:
    by_exercise = WorkoutTemplateWriteRequest.model_validate(
        {"name": f"  {'x' * 80}  ", "exercises": [_strength()] * 200}
    )
    assert by_exercise.name == "x" * 80
    by_set = WorkoutTemplateWriteRequest.model_validate(
        {"name": "x", "exercises": [_strength(100)] * 2}
    )
    assert sum(len(exercise.sets) for exercise in by_set.exercises) == 200


_SET_LOC = ["body", "exercises", 0, "sets", 0]


@pytest.mark.parametrize(
    ("payload", "loc", "message"),
    [
        (_with_set({}), _SET_LOC, "must include a repetition"),
        (
            _with_set({"target_reps_min": 5, "target_duration_seconds": 60}),
            _SET_LOC,
            "cannot mix",
        ),
        (_with_set({"target_reps_max": 5}), _SET_LOC, "requires target_reps_min"),
        (
            _with_set({"target_reps_min": 8, "target_reps_max": 7}),
            _SET_LOC,
            "cannot be lower",
        ),
        # Distances that round to zero leave the set without a target.
        (_with_set({"target_distance_km": 0}), _SET_LOC, "must include a repetition"),
        (
            _with_set({"target_distance_km": 0.0004}),
            _SET_LOC,
            "must include a repetition",
        ),
        *[
            (_with_set({field: value}), [*_SET_LOC, field], message)
            for field, value, message in (
                ("target_reps_min", 0, "greater than or equal to 1"),
                ("target_reps_min", 1001, "less than or equal to 1000"),
                ("target_reps_min", True, "valid integer"),
                ("target_reps_min", "5", "valid integer"),
                ("target_reps_max", 1001, "less than or equal to 1000"),
                ("target_duration_seconds", 0, "greater than or equal to 1"),
                ("target_duration_seconds", 86401, "less than or equal to 86400"),
                ("target_distance_km", -0.1, "greater than or equal to 0"),
                ("target_distance_km", 1000.1, "less than or equal to 1000"),
                ("weight_kg", 100, "Extra inputs"),
                ("suggested_weight_kg", 100, "Extra inputs"),
            )
        ],
        (
            {"name": "x", "exercises": [{**_strength(), "entry_order": 0}]},
            ["body", "exercises", 0, "entry_order"],
            "Extra inputs",
        ),
        (
            {"name": "x", "exercises": [_strength()], "notes": "x"},
            ["body", "notes"],
            "Extra inputs",
        ),
        ({"name": "x", "exercises": []}, ["body", "exercises"], "at least 1"),
        (
            {"name": "x", "exercises": [_strength(0)]},
            ["body", "exercises", 0, "sets"],
            "at least 1",
        ),
        (
            {"name": "x", "exercises": [_strength(101)]},
            ["body", "exercises", 0, "sets"],
            "at most 100",
        ),
        (
            {"name": "x", "exercises": [_strength()] * 201},
            ["body", "exercises"],
            "at most 200",
        ),
        (
            {"name": "x", "exercises": [_strength(100), _strength(100), _strength()]},
            ["body"],
            "more than 200 sets",
        ),
        ({"name": "  ", "exercises": [_strength()]}, ["body", "name"], "at least 1"),
        (
            {"name": "x" * 81, "exercises": [_strength()]},
            ["body", "name"],
            "at most 80",
        ),
        (
            {"name": "a\nb", "exercises": [_strength()]},
            ["body", "name"],
            "control characters",
        ),
    ],
)
def test_template_write_rejects_invalid_payloads_before_any_query(
    payload: dict[str, Any],
    loc: list[str | int],
    message: str,
    client: TestClient,
    pool: _FakeTemplatesPool,
) -> None:
    for method, path in (
        ("POST", "/v1/workout-templates"),
        ("PUT", f"/v1/workout-templates/{uuid4()}"),
    ):
        resp = client.request(method, path, json=payload)
        assert resp.status_code == 422
        error = resp.json()["error"]
        assert error["code"] == "validation_error"
        assert [detail["loc"] for detail in error["details"]] == [loc]
        assert message in error["details"][0]["msg"]
        assert pool.last_conn is None or pool.last_conn.cursor_statements == []


def test_template_write_reports_modality_mismatch_locations(
    client: TestClient, pool: _FakeTemplatesPool
) -> None:
    resp = client.post(
        "/v1/workout-templates",
        json={
            "name": "Mismatch",
            "exercises": [
                {
                    "exercise_id": str(BENCH_ID),
                    "sets": [
                        {"target_reps_min": 5},
                        {"target_reps_min": 5},
                        {"target_duration_seconds": 60},
                    ],
                },
                {
                    "exercise_id": str(RUN_ID),
                    "sets": [{"target_distance_km": 5}, {"target_reps_min": 5}],
                },
            ],
        },
    )
    assert resp.status_code == 422
    error = resp.json()["error"]
    assert error["code"] == "validation_error"
    assert error["message"] == "Template set targets do not match the exercise modality."
    assert [(detail["loc"], detail["msg"].split()[0]) for detail in error["details"]] == [
        (["body", "exercises", 0, "sets", 2], "Strength"),
        (["body", "exercises", 1, "sets", 1], "Cardio"),
    ]
    assert not any(sql.startswith("INSERT") for sql in pool.statements())


def test_inaccessible_exercise_payloads_for_templates_and_sessions(
    client: TestClient, pool: _FakeTemplatesPool
) -> None:
    """Both writes share the exercise resolution but report their own `loc`."""
    foreign_id = uuid4()
    pool.store.exercises[foreign_id] = _StoredExercise(
        id=foreign_id,
        user_id=uuid4(),
        slug=None,
        name="Secret Lift",
        modality="strength",
        muscle_group="chest",
        equipment="dumbbell",
    )

    def _expected(*locs: list[str | int]) -> dict[str, Any]:
        return {
            "error": {
                "code": "validation_error",
                "message": "One or more referenced exercises do not exist or are not accessible.",
                "details": [
                    {
                        "loc": loc,
                        "msg": "Exercise was not found or is not accessible.",
                        "type": "value_error",
                    }
                    for loc in locs
                ],
            }
        }

    ids = [BENCH_ID, foreign_id, uuid4()]
    template_resp = client.post(
        "/v1/workout-templates",
        json={"name": "x", "exercises": [_strength(exercise_id=ex) for ex in ids]},
    )
    assert template_resp.status_code == 422
    assert template_resp.json() == _expected(
        ["body", "exercises", 1, "exercise_id"],
        ["body", "exercises", 2, "exercise_id"],
    )

    session_resp = client.post(
        "/v1/workouts",
        json={
            "title": "x",
            "sets": [
                {"exercise_id": str(ex), "entry_order": i, "set_number": 1, "reps": 5}
                for i, ex in enumerate(ids)
            ],
        },
    )
    assert session_resp.status_code == 422
    assert session_resp.json() == _expected(
        ["body", "sets", 1, "exercise_id"], ["body", "sets", 2, "exercise_id"]
    )


def test_template_limit_is_counted_under_the_user_lock(
    client: TestClient, pool: _FakeTemplatesPool, user_id: UUID
) -> None:
    pool.template_count = 50
    resp = client.post(
        "/v1/workout-templates", json={"name": "x", "exercises": [_strength()]}
    )
    assert resp.status_code == 409
    assert resp.json()["error"] == {
        "code": "conflict",
        "message": "You cannot have more than 50 workout templates.",
        "details": None,
    }
    lock_sql, count_sql = pool.statements()
    assert "PG_ADVISORY_XACT_LOCK" in lock_sql
    assert "COUNT(*)" in count_sql
    assert pool.last_conn is not None
    assert pool.last_conn.cursor_statements[0][1] == (user_id,)


def test_duplicate_template_name_maps_to_409(
    client: TestClient, pool: _FakeTemplatesPool
) -> None:
    pool.template_count = 49
    for method, path in (
        ("POST", "/v1/workout-templates"),
        ("PUT", f"/v1/workout-templates/{uuid4()}"),
    ):
        resp = client.request(
            method, path, json={"name": "x", "exercises": [_strength()]}
        )
        assert resp.status_code == 409
        assert resp.json()["error"] == {
            "code": "conflict",
            "message": "A template with this name already exists.",
            "details": None,
        }


@pytest.mark.parametrize(
    ("session_blocks", "template_blocks", "expected"),
    [
        ([], [2], [[None, None]]),
        # Design Section 2.4 example: an added set does not shift the second block.
        (
            [[100, 100, 100, 105], [80, 80]],
            [3, 3],
            [[100, 100, 100], [80, 80, 80]],
        ),
        ([[60, 70, 80]], [2], [[60, 70]]),
        ([[60, 70]], [4], [[60, 70, 70, 70]]),
        # Extra occurrences take the last weight of the exercise in the session.
        ([[60, 70], [40, 50]], [1, 1, 2], [[60], [40], [50, 50]]),
        # A matched set without a weight gives no suggestion.
        ([[60, None]], [3, 1], [[60, None, None], [None]]),
        ([[None, 70]], [2], [[None, 70]]),
    ],
)
def test_suggested_weights_match_by_occurrence_then_set(
    session_blocks: list[list[int | None]],
    template_blocks: list[int],
    expected: list[list[int | None]],
) -> None:
    blocks = [
        [Decimal(weight) if weight is not None else None for weight in block]
        for block in session_blocks
    ]
    assert [
        _suggest_block_weights(blocks, occurrence, set_count)
        for occurrence, set_count in enumerate(template_blocks)
    ] == expected


def test_templates_require_authentication_before_db_checkout(
    client: TestClient, pool: _FakeTemplatesPool
) -> None:
    del client.headers["Authorization"]
    path = f"/v1/workout-templates/{uuid4()}"
    body = {"name": "x", "exercises": [_strength(exercise_id=PULLUP_ID)]}
    for method, url, payload in (
        ("GET", "/v1/workout-templates", None),
        ("POST", "/v1/workout-templates", body),
        ("GET", path, None),
        ("PUT", path, body),
        ("DELETE", path, None),
    ):
        assert client.request(method, url, json=payload).status_code == 401
    assert pool.checkout_count == 0


def test_templates_openapi_operations_and_documented_errors() -> None:
    paths = app.openapi()["paths"]
    item_path = "/v1/workout-templates/{template_id}"
    common = {"401", "422", "500", "503"}
    for path, method, operation_id, statuses in (
        ("/v1/workout-templates", "get", "listWorkoutTemplates", {"200"}),
        ("/v1/workout-templates", "post", "createWorkoutTemplate", {"201", "409"}),
        (item_path, "get", "getWorkoutTemplate", {"200", "404"}),
        (item_path, "put", "updateWorkoutTemplate", {"200", "404", "409"}),
        (item_path, "delete", "deleteWorkoutTemplate", {"204", "404"}),
    ):
        operation = paths[path][method]
        assert operation["operationId"] == operation_id
        assert set(operation["responses"]) == statuses | common
