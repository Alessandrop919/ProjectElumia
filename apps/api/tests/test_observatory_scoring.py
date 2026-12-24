"""Boundary tests for the daily scoring of the Weekly Observatory Briefing."""

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from itertools import product

import pytest

from api.services.observatory_scoring import (
    ALIGNMENT_WEIGHTS,
    RECOVERY_WEIGHTS,
    calories_score,
    combine_scores,
    daily_steps,
    hrv_baseline,
    hrv_score,
    merge_sleep_minutes,
    nutrition_score,
    protein_score,
    recovery_score,
    round_score,
    sleep_score,
    steps_score,
    training_score,
)


@pytest.mark.parametrize(
    ("consumed", "expected"),
    [
        ("999", "0"),
        ("1000", "0"),
        ("1020", "2.5"),
        ("1780", "97.5"),
        ("1800", "100"),
        ("2200", "100"),
        ("2220", "97.5"),
        ("2980", "2.5"),
        ("3000", "0"),
        ("3001", "0"),
    ],
)
def test_calories_curve(consumed: str, expected: str) -> None:
    assert calories_score(Decimal(consumed), 2000) == Decimal(expected)


def test_protein_curve() -> None:
    target = Decimal(100)
    assert protein_score(Decimal(0), target) == 0
    assert protein_score(Decimal(45), target) == 50
    assert protein_score(Decimal("89.1"), target) == 99
    assert protein_score(Decimal(90), target) == 100
    assert protein_score(Decimal(200), target) == 100
    assert protein_score(Decimal(0), Decimal(0)) == 100


def test_nutrition_score() -> None:
    args = (Decimal(2000), 2000, Decimal(45), Decimal(100))
    assert nutrition_score(1, *args) == 80
    assert nutrition_score(0, *args) is None


@pytest.mark.parametrize(
    ("minutes", "expected"),
    [
        (0, "0"),
        (180, "0"),
        (240, "25"),
        (300, "50"),
        (414, "97.5"),
        (420, "100"),
        (540, "100"),
        (542, "99.5"),
        (600, "85"),
        (660, "70"),
        (661, "70"),
        (1440, "70"),
    ],
)
def test_sleep_curve(minutes: int, expected: str) -> None:
    assert sleep_score(minutes) == Decimal(expected)


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("59", "0"),
        ("60", "0"),
        ("60.35", "1"),
        ("77.5", "50"),
        ("94.65", "99"),
        ("95", "100"),
        ("140", "100"),
    ],
)
def test_hrv_curve(value: str, expected: str) -> None:
    assert hrv_score(Decimal(value), Decimal(100)) == Decimal(expected)


def test_steps_and_training() -> None:
    assert steps_score(0, 8000) == 0
    assert steps_score(7999, 8000) == Decimal("99.9875")
    assert steps_score(8000, 8000) == 100
    assert steps_score(20000, 8000) == 100
    assert training_score(0) is None
    assert training_score(2) == 100


def test_round_score_is_half_up() -> None:
    assert round_score(Decimal("72.5")) == 73
    assert round_score(Decimal("72.4999")) == 72


@pytest.mark.parametrize("present", list(product([True, False], repeat=3)))
def test_pillar_combinations(present: tuple[bool, bool, bool]) -> None:
    scores = {
        name: 80 if has else None for name, has in zip(ALIGNMENT_WEIGHTS, present)
    }
    score, weights = combine_scores(ALIGNMENT_WEIGHTS, scores)

    assert score == (80 if any(present) else None)
    assert sum(weights.values()) == (Decimal("100.0") if any(present) else 0)
    assert [weights[name] > 0 for name in ALIGNMENT_WEIGHTS] == list(present)


@pytest.mark.parametrize("weights", [ALIGNMENT_WEIGHTS, RECOVERY_WEIGHTS])
def test_effective_weights_always_add_up(weights: dict[str, int]) -> None:
    for present in product([True, False], repeat=3):
        if any(present):
            scores = {name: 50 if has else None for name, has in zip(weights, present)}
            assert sum(combine_scores(weights, scores)[1].values()) == Decimal("100.0")


def test_worked_example_without_recovery() -> None:
    score, weights = combine_scores(
        ALIGNMENT_WEIGHTS, {"training": 75, "nutrition": 82, "recovery": None}
    )
    assert score == 78
    assert weights == {
        "training": Decimal("53.3"),
        "nutrition": Decimal("46.7"),
        "recovery": Decimal("0.0"),
    }


def test_rest_day_uses_only_nutrition_and_recovery() -> None:
    score, weights = combine_scores(
        ALIGNMENT_WEIGHTS,
        {"training": training_score(0), "nutrition": 90, "recovery": 60},
    )
    assert score == 78  # (35 * 90 + 25 * 60) / 60 = 77.5
    assert weights["training"] == 0


def test_recovery_rounds_each_sub_score_first() -> None:
    # 72.5 -> 73, so (50 * 73 + 20 * 72) / 70 = 72.71.
    score, weights = recovery_score(Decimal("72.5"), None, Decimal("72.4"))
    assert score == 73
    assert weights["sleep"] == Decimal("71.4")
    assert recovery_score(None, None, None)[0] is None


def _at(day: int, hour: int, minute: int = 0) -> datetime:
    return datetime(2026, 3, day, hour, minute, tzinfo=UTC)


def test_sleep_overlapping_split_and_crossing_midnight() -> None:
    overlapping = [(_at(2, 2), _at(2, 7)), (_at(1, 23), _at(2, 3))]
    assert merge_sleep_minutes(overlapping) == 480
    assert merge_sleep_minutes([*overlapping, (_at(2, 4), _at(2, 5))]) == 480
    split = [(_at(1, 23, 30), _at(2, 3)), (_at(2, 4), _at(2, 6))]
    assert merge_sleep_minutes(split) == 330


def test_sleep_cap_and_malformed_intervals() -> None:
    assert merge_sleep_minutes([(_at(1, 0), _at(2, 6))]) == 1440
    bad = [(None, _at(2, 7)), (_at(2, 1), None), (_at(2, 7), _at(2, 1))]
    assert merge_sleep_minutes(bad) is None
    assert merge_sleep_minutes([]) is None
    assert merge_sleep_minutes([*bad, (_at(2, 0), _at(2, 1))]) == 60


def test_daily_steps_takes_the_largest_row() -> None:
    assert daily_steps(["4100", "6200", "8300"]) == 8300
    assert daily_steps(["0"]) == 0
    assert daily_steps(["200000"]) == 200_000
    assert daily_steps(["200001", "12"]) == 12


@pytest.mark.parametrize(
    "raw",
    [
        "",
        "abc",
        "12.5",
        "-3",
        "+3",
        " 12",
        "1_000",
        "²",
        "١٢",
        "200001",
        "9" * 5000,
        500,
        None,
    ],
)
def test_daily_steps_ignores_malformed_counts(raw: object) -> None:
    assert daily_steps([raw]) is None


DAY = date(2026, 3, 30)


def _days_before(*values: int) -> dict[date, Decimal]:
    return {DAY - timedelta(days=i): Decimal(v) for i, v in enumerate(values, start=1)}


def test_hrv_baseline_needs_seven_days() -> None:
    assert hrv_baseline(_days_before(*[50] * 6), DAY) is None
    assert hrv_baseline(_days_before(*[50] * 7), DAY) == 50


def test_hrv_baseline_even_number_of_days() -> None:
    assert hrv_baseline(_days_before(10, 20, 30, 40, 50, 60, 70, 80), DAY) == 45


def test_hrv_baseline_window_excludes_the_day_and_older_values() -> None:
    values = _days_before(*[50] * 6)
    values[DAY] = Decimal(200)
    values[DAY + timedelta(days=1)] = Decimal(200)
    values[DAY - timedelta(days=29)] = Decimal(200)
    assert hrv_baseline(values, DAY) is None
    values[DAY - timedelta(days=28)] = Decimal(50)
    assert hrv_baseline(values, DAY) == 50
