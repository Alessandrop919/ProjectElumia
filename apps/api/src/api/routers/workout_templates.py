from collections import defaultdict
from collections.abc import Sequence
from decimal import Decimal
from itertools import groupby
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Response, status
from psycopg import errors as pg_errors

from api.auth.dependencies import get_current_user
from api.auth.jwks import AuthenticatedUser
from api.db.session import AuthenticatedDb
from api.routers.exercise_references import resolve_exercise_modalities
from api.routers.workouts import _to_optional_decimal, _to_optional_float
from api.schemas.errors import ApiError, ConflictError, ErrorResponse, NotFoundError
from api.schemas.exercises import Modality
from api.schemas.workout_templates import (
    WorkoutTemplateDetailResponse,
    WorkoutTemplateExerciseInput,
    WorkoutTemplateExerciseResponse,
    WorkoutTemplateExerciseSummary,
    WorkoutTemplateSetResponse,
    WorkoutTemplateSummaryResponse,
    WorkoutTemplateWriteRequest,
)

router = APIRouter(
    prefix="/v1",
    tags=["workout-templates"],
    responses={
        401: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
)

_MAX_TEMPLATES_PER_USER = 50

_LOCK_USER_TEMPLATE_LIMIT_SQL = """
SELECT pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('app.workout_templates:' || %s::text, 0)
)
"""

_COUNT_TEMPLATES_SQL = """
SELECT COUNT(*)
FROM app.workout_templates
"""

_INSERT_TEMPLATE_SQL = """
INSERT INTO app.workout_templates (user_id, name)
VALUES (%s, %s)
RETURNING id
"""

_INSERT_TEMPLATE_SET_SQL = """
INSERT INTO app.workout_template_sets (
    template_id,
    user_id,
    exercise_id,
    entry_order,
    set_number,
    modality,
    target_reps_min,
    target_reps_max,
    target_duration_seconds,
    target_distance_km
)
VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
"""

_LOCK_TEMPLATE_FOR_UPDATE_SQL = """
SELECT id
FROM app.workout_templates
WHERE id = %s
FOR UPDATE
"""

_UPDATE_TEMPLATE_SQL = """
UPDATE app.workout_templates
SET name = %s
WHERE id = %s
"""

_DELETE_TEMPLATE_SETS_SQL = """
DELETE FROM app.workout_template_sets
WHERE template_id = %s
"""

_DELETE_TEMPLATE_SQL = """
DELETE FROM app.workout_templates
WHERE id = %s
RETURNING id
"""

_SELECT_TEMPLATE_HEADER_SQL = """
SELECT id, name, created_at, updated_at
FROM app.workout_templates
WHERE id = %s
"""

_SELECT_TEMPLATE_SETS_SQL = """
SELECT
    ts.entry_order,
    ts.exercise_id,
    e.slug,
    e.name,
    ts.modality,
    e.muscle_group,
    e.equipment,
    ts.target_reps_min,
    ts.target_reps_max,
    ts.target_duration_seconds,
    ts.target_distance_km
FROM app.workout_template_sets ts
JOIN app.exercises e ON e.id = ts.exercise_id
WHERE ts.template_id = %s
ORDER BY ts.entry_order ASC, ts.set_number ASC
"""

_SELECT_TEMPLATE_SUMMARIES_SQL = """
SELECT
    t.id,
    t.name,
    (
        SELECT MAX(s.performed_at)
        FROM app.workout_sessions s
        WHERE s.template_id = t.id
    ) AS last_used_at,
    t.created_at,
    t.updated_at
FROM app.workout_templates t
ORDER BY last_used_at DESC NULLS LAST, t.created_at DESC, t.id DESC
"""

_SELECT_TEMPLATE_EXERCISE_SUMMARIES_SQL = """
SELECT
    ts.template_id,
    ts.exercise_id,
    e.slug,
    e.name,
    ts.modality,
    e.muscle_group,
    e.equipment,
    COUNT(*) AS set_count
FROM app.workout_template_sets ts
JOIN app.exercises e ON e.id = ts.exercise_id
GROUP BY ts.template_id, ts.entry_order, ts.exercise_id, ts.modality, e.id
ORDER BY ts.template_id ASC, ts.entry_order ASC
"""

# All sets of each exercise in the caller's most recent session containing it.
_SELECT_LATEST_EXERCISE_WEIGHTS_SQL = """
WITH latest AS (
    SELECT DISTINCT ON (ws.exercise_id) ws.exercise_id, s.id AS session_id
    FROM app.workout_sets ws
    JOIN app.workout_sessions s ON s.id = ws.session_id AND s.user_id = ws.user_id
    WHERE ws.exercise_id = ANY(%s)
    ORDER BY ws.exercise_id, s.performed_at DESC, s.id DESC
)
SELECT ws.exercise_id, ws.entry_order, ws.weight_kg
FROM latest l
JOIN app.workout_sets ws
  ON ws.session_id = l.session_id AND ws.exercise_id = l.exercise_id
ORDER BY ws.exercise_id, ws.entry_order, ws.set_number, ws.id
"""


def _suggest_block_weights(
    session_blocks: Sequence[Sequence[Decimal | None]],
    occurrence: int,
    set_count: int,
) -> list[Decimal | None]:
    """Match one template block to the same occurrence in the latest session.

    Extra sets repeat the last weight of the matched block. Extra occurrences use
    the last weight of the exercise in that session.
    """
    if not session_blocks:
        return [None] * set_count
    weights = (
        session_blocks[occurrence]
        if occurrence < len(session_blocks)
        else session_blocks[-1][-1:]
    )
    return [weights[min(idx, len(weights) - 1)] for idx in range(set_count)]


async def _fetch_latest_session_blocks(
    cur: Any,
    exercise_ids: list[UUID],
) -> dict[UUID, list[list[Decimal | None]]]:
    if not exercise_ids:
        return {}
    await cur.execute(_SELECT_LATEST_EXERCISE_WEIGHTS_SQL, (exercise_ids,))
    rows = await cur.fetchall()
    blocks: dict[UUID, list[list[Decimal | None]]] = defaultdict(list)
    for (exercise_id, _entry_order), block in groupby(rows, key=lambda row: row[:2]):
        blocks[exercise_id].append([row[2] for row in block])
    return blocks


async def _build_template_detail(
    cur: Any,
    template_id: UUID,
) -> WorkoutTemplateDetailResponse:
    await cur.execute(_SELECT_TEMPLATE_HEADER_SQL, (template_id,))
    header = await cur.fetchone()
    if header is None:
        raise NotFoundError("Workout template not found.")

    await cur.execute(_SELECT_TEMPLATE_SETS_SQL, (template_id,))
    rows = await cur.fetchall()
    session_blocks = await _fetch_latest_session_blocks(
        cur, sorted({row[1] for row in rows if row[4] == "strength"})
    )

    exercises: list[WorkoutTemplateExerciseResponse] = []
    occurrences: dict[UUID, int] = defaultdict(int)
    for _entry_order, block in groupby(rows, key=lambda row: row[0]):
        block_rows = list(block)
        first = block_rows[0]
        exercise_id: UUID = first[1]
        suggestions = _suggest_block_weights(
            session_blocks.get(exercise_id, []),
            occurrences[exercise_id],
            len(block_rows),
        )
        occurrences[exercise_id] += 1
        exercises.append(
            WorkoutTemplateExerciseResponse(
                exercise_id=exercise_id,
                exercise_slug=first[2],
                exercise_name=first[3],
                modality=first[4],
                muscle_group=first[5],
                equipment=first[6],
                sets=[
                    WorkoutTemplateSetResponse(
                        target_reps_min=row[7],
                        target_reps_max=row[8],
                        target_duration_seconds=row[9],
                        target_distance_km=_to_optional_float(row[10]),
                        suggested_weight_kg=_to_optional_float(weight),
                    )
                    for row, weight in zip(block_rows, suggestions, strict=True)
                ],
            )
        )

    return WorkoutTemplateDetailResponse(
        id=header[0],
        name=header[1],
        exercises=exercises,
        created_at=header[2],
        updated_at=header[3],
    )


async def _resolve_and_validate_exercises(
    cur: Any,
    exercises: list[WorkoutTemplateExerciseInput],
) -> dict[UUID, Modality]:
    modality_by_id = await resolve_exercise_modalities(
        cur,
        [
            (exercise.exercise_id, ["body", "exercises", idx, "exercise_id"])
            for idx, exercise in enumerate(exercises)
        ],
    )

    # The request schema guarantees that each set has only one kind of target.
    modality_errors: list[dict[str, Any]] = []
    for exercise_idx, exercise in enumerate(exercises):
        modality = modality_by_id[exercise.exercise_id]
        for set_idx, item in enumerate(exercise.sets):
            if (modality == "strength") == (item.target_reps_min is not None):
                continue
            modality_errors.append(
                {
                    "loc": ["body", "exercises", exercise_idx, "sets", set_idx],
                    "msg": (
                        "Strength exercise requires target_reps_min and cannot include cardio targets."
                        if modality == "strength"
                        else "Cardio exercise requires a duration or distance target and cannot include repetition targets."
                    ),
                    "type": "value_error",
                }
            )
    if modality_errors:
        raise ApiError(
            status_code=422,
            code="validation_error",
            message="Template set targets do not match the exercise modality.",
            details=modality_errors,
        )
    return modality_by_id


async def _insert_template_sets(
    cur: Any,
    *,
    template_id: UUID,
    user_id: UUID,
    exercises: list[WorkoutTemplateExerciseInput],
    modality_by_id: dict[UUID, Modality],
) -> None:
    rows = [
        (
            template_id,
            user_id,
            exercise.exercise_id,
            entry_order,
            set_number,
            modality_by_id[exercise.exercise_id],
            item.target_reps_min,
            item.target_reps_max,
            item.target_duration_seconds,
            _to_optional_decimal(item.target_distance_km),
        )
        for entry_order, exercise in enumerate(exercises)
        for set_number, item in enumerate(exercise.sets, start=1)
    ]
    await cur.executemany(_INSERT_TEMPLATE_SET_SQL, rows)


@router.get(
    "/workout-templates",
    response_model=list[WorkoutTemplateSummaryResponse],
    operation_id="listWorkoutTemplates",
)
async def list_workout_templates(
    _user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> list[WorkoutTemplateSummaryResponse]:
    async with db.cursor() as cur:
        await cur.execute(_SELECT_TEMPLATE_SUMMARIES_SQL)
        headers = await cur.fetchall()
        await cur.execute(_SELECT_TEMPLATE_EXERCISE_SUMMARIES_SQL)
        exercise_rows = await cur.fetchall()

    exercises_by_template: dict[UUID, list[WorkoutTemplateExerciseSummary]] = (
        defaultdict(list)
    )
    for row in exercise_rows:
        exercises_by_template[row[0]].append(
            WorkoutTemplateExerciseSummary(
                exercise_id=row[1],
                exercise_slug=row[2],
                exercise_name=row[3],
                modality=row[4],
                muscle_group=row[5],
                equipment=row[6],
                set_count=row[7],
            )
        )

    return [
        WorkoutTemplateSummaryResponse(
            id=header[0],
            name=header[1],
            set_count=sum(ex.set_count for ex in exercises_by_template[header[0]]),
            last_used_at=header[2],
            exercises=exercises_by_template[header[0]],
            created_at=header[3],
            updated_at=header[4],
        )
        for header in headers
    ]


@router.post(
    "/workout-templates",
    response_model=WorkoutTemplateDetailResponse,
    status_code=status.HTTP_201_CREATED,
    operation_id="createWorkoutTemplate",
    responses={
        409: {"model": ErrorResponse},
    },
)
async def create_workout_template(
    payload: WorkoutTemplateWriteRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> WorkoutTemplateDetailResponse:
    async with db.cursor() as cur:
        # Count in a separate statement after the lock so READ COMMITTED observes a
        # concurrent creation that committed while this request was waiting.
        await cur.execute(_LOCK_USER_TEMPLATE_LIMIT_SQL, (user.user_id,))
        await cur.execute(_COUNT_TEMPLATES_SQL)
        count_row = await cur.fetchone()
        if count_row is None:
            raise RuntimeError("Workout template count did not return a row.")
        if count_row[0] >= _MAX_TEMPLATES_PER_USER:
            raise ConflictError(
                f"You cannot have more than {_MAX_TEMPLATES_PER_USER} workout templates."
            )

        modality_by_id = await _resolve_and_validate_exercises(cur, payload.exercises)
        try:
            await cur.execute(_INSERT_TEMPLATE_SQL, (user.user_id, payload.name))
            inserted = await cur.fetchone()
        except pg_errors.UniqueViolation as exc:
            raise ConflictError("A template with this name already exists.") from exc
        if inserted is None:
            raise RuntimeError("Workout template insert did not return an id.")
        template_id: UUID = inserted[0]

        await _insert_template_sets(
            cur,
            template_id=template_id,
            user_id=user.user_id,
            exercises=payload.exercises,
            modality_by_id=modality_by_id,
        )
        return await _build_template_detail(cur, template_id)


@router.get(
    "/workout-templates/{template_id}",
    response_model=WorkoutTemplateDetailResponse,
    operation_id="getWorkoutTemplate",
    responses={
        404: {"model": ErrorResponse},
    },
)
async def get_workout_template(
    template_id: UUID,
    _user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> WorkoutTemplateDetailResponse:
    async with db.cursor() as cur:
        return await _build_template_detail(cur, template_id)


@router.put(
    "/workout-templates/{template_id}",
    response_model=WorkoutTemplateDetailResponse,
    operation_id="updateWorkoutTemplate",
    responses={
        404: {"model": ErrorResponse},
        409: {"model": ErrorResponse},
    },
)
async def update_workout_template(
    template_id: UUID,
    payload: WorkoutTemplateWriteRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> WorkoutTemplateDetailResponse:
    async with db.cursor() as cur:
        await cur.execute(_LOCK_TEMPLATE_FOR_UPDATE_SQL, (template_id,))
        locked = await cur.fetchone()
        if locked is None:
            raise NotFoundError("Workout template not found.")

        modality_by_id = await _resolve_and_validate_exercises(cur, payload.exercises)
        try:
            await cur.execute(_UPDATE_TEMPLATE_SQL, (payload.name, template_id))
        except pg_errors.UniqueViolation as exc:
            raise ConflictError("A template with this name already exists.") from exc
        await cur.execute(_DELETE_TEMPLATE_SETS_SQL, (template_id,))
        await _insert_template_sets(
            cur,
            template_id=template_id,
            user_id=user.user_id,
            exercises=payload.exercises,
            modality_by_id=modality_by_id,
        )
        return await _build_template_detail(cur, template_id)


@router.delete(
    "/workout-templates/{template_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteWorkoutTemplate",
    responses={
        404: {"model": ErrorResponse},
    },
)
async def delete_workout_template(
    template_id: UUID,
    _user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> Response:
    async with db.cursor() as cur:
        await cur.execute(_DELETE_TEMPLATE_SQL, (template_id,))
        deleted = await cur.fetchone()
        if deleted is None:
            raise NotFoundError("Workout template not found.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
