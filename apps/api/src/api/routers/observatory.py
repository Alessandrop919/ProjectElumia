"""Weekly Observatory Briefing router (US-0028): reads for the Alignment Score.

Weeks are ISO weeks in the user's validated `app.profiles.timezone`. Scoring lives in
`services/observatory_scoring.py`.
"""

import logging
from collections import defaultdict
from dataclasses import asdict, dataclass
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from typing import Annotated, Any
from uuid import UUID
from zoneinfo import ZoneInfo

import psycopg
from fastapi import APIRouter, Depends, Query

from api.auth.dependencies import get_current_user
from api.auth.jwks import AuthenticatedUser
from api.db.session import AuthenticatedDb
from api.routers.nutrition_diary import (
    _ENTRY_COLUMNS,
    _fetch_targets,
    _row_contribution,
)
from api.routers.workouts import hydrate_session_summaries
from api.schemas.errors import ApiError, ErrorResponse
from api.schemas.nutrition import sum_nutrition_totals
from api.schemas.observatory import (
    BriefingDayExternalActivityResponse,
    BriefingDayNutritionResponse,
    BriefingDayRecoveryResponse,
    BriefingDayResponse,
    BriefingDayWorkoutResponse,
    BriefingHrvResponse,
    BriefingNutritionResponse,
    BriefingRecoveryResponse,
    BriefingSleepResponse,
    BriefingStepsResponse,
    BriefingTrainingResponse,
    WeeklyObservatoryBriefingResponse,
)
from api.schemas.workouts import WorkoutSessionSummaryResponse
from api.services.observatory_scoring import (
    DayInput,
    NutritionTargets,
    WeekInput,
    WeekScores,
    daily_steps,
    merge_sleep_minutes,
    score_change,
    score_week,
)
from api.services.timezones import resolve_valid_timezone

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/v1/observatory",
    tags=["observatory"],
    responses={
        401: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
)

_FIRST_WEEK_START = date(2000, 1, 3)
_WEEK = timedelta(days=7)

_SELECT_PROFILE_SQL = """
SELECT timezone, weekly_workout_target, daily_step_target
FROM app.profiles
WHERE id = %s
"""
# Column defaults of app.profiles, for a user without a profile row.
_DEFAULT_PROFILE = (None, 4, 8000)

# Column order required by `hydrate_session_summaries`.
_SELECT_SESSIONS_SQL = """
SELECT id, title, performed_at, duration_seconds, created_at, updated_at
FROM app.workout_sessions
WHERE user_id = %s AND performed_at >= %s AND performed_at < %s
ORDER BY performed_at ASC, id ASC
"""

_SELECT_HAS_EARLIER_SESSION_SQL = """
SELECT EXISTS (
    SELECT 1
    FROM app.workout_sessions
    WHERE user_id = %s AND performed_at < %s
)
"""

# Column order required by `_row_contribution`.
_SELECT_ENTRIES_SQL = f"""
SELECT {_ENTRY_COLUMNS}
FROM app.nutrition_diary_entries
WHERE user_id = %s AND entry_date >= %s AND entry_date < %s
"""

_SLEEP_DATA_TYPE = "com.samsung.shealth.sleep"
_STEPS_DATA_TYPE = "com.samsung.shealth.step_daily_trend"

# shortcut: health reads scan all of a user's rows in three categories; upgrade trigger:
# p95 of getWeeklyObservatoryBriefing over 150 ms on the hosted database, then request
# approval for the index in the US-0028 design, Section 1.2.
_SELECT_SLEEP_AND_STEPS_SQL = """
SELECT
    data_type,
    start_at,
    end_at,
    utc_offset_minutes,
    CASE WHEN data_type = %(steps_type)s THEN payload #>> '{row,count}' END
FROM app.health_records
WHERE user_id = %(user_id)s AND source = 'samsung_health' AND channel = 'export'
  AND data_type IN (%(sleep_type)s, %(steps_type)s)
  AND start_at >= %(from_at)s AND start_at < %(until_at)s
"""

# Daily RMSSD medians. Missing or malformed fields give no value, never an error.
_SELECT_HRV_SQL = """
SELECT
    ((COALESCE(r.end_at, r.start_at) AT TIME ZONE 'UTC')
        + make_interval(mins => r.utc_offset_minutes))::date AS day,
    percentile_disc(0.5) WITHIN GROUP (ORDER BY v.rmssd) AS rmssd_ms
FROM app.health_records r
CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(r.payload #> '{files,binning_data}') = 'array'
         THEN r.payload #> '{files,binning_data}' ELSE '[]'::jsonb END
) AS b(bin)
CROSS JOIN LATERAL (
    SELECT CASE WHEN jsonb_typeof(b.bin -> 'rmssd') = 'number'
                THEN (b.bin ->> 'rmssd')::numeric END
) AS v(rmssd)
WHERE r.user_id = %(user_id)s AND r.source = 'samsung_health' AND r.channel = 'export'
  AND r.data_type = 'com.samsung.health.hrv'
  AND r.start_at >= %(from_at)s AND r.start_at < %(until_at)s
  AND r.utc_offset_minutes IS NOT NULL
  AND v.rmssd BETWEEN 1 AND 300
GROUP BY 1
"""

_SELECT_EXTERNAL_ACTIVITIES_SQL = """
SELECT record_id, activity_type, duration_seconds, start_at, utc_offset_minutes
FROM app.external_activities
WHERE user_id = %(user_id)s
  AND start_at >= %(from_at)s AND start_at < %(until_at)s
ORDER BY start_at ASC, record_id ASC
"""


def _utc_now() -> datetime:
    """Current UTC instant (module-level so tests can pin the clock)."""
    return datetime.now(UTC)


def _resolve_week_start(week_start: date | None, today: date) -> date:
    current = today - timedelta(days=today.weekday())
    if week_start is None:
        return current
    if week_start.weekday() != 0 or not _FIRST_WEEK_START <= week_start <= current:
        message = (
            f"week_start must be a Monday from {_FIRST_WEEK_START} to the current week."
        )
        raise ApiError(
            status_code=422,
            code="validation_error",
            message=message,
            details=[
                {"loc": ["query", "week_start"], "msg": message, "type": "value_error"}
            ],
        )
    return week_start


def _day_start_utc(day: date, zone: ZoneInfo) -> datetime:
    return datetime.combine(day, time.min, zone).astimezone(UTC)


def _week_days(monday: date) -> list[date]:
    return [monday + timedelta(days=offset) for offset in range(7)]


def _recorded_day(instant: datetime, offset_minutes: int) -> date:
    """Calendar day of an instant in the local time recorded with it (T1)."""
    return (instant.astimezone(UTC) + timedelta(minutes=offset_minutes)).date()


@dataclass(frozen=True)
class _HealthDays:
    """Health data by calendar day, including days outside the two weeks."""

    sleep_minutes: dict[date, int | None]
    steps: dict[date, int | None]
    hrv: dict[date, Decimal]
    external_activities: dict[date, list[BriefingDayExternalActivityResponse]]


async def _fetch_health_days(
    cur: psycopg.AsyncCursor[Any], user_id: UUID, monday: date
) -> _HealthDays:
    """Read the week of `monday`, the previous one, and the HRV baseline days."""

    def params(from_day: date) -> dict[str, Any]:
        # The extra days around the weeks cover UTC offsets and sleep across midnight.
        return {
            "user_id": user_id,
            "from_at": datetime.combine(from_day, time.min, UTC),
            "until_at": datetime.combine(monday + timedelta(days=9), time.min, UTC),
        }

    previous_monday = monday - _WEEK
    sleep: dict[date, list[tuple[datetime, datetime]]] = defaultdict(list)
    step_counts: dict[date, list[str | None]] = defaultdict(list)
    activities: dict[date, list[BriefingDayExternalActivityResponse]] = defaultdict(
        list
    )
    try:
        await cur.execute(
            _SELECT_SLEEP_AND_STEPS_SQL,
            params(previous_monday - timedelta(days=2))
            | {"sleep_type": _SLEEP_DATA_TYPE, "steps_type": _STEPS_DATA_TYPE},
        )
        for data_type, start_at, end_at, offset, count in await cur.fetchall():
            if data_type == _STEPS_DATA_TYPE:
                # T2: the calendar day is stored as midnight UTC.
                # shortcut: steps of the export day may be partial; upgrade trigger: users
                # report low scores on export days, or US-0018 brings daily sync.
                step_counts[start_at.astimezone(UTC).date()].append(count)
            elif end_at is not None and offset is not None:
                sleep[_recorded_day(end_at, offset)].append((start_at, end_at))

        await cur.execute(_SELECT_HRV_SQL, params(previous_monday - timedelta(days=30)))
        hrv: dict[date, Decimal] = dict(await cur.fetchall())

        await cur.execute(
            _SELECT_EXTERNAL_ACTIVITIES_SQL, params(monday - timedelta(days=2))
        )
        for record_id, kind, duration, start_at, offset in await cur.fetchall():
            activities[_recorded_day(start_at, offset)].append(
                BriefingDayExternalActivityResponse(
                    record_id=record_id, activity_type=kind, duration_seconds=duration
                )
            )
    except psycopg.Error as exc:
        # The driver message can quote health values; only the SQLSTATE is kept.
        logger.error("Weekly briefing health read failed (sqlstate=%s)", exc.sqlstate)
        raise ApiError(
            status_code=500,
            code="internal_error",
            message="An unexpected internal error occurred.",
        ) from None
    return _HealthDays(
        sleep_minutes={day: merge_sleep_minutes(rows) for day, rows in sleep.items()},
        steps={day: daily_steps(counts) for day, counts in step_counts.items()},
        hrv=hrv,
        external_activities=activities,
    )


def _training(
    scores: WeekScores, target: int, workouts: list[WorkoutSessionSummaryResponse]
) -> BriefingTrainingResponse:
    # Decimal(str()) keeps float residue out of the totals.
    return BriefingTrainingResponse(
        **asdict(scores.training),
        weekly_workout_target=target,
        total_volume_kg=float(sum(Decimal(str(w.total_volume_kg)) for w in workouts)),
        total_distance_km=float(
            sum(Decimal(str(w.total_distance_km)) for w in workouts)
        ),
        pr_count=sum(w.pr_count for w in workouts),
    )


def _recovery(scores: WeekScores, step_target: int) -> BriefingRecoveryResponse:
    recovery = scores.recovery
    return BriefingRecoveryResponse(
        score=recovery.score,
        effective_weight_pct=recovery.effective_weight_pct,
        sleep=BriefingSleepResponse(**asdict(recovery.sleep)),
        hrv=BriefingHrvResponse(**asdict(recovery.hrv)),
        steps=BriefingStepsResponse(
            **asdict(recovery.steps), daily_step_target=step_target
        ),
    )


@router.get(
    "/weekly-briefing",
    response_model=WeeklyObservatoryBriefingResponse,
    operation_id="getWeeklyObservatoryBriefing",
)
async def get_weekly_observatory_briefing(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
    week_start: Annotated[
        date | None,
        Query(description="Monday of the week; defaults to the current ISO week."),
    ] = None,
) -> WeeklyObservatoryBriefingResponse:
    async with db.cursor() as cur:
        await cur.execute(_SELECT_PROFILE_SQL, (user.user_id,))
        raw_tz, workout_target, step_target = await cur.fetchone() or _DEFAULT_PROFILE
        tz = resolve_valid_timezone(raw_tz)
        zone = ZoneInfo(tz)
        today = _utc_now().astimezone(zone).date()
        monday = _resolve_week_start(week_start, today)
        previous_monday = monday - _WEEK

        # Sessions dated after today are never read, so they count nowhere.
        sessions_from = _day_start_utc(previous_monday, zone)
        sessions_until = _day_start_utc(
            min(monday + _WEEK, today + timedelta(days=1)), zone
        )
        await cur.execute(
            _SELECT_SESSIONS_SQL, (user.user_id, sessions_from, sessions_until)
        )
        sessions_by_day: dict[date, list[tuple[Any, ...]]] = defaultdict(list)
        for row in await cur.fetchall():
            sessions_by_day[row[2].astimezone(zone).date()].append(row)

        await cur.execute(
            _SELECT_HAS_EARLIER_SESSION_SQL, (user.user_id, sessions_from)
        )
        earlier_row = await cur.fetchone()
        has_earlier_session = earlier_row is not None and earlier_row[0]

        week_workouts = await hydrate_session_summaries(
            cur,
            [row for day in _week_days(monday) for row in sessions_by_day.get(day, [])],
        )

        targets = await _fetch_targets(db, user.user_id)
        await cur.execute(
            _SELECT_ENTRIES_SQL, (user.user_id, previous_monday, monday + _WEEK)
        )
        entries_by_day: dict[date, list[tuple[Any, ...]]] = defaultdict(list)
        for row in await cur.fetchall():
            entries_by_day[row[1]].append(row)

        health = await _fetch_health_days(cur, user.user_id, monday)

    nutrition_by_day = {
        day: BriefingDayNutritionResponse(
            entry_count=len(entries_by_day[day]),
            consumed=sum_nutrition_totals(map(_row_contribution, entries_by_day[day])),
        )
        for day in _week_days(previous_monday) + _week_days(monday)
    }

    def day_input(day: date) -> DayInput:
        nutrition = nutrition_by_day[day]
        # Scores use the displayed totals; Decimal(str()) keeps them exact.
        return DayInput(
            date=day,
            session_count=len(sessions_by_day.get(day, [])),
            entry_count=nutrition.entry_count,
            calories_kcal=Decimal(str(nutrition.consumed.calories_kcal)),
            protein_g=Decimal(str(nutrition.consumed.protein_g)),
            sleep_minutes=health.sleep_minutes.get(day),
            steps=health.steps.get(day),
        )

    def score(week_monday: date) -> WeekScores:
        week_end = week_monday + _WEEK
        return score_week(
            WeekInput(
                days=[day_input(day) for day in _week_days(week_monday)],
                today=today,
                weekly_workout_target=workout_target,
                daily_step_target=step_target,
                nutrition_targets=targets
                and NutritionTargets(
                    calories_kcal=targets.calories_kcal,
                    protein_g=Decimal(str(targets.protein_g)),
                ),
                hrv_by_day=health.hrv,
                has_workout_before_week_end=has_earlier_session
                or any(day < week_end for day in sessions_by_day),
            )
        )

    scores = score(monday)
    previous_score = score(previous_monday).alignment_score

    workouts_by_day: dict[date, list[BriefingDayWorkoutResponse]] = defaultdict(list)
    for workout in week_workouts:
        workouts_by_day[workout.performed_at.astimezone(zone).date()].append(
            BriefingDayWorkoutResponse(
                id=workout.id,
                title=workout.title,
                duration_seconds=workout.duration_seconds,
                modalities=workout.modalities,
                pr_count=workout.pr_count,
            )
        )

    return WeeklyObservatoryBriefingResponse(
        timezone=tz,
        week_start_date=monday,
        week_end_date=monday + timedelta(days=6),
        is_current_week=monday <= today < monday + _WEEK,
        alignment_score=scores.alignment_score,
        previous_week_alignment_score=previous_score,
        delta_vs_previous_week=score_change(scores.alignment_score, previous_score),
        training=_training(scores, workout_target, week_workouts),
        nutrition=BriefingNutritionResponse(
            **asdict(scores.nutrition),
            targets_configured=targets is not None,
            target_calories_kcal=targets.calories_kcal if targets else None,
            target_protein_g=targets.protein_g if targets else None,
        ),
        recovery=_recovery(scores, step_target),
        days=[
            BriefingDayResponse(
                date=day.date,
                status=day.status,
                alignment_score=day.alignment_score,
                training_score=day.training_score,
                nutrition_score=day.nutrition_score,
                recovery_score=day.recovery_score,
                workouts=workouts_by_day.get(day.date, []),
                external_activities=health.external_activities.get(day.date, []),
                nutrition=nutrition_by_day[day.date],
                recovery=BriefingDayRecoveryResponse(
                    sleep_minutes=health.sleep_minutes.get(day.date),
                    hrv_ms=day.hrv_ms,
                    steps=health.steps.get(day.date),
                    steps_counted=day.steps_counted,
                ),
            )
            for day in scores.days
        ],
    )
