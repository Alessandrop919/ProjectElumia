"""Pure server-side energy and daily nutrition target calculations (US-0042).

All math uses Python ``Decimal`` and ``ROUND_HALF_UP``. Intermediate BMR, TDEE,
and raw calorie targets remain unrounded until the explicit output rounding steps.
No I/O.
"""

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from typing import Literal

from api.schemas.body import ActivityLevel, BodyGoal, Sex

SuggestionStatus = Literal["available", "missing_data", "under_18"]
RequiredBodyDataField = Literal[
    "weight_kg",
    "height_cm",
    "birth_year",
    "activity_level",
    "goal",
]

REQUIRED_BODY_FIELDS: tuple[RequiredBodyDataField, ...] = (
    "weight_kg",
    "height_cm",
    "birth_year",
    "activity_level",
    "goal",
)

MIN_SUGGESTION_AGE_YEARS = 18

ACTIVITY_MULTIPLIERS: dict[ActivityLevel, Decimal] = {
    "sedentary": Decimal("1.2"),
    "lightly_active": Decimal("1.375"),
    "moderately_active": Decimal("1.55"),
    "very_active": Decimal("1.725"),
    "extra_active": Decimal("1.9"),
}

GOAL_DELTA_KCAL: dict[BodyGoal, int] = {
    "lose": -500,
    "maintain": 0,
    "gain": 300,
}

CALORIE_FLOORS_KCAL: dict[Sex | None, int] = {
    "female": 1200,
    "male": 1500,
    "prefer_not_to_say": 1350,
    None: 1350,
}

MACRO_SPLITS_PCT: dict[BodyGoal, tuple[int, int, int]] = {
    "lose": (30, 45, 25),
    "maintain": (25, 50, 25),
    "gain": (25, 50, 25),
}

_ZERO = Decimal(0)
_TEN = Decimal(10)
_ONE = Decimal(1)
_ATWATER_PROTEIN_CARBS_X100 = Decimal(400)
_ATWATER_FAT_X100 = Decimal(900)


@dataclass(frozen=True)
class SuggestedTargets:
    """Computed daily calorie and macro suggestion plus explanation parameters."""

    calories_kcal: int
    protein_g: int
    carbs_g: int
    fat_g: int
    bmr_kcal: int
    tdee_kcal: int
    activity_level: ActivityLevel
    activity_multiplier: Decimal
    goal: BodyGoal
    goal_delta_kcal: int
    protein_pct: int
    carbs_pct: int
    fat_pct: int
    sex_averaged: bool
    calorie_floor_applied: bool
    calorie_floor_kcal: int


@dataclass(frozen=True)
class TargetSuggestionResult:
    """Outcome of evaluating suggested daily targets for a user's body data."""

    status: SuggestionStatus
    missing_fields: tuple[RequiredBodyDataField, ...]
    suggestion: SuggestedTargets | None


def _to_decimal(value: Decimal | float) -> Decimal:
    return value if isinstance(value, Decimal) else Decimal(str(value))


def round_half_up(value: Decimal) -> int:
    """Round an exact Decimal to the nearest integer using ROUND_HALF_UP."""
    return int(value.quantize(_ONE, rounding=ROUND_HALF_UP))


def round_nearest_10(value: Decimal) -> int:
    """Round an exact Decimal to the nearest 10 kcal using ROUND_HALF_UP."""
    return int((value / _TEN).quantize(_ONE, rounding=ROUND_HALF_UP)) * 10


def compute_bmr(
    weight_kg: Decimal,
    height_cm: Decimal,
    age_years: int,
    sex: Sex | None,
) -> tuple[Decimal, bool]:
    """Compute unrounded Mifflin-St Jeor BMR (clamped at 0) and sex-averaged flag."""
    if sex == "male":
        sex_offset = 5
        sex_averaged = False
    elif sex == "female":
        sex_offset = -161
        sex_averaged = False
    else:
        sex_offset = -78
        sex_averaged = True

    raw_bmr = (
        Decimal(10) * weight_kg
        + Decimal("6.25") * height_cm
        - Decimal(5) * age_years
        + Decimal(sex_offset)
    )
    return max(_ZERO, raw_bmr), sex_averaged


def compute_tdee(
    bmr: Decimal, activity_level: ActivityLevel
) -> tuple[Decimal, Decimal]:
    """Compute unrounded TDEE from BMR and the activity multiplier."""
    multiplier = ACTIVITY_MULTIPLIERS[activity_level]
    return bmr * multiplier, multiplier


def suggest_daily_targets(
    *,
    weight_kg: Decimal | float | None,
    height_cm: Decimal | float | None,
    birth_year: int | None,
    sex: Sex | None,
    activity_level: ActivityLevel | None,
    goal: BodyGoal | None,
    current_year: int,
) -> TargetSuggestionResult:
    """Evaluate eligibility and calculate suggested daily nutrition targets."""
    # Check age gate before missing-field checks so under-18 users are not
    # prompted to fill remaining fields only to be rejected afterward.
    if birth_year is not None and (current_year - birth_year) < MIN_SUGGESTION_AGE_YEARS:
        return TargetSuggestionResult(
            status="under_18",
            missing_fields=(),
            suggestion=None,
        )

    present_values: dict[RequiredBodyDataField, object] = {
        "weight_kg": weight_kg,
        "height_cm": height_cm,
        "birth_year": birth_year,
        "activity_level": activity_level,
        "goal": goal,
    }
    missing = tuple(
        field for field in REQUIRED_BODY_FIELDS if present_values[field] is None
    )
    if missing:
        return TargetSuggestionResult(
            status="missing_data",
            missing_fields=missing,
            suggestion=None,
        )

    assert weight_kg is not None
    assert height_cm is not None
    assert birth_year is not None
    assert activity_level is not None
    assert goal is not None

    age_years = current_year - birth_year
    bmr, sex_averaged = compute_bmr(
        _to_decimal(weight_kg),
        _to_decimal(height_cm),
        age_years,
        sex,
    )
    tdee, multiplier = compute_tdee(bmr, activity_level)

    goal_delta_kcal = GOAL_DELTA_KCAL[goal]
    raw_target = tdee + Decimal(goal_delta_kcal)
    calorie_floor_kcal = CALORIE_FLOORS_KCAL[sex]
    calorie_floor_applied = raw_target < Decimal(calorie_floor_kcal)
    clamped_kcal = max(Decimal(calorie_floor_kcal), raw_target)
    calories_kcal = round_nearest_10(clamped_kcal)

    protein_pct, carbs_pct, fat_pct = MACRO_SPLITS_PCT[goal]
    calories_dec = Decimal(calories_kcal)
    protein_g = round_half_up(
        calories_dec * Decimal(protein_pct) / _ATWATER_PROTEIN_CARBS_X100
    )
    carbs_g = round_half_up(
        calories_dec * Decimal(carbs_pct) / _ATWATER_PROTEIN_CARBS_X100
    )
    fat_g = round_half_up(calories_dec * Decimal(fat_pct) / _ATWATER_FAT_X100)

    return TargetSuggestionResult(
        status="available",
        missing_fields=(),
        suggestion=SuggestedTargets(
            calories_kcal=calories_kcal,
            protein_g=protein_g,
            carbs_g=carbs_g,
            fat_g=fat_g,
            bmr_kcal=round_half_up(bmr),
            tdee_kcal=round_half_up(tdee),
            activity_level=activity_level,
            activity_multiplier=multiplier,
            goal=goal,
            goal_delta_kcal=goal_delta_kcal,
            protein_pct=protein_pct,
            carbs_pct=carbs_pct,
            fat_pct=fat_pct,
            sex_averaged=sex_averaged,
            calorie_floor_applied=calorie_floor_applied,
            calorie_floor_kcal=calorie_floor_kcal,
        ),
    )
