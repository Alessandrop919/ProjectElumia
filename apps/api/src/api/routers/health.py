import json
import logging
from contextlib import asynccontextmanager
from typing import Annotated, Any

import psycopg
from fastapi import APIRouter, Depends, Request, Response, status

from api.auth.dependencies import get_current_user
from api.auth.jwks import AuthenticatedUser
from api.db.session import AuthenticatedDb, get_authenticated_db
from api.health import samsung_exercise_csv as exercise_csv
from api.schemas.errors import ApiError, ErrorResponse
from api.schemas.health import (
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
        WHERE c.user_id = %(user_id)s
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
    ) AS external_activity_count
"""

_INSERT_CONSENT_SQL = """
INSERT INTO app.health_data_consents (user_id)
VALUES (%s)
ON CONFLICT (user_id) DO NOTHING
"""

_SELECT_CONSENT_SQL = """
SELECT consented_at
FROM app.health_data_consents
WHERE user_id = %s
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
WHERE user_id = %s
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


def _import_validation_error(
    reason: str, *, line: int | None = None, columns: tuple[str, ...] = ()
) -> ApiError:
    # Only reason codes, line numbers, and column names: never cell values.
    return ApiError(
        status_code=422,
        code="validation_error",
        message="The Samsung Health exercise file was rejected.",
        details={"reason": reason, "line": line, "columns": list(columns)},
    )


async def _read_capped_body(request: Request) -> bytes:
    content_length = request.headers.get("content-length")
    try:
        declared = int(content_length) if content_length is not None else None
    except ValueError:
        declared = None
    if declared is not None and declared > MAX_IMPORT_BODY_BYTES:
        raise _import_validation_error("too_large")
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > MAX_IMPORT_BODY_BYTES:
            raise _import_validation_error("too_large")
    return bytes(body)


def _serialize_payloads(rows: list[exercise_csv.ParsedRow]) -> list[str]:
    payloads: list[str] = []
    total = 0
    for row in rows:
        # ASCII-only JSON (default `ensure_ascii`), so length equals the byte size.
        payload = json.dumps(row.payload, separators=(",", ":"))
        if len(payload) > MAX_RECORD_PAYLOAD_BYTES:
            raise _import_validation_error("record_too_large")
        total += len(payload)
        # Checked per row so memory stops growing at the cap.
        if total > MAX_IMPORT_PAYLOAD_BYTES:
            raise _import_validation_error("payload_too_large")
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
            _SELECT_SAMSUNG_HEALTH_INTEGRATION_SQL, {"user_id": user.user_id}
        )
        row = await cur.fetchone()
    if row is None:
        raise RuntimeError("Samsung Health integration query did not return a row.")
    return SamsungHealthIntegrationResponse(
        consented_at=row[0],
        last_import_at=row[1],
        external_activity_count=row[2],
    )


@router.put(
    "/health/consent",
    response_model=HealthConsentResponse,
    operation_id="acceptHealthConsent",
)
async def accept_health_consent(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: AuthenticatedDb,
) -> HealthConsentResponse:
    async with db.cursor() as cur:
        # Read in a separate statement so READ COMMITTED observes a consent that a
        # concurrent request committed while this insert waited on the conflict.
        await cur.execute(_INSERT_CONSENT_SQL, (user.user_id,))
        await cur.execute(_SELECT_CONSENT_SQL, (user.user_id,))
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
            await cur.execute(_HAS_CONSENT_SQL, (user.user_id,))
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
    return Response(status_code=status.HTTP_204_NO_CONTENT)
