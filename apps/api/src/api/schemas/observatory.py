"""Weekly Observatory Briefing response models (US-0028, design Section 2.5)."""

from datetime import date
from uuid import UUID

from pydantic import BaseModel

from api.schemas.exercises import Modality
from api.schemas.health import ActivityType
from api.schemas.nutrition import NutritionTotalsResponse
from api.services.observatory_scoring import DayStatus


class BriefingScoreResponse(BaseModel):
    """A score with its share of the parent score, `0.0` when the score is null."""

    score: int | None
    effective_weight_pct: float


class BriefingTrainingResponse(BriefingScoreResponse):
    sessions_count: int
    weekly_workout_target: int
    total_volume_kg: float
    total_distance_km: float
    pr_count: int


class BriefingNutritionResponse(BriefingScoreResponse):
    """Averages cover `logged_days` only."""

    targets_configured: bool
    logged_days: int
    elapsed_days: int
    avg_calories_kcal: float | None
    avg_protein_g: float | None
    target_calories_kcal: int | None
    target_protein_g: float | None


class BriefingSignalResponse(BriefingScoreResponse):
    """A Recovery signal; `days_count` days produced its score and averages."""

    days_count: int


class BriefingSleepResponse(BriefingSignalResponse):
    avg_minutes: int | None


class BriefingHrvResponse(BriefingSignalResponse):
    """`baseline_ms` is the baseline of the latest scored day."""

    avg_ms: float | None
    baseline_ms: float | None


class BriefingStepsResponse(BriefingSignalResponse):
    avg_steps: int | None
    daily_step_target: int


class BriefingRecoveryResponse(BriefingScoreResponse):
    sleep: BriefingSleepResponse
    hrv: BriefingHrvResponse
    steps: BriefingStepsResponse


class BriefingDayWorkoutResponse(BaseModel):
    id: UUID
    title: str
    duration_seconds: int | None
    modalities: list[Modality]
    pr_count: int


class BriefingDayExternalActivityResponse(BaseModel):
    record_id: UUID
    activity_type: ActivityType
    duration_seconds: int | None


class BriefingDayNutritionResponse(BaseModel):
    entry_count: int
    consumed: NutritionTotalsResponse


class BriefingDayRecoveryResponse(BaseModel):
    """`steps_counted` is false only when today's steps are not scored yet."""

    sleep_minutes: int | None
    hrv_ms: float | None
    steps: int | None
    steps_counted: bool


class BriefingDayResponse(BaseModel):
    date: date
    status: DayStatus
    alignment_score: int | None
    training_score: int | None
    nutrition_score: int | None
    recovery_score: int | None
    workouts: list[BriefingDayWorkoutResponse]
    external_activities: list[BriefingDayExternalActivityResponse]
    nutrition: BriefingDayNutritionResponse
    recovery: BriefingDayRecoveryResponse


class WeeklyObservatoryBriefingResponse(BaseModel):
    """Weekly Alignment Score, its pillars, and seven days, Monday to Sunday."""

    timezone: str
    week_start_date: date
    week_end_date: date
    is_current_week: bool
    alignment_score: int | None
    previous_week_alignment_score: int | None
    delta_vs_previous_week: int | None
    training: BriefingTrainingResponse
    nutrition: BriefingNutritionResponse
    recovery: BriefingRecoveryResponse
    days: list[BriefingDayResponse]
