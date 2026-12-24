"""Boundary tests for the daily scoring of the Weekly Observatory Briefing."""

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from itertools import product

import pytest

from api.services.observatory_scoring import (
    ALIGNMENT_WEIGHTS,
    RECOVERY_WEIGHTS,
    DayInput,
    NutritionTargets,
    WeekInput,
    WeekScores,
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
    score_change,
    score_week,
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


# -------------------------------------------------------------------------- weekly scoring

# DAY is a Monday; the tests name the days of its week by offset 0..6.
TARGETS = NutritionTargets(calories_kcal=2000, protein_g=Decimal(100))
FULL_MEALS = {
    "entry_count": 2,
    "calories_kcal": Decimal(2000),
    "protein_g": Decimal(100),
}
AFTER_WEEK = 14


def _week(
    days: dict[int, dict] | None = None,
    *,
    today: int = AFTER_WEEK,
    targets: NutritionTargets | None = TARGETS,
    hrv: dict[date, Decimal] | None = None,
    trained_before: bool = True,
) -> WeekScores:
    days = days or {}
    return score_week(
        WeekInput(
            days=[
                DayInput(date=DAY + timedelta(days=i), **days.get(i, {}))
                for i in range(7)
            ],
            today=DAY + timedelta(days=today),
            weekly_workout_target=4,
            daily_step_target=8000,
            nutrition_targets=targets,
            hrv_by_day=hrv or {},
            has_workout_before_week_end=trained_before,
        )
    )


@pytest.mark.parametrize(
    ("calories", "protein", "protein_target", "counted"),
    [
        ("1799.9", "100", "100", False),
        ("1800", "90", "100", True),
        ("2000", "89.9", "100", False),
        ("1800", "0", "0", True),
        ("3500", "100", "100", True),
    ],
)
def test_today_nutrition_counts_from_90_percent_of_both_targets(
    calories: str, protein: str, protein_target: str, counted: bool
) -> None:
    today = {
        "entry_count": 1,
        "calories_kcal": Decimal(calories),
        "protein_g": Decimal(protein),
    }
    week = _week(
        {0: FULL_MEALS, 1: FULL_MEALS, 2: today},
        today=2,
        targets=NutritionTargets(2000, Decimal(protein_target)),
    )

    assert week.days[2].status == "in_progress"
    assert (week.days[2].nutrition_score is not None) is counted
    assert week.nutrition.elapsed_days == week.nutrition.logged_days == 2 + counted


def test_uncounted_today_does_not_lower_nutrition() -> None:
    today = {"entry_count": 1, "calories_kcal": Decimal(500)}
    week = _week({0: FULL_MEALS, 1: FULL_MEALS, 2: today}, today=2)

    assert week.nutrition.score == 100
    assert week.nutrition.avg_calories_kcal == 2000.0


@pytest.mark.parametrize(("count", "counted"), [(7999, False), (8000, True)])
def test_today_steps_count_from_the_target(count: int, counted: bool) -> None:
    week = _week({0: {"steps": 4000}, 1: {"steps": count}}, today=1)

    assert week.days[0].steps_counted  # a completed day below target counts
    assert week.days[1].steps_counted is counted
    assert week.recovery.steps.days_count == 1 + counted
    assert week.recovery.steps.avg_steps == (6000 if counted else 4000)
    assert week.recovery.steps.score == (75 if counted else 50)


def test_today_workout_sleep_and_hrv_count_at_once() -> None:
    hrv = {DAY - timedelta(days=i): Decimal(50) for i in range(1, 8)}
    hrv[DAY] = Decimal(50)
    week = _week({0: {"session_count": 1, "sleep_minutes": 480}}, today=0, hrv=hrv)

    today = week.days[0]
    assert (today.training_score, today.recovery_score) == (100, 100)
    assert today.alignment_score == 100
    assert week.training.score == 25


def test_a_week_without_workouts_before_the_first_one_is_not_available() -> None:
    # Never trained, or the first workout comes after the week.
    week = _week({0: FULL_MEALS}, trained_before=False)

    assert week.training.score is None
    assert week.training.effective_weight_pct == 0.0
    assert week.nutrition.effective_weight_pct == 100.0


def test_an_empty_week_has_no_scores() -> None:
    week = _week()

    assert week.alignment_score is None
    assert week.training.score is None
    assert week.nutrition.score is None
    assert week.recovery.score is None
    assert week.nutrition.logged_days == 0
    assert week.nutrition.avg_calories_kcal is None
    assert week.recovery.sleep.avg_minutes is None
    assert week.recovery.hrv.baseline_ms is None
    assert all(d.alignment_score is None for d in week.days)


@pytest.mark.parametrize("day", [{**FULL_MEALS}, {"sleep_minutes": 480}])
def test_a_tracked_week_without_workouts_scores_training_zero(day: dict) -> None:
    week = _week({0: day})

    assert week.training.score == 0
    assert week.alignment_score is not None and week.alignment_score < 100
    assert week.days[0].training_score is None  # rest day (D5)


def test_training_is_capped_and_does_not_need_other_pillars() -> None:
    week = _week({0: {"session_count": 3}, 1: {"session_count": 3}})

    assert week.training.score == week.alignment_score == 100
    assert week.training.sessions_count == 6
    assert week.training.effective_weight_pct == 100.0


def test_future_days_are_ignored() -> None:
    hrv = {DAY - timedelta(days=i): Decimal(50) for i in range(-4, 8)}
    future = {**FULL_MEALS, "session_count": 1, "sleep_minutes": 480, "steps": 9000}
    week = _week({0: FULL_MEALS, 4: future}, today=1, hrv=hrv)

    day = week.days[4]
    assert day.status == "future"
    assert day.alignment_score is None
    assert day.training_score is None
    assert day.nutrition_score is None
    assert day.recovery_score is None
    assert week.training.sessions_count == 0
    assert week.nutrition.logged_days == week.nutrition.elapsed_days == 1
    assert week.recovery.sleep.days_count == week.recovery.steps.days_count == 0
    assert week.recovery.hrv.days_count == 2  # Monday and today only


def test_nutrition_combines_daily_scores_and_logging_consistency() -> None:
    # Daily score 80 on 4 of 7 days: 0.80 * 80 + 20 * 4 / 7 = 75.43.
    day = {
        "entry_count": 1,
        "calories_kcal": Decimal(2000),
        "protein_g": Decimal(45),
    }
    week = _week({i: day for i in range(4)})

    assert week.nutrition.score == 75
    assert (week.nutrition.logged_days, week.nutrition.elapsed_days) == (4, 7)
    assert (week.nutrition.avg_calories_kcal, week.nutrition.avg_protein_g) == (
        2000.0,
        45.0,
    )


def test_without_nutrition_targets_there_is_no_score_and_today_never_counts() -> None:
    week = _week({0: FULL_MEALS, 1: FULL_MEALS}, today=1, targets=None)

    assert week.nutrition.score is None
    assert week.nutrition.effective_weight_pct == 0.0
    assert (week.nutrition.logged_days, week.nutrition.elapsed_days) == (1, 1)
    assert week.nutrition.avg_protein_g == 100.0
    assert week.days[0].nutrition_score is None


def test_no_logged_days_gives_no_nutrition_score() -> None:
    week = _week({0: {"session_count": 1}})

    assert week.nutrition.score is None
    assert week.nutrition.elapsed_days == 7


def test_recovery_averages_cover_the_scored_days() -> None:
    # Six earlier days: Monday has no baseline, Tuesday is the first scored day.
    hrv = {DAY - timedelta(days=i): Decimal(50) for i in range(1, 7)}
    hrv |= {
        DAY: Decimal(80),
        DAY + timedelta(days=1): Decimal("40.05"),
        DAY + timedelta(days=2): Decimal(60),
    }
    week = _week(
        {
            0: {"sleep_minutes": 300},
            1: {"sleep_minutes": 301},
            2: {"steps": 100},
        },
        today=2,
        hrv=hrv,
    )

    sleep, hrv_week, steps = (
        week.recovery.sleep,
        week.recovery.hrv,
        week.recovery.steps,
    )
    assert (sleep.days_count, sleep.avg_minutes, sleep.score) == (2, 301, 50)
    assert (hrv_week.days_count, hrv_week.avg_ms) == (2, 50.0)
    assert hrv_week.baseline_ms == 50.0  # median with Tuesday's 40.05 included
    assert (steps.days_count, steps.avg_steps, steps.score) == (0, None, None)
    assert steps.effective_weight_pct == 0.0
    assert (sleep.effective_weight_pct, hrv_week.effective_weight_pct) == (62.5, 37.5)
    assert week.days[1].hrv_ms == 40.1
    assert not week.days[2].steps_counted


def test_hrv_baseline_comes_from_the_latest_scored_day() -> None:
    hrv = {DAY - timedelta(days=i): Decimal(40) for i in range(1, 8)}
    hrv |= {DAY + timedelta(days=i): Decimal(90) for i in range(7)}
    week = _week(hrv=hrv)

    # Sunday's window holds 7 values of 40 and 6 of 90.
    assert week.recovery.hrv.baseline_ms == 40.0
    assert week.recovery.hrv.days_count == 7


def test_exact_half_of_a_weekly_mean_rounds_up() -> None:
    # Sleep scores 2/2.4, 26/2.4 and 26/2.4 average exactly 7.5.
    week = _week(
        {i: {"sleep_minutes": m} for i, m in enumerate((182, 206, 206))},
    )

    assert week.recovery.sleep.score == 8


def test_exact_half_of_a_daily_nutrition_score_rounds_up() -> None:
    # 0.60 * 96.944... + 0.40 * 53.333... is exactly 79.5.
    day = {
        "entry_count": 1,
        "calories_kcal": Decimal(2002),
        "protein_g": Decimal(48),
    }
    week = _week({0: day}, targets=NutritionTargets(1800, Decimal(100)))

    assert week.days[0].nutrition_score == 80


def test_exact_half_of_a_weekly_nutrition_score_rounds_up() -> None:
    # 0.80 * 96.458333... + 20 * 1 / 6 is exactly 80.5; today is uncounted.
    day = {
        "entry_count": 1,
        "calories_kcal": Decimal(4045),
        "protein_g": Decimal(100),
    }
    week = _week({0: day}, today=6, targets=NutritionTargets(3600, Decimal(100)))

    assert (week.nutrition.logged_days, week.nutrition.elapsed_days) == (1, 6)
    assert week.nutrition.score == 81


@pytest.mark.parametrize(
    ("current", "previous", "expected"),
    [(78, 70, 8), (60, 75, -15), (0, 0, 0), (None, 70, None), (70, None, None)],
)
def test_change_against_the_previous_week(
    current: int | None, previous: int | None, expected: int | None
) -> None:
    assert score_change(current, previous) == expected
