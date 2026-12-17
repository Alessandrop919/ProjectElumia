from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Any
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
    model_validator,
)

from api.schemas.exercises import Equipment, Modality, MuscleGroup
from api.schemas.workouts import (
    _DISTANCE_QUANTUM,
    MAX_WORKOUT_SETS_PER_SESSION,
    _reject_single_line_control_chars,
    _StrictFloat,
    _StrictInt,
    _trim_string,
)


class WorkoutTemplateSetInput(BaseModel):
    """Validated strength or cardio target; a fixed target has no maximum."""

    model_config = ConfigDict(extra="forbid")

    target_reps_min: _StrictInt | None = Field(default=None, ge=1, le=1000)
    target_reps_max: _StrictInt | None = Field(default=None, ge=1, le=1000)
    target_duration_seconds: _StrictInt | None = Field(default=None, ge=1, le=86400)
    target_distance_km: _StrictFloat | None = Field(
        default=None, ge=0, le=1000, allow_inf_nan=False
    )

    @field_validator("target_distance_km")
    @classmethod
    def normalize_target_distance_km(cls, value: float | None) -> float | None:
        if value is None:
            return None
        quantized = Decimal(str(value)).quantize(
            _DISTANCE_QUANTUM, rounding=ROUND_HALF_UP
        )
        return float(quantized) if quantized else None

    @model_validator(mode="after")
    def validate_target_shape(self) -> "WorkoutTemplateSetInput":
        has_strength = (
            self.target_reps_min is not None or self.target_reps_max is not None
        )
        has_cardio = (
            self.target_duration_seconds is not None
            or self.target_distance_km is not None
        )
        if has_strength and has_cardio:
            raise ValueError("A template set cannot mix strength and cardio targets.")
        if not has_strength and not has_cardio:
            raise ValueError(
                "A template set must include a repetition, duration, or distance target."
            )
        if self.target_reps_max is not None:
            if self.target_reps_min is None:
                raise ValueError("target_reps_max requires target_reps_min.")
            if self.target_reps_max < self.target_reps_min:
                raise ValueError(
                    "target_reps_max cannot be lower than target_reps_min."
                )
            if self.target_reps_max == self.target_reps_min:
                self.target_reps_max = None
        return self


class WorkoutTemplateExerciseInput(BaseModel):
    """One exercise block; its position and set numbers come from array order."""

    model_config = ConfigDict(extra="forbid")

    exercise_id: UUID
    sets: list[WorkoutTemplateSetInput] = Field(min_length=1, max_length=100)


class WorkoutTemplateWriteRequest(BaseModel):
    """Validated payload for creating or updating a workout template."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=80)
    exercises: list[WorkoutTemplateExerciseInput] = Field(
        min_length=1, max_length=MAX_WORKOUT_SETS_PER_SESSION
    )

    @field_validator("name", mode="before")
    @classmethod
    def trim_name(cls, value: Any) -> Any:
        return _trim_string(value)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        validated = _reject_single_line_control_chars(value, "name")
        assert validated is not None
        return validated

    @model_validator(mode="after")
    def validate_total_sets(self) -> "WorkoutTemplateWriteRequest":
        if (
            sum(len(exercise.sets) for exercise in self.exercises)
            > MAX_WORKOUT_SETS_PER_SESSION
        ):
            raise ValueError(
                f"A template cannot have more than {MAX_WORKOUT_SETS_PER_SESSION} sets."
            )
        return self


class WorkoutTemplateSetResponse(BaseModel):
    """Stored target with the weight suggested by the caller's latest session."""

    target_reps_min: int | None
    target_reps_max: int | None
    target_duration_seconds: int | None
    target_distance_km: float | None
    suggested_weight_kg: float | None


class _WorkoutTemplateExerciseFields(BaseModel):
    exercise_id: UUID
    exercise_slug: str | None
    exercise_name: str
    modality: Modality
    muscle_group: MuscleGroup
    equipment: Equipment


class WorkoutTemplateExerciseResponse(_WorkoutTemplateExerciseFields):
    """Ordered exercise block inside a WorkoutTemplateDetailResponse."""

    sets: list[WorkoutTemplateSetResponse]


class WorkoutTemplateExerciseSummary(_WorkoutTemplateExerciseFields):
    """Ordered exercise block inside a WorkoutTemplateSummaryResponse."""

    set_count: int


class WorkoutTemplateDetailResponse(BaseModel):
    """Full workout template with targets and derived weight suggestions."""

    id: UUID
    name: str
    exercises: list[WorkoutTemplateExerciseResponse]
    created_at: datetime
    updated_at: datetime


class WorkoutTemplateSummaryResponse(BaseModel):
    """Template list card projection with derived last use."""

    id: UUID
    name: str
    set_count: int
    last_used_at: datetime | None
    exercises: list[WorkoutTemplateExerciseSummary]
    created_at: datetime
    updated_at: datetime
