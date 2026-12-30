import logging
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Annotated, Any
from uuid import UUID
from zoneinfo import ZoneInfo

import psycopg
from fastapi import APIRouter, Depends, Query, Response, status

from api.auth.dependencies import get_current_user
from api.auth.jwks import AuthenticatedUser
from api.db.session import AuthenticatedDb
from api.routers.exercise_references import resolve_exercise_modalities
from api.schemas.errors import ApiError, ErrorResponse, NotFoundError
from api.schemas.exercises import Equipment, Modality, MuscleGroup
from api.schemas.workouts import (
    LastSessionSummary,
    SessionTypeFilter,
    WorkoutDuplicateRequest,
    WorkoutSessionCreateRequest,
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
from api.services.energy import estimate_session_calories
from api.services.timezones import resolve_valid_timezone
from api.services.weeks import resolve_week_start

logger = logging.getLogger(__name__)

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

_MAX_STREAK_LOOKBACK_WEEKS = 1040

_INSERT_WORKOUT_SESSION_SQL = """
INSERT INTO app.workout_sessions (
    user_id,
    title,
    performed_at,
    duration_seconds,
    notes,
    template_id
)
VALUES (%s, %s, COALESCE(%s::timestamptz, now()), %s, %s, %s)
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
    updated_at,
    template_id
FROM app.workout_sessions
WHERE id = %s
"""

_LOCK_ORIGIN_TEMPLATE_SQL = """
SELECT id
FROM app.workout_templates
WHERE id = %s
FOR KEY SHARE
"""

_SELECT_SESSION_ORIGIN_SQL = """
SELECT template_id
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
    notes,
    template_id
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

_SELECT_BODY_WEIGHT_SQL = """
SELECT weight_kg
FROM app.body_data
WHERE user_id = %s
"""

_SELECT_PREVIOUS_TEMPLATE_VOLUME_SQL = """
WITH prev_session AS (
    SELECT s.id
    FROM app.workout_sessions s
    WHERE s.template_id = %s
      AND s.user_id = %s
      AND (
          s.performed_at < %s
          OR (s.performed_at = %s AND s.id < %s)
      )
    ORDER BY s.performed_at DESC, s.id DESC
    LIMIT 1
)
SELECT
    COALESCE(
        SUM(
            CASE
                WHEN ws.modality = 'strength'
                     AND ws.reps IS NOT NULL
                     AND ws.weight_kg IS NOT NULL
                THEN ws.reps * ws.weight_kg
                ELSE 0
            END
        ),
        0
    ) AS previous_volume_kg
FROM prev_session p
LEFT JOIN app.workout_sets ws
  ON ws.session_id = p.id
 AND ws.user_id = %s
GROUP BY p.id
"""

_SELECT_WEEKLY_SUMMARY_METRICS_SQL = """
WITH bounds AS (
    SELECT
        %s::text AS tz,
        %s::date AS week_start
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
WHERE (s.performed_at AT TIME ZONE %s)::date <= %s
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
    modality_by_id = await resolve_exercise_modalities(
        cur,
        [
            (item.exercise_id, ["body", "sets", idx, "exercise_id"])
            for idx, item in enumerate(sets)
        ],
    )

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


async def _lock_origin_template(
    cur: Any,
    template_id: UUID | None,
) -> UUID | None:
    """Lock the origin template against deletion, or return None if it is unavailable.

    RLS hides other users' templates, so they are indistinguishable from deleted ones.
    """
    if template_id is None:
        return None
    await cur.execute(_LOCK_ORIGIN_TEMPLATE_SQL, (template_id,))
    locked = await cur.fetchone()
    return locked[0] if locked is not None else None


async def _fetch_caller_body_weight_kg(
    cur: Any,
    user_id: UUID,
) -> Decimal | None:
    try:
        await cur.execute(_SELECT_BODY_WEIGHT_SQL, (user_id,))
        row = await cur.fetchone()
    except psycopg.Error as exc:
        # Driver messages can quote failing row values; log only PostgreSQL SQLSTATE.
        logger.error("Body weight read failed (sqlstate=%s)", exc.sqlstate)
        raise ApiError(
            status_code=500,
            code="internal_error",
            message="An unexpected internal error occurred.",
        ) from None
    return row[0] if row is not None else None


async def _fetch_previous_template_volume_kg(
    cur: Any,
    *,
    template_id: UUID | None,
    user_id: UUID,
    performed_at: datetime,
    session_id: UUID,
) -> float | None:
    if template_id is None:
        return None
    await cur.execute(
        _SELECT_PREVIOUS_TEMPLATE_VOLUME_SQL,
        (
            template_id,
            user_id,
            performed_at,
            performed_at,
            session_id,
            user_id,
        ),
    )
    row = await cur.fetchone()
    if row is None or row[0] is None or row[0] <= 0:
        return None
    return float(row[0])


async def _build_session_detail(
    cur: Any,
    session_id: UUID,
    user_id: UUID,
) -> WorkoutSessionDetailResponse:
    await cur.execute(_SELECT_SESSION_DETAIL_HEADER_SQL, (session_id,))
    header = await cur.fetchone()
    if header is None:
        raise NotFoundError("Workout session not found.")

    sets_by_session, exercise_ids = await _fetch_sets_by_session(cur, [session_id])
    session_sets = sets_by_session.get(session_id, [])
    winning_set_ids = await _fetch_pr_winning_set_ids(cur, exercise_ids)
    total_volume_kg, total_distance_km, _ex_count, pr_count, modalities = (
        _compute_session_metrics(session_sets, winning_set_ids)
    )

    performed_at: datetime = header[2]
    duration_seconds: int | None = header[3]
    template_id: UUID | None = header[7]
    body_weight_kg: Decimal | None = None
    if duration_seconds is not None and duration_seconds > 0 and modalities:
        body_weight_kg = await _fetch_caller_body_weight_kg(cur, user_id)

    previous_template_volume_kg = await _fetch_previous_template_volume_kg(
        cur,
        template_id=template_id,
        user_id=user_id,
        performed_at=performed_at,
        session_id=header[0],
    )

    rpe_values = [s.rpe for s in session_sets if s.rpe is not None]
    avg_rpe = (
        sum(rpe_values, Decimal(0)) / Decimal(len(rpe_values))
        if rpe_values
        else None
    )
    calories = estimate_session_calories(
        duration_seconds=duration_seconds,
        modalities=modalities,
        avg_rpe=avg_rpe,
        weight_kg=body_weight_kg,
    )

    return WorkoutSessionDetailResponse(
        id=header[0],
        template_id=template_id,
        title=header[1],
        performed_at=performed_at,
        duration_seconds=duration_seconds,
        notes=header[4],
        total_volume_kg=total_volume_kg,
        total_distance_km=total_distance_km,
        pr_count=pr_count,
        estimated_kcal=calories.estimated_kcal,
        calories_missing_weight_only=calories.calories_missing_weight_only,
        previous_template_volume_kg=previous_template_volume_kg,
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


async def hydrate_session_summaries(
    cur: Any,
    session_headers: Sequence[Sequence[Any]],
) -> list[WorkoutSessionSummaryResponse]:
    """Build history cards, in the given order, from session header rows.

    Each header is `(id, title, performed_at, duration_seconds, created_at,
    updated_at)`. Shared by `listWorkouts` and `listActivityHistory`.
    """
    session_ids = [header[0] for header in session_headers]
    sets_by_session, exercise_ids = await _fetch_sets_by_session(cur, session_ids)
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
    return items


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


def _utc_now() -> datetime:
    """Current UTC instant (module-level so tests can pin the clock)."""
    return datetime.now(UTC)


# Register /workouts/summary BEFORE /workouts/{session_id} so FastAPI does not
# capture "summary" as a session_id UUID path parameter.
@router.get(
    "/workouts/summary",
    response_model=WorkoutSummaryResponse,
    operation_id="getWorkoutSummary",
)
async def get_workout_summary(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
    week_start: Annotated[
        date | None,
        Query(description="Monday of the week; defaults to the current ISO week."),
    ] = None,
) -> WorkoutSummaryResponse:
    async with db.cursor() as cur:
        await cur.execute(_SELECT_PROFILE_TIMEZONE_SQL, (user.user_id,))
        tz_row = await cur.fetchone()
        tz = resolve_valid_timezone(tz_row[0] if tz_row is not None else None)
        today = _utc_now().astimezone(ZoneInfo(tz)).date()
        chosen_week_start = resolve_week_start(week_start, today)

        await cur.execute(
            _SELECT_WEEKLY_SUMMARY_METRICS_SQL, (tz, chosen_week_start)
        )
        metrics_row = await cur.fetchone()
        if metrics_row is None:
            raise RuntimeError("Weekly summary query did not return a row.")

        week_start_date = metrics_row[0]
        week_end_date = metrics_row[1]
        sessions_count = int(metrics_row[2])
        total_volume_kg = float(metrics_row[3])
        total_distance_km = float(metrics_row[4])

        await cur.execute(
            _SELECT_ACTIVE_WEEK_STARTS_SQL,
            (tz, tz, week_end_date, _MAX_STREAK_LOOKBACK_WEEKS),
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
    db: AuthenticatedDb,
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

        items = await hydrate_session_summaries(cur, session_headers)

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
    payload: WorkoutSessionCreateRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> WorkoutSessionDetailResponse:
    async with db.cursor() as cur:
        # A missing origin must not cost the user a completed workout.
        template_id = await _lock_origin_template(cur, payload.template_id)
        modality_by_id = await _resolve_and_validate_sets(cur, payload.sets)
        await cur.execute(
            _INSERT_WORKOUT_SESSION_SQL,
            (
                user.user_id,
                payload.title,
                payload.performed_at,
                payload.duration_seconds,
                payload.notes,
                template_id,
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
        return await _build_session_detail(cur, session_id, user.user_id)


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
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> WorkoutSessionDetailResponse:
    async with db.cursor() as cur:
        return await _build_session_detail(cur, session_id, user.user_id)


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
    db: AuthenticatedDb,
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
        return await _build_session_detail(cur, session_id, user.user_id)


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
    db: AuthenticatedDb,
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
    db: AuthenticatedDb,
    payload: WorkoutDuplicateRequest | None = None,
) -> WorkoutSessionDetailResponse:
    async with db.cursor() as cur:
        # Template deletion locks the template, then its linked sessions. Use the same
        # order, reading the origin without a lock first, so the two cannot deadlock.
        await cur.execute(_SELECT_SESSION_ORIGIN_SQL, (session_id,))
        origin = await cur.fetchone()
        locked_template_id = await _lock_origin_template(
            cur, origin[0] if origin is not None else None
        )

        await cur.execute(_LOCK_SESSION_FOR_DUPLICATE_SQL, (session_id,))
        source = await cur.fetchone()
        if source is None:
            raise NotFoundError("Workout session not found.")

        source_title, source_duration_seconds, source_notes, source_template_id = source
        # The origin may have changed since the unlocked read. Copy it only if its
        # template is locked: locking another one now would break the lock order.
        new_template_id = (
            source_template_id if source_template_id == locked_template_id else None
        )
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
                new_template_id,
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
        return await _build_session_detail(cur, new_session_id, user.user_id)
