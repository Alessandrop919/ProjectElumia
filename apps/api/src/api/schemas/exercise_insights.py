from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from api.schemas.exercises import Equipment, Modality, MuscleGroup


class ExerciseInsightsExercise(BaseModel):
    """Exercise identity metadata returned with exercise insights."""

    model_config = ConfigDict(extra="forbid")

    id: UUID
    slug: str | None
    name: str
    modality: Modality
    muscle_group: MuscleGroup
    equipment: Equipment
    is_custom: bool


class StrengthInsights(BaseModel):
    """All-time strength summary metrics for a strength exercise."""

    model_config = ConfigDict(extra="forbid")

    heaviest_weight_kg: float | None
    max_reps: int | None
    best_e1rm_kg: float | None


class CardioInsights(BaseModel):
    """All-time cardio summary metrics for a cardio exercise."""

    model_config = ConfigDict(extra="forbid")

    longest_distance_km: float | None
    longest_duration_seconds: int | None
    best_pace_seconds_per_km: float | None


class ExerciseHistorySet(BaseModel):
    """Logged set of an exercise within a session, with best-set marker."""

    model_config = ConfigDict(extra="forbid")

    set_id: UUID
    entry_order: int
    set_number: int
    reps: int | None
    weight_kg: float | None
    duration_seconds: int | None
    distance_km: float | None
    rpe: float | None
    is_best: bool


class ExerciseRecordEvent(BaseModel):
    """Session in which an exercise established a new all-time personal record."""

    model_config = ConfigDict(extra="forbid")

    session_id: UUID
    session_title: str
    performed_at: datetime
    record_set: ExerciseHistorySet


class ExerciseInsightsResponse(BaseModel):
    """Summary metrics and chronological personal record timeline for one exercise."""

    model_config = ConfigDict(extra="forbid")

    exercise: ExerciseInsightsExercise
    session_count: int
    first_performed_at: datetime | None
    last_performed_at: datetime | None
    strength: StrengthInsights | None
    cardio: CardioInsights | None
    record_events: list[ExerciseRecordEvent]


class ExerciseHistoryEntry(BaseModel):
    """Single workout session entry in an exercise's history."""

    model_config = ConfigDict(extra="forbid")

    session_id: UUID
    session_title: str
    performed_at: datetime
    is_record_event: bool
    sets: list[ExerciseHistorySet]


class ExerciseHistoryResponse(BaseModel):
    """Paginated chronological (newest-first) session history for one exercise."""

    model_config = ConfigDict(extra="forbid")

    items: list[ExerciseHistoryEntry]
    total: int
    limit: int
    offset: int
    has_more: bool
