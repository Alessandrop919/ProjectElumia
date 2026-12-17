"""Unit tests for the pure archive parser (US-0019, TASK-0051; design Sections 2, 3, 7)."""

import csv
import hashlib
import json
from datetime import UTC, datetime

import pytest

from api.health.archive_parser import (
    EXCLUDED_CATEGORIES,
    MAX_FILES_BYTES,
    ArchiveParseError,
    FileDecision,
    build_envelope,
    classify_category,
    derive_file_target,
    max_export_id,
    parse_category_csv,
    plan_file,
    read_category,
    validate_export_id,
)
from api.health.samsung_exercise_csv import ExerciseCsvError

EXPORT = "20260101120000"
PKG = "com.sec.android.app.shealth"


def make_csv(category: str, header: list[str], rows: list[list[str]], version: str = "7014003") -> str:
    lines = [f"{category},{version},1", ",".join(header)]
    lines += [",".join(row) for row in rows]
    return "\n".join(lines) + "\n"


def parse(category: str, header: list[str], rows: list[list[str]], export_id: str = EXPORT):
    return parse_category_csv(category, make_csv(category, header, rows), export_id)


T1_HEADER = ["datauuid", "start_time", "end_time", "time_offset", "pkg_name", "update_time"]


def t1_row(uuid="u1", start="2026-01-01 10:00:00.000", end="2026-01-01 11:00:00.000", off="UTC+0100", pkg=PKG):
    return [uuid, start, end, off, pkg, "2026-01-01 12:00:00.000"]


# --- categories -------------------------------------------------------------------------


def test_excluded_categories_listed_and_skipped():
    assert len(EXCLUDED_CATEGORIES) == 8
    assert "com.samsung.shealth.badge" in EXCLUDED_CATEGORIES
    assert classify_category("com.samsung.health.user_profile") == "excluded"
    result = parse("com.samsung.shealth.badge", T1_HEADER, [t1_row(), t1_row(uuid="u2")])
    assert result.rows == []
    assert result.skipped["excluded_category"] == 2
    assert all(count == 0 for reason, count in result.skipped.items() if reason != "excluded_category")


def test_excluded_category_with_garbage_body_still_skipped_without_raising():
    result = parse_category_csv("com.samsung.shealth.badge", "garbage\n\"unterminated", EXPORT)
    assert result.rows == []
    assert result.skipped["excluded_category"] == 0


def test_excluded_category_keeps_partial_count_on_csv_error():
    secret = "x" * (csv.field_size_limit() + 1)
    text = f"com.samsung.shealth.badge,7014003,1\nh1,h2\na,b\nc,d\ne,f\ng,{secret}\nh,i\n"
    result = parse_category_csv("com.samsung.shealth.badge", text, EXPORT)
    assert result.skipped["excluded_category"] == 3


def test_every_result_has_the_excluded_category_key():
    assert parse("c.x", T1_HEADER, [t1_row()]).skipped["excluded_category"] == 0
    prefix = "com.samsung.health.exercise."
    header = [prefix + n for n in ("datauuid", "start_time", "end_time", "time_offset", "exercise_type", "pkg_name")]
    row = ["e1", "2026-01-01 10:00:00.000", "2026-01-01 11:00:00.000", "UTC+0100", "1002", PKG]
    assert parse("com.samsung.shealth.exercise", header, [row]).skipped["excluded_category"] == 0


@pytest.mark.parametrize("category", ["", "a\x00b", "x" * 129, "a b", "a/b", "a\n", "c\u00e9"])
def test_invalid_category_rejected(category):
    with pytest.raises(ArchiveParseError) as info:
        parse_category_csv(category, "x", EXPORT)
    assert info.value.reason == "invalid_category"


def test_category_of_128_characters_accepted():
    category = "c" * 128
    assert len(parse(category, T1_HEADER, [t1_row()]).rows) == 1


def test_unknown_category_is_archived():
    assert classify_category("com.samsung.future.thing") == "archive"
    result = parse("com.samsung.future.thing", T1_HEADER, [t1_row()])
    assert len(result.rows) == 1


def test_metadata_must_name_the_category():
    text = make_csv("com.samsung.health.hrv", T1_HEADER, [t1_row()])
    with pytest.raises(ArchiveParseError) as info:
        parse_category_csv("com.samsung.health.other", text, EXPORT)
    assert info.value.reason == "invalid_metadata"


# --- time rules -------------------------------------------------------------------------


def test_t1_with_end_time_and_offset():
    row = parse("com.samsung.health.hrv", T1_HEADER, [t1_row()]).rows[0]
    assert row.start_at == datetime(2026, 1, 1, 10, tzinfo=UTC)
    assert row.end_at == datetime(2026, 1, 1, 11, tzinfo=UTC)
    assert row.utc_offset_minutes == 60
    assert row.source_record_id == "u1"


def test_t1_without_end_column_has_null_end():
    header = ["datauuid", "start_time", "time_offset", "pkg_name"]
    row = parse("com.samsung.health.food_intake", header, [["u", "2026-01-01 10:00:00.000", "UTC-0530", PKG]]).rows[0]
    assert row.end_at is None
    assert row.utc_offset_minutes == -330


def test_t1_end_before_start_is_invalid_time():
    result = parse("c.x", T1_HEADER, [t1_row(end="2026-01-01 09:00:00.000")])
    assert result.skipped["invalid_time"] == 1
    assert result.rows == []


def test_t1_end_column_with_empty_cell_is_invalid_time():
    result = parse("c.x", T1_HEADER, [t1_row(end="")])
    assert result.skipped["invalid_time"] == 1


def test_t1_unparseable_start_is_invalid_time():
    assert parse("c.x", T1_HEADER, [t1_row(start="yesterday")]).skipped["invalid_time"] == 1


@pytest.mark.parametrize("offset", ["", "UTC+2500", "UTC+0160", "GMT+0100", "UTC+0100 "])
def test_t1_invalid_or_missing_offset_is_invalid_offset(offset):
    result = parse("c.x", T1_HEADER, [t1_row(off=offset)])
    assert result.skipped["invalid_offset"] == 1
    assert result.rows == []


def test_t1_without_offset_column_is_invalid_offset():
    header = ["datauuid", "start_time", "pkg_name"]
    result = parse("c.x", header, [["u", "2026-01-01 10:00:00.000", PKG]])
    assert result.skipped["invalid_offset"] == 1


def test_t2_uses_day_time_with_null_end_and_null_offset():
    header = ["datauuid", "day_time", "pkg_name"]
    row = parse("com.samsung.shealth.step_daily_trend", header, [["u", "2026-01-01 00:00:00.000", PKG]]).rows[0]
    assert row.start_at == datetime(2026, 1, 1, tzinfo=UTC)
    assert row.end_at is None
    assert row.utc_offset_minutes is None


def test_t2_keeps_offset_when_column_exists():
    header = ["datauuid", "day_time", "time_offset", "pkg_name"]
    row = parse("c.x", header, [["u", "2026-01-01 00:00:00.000", "UTC+0200", PKG]]).rows[0]
    assert row.utc_offset_minutes == 120


def test_t3_uses_create_time_with_null_offset():
    header = ["datauuid", "create_time", "pkg_name"]
    row = parse("com.samsung.shealth.best_records", header, [["u", "2026-01-01 08:30:00.000", PKG]]).rows[0]
    assert row.start_at == datetime(2026, 1, 1, 8, 30, tzinfo=UTC)
    assert row.end_at is None
    assert row.utc_offset_minutes is None


def test_start_time_takes_precedence_over_day_and_create_time():
    header = [*T1_HEADER, "day_time", "create_time"]
    row = t1_row() + ["2020-01-01 00:00:00.000", "2020-01-01 00:00:00.000"]
    assert parse("c.x", header, [row]).rows[0].start_at.year == 2026


def test_no_time_column_skips_rows_as_invalid_time():
    result = parse("c.x", ["datauuid", "pkg_name"], [["u", PKG]])
    assert result.skipped["invalid_time"] == 1


def test_columns_match_by_suffix_after_last_dot():
    header = [f"com.samsung.health.hrv.{name}" for name in T1_HEADER]
    assert len(parse("com.samsung.health.hrv", header, [t1_row()]).rows) == 1


# --- identifiers ------------------------------------------------------------------------


def test_row_hash_identifier_without_datauuid():
    header = ["start_time", "time_offset", "pkg_name", "value"]
    cells = ["2026-01-01 10:00:00.000", "UTC+0000", PKG, "5"]
    row = parse("c.x", header, [cells]).rows[0]
    stored = {"start_time": cells[0], "time_offset": "UTC+0000", "pkg_name": PKG, "value": "5"}
    digest = hashlib.sha256(json.dumps(stored, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert row.source_record_id == f"row-sha256:{digest}"


def test_row_hash_is_stable_across_column_order_and_ignores_empty_cells():
    a = parse("c.x", ["start_time", "time_offset", "x", "y"], [["2026-01-01 10:00:00.000", "UTC+0000", "1", ""]])
    b = parse("c.x", ["y", "x", "time_offset", "start_time"], [["", "1", "UTC+0000", "2026-01-01 10:00:00.000"]])
    assert a.rows[0].source_record_id == b.rows[0].source_record_id


@pytest.mark.parametrize("uuid", ["", "x" * 129])
def test_invalid_id(uuid):
    assert parse("c.x", T1_HEADER, [t1_row(uuid=uuid)]).skipped["invalid_id"] == 1


def test_duplicate_id_in_chunk_skipped():
    result = parse("c.x", T1_HEADER, [t1_row(), t1_row()])
    assert len(result.rows) == 1
    assert result.skipped["invalid_id"] == 1


def test_id_of_128_characters_accepted():
    assert len(parse("c.x", T1_HEADER, [t1_row(uuid="x" * 128)]).rows) == 1


# --- source -----------------------------------------------------------------------------


def test_other_source_skipped():
    result = parse("c.x", T1_HEADER, [t1_row(pkg="com.samsung.android.wear.shealth")])
    assert result.skipped["other_source"] == 1
    assert result.rows == []


def test_missing_package_column_accepted_d5():
    header = ["datauuid", "start_time", "time_offset"]
    assert len(parse("c.x", header, [["u", "2026-01-01 10:00:00.000", "UTC+0000"]]).rows) == 1


@pytest.mark.parametrize("category", ["com.samsung.health.ecg", "com.samsung.shealth.shm_device"])
def test_d6_categories_are_skipped_as_other_source(category):
    assert classify_category(category) == "archive"
    result = parse(category, T1_HEADER, [t1_row(uuid="a"), t1_row(uuid="b")])
    assert result.rows == []
    assert result.skipped["other_source"] == 2


# --- payload and export id --------------------------------------------------------------


def test_payload_envelope_has_row_version_and_export_id():
    row = parse("c.x", T1_HEADER, [t1_row()]).rows[0]
    assert set(row.payload) == {"row", "format_version", "export_id"}
    assert row.payload["format_version"] == "7014003"
    assert row.payload["export_id"] == EXPORT
    assert "pkg_name" in row.payload["row"]


def test_empty_cells_omitted_from_row():
    row = parse("c.x", [*T1_HEADER, "extra"], [t1_row() + [""]]).rows[0]
    assert "extra" not in row.payload["row"]


@pytest.mark.parametrize("value", ["20260101120000", "00000000000000"])
def test_export_id_valid(value):
    assert validate_export_id(value) == value


@pytest.mark.parametrize(
    "value", ["2026010112000", "202601011200000", "2026010112000a", "20260101120000\n", "٢٠٢٦٠١٠١١٢٠٠٠٠", "", " 20260101120000"]
)
def test_export_id_invalid(value):
    with pytest.raises(ArchiveParseError) as info:
        validate_export_id(value)
    assert info.value.reason == "invalid_export_id"


def test_parse_rejects_invalid_export_id():
    with pytest.raises(ArchiveParseError):
        parse("c.x", T1_HEADER, [t1_row()], export_id="bad")


def test_build_envelope_validates_and_never_echoes_input():
    envelope = build_envelope({"a": "b"}, "7014003", EXPORT)
    assert envelope == {"row": {"a": "b"}, "format_version": "7014003", "export_id": EXPORT}
    with pytest.raises(ArchiveParseError) as info:
        build_envelope({"a": "SECRET"}, "7014003", "SECRET")
    assert "SECRET" not in str(info.value)


def test_max_export_id_compares_as_text():
    assert max_export_id(None, EXPORT) == EXPORT
    assert max_export_id("20270101000000", EXPORT) == "20270101000000"
    assert max_export_id(EXPORT, "20270101000000") == "20270101000000"


# --- file-level failures and exercise delegation -----------------------------------------


def test_malformed_files_raise_without_content():
    with pytest.raises(ArchiveParseError) as info:
        parse_category_csv("c.x", "c.x,notanumber,1\nSECRETCELL\n", EXPORT)
    assert info.value.reason == "invalid_metadata"
    assert "SECRETCELL" not in repr(info.value.__dict__)


def test_duplicate_header_columns_rejected():
    with pytest.raises(ArchiveParseError) as info:
        parse_category_csv("c.x", "c.x,7014003,1\na,a\n", EXPORT)
    assert info.value.reason == "duplicate_columns"


def test_row_with_wrong_cell_count_is_invalid_row():
    text = "c.x,7014003,1\nstart_time,time_offset\n2026-01-01 10:00:00.000\n"
    assert parse_category_csv("c.x", text, EXPORT).skipped["invalid_row"] == 1


@pytest.mark.parametrize("bad", ["\x00", "\ud800", chr(0xDFFF)])
def test_unstorable_text_in_cell_or_header_is_invalid_encoding(bad):
    cell = f"c.x,7014003,1\ndatauuid,start_time\nu{bad},2026-01-01 10:00:00.000\n"
    header = f"c.x,7014003,1\ndatauuid{bad},start_time\nu,2026-01-01 10:00:00.000\n"
    for text in (cell, header):
        with pytest.raises(ArchiveParseError) as info:
            parse_category_csv("c.x", text, EXPORT)
        assert info.value.reason == "invalid_encoding"


def test_invalid_encoding_covers_exercise_and_excluded_paths():
    for category in ("com.samsung.shealth.exercise", "com.samsung.shealth.badge"):
        with pytest.raises(ArchiveParseError) as info:
            parse_category_csv(category, f"{category},7014003,1\nh\n\ud800\n", EXPORT)
        assert info.value.reason == "invalid_encoding"


@pytest.mark.parametrize(
    ("header", "column"), [(["datauuid", "day_time"], "T2"), (["datauuid", "create_time"], "T3")]
)
@pytest.mark.parametrize("value", ["", "garbage", "2026-13-01 00:00:00.000", "2026-01-01"])
def test_t2_t3_unparseable_time_is_invalid_time(header, column, value):
    assert parse("c.x", header, [["u", value]]).skipped["invalid_time"] == 1


def test_plan_file_validates_export_id_first():
    with pytest.raises(ArchiveParseError) as info:
        plan(export="9")
    assert info.value.reason == "invalid_export_id"


def test_bom_prefixed_generic_csv_is_parsed():
    text = "\ufeff" + make_csv("c.x", T1_HEADER, [t1_row()])
    assert len(parse_category_csv("c.x", text, EXPORT).rows) == 1


def test_read_category_rejects_invalid_category_name():
    for first in ("a b", "x" * 129, "a/b"):
        with pytest.raises(ArchiveParseError) as info:
            read_category(f"{first},7014003,1\n")
        assert info.value.reason == "invalid_category"


# --- read_category ------------------------------------------------------------------------


def test_read_category_returns_first_cell():
    assert read_category("com.samsung.health.hrv,7014003,1\nh\n") == "com.samsung.health.hrv"


def test_read_category_handles_bom_and_quotes():
    assert read_category("\ufeffcom.samsung.shealth.badge,7014003,1\n") == "com.samsung.shealth.badge"
    assert read_category('"com.samsung.health.hrv",7014003,1\n') == "com.samsung.health.hrv"
    assert read_category("\ufeff\"com.samsung.health.hrv\",7014003,1\n") == "com.samsung.health.hrv"


@pytest.mark.parametrize("text", ["", "\n", ",7014003,1\n", "\ufeff"])
def test_read_category_rejects_empty(text):
    with pytest.raises(ArchiveParseError) as info:
        read_category(text)
    assert info.value.reason == "invalid_metadata"


def test_read_category_malformed_has_no_content():
    text = "x" * (csv.field_size_limit() + 1)
    with pytest.raises(ArchiveParseError) as info:
        read_category(text)
    assert info.value.reason == "malformed_csv"
    assert info.value.line == 1


def test_exercise_delegates_to_us0014_parser():
    prefix = "com.samsung.health.exercise."
    header = [prefix + n for n in ("datauuid", "start_time", "end_time", "time_offset", "exercise_type", "pkg_name")]
    row = ["e1", "2026-01-01 10:00:00.000", "2026-01-01 11:00:00.000", "UTC+0100", "1002", PKG]
    result = parse("com.samsung.shealth.exercise", header, [row])
    assert result.rows[0].source_record_id == "e1"
    assert result.rows[0].payload["export_id"] == EXPORT
    assert result.rows[0].utc_offset_minutes == 60


def test_exercise_file_errors_propagate_as_exercise_errors():
    with pytest.raises(ExerciseCsvError) as info:
        parse_category_csv("com.samsung.shealth.exercise", "com.samsung.shealth.exercise,7014003,1\nfoo\n", EXPORT)
    assert info.value.reason == "missing_columns"


# --- file names ---------------------------------------------------------------------------


def test_derive_file_target_from_name():
    assert derive_file_target("abc-123.live_data.json") == ("abc-123", "live_data")
    assert derive_file_target("abc.com.samsung.live.json") == ("abc", "com.samsung.live")


@pytest.mark.parametrize(
    "name",
    ["", "noext", ".f.json", "a..json", "a.f.txt", "../a.f.json", "a/b.f.json", "a.f/g.json", "x" * 129 + ".f.json",
     "a." + "f" * 129 + ".json", "a.f-g.json", "a.f.json\n", "a\x00b.f.json", "a\x1fb.f.json", "a\x7fb.f\x00.json",
     "\ud800.f.json", "a\udc00b.f.json"],
)
def test_derive_file_target_rejects_bad_names(name):
    assert derive_file_target(name) is None


# --- file merge ---------------------------------------------------------------------------

NAME = "u1.live_data.json"
ROW = {"live_data": NAME}


def plan(content=None, *, name=NAME, row=ROW, stored=None, stored_export=None, export=EXPORT):
    return plan_file(
        name, {"a": 1} if content is None else content, row=row, stored_files=stored or {}, stored_export_id=stored_export, export_id=export
    )


def test_new_file_is_written_under_derived_key():
    decision = plan()
    assert decision == FileDecision("write", None, "u1", "live_data", {"a": 1}, EXPORT)


def test_no_record_when_row_missing_or_not_referencing_name():
    assert plan(row=None).reason == "no_record"
    assert plan(row={"live_data": "other.live_data.json"}).reason == "no_record"
    assert plan(row={"other": NAME}).reason == "no_record"
    assert plan(name="../evil.live_data.json").reason == "no_record"
    assert plan(row={"live_data": NAME}).action == "write"


def test_row_field_must_be_string_equal_to_name():
    assert plan(row={"live_data": 5}).reason == "no_record"


DEEP = []
for _ in range(100_000):
    DEEP = [DEEP]


@pytest.mark.parametrize(
    "content",
    ["\x00", {"a": "\x00"}, {"\x00": 1}, ["x", ["\x00"]], float("nan"), {"a": float("inf")}, [float("-inf")],
     {"a": [float("nan")]}, "\ud800", {"\udc00": 1}, {"a": "\udbff"}, ["\ud83d"], {1: 2}, {"a": {1, 2}}, b"x",
     DEEP],
)
def test_invalid_json_refused(content):
    decision = plan(content)
    assert (decision.action, decision.reason) == ("skip", "invalid_json")


def test_invalid_json_does_not_leak_content():
    decision = plan({"a": "\x00SECRETCONTENT"})
    assert "SECRETCONTENT" not in repr(decision)


def test_older_export_never_overwrites():
    decision = plan({"a": 2}, stored={"live_data": {"a": 1}}, stored_export="20270101000000")
    assert (decision.action, decision.reason) == ("skip", "older_export")


def test_older_export_can_add_missing_key_and_keeps_newer_export_id():
    decision = plan(stored={"other": 1}, stored_export="20270101000000")
    assert decision.action == "write"
    assert decision.export_id == "20270101000000"


def test_same_or_newer_export_overwrites_changed_content_and_raises_export_id():
    stored = {"live_data": {"a": 1}}
    same = plan({"a": 2}, stored=stored, stored_export=EXPORT)
    assert same.action == "write" and same.content == {"a": 2}
    newer = plan({"a": 2}, stored=stored, stored_export="20250101000000")
    assert newer.action == "write" and newer.export_id == EXPORT


def test_us0014_row_without_export_id_counts_as_oldest():
    assert plan({"a": 2}, stored={"live_data": {"a": 1}}, stored_export=None).action == "write"


def test_identical_file_rewrites_nothing():
    decision = plan({"a": 1}, stored={"live_data": {"a": 1}}, stored_export="20250101000000")
    assert (decision.action, decision.reason) == ("unchanged", None)
    older = plan({"a": 1}, stored={"live_data": {"a": 1}}, stored_export="20270101000000")
    assert older.action == "unchanged"


def test_identity_compares_json_types_not_python_equality():
    decision = plan(True, stored={"live_data": 1}, stored_export=EXPORT)
    assert decision.action == "write"


def _content_for_total(total: int) -> str:
    base = len(json.dumps({"live_data": ""}, separators=(",", ":")).encode())
    return "x" * (total - base)


def test_record_size_boundary_16_mib():
    assert MAX_FILES_BYTES == 16 * 1024 * 1024
    assert plan(_content_for_total(MAX_FILES_BYTES)).action == "write"
    decision = plan(_content_for_total(MAX_FILES_BYTES + 1))
    assert (decision.action, decision.reason) == ("skip", "record_too_large")


def test_record_size_counts_existing_files():
    stored = {"big": "x" * (MAX_FILES_BYTES - 100)}
    decision = plan(_content_for_total(500), stored=stored)
    assert decision.reason == "record_too_large"


def test_valid_surrogate_pair_content_is_written():
    assert plan(json.loads('"\\ud83d\\ude00"')).action == "write"


def test_plan_file_chain_applies_earlier_decisions_to_the_cap():
    row = {"f1": "u1.f1.json", "f2": "u1.f2.json"}
    half = _content_for_total(MAX_FILES_BYTES // 2 + 1000)
    first_content = half
    first = plan_file("u1.f1.json", first_content, row=row, stored_files={}, stored_export_id=None, export_id=EXPORT)
    assert first.action == "write"
    alone = plan_file("u1.f2.json", first_content, row=row, stored_files={}, stored_export_id=None, export_id=EXPORT)
    assert alone.action == "write"
    chained = plan_file(
        "u1.f2.json", first_content, row=row, stored_files={"f1": first.content},
        stored_export_id=first.export_id, export_id=EXPORT,
    )
    assert (chained.action, chained.reason) == ("skip", "record_too_large")


# --- generic row loop ---------------------------------------------------------------------

LOOP_HEADER = ["datauuid", "start_time", "time_offset"]


def loop_rows(count: int) -> list[list[str]]:
    return [[f"id{i}", "2026-01-01 10:00:00.000", "UTC+0000"] for i in range(count)]


def test_20000_rows_accepted_and_20001_rejected():
    assert len(parse("c.x", LOOP_HEADER, loop_rows(20_000)).rows) == 20_000
    with pytest.raises(ArchiveParseError) as info:
        parse("c.x", LOOP_HEADER, loop_rows(20_001))
    assert info.value.reason == "too_many_rows"


def test_blank_lines_ignored_and_not_counted():
    lines = ["c.x,7014003,1", ",".join(LOOP_HEADER), ""]
    for row in loop_rows(20_000):
        lines += [",".join(row), ""]
    result = parse_category_csv("c.x", "\n".join(lines) + "\n", EXPORT)
    assert len(result.rows) == 20_000
    assert sum(result.skipped.values()) == 0


def test_oversized_cell_is_malformed_csv_without_content():
    secret = "SECRETCELL" * (csv.field_size_limit() // 10 + 1)
    text = f"c.x,7014003,1\n{','.join(LOOP_HEADER)}\nu1,{secret},UTC+0000\n"
    with pytest.raises(ArchiveParseError) as info:
        parse_category_csv("c.x", text, EXPORT)
    assert info.value.reason == "malformed_csv"
    assert info.value.line == 3
    assert "SECRETCELL" not in repr(info.value.__dict__) + str(info.value)
