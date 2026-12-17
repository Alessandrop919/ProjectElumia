from datetime import UTC, datetime
from decimal import Decimal

import pytest

from api.health.samsung_exercise_csv import (
    ACTIVITY_TYPE_BY_CODE,
    ExerciseCsvError,
    parse_exercise_csv,
    project_exercise,
)

P = "com.samsung.health.exercise."
META = "com.samsung.shealth.exercise,12345,1"
BASE_COLS = ["datauuid", "start_time", "end_time", "time_offset", "exercise_type", "pkg_name"]
PKG = "com.sec.android.app.shealth"


def header(cols=None, trailing=False):
    cols = BASE_COLS if cols is None else cols
    return ",".join(P + c for c in cols) + ("," if trailing else "")


def row(uuid="a1", start="2024-05-01 10:00:00.000", end="2024-05-01 11:00:00.000",
        offset="UTC+0200", typ="1002", pkg=PKG, extra=""):
    return f"{uuid},{start},{end},{offset},{typ},{pkg}{extra}"


def doc(*rows, cols=None, meta=META, trailing=False):
    return "\n".join([meta, header(cols, trailing), *rows]) + "\n"


def fail(text):
    with pytest.raises(ExerciseCsvError) as exc:
        parse_exercise_csv(text)
    return exc.value


# --- file-level ---------------------------------------------------------

@pytest.mark.parametrize(
    "meta",
    ["", "com.samsung.shealth.exercise,1", "com.other,1,1", "com.samsung.shealth.exercise,x,1",
     "com.samsung.shealth.exercise,1,y"],
)
def test_invalid_metadata(meta):
    err = fail(doc(row(), meta=meta) if meta else "")
    assert (err.reason, err.line) == ("invalid_metadata", 1)


def test_metadata_versions_not_pinned():
    result = parse_exercise_csv(doc(row(), meta="com.samsung.shealth.exercise,999,42"))
    assert result.format_version == "999"
    assert len(result.rows) == 1


def test_missing_header():
    err = fail(META + "\n")
    assert (err.reason, err.line) == ("missing_header", 2)


def test_missing_required_columns_lists_names_only():
    err = fail(doc(cols=["datauuid", "start_time"]))
    assert err.reason == "missing_columns"
    assert P + "pkg_name" in err.columns and P + "datauuid" not in err.columns


def test_duplicate_header_names():
    err = fail(doc(cols=BASE_COLS + ["datauuid"]))
    assert (err.reason, err.columns) == ("duplicate_columns", (P + "datauuid",))


def test_trailing_empty_header_cell_ignored_and_row_trailing_cell_tolerated():
    result = parse_exercise_csv(doc(row() + ",", trailing=True))
    assert len(result.rows) == 1
    assert sum(result.skipped.values()) == 0


def test_bom_removed():
    assert len(parse_exercise_csv("﻿" + doc(row())).rows) == 1


def test_unknown_columns_kept_and_empty_cells_omitted():
    text = doc(row(extra=",,7"), cols=BASE_COLS + ["distance", "weird"])
    parsed = parse_exercise_csv(text).rows[0].payload
    assert parsed["format_version"] == "12345"
    assert parsed["row"][P + "weird"] == "7"
    assert P + "distance" not in parsed["row"]
    assert parsed["row"][P + "datauuid"] == "a1"


def test_row_cap_exactly_20000_and_20001():
    ok = parse_exercise_csv(doc(*[row(uuid=f"u{i}") for i in range(20000)]))
    assert len(ok.rows) == 20000
    err = fail(doc(*[row(uuid=f"u{i}") for i in range(20001)]))
    assert err.reason == "too_many_rows" and err.line == 20003


def test_row_cap_counts_skipped_rows():
    err = fail(doc(*["bad"] * 20001))
    assert err.reason == "too_many_rows"


def test_blank_lines_ignored():
    assert len(parse_exercise_csv(doc(row(), "", row(uuid="a2"))).rows) == 2


def test_error_message_has_no_cell_values():
    err = fail(doc(cols=["datauuid"]))
    assert "a1" not in str(err) and "a1" not in err.columns


# --- row-level ----------------------------------------------------------

@pytest.mark.parametrize(
    ("bad_row", "reason"),
    [
        ("a1,only", "invalid_row"),
        (row() + ",x,y", "invalid_row"),
        (row(uuid=""), "invalid_id"),
        (row(uuid="x" * 129), "invalid_id"),
        (row(start="2024-05-01T10:00:00"), "invalid_time"),
        (row(start="nope"), "invalid_time"),
        (row(end="2024-05-01 09:00:00"), "invalid_time"),
        (row(end=""), "invalid_time"),
        (row(start="2024-13-01 10:00:00"), "invalid_time"),
        (row(offset="UTC+2"), "invalid_offset"),
        (row(offset="UTC+1500"), "invalid_offset"),
        (row(offset="UTC+0175"), "invalid_offset"),
        (row(offset="GMT+0100"), "invalid_offset"),
        (row(pkg="com.other.app"), "other_source"),
        (row(pkg=""), "other_source"),
    ],
)
def test_each_skip_reason(bad_row, reason):
    result = parse_exercise_csv(doc(bad_row, row(uuid="good")))
    assert result.skipped[reason] == 1
    assert sum(result.skipped.values()) == 1
    assert [r.source_record_id for r in result.rows] == ["good"]


def test_id_of_128_chars_accepted():
    assert len(parse_exercise_csv(doc(row(uuid="x" * 128))).rows) == 1


def test_duplicate_datauuid_skipped_first_kept():
    result = parse_exercise_csv(doc(row(), row(typ="1001")))
    assert result.skipped["invalid_id"] == 1
    assert result.rows[0].payload["row"][P + "exercise_type"] == "1002"


def test_parsed_row_values():
    r = parse_exercise_csv(doc(row(offset="UTC-0330", start="2024-05-01 10:00:00"))).rows[0]
    assert r.start_at == datetime(2024, 5, 1, 10, tzinfo=UTC)
    assert r.utc_offset_minutes == -210
    assert parse_exercise_csv(doc(row(offset="UTC+1400"))).rows[0].utc_offset_minutes == 840


def test_quoted_field_with_comma_and_newline():
    text = doc(row(extra=',"a,b\nc"'), cols=BASE_COLS + ["comment"])
    assert parse_exercise_csv(text).rows[0].payload["row"][P + "comment"] == "a,b\nc"


# --- projection ---------------------------------------------------------

def proj(**cols):
    base = {P + "start_time": "2024-05-01 10:00:00.000", P + "end_time": "2024-05-01 11:00:00.000",
            P + "time_offset": "UTC+0200", P + "exercise_type": "1002"}
    base.update({P + k: v for k, v in cols.items()})
    return project_exercise(base)


MAPPING = {
    "walking": [1001],
    "running": [1002, 15005],
    "cycling": [11007, 13004, 15003],
    "hiking": [13001, 13003],
    "swimming": [14001],
    "strength_training": [15002, 10004, 10005, 10006, *range(10011, 10025), 10026, 10027],
    "circuit_training": [10007],
    "elliptical": [15006],
    "rowing": [14010, 15004],
    "stair_stepper": [15001],
    "yoga": [9002],
    "pilates": [9001],
}


@pytest.mark.parametrize(("activity", "codes"), MAPPING.items())
def test_every_mapping_row(activity, codes):
    for code in codes:
        out = proj(exercise_type=str(code))
        assert (out.activity_type, out.source_type_code) == (activity, code)


def test_mapping_has_no_extra_codes():
    assert set(ACTIVITY_TYPE_BY_CODE) == {c for codes in MAPPING.values() for c in codes}


@pytest.mark.parametrize(("code", "stored"), [
    ("0", 0), ("99999", 99999), ("10008", 10008), ("10025", 10025),
    ("100000", 0), ("-1", 0), ("abc", 0), ("1.5", 0), ("1_0", 0), ("", 0),
])
def test_other_and_out_of_range_codes(code, stored):
    out = proj(exercise_type=code)
    assert out.activity_type == "other"
    assert out.source_type_code == stored


def test_missing_exercise_type_is_other():
    base = {P + "start_time": "2024-05-01 10:00:00", P + "end_time": "2024-05-01 11:00:00",
            P + "time_offset": "UTC+0000"}
    assert project_exercise(base).source_type_code == 0


def test_unit_conversions():
    out = proj(duration="3599500", distance="5234.5", calorie="312.45",
               mean_heart_rate="140.5", min_heart_rate="90", max_heart_rate="180")
    assert out.duration_seconds == 3600
    assert out.distance_km == Decimal("5.235")
    assert out.calories_kcal == Decimal("312.5")
    assert (out.heart_rate_avg, out.heart_rate_min, out.heart_rate_max) == (141, 90, 180)
    assert out.start_at == datetime(2024, 5, 1, 10, tzinfo=UTC)
    assert out.utc_offset_minutes == 120


def test_zero_distance_kept_zero_heart_rate_null():
    out = proj(distance="0", mean_heart_rate="0", min_heart_rate="0", max_heart_rate="0")
    assert out.distance_km == Decimal("0.000")
    assert (out.heart_rate_avg, out.heart_rate_min, out.heart_rate_max) == (None, None, None)


def test_missing_duration_falls_back_to_end_minus_start():
    assert proj().duration_seconds == 3600
    assert proj(duration="1500").duration_seconds == 2


def test_missing_optional_values_are_null():
    out = proj()
    assert (out.distance_km, out.calories_kcal, out.heart_rate_avg) == (None, None, None)


@pytest.mark.parametrize("bad", ["nan", "NaN", "inf", "-inf", "Infinity", "1e999", "abc", "1_0", " 1", "0x10", "1,5"])
def test_non_finite_or_malformed_become_null(bad):
    out = proj(duration=bad, distance=bad, calorie=bad, mean_heart_rate=bad)
    assert out.duration_seconds is None
    assert out.distance_km is None
    assert out.calories_kcal is None
    assert out.heart_rate_avg is None


def test_out_of_range_become_null():
    out = proj(duration="-1000", distance="20000000", calorie="100000001",
               mean_heart_rate="19", min_heart_rate="251", max_heart_rate="-5")
    assert out.duration_seconds is None
    assert out.distance_km is None
    assert out.calories_kcal is None
    assert (out.heart_rate_avg, out.heart_rate_min, out.heart_rate_max) == (None, None, None)
    assert proj(duration="604800000").duration_seconds == 604800
    assert proj(duration="604800500").duration_seconds is None


def test_projection_of_parsed_row_roundtrip():
    text = doc(row(extra=",1800000,1000"), cols=BASE_COLS + ["duration", "distance"])
    out = project_exercise(parse_exercise_csv(text).rows[0].payload["row"])
    assert (out.activity_type, out.duration_seconds, out.distance_km) == ("running", 1800, Decimal("1.000"))


# --- hardening ----------------------------------------------------------

@pytest.mark.parametrize("bad", ["1e9999999", "-1e9999999", "1e99999999999", "9" * 5000])
def test_huge_magnitudes_do_not_raise(bad):
    out = proj(duration=bad, distance=bad, calorie=bad, mean_heart_rate=bad)
    assert out.duration_seconds is None
    assert out.distance_km is None or out.distance_km == 0
    assert out.calories_kcal is None or out.calories_kcal == 0
    assert out.heart_rate_avg is None


def test_tiny_values_round_to_zero():
    out = proj(distance="1e-9999999", duration="1e-9999999")
    assert out.distance_km == 0 and out.duration_seconds == 0


def test_type_code_with_huge_digit_string():
    out = proj(exercise_type="1" * 5000)
    assert (out.activity_type, out.source_type_code) == ("other", 0)


def test_number_regex_is_linear_on_adversarial_input():
    import time

    start = time.perf_counter()
    out = proj(duration="1" * 100000 + "x", distance="1" * 100000 + "x")
    assert time.perf_counter() - start < 1
    assert out.duration_seconds is None and out.distance_km is None


def test_duplicate_columns_error_is_bounded():
    names = [f"d{i}" for i in range(100)] * 2
    err = fail(f"{META}\n{header(BASE_COLS)},{','.join(names)}\n")
    assert err.reason == "duplicate_columns"
    assert len(err.columns) <= 20
    assert all(len(name) <= 128 for name in err.columns)


def test_huge_header_fails_fast_with_bounded_error():
    import time

    names = ",".join(f"c{i}" for i in range(100_000))
    start = time.perf_counter()
    err = fail(f"{META}\n{header(BASE_COLS)},{names}\n")
    assert time.perf_counter() - start < 2
    assert (err.reason, err.line, err.columns) == ("malformed_csv", 2, ())


def test_exactly_512_columns_accepted_and_513_rejected():
    extra = [f"c{i}" for i in range(512 - len(BASE_COLS))]
    assert parse_exercise_csv(doc(cols=BASE_COLS + extra)).rows == []
    err = fail(doc(cols=BASE_COLS + extra + ["one_more"]))
    assert (err.reason, err.line) == ("malformed_csv", 2)


def test_header_name_length_boundary():
    ok_name = "x" * (128 - len(P))
    result = parse_exercise_csv(doc(row(extra=",1"), cols=BASE_COLS + [ok_name]))
    assert result.rows[0].payload["row"][P + ok_name] == "1"
    err = fail(doc(cols=BASE_COLS + [ok_name + "x"]))
    assert (err.reason, err.line) == ("malformed_csv", 2)


def test_long_header_name_in_130k_range_rejected():
    err = fail(doc(cols=BASE_COLS + ["x" * 130_000]))
    assert err.reason == "malformed_csv"


def test_format_version_length_boundary():
    ok = parse_exercise_csv(doc(row(), meta="com.samsung.shealth.exercise," + "1" * 20 + ",1"))
    assert ok.format_version == "1" * 20
    err = fail(doc(row(), meta="com.samsung.shealth.exercise," + "1" * 21 + ",1"))
    assert (err.reason, err.line) == ("invalid_metadata", 1)
    err = fail(doc(row(), meta="com.samsung.shealth.exercise," + "1" * 130_000 + ",1"))
    assert err.reason == "invalid_metadata"


def test_nul_in_any_cell_is_invalid_row():
    text = doc(
        row(uuid="a\x001", extra=",n"),
        row(uuid="a2", pkg=PKG + "\x00", extra=",n"),
        row(uuid="a3", extra=",n\x00"),
        row(uuid="a4", extra=",\x00"),
        row(uuid="ok", extra=",n"),
        cols=BASE_COLS + ["note"],
    )
    result = parse_exercise_csv(text)
    assert result.skipped["invalid_row"] == 4
    assert [r.source_record_id for r in result.rows] == ["ok"]


def test_nul_in_header_is_malformed():
    err = fail(doc(cols=BASE_COLS + ["a\x00b"]))
    assert (err.reason, err.line) == ("malformed_csv", 2)


def test_oversized_field_in_header_is_malformed_csv():
    err = fail(doc(cols=BASE_COLS + ["x" * 131073]))
    assert (err.reason, err.line) == ("malformed_csv", 2)


def test_oversized_field_in_data_row_is_malformed_csv():
    err = fail(doc(row(), row(uuid="x" * 131073)))
    assert err.reason == "malformed_csv"
    assert err.line == 4


def test_crlf_file():
    text = doc(row(), row(uuid="a2")).replace("\n", "\r\n")
    result = parse_exercise_csv(text)
    assert [r.source_record_id for r in result.rows] == ["a1", "a2"]
    assert result.rows[0].payload["row"][P + "pkg_name"] == PKG


def test_duplicate_id_after_row_skipped_for_other_reason():
    result = parse_exercise_csv(doc(row(start="bad"), row()))
    assert result.skipped["invalid_time"] == 1
    assert result.skipped["invalid_id"] == 1
    assert result.rows == []


@pytest.mark.parametrize(
    ("bad_row", "reason"),
    [
        (row(uuid="", offset="x", pkg="o") + ",extra,cells", "invalid_row"),
        (row(uuid="", start="bad", offset="x", pkg="o"), "invalid_id"),
        (row(start="bad", offset="x", pkg="o"), "invalid_time"),
        (row(offset="x", pkg="o"), "invalid_offset"),
        (row(pkg="o"), "other_source"),
    ],
)
def test_skip_precedence(bad_row, reason):
    result = parse_exercise_csv(doc(bad_row))
    assert result.skipped[reason] == 1 and sum(result.skipped.values()) == 1


def test_end_equal_start_accepted():
    ts = "2024-05-01 10:00:00"
    assert len(parse_exercise_csv(doc(row(start=ts, end=ts))).rows) == 1


@pytest.mark.parametrize(
    ("offset", "minutes"),
    [("UTC-1400", -840), ("UTC+1400", 840), ("UTC+0000", 0), ("UTC-1401", None), ("UTC+1401", None)],
)
def test_offset_bounds(offset, minutes):
    result = parse_exercise_csv(doc(row(offset=offset)))
    if minutes is None:
        assert result.skipped["invalid_offset"] == 1
    else:
        assert result.rows[0].utc_offset_minutes == minutes


@pytest.mark.parametrize(
    ("frac", "ok"), [("", True), (".1", True), (".12", True), (".123", True), (".1234", False), (".", False)]
)
def test_fraction_digits(frac, ok):
    result = parse_exercise_csv(doc(row(start="2024-05-01 10:00:00" + frac)))
    assert len(result.rows) == (1 if ok else 0)


def test_row_level_line_number_with_multiline_quoted_field():
    first = row(extra=',"a\nb"')
    rows = [first] + [row(uuid=f"u{i}", extra=",x") for i in range(20000)]
    err = fail(doc(*rows, cols=BASE_COLS + ["note"]))
    assert err.reason == "too_many_rows"
    assert err.line == 20004  # lines 1-2, 2-line first row (3-4), then u0..u19999 on lines 5-20004


def test_negative_tiny_values_become_zero_not_negative_zero():
    out = proj(distance="-0.0004", calorie="-0.04")
    assert out.distance_km == 0 and not out.distance_km.is_signed()
    assert out.calories_kcal == 0 and not out.calories_kcal.is_signed()


@pytest.mark.parametrize(
    "cell",
    ["２０２４-05-01 10:00:00", "2024-05-01 １0:00:00", "2024-05-01 10:00:00.١"],
)
def test_unicode_digits_invalid_time(cell):
    assert parse_exercise_csv(doc(row(start=cell))).skipped["invalid_time"] == 1


def test_unicode_digits_invalid_offset():
    assert parse_exercise_csv(doc(row(offset="UTC+０１００"))).skipped["invalid_offset"] == 1


def test_unicode_digits_in_numbers_and_type_code():
    out = proj(exercise_type="１００２", duration="１", distance="١", calorie="１")
    assert out.source_type_code == 0
    assert (out.duration_seconds, out.distance_km, out.calories_kcal) == (None, None, None)


def test_unicode_digits_in_metadata():
    err = fail(doc(row(), meta="com.samsung.shealth.exercise,１,1"))
    assert err.reason == "invalid_metadata"
