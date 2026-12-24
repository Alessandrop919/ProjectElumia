"""Pure daily and weekly scoring for the Weekly Observatory Briefing (US-0028, D1-D7).

Curve functions return unrounded ``Decimal`` scores. ``combine_scores`` takes
scores already rounded with ``round_score``, so shown figures reproduce totals.
No I/O.
"""

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from statistics import median
from typing import Literal

ALIGNMENT_WEIGHTS = {"training": 40, "nutrition": 35, "recovery": 25}
RECOVERY_WEIGHTS = {"sleep": 50, "hrv": 30, "steps": 20}

_HRV_BASELINE_DAYS = 28
_HRV_BASELINE_MIN_DAYS = 7
_MAX_DAILY_STEPS = 200_000
_MAX_SLEEP_MINUTES = 24 * 60
_ZERO = Decimal(0)
_HUNDRED = Decimal(100)


def round_score(value: Decimal) -> int:
    """Round to a whole number, half up."""
    # First drop the residue of non-terminating quotients, which can turn an
    # exact half into 7.4999... and round it down.
    settled = value.quantize(Decimal("1e-12"), rounding=ROUND_HALF_UP)
    return int(settled.quantize(Decimal(1), rounding=ROUND_HALF_UP))


def _clamp(value: Decimal, low: Decimal = _ZERO) -> Decimal:
    return min(_HUNDRED, max(low, value))


def combine_scores(
    weights: Mapping[str, int], scores: Mapping[str, int | None]
) -> tuple[int | None, dict[str, Decimal]]:
    """Weighted mean of the parts that have a score, with effective weights.

    Each effective weight is a percentage with one decimal, ``0.0`` for a
    missing part. With no part the score is ``None``.
    """
    present = {name: w for name, w in weights.items() if scores.get(name) is not None}
    total = sum(present.values())
    effective = {
        name: (Decimal(present.get(name, 0) * 100) / (total or 1)).quantize(
            Decimal("0.1"), rounding=ROUND_HALF_UP
        )
        for name in weights
    }
    if not total:
        return None, effective
    weighted = sum(w * scores[name] for name, w in present.items())
    return round_score(Decimal(weighted) / total), effective


# Each curve divides once, at the end, so exact halves stay exact.


def calories_score(consumed: Decimal, target: int) -> Decimal:
    """100 within 10% of the target, linear to 0 at 50% (D1)."""
    return _clamp((Decimal(target) / 2 - abs(consumed - target)) * 250 / target)


def protein_score(consumed: Decimal, target: Decimal) -> Decimal:
    """100 from 90% of the target, proportional below; 100 for a target of 0."""
    if not target:
        return _HUNDRED
    return min(_HUNDRED, consumed * 100 / (Decimal("0.90") * target))


def nutrition_score(
    entry_count: int,
    calories: Decimal,
    calorie_target: int,
    protein: Decimal,
    protein_target: Decimal,
) -> Decimal | None:
    """Calories 60 and protein 40; ``None`` for a day without entries."""
    if not entry_count:
        return None
    return (
        60 * calories_score(calories, calorie_target)
        + 40 * protein_score(protein, protein_target)
    ) / 100


def sleep_score(minutes: int) -> Decimal:
    """100 from 7 h to 9 h, 0 at 3 h, 70 from 11 h on (D1)."""
    if minutes < 7 * 60:
        return _clamp(Decimal((minutes - 3 * 60) * 100) / (4 * 60))
    # 15 points per hour beyond 9 h.
    return _clamp(100 - Decimal(max(0, minutes - 9 * 60)) / 4, low=Decimal(70))


def hrv_score(value: Decimal, baseline: Decimal) -> Decimal:
    """100 from 95% of the baseline, linear to 0 at 60% (D2)."""
    return _clamp(
        (value - Decimal("0.60") * baseline) * 100 / (Decimal("0.35") * baseline)
    )


def steps_score(steps: int, target: int) -> Decimal:
    """Proportional to the target, capped at 100."""
    return min(_HUNDRED, Decimal(steps * 100) / target)


def training_score(sessions: int) -> int | None:
    """Daily Training: 100 with an Elumia workout, none on a rest day (D5)."""
    return 100 if sessions else None


def recovery_score(
    sleep: Decimal | None, hrv: Decimal | None, steps: Decimal | None
) -> tuple[int | None, dict[str, Decimal]]:
    """Round each sub-score, then combine with weights 50, 30, and 20."""
    parts = {"sleep": sleep, "hrv": hrv, "steps": steps}
    return combine_scores(
        RECOVERY_WEIGHTS,
        {name: None if v is None else round_score(v) for name, v in parts.items()},
    )


def merge_sleep_minutes(
    intervals: Iterable[tuple[datetime | None, datetime | None]],
) -> int | None:
    """Minutes covered by one day's ``(start, end)`` intervals, capped at 24 h.

    The caller picks the rows that end on the day. Overlaps count once.
    Intervals without a positive length are ignored; ``None`` if none is left.
    """
    valid = sorted(
        (start, end) for start, end in intervals if start and end and start < end
    )
    if not valid:
        return None
    total = timedelta()
    covered_until = valid[0][0]
    for start, end in valid:
        if end > covered_until:
            total += end - max(start, covered_until)
            covered_until = end
    minutes = round_score(Decimal(int(total.total_seconds())) / 60)
    return min(_MAX_SLEEP_MINUTES, minutes)


def daily_steps(counts: Iterable[object]) -> int | None:
    """Largest valid ``count`` text of one day's rows; never the sum."""
    valid = []
    for raw in counts:
        if not (isinstance(raw, str) and raw.isascii() and raw.isdigit()):
            continue
        digits = raw.lstrip("0") or "0"
        # Length first: int() rejects very long digit strings with an error.
        if len(digits) <= 6 and int(digits) <= _MAX_DAILY_STEPS:
            valid.append(int(digits))
    return max(valid, default=None)


def hrv_baseline(day_values: Mapping[date, Decimal], day: date) -> Decimal | None:
    """Median of the day values in the 28 days before ``day``, at least 7 (D2)."""
    first = day - timedelta(days=_HRV_BASELINE_DAYS)
    window = [value for d, value in day_values.items() if first <= d < day]
    if len(window) < _HRV_BASELINE_MIN_DAYS:
        return None
    return median(window)


# -------------------------------------------------------------------------- weekly scoring


DayStatus = Literal["completed", "in_progress", "future"]


@dataclass(frozen=True)
class NutritionTargets:
    calories_kcal: int
    protein_g: Decimal


@dataclass(frozen=True)
class DayInput:
    """Amounts of one calendar day; HRV comes from ``WeekInput.hrv_by_day``."""

    date: date
    session_count: int = 0
    entry_count: int = 0
    calories_kcal: Decimal = _ZERO
    protein_g: Decimal = _ZERO
    sleep_minutes: int | None = None
    steps: int | None = None


@dataclass(frozen=True)
class WeekInput:
    days: Sequence[DayInput]  # Monday to Sunday
    today: date
    weekly_workout_target: int
    daily_step_target: int
    nutrition_targets: NutritionTargets | None
    # Daily RMSSD medians from 28 days before Monday to Sunday. Extra days are
    # ignored, so one mapping can serve both weeks.
    hrv_by_day: Mapping[date, Decimal]
    # Any workout up to Sunday, not counting sessions dated after today (D7).
    has_workout_before_week_end: bool


@dataclass(frozen=True)
class DayScores:
    date: date
    status: DayStatus
    alignment_score: int | None
    training_score: int | None
    nutrition_score: int | None
    recovery_score: int | None
    hrv_ms: float | None  # one decimal
    steps_counted: bool


@dataclass(frozen=True)
class TrainingWeek:
    score: int | None
    effective_weight_pct: float
    sessions_count: int  # without sessions dated after today


@dataclass(frozen=True)
class NutritionWeek:
    score: int | None
    effective_weight_pct: float
    logged_days: int
    elapsed_days: int
    avg_calories_kcal: float | None
    avg_protein_g: float | None


@dataclass(frozen=True)
class SignalWeek:
    score: int | None
    effective_weight_pct: float  # share of Recovery
    days_count: int


@dataclass(frozen=True)
class SleepWeek(SignalWeek):
    avg_minutes: int | None


@dataclass(frozen=True)
class HrvWeek(SignalWeek):
    avg_ms: float | None
    baseline_ms: float | None  # of the latest scored day


@dataclass(frozen=True)
class StepsWeek(SignalWeek):
    avg_steps: int | None


@dataclass(frozen=True)
class RecoveryWeek:
    score: int | None
    effective_weight_pct: float
    sleep: SleepWeek
    hrv: HrvWeek
    steps: StepsWeek


@dataclass(frozen=True)
class WeekScores:
    alignment_score: int | None
    training: TrainingWeek
    nutrition: NutritionWeek
    recovery: RecoveryWeek
    days: tuple[DayScores, ...]


def _mean(values: Sequence[Decimal | int]) -> Decimal | None:
    return Decimal(sum(values)) / len(values) if values else None


def _one_decimal(value: Decimal | None) -> float | None:
    if value is None:
        return None
    return float(value.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


def _rounded(value: Decimal | None) -> int | None:
    return None if value is None else round_score(value)


def _reaches_nutrition_targets(day: DayInput, targets: NutritionTargets) -> bool:
    """90% of both targets; a protein target of 0 is always reached (D6)."""
    share = Decimal("0.90")
    return (
        day.calories_kcal >= share * targets.calories_kcal
        and day.protein_g >= share * targets.protein_g
    )


def score_week(week: WeekInput) -> WeekScores:
    """Pillar scores, day scores, and Alignment Score of one week (D5-D7)."""
    targets = week.nutrition_targets
    days: list[DayScores] = []
    sessions = elapsed_days = 0
    logged: list[DayInput] = []
    nutrition_values: list[Decimal] = []
    sleep: list[tuple[int, Decimal]] = []  # minutes, score
    hrv: list[tuple[Decimal, Decimal, Decimal]] = []  # value, score, baseline
    steps: list[tuple[int, Decimal]] = []  # count, score

    for day in week.days:
        status: DayStatus = "completed"
        if day.date >= week.today:
            status = "in_progress" if day.date == week.today else "future"
        hrv_value = week.hrv_by_day.get(day.date)
        training = nutrition = recovery = None
        steps_counted = True

        if status != "future":
            sessions += day.session_count
            training = training_score(day.session_count)

            # D6: today counts for Nutrition only once both targets are reached.
            if status == "completed" or (
                targets and _reaches_nutrition_targets(day, targets)
            ):
                elapsed_days += 1
                if day.entry_count:
                    logged.append(day)
                    if targets:
                        value = nutrition_score(
                            day.entry_count,
                            day.calories_kcal,
                            targets.calories_kcal,
                            day.protein_g,
                            targets.protein_g,
                        )
                        nutrition_values.append(value)
                        nutrition = round_score(value)

            sleep_value = hrv_part = steps_value = None
            if day.sleep_minutes is not None:
                sleep_value = sleep_score(day.sleep_minutes)
                sleep.append((day.sleep_minutes, sleep_value))
            if hrv_value is not None:
                baseline = hrv_baseline(week.hrv_by_day, day.date)
                if baseline is not None:
                    hrv_part = hrv_score(hrv_value, baseline)
                    hrv.append((hrv_value, hrv_part, baseline))
            if day.steps is not None:
                steps_counted = (
                    status == "completed" or day.steps >= week.daily_step_target
                )
                if steps_counted:
                    steps_value = steps_score(day.steps, week.daily_step_target)
                    steps.append((day.steps, steps_value))
            recovery = recovery_score(sleep_value, hrv_part, steps_value)[0]

        alignment = combine_scores(
            ALIGNMENT_WEIGHTS,
            {"training": training, "nutrition": nutrition, "recovery": recovery},
        )[0]
        days.append(
            DayScores(
                date=day.date,
                status=status,
                alignment_score=alignment,
                training_score=training,
                nutrition_score=nutrition,
                recovery_score=recovery,
                hrv_ms=_one_decimal(hrv_value),
                steps_counted=steps_counted,
            )
        )

    nutrition_total = None
    if nutrition_values:
        # 0.80 * mean + 20 * logged / elapsed, dividing once so halves stay exact.
        count = len(nutrition_values)
        nutrition_total = round_score(
            (4 * sum(nutrition_values) * elapsed_days + 100 * count * count)
            / (5 * count * elapsed_days)
        )

    signals = {
        "sleep": _rounded(_mean([score for _, score in sleep])),
        "hrv": _rounded(_mean([score for _, score, _ in hrv])),
        "steps": _rounded(_mean([score for _, score in steps])),
    }
    recovery_total, signal_weights = combine_scores(RECOVERY_WEIGHTS, signals)

    # D7: a week without workouts is N/A if otherwise empty or before the first one.
    training_total = None
    if sessions or (
        week.has_workout_before_week_end
        and (nutrition_total is not None or recovery_total is not None)
    ):
        training_total = min(
            100, round_score(Decimal(sessions * 100) / week.weekly_workout_target)
        )

    alignment, weights = combine_scores(
        ALIGNMENT_WEIGHTS,
        {
            "training": training_total,
            "nutrition": nutrition_total,
            "recovery": recovery_total,
        },
    )
    return WeekScores(
        alignment_score=alignment,
        training=TrainingWeek(training_total, float(weights["training"]), sessions),
        nutrition=NutritionWeek(
            score=nutrition_total,
            effective_weight_pct=float(weights["nutrition"]),
            logged_days=len(logged),
            elapsed_days=elapsed_days,
            avg_calories_kcal=_one_decimal(_mean([d.calories_kcal for d in logged])),
            avg_protein_g=_one_decimal(_mean([d.protein_g for d in logged])),
        ),
        recovery=RecoveryWeek(
            score=recovery_total,
            effective_weight_pct=float(weights["recovery"]),
            sleep=SleepWeek(
                score=signals["sleep"],
                effective_weight_pct=float(signal_weights["sleep"]),
                days_count=len(sleep),
                avg_minutes=_rounded(_mean([minutes for minutes, _ in sleep])),
            ),
            hrv=HrvWeek(
                score=signals["hrv"],
                effective_weight_pct=float(signal_weights["hrv"]),
                days_count=len(hrv),
                avg_ms=_one_decimal(_mean([value for value, _, _ in hrv])),
                baseline_ms=_one_decimal(hrv[-1][2] if hrv else None),
            ),
            steps=StepsWeek(
                score=signals["steps"],
                effective_weight_pct=float(signal_weights["steps"]),
                days_count=len(steps),
                avg_steps=_rounded(_mean([count for count, _ in steps])),
            ),
        ),
        days=tuple(days),
    )


def score_change(current: int | None, previous: int | None) -> int | None:
    """This week's score minus the previous one; ``None`` if either is missing."""
    if current is None or previous is None:
        return None
    return current - previous
