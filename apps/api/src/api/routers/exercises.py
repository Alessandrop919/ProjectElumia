from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status
from psycopg import errors as pg_errors
from pydantic import AfterValidator

from api.auth.dependencies import get_current_user
from api.auth.jwks import AuthenticatedUser
from api.db.session import AuthenticatedDb
from api.schemas.errors import (
    ConflictError,
    ErrorResponse,
    ForbiddenError,
    NotFoundError,
)
from api.schemas.exercises import (
    ExerciseResponse,
    ExerciseScope,
    ExerciseWriteRequest,
    Modality,
    MuscleGroup,
)

router = APIRouter(
    prefix="/v1",
    tags=["exercises"],
    responses={
        401: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
)

_SELECT_EXERCISES_BASE_SQL = """
SELECT
    e.id,
    e.slug,
    e.name,
    e.modality,
    e.muscle_group,
    e.equipment,
    (e.user_id IS NOT NULL) AS is_custom,
    EXISTS (
        SELECT 1
        FROM app.workout_sets ws
        WHERE ws.exercise_id = e.id
    ) OR EXISTS (
        SELECT 1
        FROM app.workout_template_sets ts
        WHERE ts.exercise_id = e.id
    ) AS is_in_use,
    e.created_at,
    e.updated_at
FROM app.exercises e
"""

_INSERT_EXERCISE_SQL = """
INSERT INTO app.exercises (
    user_id,
    slug,
    name,
    modality,
    muscle_group,
    equipment
)
VALUES (%s, NULL, %s, %s, %s, %s)
RETURNING
    id,
    slug,
    name,
    modality,
    muscle_group,
    equipment,
    (user_id IS NOT NULL) AS is_custom,
    FALSE AS is_in_use,
    created_at,
    updated_at
"""

_SELECT_EXERCISE_OWNER_SQL = """
SELECT user_id
FROM app.exercises
WHERE id = %s
"""

_LOCK_OWNED_EXERCISE_SQL = """
SELECT modality
FROM app.exercises
WHERE id = %s
FOR UPDATE
"""

_CHECK_EXERCISE_IN_USE_SQL = """
SELECT EXISTS (
    SELECT 1
    FROM app.workout_sets
    WHERE exercise_id = %s
) OR EXISTS (
    SELECT 1
    FROM app.workout_template_sets
    WHERE exercise_id = %s
)
"""

_UPDATE_EXERCISE_SQL = """
UPDATE app.exercises
SET
    name = %s,
    modality = %s,
    muscle_group = %s,
    equipment = %s
WHERE id = %s
RETURNING
    id,
    slug,
    name,
    modality,
    muscle_group,
    equipment,
    (user_id IS NOT NULL) AS is_custom,
    EXISTS (
        SELECT 1
        FROM app.workout_sets ws
        WHERE ws.exercise_id = app.exercises.id
    ) OR EXISTS (
        SELECT 1
        FROM app.workout_template_sets ts
        WHERE ts.exercise_id = app.exercises.id
    ) AS is_in_use,
    created_at,
    updated_at
"""

_DELETE_EXERCISE_SQL = """
DELETE FROM app.exercises
WHERE id = %s
RETURNING id
"""


def _validate_search_query(value: str | None) -> str | None:
    if value is not None and "\x00" in value:
        raise ValueError("search must not contain NUL bytes.")
    return value


SearchQueryParam = Annotated[
    str | None,
    Query(max_length=120),
    AfterValidator(_validate_search_query),
]


def _row_to_exercise(row: tuple[Any, ...]) -> ExerciseResponse:
    return ExerciseResponse(
        id=row[0],
        slug=row[1],
        name=row[2],
        modality=row[3],
        muscle_group=row[4],
        equipment=row[5],
        is_custom=row[6],
        is_in_use=row[7],
        created_at=row[8],
        updated_at=row[9],
    )


async def _assert_owned_exercise(
    cur: Any,
    exercise_id: UUID,
    *,
    global_forbidden_message: str,
) -> None:
    """Verify the target exercise is visible under RLS and user-owned (not global)."""
    # Query without FOR UPDATE first because PostgreSQL RLS applies the UPDATE policy to
    # FOR UPDATE, which would filter out global catalog rows (user_id IS NULL) as 404.
    await cur.execute(_SELECT_EXERCISE_OWNER_SQL, (exercise_id,))
    owner_row = await cur.fetchone()
    if owner_row is None:
        raise NotFoundError("Exercise not found.")
    if owner_row[0] is None:
        raise ForbiddenError(global_forbidden_message)


@router.get(
    "/exercises",
    response_model=list[ExerciseResponse],
    operation_id="listExercises",
)
async def list_exercises(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
    modality: Modality | None = None,
    muscle_group: MuscleGroup | None = None,
    scope: ExerciseScope = "all",
    search: SearchQueryParam = None,
) -> list[ExerciseResponse]:
    conditions: list[str] = []
    params: list[Any] = []

    if modality is not None:
        conditions.append("e.modality = %s")
        params.append(modality)

    if muscle_group is not None:
        conditions.append("e.muscle_group = %s")
        params.append(muscle_group)

    if scope == "catalog":
        conditions.append("e.user_id IS NULL")
    elif scope == "custom":
        conditions.append("e.user_id = %s")
        params.append(user.user_id)

    trimmed_search = search.strip() if search is not None else ""
    if trimmed_search:
        escaped_search = (
            trimmed_search.replace("!", "!!")
            .replace("%", "!%")
            .replace("_", "!_")
        )
        conditions.append("e.name ILIKE %s ESCAPE '!'")
        params.append(f"%{escaped_search}%")

    where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    query = (
        f"{_SELECT_EXERCISES_BASE_SQL}"
        f"{where_clause}\n"
        "ORDER BY (e.user_id IS NOT NULL) ASC, lower(btrim(e.name)) ASC, e.id ASC\n"
    )

    async with db.cursor() as cur:
        await cur.execute(query, tuple(params))
        rows = await cur.fetchall()

    return [_row_to_exercise(row) for row in rows]


@router.post(
    "/exercises",
    response_model=ExerciseResponse,
    status_code=status.HTTP_201_CREATED,
    operation_id="createExercise",
    responses={
        409: {"model": ErrorResponse},
    },
)
async def create_exercise(
    payload: ExerciseWriteRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> ExerciseResponse:
    async with db.cursor() as cur:
        try:
            await cur.execute(
                _INSERT_EXERCISE_SQL,
                (
                    user.user_id,
                    payload.name,
                    payload.modality,
                    payload.muscle_group,
                    payload.equipment,
                ),
            )
            row = await cur.fetchone()
        except pg_errors.UniqueViolation as exc:
            raise ConflictError("An exercise with this name already exists.") from exc

    if row is None:
        raise RuntimeError("Exercise insert did not return a row.")

    return _row_to_exercise(row)


@router.put(
    "/exercises/{exercise_id}",
    response_model=ExerciseResponse,
    operation_id="updateExercise",
    responses={
        403: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
        409: {"model": ErrorResponse},
    },
)
async def update_exercise(
    exercise_id: UUID,
    payload: ExerciseWriteRequest,
    _user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> ExerciseResponse:
    async with db.cursor() as cur:
        await _assert_owned_exercise(
            cur,
            exercise_id,
            global_forbidden_message="Global catalog exercises cannot be modified.",
        )

        # Lock the owned row FOR UPDATE before checking its usage so concurrent
        # session and template writes (which take FOR KEY SHARE via FK) serialize cleanly.
        await cur.execute(_LOCK_OWNED_EXERCISE_SQL, (exercise_id,))
        locked_row = await cur.fetchone()
        if locked_row is None:
            raise NotFoundError("Exercise not found.")
        current_modality = locked_row[0]

        # Execute the usage check in a separate statement after FOR UPDATE so READ COMMITTED
        # observes any concurrent set insert that committed while waiting on the lock.
        await cur.execute(_CHECK_EXERCISE_IN_USE_SQL, (exercise_id, exercise_id))
        in_use_row = await cur.fetchone()
        is_in_use = bool(in_use_row[0]) if in_use_row is not None else False

        if payload.modality != current_modality and is_in_use:
            raise ConflictError(
                "Cannot change modality of an exercise that is already used in workout sessions or templates."
            )

        try:
            await cur.execute(
                _UPDATE_EXERCISE_SQL,
                (
                    payload.name,
                    payload.modality,
                    payload.muscle_group,
                    payload.equipment,
                    exercise_id,
                ),
            )
            updated_row = await cur.fetchone()
        except pg_errors.UniqueViolation as exc:
            raise ConflictError("An exercise with this name already exists.") from exc

    if updated_row is None:
        raise RuntimeError("Exercise update did not return a row.")

    return _row_to_exercise(updated_row)


@router.delete(
    "/exercises/{exercise_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteExercise",
    responses={
        403: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
        409: {"model": ErrorResponse},
    },
)
async def delete_exercise(
    exercise_id: UUID,
    _user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> Response:
    async with db.cursor() as cur:
        await _assert_owned_exercise(
            cur,
            exercise_id,
            global_forbidden_message="Global catalog exercises cannot be deleted.",
        )

        try:
            await cur.execute(_DELETE_EXERCISE_SQL, (exercise_id,))
            deleted_row = await cur.fetchone()
        except pg_errors.ForeignKeyViolation as exc:
            raise ConflictError(
                "Cannot delete an exercise that is used in existing workout sessions or templates."
            ) from exc

    if deleted_row is None:
        raise NotFoundError("Exercise not found.")

    return Response(status_code=status.HTTP_204_NO_CONTENT)
