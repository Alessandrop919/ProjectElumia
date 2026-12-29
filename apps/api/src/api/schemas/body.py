"""Request and response DTOs for optional private body data (US-0042)."""

from collections.abc import Callable
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, Strict

Sex = Literal["female", "male", "prefer_not_to_say"]
ActivityLevel = Literal[
    "sedentary",
    "lightly_active",
    "moderately_active",
    "very_active",
    "extra_active",
]
BodyGoal = Literal["lose", "maintain", "gain"]

MIN_WEIGHT_KG = 20.0
MAX_WEIGHT_KG = 350.0
MIN_HEIGHT_CM = 100.0
MAX_HEIGHT_CM = 250.0
MIN_BIRTH_YEAR = 1900
MAX_BIRTH_YEAR = 2100

_StrictInt = Annotated[int, Strict()]
_StrictFloat = Annotated[float, Strict()]


def _max_decimal_places(places: int) -> Callable[[float], float]:
    unit = "decimal place" if places == 1 else "decimal places"

    def check(value: float) -> float:
        exponent = Decimal(str(value)).as_tuple().exponent
        if isinstance(exponent, int) and exponent < -places:
            raise ValueError(f"must have at most {places} {unit}.")
        return value

    return check


WeightKg = Annotated[
    _StrictFloat,
    Field(ge=MIN_WEIGHT_KG, le=MAX_WEIGHT_KG, allow_inf_nan=False),
    AfterValidator(_max_decimal_places(2)),
]
HeightCm = Annotated[
    _StrictFloat,
    Field(ge=MIN_HEIGHT_CM, le=MAX_HEIGHT_CM, allow_inf_nan=False),
    AfterValidator(_max_decimal_places(1)),
]
BirthYear = Annotated[
    _StrictInt,
    Field(ge=MIN_BIRTH_YEAR, le=MAX_BIRTH_YEAR),
]


class BodyDataWriteRequest(BaseModel):
    """Full replacement payload for optional private body data via PUT /v1/me/body."""

    model_config = ConfigDict(extra="forbid")

    weight_kg: WeightKg | None = None
    height_cm: HeightCm | None = None
    birth_year: BirthYear | None = None
    sex: Sex | None = None
    activity_level: ActivityLevel | None = None
    goal: BodyGoal | None = None

    def is_empty(self) -> bool:
        return (
            self.weight_kg is None
            and self.height_cm is None
            and self.birth_year is None
            and self.sex is None
            and self.activity_level is None
            and self.goal is None
        )


class BodyDataResponse(BaseModel):
    """Private body-data snapshot returned by /v1/me/body."""

    weight_kg: float | None
    height_cm: float | None
    birth_year: int | None
    sex: Sex | None
    activity_level: ActivityLevel | None
    goal: BodyGoal | None
    updated_at: datetime | None


EMPTY_BODY_DATA_RESPONSE = BodyDataResponse(
    weight_kg=None,
    height_cm=None,
    birth_year=None,
    sex=None,
    activity_level=None,
    goal=None,
    updated_at=None,
)
