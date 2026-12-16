from collections import defaultdict
from dataclasses import dataclass
from datetime import timedelta
from decimal import Decimal
from typing import Annotated, Any
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError, available_timezones

from fastapi import APIRouter, Depends, Query, Response, status
from psycopg import AsyncConnection

from api.auth.dependencies import get_current_user
from api.auth.jwks import AuthenticatedUser
from api.db.session import get_authenticated_db
from api.schemas.errors import ApiError, ErrorResponse, NotFoundError
from api.schemas.exercises import Equipment, Modality, MuscleGroup
from api.schemas.workouts import (
    LastSessionSummary,
    SessionTypeFilter,
    WorkoutDuplicateRequest,
    WorkoutSessionDetailResponse,
    WorkoutSessionExerciseSetPoint,
    WorkoutSessionExerciseSummary,
    WorkoutSessionListResponse,
    WorkoutSessionSummaryResponse,
    WorkoutSessionWriteRequest,
    WorkoutSetInput,
    WorkoutSetResponse,
    WorkoutSummaryResponse,
)

router = APIRouter(
    prefix="/v1",
    tags=["workouts"],
    responses={
        401: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
)

_AVAILABLE_TIMEZONES: frozenset[str] = frozenset(available_timezones())
_MAX_STREAK_LOOKBACK_WEEKS = 1040

_SELECT_EXERCISES_FOR_WRITE_SQL = """
SELECT id, modality, user_id
FROM app.exercises
WHERE id = ANY(%s)
"""

_LOCK_OWNED_EXERCISES_KEY_SHARE_SQL = """
SELECT id, modality
FROM app.exercises
WHERE id = ANY(%s)
ORDER BY id ASC
FOR KEY SHARE
"""

_INSERT_WORKOUT_SESSION_SQL = """
INSERT INTO app.workout_sessions (
    user_id,
    title,
    performed_at,
    duration_seconds,
    notes
)
VALUES (%s, %s, COALESCE(%s::timestamptz, now()), %s, %s)
RETURNING id
"""

_INSERT_WORKOUT_SET_SQL = """
INSERT INTO app.workout_sets (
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
    rpe
)
VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
"""

_SELECT_SESSION_DETAIL_HEADER_SQL = """
SELECT
    id,
    title,
    performed_at,
    duration_seconds,
    notes,
    created_at,
    updated_at
FROM app.workout_sessions
WHERE id = %s
"""

_LOCK_SESSION_FOR_UPDATE_SQL = """
SELECT id
FROM app.workout_sessions
WHERE id = %s
FOR UPDATE
"""

_LOCK_SESSION_FOR_DUPLICATE_SQL = """
SELECT
    title,
    duration_seconds,
    notes
FROM app.workout_sessions
WHERE id = %s
FOR SHARE
"""

_UPDATE_WORKOUT_SESSION_SQL = """
UPDATE app.workout_sessions
SET
    title = %s,
    performed_at = COALESCE(%s::timestamptz, performed_at),
    duration_seconds = %s,
    notes = %s
WHERE id = %s
"""

_DELETE_SESSION_SETS_SQL = """
DELETE FROM app.workout_sets
WHERE session_id = %s
"""

_DELETE_WORKOUT_SESSION_SQL = """
DELETE FROM app.workout_sessions
WHERE id = %s
RETURNING id
"""

_CLONE_WORKOUT_SETS_SQL = """
INSERT INTO app.workout_sets (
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
    rpe
)
SELECT
    %s,
    %s,
    exercise_id,
    entry_order,
    set_number,
    modality,
    reps,
    weight_kg,
    duration_seconds,
    distance_km,
    rpe
FROM app.workout_sets
WHERE session_id = %s
ORDER BY entry_order ASC, set_number ASC, id ASC
"""

_SELECT_SESSION_SETS_SQL = """
SELECT
    ws.id,
    ws.session_id,
    ws.exercise_id,
    e.slug,
    e.name,
    e.muscle_group,
    e.equipment,
    ws.modality,
    ws.entry_order,
    ws.set_number,
    ws.reps,
    ws.weight_kg,
    ws.duration_seconds,
    ws.distance_km,
    ws.rpe
FROM app.workout_sets ws
JOIN app.exercises e ON e.id = ws.exercise_id
WHERE ws.session_id = ANY(%s)
ORDER BY ws.session_id ASC, ws.entry_order ASC, ws.set_number ASC, ws.id ASC
"""

_SELECT_PR_WINNERS_SQL = """
SELECT DISTINCT ON (ws.exercise_id)
    ws.exercise_id,
    ws.id AS winning_set_id
FROM app.workout_sets ws
JOIN app.workout_sessions s
  ON s.id = ws.session_id
 AND s.user_id = ws.user_id
WHERE ws.exercise_id = ANY(%s)
ORDER BY
    ws.exercise_id ASC,
    CASE
        WHEN ws.modality = 'strength' THEN NULLIF(ws.weight_kg, 0)
        ELSE NULLIF(ws.distance_km, 0)
    END DESC NULLS LAST,
    CASE
        WHEN ws.modality = 'strength' THEN -ws.reps
        WHEN NULLIF(ws.distance_km, 0) IS NOT NULL THEN ws.duration_seconds
        ELSE -ws.duration_seconds
    END ASC,
    s.performed_at ASC,
    ws.entry_order ASC,
    ws.set_number ASC,
    ws.id ASC
"""

_SELECT_PROFILE_TIMEZONE_SQL = """
SELECT timezone
FROM app.profiles
WHERE id = %s
"""

_SELECT_WEEKLY_SUMMARY_METRICS_SQL = """
WITH bounds AS (
    SELECT
        %s::text AS tz,
        date_trunc('week', now() AT TIME ZONE %s)::date AS week_start
),
week_sessions AS (
    SELECT s.id
    FROM app.workout_sessions s
    CROSS JOIN bounds b
    WHERE (s.performed_at AT TIME ZONE b.tz)::date
          BETWEEN b.week_start AND (b.week_start + 6)
)
SELECT
    b.week_start,
    (b.week_start + 6) AS week_end,
    (SELECT COUNT(*)::int FROM week_sessions) AS sessions_count,
    COALESCE(
        SUM(
            CASE
                WHEN ws.modality = 'strength'
                THEN ws.reps * COALESCE(ws.weight_kg, 0)
                ELSE 0
            END
        ),
        0
    ) AS total_volume_kg,
    COALESCE(
        SUM(
            CASE
                WHEN ws.modality = 'cardio'
                THEN COALESCE(ws.distance_km, 0)
                ELSE 0
            END
        ),
        0
    ) AS total_distance_km
FROM bounds b
LEFT JOIN week_sessions w ON TRUE
LEFT JOIN app.workout_sets ws ON ws.session_id = w.id
GROUP BY b.week_start
"""

_SELECT_ACTIVE_WEEK_STARTS_SQL = """
SELECT DISTINCT date_trunc('week', s.performed_at AT TIME ZONE %s)::date AS wk
FROM app.workout_sessions s
ORDER BY wk DESC
LIMIT %s
"""

_SELECT_LAST_SESSION_HEADER_SQL = """
SELECT
    s.id,
    s.title,
    s.performed_at,
    s.duration_seconds
FROM app.workout_sessions s
ORDER BY s.performed_at DESC, s.id DESC
LIMIT 1
"""

_SELECT_CURRENT_WEEK_SET_EXERCISES_SQL = """
SELECT
    ws.id,
    ws.exercise_id
FROM app.workout_sets ws
JOIN app.workout_sessions s
  ON s.id = ws.session_id
 AND s.user_id = ws.user_id
WHERE (s.performed_at AT TIME ZONE %s)::date BETWEEN %s AND %s
"""


@dataclass(frozen=True, slots=True)
class _HydratedSetRow:
    id: UUID
    session_id: UUID
    exercise_id: UUID
    exercise_slug: str | None
    exercise_name: str
    muscle_group: MuscleGroup
    equipment: Equipment
    modality: Modality
    entry_order: int
    set_number: int
    reps: int | None
    weight_kg: Decimal | None
    duration_seconds: int | None
    distance_km: Decimal | None
    rpe: Decimal | None


def _row_to_hydrated_set(row: tuple[Any, ...]) -> _HydratedSetRow:
    return _HydratedSetRow(
        id=row[0],
        session_id=row[1],
        exercise_id=row[2],
        exercise_slug=row[3],
        exercise_name=row[4],
        muscle_group=row[5],
        equipment=row[6],
        modality=row[7],
        entry_order=row[8],
        set_number=row[9],
        reps=row[10],
        weight_kg=row[11],
        duration_seconds=row[12],
        distance_km=row[13],
        rpe=row[14],
    )


def _to_optional_float(value: Decimal | None) -> float | None:
    return float(value) if value is not None else None


def _to_optional_decimal(value: float | None) -> Decimal | None:
    return Decimal(str(value)) if value is not None else None


def _resolve_valid_timezone(raw_tz: str | None) -> str:
    if not raw_tz:
        return "UTC"
    candidate = raw_tz.strip()
    if not candidate or candidate not in _AVAILABLE_TIMEZONES:
        return "UTC"
    try:
        ZoneInfo(candidate)
    except (ZoneInfoNotFoundError, ValueError):
        return "UTC"
    return candidate


def _compute_session_metrics(
    sets: list[_HydratedSetRow],
    winning_set_ids: set[UUID],
) -> tuple[float, float, int, int, list[Modality]]:
    total_volume = Decimal(0)
    total_distance = Decimal(0)
    distinct_exercises: set[UUID] = set()
    pr_exercise_ids: set[UUID] = set()
    seen_modalities: set[Modality] = set()

    for s in sets:
        distinct_exercises.add(s.exercise_id)
        seen_modalities.add(s.modality)
        if s.id in winning_set_ids:
            pr_exercise_ids.add(s.exercise_id)
        if (
            s.modality == "strength"
            and s.reps is not None
            and s.weight_kg is not None
        ):
            total_volume += Decimal(s.reps) * s.weight_kg
        elif s.modality == "cardio" and s.distance_km is not None:
            total_distance += s.distance_km

    modalities: list[Modality] = [
        mod for mod in ("strength", "cardio") if mod in seen_modalities
    ]
    return (
        float(total_volume),
        float(total_distance),
        len(distinct_exercises),
        len(pr_exercise_ids),
        modalities,
    )


def _build_exercise_summaries(
    sets: list[_HydratedSetRow],
    winning_set_ids: set[UUID],
) -> list[WorkoutSessionExerciseSummary]:
    grouped: dict[tuple[int, UUID], list[_HydratedSetRow]] = defaultdict(list)
    for s in sets:
        grouped[(s.entry_order, s.exercise_id)].append(s)

    summaries: list[WorkoutSessionExerciseSummary] = []
    for (entry_order, exercise_id), block_sets in grouped.items():
        first = block_sets[0]
        set_points = [
            WorkoutSessionExerciseSetPoint(
                set_number=s.set_number,
                reps=s.reps,
                weight_kg=_to_optional_float(s.weight_kg),
                duration_seconds=s.duration_seconds,
                distance_km=_to_optional_float(s.distance_km),
                is_pr=(s.id in winning_set_ids),
            )
            for s in block_sets
        ]
        has_pr = any(pt.is_pr for pt in set_points)

        if first.modality == "strength":
            reps_values = [s.reps for s in block_sets if s.reps is not None]
            weight_values = [
                s.weight_kg for s in block_sets if s.weight_kg is not None
            ]
            min_reps = min(reps_values) if reps_values else None
            max_reps = max(reps_values) if reps_values else None
            top_weight_kg = float(max(weight_values)) if weight_values else None
            top_duration_seconds = None
            top_distance_km = None
        else:
            min_reps = None
            max_reps = None
            top_weight_kg = None
            duration_values = [
                s.duration_seconds
                for s in block_sets
                if s.duration_seconds is not None
            ]
            distance_values = [
                s.distance_km for s in block_sets if s.distance_km is not None
            ]
            top_duration_seconds = (
                max(duration_values) if duration_values else None
            )
            top_distance_km = (
                float(max(distance_values)) if distance_values else None
            )

        summaries.append(
            WorkoutSessionExerciseSummary(
                exercise_id=exercise_id,
                exercise_slug=first.exercise_slug,
                exercise_name=first.exercise_name,
                modality=first.modality,
                muscle_group=first.muscle_group,
                equipment=first.equipment,
                entry_order=entry_order,
                set_count=len(block_sets),
                min_reps=min_reps,
                max_reps=max_reps,
                top_weight_kg=top_weight_kg,
                top_duration_seconds=top_duration_seconds,
                top_distance_km=top_distance_km,
                has_pr=has_pr,
                sets=set_points,
            )
        )
    return summaries


async def _fetch_pr_winning_set_ids(
    cur: Any,
    exercise_ids: list[UUID],
) -> set[UUID]:
    if not exercise_ids:
        return set()
    await cur.execute(_SELECT_PR_WINNERS_SQL, (sorted(set(exercise_ids)),))
    rows = await cur.fetchall()
    return {row[1] for row in rows}


async def _fetch_sets_by_session(
    cur: Any,
    session_ids: list[UUID],
) -> tuple[dict[UUID, list[_HydratedSetRow]], list[UUID]]:
    if not session_ids:
        return {}, []
    await cur.execute(_SELECT_SESSION_SETS_SQL, (session_ids,))
    rows = await cur.fetchall()
    by_session: dict[UUID, list[_HydratedSetRow]] = defaultdict(list)
    exercise_ids: set[UUID] = set()
    for row in rows:
        hydrated = _row_to_hydrated_set(row)
        by_session[hydrated.session_id].append(hydrated)
        exercise_ids.add(hydrated.exercise_id)
    return by_session, sorted(exercise_ids)


async def _resolve_and_validate_sets(
    cur: Any,
    sets: list[WorkoutSetInput],
) -> dict[UUID, Modality]:
    unique_ids = sorted({item.exercise_id for item in sets})
    await cur.execute(_SELECT_EXERCISES_FOR_WRITE_SQL, (unique_ids,))
    rows = await cur.fetchall()
    found: dict[UUID, tuple[Modality, UUID | None]] = {
        row[0]: (row[1], row[2]) for row in rows
    }

    missing_details = [
        {
            "loc": ["body", "sets", idx, "exercise_id"],
            "msg": "Exercise was not found or is not accessible.",
            "type": "value_error",
        }
        for idx, item in enumerate(sets)
        if item.exercise_id not in found
    ]
    if missing_details:
        raise ApiError(
            status_code=422,
            code="validation_error",
            message="One or more referenced exercises do not exist or are not accessible.",
            details=missing_details,
        )

    # Lock only user-owned custom exercises FOR KEY SHARE so concurrent PUT/DELETE
    # /v1/exercises/{id} serializes cleanly. Global rows (user_id IS NULL) are
    # immutable and PostgreSQL applies the UPDATE RLS policy to FOR KEY SHARE.
    owned_ids = sorted(
        ex_id for ex_id, (_mod, owner_id) in found.items() if owner_id is not None
    )
    modality_by_id: dict[UUID, Modality] = {
        ex_id: modality for ex_id, (modality, _owner_id) in found.items()
    }
    if owned_ids:
        owned_id_set = set(owned_ids)
        await cur.execute(_LOCK_OWNED_EXERCISES_KEY_SHARE_SQL, (owned_ids,))
        locked_rows = await cur.fetchall()
        locked_modalities: dict[UUID, Modality] = {
            row[0]: row[1] for row in locked_rows
        }
        concurrently_missing = [
            {
                "loc": ["body", "sets", idx, "exercise_id"],
                "msg": "Exercise was not found or is not accessible.",
                "type": "value_error",
            }
            for idx, item in enumerate(sets)
            if item.exercise_id in owned_id_set
            and item.exercise_id not in locked_modalities
        ]
        if concurrently_missing:
            raise ApiError(
                status_code=422,
                code="validation_error",
                message="One or more referenced exercises do not exist or are not accessible.",
                details=concurrently_missing,
            )
        modality_by_id.update(locked_modalities)

    modality_errors: list[dict[str, Any]] = []
    for idx, item in enumerate(sets):
        expected_modality = modality_by_id[item.exercise_id]
        if expected_modality == "strength" and (
            item.reps is None
            or item.duration_seconds is not None
            or item.distance_km is not None
        ):
            modality_errors.append(
                {
                    "loc": ["body", "sets", idx],
                    "msg": "Strength exercise requires reps and cannot include cardio fields.",
                    "type": "value_error",
                }
            )
        elif expected_modality == "cardio" and (
            item.duration_seconds is None
            or item.reps is not None
            or item.weight_kg is not None
        ):
            modality_errors.append(
                {
                    "loc": ["body", "sets", idx],
                    "msg": "Cardio exercise requires duration_seconds and cannot include strength fields.",
                    "type": "value_error",
                }
            )

    if modality_errors:
        raise ApiError(
            status_code=422,
            code="validation_error",
            message="Workout set fields do not match the exercise modality.",
            details=modality_errors,
        )

    return modality_by_id


async def _insert_workout_sets(
    cur: Any,
    *,
    session_id: UUID,
    user_id: UUID,
    sets: list[WorkoutSetInput],
    modality_by_id: dict[UUID, Modality],
) -> None:
    rows = [
        (
            session_id,
            user_id,
            item.exercise_id,
            item.entry_order,
            item.set_number,
            modality_by_id[item.exercise_id],
            item.reps,
            _to_optional_decimal(item.weight_kg),
            item.duration_seconds,
            _to_optional_decimal(item.distance_km),
            _to_optional_decimal(item.rpe),
        )
        for item in sets
    ]
    await cur.executemany(_INSERT_WORKOUT_SET_SQL, rows)


async def _build_session_detail(
    cur: Any,
    session_id: UUID,
) -> WorkoutSessionDetailResponse:
    await cur.execute(_SELECT_SESSION_DETAIL_HEADER_SQL, (session_id,))
    header = await cur.fetchone()
    if header is None:
        raise NotFoundError("Workout session not found.")

    sets_by_session, exercise_ids = await _fetch_sets_by_session(cur, [session_id])
    session_sets = sets_by_session.get(session_id, [])
    winning_set_ids = await _fetch_pr_winning_set_ids(cur, exercise_ids)
    total_volume_kg, total_distance_km, _ex_count, pr_count, _modalities = (
        _compute_session_metrics(session_sets, winning_set_ids)
    )

    return WorkoutSessionDetailResponse(
        id=header[0],
        title=header[1],
        performed_at=header[2],
        duration_seconds=header[3],
        notes=header[4],
        total_volume_kg=total_volume_kg,
        total_distance_km=total_distance_km,
        pr_count=pr_count,
        sets=[
            WorkoutSetResponse(
                id=s.id,
                exercise_id=s.exercise_id,
                exercise_slug=s.exercise_slug,
                exercise_name=s.exercise_name,
                muscle_group=s.muscle_group,
                equipment=s.equipment,
                modality=s.modality,
                entry_order=s.entry_order,
                set_number=s.set_number,
                reps=s.reps,
                weight_kg=_to_optional_float(s.weight_kg),
                duration_seconds=s.duration_seconds,
                distance_km=_to_optional_float(s.distance_km),
                rpe=_to_optional_float(s.rpe),
                is_pr=(s.id in winning_set_ids),
            )
            for s in session_sets
        ],
        created_at=header[5],
        updated_at=header[6],
    )


def _session_type_where_clause(session_type: SessionTypeFilter) -> str:
    if session_type == "strength":
        return (
            "WHERE EXISTS (SELECT 1 FROM app.workout_sets ws WHERE ws.session_id = s.id AND ws.modality = 'strength') "
            "AND NOT EXISTS (SELECT 1 FROM app.workout_sets ws WHERE ws.session_id = s.id AND ws.modality = 'cardio')"
        )
    if session_type == "cardio":
        return (
            "WHERE EXISTS (SELECT 1 FROM app.workout_sets ws WHERE ws.session_id = s.id AND ws.modality = 'cardio') "
            "AND NOT EXISTS (SELECT 1 FROM app.workout_sets ws WHERE ws.session_id = s.id AND ws.modality = 'strength')"
        )
    if session_type == "hybrid":
        return (
            "WHERE EXISTS (SELECT 1 FROM app.workout_sets ws WHERE ws.session_id = s.id AND ws.modality = 'strength') "
            "AND EXISTS (SELECT 1 FROM app.workout_sets ws WHERE ws.session_id = s.id AND ws.modality = 'cardio')"
        )
    return ""


# Register /workouts/summary BEFORE /workouts/{session_id} so FastAPI does not
# capture "summary" as a session_id UUID path parameter.
@router.get(
    "/workouts/summary",
    response_model=WorkoutSummaryResponse,
    operation_id="getWorkoutSummary",
)
async def get_workout_summary(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncConnection[Any], Depends(get_authenticated_db)],
) -> WorkoutSummaryResponse:
    async with db.cursor() as cur:
        await cur.execute(_SELECT_PROFILE_TIMEZONE_SQL, (user.user_id,))
        tz_row = await cur.fetchone()
        tz = _resolve_valid_timezone(tz_row[0] if tz_row is not None else None)

        await cur.execute(_SELECT_WEEKLY_SUMMARY_METRICS_SQL, (tz, tz))
        metrics_row = await cur.fetchone()
        if metrics_row is None:
            raise RuntimeError("Weekly summary query did not return a row.")

        week_start_date = metrics_row[0]
        week_end_date = metrics_row[1]
        sessions_count = int(metrics_row[2])
        total_volume_kg = float(metrics_row[3])
        total_distance_km = float(metrics_row[4])

        await cur.execute(
            _SELECT_ACTIVE_WEEK_STARTS_SQL, (tz, _MAX_STREAK_LOOKBACK_WEEKS)
        )
        active_weeks = {row[0] for row in await cur.fetchall()}

        cursor_week = (
            week_start_date
            if week_start_date in active_weeks
            else week_start_date - timedelta(days=7)
        )
        weekly_streak_weeks = 0
        while cursor_week in active_weeks:
            weekly_streak_weeks += 1
            cursor_week -= timedelta(days=7)

        await cur.execute(_SELECT_LAST_SESSION_HEADER_SQL)
        last_header = await cur.fetchone()

        last_session_sets: list[_HydratedSetRow] = []
        last_exercise_ids: list[UUID] = []
        if last_header is not None:
            sets_by_session, last_exercise_ids = await _fetch_sets_by_session(
                cur, [last_header[0]]
            )
            last_session_sets = sets_by_session.get(last_header[0], [])

        week_set_pairs: list[tuple[UUID, UUID]] = []
        if sessions_count > 0:
            await cur.execute(
                _SELECT_CURRENT_WEEK_SET_EXERCISES_SQL,
                (tz, week_start_date, week_end_date),
            )
            week_set_pairs = [(row[0], row[1]) for row in await cur.fetchall()]

        pr_exercise_ids = sorted(
            {ex_id for _set_id, ex_id in week_set_pairs}
            | set(last_exercise_ids)
        )
        winning_set_ids = await _fetch_pr_winning_set_ids(cur, pr_exercise_ids)

        pr_count_this_week = len(
            {
                ex_id
                for set_id, ex_id in week_set_pairs
                if set_id in winning_set_ids
            }
        )

        last_session: LastSessionSummary | None = None
        if last_header is not None:
            (
                last_volume_kg,
                last_distance_km,
                last_ex_count,
                last_pr_count,
                last_modalities,
            ) = _compute_session_metrics(last_session_sets, winning_set_ids)
            last_session = LastSessionSummary(
                id=last_header[0],
                title=last_header[1],
                performed_at=last_header[2],
                duration_seconds=last_header[3],
                set_count=len(last_session_sets),
                exercise_count=last_ex_count,
                modalities=last_modalities,
                total_volume_kg=last_volume_kg,
                total_distance_km=last_distance_km,
                pr_count=last_pr_count,
            )

    return WorkoutSummaryResponse(
        timezone=tz,
        week_start_date=week_start_date,
        week_end_date=week_end_date,
        sessions_count=sessions_count,
        total_volume_kg=total_volume_kg,
        total_distance_km=total_distance_km,
        weekly_streak_weeks=weekly_streak_weeks,
        pr_count_this_week=pr_count_this_week,
        last_session=last_session,
    )


@router.get(
    "/workouts",
    response_model=WorkoutSessionListResponse,
    operation_id="listWorkouts",
)
async def list_workouts(
    _user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncConnection[Any], Depends(get_authenticated_db)],
    session_type: SessionTypeFilter = "all",
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0, le=9_223_372_036_854_775_807)] = 0,
) -> WorkoutSessionListResponse:
    where_clause = _session_type_where_clause(session_type)
    list_query = f"""
    WITH filtered AS (
        SELECT
            s.id,
            s.title,
            s.performed_at,
            s.duration_seconds,
            s.created_at,
            s.updated_at
        FROM app.workout_sessions s
        {where_clause}
    ),
    total_cte AS (
        SELECT COUNT(*)::int AS total FROM filtered
    ),
    paged AS (
        SELECT id, title, performed_at, duration_seconds, created_at, updated_at
        FROM filtered
        ORDER BY performed_at DESC, id DESC
        LIMIT %s OFFSET %s
    )
    SELECT
        t.total,
        p.id,
        p.title,
        p.performed_at,
        p.duration_seconds,
        p.created_at,
        p.updated_at
    FROM total_cte t
    LEFT JOIN paged p ON TRUE
    ORDER BY p.performed_at DESC NULLS LAST, p.id DESC NULLS LAST
    """

    async with db.cursor() as cur:
        await cur.execute(list_query, (limit, offset))
        rows = await cur.fetchall()

        total = int(rows[0][0]) if rows else 0
        session_headers = [row[1:] for row in rows if row[1] is not None]
        if not session_headers:
            return WorkoutSessionListResponse(
                items=[],
                total=total,
                limit=limit,
                offset=offset,
                has_more=False,
            )

        session_ids = [header[0] for header in session_headers]
        sets_by_session, exercise_ids = await _fetch_sets_by_session(
            cur, session_ids
        )
        winning_set_ids = await _fetch_pr_winning_set_ids(cur, exercise_ids)

    items: list[WorkoutSessionSummaryResponse] = []
    for header in session_headers:
        sid = header[0]
        session_sets = sets_by_session.get(sid, [])
        (
            total_volume_kg,
            total_distance_km,
            exercise_count,
            pr_count,
            modalities,
        ) = _compute_session_metrics(session_sets, winning_set_ids)
        items.append(
            WorkoutSessionSummaryResponse(
                id=sid,
                title=header[1],
                performed_at=header[2],
                duration_seconds=header[3],
                set_count=len(session_sets),
                exercise_count=exercise_count,
                modalities=modalities,
                total_volume_kg=total_volume_kg,
                total_distance_km=total_distance_km,
                pr_count=pr_count,
                exercises=_build_exercise_summaries(
                    session_sets, winning_set_ids
                ),
                created_at=header[4],
                updated_at=header[5],
            )
        )

    return WorkoutSessionListResponse(
        items=items,
        total=total,
        limit=limit,
        offset=offset,
        has_more=(offset + len(items) < total),
    )


@router.post(
    "/workouts",
    response_model=WorkoutSessionDetailResponse,
    status_code=status.HTTP_201_CREATED,
    operation_id="createWorkout",
)
async def create_workout(
    payload: WorkoutSessionWriteRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncConnection[Any], Depends(get_authenticated_db)],
) -> WorkoutSessionDetailResponse:
    async with db.cursor() as cur:
        modality_by_id = await _resolve_and_validate_sets(cur, payload.sets)
        await cur.execute(
            _INSERT_WORKOUT_SESSION_SQL,
            (
                user.user_id,
                payload.title,
                payload.performed_at,
                payload.duration_seconds,
                payload.notes,
            ),
        )
        inserted = await cur.fetchone()
        if inserted is None:
            raise RuntimeError("Workout session insert did not return an id.")
        session_id: UUID = inserted[0]

        await _insert_workout_sets(
            cur,
            session_id=session_id,
            user_id=user.user_id,
            sets=payload.sets,
            modality_by_id=modality_by_id,
        )
        return await _build_session_detail(cur, session_id)


@router.get(
    "/workouts/{session_id}",
    response_model=WorkoutSessionDetailResponse,
    operation_id="getWorkout",
    responses={
        404: {"model": ErrorResponse},
    },
)
async def get_workout(
    session_id: UUID,
    _user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncConnection[Any], Depends(get_authenticated_db)],
) -> WorkoutSessionDetailResponse:
    async with db.cursor() as cur:
        return await _build_session_detail(cur, session_id)


@router.put(
    "/workouts/{session_id}",
    response_model=WorkoutSessionDetailResponse,
    operation_id="updateWorkout",
    responses={
        404: {"model": ErrorResponse},
    },
)
async def update_workout(
    session_id: UUID,
    payload: WorkoutSessionWriteRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncConnection[Any], Depends(get_authenticated_db)],
) -> WorkoutSessionDetailResponse:
    async with db.cursor() as cur:
        await cur.execute(_LOCK_SESSION_FOR_UPDATE_SQL, (session_id,))
        locked = await cur.fetchone()
        if locked is None:
            raise NotFoundError("Workout session not found.")

        modality_by_id = await _resolve_and_validate_sets(cur, payload.sets)
        await cur.execute(
            _UPDATE_WORKOUT_SESSION_SQL,
            (
                payload.title,
                payload.performed_at,
                payload.duration_seconds,
                payload.notes,
                session_id,
            ),
        )
        await cur.execute(_DELETE_SESSION_SETS_SQL, (session_id,))
        await _insert_workout_sets(
            cur,
            session_id=session_id,
            user_id=user.user_id,
            sets=payload.sets,
            modality_by_id=modality_by_id,
        )
        return await _build_session_detail(cur, session_id)


@router.delete(
    "/workouts/{session_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteWorkout",
    responses={
        404: {"model": ErrorResponse},
    },
)
async def delete_workout(
    session_id: UUID,
    _user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncConnection[Any], Depends(get_authenticated_db)],
) -> Response:
    async with db.cursor() as cur:
        await cur.execute(_DELETE_WORKOUT_SESSION_SQL, (session_id,))
        deleted = await cur.fetchone()
        if deleted is None:
            raise NotFoundError("Workout session not found.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/workouts/{session_id}/duplicate",
    response_model=WorkoutSessionDetailResponse,
    status_code=status.HTTP_201_CREATED,
    operation_id="duplicateWorkout",
    responses={
        404: {"model": ErrorResponse},
    },
)
async def duplicate_workout(
    session_id: UUID,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncConnection[Any], Depends(get_authenticated_db)],
    payload: WorkoutDuplicateRequest | None = None,
) -> WorkoutSessionDetailResponse:
    async with db.cursor() as cur:
        await cur.execute(_LOCK_SESSION_FOR_DUPLICATE_SQL, (session_id,))
        source = await cur.fetchone()
        if source is None:
            raise NotFoundError("Workout session not found.")

        source_title, source_duration_seconds, source_notes = source
        new_title = (
            payload.title
            if payload is not None and payload.title is not None
            else source_title
        )
        new_performed_at = (
            payload.performed_at if payload is not None else None
        )

        await cur.execute(
            _INSERT_WORKOUT_SESSION_SQL,
            (
                user.user_id,
                new_title,
                new_performed_at,
                source_duration_seconds,
                source_notes,
            ),
        )
        inserted = await cur.fetchone()
        if inserted is None:
            raise RuntimeError("Workout session duplicate did not return an id.")
        new_session_id: UUID = inserted[0]

        await cur.execute(
            _CLONE_WORKOUT_SETS_SQL,
            (new_session_id, user.user_id, session_id),
        )
        return await _build_session_detail(cur, new_session_id)
