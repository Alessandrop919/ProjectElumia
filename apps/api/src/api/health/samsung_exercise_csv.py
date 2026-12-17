"""Pure parser and projection for the Samsung Health exercise CSV (US-0014, Sections 2.3-2.5).

No I/O. Untrusted input: errors carry only reason codes, line numbers, and column names,
never cell values.
"""

import csv
import io
import re
from collections import Counter
from dataclasses import dataclass, field
from datetime import UTC, datetime
from decimal import ROUND_HALF_UP, Decimal, DecimalException

DATA_TYPE = "com.samsung.shealth.exercise"
COLUMN_PREFIX = "com.samsung.health.exercise."
REQUIRED_COLUMNS = ("datauuid", "start_time", "end_time", "time_offset", "exercise_type", "pkg_name")
SAMSUNG_HEALTH_PACKAGE = "com.sec.android.app.shealth"
MAX_ROWS = 20_000
MAX_ID_LENGTH = 128
MAX_HEADER_NAME_LENGTH = 128
MAX_COLUMNS = 512
MAX_FORMAT_VERSION_LENGTH = 20
MAX_OFFSET_MINUTES = 840
SKIP_REASONS = ("invalid_row", "invalid_id", "invalid_time", "invalid_offset", "other_source")

# ASCII digits only: `\d` would also match other Unicode digits.
_TIME_RE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,3})?")
_OFFSET_RE = re.compile(r"UTC([+-])([0-9]{2})([0-9]{2})")
_INT_RE = re.compile(r"[0-9]+")
_TYPE_CODE_RE = re.compile(r"[0-9]{1,5}")
# Linear-time: no ambiguous optional digit groups.
_NUMBER_RE = re.compile(r"[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)([eE][+-]?[0-9]+)?")
MAX_REPORTED_COLUMNS = 20
MAX_REPORTED_COLUMN_LENGTH = 128
MAX_MAGNITUDE_DIGITS = 30


class ExerciseCsvError(Exception):
    """File-level failure. `reason`, `line`, and `columns` are safe to return to the client."""

    def __init__(self, reason: str, line: int | None = None, columns: tuple[str, ...] = ()):
        super().__init__(reason)
        self.reason = reason
        self.line = line
        self.columns = columns


@dataclass(frozen=True)
class ParsedRow:
    source_record_id: str
    start_at: datetime
    end_at: datetime
    utc_offset_minutes: int
    payload: dict


@dataclass
class ParseResult:
    format_version: str
    rows: list[ParsedRow] = field(default_factory=list)
    skipped: dict[str, int] = field(default_factory=lambda: dict.fromkeys(SKIP_REASONS, 0))


@dataclass(frozen=True)
class ExternalActivityValues:
    activity_type: str
    source_type_code: int
    start_at: datetime
    end_at: datetime
    utc_offset_minutes: int
    duration_seconds: int | None
    distance_km: Decimal | None
    calories_kcal: Decimal | None
    heart_rate_avg: int | None
    heart_rate_min: int | None
    heart_rate_max: int | None


def _build_activity_codes() -> dict[int, str]:
    codes: dict[int, str] = {1001: "walking", 1002: "running", 15005: "running"}
    codes.update(dict.fromkeys((11007, 13004, 15003), "cycling"))
    codes.update(dict.fromkeys((13001, 13003), "hiking"))
    codes[14001] = "swimming"
    strength = [15002, *range(10004, 10007), *range(10011, 10025), 10026, 10027]
    codes.update(dict.fromkeys(strength, "strength_training"))
    codes[10007] = "circuit_training"
    codes[15006] = "elliptical"
    codes.update(dict.fromkeys((14010, 15004), "rowing"))
    codes[15001] = "stair_stepper"
    codes[9002] = "yoga"
    codes[9001] = "pilates"
    return codes


ACTIVITY_TYPE_BY_CODE = _build_activity_codes()


def activity_type_for_code(code: int) -> str:
    return ACTIVITY_TYPE_BY_CODE.get(code, "other")


def _parse_time(value: str | None) -> datetime | None:
    if value is None or not _TIME_RE.fullmatch(value):
        return None
    try:
        return datetime.fromisoformat(value).replace(tzinfo=UTC)
    except ValueError:
        return None


def _parse_offset(value: str | None) -> int | None:
    match = _OFFSET_RE.fullmatch(value) if value is not None else None
    if match is None:
        return None
    sign, hours, minutes = match.groups()
    if int(minutes) >= 60:
        return None
    total = int(hours) * 60 + int(minutes)
    if total > MAX_OFFSET_MINUTES:
        return None
    return -total if sign == "-" else total


def _parse_type_code(value: str | None) -> int:
    if value is not None and _TYPE_CODE_RE.fullmatch(value):
        return int(value)
    return 0


def _decimal(value: str | None) -> Decimal | None:
    if value is None or not _NUMBER_RE.fullmatch(value):
        return None
    try:
        number = Decimal(value)
    except DecimalException:
        return None
    if not number.is_finite() or number.adjusted() > MAX_MAGNITUDE_DIGITS:
        return None
    if number.adjusted() < -MAX_MAGNITUDE_DIGITS:
        return Decimal(0)
    return number


def _quantize(number: Decimal, exponent: str, low: int, high: int) -> Decimal | None:
    try:
        rounded = number.quantize(Decimal(exponent), rounding=ROUND_HALF_UP)
    except DecimalException:
        return None
    if rounded == 0:
        rounded = abs(rounded)  # no negative zero
    return rounded if low <= rounded <= high else None


def _round_int(number: Decimal | None, low: int, high: int) -> int | None:
    if number is None:
        return None
    rounded = _quantize(number, "1", low, high)
    return None if rounded is None else int(rounded)


def _column(row: dict[str, str], name: str) -> str | None:
    return row.get(COLUMN_PREFIX + name)


def project_exercise(row: dict[str, str]) -> ExternalActivityValues:
    """Project a payload `row` (empty cells omitted) into `app.external_activities` columns."""
    start_at = _parse_time(_column(row, "start_time"))
    end_at = _parse_time(_column(row, "end_time"))
    offset = _parse_offset(_column(row, "time_offset"))
    if start_at is None or end_at is None or offset is None:
        raise ValueError("row has no valid start_time, end_time, or time_offset")

    code = _parse_type_code(_column(row, "exercise_type"))

    raw_duration = _column(row, "duration")
    if raw_duration is None:
        duration = _round_int(Decimal((end_at - start_at).total_seconds()), 0, 604800)
    else:
        millis = _decimal(raw_duration)
        duration = None if millis is None else _round_int(millis / 1000, 0, 604800)

    distance = _decimal(_column(row, "distance"))
    calories = _decimal(_column(row, "calorie"))
    heart_rates = [
        _round_int(_decimal(_column(row, name)), 20, 250)
        for name in ("mean_heart_rate", "min_heart_rate", "max_heart_rate")
    ]
    return ExternalActivityValues(
        activity_type=activity_type_for_code(code),
        source_type_code=code,
        start_at=start_at,
        end_at=end_at,
        utc_offset_minutes=offset,
        duration_seconds=duration,
        distance_km=None if distance is None else _quantize(distance / 1000, "0.001", 0, 10000),
        calories_kcal=None if calories is None else _quantize(calories, "0.1", 0, 100000),
        heart_rate_avg=heart_rates[0],
        heart_rate_min=heart_rates[1],
        heart_rate_max=heart_rates[2],
    )


def _read_metadata(reader) -> str:
    try:
        first = next(reader, None)
    except csv.Error:
        raise ExerciseCsvError("malformed_csv", line=1) from None
    if (
        first is None
        or len(first) < 3
        or first[0] != DATA_TYPE
        or not _INT_RE.fullmatch(first[1])
        or not _INT_RE.fullmatch(first[2])
        or len(first[1]) > MAX_FORMAT_VERSION_LENGTH
    ):
        raise ExerciseCsvError("invalid_metadata", line=1)
    return first[1]


def _read_header(reader) -> list[str]:
    try:
        header = next(reader, None)
    except csv.Error:
        raise ExerciseCsvError("malformed_csv", line=2) from None
    if header is None:
        raise ExerciseCsvError("missing_header", line=2)
    if header and header[-1] == "":
        header = header[:-1]
    # Names become payload keys on every row: bound them to avoid payload amplification.
    if len(header) > MAX_COLUMNS or any(
        len(name) > MAX_HEADER_NAME_LENGTH or "\x00" in name for name in header
    ):
        raise ExerciseCsvError("malformed_csv", line=2)
    counts = Counter(header)
    duplicates = sorted(name for name, count in counts.items() if count > 1)
    if duplicates:
        reported = tuple(name[:MAX_REPORTED_COLUMN_LENGTH] for name in duplicates[:MAX_REPORTED_COLUMNS])
        raise ExerciseCsvError("duplicate_columns", line=2, columns=reported)
    missing = tuple(
        COLUMN_PREFIX + name for name in REQUIRED_COLUMNS if COLUMN_PREFIX + name not in counts
    )
    if missing:
        raise ExerciseCsvError("missing_columns", line=2, columns=missing)
    return header


def _check_row(
    cells: list[str], header: list[str], seen_ids: set[str]
) -> tuple[str | None, dict[str, str], str, datetime, datetime, int]:
    """Return (skip_reason, row, id, start, end, offset); other values are unusable on a skip."""
    now = datetime.min.replace(tzinfo=UTC)
    if len(cells) == len(header) + 1 and cells[-1] == "":
        cells = cells[:-1]
    if len(cells) != len(header) or any("\x00" in cell for cell in cells):
        return "invalid_row", {}, "", now, now, 0
    row = {name: cell for name, cell in zip(header, cells, strict=True) if cell != ""}
    record_id = row.get(COLUMN_PREFIX + "datauuid", "")
    if not record_id or len(record_id) > MAX_ID_LENGTH or record_id in seen_ids:
        return "invalid_id", row, record_id, now, now, 0
    seen_ids.add(record_id)
    start_at = _parse_time(row.get(COLUMN_PREFIX + "start_time"))
    end_at = _parse_time(row.get(COLUMN_PREFIX + "end_time"))
    if start_at is None or end_at is None or end_at < start_at:
        return "invalid_time", row, record_id, now, now, 0
    offset = _parse_offset(row.get(COLUMN_PREFIX + "time_offset"))
    if offset is None:
        return "invalid_offset", row, record_id, start_at, end_at, 0
    if row.get(COLUMN_PREFIX + "pkg_name") != SAMSUNG_HEALTH_PACKAGE:
        return "other_source", row, record_id, start_at, end_at, offset
    return None, row, record_id, start_at, end_at, offset


def parse_exercise_csv(text: str) -> ParseResult:
    """Parse and validate the exercise CSV; raise `ExerciseCsvError` on any file-level failure."""
    text = text.removeprefix("﻿")
    reader = csv.reader(io.StringIO(text, newline=""))
    result = ParseResult(format_version=_read_metadata(reader))
    header = _read_header(reader)
    seen_ids: set[str] = set()
    data_rows = 0
    while True:
        try:
            cells = next(reader, None)
        except csv.Error:
            raise ExerciseCsvError("malformed_csv", line=reader.line_num) from None
        if cells is None:
            break
        if not cells:  # blank line
            continue
        data_rows += 1
        if data_rows > MAX_ROWS:
            raise ExerciseCsvError("too_many_rows", line=reader.line_num)
        reason, row, record_id, start_at, end_at, offset = _check_row(cells, header, seen_ids)
        if reason is not None:
            result.skipped[reason] += 1
            continue
        result.rows.append(
            ParsedRow(
                source_record_id=record_id,
                start_at=start_at,
                end_at=end_at,
                utc_offset_minutes=offset,
                payload={"row": row, "format_version": result.format_version},
            )
        )
    return result
