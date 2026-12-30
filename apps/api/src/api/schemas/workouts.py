from datetime import UTC, date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    Strict,
    field_validator,
    model_validator,
)

from api.schemas.exercises import Equipment, Modality, MuscleGroup

SessionTypeFilter = Literal["all", "strength", "cardio", "hybrid"]

MAX_WORKOUT_SETS_PER_SESSION = 200
MAX_FUTURE_CLOCK_SKEW = timedelta(minutes=5)

_WEIGHT_QUANTUM = Decimal("0.01")
_DISTANCE_QUANTUM = Decimal("0.001")
_RPE_QUANTUM = Decimal("0.1")

_StrictInt = Annotated[int, Strict()]
_StrictFloat = Annotated[float, Strict()]


def _trim_string(value: Any) -> Any:
    if isinstance(value, str):
        return value.strip()
    return value


def _reject_single_line_control_chars(value: str | None, field_name: str) -> str | None:
    if value is not None and any(ord(ch) < 0x20 or ord(ch) == 0x7F for ch in value):
        raise ValueError(f"{field_name} must not contain control characters.")
    return value


def _validate_performed_at_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError("performed_at must include a timezone offset.")
    try:
        utc_value = value.astimezone(UTC)
    except OverflowError as exc:
        raise ValueError(
            "performed_at is out of the supported UTC datetime range."
        ) from exc
    if utc_value > datetime.now(UTC) + MAX_FUTURE_CLOCK_SKEW:
        raise ValueError(
            "performed_at cannot be more than 5 minutes in the future."
        )
    return utc_value


class WorkoutSetInput(BaseModel):
    """Validated strength or cardio set row submitted inside a workout session."""

    model_config = ConfigDict(extra="forbid")

    exercise_id: UUID
    entry_order: _StrictInt = Field(ge=0, le=200)
    set_number: _StrictInt = Field(ge=1, le=100)
    reps: _StrictInt | None = Field(default=None, ge=1, le=1000)
    weight_kg: _StrictFloat | None = Field(
        default=None, ge=0, le=2000, allow_inf_nan=False
    )
    duration_seconds: _StrictInt | None = Field(default=None, ge=1, le=86400)
    distance_km: _StrictFloat | None = Field(
        default=None, ge=0, le=1000, allow_inf_nan=False
    )
    rpe: _StrictFloat | None = Field(
        default=None, ge=1.0, le=10.0, allow_inf_nan=False
    )

    @field_validator("weight_kg")
    @classmethod
    def normalize_weight_kg(cls, value: float | None) -> float | None:
        if value is None:
            return None
        quantized = Decimal(str(value)).quantize(
            _WEIGHT_QUANTUM, rounding=ROUND_HALF_UP
        )
        if quantized == 0:
            return None
        return float(quantized)

    @field_validator("distance_km")
    @classmethod
    def normalize_distance_km(cls, value: float | None) -> float | None:
        if value is None:
            return None
        quantized = Decimal(str(value)).quantize(
            _DISTANCE_QUANTUM, rounding=ROUND_HALF_UP
        )
        if quantized == 0:
            return None
        return float(quantized)

    @field_validator("rpe")
    @classmethod
    def validate_rpe_step(cls, value: float | None) -> float | None:
        if value is None:
            return None
        dec = Decimal(str(value))
        doubled = dec * 2
        if doubled != doubled.to_integral_value():
            raise ValueError(
                "rpe must be in 0.5 increments between 1.0 and 10.0."
            )
        return float(dec.quantize(_RPE_QUANTUM))

    @model_validator(mode="after")
    def validate_modality_shape(self) -> "WorkoutSetInput":
        has_strength = self.reps is not None or self.weight_kg is not None
        has_cardio = (
            self.duration_seconds is not None or self.distance_km is not None
        )
        if has_strength and has_cardio:
            raise ValueError(
                "A workout set cannot mix strength and cardio fields."
            )
        if not has_strength and not has_cardio:
            raise ValueError(
                "A workout set must include either reps (strength) or duration_seconds (cardio)."
            )
        if has_strength and self.reps is None:
            raise ValueError("Strength sets require reps.")
        if has_cardio and self.duration_seconds is None:
            raise ValueError("Cardio sets require duration_seconds.")
        return self


class WorkoutSessionWriteRequest(BaseModel):
    """Validated payload for creating or updating a hybrid workout session."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=120)
    performed_at: datetime | None = None
    duration_seconds: _StrictInt | None = Field(default=None, ge=0, le=86400)
    notes: str | None = Field(default=None, max_length=2000)
    sets: list[WorkoutSetInput] = Field(
        min_length=1, max_length=MAX_WORKOUT_SETS_PER_SESSION
    )

    @field_validator("title", mode="before")
    @classmethod
    def trim_title(cls, value: Any) -> Any:
        return _trim_string(value)

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        validated = _reject_single_line_control_chars(value, "title")
        assert validated is not None
        return validated

    @field_validator("notes", mode="before")
    @classmethod
    def normalize_notes(cls, value: Any) -> Any:
        if isinstance(value, str):
            trimmed = value.strip()
            return trimmed or None
        return value

    @field_validator("notes")
    @classmethod
    def validate_notes(cls, value: str | None) -> str | None:
        if value is not None and any(
            (ord(ch) < 0x20 and ch not in ("\n", "\r", "\t")) or ord(ch) == 0x7F
            for ch in value
        ):
            raise ValueError("notes must not contain control characters.")
        return value

    @field_validator("performed_at")
    @classmethod
    def validate_performed_at(cls, value: datetime | None) -> datetime | None:
        return _validate_performed_at_utc(value)


class WorkoutSessionCreateRequest(WorkoutSessionWriteRequest):
    """Creation payload: the origin template can only be set when logging a session."""

    template_id: UUID | None = None


class WorkoutDuplicateRequest(BaseModel):
    """Optional overrides when cloning an existing workout session."""

    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=1, max_length=120)
    performed_at: datetime | None = None

    @field_validator("title", mode="before")
    @classmethod
    def trim_title(cls, value: Any) -> Any:
        return _trim_string(value)

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        return _reject_single_line_control_chars(value, "title")

    @field_validator("performed_at")
    @classmethod
    def validate_performed_at(cls, value: datetime | None) -> datetime | None:
        return _validate_performed_at_utc(value)


class WorkoutSetResponse(BaseModel):
    """Hydrated workout set with exercise metadata and derived all-time PR flag."""

    id: UUID
    exercise_id: UUID
    exercise_slug: str | None
    exercise_name: str
    muscle_group: MuscleGroup
    equipment: Equipment
    modality: Modality
    entry_order: int
    set_number: int
    reps: int | None
    weight_kg: float | None
    duration_seconds: int | None
    distance_km: float | None
    rpe: float | None
    is_pr: bool


class WorkoutSessionExerciseSetPoint(BaseModel):
    """Compact per-set telemetry point used for intra-session ConstellationChart."""

    set_number: int
    reps: int | None
    weight_kg: float | None
    duration_seconds: int | None
    distance_km: float | None
    is_pr: bool


class WorkoutSessionExerciseSummary(BaseModel):
    """Ordered per-exercise rollup inside a WorkoutSessionSummaryResponse."""

    exercise_id: UUID
    exercise_slug: str | None
    exercise_name: str
    modality: Modality
    muscle_group: MuscleGroup
    equipment: Equipment
    entry_order: int
    set_count: int
    min_reps: int | None
    max_reps: int | None
    top_weight_kg: float | None
    top_duration_seconds: int | None
    top_distance_km: float | None
    has_pr: bool
    sets: list[WorkoutSessionExerciseSetPoint]


class WorkoutSessionDetailResponse(BaseModel):
    """Full workout session detail including ordered sets and derived PR counts."""

    id: UUID
    template_id: UUID | None
    title: str
    performed_at: datetime
    duration_seconds: int | None
    notes: str | None
    total_volume_kg: float
    total_distance_km: float
    pr_count: int
    estimated_kcal: int | None = None
    calories_missing_weight_only: bool = False
    previous_template_volume_kg: float | None = None
    sets: list[WorkoutSetResponse]
    created_at: datetime
    updated_at: datetime


class WorkoutSessionSummaryResponse(BaseModel):
    """Workout history card projection with aggregates and per-exercise summaries."""

    id: UUID
    title: str
    performed_at: datetime
    duration_seconds: int | None
    set_count: int
    exercise_count: int
    modalities: list[Modality]
    total_volume_kg: float
    total_distance_km: float
    pr_count: int
    exercises: list[WorkoutSessionExerciseSummary]
    created_at: datetime
    updated_at: datetime


class WorkoutSessionListResponse(BaseModel):
    """Paginated workout history envelope."""

    items: list[WorkoutSessionSummaryResponse]
    total: int
    limit: int
    offset: int
    has_more: bool


class LastSessionSummary(BaseModel):
    """Concise summary of the caller's most recent workout session."""

    id: UUID
    title: str
    performed_at: datetime
    duration_seconds: int | None
    set_count: int
    exercise_count: int
    modalities: list[Modality]
    total_volume_kg: float
    total_distance_km: float
    pr_count: int


class WorkoutSummaryResponse(BaseModel):
    """Timezone-aware ISO weekly workout telemetry and streak for Home."""

    timezone: str
    week_start_date: date
    week_end_date: date
    sessions_count: int
    total_volume_kg: float
    total_distance_km: float
    weekly_streak_weeks: int
    pr_count_this_week: int
    last_session: LastSessionSummary | None
