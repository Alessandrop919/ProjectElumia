from collections.abc import Sequence
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from api.auth.dependencies import get_current_user
from api.auth.jwks import AuthenticatedUser
from api.db.session import AuthenticatedDb
from api.routers.workouts import (
    _session_type_where_clause,
    _to_optional_float,
    hydrate_session_summaries,
)
from api.schemas.errors import ErrorResponse, NotFoundError
from api.schemas.health import (
    ActivityHistoryItem,
    ActivityHistoryListResponse,
    ExternalActivityHistoryItem,
    ExternalActivityResponse,
    WorkoutActivityHistoryItem,
)
from api.schemas.workouts import SessionTypeFilter

router = APIRouter(
    prefix="/v1",
    tags=["activity-history"],
    responses={
        401: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
)

# RLS scopes every statement to the caller; the explicit owner filters add a
# second bound if a policy were misconfigured. The payload is never selected.
_SELECT_EXTERNAL_ACTIVITY_SQL = """
SELECT
    record_id,
    channel,
    activity_type,
    source_type_code,
    start_at,
    end_at,
    utc_offset_minutes,
    duration_seconds,
    distance_km,
    calories_kcal,
    heart_rate_avg,
    heart_rate_min,
    heart_rate_max
FROM app.external_activities
WHERE record_id = %s AND user_id = %s
"""

# Section 2.8: one statement pages the merged history and joins each kind's
# columns, so the page and its rows come from the same snapshot. External
# Activities have no modality and are included only for `session_type=all`.
_LIST_ACTIVITY_HISTORY_SQL = """
WITH history AS (
    SELECT 'workout'::text AS kind, s.id, s.performed_at AS occurred_at, s.user_id
    FROM app.workout_sessions s
    {session_filter}
    UNION ALL
    SELECT 'external_activity'::text, a.record_id, a.start_at, a.user_id
    FROM app.external_activities a
    WHERE %(include_external)s
),
filtered AS (
    SELECT kind, id, occurred_at
    FROM history
    WHERE user_id = %(user_id)s
),
total_cte AS (
    SELECT COUNT(*)::int AS total FROM filtered
),
paged AS (
    SELECT kind, id, occurred_at
    FROM filtered
    ORDER BY occurred_at DESC, id DESC
    LIMIT %(limit)s OFFSET %(offset)s
)
SELECT
    t.total,
    p.kind,
    p.id,
    s.title,
    s.performed_at,
    s.duration_seconds,
    s.created_at,
    s.updated_at,
    a.channel,
    a.activity_type,
    a.source_type_code,
    a.start_at,
    a.end_at,
    a.utc_offset_minutes,
    a.duration_seconds,
    a.distance_km,
    a.calories_kcal,
    a.heart_rate_avg,
    a.heart_rate_min,
    a.heart_rate_max
FROM total_cte t
LEFT JOIN paged p ON TRUE
LEFT JOIN app.workout_sessions s
  ON p.kind = 'workout' AND s.id = p.id AND s.user_id = %(user_id)s
LEFT JOIN app.external_activities a
  ON p.kind = 'external_activity' AND a.record_id = p.id AND a.user_id = %(user_id)s
ORDER BY p.occurred_at DESC NULLS LAST, p.id DESC NULLS LAST
"""


def _external_activity(row: Sequence[Any]) -> ExternalActivityResponse:
    """Build the response from `_SELECT_EXTERNAL_ACTIVITY_SQL` column order."""
    return ExternalActivityResponse(
        record_id=row[0],
        # `app.health_records.source` only allows 'samsung_health'.
        source="samsung_health",
        channel=row[1],
        activity_type=row[2],
        source_type_code=row[3],
        start_at=row[4],
        end_at=row[5],
        utc_offset_minutes=row[6],
        duration_seconds=row[7],
        distance_km=_to_optional_float(row[8]),
        calories_kcal=_to_optional_float(row[9]),
        heart_rate_avg=row[10],
        heart_rate_min=row[11],
        heart_rate_max=row[12],
    )


@router.get(
    "/external-activities/{record_id}",
    response_model=ExternalActivityResponse,
    operation_id="getExternalActivity",
    responses={404: {"model": ErrorResponse}},
)
async def get_external_activity(
    record_id: UUID,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> ExternalActivityResponse:
    async with db.cursor() as cur:
        await cur.execute(_SELECT_EXTERNAL_ACTIVITY_SQL, (record_id, user.user_id))
        row = await cur.fetchone()
    if row is None:
        # Another user's record is indistinguishable from a missing one (AC-15).
        raise NotFoundError("External activity not found.")
    return _external_activity(row)


@router.get(
    "/activity-history",
    response_model=ActivityHistoryListResponse,
    operation_id="listActivityHistory",
)
async def list_activity_history(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
    session_type: SessionTypeFilter = "all",
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0, le=9_223_372_036_854_775_807)] = 0,
) -> ActivityHistoryListResponse:
    query = _LIST_ACTIVITY_HISTORY_SQL.format(
        session_filter=_session_type_where_clause(session_type)
    )
    async with db.cursor() as cur:
        await cur.execute(
            query,
            {
                "user_id": user.user_id,
                "include_external": session_type == "all",
                "limit": limit,
                "offset": offset,
            },
        )
        rows = await cur.fetchall()
        total = int(rows[0][0]) if rows else 0
        page = [row for row in rows if row[1] is not None]
        workouts = await hydrate_session_summaries(
            cur, [(row[2], *row[3:8]) for row in page if row[1] == "workout"]
        )

    workout_by_id = {workout.id: workout for workout in workouts}
    items: list[ActivityHistoryItem] = [
        WorkoutActivityHistoryItem(kind="workout", workout=workout_by_id[row[2]])
        if row[1] == "workout"
        else ExternalActivityHistoryItem(
            kind="external_activity",
            external_activity=_external_activity((row[2], *row[8:20])),
        )
        for row in page
    ]
    return ActivityHistoryListResponse(
        items=items,
        total=total,
        limit=limit,
        offset=offset,
        has_more=(offset + len(items) < total),
    )
