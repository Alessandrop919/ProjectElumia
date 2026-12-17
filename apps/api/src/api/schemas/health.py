from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from api.schemas.workouts import WorkoutSessionSummaryResponse

# Same 13 values as the `external_activities_activity_type_check` constraint.
ActivityType = Literal[
    "walking",
    "running",
    "cycling",
    "hiking",
    "swimming",
    "strength_training",
    "circuit_training",
    "elliptical",
    "rowing",
    "stair_stepper",
    "yoga",
    "pilates",
    "other",
]


class SamsungHealthIntegrationResponse(BaseModel):
    """Caller's Samsung Health consent, last import time, and imported count."""

    consented_at: datetime | None
    last_import_at: datetime | None
    external_activity_count: int


class HealthConsentResponse(BaseModel):
    """Time of the caller's first health data consent."""

    consented_at: datetime


class SamsungHealthImportSkipped(BaseModel):
    """Rows skipped by the import, counted per reason code."""

    invalid_row: int
    invalid_id: int
    invalid_time: int
    invalid_offset: int
    other_source: int


class SamsungHealthImportResponse(BaseModel):
    """Outcome of one Samsung Health exercise import."""

    added: int
    updated: int
    unchanged: int
    skipped: SamsungHealthImportSkipped


class ExternalActivityResponse(BaseModel):
    """Read-only projection of an imported activity; the source payload is omitted."""

    record_id: UUID
    source: Literal["samsung_health"]
    channel: Literal["export"]
    activity_type: ActivityType
    source_type_code: int
    start_at: datetime
    end_at: datetime
    utc_offset_minutes: int
    duration_seconds: int | None
    distance_km: float | None
    calories_kcal: float | None
    heart_rate_avg: int | None
    heart_rate_min: int | None
    heart_rate_max: int | None


class WorkoutActivityHistoryItem(BaseModel):
    """Activity history entry for an Elumia workout session."""

    kind: Literal["workout"]
    workout: WorkoutSessionSummaryResponse


class ExternalActivityHistoryItem(BaseModel):
    """Activity history entry for an imported External Activity."""

    kind: Literal["external_activity"]
    external_activity: ExternalActivityResponse


ActivityHistoryItem = Annotated[
    WorkoutActivityHistoryItem | ExternalActivityHistoryItem,
    Field(discriminator="kind"),
]


class ActivityHistoryListResponse(BaseModel):
    """Paginated history of workout sessions and External Activities, newest first."""

    items: list[ActivityHistoryItem]
    total: int
    limit: int
    offset: int
    has_more: bool
