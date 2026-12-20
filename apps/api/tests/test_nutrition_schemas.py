from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest
from pydantic import ValidationError

from api.schemas.nutrition import (
    ApplySavedMealRequest,
    CreateNutritionDiaryEntryRequest,
    CreateSavedMealFromSlotRequest,
    CustomFoodWriteRequest,
    DiaryCustomFoodItemInput,
    DiaryOffFoodItemInput,
    NutritionContribution,
    NutritionSnapshotFields,
    NutritionTargetsWriteRequest,
    SavedMealItemInput,
    SavedMealWriteRequest,
    UpdateNutritionDiaryEntryRequest,
    compute_entry_totals,
    sum_nutrition_totals,
    validate_search_query,
)


def snapshot(**overrides):
    payload = {
        "food_name": "Greek Yogurt",
        "brand": "Fage",
        "barcode": "5200435000027",
        "calories_kcal_100g": 59,
        "protein_g_100g": 10.3,
        "carbs_g_100g": 3.6,
        "fat_g_100g": 0.4,
    }
    payload.update(overrides)
    return payload


def custom_food(**overrides):
    payload = snapshot()
    payload["name"] = payload.pop("food_name")
    payload.update(overrides)
    return payload


def targets(**overrides):
    payload = {"calories_kcal": 2200, "protein_g": 165, "carbs_g": 230, "fat_g": 65.5}
    payload.update(overrides)
    return payload


# ----------------------------------------------------------------------------- targets


@pytest.mark.parametrize(
    "overrides",
    [
        {"calories_kcal": 500, "protein_g": 0, "carbs_g": 0, "fat_g": 0},
        {"calories_kcal": 15000, "protein_g": 2000, "carbs_g": 2000.0, "fat_g": 1999.9},
    ],
)
def test_targets_accept_boundaries(overrides):
    model = NutritionTargetsWriteRequest.model_validate(targets(**overrides))
    assert model.calories_kcal == overrides["calories_kcal"]


@pytest.mark.parametrize(
    "overrides",
    [
        {"calories_kcal": 499},
        {"calories_kcal": 15001},
        {"calories_kcal": 2200.0},
        {"calories_kcal": "2200"},
        {"protein_g": -0.1},
        {"carbs_g": 2000.1},
        {"fat_g": 65.25},
        {"fat_g": float("nan")},
        {"protein_g": True},
        {"extra": 1},
    ],
)
def test_targets_reject_invalid(overrides):
    with pytest.raises(ValidationError):
        NutritionTargetsWriteRequest.model_validate(targets(**overrides))


def test_targets_accept_json_integers_for_macros():
    model = NutritionTargetsWriteRequest.model_validate_json(
        '{"calories_kcal": 2200, "protein_g": 165, "carbs_g": 230.5, "fat_g": 65}'
    )
    assert model.protein_g == 165


# ------------------------------------------------------------------------ custom foods


def test_custom_food_trims_and_normalizes_optional_strings():
    model = CustomFoodWriteRequest.model_validate(
        custom_food(name="  Homemade Granola  ", brand="   ", barcode="  ")
    )
    assert model.name == "Homemade Granola"
    assert model.brand is None
    assert model.barcode is None


@pytest.mark.parametrize(
    "barcode", ["12345678", "012345678905", "0012345678905", "10012345678902"]
)
def test_custom_food_accepts_gtin_lengths_without_rewriting(barcode):
    model = CustomFoodWriteRequest.model_validate(custom_food(barcode=f" {barcode} "))
    assert model.barcode == barcode


@pytest.mark.parametrize(
    "barcode",
    [
        "1234567",
        "123456789",
        "12345678901",
        "123456789012345",
        "01234567890A",
        "١٢٣٤٥٦٧٨",
    ],
)
def test_custom_food_rejects_invalid_barcodes(barcode):
    with pytest.raises(ValidationError):
        CustomFoodWriteRequest.model_validate(custom_food(barcode=barcode))


@pytest.mark.parametrize(
    "overrides",
    [
        {"name": ""},
        {"name": "   "},
        {"name": "x" * 121},
        {"name": "Gra\x00nola"},
        {"name": "Gra\x7fnola"},
        {"name": "Line\nbreak"},
        {"brand": "b" * 81},
        {"brand": "Br\tand"},
        {"calories_kcal_100g": -0.01},
        {"calories_kcal_100g": 1200.01},
        {"protein_g_100g": 100.01},
        {"carbs_g_100g": -1},
        {"fat_g_100g": 1.005},
        {"fat_g_100g": float("inf")},
        {"unknown": "x"},
    ],
)
def test_custom_food_rejects_invalid(overrides):
    with pytest.raises(ValidationError):
        CustomFoodWriteRequest.model_validate(custom_food(**overrides))


def test_custom_food_accepts_upper_bounds():
    model = CustomFoodWriteRequest.model_validate(
        custom_food(
            name="x" * 120,
            brand="b" * 80,
            calories_kcal_100g=1200,
            protein_g_100g=100,
            carbs_g_100g=0,
            fat_g_100g=99.99,
        )
    )
    assert len(model.name) == 120


# ---------------------------------------------------------------------------------- diary


def test_diary_entry_discriminates_item_source():
    custom = CreateNutritionDiaryEntryRequest.model_validate(
        {
            "entry_date": "2026-12-19",
            "meal_slot": "breakfast",
            "item": {
                "source_type": "custom",
                "custom_food_id": str(uuid4()),
                "quantity_g": 80,
            },
        }
    )
    assert isinstance(custom.item, DiaryCustomFoodItemInput)
    off = CreateNutritionDiaryEntryRequest.model_validate(
        {
            "entry_date": "2026-12-19",
            "meal_slot": "snacks",
            "item": {
                "source_type": "open_food_facts",
                "off_code": " 5200435000027 ",
                "snapshot": snapshot(),
                "quantity_g": 170,
            },
        }
    )
    assert isinstance(off.item, DiaryOffFoodItemInput)
    assert off.item.off_code == "5200435000027"


@pytest.mark.parametrize(
    "item",
    [
        {
            "source_type": "custom",
            "custom_food_id": "00000000-0000-0000-0000-000000000001",
            "quantity_g": 10,
            "snapshot": snapshot(),
        },
        {"source_type": "open_food_facts", "off_code": "x", "quantity_g": 10},
        {
            "source_type": "open_food_facts",
            "off_code": "",
            "snapshot": snapshot(),
            "quantity_g": 10,
        },
        {
            "source_type": "open_food_facts",
            "off_code": "x" * 65,
            "snapshot": snapshot(),
            "quantity_g": 10,
        },
        {
            "source_type": "open_food_facts",
            "off_code": "x",
            "snapshot": snapshot(extra=1),
            "quantity_g": 10,
        },
        {"source_type": "manual", "quantity_g": 10},
    ],
)
def test_diary_entry_rejects_invalid_items(item):
    with pytest.raises(ValidationError):
        CreateNutritionDiaryEntryRequest.model_validate(
            {"entry_date": "2026-12-19", "meal_slot": "lunch", "item": item}
        )


@pytest.mark.parametrize("quantity", [0.1, 5000, 170.25])
def test_quantity_accepts_bounds(quantity):
    item = DiaryCustomFoodItemInput.model_validate(
        {
            "source_type": "custom",
            "custom_food_id": str(uuid4()),
            "quantity_g": quantity,
        }
    )
    assert item.quantity_g == quantity


@pytest.mark.parametrize("quantity", [0, 0.09, 5000.01, 1.001, "100"])
def test_quantity_rejects_out_of_range(quantity):
    with pytest.raises(ValidationError):
        DiaryCustomFoodItemInput.model_validate(
            {
                "source_type": "custom",
                "custom_food_id": str(uuid4()),
                "quantity_g": quantity,
            }
        )


@pytest.mark.parametrize("entry_date", ["2000-01-01", "2100-12-31"])
def test_dates_accept_bounds(entry_date):
    model = ApplySavedMealRequest.model_validate(
        {"entry_date": entry_date, "meal_slot": "dinner"}
    )
    assert model.entry_date == date.fromisoformat(entry_date)


@pytest.mark.parametrize("entry_date", ["1999-12-31", "2101-01-01", "2026-02-30"])
def test_dates_reject_out_of_range(entry_date):
    with pytest.raises(ValidationError):
        ApplySavedMealRequest.model_validate(
            {"entry_date": entry_date, "meal_slot": "dinner"}
        )
    with pytest.raises(ValidationError):
        CreateSavedMealFromSlotRequest.model_validate(
            {"name": "Meal", "entry_date": entry_date, "meal_slot": "dinner"}
        )


def test_meal_slot_rejects_unknown_value():
    with pytest.raises(ValidationError):
        ApplySavedMealRequest.model_validate(
            {"entry_date": "2026-12-19", "meal_slot": "brunch"}
        )


def test_update_diary_entry_requires_a_change():
    with pytest.raises(ValidationError):
        UpdateNutritionDiaryEntryRequest.model_validate({})
    with pytest.raises(ValidationError):
        UpdateNutritionDiaryEntryRequest.model_validate(
            {"quantity_g": None, "meal_slot": None}
        )
    with pytest.raises(ValidationError):
        UpdateNutritionDiaryEntryRequest.model_validate({"quantity_g": 0})
    with pytest.raises(ValidationError):
        UpdateNutritionDiaryEntryRequest.model_validate(
            {"meal_slot": "lunch", "entry_date": "2026-12-19"}
        )
    assert (
        UpdateNutritionDiaryEntryRequest.model_validate(
            {"meal_slot": "lunch"}
        ).quantity_g
        is None
    )
    assert (
        UpdateNutritionDiaryEntryRequest.model_validate({"quantity_g": 42.5}).meal_slot
        is None
    )


# ---------------------------------------------------------------------------- saved meals


@pytest.mark.parametrize(
    "item",
    [
        {"source_type": "custom", "custom_food_id": str(uuid4()), "quantity_g": 60},
        {
            "source_type": "custom",
            "custom_food_id": str(uuid4()),
            "snapshot": snapshot(),
            "quantity_g": 60,
        },
        {"source_type": "custom", "snapshot": snapshot(), "quantity_g": 60},
        {
            "source_type": "open_food_facts",
            "off_code": "abc",
            "snapshot": snapshot(),
            "quantity_g": 60,
        },
    ],
)
def test_saved_meal_item_accepts_valid_cases(item):
    SavedMealItemInput.model_validate(item)


@pytest.mark.parametrize(
    "item",
    [
        {"source_type": "custom", "quantity_g": 60},
        {
            "source_type": "custom",
            "custom_food_id": str(uuid4()),
            "off_code": "abc",
            "quantity_g": 60,
        },
        {
            "source_type": "custom",
            "snapshot": snapshot(),
            "off_code": "abc",
            "quantity_g": 60,
        },
        {"source_type": "open_food_facts", "snapshot": snapshot(), "quantity_g": 60},
        {"source_type": "open_food_facts", "off_code": "abc", "quantity_g": 60},
        {
            "source_type": "open_food_facts",
            "off_code": "abc",
            "snapshot": snapshot(),
            "custom_food_id": str(uuid4()),
            "quantity_g": 60,
        },
        {
            "source_type": "open_food_facts",
            "off_code": "a\x00",
            "snapshot": snapshot(),
            "quantity_g": 60,
        },
        {
            "source_type": "custom",
            "custom_food_id": str(uuid4()),
            "quantity_g": 60,
            "item_order": 0,
        },
    ],
)
def test_saved_meal_item_rejects_invalid_cases(item):
    with pytest.raises(ValidationError):
        SavedMealItemInput.model_validate(item)


def test_saved_meal_write_bounds():
    item = {"source_type": "custom", "custom_food_id": str(uuid4()), "quantity_g": 60}
    model = SavedMealWriteRequest.model_validate(
        {"name": "  Standard Breakfast ", "items": [item] * 30}
    )
    assert model.name == "Standard Breakfast"
    for payload in (
        {"name": "Meal", "items": []},
        {"name": "Meal", "items": [item] * 31},
        {"name": "x" * 81, "items": [item]},
        {"name": " ", "items": [item]},
        {"name": "Meal", "items": [item], "extra": True},
    ):
        with pytest.raises(ValidationError):
            SavedMealWriteRequest.model_validate(payload)


def test_snapshot_rejects_more_than_two_decimals_and_forbids_extra():
    NutritionSnapshotFields.model_validate(snapshot(calories_kcal_100g=59.99))
    with pytest.raises(ValidationError):
        NutritionSnapshotFields.model_validate(snapshot(calories_kcal_100g=59.999))
    with pytest.raises(ValidationError):
        NutritionSnapshotFields.model_validate(snapshot(food_name="x" * 121))


# ------------------------------------------------------------------------- search query


def test_search_query_validation():
    assert validate_search_query("  yogurt ") == "yogurt"
    assert validate_search_query("ab") == "ab"
    assert validate_search_query("x" * 80) == "x" * 80
    for bad in ("a", "  a  ", "x" * 81, "yo\x00gurt"):
        with pytest.raises(ValueError):
            validate_search_query(bad)


# --------------------------------------------------------------------------- derived math


def test_compute_entry_totals_is_exact_and_unrounded():
    contribution = compute_entry_totals(
        Decimal(170), Decimal(59), Decimal("10.3"), Decimal("3.6"), Decimal("0.4")
    )
    assert contribution == NutritionContribution(
        calories_kcal=Decimal("100.3"),
        protein_g=Decimal("17.51"),
        carbs_g=Decimal("6.12"),
        fat_g=Decimal("0.68"),
    )
    totals = sum_nutrition_totals([contribution])
    assert totals.model_dump() == {
        "calories_kcal": 100.3,
        "protein_g": 17.5,
        "carbs_g": 6.1,
        "fat_g": 0.7,
    }


def test_compute_entry_totals_accepts_floats_without_binary_drift():
    contribution = compute_entry_totals(0.1, 0.7, 0.1, 0.1, 0.1)
    assert contribution.calories_kcal == Decimal("0.0007")


def test_sum_rounds_once_after_summing_unrounded_contributions():
    # Each item contributes 0.05 kcal: rounding per item would give 0.1 + 0.1 = 0.2,
    # whereas summing exactly gives 0.10 -> 0.1.
    item = compute_entry_totals(
        Decimal(1), Decimal(5), Decimal(5), Decimal(5), Decimal(5)
    )
    assert item.calories_kcal == Decimal("0.05")
    assert sum_nutrition_totals([item]).calories_kcal == 0.1  # ROUND_HALF_UP
    assert sum_nutrition_totals([item, item]).calories_kcal == 0.1
    three = sum_nutrition_totals([item, item, item])
    assert three.calories_kcal == 0.2
    halves = compute_entry_totals(
        Decimal(1), Decimal(25), Decimal(25), Decimal(25), Decimal(25)
    )
    assert (
        sum_nutrition_totals([halves]).protein_g == 0.3
    )  # 0.25 -> 0.3 HALF_UP, not 0.2


def test_sum_of_no_contributions_is_zero():
    assert sum_nutrition_totals([]).model_dump() == {
        "calories_kcal": 0.0,
        "protein_g": 0.0,
        "carbs_g": 0.0,
        "fat_g": 0.0,
    }
