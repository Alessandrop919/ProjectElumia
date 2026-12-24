"""Pure daily scoring for the Weekly Observatory Briefing (US-0028, D1, D2, D5).

Curve functions return unrounded ``Decimal`` scores. ``combine_scores`` takes
scores already rounded with ``round_score``, so shown figures reproduce totals.
No I/O.
"""

from collections.abc import Iterable, Mapping
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from statistics import median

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
    return int(value.quantize(Decimal(1), rounding=ROUND_HALF_UP))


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
