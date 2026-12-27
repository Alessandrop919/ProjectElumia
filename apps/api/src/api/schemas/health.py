from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints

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


# Consent text version that imports require. Raise it together with
# `HealthConsentRequest.version` and the `app.health_records` RLS policies.
HEALTH_CONSENT_VERSION = 2


class SamsungHealthIntegrationResponse(BaseModel):
    """Caller's Samsung Health consent, last import time, and imported count."""

    consented_at: datetime | None
    last_import_at: datetime | None
    external_activity_count: int
    archived_record_count: int


class HealthConsentRequest(BaseModel):
    """Version of the consent text the caller was shown and accepted."""

    version: Literal[2]


class HealthConsentResponse(BaseModel):
    """Time the caller first accepted the current consent version."""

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


class HealthArchiveImportStartResponse(BaseModel):
    """Generation of the import just started; every later chunk must carry it."""

    generation: UUID


class HealthArchiveImportCompleteResponse(BaseModel):
    """Time the archive import was recorded as completed."""

    last_completed_at: datetime


class HealthArchiveCsvChunkRequest(BaseModel):
    """One CSV chunk: metadata line, header, and a range of whole data rows."""

    kind: Literal["csv"]
    export_id: str
    csv: str


class HealthArchiveFile(BaseModel):
    """One per-record JSON file, already parsed."""

    name: str
    content: Any


class HealthArchiveFilesChunkRequest(BaseModel):
    """Whole per-record files of one category."""

    kind: Literal["files"]
    export_id: str
    category: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_.]{1,128}$")]
    files: Annotated[list[HealthArchiveFile], Field(max_length=1000)]


HealthArchiveChunkRequest = Annotated[
    HealthArchiveCsvChunkRequest | HealthArchiveFilesChunkRequest,
    Field(discriminator="kind"),
]


class HealthArchiveCsvSkipped(SamsungHealthImportSkipped):
    """CSV rows skipped, counted per reason code."""

    excluded_category: int


class HealthArchiveFilesSkipped(BaseModel):
    """Files skipped, counted per reason code."""

    no_record: int
    invalid_json: int
    older_export: int
    record_too_large: int


class HealthArchiveCsvChunkResponse(BaseModel):
    """Outcome of one CSV chunk."""

    kind: Literal["csv"] = "csv"
    category: str
    added: int
    updated: int
    unchanged: int
    skipped: HealthArchiveCsvSkipped


class HealthArchiveFilesChunkResponse(BaseModel):
    """Outcome of one files chunk."""

    kind: Literal["files"] = "files"
    category: str
    files_added: int
    files_updated: int
    files_unchanged: int
    skipped: HealthArchiveFilesSkipped


HealthArchiveChunkResponse = Annotated[
    HealthArchiveCsvChunkResponse | HealthArchiveFilesChunkResponse,
    Field(discriminator="kind"),
]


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
