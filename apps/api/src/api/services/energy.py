"""Pure server-side energy calculations (US-0042 daily targets, US-0043 session calories).

All math uses Python ``Decimal`` and ``ROUND_HALF_UP``. Intermediate BMR, TDEE,
raw calorie targets, and session energy expenditure remain unrounded until the
explicit output rounding steps. No I/O.
"""

from collections.abc import Collection
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from typing import Literal

from api.schemas.body import ActivityLevel, BodyGoal, Sex
from api.schemas.exercises import Modality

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

EffortBand = Literal["low", "moderate", "high"]

# 2024 Adult Compendium of Physical Activities (Herrmann et al., 2024),
# Major Heading 02 (Conditioning Exercise).
STRENGTH_MET_BY_BAND: dict[EffortBand, Decimal] = {
    "low": Decimal("3.5"),       # 02054: resistance training, 8-15 reps
    "moderate": Decimal("5.0"),  # 02052: resistance training, squats/deadlift
    "high": Decimal("6.0"),      # 02050: weight lifting / power lifting, vigorous
}

CARDIO_MET_BY_BAND: dict[EffortBand, Decimal] = {
    "low": Decimal("5.0"),       # 02035: circuit training, moderate effort
    "moderate": Decimal("7.3"),  # 02000: aerobic, general
    "high": Decimal("7.8"),      # 02062: health club exercise, conditioning classes
}

_RPE_MODERATE_MIN = Decimal("6.0")
_RPE_HIGH_MIN = Decimal("8.0")
_MET_OXYGEN_FACTOR = Decimal("3.5")
_KCAL_PER_L_O2_DENOMINATOR = Decimal(200)
_SECONDS_PER_MINUTE = Decimal(60)
_MIN_SESSION_ESTIMATED_KCAL = 10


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


@dataclass(frozen=True)
class SessionCaloriesEstimate:
    """Estimated calories burned for a workout session (US-0043 AC-5)."""

    estimated_kcal: int | None
    calories_missing_weight_only: bool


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


def resolve_effort_band(avg_rpe: Decimal | float | None) -> EffortBand:
    """Map average session RPE (1.0-10.0) to a Compendium effort band."""
    if avg_rpe is None:
        return "moderate"
    rpe_dec = _to_decimal(avg_rpe)
    if rpe_dec < _RPE_MODERATE_MIN:
        return "low"
    if rpe_dec < _RPE_HIGH_MIN:
        return "moderate"
    return "high"


def resolve_session_met(
    modalities: Collection[Modality],
    avg_rpe: Decimal | float | None,
) -> Decimal:
    """Select the 2024 Compendium MET value for session modalities and effort."""
    distinct = frozenset(modalities)
    band = resolve_effort_band(avg_rpe)
    if distinct == {"strength"}:
        return STRENGTH_MET_BY_BAND[band]
    if distinct == {"cardio"}:
        return CARDIO_MET_BY_BAND[band]
    if distinct == {"strength", "cardio"}:
        # shortcut: mixed sessions average the strength and cardio MET bands 50/50
        # instead of weighting by per-exercise time because strength sets do not
        # store duration; upgrade trigger: if users report poor estimates on
        # sessions with short cardio warm-ups, weight cardio by
        # min(sum_cardio_seconds, session_duration_seconds) and assign the
        # remainder to strength.
        return (STRENGTH_MET_BY_BAND[band] + CARDIO_MET_BY_BAND[band]) / Decimal(2)
    raise ValueError(f"Unsupported session modalities: {sorted(distinct)!r}")


def estimate_session_calories(
    *,
    duration_seconds: int | None,
    modalities: Collection[Modality],
    avg_rpe: Decimal | float | None,
    weight_kg: Decimal | float | None,
) -> SessionCaloriesEstimate:
    """Estimate calories burned in a workout session using 2024 Compendium METs.

    Pure function using ``Decimal`` and ``ROUND_HALF_UP``; never persisted.
    """
    distinct_modalities = frozenset(modalities)
    if (
        duration_seconds is None
        or duration_seconds <= 0
        or not distinct_modalities
    ):
        return SessionCaloriesEstimate(
            estimated_kcal=None,
            calories_missing_weight_only=False,
        )

    if weight_kg is None:
        return SessionCaloriesEstimate(
            estimated_kcal=None,
            calories_missing_weight_only=True,
        )

    met = resolve_session_met(distinct_modalities, avg_rpe)
    weight_dec = _to_decimal(weight_kg)
    raw_kcal = (
        met * _MET_OXYGEN_FACTOR * weight_dec * Decimal(duration_seconds)
    ) / (_SECONDS_PER_MINUTE * _KCAL_PER_L_O2_DENOMINATOR)
    estimated_kcal = max(_MIN_SESSION_ESTIMATED_KCAL, round_nearest_10(raw_kcal))
    return SessionCaloriesEstimate(
        estimated_kcal=estimated_kcal,
        calories_missing_weight_only=False,
    )
