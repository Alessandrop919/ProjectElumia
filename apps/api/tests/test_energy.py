"""Unit and boundary tests for pure suggested daily targets math (US-0042)."""

from decimal import Decimal
from itertools import product

import pytest

from api.schemas.body import ActivityLevel, BodyGoal, Sex
from api.schemas.nutrition import NutritionTargetsWriteRequest
from api.services.energy import (
    ACTIVITY_MULTIPLIERS,
    REQUIRED_BODY_FIELDS,
    SuggestedTargets,
    suggest_daily_targets,
)

_CURRENT_YEAR = 2026


def _assert_fits_nutrition_targets_bounds(suggestion: SuggestedTargets) -> None:
    validated = NutritionTargetsWriteRequest(
        calories_kcal=suggestion.calories_kcal,
        protein_g=float(suggestion.protein_g),
        carbs_g=float(suggestion.carbs_g),
        fat_g=float(suggestion.fat_g),
    )
    assert 500 <= validated.calories_kcal <= 15000
    assert 0 <= validated.protein_g <= 2000
    assert 0 <= validated.carbs_g <= 2000
    assert 0 <= validated.fat_g <= 2000


@pytest.mark.parametrize(
    (
        "weight_kg",
        "height_cm",
        "birth_year",
        "sex",
        "activity_level",
        "goal",
        "expected",
    ),
    [
        # Case 1: Male, lose
        (
            Decimal(80),
            Decimal(180),
            1996,
            "male",
            "moderately_active",
            "lose",
            SuggestedTargets(
                calories_kcal=2260,
                protein_g=170,
                carbs_g=254,
                fat_g=63,
                bmr_kcal=1780,
                tdee_kcal=2759,
                activity_level="moderately_active",
                activity_multiplier=Decimal("1.55"),
                goal="lose",
                goal_delta_kcal=-500,
                protein_pct=30,
                carbs_pct=45,
                fat_pct=25,
                sex_averaged=False,
                calorie_floor_applied=False,
                calorie_floor_kcal=1500,
            ),
        ),
        # Case 2: Female, maintain
        (
            Decimal(62),
            Decimal(165),
            1992,
            "female",
            "lightly_active",
            "maintain",
            SuggestedTargets(
                calories_kcal=1820,
                protein_g=114,
                carbs_g=228,
                fat_g=51,
                bmr_kcal=1320,
                tdee_kcal=1815,
                activity_level="lightly_active",
                activity_multiplier=Decimal("1.375"),
                goal="maintain",
                goal_delta_kcal=0,
                protein_pct=25,
                carbs_pct=50,
                fat_pct=25,
                sex_averaged=False,
                calorie_floor_applied=False,
                calorie_floor_kcal=1200,
            ),
        ),
        # Case 3: No sex given (null), gain
        (
            Decimal(70),
            Decimal(175),
            1998,
            None,
            "very_active",
            "gain",
            SuggestedTargets(
                calories_kcal=3020,
                protein_g=189,
                carbs_g=378,
                fat_g=84,
                bmr_kcal=1576,
                tdee_kcal=2718,
                activity_level="very_active",
                activity_multiplier=Decimal("1.725"),
                goal="gain",
                goal_delta_kcal=300,
                protein_pct=25,
                carbs_pct=50,
                fat_pct=25,
                sex_averaged=True,
                calorie_floor_applied=False,
                calorie_floor_kcal=1350,
            ),
        ),
        # Case 4: Female, floor hit (1200)
        (
            Decimal(50),
            Decimal(155),
            1976,
            "female",
            "sedentary",
            "lose",
            SuggestedTargets(
                calories_kcal=1200,
                protein_g=90,
                carbs_g=135,
                fat_g=33,
                bmr_kcal=1058,
                tdee_kcal=1269,
                activity_level="sedentary",
                activity_multiplier=Decimal("1.2"),
                goal="lose",
                goal_delta_kcal=-500,
                protein_pct=30,
                carbs_pct=45,
                fat_pct=25,
                sex_averaged=False,
                calorie_floor_applied=True,
                calorie_floor_kcal=1200,
            ),
        ),
        # Case 5: Male, floor hit (1500)
        (
            Decimal(60),
            Decimal(168),
            1966,
            "male",
            "sedentary",
            "lose",
            SuggestedTargets(
                calories_kcal=1500,
                protein_g=113,
                carbs_g=169,
                fat_g=42,
                bmr_kcal=1355,
                tdee_kcal=1626,
                activity_level="sedentary",
                activity_multiplier=Decimal("1.2"),
                goal="lose",
                goal_delta_kcal=-500,
                protein_pct=30,
                carbs_pct=45,
                fat_pct=25,
                sex_averaged=False,
                calorie_floor_applied=True,
                calorie_floor_kcal=1500,
            ),
        ),
        # Case 6: Prefer not to say, floor hit (1350)
        (
            Decimal(52),
            Decimal(160),
            1971,
            "prefer_not_to_say",
            "sedentary",
            "lose",
            SuggestedTargets(
                calories_kcal=1350,
                protein_g=101,
                carbs_g=152,
                fat_g=38,
                bmr_kcal=1167,
                tdee_kcal=1400,
                activity_level="sedentary",
                activity_multiplier=Decimal("1.2"),
                goal="lose",
                goal_delta_kcal=-500,
                protein_pct=30,
                carbs_pct=45,
                fat_pct=25,
                sex_averaged=True,
                calorie_floor_applied=True,
                calorie_floor_kcal=1350,
            ),
        ),
        # Case 7b: Age 18 (allowed)
        (
            Decimal(65),
            Decimal(172),
            2008,
            "male",
            "moderately_active",
            "maintain",
            SuggestedTargets(
                calories_kcal=2540,
                protein_g=159,
                carbs_g=318,
                fat_g=71,
                bmr_kcal=1640,
                tdee_kcal=2542,
                activity_level="moderately_active",
                activity_multiplier=Decimal("1.55"),
                goal="maintain",
                goal_delta_kcal=0,
                protein_pct=25,
                carbs_pct=50,
                fat_pct=25,
                sex_averaged=False,
                calorie_floor_applied=False,
                calorie_floor_kcal=1500,
            ),
        ),
    ],
)
def test_worked_examples_available(
    weight_kg: Decimal,
    height_cm: Decimal,
    birth_year: int,
    sex: Sex | None,
    activity_level: ActivityLevel,
    goal: BodyGoal,
    expected: SuggestedTargets,
) -> None:
    result = suggest_daily_targets(
        weight_kg=weight_kg,
        height_cm=height_cm,
        birth_year=birth_year,
        sex=sex,
        activity_level=activity_level,
        goal=goal,
        current_year=_CURRENT_YEAR,
    )
    assert result.status == "available"
    assert result.missing_fields == ()
    assert result.suggestion == expected
    assert result.suggestion is not None
    _assert_fits_nutrition_targets_bounds(result.suggestion)


def test_worked_example_7a_under_18_rejected() -> None:
    result = suggest_daily_targets(
        weight_kg=Decimal(65),
        height_cm=Decimal(172),
        birth_year=2009,
        sex="male",
        activity_level="moderately_active",
        goal="maintain",
        current_year=_CURRENT_YEAR,
    )
    assert result.status == "under_18"
    assert result.missing_fields == ()
    assert result.suggestion is None


def test_worked_example_8_missing_fields() -> None:
    result = suggest_daily_targets(
        weight_kg=Decimal("75.0"),
        height_cm=None,
        birth_year=None,
        sex=None,
        activity_level=None,
        goal=None,
        current_year=_CURRENT_YEAR,
    )
    assert result.status == "missing_data"
    assert result.missing_fields == ("height_cm", "birth_year", "activity_level", "goal")
    assert result.suggestion is None


def test_sex_none_and_prefer_not_to_say_produce_identical_averaged_math() -> None:
    res_null = suggest_daily_targets(
        weight_kg=Decimal(70),
        height_cm=Decimal(175),
        birth_year=1998,
        sex=None,
        activity_level="very_active",
        goal="gain",
        current_year=_CURRENT_YEAR,
    )
    res_prefer = suggest_daily_targets(
        weight_kg=Decimal(70),
        height_cm=Decimal(175),
        birth_year=1998,
        sex="prefer_not_to_say",
        activity_level="very_active",
        goal="gain",
        current_year=_CURRENT_YEAR,
    )
    assert res_null == res_prefer
    assert res_null.suggestion is not None
    assert res_null.suggestion.sex_averaged is True
    assert res_null.suggestion.calorie_floor_kcal == 1350


@pytest.mark.parametrize("missing_field", REQUIRED_BODY_FIELDS)
def test_each_required_field_missing_individually(missing_field: str) -> None:
    kwargs: dict[str, object] = {
        "weight_kg": Decimal(75),
        "height_cm": Decimal(175),
        "birth_year": 1995,
        "sex": "male",
        "activity_level": "moderately_active",
        "goal": "maintain",
        "current_year": _CURRENT_YEAR,
    }
    kwargs[missing_field] = None
    result = suggest_daily_targets(**kwargs)  # type: ignore[arg-type]
    assert result.status == "missing_data"
    assert result.missing_fields == (missing_field,)
    assert result.suggestion is None


def test_all_required_fields_missing_returns_canonical_order() -> None:
    result = suggest_daily_targets(
        weight_kg=None,
        height_cm=None,
        birth_year=None,
        sex="female",
        activity_level=None,
        goal=None,
        current_year=_CURRENT_YEAR,
    )
    assert result.status == "missing_data"
    assert result.missing_fields == (
        "weight_kg",
        "height_cm",
        "birth_year",
        "activity_level",
        "goal",
    )
    assert result.suggestion is None


def test_under_18_takes_precedence_over_missing_fields() -> None:
    result = suggest_daily_targets(
        weight_kg=None,
        height_cm=None,
        birth_year=2009,
        sex=None,
        activity_level=None,
        goal=None,
        current_year=_CURRENT_YEAR,
    )
    assert result.status == "under_18"
    assert result.missing_fields == ()
    assert result.suggestion is None


@pytest.mark.parametrize(
    ("sex", "expected_floor"),
    [
        ("female", 1200),
        (None, 1350),
        ("prefer_not_to_say", 1350),
        ("male", 1500),
    ],
)
def test_clinical_floors_applied_and_exact_floor_not_flagged(
    sex: Sex | None, expected_floor: int
) -> None:
    # Low weight/height/sedentary/lose triggers all three clinical floors cleanly.
    below = suggest_daily_targets(
        weight_kg=Decimal(45),
        height_cm=Decimal(150),
        birth_year=1970,
        sex=sex,
        activity_level="sedentary",
        goal="lose",
        current_year=_CURRENT_YEAR,
    )
    assert below.suggestion is not None
    assert below.suggestion.calorie_floor_applied is True
    assert below.suggestion.calorie_floor_kcal == expected_floor
    assert below.suggestion.calories_kcal == expected_floor

    # Female exact floor check: 10*46.1 + 6.25*160 - 5*60 - 161 = 1000.00 -> TDEE = 1200.00
    if sex == "female":
        exact = suggest_daily_targets(
            weight_kg=Decimal("46.1"),
            height_cm=Decimal(160),
            birth_year=1966,
            sex="female",
            activity_level="sedentary",
            goal="maintain",
            current_year=_CURRENT_YEAR,
        )
        assert exact.suggestion is not None
        assert exact.suggestion.tdee_kcal == 1200
        assert exact.suggestion.calorie_floor_applied is False
        assert exact.suggestion.calories_kcal == 1200


def test_negative_bmr_corner_clamps_to_zero_and_applies_floor() -> None:
    # In 2050, birth_year=1900 gives age=150 -> raw BMR = 200 + 625 - 750 - 161 = -86 < 0.
    result = suggest_daily_targets(
        weight_kg=Decimal("20.00"),
        height_cm=Decimal("100.0"),
        birth_year=1900,
        sex="female",
        activity_level="sedentary",
        goal="gain",
        current_year=2050,
    )
    assert result.status == "available"
    assert result.suggestion is not None
    assert result.suggestion.bmr_kcal == 0
    assert result.suggestion.tdee_kcal == 0
    assert result.suggestion.calorie_floor_applied is True
    assert result.suggestion.calorie_floor_kcal == 1200
    assert result.suggestion.calories_kcal == 1200
    _assert_fits_nutrition_targets_bounds(result.suggestion)


def test_extreme_schema_bounds_and_peak_protein_fit_saved_targets() -> None:
    max_calories = suggest_daily_targets(
        weight_kg=Decimal("350.00"),
        height_cm=Decimal("250.0"),
        birth_year=2008,
        sex="male",
        activity_level="extra_active",
        goal="gain",
        current_year=_CURRENT_YEAR,
    )
    assert max_calories.suggestion is not None
    assert max_calories.suggestion.calories_kcal == 9760
    assert max_calories.suggestion.protein_g == 610
    assert max_calories.suggestion.carbs_g == 1220
    assert max_calories.suggestion.fat_g == 271
    _assert_fits_nutrition_targets_bounds(max_calories.suggestion)

    peak_protein = suggest_daily_targets(
        weight_kg=Decimal("350.00"),
        height_cm=Decimal("250.0"),
        birth_year=2008,
        sex="male",
        activity_level="extra_active",
        goal="lose",
        current_year=_CURRENT_YEAR,
    )
    assert peak_protein.suggestion is not None
    assert peak_protein.suggestion.calories_kcal == 8960
    assert peak_protein.suggestion.protein_g == 672
    assert peak_protein.suggestion.carbs_g == 1008
    assert peak_protein.suggestion.fat_g == 249
    _assert_fits_nutrition_targets_bounds(peak_protein.suggestion)


def test_all_schema_corners_always_fit_nutrition_targets_limits() -> None:
    weights = (Decimal("20.00"), Decimal("75.00"), Decimal("350.00"))
    heights = (Decimal("100.0"), Decimal("175.0"), Decimal("250.0"))
    birth_years = (1900, 1980, 2008)
    sexes: tuple[Sex | None, ...] = ("female", "male", "prefer_not_to_say", None)
    activities: tuple[ActivityLevel, ...] = tuple(ACTIVITY_MULTIPLIERS.keys())
    goals: tuple[BodyGoal, ...] = ("lose", "maintain", "gain")

    for w, h, by, sex, act, goal in product(
        weights, heights, birth_years, sexes, activities, goals
    ):
        res = suggest_daily_targets(
            weight_kg=w,
            height_cm=h,
            birth_year=by,
            sex=sex,
            activity_level=act,
            goal=goal,
            current_year=_CURRENT_YEAR,
        )
        assert res.status == "available"
        assert res.suggestion is not None
        _assert_fits_nutrition_targets_bounds(res.suggestion)


def test_intermediate_bmr_and_tdee_stay_unrounded_until_output_steps() -> None:
    # BMR = 10*60.3 + 6.25*160.5 - 5*30 + 5 = 603 + 1003.125 - 150 + 5 = 1461.125 (rounds to 1461)
    # Unrounded TDEE = 1461.125 * 1.55 = 2264.74375 -> rounds to 2265 (rounded 1461 * 1.55 = 2264.55 -> 2265)
    # Raw target with lose = 2264.74375 - 500 = 1764.74375 -> nearest 10 is 1760.
    # Now pick values where rounded BMR * mult differs from unrounded BMR * mult across a .5 boundary:
    # weight=60.03, height=160.0, age=30, female:
    # BMR = 600.3 + 1000 - 150 - 161 = 1289.3 (rounds to 1289)
    # Unrounded TDEE with 1.375 = 1289.3 * 1.375 = 1772.7875 (rounds to 1773)
    # If BMR had been rounded early to 1289: 1289 * 1.375 = 1772.375 (would round to 1772!).
    res = suggest_daily_targets(
        weight_kg=Decimal("60.03"),
        height_cm=Decimal("160.0"),
        birth_year=1996,
        sex="female",
        activity_level="lightly_active",
        goal="maintain",
        current_year=_CURRENT_YEAR,
    )
    assert res.suggestion is not None
    assert res.suggestion.bmr_kcal == 1289
    assert res.suggestion.tdee_kcal == 1773
    assert res.suggestion.calories_kcal == 1770
