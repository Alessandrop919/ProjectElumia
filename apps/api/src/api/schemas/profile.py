import re
from datetime import datetime
from typing import Any, Literal
from uuid import UUID
from zoneinfo import available_timezones

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

OnboardingState = Literal["needs_profile", "completed"]
UnitSystem = Literal["metric", "imperial"]

_LOCALE_PATTERN = re.compile(r"^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$")
_AVAILABLE_TIMEZONES: frozenset[str] = frozenset(available_timezones())
_OPTIONAL_NON_NULL_FIELDS = ("locale", "timezone", "unit_system")


class ProfileResponse(BaseModel):
    """Account profile fields persisted in app.profiles."""

    display_name: str
    locale: str
    timezone: str
    unit_system: UnitSystem
    created_at: datetime
    updated_at: datetime


class MeResponse(BaseModel):
    """Authenticated user identity and onboarding projection returned by /v1/me."""

    user_id: UUID
    profile: ProfileResponse | None
    onboarding_state: OnboardingState


class ProfileUpsertRequest(BaseModel):
    """Payload for atomic onboarding creation and profile updates via PUT /v1/me/profile."""

    model_config = ConfigDict(extra="forbid")

    display_name: str = Field(min_length=1, max_length=80)
    locale: str | None = Field(default=None, min_length=2, max_length=35)
    timezone: str | None = Field(default=None, min_length=1, max_length=64)
    unit_system: UnitSystem | None = None

    @model_validator(mode="before")
    @classmethod
    def reject_explicit_null_optional_fields(cls, data: Any) -> Any:
        if isinstance(data, dict):
            for field_name in _OPTIONAL_NON_NULL_FIELDS:
                if field_name in data and data[field_name] is None:
                    raise ValueError(
                        f"Field '{field_name}' cannot be null; omit it to preserve the default or existing value."
                    )
        return data

    @field_validator("display_name", mode="before")
    @classmethod
    def trim_display_name(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip()
        return value

    @field_validator("locale", mode="before")
    @classmethod
    def trim_locale(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip()
        return value

    @field_validator("locale")
    @classmethod
    def validate_locale(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if not _LOCALE_PATTERN.fullmatch(value):
            raise ValueError(
                "locale must be a valid BCP-47-like language tag (e.g. 'en' or 'en-US')."
            )
        return value

    @field_validator("timezone", mode="before")
    @classmethod
    def trim_timezone(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip()
        return value

    @field_validator("timezone")
    @classmethod
    def validate_timezone(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if value not in _AVAILABLE_TIMEZONES:
            raise ValueError("timezone must be a valid IANA timezone identifier.")
        return value
