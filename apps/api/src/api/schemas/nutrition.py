"""Nutrition Core request/response DTOs, validators and exact derived macro math (US-0020).

Every bound mirrors a PostgreSQL CHECK constraint on the app.nutrition_* / app.custom_foods /
app.saved_meal* tables so invalid input fails with 422 validation_error instead of a 500.
"""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Discriminator,
    Field,
    Strict,
    model_validator,
)

from api.schemas.body import ActivityLevel, BodyGoal
from api.services.open_food_facts import BARCODE_RE

MealSlot = Literal["breakfast", "lunch", "dinner", "snacks"]
FoodSourceType = Literal["open_food_facts", "custom"]
SuggestionStatus = Literal["available", "missing_data", "under_18"]
RequiredBodyDataField = Literal[
    "weight_kg",
    "height_cm",
    "birth_year",
    "activity_level",
    "goal",
]

MEAL_SLOTS: tuple[MealSlot, ...] = ("breakfast", "lunch", "dinner", "snacks")

MIN_NUTRITION_DATE = date(2000, 1, 1)
MAX_NUTRITION_DATE = date(2100, 12, 31)
MAX_SAVED_MEAL_ITEMS = 30
SEARCH_QUERY_MIN_LENGTH = 2
SEARCH_QUERY_MAX_LENGTH = 80

_HUNDRED = Decimal(100)
_TOTALS_QUANTUM = Decimal("0.1")

_StrictInt = Annotated[int, Strict()]
_StrictFloat = Annotated[float, Strict()]


# ----------------------------------------------------------------------------- validators


def _has_control_chars(value: str) -> bool:
    return any(ord(ch) < 0x20 or ord(ch) == 0x7F for ch in value)


def _trim(value: Any) -> Any:
    return value.strip() if isinstance(value, str) else value


def _trim_to_none(value: Any) -> Any:
    if isinstance(value, str):
        return value.strip() or None
    return value


def _reject_control_chars(value: str | None) -> str | None:
    if value is not None and _has_control_chars(value):
        raise ValueError("must not contain control characters.")
    return value


def _validate_barcode(value: str | None) -> str | None:
    if value is not None and not BARCODE_RE.fullmatch(value):
        raise ValueError("Barcode must be 8, 12, 13, or 14 digits.")
    return value


def validate_nutrition_date(value: date) -> date:
    """Mirror nutrition_diary_entries_date_bounds_check (2000-01-01..2100-12-31)."""
    if not MIN_NUTRITION_DATE <= value <= MAX_NUTRITION_DATE:
        raise ValueError("date must be between 2000-01-01 and 2100-12-31.")
    return value


def validate_search_query(value: str) -> str:
    """Trim an Open Food Facts search query and enforce 2..80 chars without control chars."""
    trimmed = value.strip()
    if not SEARCH_QUERY_MIN_LENGTH <= len(trimmed) <= SEARCH_QUERY_MAX_LENGTH:
        raise ValueError("q must be between 2 and 80 characters.")
    if _has_control_chars(trimmed):
        raise ValueError("q must not contain control characters.")
    return trimmed


def _max_decimal_places(places: int):
    def check(value: float | None) -> float | None:
        if value is None:
            return None
        exponent = Decimal(str(value)).as_tuple().exponent
        if isinstance(exponent, int) and exponent < -places:
            raise ValueError(f"must have at most {places} decimal places.")
        return value

    return check


def _required_text(max_length: int) -> Any:
    return Annotated[
        str,
        BeforeValidator(_trim),
        Field(min_length=1, max_length=max_length),
        AfterValidator(_reject_control_chars),
    ]


FoodName = _required_text(120)
SavedMealName = _required_text(80)
OffCode = _required_text(64)
OptionalBrand = Annotated[
    Annotated[str, Field(min_length=1, max_length=80)] | None,
    BeforeValidator(_trim_to_none),
    AfterValidator(_reject_control_chars),
]
OptionalBarcode = Annotated[
    str | None,
    BeforeValidator(_trim_to_none),
    AfterValidator(_validate_barcode),
]
NutritionDate = Annotated[date, AfterValidator(validate_nutrition_date)]

TargetMacroGrams = Annotated[
    _StrictFloat,
    Field(ge=0, le=2000, allow_inf_nan=False),
    AfterValidator(_max_decimal_places(1)),
]
Kcal100g = Annotated[
    _StrictFloat,
    Field(ge=0, le=1200, allow_inf_nan=False),
    AfterValidator(_max_decimal_places(2)),
]
Macro100g = Annotated[
    _StrictFloat,
    Field(ge=0, le=100, allow_inf_nan=False),
    AfterValidator(_max_decimal_places(2)),
]
QuantityGrams = Annotated[
    _StrictFloat,
    Field(ge=0.1, le=5000, allow_inf_nan=False),
    AfterValidator(_max_decimal_places(2)),
]


# --------------------------------------------------------------------------- derived math


@dataclass(frozen=True)
class NutritionContribution:
    """Exact, unrounded Decimal macro contribution of one diary entry or meal item."""

    calories_kcal: Decimal
    protein_g: Decimal
    carbs_g: Decimal
    fat_g: Decimal


def _to_decimal(value: Decimal | float) -> Decimal:
    return value if isinstance(value, Decimal) else Decimal(str(value))


def compute_entry_totals(
    quantity_g: Decimal | float,
    calories_kcal_100g: Decimal | float,
    protein_g_100g: Decimal | float,
    carbs_g_100g: Decimal | float,
    fat_g_100g: Decimal | float,
) -> NutritionContribution:
    """Return exact `quantity_g * metric_100g / 100` products without rounding."""
    quantity = _to_decimal(quantity_g)
    return NutritionContribution(
        calories_kcal=quantity * _to_decimal(calories_kcal_100g) / _HUNDRED,
        protein_g=quantity * _to_decimal(protein_g_100g) / _HUNDRED,
        carbs_g=quantity * _to_decimal(carbs_g_100g) / _HUNDRED,
        fat_g=quantity * _to_decimal(fat_g_100g) / _HUNDRED,
    )


def _round_total(value: Decimal) -> float:
    return float(value.quantize(_TOTALS_QUANTUM, rounding=ROUND_HALF_UP))


def sum_nutrition_totals(
    contributions: Iterable[NutritionContribution],
) -> "NutritionTotalsResponse":
    """Sum unrounded contributions, then round each metric once (ROUND_HALF_UP, 1 dec)."""
    calories = protein = carbs = fat = Decimal(0)
    for item in contributions:
        calories += item.calories_kcal
        protein += item.protein_g
        carbs += item.carbs_g
        fat += item.fat_g
    return NutritionTotalsResponse(
        calories_kcal=_round_total(calories),
        protein_g=_round_total(protein),
        carbs_g=_round_total(carbs),
        fat_g=_round_total(fat),
    )


# -------------------------------------------------------------------------------- targets


class NutritionTargetsWriteRequest(BaseModel):
    """Manual fixed daily calorie and macro targets."""

    model_config = ConfigDict(extra="forbid")

    calories_kcal: _StrictInt = Field(ge=500, le=15000)
    protein_g: TargetMacroGrams
    carbs_g: TargetMacroGrams
    fat_g: TargetMacroGrams


class NutritionTargetsResponse(BaseModel):
    calories_kcal: int
    protein_g: float
    carbs_g: float
    fat_g: float
    created_at: datetime
    updated_at: datetime


class NutritionTargetsEnvelopeResponse(BaseModel):
    """Explicit unconfigured state (`targets: null`) instead of a 404."""

    configured: bool
    targets: NutritionTargetsResponse | None


class SuggestedNutritionTargets(BaseModel):
    """Server-computed daily calorie and macro suggestion derived from body data."""

    calories_kcal: int
    protein_g: float
    carbs_g: float
    fat_g: float
    bmr_kcal: int
    tdee_kcal: int
    activity_level: ActivityLevel
    activity_multiplier: float
    goal: BodyGoal
    goal_delta_kcal: int
    protein_pct: int
    carbs_pct: int
    fat_pct: int
    sex_averaged: bool
    calorie_floor_applied: bool
    calorie_floor_kcal: int


class NutritionTargetsSuggestionResponse(BaseModel):
    """Read-only daily nutrition target suggestion or eligibility status."""

    status: SuggestionStatus
    missing_fields: list[RequiredBodyDataField]
    suggestion: SuggestedNutritionTargets | None


class NutritionTotalsResponse(BaseModel):
    """Derived consumed metrics rounded to 1 decimal (ROUND_HALF_UP)."""

    calories_kcal: float
    protein_g: float
    carbs_g: float
    fat_g: float


# --------------------------------------------------------------------------- custom foods


class NutritionSnapshotFields(BaseModel):
    """Immutable per 100g snapshot persisted inline on diary entries and meal items."""

    model_config = ConfigDict(extra="forbid")

    food_name: FoodName
    brand: OptionalBrand = None
    barcode: OptionalBarcode = None
    calories_kcal_100g: Kcal100g
    protein_g_100g: Macro100g
    carbs_g_100g: Macro100g
    fat_g_100g: Macro100g


class CustomFoodWriteRequest(BaseModel):
    """Create or replace a private Custom Food."""

    model_config = ConfigDict(extra="forbid")

    name: FoodName
    brand: OptionalBrand = None
    barcode: OptionalBarcode = None
    calories_kcal_100g: Kcal100g
    protein_g_100g: Macro100g
    carbs_g_100g: Macro100g
    fat_g_100g: Macro100g


class CustomFoodResponse(BaseModel):
    id: UUID
    name: str
    brand: str | None
    barcode: str | None
    calories_kcal_100g: float
    protein_g_100g: float
    carbs_g_100g: float
    fat_g_100g: float
    created_at: datetime
    updated_at: datetime


class CustomFoodListResponse(BaseModel):
    items: list[CustomFoodResponse]
    total: int
    limit: int
    offset: int
    has_more: bool


# ----------------------------------------------------------------- food search & barcode


class FoodCandidateResponse(BaseModel):
    """A loggable food from the user's Custom Foods or Open Food Facts."""

    source_type: FoodSourceType
    custom_food_id: UUID | None
    off_code: str | None
    food_name: str
    brand: str | None
    barcode: str | None
    calories_kcal_100g: float
    protein_g_100g: float
    carbs_g_100g: float
    fat_g_100g: float
    image_url: str | None = None


class LibraryFoodResponse(FoodCandidateResponse):
    """A food in the user's own list, with the time it was last used."""

    last_used_at: datetime


class LibraryFoodListResponse(BaseModel):
    items: list[LibraryFoodResponse]
    total: int
    limit: int
    offset: int
    has_more: bool


class FoodSearchResponse(BaseModel):
    items: list[FoodCandidateResponse]


class BarcodeLookupResponse(BaseModel):
    barcode: str
    found: bool
    food: FoodCandidateResponse | None
    prefill_name: str | None
    prefill_brand: str | None


# ---------------------------------------------------------------------------------- diary


class DiaryCustomFoodItemInput(BaseModel):
    """Log a Custom Food; the server snapshots its authoritative per 100g columns."""

    model_config = ConfigDict(extra="forbid")

    source_type: Literal["custom"]
    custom_food_id: UUID
    quantity_g: QuantityGrams


class DiaryOffFoodItemInput(BaseModel):
    """Log an Open Food Facts product with its validated per 100g snapshot."""

    model_config = ConfigDict(extra="forbid")

    source_type: Literal["open_food_facts"]
    off_code: OffCode
    snapshot: NutritionSnapshotFields
    quantity_g: QuantityGrams


DiaryEntryItemInput = Annotated[
    DiaryCustomFoodItemInput | DiaryOffFoodItemInput,
    Discriminator("source_type"),
]


class CreateNutritionDiaryEntryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    entry_date: NutritionDate
    meal_slot: MealSlot
    item: DiaryEntryItemInput


class UpdateNutritionDiaryEntryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    quantity_g: QuantityGrams | None = None
    meal_slot: MealSlot | None = None

    @model_validator(mode="after")
    def require_change(self) -> "UpdateNutritionDiaryEntryRequest":
        if self.quantity_g is None and self.meal_slot is None:
            raise ValueError("At least one of quantity_g or meal_slot is required.")
        return self


class NutritionDiaryEntryResponse(BaseModel):
    id: UUID
    entry_date: date
    meal_slot: MealSlot
    source_type: FoodSourceType
    custom_food_id: UUID | None
    off_code: str | None
    food_name: str
    brand: str | None
    barcode: str | None
    calories_kcal_100g: float
    protein_g_100g: float
    carbs_g_100g: float
    fat_g_100g: float
    quantity_g: float
    consumed: NutritionTotalsResponse
    created_at: datetime
    updated_at: datetime
    image_url: str | None = None


class NutritionMealSlotResponse(BaseModel):
    meal_slot: MealSlot
    subtotal: NutritionTotalsResponse
    entries: list[NutritionDiaryEntryResponse]


class NutritionDiaryDayResponse(BaseModel):
    """One calendar day: targets, consumed totals and the 4 canonical meal slots."""

    timezone: str
    today_date: date
    date: date
    targets_configured: bool
    targets: NutritionTargetsResponse | None
    consumed: NutritionTotalsResponse
    slots: list[NutritionMealSlotResponse]


class NutritionDailySummaryResponse(BaseModel):
    """Home SEC.01 daily nutrition telemetry for "today" in profiles.timezone."""

    timezone: str
    date: date
    targets_configured: bool
    targets: NutritionTargetsResponse | None
    consumed: NutritionTotalsResponse
    entry_count: int


# ---------------------------------------------------------------------------- saved meals


class SavedMealItemInput(BaseModel):
    """Saved Meal item: live custom food, preserved custom snapshot, or OFF snapshot."""

    model_config = ConfigDict(extra="forbid")

    source_type: FoodSourceType
    custom_food_id: UUID | None = None
    off_code: OffCode | None = None
    snapshot: NutritionSnapshotFields | None = None
    quantity_g: QuantityGrams

    @model_validator(mode="after")
    def validate_source_shape(self) -> "SavedMealItemInput":
        if self.source_type == "custom":
            if self.off_code is not None:
                raise ValueError("Custom food items must not include off_code.")
            if self.snapshot is None and self.custom_food_id is None:
                raise ValueError(
                    "Custom food items require custom_food_id when no snapshot is given."
                )
            return self
        if self.custom_food_id is not None:
            raise ValueError("Open Food Facts items must not include custom_food_id.")
        if self.off_code is None or self.snapshot is None:
            raise ValueError("Open Food Facts items require off_code and snapshot.")
        return self


class SavedMealWriteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: SavedMealName
    items: list[SavedMealItemInput] = Field(
        min_length=1, max_length=MAX_SAVED_MEAL_ITEMS
    )


class CreateSavedMealFromSlotRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: SavedMealName
    entry_date: NutritionDate
    meal_slot: MealSlot


class ApplySavedMealRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    entry_date: NutritionDate
    meal_slot: MealSlot


class SavedMealItemResponse(BaseModel):
    id: UUID
    item_order: int
    source_type: FoodSourceType
    custom_food_id: UUID | None
    off_code: str | None
    food_name: str
    brand: str | None
    barcode: str | None
    calories_kcal_100g: float
    protein_g_100g: float
    carbs_g_100g: float
    fat_g_100g: float
    quantity_g: float
    totals: NutritionTotalsResponse


class SavedMealSummaryResponse(BaseModel):
    id: UUID
    name: str
    item_count: int
    totals: NutritionTotalsResponse
    created_at: datetime
    updated_at: datetime


class SavedMealDetailResponse(BaseModel):
    id: UUID
    name: str
    item_count: int
    totals: NutritionTotalsResponse
    items: list[SavedMealItemResponse]
    created_at: datetime
    updated_at: datetime
