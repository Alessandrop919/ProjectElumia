import asyncio
import json
import logging
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from typing import Annotated, Any
from uuid import UUID, uuid4

import psycopg
from fastapi import APIRouter, Depends, Request, Response, status
from pydantic import TypeAdapter, ValidationError

from api.auth.dependencies import get_current_user
from api.auth.jwks import AuthenticatedUser
from api.db.session import AuthenticatedDb, get_authenticated_db
from api.health import archive_parser as archive
from api.health import samsung_exercise_csv as exercise_csv
from api.schemas.errors import ApiError, ErrorResponse
from api.schemas.health import (
    HEALTH_CONSENT_VERSION,
    HealthArchiveChunkRequest,
    HealthArchiveChunkResponse,
    HealthArchiveCsvChunkRequest,
    HealthArchiveCsvChunkResponse,
    HealthArchiveCsvSkipped,
    HealthArchiveFilesChunkRequest,
    HealthArchiveFilesChunkResponse,
    HealthArchiveFilesSkipped,
    HealthArchiveImportCompleteResponse,
    HealthArchiveImportStartResponse,
    HealthConsentRequest,
    HealthConsentResponse,
    SamsungHealthImportResponse,
    SamsungHealthImportSkipped,
    SamsungHealthIntegrationResponse,
)

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/v1",
    tags=["health"],
    responses={
        401: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
)

# RLS scopes every statement to the caller; explicit owner filters add a second
# bound (notably on delete-all) if a policy were misconfigured.
_SELECT_SAMSUNG_HEALTH_INTEGRATION_SQL = """
SELECT
    (
        SELECT c.consented_at
        FROM app.health_data_consents c
        WHERE c.user_id = %(user_id)s AND c.version = %(consent_version)s
    ) AS consented_at,
    (
        SELECT i.last_completed_at
        FROM app.health_data_imports i
        WHERE i.user_id = %(user_id)s AND i.channel = 'export'
    ) AS last_import_at,
    (
        SELECT COUNT(*)
        FROM app.external_activities a
        WHERE a.user_id = %(user_id)s
    ) AS external_activity_count,
    (
        SELECT COUNT(*)
        FROM app.health_records r
        WHERE r.user_id = %(user_id)s
    ) AS archived_record_count
"""

_INSERT_CONSENT_SQL = """
INSERT INTO app.health_data_consents (user_id, version)
VALUES (%s, %s)
ON CONFLICT (user_id, version) DO NOTHING
"""

_SELECT_CONSENT_SQL = """
SELECT consented_at
FROM app.health_data_consents
WHERE user_id = %s AND version = %s
"""

# External Activities cascade from their archive rows.
_DELETE_HEALTH_RECORDS_SQL = """
DELETE FROM app.health_records
WHERE user_id = %s
"""

_DELETE_HEALTH_IMPORTS_SQL = """
DELETE FROM app.health_data_imports
WHERE user_id = %s
"""

# Per-user transaction lock taken by the import before any write and by delete-all
# first: under READ COMMITTED a delete running beside an import would otherwise miss
# rows the import commits later and still return 204. Also serializes imports.
# (`authenticated` cannot lock the consent row FOR UPDATE.)
LOCK_USER_HEALTH_DATA_SQL = """
SELECT pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('health_data:' || %s::text, 0)
)
"""

_HAS_CONSENT_SQL = """
SELECT 1
FROM app.health_data_consents
WHERE user_id = %s AND version = %s
"""

# Section 2.6: the merge keeps keys such as `files`; the `update_time` guard
# (fixed-width text, compared bytewise) never lets an older export downgrade a row.
_UPSERT_HEALTH_RECORDS_SQL = """
INSERT INTO app.health_records AS r (
    user_id, source, channel, data_type, source_record_id,
    start_at, end_at, utc_offset_minutes, payload
)
SELECT
    %(user_id)s, 'samsung_health', 'export', %(data_type)s, u.source_record_id,
    u.start_at, u.end_at, u.utc_offset_minutes, u.payload
FROM unnest(
    %(source_record_ids)s::text[],
    %(start_ats)s::timestamptz[],
    %(end_ats)s::timestamptz[],
    %(utc_offsets)s::smallint[],
    %(payloads)s::jsonb[]
) AS u(source_record_id, start_at, end_at, utc_offset_minutes, payload)
ON CONFLICT ON CONSTRAINT health_records_source_key_uq DO UPDATE SET
    start_at = EXCLUDED.start_at,
    end_at = EXCLUDED.end_at,
    utc_offset_minutes = EXCLUDED.utc_offset_minutes,
    payload = r.payload || jsonb_build_object(
        'row', EXCLUDED.payload -> 'row',
        'format_version', EXCLUDED.payload -> 'format_version'
    )
WHERE r.payload -> 'row' IS DISTINCT FROM EXCLUDED.payload -> 'row'
    AND (
        EXCLUDED.payload #>> '{row,com.samsung.health.exercise.update_time}' IS NULL
        OR r.payload #>> '{row,com.samsung.health.exercise.update_time}' IS NULL
        OR (EXCLUDED.payload #>> '{row,com.samsung.health.exercise.update_time}')
            COLLATE "C"
            >= (r.payload #>> '{row,com.samsung.health.exercise.update_time}')
    )
RETURNING r.id, r.source_record_id, (r.xmax = 0) AS inserted
"""

_UPSERT_EXTERNAL_ACTIVITIES_SQL = """
INSERT INTO app.external_activities AS e (
    record_id, user_id, channel, activity_type, source_type_code,
    start_at, end_at, utc_offset_minutes, duration_seconds, distance_km,
    calories_kcal, heart_rate_avg, heart_rate_min, heart_rate_max
)
SELECT
    u.record_id, %(user_id)s, 'export', u.activity_type, u.source_type_code,
    u.start_at, u.end_at, u.utc_offset_minutes, u.duration_seconds, u.distance_km,
    u.calories_kcal, u.heart_rate_avg, u.heart_rate_min, u.heart_rate_max
FROM unnest(
    %(record_ids)s::uuid[],
    %(activity_types)s::text[],
    %(source_type_codes)s::integer[],
    %(start_ats)s::timestamptz[],
    %(end_ats)s::timestamptz[],
    %(utc_offsets)s::smallint[],
    %(durations)s::integer[],
    %(distances)s::numeric[],
    %(calories)s::numeric[],
    %(heart_rate_avgs)s::smallint[],
    %(heart_rate_mins)s::smallint[],
    %(heart_rate_maxs)s::smallint[]
) AS u(
    record_id, activity_type, source_type_code, start_at, end_at,
    utc_offset_minutes, duration_seconds, distance_km, calories_kcal,
    heart_rate_avg, heart_rate_min, heart_rate_max
)
ON CONFLICT (record_id) DO UPDATE SET
    activity_type = EXCLUDED.activity_type,
    source_type_code = EXCLUDED.source_type_code,
    start_at = EXCLUDED.start_at,
    end_at = EXCLUDED.end_at,
    utc_offset_minutes = EXCLUDED.utc_offset_minutes,
    duration_seconds = EXCLUDED.duration_seconds,
    distance_km = EXCLUDED.distance_km,
    calories_kcal = EXCLUDED.calories_kcal,
    heart_rate_avg = EXCLUDED.heart_rate_avg,
    heart_rate_min = EXCLUDED.heart_rate_min,
    heart_rate_max = EXCLUDED.heart_rate_max
"""

_UPSERT_HEALTH_IMPORT_SQL = """
INSERT INTO app.health_data_imports (user_id, channel, last_completed_at)
VALUES (%s, 'export', now())
ON CONFLICT ON CONSTRAINT health_data_imports_pkey DO UPDATE SET
    last_completed_at = EXCLUDED.last_completed_at
"""

_DELETE_HEALTH_ARCHIVE_IMPORTS_SQL = """
DELETE FROM app.health_archive_imports
WHERE user_id = %s
"""

_SELECT_ARCHIVE_GENERATION_SQL = """
SELECT generation
FROM app.health_archive_imports
WHERE user_id = %s
"""

_UPSERT_ARCHIVE_GENERATION_SQL = """
INSERT INTO app.health_archive_imports (user_id, generation)
VALUES (%s, %s)
ON CONFLICT (user_id) DO UPDATE SET
    generation = EXCLUDED.generation,
    started_at = now()
"""

_COMPLETE_ARCHIVE_IMPORT_SQL = """
INSERT INTO app.health_data_imports (user_id, channel, last_completed_at)
VALUES (%s, 'export', now())
ON CONFLICT ON CONSTRAINT health_data_imports_pkey DO UPDATE SET
    last_completed_at = EXCLUDED.last_completed_at
RETURNING last_completed_at
"""

# Design 3.4: like the US-0014 upsert, with the guard on the category's own
# `update_time` column (`update_key`) and `export_id` kept at the greater stamp.
# `files` is never touched by a row upsert.
_UPSERT_ARCHIVE_RECORDS_SQL = """
INSERT INTO app.health_records AS r (
    user_id, source, channel, data_type, source_record_id,
    start_at, end_at, utc_offset_minutes, payload
)
SELECT
    %(user_id)s, 'samsung_health', 'export', %(data_type)s, u.source_record_id,
    u.start_at, u.end_at, u.utc_offset_minutes, u.payload
FROM unnest(
    %(source_record_ids)s::text[],
    %(start_ats)s::timestamptz[],
    %(end_ats)s::timestamptz[],
    %(utc_offsets)s::smallint[],
    %(payloads)s::jsonb[]
) AS u(source_record_id, start_at, end_at, utc_offset_minutes, payload)
ON CONFLICT ON CONSTRAINT health_records_source_key_uq DO UPDATE SET
    start_at = EXCLUDED.start_at,
    end_at = EXCLUDED.end_at,
    utc_offset_minutes = EXCLUDED.utc_offset_minutes,
    payload = r.payload || jsonb_build_object(
        'row', EXCLUDED.payload -> 'row',
        'format_version', EXCLUDED.payload -> 'format_version',
        'export_id', CASE
            WHEN r.payload ->> 'export_id' IS NULL
                OR (EXCLUDED.payload ->> 'export_id') COLLATE "C"
                    > (r.payload ->> 'export_id')
            THEN EXCLUDED.payload ->> 'export_id'
            ELSE r.payload ->> 'export_id'
        END
    )
WHERE r.payload -> 'row' IS DISTINCT FROM EXCLUDED.payload -> 'row'
    AND (
        %(update_key)s::text IS NULL
        OR EXCLUDED.payload -> 'row' ->> %(update_key)s::text IS NULL
        OR r.payload -> 'row' ->> %(update_key)s::text IS NULL
        OR (EXCLUDED.payload -> 'row' ->> %(update_key)s::text) COLLATE "C"
            >= (r.payload -> 'row' ->> %(update_key)s::text)
    )
RETURNING r.id, r.source_record_id, (r.xmax = 0) AS inserted
"""

# Sizes only: the budget is checked before any stored `files` is loaded.
_SELECT_ARCHIVE_FILE_SIZES_SQL = """
SELECT source_record_id, COALESCE(octet_length((payload -> 'files')::text), 0)
FROM app.health_records
WHERE user_id = %(user_id)s AND source = 'samsung_health' AND channel = 'export'
    AND data_type = %(data_type)s AND source_record_id = ANY(%(ids)s::text[])
"""

_SELECT_ARCHIVE_FILE_RECORDS_SQL = """
SELECT id, source_record_id, payload -> 'row',
    COALESCE(payload -> 'files', '{}'::jsonb), payload ->> 'export_id'
FROM app.health_records
WHERE user_id = %(user_id)s AND source = 'samsung_health' AND channel = 'export'
    AND data_type = %(data_type)s AND source_record_id = ANY(%(ids)s::text[])
"""

_UPDATE_ARCHIVE_FILES_SQL = """
UPDATE app.health_records r
SET payload = jsonb_set(
    jsonb_set(r.payload, '{files}', u.files, true),
    '{export_id}', to_jsonb(u.export_id), true
)
FROM unnest(
    %(ids)s::uuid[], %(files)s::jsonb[], %(export_ids)s::text[]
) AS u(id, files, export_id)
WHERE r.id = u.id AND r.user_id = %(user_id)s
"""

_ARCHIVE_CHUNK_ADAPTER: TypeAdapter[Any] = TypeAdapter(HealthArchiveChunkRequest)
_ARCHIVE_CHUNK_REQUEST_SCHEMA: dict[str, Any] = _ARCHIVE_CHUNK_ADAPTER.json_schema(
    ref_template="#/components/schemas/{model}"
)
# Referenced models; `create_app` merges them into the OpenAPI `components`.
ARCHIVE_CHUNK_REQUEST_COMPONENTS: dict[str, Any] = _ARCHIVE_CHUNK_REQUEST_SCHEMA.pop("$defs")
_FILE_WRITE_BATCH_SIZE = 50
# Stored `files` loaded per chunk, and the bytes `plan_file` re-serializes (stored size plus the
# chunk's incoming bytes for that record, once per file). A full export needs a small fraction.
_MAX_FILES_LOADED_BYTES = 128 * 1024 * 1024
_MAX_FILES_WORK_BYTES = 512 * 1024 * 1024

MAX_IMPORT_BODY_BYTES = 5 * 1024 * 1024  # D2
# shortcut: payload caps are estimates (a real row serializes to a few KiB, a full
# 5 MiB export to under ~20 MiB); revisit if the real-export check approaches them.
# They bound header-name amplification, which can otherwise turn 5 MiB of CSV into
# hundreds of MiB of stored JSON.
MAX_RECORD_PAYLOAD_BYTES = 64 * 1024
MAX_IMPORT_PAYLOAD_BYTES = 32 * 1024 * 1024
_WRITE_BATCH_SIZE = 500

# Same transaction helper as `AuthenticatedDb`, opened only after the body is read.
_rls_transaction = asynccontextmanager(get_authenticated_db)


_EXERCISE_REJECTED = "The Samsung Health exercise file was rejected."
_ARCHIVE_REJECTED = "The Samsung Health archive chunk was rejected."


def _import_validation_error(
    reason: str,
    *,
    line: int | None = None,
    columns: tuple[str, ...] = (),
    message: str = _EXERCISE_REJECTED,
) -> ApiError:
    # Only reason codes, line numbers, and column names: never cell values.
    return ApiError(
        status_code=422,
        code="validation_error",
        message=message,
        details={"reason": reason, "line": line, "columns": list(columns)},
    )


async def _read_capped_body(
    request: Request, message: str = _EXERCISE_REJECTED
) -> bytes:
    content_length = request.headers.get("content-length")
    try:
        declared = int(content_length) if content_length is not None else None
    except ValueError:
        declared = None
    if declared is not None and declared > MAX_IMPORT_BODY_BYTES:
        raise _import_validation_error("too_large", message=message)
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > MAX_IMPORT_BODY_BYTES:
            raise _import_validation_error("too_large", message=message)
    return bytes(body)


def _serialize_payloads(
    rows: list[exercise_csv.ParsedRow],
    message: str = "The Samsung Health exercise file was rejected.",
) -> list[str]:
    payloads: list[str] = []
    total = 0
    for row in rows:
        # ASCII-only JSON (default `ensure_ascii`), so length equals the byte size.
        payload = json.dumps(row.payload, separators=(",", ":"))
        if len(payload) > MAX_RECORD_PAYLOAD_BYTES:
            raise _import_validation_error("record_too_large", message=message)
        total += len(payload)
        # Checked per row so memory stops growing at the cap.
        if total > MAX_IMPORT_PAYLOAD_BYTES:
            raise _import_validation_error("payload_too_large", message=message)
        payloads.append(payload)
    return payloads


async def _upsert_external_activities(
    cur: Any, user_id: Any, written: list[tuple[Any, exercise_csv.ParsedRow]]
) -> None:
    values = [
        (record_id, exercise_csv.project_exercise(row.payload["row"]))
        for record_id, row in written
    ]
    await cur.execute(
        _UPSERT_EXTERNAL_ACTIVITIES_SQL,
        {
            "user_id": user_id,
            "record_ids": [record_id for record_id, _ in values],
            "activity_types": [v.activity_type for _, v in values],
            "source_type_codes": [v.source_type_code for _, v in values],
            "start_ats": [v.start_at for _, v in values],
            "end_ats": [v.end_at for _, v in values],
            "utc_offsets": [v.utc_offset_minutes for _, v in values],
            "durations": [v.duration_seconds for _, v in values],
            "distances": [v.distance_km for _, v in values],
            "calories": [v.calories_kcal for _, v in values],
            "heart_rate_avgs": [v.heart_rate_avg for _, v in values],
            "heart_rate_mins": [v.heart_rate_min for _, v in values],
            "heart_rate_maxs": [v.heart_rate_max for _, v in values],
        },
    )


@router.get(
    "/health/integrations/samsung-health",
    response_model=SamsungHealthIntegrationResponse,
    operation_id="getSamsungHealthIntegration",
)
async def get_samsung_health_integration(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> SamsungHealthIntegrationResponse:
    async with db.cursor() as cur:
        await cur.execute(
            _SELECT_SAMSUNG_HEALTH_INTEGRATION_SQL,
            {"user_id": user.user_id, "consent_version": HEALTH_CONSENT_VERSION},
        )
        row = await cur.fetchone()
    if row is None:
        raise RuntimeError("Samsung Health integration query did not return a row.")
    return SamsungHealthIntegrationResponse(
        consented_at=row[0],
        last_import_at=row[1],
        external_activity_count=row[2],
        archived_record_count=row[3],
    )


@router.put(
    "/health/consent",
    response_model=HealthConsentResponse,
    operation_id="acceptHealthConsent",
)
async def accept_health_consent(
    _body: HealthConsentRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> HealthConsentResponse:
    async with db.cursor() as cur:
        # Read in a separate statement so READ COMMITTED observes a consent that a
        # concurrent request committed while this insert waited on the conflict.
        await cur.execute(_INSERT_CONSENT_SQL, (user.user_id, HEALTH_CONSENT_VERSION))
        await cur.execute(_SELECT_CONSENT_SQL, (user.user_id, HEALTH_CONSENT_VERSION))
        row = await cur.fetchone()
    if row is None:
        raise RuntimeError("Health consent was not stored.")
    return HealthConsentResponse(consented_at=row[0])


@router.post(
    "/health/samsung-health/exercise-imports",
    response_model=SamsungHealthImportResponse,
    operation_id="importSamsungHealthExercises",
    responses={403: {"model": ErrorResponse}},
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"text/csv": {"schema": {"type": "string"}}},
        }
    },
)
async def import_samsung_health_exercises(
    request: Request,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> SamsungHealthImportResponse:
    # No `AuthenticatedDb`: no pooled connection is held during the upload.
    body = await _read_capped_body(request)
    try:
        async with _rls_transaction(request, user) as conn, conn.cursor() as cur:
            await cur.execute(_HAS_CONSENT_SQL, (user.user_id, HEALTH_CONSENT_VERSION))
            if await cur.fetchone() is None:
                raise ApiError(
                    status_code=403,
                    code="health_consent_required",
                    message="Health data consent is required before importing.",
                )
            try:
                text = body.decode("utf-8")
            except UnicodeDecodeError:
                raise _import_validation_error("invalid_encoding") from None
            try:
                result = exercise_csv.parse_exercise_csv(text)
            except exercise_csv.ExerciseCsvError as exc:
                raise _import_validation_error(
                    exc.reason, line=exc.line, columns=exc.columns
                ) from None
            payloads = _serialize_payloads(result.rows)
            await cur.execute(LOCK_USER_HEALTH_DATA_SQL, (user.user_id,))

            added = updated = 0
            for start in range(0, len(result.rows), _WRITE_BATCH_SIZE):
                batch = result.rows[start : start + _WRITE_BATCH_SIZE]
                await cur.execute(
                    _UPSERT_HEALTH_RECORDS_SQL,
                    {
                        "user_id": user.user_id,
                        "data_type": exercise_csv.DATA_TYPE,
                        "source_record_ids": [row.source_record_id for row in batch],
                        "start_ats": [row.start_at for row in batch],
                        "end_ats": [row.end_at for row in batch],
                        "utc_offsets": [row.utc_offset_minutes for row in batch],
                        "payloads": payloads[start : start + _WRITE_BATCH_SIZE],
                    },
                )
                returned = await cur.fetchall()
                if not returned:
                    continue
                by_id = {row.source_record_id: row for row in batch}
                await _upsert_external_activities(
                    cur,
                    user.user_id,
                    [(record_id, by_id[source_id]) for record_id, source_id, _ in returned],
                )
                inserted = sum(1 for _, _, is_new in returned if is_new)
                added += inserted
                updated += len(returned) - inserted
            await cur.execute(_UPSERT_HEALTH_IMPORT_SQL, (user.user_id,))
    except psycopg.Error as exc:
        # The driver message can quote the failing row; only the SQLSTATE is kept.
        logger.error("Samsung Health import failed (sqlstate=%s)", exc.sqlstate)
        raise ApiError(
            status_code=500,
            code="internal_error",
            message="An unexpected internal error occurred.",
        ) from None
    return SamsungHealthImportResponse(
        added=added,
        updated=updated,
        unchanged=len(result.rows) - added - updated,
        skipped=SamsungHealthImportSkipped(**result.skipped),
    )


@router.delete(
    "/health/data",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteHealthData",
)
async def delete_health_data(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> Response:
    # Both deletes share the request transaction; consent is kept (AC-14).
    async with db.cursor() as cur:
        await cur.execute(LOCK_USER_HEALTH_DATA_SQL, (user.user_id,))
        await cur.execute(_DELETE_HEALTH_RECORDS_SQL, (user.user_id,))
        await cur.execute(_DELETE_HEALTH_IMPORTS_SQL, (user.user_id,))
        # Chunks of an import started earlier now fail the generation check (AC-11).
        await cur.execute(_DELETE_HEALTH_ARCHIVE_IMPORTS_SQL, (user.user_id,))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- US-0019 full archive import -------------------------------------------------------------


def _internal_error(exc: psycopg.Error) -> ApiError:
    # The driver message can quote the failing row; only the SQLSTATE is kept.
    logger.error("Health archive import failed (sqlstate=%s)", exc.sqlstate)
    return ApiError(
        status_code=500,
        code="internal_error",
        message="An unexpected internal error occurred.",
    )


@asynccontextmanager
async def _archive_cursor(
    request: Request, user: AuthenticatedUser, generation: UUID | None
) -> Any:
    """One RLS transaction: consent, per-user lock, then the generation check (design 6.1).

    The lock comes before the generation check, so a chunk either commits before a deletion or
    sees the generation gone after it.
    """
    async with _rls_transaction(request, user) as conn, conn.cursor() as cur:
        await cur.execute(_HAS_CONSENT_SQL, (user.user_id, HEALTH_CONSENT_VERSION))
        if await cur.fetchone() is None:
            raise ApiError(
                status_code=403,
                code="health_consent_required",
                message="Health data consent is required before importing.",
            )
        await cur.execute(LOCK_USER_HEALTH_DATA_SQL, (user.user_id,))
        if generation is not None:
            await cur.execute(_SELECT_ARCHIVE_GENERATION_SQL, (user.user_id,))
            current = await cur.fetchone()
            if current is None or current[0] != generation:
                raise ApiError(
                    status_code=409,
                    code="import_superseded",
                    message="This import was replaced or its data was deleted.",
                )
        yield cur


def _update_time_key(rows: list[archive.ArchiveRow]) -> str | None:
    for row in rows:
        for key in row.payload["row"]:
            if key == "update_time" or key.endswith(".update_time"):
                return key
    return None


async def _import_csv_chunk(
    cur: Any, user_id: UUID, chunk: HealthArchiveCsvChunkRequest
) -> HealthArchiveCsvChunkResponse:
    try:
        category = archive.read_category(chunk.csv)
        result = archive.parse_category_csv(category, chunk.csv, chunk.export_id)
    except exercise_csv.ExerciseCsvError as exc:
        raise _import_validation_error(
            exc.reason,
            line=exc.line,
            columns=exc.columns,
            message="The Samsung Health archive chunk was rejected.",
        ) from None
    payloads = _serialize_payloads(
        result.rows,  # type: ignore[arg-type]
        "The Samsung Health archive chunk was rejected.",
    )
    update_key = _update_time_key(result.rows)
    added = updated = 0
    for start in range(0, len(result.rows), _WRITE_BATCH_SIZE):
        batch = result.rows[start : start + _WRITE_BATCH_SIZE]
        await cur.execute(
            _UPSERT_ARCHIVE_RECORDS_SQL,
            {
                "user_id": user_id,
                "data_type": category,
                "update_key": update_key,
                "source_record_ids": [row.source_record_id for row in batch],
                "start_ats": [row.start_at for row in batch],
                "end_ats": [row.end_at for row in batch],
                "utc_offsets": [row.utc_offset_minutes for row in batch],
                "payloads": payloads[start : start + _WRITE_BATCH_SIZE],
            },
        )
        returned = await cur.fetchall()
        if not returned:
            continue
        if category == exercise_csv.DATA_TYPE:
            by_id = {row.source_record_id: row for row in batch}
            await _upsert_external_activities(
                cur,
                user_id,
                [(record_id, by_id[source_id]) for record_id, source_id, _ in returned],  # type: ignore[misc]
            )
        inserted = sum(1 for _, _, is_new in returned if is_new)
        added += inserted
        updated += len(returned) - inserted
    return HealthArchiveCsvChunkResponse(
        category=category,
        added=added,
        updated=updated,
        unchanged=len(result.rows) - added - updated,
        skipped=HealthArchiveCsvSkipped(**result.skipped),
    )


@dataclass
class _FileRecord:
    id: UUID
    row: dict
    files: dict
    export_id: str | None
    dirty: bool = False
    original_keys: frozenset[str] = field(default_factory=frozenset)


async def _import_files_chunk(
    cur: Any, user_id: UUID, chunk: HealthArchiveFilesChunkRequest
) -> HealthArchiveFilesChunkResponse:
    try:
        archive.validate_export_id(chunk.export_id)
    except exercise_csv.ExerciseCsvError as exc:
        raise _import_validation_error(
            exc.reason, message="The Samsung Health archive chunk was rejected."
        ) from None
    targets = [archive.derive_file_target(f.name) for f in chunk.files]
    ids = sorted({t[0] for t in targets if t is not None})
    records: dict[str, _FileRecord] = {}
    if ids:
        base = {"user_id": user_id, "data_type": chunk.category, "ids": ids}
        await cur.execute(_SELECT_ARCHIVE_FILE_SIZES_SQL, base)
        sizes = dict(await cur.fetchall())
        # Bytes each record gains in this chunk: `plan_file` re-serializes the growing merge.
        incoming: dict[str, int] = {}
        for item, target in zip(chunk.files, targets, strict=True):
            if target is not None and target[0] in sizes:
                try:
                    length = len(json.dumps(item.content, separators=(",", ":")))
                except (RecursionError, ValueError):
                    length = 0  # `plan_file` skips it as invalid_json
                incoming[target[0]] = incoming.get(target[0], 0) + length
        loaded = sum(sizes.values())
        work = sum(
            sizes[t[0]] + incoming[t[0]] for t in targets if t is not None and t[0] in sizes
        )
        if loaded > _MAX_FILES_LOADED_BYTES or work > _MAX_FILES_WORK_BYTES:
            raise _import_validation_error(
                "payload_too_large", message="The Samsung Health archive chunk was rejected."
            )
        await cur.execute(_SELECT_ARCHIVE_FILE_RECORDS_SQL, base)
        # shortcut: `plan_file` re-serializes the merged files per file; the budget above bounds
        # it. Upgrade trigger: a legitimate chunk hits the budget, or the p95 chunk time of
        # TASK-0056 exceeds 10 s; then compute merged sizes incrementally in the parser.
        for record_id, source_id, row, files, export_id in await cur.fetchall():
            records[source_id] = _FileRecord(
                record_id, row, files, export_id, original_keys=frozenset(files)
            )

    # CPU-bound (re-serializes stored files): off the event loop.
    counts, skipped, serialized = await asyncio.to_thread(_plan_files, chunk, targets, records)
    added, updated, unchanged = counts
    return await _write_files_chunk(
        cur, user_id, chunk, serialized, added, updated, unchanged, skipped
    )


def _plan_files(
    chunk: HealthArchiveFilesChunkRequest,
    targets: list[tuple[str, str] | None],
    records: dict[str, "_FileRecord"],
) -> tuple[tuple[int, int, int], dict[str, int], list[tuple[UUID, str, str | None]]]:
    added = updated = unchanged = 0
    skipped = dict.fromkeys(("no_record", "invalid_json", "older_export", "record_too_large"), 0)
    for item, target in zip(chunk.files, targets, strict=True):
        record = records.get(target[0]) if target is not None else None
        decision = archive.plan_file(
            item.name,
            item.content,
            row=None if record is None else record.row,
            stored_files={} if record is None else record.files,
            stored_export_id=None if record is None else record.export_id,
            export_id=chunk.export_id,
        )
        if decision.action == "skip":
            skipped[decision.reason or "no_record"] += 1
        elif decision.action == "unchanged":
            unchanged += 1
        else:
            assert record is not None and decision.field is not None
            if decision.field in record.original_keys:
                updated += 1
            else:
                added += 1
            record.files[decision.field] = decision.content
            record.export_id = decision.export_id
            record.dirty = True
    serialized = [
        (r.id, json.dumps(r.files, separators=(",", ":")), r.export_id)
        for r in records.values()
        if r.dirty
    ]
    return (added, updated, unchanged), skipped, serialized


async def _write_files_chunk(
    cur: Any,
    user_id: UUID,
    chunk: HealthArchiveFilesChunkRequest,
    serialized: list[tuple[UUID, str, str | None]],
    added: int,
    updated: int,
    unchanged: int,
    skipped: dict[str, int],
) -> HealthArchiveFilesChunkResponse:
    for start in range(0, len(serialized), _FILE_WRITE_BATCH_SIZE):
        batch = serialized[start : start + _FILE_WRITE_BATCH_SIZE]
        await cur.execute(
            _UPDATE_ARCHIVE_FILES_SQL,
            {
                "user_id": user_id,
                "ids": [r[0] for r in batch],
                "files": [r[1] for r in batch],
                "export_ids": [r[2] for r in batch],
            },
        )
    return HealthArchiveFilesChunkResponse(
        category=chunk.category,
        files_added=added,
        files_updated=updated,
        files_unchanged=unchanged,
        skipped=HealthArchiveFilesSkipped(**skipped),
    )


@router.post(
    "/health/samsung-health/archive-imports",
    response_model=HealthArchiveImportStartResponse,
    operation_id="startHealthArchiveImport",
    responses={403: {"model": ErrorResponse}},
)
async def start_health_archive_import(
    request: Request,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> HealthArchiveImportStartResponse:
    generation = uuid4()
    try:
        async with _archive_cursor(request, user, None) as cur:
            await cur.execute(_UPSERT_ARCHIVE_GENERATION_SQL, (user.user_id, generation))
    except psycopg.Error as exc:
        raise _internal_error(exc) from None
    return HealthArchiveImportStartResponse(generation=generation)


@router.post(
    "/health/samsung-health/archive-imports/{generation}/chunks",
    response_model=HealthArchiveChunkResponse,
    operation_id="importHealthArchiveChunk",
    responses={403: {"model": ErrorResponse}, 409: {"model": ErrorResponse}},
    # The body is read raw (size cap before a connection), so FastAPI cannot infer
    # it; derive the documented schema from the same adapter that validates it.
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "application/json": {"schema": _ARCHIVE_CHUNK_REQUEST_SCHEMA}
            },
        }
    },
)
async def import_health_archive_chunk(
    generation: UUID,
    request: Request,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> HealthArchiveCsvChunkResponse | HealthArchiveFilesChunkResponse:
    # Body read and validated before any pooled connection is taken.
    body = await _read_capped_body(request, _ARCHIVE_REJECTED)
    try:
        chunk = _ARCHIVE_CHUNK_ADAPTER.validate_json(body)
    except ValidationError:
        # Pydantic errors quote the input; only a reason code is returned.
        raise _import_validation_error(
            "invalid_body", message="The Samsung Health archive chunk was rejected."
        ) from None
    if isinstance(chunk, HealthArchiveFilesChunkRequest):
        names = [f.name for f in chunk.files]
        if len(set(names)) != len(names):
            raise _import_validation_error(
                "duplicate_files", message="The Samsung Health archive chunk was rejected."
            )
    try:
        async with _archive_cursor(request, user, generation) as cur:
            if isinstance(chunk, HealthArchiveCsvChunkRequest):
                return await _import_csv_chunk(cur, user.user_id, chunk)
            return await _import_files_chunk(cur, user.user_id, chunk)
    except psycopg.Error as exc:
        raise _internal_error(exc) from None


@router.post(
    "/health/samsung-health/archive-imports/{generation}/complete",
    response_model=HealthArchiveImportCompleteResponse,
    operation_id="completeHealthArchiveImport",
    responses={403: {"model": ErrorResponse}, 409: {"model": ErrorResponse}},
)
async def complete_health_archive_import(
    generation: UUID,
    request: Request,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> HealthArchiveImportCompleteResponse:
    try:
        async with _archive_cursor(request, user, generation) as cur:
            await cur.execute(_COMPLETE_ARCHIVE_IMPORT_SQL, (user.user_id,))
            row = await cur.fetchone()
    except psycopg.Error as exc:
        raise _internal_error(exc) from None
    if row is None:
        raise RuntimeError("Archive import completion was not stored.")
    return HealthArchiveImportCompleteResponse(last_completed_at=row[0])
