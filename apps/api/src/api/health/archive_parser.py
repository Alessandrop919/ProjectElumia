"""Pure parser and per-record file merge rules for the full health data archive (US-0019).

Covers design Sections 2 and 3: category classification, time rules T1-T3, identifiers, source
rules, the payload envelope, file-name validation, and the `files.<field>` merge decision.
No I/O and no database access. Untrusted input: errors and decisions carry only reason codes,
line numbers, and column names, never cell or file content.
"""

import csv
import hashlib
import io
import json
import math
import re
from dataclasses import dataclass, field
from datetime import datetime

from api.health.samsung_exercise_csv import (
    DATA_TYPE,
    MAX_COLUMNS,
    MAX_FORMAT_VERSION_LENGTH,
    MAX_HEADER_NAME_LENGTH,
    MAX_ID_LENGTH,
    MAX_REPORTED_COLUMN_LENGTH,
    MAX_REPORTED_COLUMNS,
    MAX_ROWS,
    SAMSUNG_HEALTH_PACKAGE,
    SKIP_REASONS,
    ExerciseCsvError,
    _parse_offset,
    _parse_time,
    parse_exercise_csv,
)

EXCLUDED_CATEGORIES = frozenset(
    {
        "com.samsung.shealth.badge",
        "com.samsung.shealth.preferences",
        "com.samsung.shealth.service_preferences",
        "com.samsung.shealth.social.service_status",
        "com.samsung.shealth.report",
        "com.samsung.shealth.food_favorite",
        "com.samsung.shealth.food_frequent",
        "com.samsung.health.user_profile",
    }
)
# D6: written by Samsung Health Monitor; every row counts as `other_source`.
SOURCE_SKIPPED_CATEGORIES = frozenset({"com.samsung.health.ecg", "com.samsung.shealth.shm_device"})

MAX_FILES_BYTES = 16 * 1024 * 1024

# ASCII only: `\d` and `$` would accept other Unicode digits and a trailing newline.
_EXPORT_ID_RE = re.compile(r"[0-9]{14}")
_FILE_NAME_RE = re.compile(r"([^./\x00-\x1f\x7f\ud800-\udfff]{1,128})\.([A-Za-z0-9_.]{1,128})\.json")
_INT_RE = re.compile(r"[0-9]+")
SKIPPED_REASONS = (*SKIP_REASONS, "excluded_category")
_CATEGORY_RE = re.compile(r"[A-Za-z0-9_.]{1,128}")
# `jsonb` refuses NUL; lone UTF-16 surrogates cannot be encoded to UTF-8.
_UNSTORABLE_TEXT_RE = re.compile("[\x00\ud800-\udfff]")


class ArchiveParseError(ExerciseCsvError):
    """File-level failure. `reason`, `line`, and `columns` are safe to return to the client."""


@dataclass(frozen=True)
class ArchiveRow:
    source_record_id: str
    start_at: datetime
    end_at: datetime | None
    utc_offset_minutes: int | None
    payload: dict


@dataclass
class ArchiveParseResult:
    format_version: str
    rows: list[ArchiveRow] = field(default_factory=list)
    skipped: dict[str, int] = field(default_factory=lambda: dict.fromkeys(SKIPPED_REASONS, 0))


@dataclass(frozen=True)
class FileDecision:
    action: str  # "write" | "unchanged" | "skip"
    reason: str | None  # no_record | invalid_json | older_export | record_too_large
    record_id: str | None = None
    field: str | None = None
    content: object = None
    export_id: str | None = None  # record export_id after a write


def classify_category(category: str) -> str:
    """Return `excluded` or `archive`; unknown categories are archived (AC-3)."""
    return "excluded" if category in EXCLUDED_CATEGORIES else "archive"


def validate_export_id(value: str) -> str:
    if not isinstance(value, str) or not _EXPORT_ID_RE.fullmatch(value):
        raise ArchiveParseError("invalid_export_id")
    return value


def max_export_id(stored: str | None, incoming: str) -> str:
    """Greater of both stamps, compared as text (fixed width); a missing stamp is oldest."""
    return incoming if stored is None or incoming > stored else stored


def build_envelope(row: dict, format_version: str, export_id: str) -> dict:
    """Payload envelope; `files` is merged separately and never replaced by a row upsert."""
    return {"row": row, "format_version": format_version, "export_id": validate_export_id(export_id)}


# --- CSV parsing ---------------------------------------------------------------------------


def _read_metadata(reader, category: str) -> str:
    try:
        first = next(reader, None)
    except csv.Error:
        raise ArchiveParseError("malformed_csv", line=1) from None
    if (
        first is None
        or len(first) < 3
        or first[0] != category
        or not _INT_RE.fullmatch(first[1])
        or not _INT_RE.fullmatch(first[2])
        or len(first[1]) > MAX_FORMAT_VERSION_LENGTH
    ):
        raise ArchiveParseError("invalid_metadata", line=1)
    return first[1]


def _read_header(reader) -> list[str]:
    try:
        header = next(reader, None)
    except csv.Error:
        raise ArchiveParseError("malformed_csv", line=2) from None
    if header is None:
        raise ArchiveParseError("missing_header", line=2)
    if header and header[-1] == "":
        header = header[:-1]
    if len(header) > MAX_COLUMNS or any(
        len(name) > MAX_HEADER_NAME_LENGTH for name in header
    ):
        raise ArchiveParseError("malformed_csv", line=2)
    seen: set[str] = set()
    duplicates = sorted({name for name in header if name in seen or seen.add(name)})
    if duplicates:
        reported = tuple(name[:MAX_REPORTED_COLUMN_LENGTH] for name in duplicates[:MAX_REPORTED_COLUMNS])
        raise ArchiveParseError("duplicate_columns", line=2, columns=reported)
    return header


def _resolve_columns(header: list[str]) -> dict[str, str]:
    """Map a short name to a header name: exact match first, else the first matching suffix."""
    resolved: dict[str, str] = {}
    for name in header:
        resolved.setdefault(name.rsplit(".", 1)[-1], name)
    for name in header:
        resolved[name] = name
    return resolved


def _check_row(
    cells: list[str],
    header: list[str],
    columns: dict[str, str],
    category: str,
    seen_ids: set[str],
) -> tuple[str | None, dict[str, str], str, datetime | None, datetime | None, int | None]:
    """Return (skip_reason, row, id, start, end, offset); other values are unusable on a skip."""
    if len(cells) == len(header) + 1 and cells[-1] == "":
        cells = cells[:-1]
    if len(cells) != len(header):
        return "invalid_row", {}, "", None, None, None
    row = {name: cell for name, cell in zip(header, cells, strict=True) if cell != ""}

    def cell(short: str) -> str | None:
        name = columns.get(short)
        return None if name is None else row.get(name)

    if "datauuid" in columns:
        record_id = cell("datauuid") or ""
        if not record_id or len(record_id) > MAX_ID_LENGTH:
            return "invalid_id", row, record_id, None, None, None
    else:
        canonical = json.dumps(row, sort_keys=True, separators=(",", ":"))
        record_id = "row-sha256:" + hashlib.sha256(canonical.encode()).hexdigest()
    if record_id in seen_ids:
        return "invalid_id", row, record_id, None, None, None
    seen_ids.add(record_id)

    end_at: datetime | None = None
    offset: int | None = None
    if "start_time" in columns:  # T1
        start_at = _parse_time(cell("start_time"))
        if "end_time" in columns:
            end_at = _parse_time(cell("end_time"))
            if end_at is None or (start_at is not None and end_at < start_at):
                return "invalid_time", row, record_id, None, None, None
        if start_at is None:
            return "invalid_time", row, record_id, None, None, None
        offset = _parse_offset(cell("time_offset"))
        if offset is None:
            return "invalid_offset", row, record_id, None, None, None
    elif "day_time" in columns or "create_time" in columns:  # T2, T3
        start_at = _parse_time(cell("day_time" if "day_time" in columns else "create_time"))
        if start_at is None:
            return "invalid_time", row, record_id, None, None, None
        # shortcut: an invalid T2/T3 offset is stored as NULL instead of skipping the row;
        # upgrade trigger: a real export has T2/T3 offsets that must be validated strictly.
        offset = _parse_offset(cell("time_offset"))
    else:
        return "invalid_time", row, record_id, None, None, None

    if category in SOURCE_SKIPPED_CATEGORIES or (
        "pkg_name" in columns and cell("pkg_name") != SAMSUNG_HEALTH_PACKAGE
    ):
        return "other_source", row, record_id, start_at, end_at, offset
    return None, row, record_id, start_at, end_at, offset


def _parse_exercise(text: str, export_id: str) -> ArchiveParseResult:
    parsed = parse_exercise_csv(text)
    result = ArchiveParseResult(format_version=parsed.format_version, skipped={**dict.fromkeys(SKIPPED_REASONS, 0), **parsed.skipped})
    for item in parsed.rows:
        result.rows.append(
            ArchiveRow(
                source_record_id=item.source_record_id,
                start_at=item.start_at,
                end_at=item.end_at,
                utc_offset_minutes=item.utc_offset_minutes,
                payload=build_envelope(item.payload["row"], item.payload["format_version"], export_id),
            )
        )
    return result


def _skip_excluded(text: str) -> ArchiveParseResult:
    """Skip an excluded category: count its data rows as `excluded_category`, store nothing."""
    result = ArchiveParseResult(format_version="")
    reader = csv.reader(io.StringIO(text, newline=""))
    try:
        next(reader, None)  # metadata
        next(reader, None)  # header
        for cells in reader:
            if cells:
                result.skipped["excluded_category"] += 1
    except csv.Error:
        pass  # content is not validated for a category that is not stored; keep the partial count
    return result


def read_category(text: str) -> str:
    """Return the category named by the first cell of line 1 (BOM and quoting handled)."""
    reader = csv.reader(io.StringIO(text.removeprefix("\ufeff"), newline=""))
    try:
        first = next(reader, None)
    except csv.Error:
        raise ArchiveParseError("malformed_csv", line=1) from None
    if not first or not first[0]:
        raise ArchiveParseError("invalid_metadata", line=1)
    if not _CATEGORY_RE.fullmatch(first[0]):
        raise ArchiveParseError("invalid_category", line=1)
    return first[0]


def parse_category_csv(category: str, text: str, export_id: str) -> ArchiveParseResult:
    """Parse one category CSV; raise `ArchiveParseError` (or `ExerciseCsvError` for the exercise
    category) on any file-level failure."""
    validate_export_id(export_id)
    if not isinstance(category, str) or not _CATEGORY_RE.fullmatch(category):
        raise ArchiveParseError("invalid_category")
    if _UNSTORABLE_TEXT_RE.search(text):
        raise ArchiveParseError("invalid_encoding")
    if classify_category(category) == "excluded":
        return _skip_excluded(text)
    if category == DATA_TYPE:
        return _parse_exercise(text, export_id)
    text = text.removeprefix("﻿")
    reader = csv.reader(io.StringIO(text, newline=""))
    result = ArchiveParseResult(format_version=_read_metadata(reader, category))
    header = _read_header(reader)
    columns = _resolve_columns(header)
    seen_ids: set[str] = set()
    data_rows = 0
    while True:
        try:
            cells = next(reader, None)
        except csv.Error:
            raise ArchiveParseError("malformed_csv", line=reader.line_num) from None
        if cells is None:
            break
        if not cells:  # blank line
            continue
        data_rows += 1
        if data_rows > MAX_ROWS:
            raise ArchiveParseError("too_many_rows", line=reader.line_num)
        reason, row, record_id, start_at, end_at, offset = _check_row(
            cells, header, columns, category, seen_ids
        )
        if reason is not None:
            result.skipped[reason] += 1
            continue
        result.rows.append(
            ArchiveRow(
                source_record_id=record_id,
                start_at=start_at,
                end_at=end_at,
                utc_offset_minutes=offset,
                payload=build_envelope(row, result.format_version, export_id),
            )
        )
    return result


# --- per-record files ----------------------------------------------------------------------


def derive_file_target(name: str) -> tuple[str, str] | None:
    """Return (record datauuid, `files` key) from `<datauuid>.<field>.json`, or None if invalid."""
    match = _FILE_NAME_RE.fullmatch(name) if isinstance(name, str) else None
    return None if match is None else (match.group(1), match.group(2))


def _is_storable_json(value: object) -> bool:
    """True when `value` is plain JSON that `jsonb` accepts: str keys, no NUL or lone surrogates,
    no NaN/Infinity."""
    stack = [value]
    while stack:  # iterative: depth is attacker-controlled
        item = stack.pop()
        if item is None or isinstance(item, bool | int):
            continue
        if isinstance(item, str):
            if _UNSTORABLE_TEXT_RE.search(item):
                return False
        elif isinstance(item, float):
            if not math.isfinite(item):  # NaN or +-Infinity
                return False
        elif isinstance(item, list):
            stack.extend(item)
        elif isinstance(item, dict):
            if any(not isinstance(key, str) or _UNSTORABLE_TEXT_RE.search(key) for key in item):
                return False
            stack.extend(item.values())
        else:
            return False
    return True


# shortcut: numbers like 1E2 vs 100 may rewrite an identical file; no data loss, upgrade if counts
# matter.
def _canonical(value: object) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"))


def plan_file(
    name: str,
    content: object,
    *,
    row: dict | None,
    stored_files: dict,
    stored_export_id: str | None,
    export_id: str,
) -> FileDecision:
    """Decide what to do with one per-record file (design Section 3.4).

    `content` is the already-parsed JSON value. `stored_files` and `stored_export_id` must include
    decisions already applied earlier in the same chunk (the caller applies each write before
    planning the next file of the same record), or the 16 MiB cap can be exceeded.
    `row` is the stored `payload.row` of the record named by the file (None when the record is
    not in the archive); `stored_files` and `stored_export_id` are its stored `files` and
    `export_id`. An identical file is `unchanged` even when the export is older.
    """
    validate_export_id(export_id)
    target = derive_file_target(name)
    if target is None:
        return FileDecision("skip", "no_record")
    record_id, key = target
    if row is None or row.get(key) != name:
        return FileDecision("skip", "no_record", record_id, key)
    if not _is_storable_json(content):
        return FileDecision("skip", "invalid_json", record_id, key)
    try:
        if key in stored_files:
            if _canonical(stored_files[key]) == _canonical(content):
                return FileDecision("unchanged", None, record_id, key)
            if stored_export_id is not None and export_id < stored_export_id:
                return FileDecision("skip", "older_export", record_id, key)
        # shortcut: re-serializes all merged files per call, O(16 MiB) each; upgrade trigger: p95
        # chunk time of the full import (US-0019 Task 6) exceeds the budget.
        merged = {**stored_files, key: content}
        size = len(json.dumps(merged, separators=(",", ":"), ensure_ascii=False).encode())
    except (RecursionError, ValueError):  # nesting or integer too deep to serialize
        return FileDecision("skip", "invalid_json", record_id, key)
    if size > MAX_FILES_BYTES:
        return FileDecision("skip", "record_too_large", record_id, key)
    return FileDecision(
        "write", None, record_id, key, content, max_export_id(stored_export_id, export_id)
    )
