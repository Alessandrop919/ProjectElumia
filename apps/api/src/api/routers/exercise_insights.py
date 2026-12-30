from dataclasses import dataclass
from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal
from operator import itemgetter
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import AwareDatetime

from api.auth.dependencies import get_current_user
from api.auth.jwks import AuthenticatedUser
from api.db.session import AuthenticatedDb
from api.routers.workouts import _to_optional_float
from api.schemas.errors import ErrorResponse, NotFoundError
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
from api.schemas.exercises import Modality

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

_E1RM_QUANTUM = Decimal("0.01")
_PACE_QUANTUM = Decimal("0.1")
_E1RM_MAX_REPS = 12

_SELECT_EXERCISE_SQL = """
SELECT id, slug, name, modality, muscle_group, equipment, user_id
FROM app.exercises
WHERE id = %s
"""

# shortcut: every request reads all sets of one exercise for one user (about 2,000 rows for three sessions a week over five years with five sets each), upgrade to SQL window functions and SQL pagination if p95 latency of either operation exceeds 300 ms or a user exceeds 10,000 sets for one exercise.
_SELECT_EXERCISE_SETS_SQL = """
SELECT
    ws.id,
    ws.session_id,
    s.title,
    s.performed_at,
    ws.entry_order,
    ws.set_number,
    ws.reps,
    ws.weight_kg,
    ws.duration_seconds,
    ws.distance_km,
    ws.rpe
FROM app.workout_sets ws
JOIN app.workout_sessions s
  ON s.id = ws.session_id
 AND s.user_id = ws.user_id
WHERE ws.exercise_id = %s
  AND ws.user_id = %s
ORDER BY s.performed_at ASC, s.id ASC, ws.entry_order ASC, ws.set_number ASC, ws.id ASC
"""


@dataclass(frozen=True, slots=True)
class _ExerciseSetRow:
    set_id: UUID
    session_id: UUID
    session_title: str
    performed_at: datetime
    entry_order: int
    set_number: int
    reps: int | None
    weight_kg: Decimal | None
    duration_seconds: int | None
    distance_km: Decimal | None
    rpe: Decimal | None


@dataclass(frozen=True, slots=True)
class _SessionAnalysis:
    session_id: UUID
    session_title: str
    performed_at: datetime
    sets: tuple[_ExerciseSetRow, ...]
    best_set: _ExerciseSetRow
    is_record_event: bool


def _row_to_exercise(row: tuple[Any, ...]) -> ExerciseInsightsExercise:
    return ExerciseInsightsExercise(
        id=row[0],
        slug=row[1],
        name=row[2],
        modality=row[3],
        muscle_group=row[4],
        equipment=row[5],
        is_custom=(row[6] is not None),
    )


def _row_to_set(row: tuple[Any, ...]) -> _ExerciseSetRow:
    return _ExerciseSetRow(
        set_id=row[0],
        session_id=row[1],
        session_title=row[2],
        performed_at=row[3],
        entry_order=row[4],
        set_number=row[5],
        reps=row[6],
        weight_kg=row[7],
        duration_seconds=row[8],
        distance_km=row[9],
        rpe=row[10],
    )


def _set_rank_key(modality: Modality, row: _ExerciseSetRow) -> tuple[Any, ...]:
    """Return the US-0004 PR ranking key (lower sorts first), mirroring _SELECT_PR_WINNERS_SQL."""
    chrono = (row.performed_at, row.entry_order, row.set_number, row.set_id)
    if modality == "strength":
        weight = (
            row.weight_kg
            if row.weight_kg is not None and row.weight_kg > 0
            else None
        )
        return (
            weight is None,
            -weight if weight is not None else Decimal(0),
            row.reps is None,
            -(row.reps or 0),
            *chrono,
        )
    distance = (
        row.distance_km
        if row.distance_km is not None and row.distance_km > 0
        else None
    )
    return (
        distance is None,
        -distance if distance is not None else Decimal(0),
        row.duration_seconds is None,
        (row.duration_seconds or 0)
        if distance is not None
        else -(row.duration_seconds or 0),
        *chrono,
    )


def _to_history_set(row: _ExerciseSetRow, *, is_best: bool) -> ExerciseHistorySet:
    return ExerciseHistorySet(
        set_id=row.set_id,
        entry_order=row.entry_order,
        set_number=row.set_number,
        reps=row.reps,
        weight_kg=_to_optional_float(row.weight_kg),
        duration_seconds=row.duration_seconds,
        distance_km=_to_optional_float(row.distance_km),
        rpe=_to_optional_float(row.rpe),
        is_best=is_best,
    )


def _analyze_sessions(
    modality: Modality,
    rows: list[_ExerciseSetRow],
) -> list[_SessionAnalysis]:
    grouped: dict[UUID, list[_ExerciseSetRow]] = {}
    for row in rows:
        grouped.setdefault(row.session_id, []).append(row)

    sessions: list[_SessionAnalysis] = []
    running_best_key: tuple[Any, ...] | None = None
    for session_id, session_sets in grouped.items():
        best_key, best_row = min(
            ((_set_rank_key(modality, r), r) for r in session_sets),
            key=itemgetter(0),
        )
        is_record = running_best_key is None or best_key < running_best_key
        if is_record:
            running_best_key = best_key
        first = session_sets[0]
        sessions.append(
            _SessionAnalysis(
                session_id=session_id,
                session_title=first.session_title,
                performed_at=first.performed_at,
                sets=tuple(session_sets),
                best_set=best_row,
                is_record_event=is_record,
            )
        )
    return sessions


def _compute_e1rm_kg(weight_kg: Decimal | None, reps: int | None) -> Decimal | None:
    if (
        weight_kg is None
        or weight_kg <= 0
        or reps is None
        or not (1 <= reps <= _E1RM_MAX_REPS)
    ):
        return None
    raw = weight_kg if reps == 1 else (weight_kg * Decimal(30 + reps)) / Decimal(30)
    return raw.quantize(_E1RM_QUANTUM, rounding=ROUND_HALF_UP)


def _build_strength_insights(rows: list[_ExerciseSetRow]) -> StrengthInsights:
    weights = [
        r.weight_kg for r in rows if r.weight_kg is not None and r.weight_kg > 0
    ]
    reps_values = [r.reps for r in rows if r.reps is not None]
    e1rms = [
        e1rm
        for r in rows
        if (e1rm := _compute_e1rm_kg(r.weight_kg, r.reps)) is not None
    ]
    return StrengthInsights(
        heaviest_weight_kg=float(max(weights)) if weights else None,
        max_reps=max(reps_values) if reps_values else None,
        best_e1rm_kg=float(max(e1rms)) if e1rms else None,
    )


def _build_cardio_insights(rows: list[_ExerciseSetRow]) -> CardioInsights:
    distances = [
        r.distance_km
        for r in rows
        if r.distance_km is not None and r.distance_km > 0
    ]
    durations = [
        r.duration_seconds for r in rows if r.duration_seconds is not None
    ]
    paces = [
        (Decimal(r.duration_seconds) / r.distance_km).quantize(
            _PACE_QUANTUM, rounding=ROUND_HALF_UP
        )
        for r in rows
        if r.duration_seconds is not None
        and r.duration_seconds > 0
        and r.distance_km is not None
        and r.distance_km > 0
    ]
    return CardioInsights(
        longest_distance_km=float(max(distances)) if distances else None,
        longest_duration_seconds=max(durations) if durations else None,
        best_pace_seconds_per_km=float(min(paces)) if paces else None,
    )


async def _fetch_exercise_and_sets(
    cur: Any,
    exercise_id: UUID,
    user_id: UUID,
) -> tuple[ExerciseInsightsExercise, list[_ExerciseSetRow]]:
    await cur.execute(_SELECT_EXERCISE_SQL, (exercise_id,))
    exercise_row = await cur.fetchone()
    if exercise_row is None:
        raise NotFoundError("Exercise not found.")
    exercise = _row_to_exercise(exercise_row)

    await cur.execute(_SELECT_EXERCISE_SETS_SQL, (exercise_id, user_id))
    set_rows = [_row_to_set(row) for row in await cur.fetchall()]
    return exercise, set_rows


@router.get(
    "/exercises/{exercise_id}/insights",
    response_model=ExerciseInsightsResponse,
    operation_id="getExerciseInsights",
    responses={
        404: {"model": ErrorResponse},
    },
)
async def get_exercise_insights(
    exercise_id: UUID,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> ExerciseInsightsResponse:
    async with db.cursor() as cur:
        exercise, set_rows = await _fetch_exercise_and_sets(
            cur, exercise_id, user.user_id
        )

    sessions = _analyze_sessions(exercise.modality, set_rows)
    record_events = [
        ExerciseRecordEvent(
            session_id=session.session_id,
            session_title=session.session_title,
            performed_at=session.performed_at,
            record_set=_to_history_set(session.best_set, is_best=True),
        )
        for session in sessions
        if session.is_record_event
    ]

    return ExerciseInsightsResponse(
        exercise=exercise,
        session_count=len(sessions),
        first_performed_at=sessions[0].performed_at if sessions else None,
        last_performed_at=sessions[-1].performed_at if sessions else None,
        strength=(
            _build_strength_insights(set_rows)
            if exercise.modality == "strength"
            else None
        ),
        cardio=(
            _build_cardio_insights(set_rows)
            if exercise.modality == "cardio"
            else None
        ),
        record_events=record_events,
    )


@router.get(
    "/exercises/{exercise_id}/history",
    response_model=ExerciseHistoryResponse,
    operation_id="listExerciseHistory",
    responses={
        404: {"model": ErrorResponse},
    },
)
async def list_exercise_history(
    exercise_id: UUID,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0, le=9_223_372_036_854_775_807)] = 0,
    until: Annotated[AwareDatetime | None, Query()] = None,
) -> ExerciseHistoryResponse:
    async with db.cursor() as cur:
        exercise, set_rows = await _fetch_exercise_and_sets(
            cur, exercise_id, user.user_id
        )

    sessions = _analyze_sessions(exercise.modality, set_rows)
    if until is not None:
        sessions = [
            session for session in sessions if session.performed_at <= until
        ]
    total = len(sessions)
    page = sessions[::-1][offset : offset + limit] if offset < total else []
    items = [
        ExerciseHistoryEntry(
            session_id=session.session_id,
            session_title=session.session_title,
            performed_at=session.performed_at,
            is_record_event=session.is_record_event,
            sets=[
                _to_history_set(
                    row, is_best=(row.set_id == session.best_set.set_id)
                )
                for row in session.sets
            ],
        )
        for session in page
    ]
    return ExerciseHistoryResponse(
        items=items,
        total=total,
        limit=limit,
        offset=offset,
        has_more=(offset + len(items) < total),
    )
