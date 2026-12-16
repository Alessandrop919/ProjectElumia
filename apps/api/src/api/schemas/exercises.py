from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

Modality = Literal["strength", "cardio"]
MuscleGroup = Literal[
    "chest",
    "back",
    "legs",
    "shoulders",
    "arms",
    "core",
    "full_body",
    "cardio",
]
Equipment = Literal[
    "barbell",
    "dumbbell",
    "machine",
    "cable",
    "bodyweight",
    "kettlebell",
    "band",
    "cardio_machine",
    "none",
    "other",
]
ExerciseScope = Literal["all", "catalog", "custom"]


class ExerciseResponse(BaseModel):
    """Standard catalog or user-owned custom exercise returned by /v1/exercises."""

    id: UUID
    slug: str | None
    name: str
    modality: Modality
    muscle_group: MuscleGroup
    equipment: Equipment
    is_custom: bool
    is_in_use: bool
    created_at: datetime
    updated_at: datetime


class ExerciseWriteRequest(BaseModel):
    """Validated payload for creating or updating a user-owned custom exercise."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=80)
    modality: Modality
    muscle_group: MuscleGroup
    equipment: Equipment

    @field_validator("name", mode="before")
    @classmethod
    def trim_name(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip()
        return value

    @field_validator("name")
    @classmethod
    def reject_control_characters(cls, value: str) -> str:
        if any(ord(ch) < 0x20 or ord(ch) == 0x7F for ch in value):
            raise ValueError("name must not contain control characters.")
        return value
