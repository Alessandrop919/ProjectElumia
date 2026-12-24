import re
import secrets
from datetime import datetime
from typing import Any, Literal, get_args
from urllib.parse import parse_qs, urlsplit
from uuid import UUID
from zoneinfo import available_timezones

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

OnboardingState = Literal["needs_profile", "completed"]
UnitSystem = Literal["metric", "imperial"]
ThemeMode = Literal["system", "light", "dark"]
DarkTheme = Literal["umbra", "betelgeuse", "cassiopeia", "europa", "kepler"]
LightTheme = Literal["aphelion", "solstice", "lyra", "aurora", "ares"]
DiceBearStyle = Literal[
    "bottts-neutral",
    "lorelei",
    "pixel-art",
    "thumbs",
    "shapes",
    "identicon",
]

APPROVED_DICEBEAR_STYLES: frozenset[str] = frozenset(get_args(DiceBearStyle))
DEFAULT_AVATAR_STYLE: DiceBearStyle = "bottts-neutral"

_LOCALE_PATTERN = re.compile(r"^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$")
_DICEBEAR_PATH_PATTERN = re.compile(r"^/9\.x/([a-z0-9-]+)/png$", re.ASCII)
_DICEBEAR_SEED_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$", re.ASCII)
_AVAILABLE_TIMEZONES: frozenset[str] = frozenset(available_timezones())
_OPTIONAL_NON_NULL_FIELDS = (
    "locale",
    "timezone",
    "unit_system",
    "avatar_url",
    "theme_mode",
    "dark_theme",
    "light_theme",
    "weekly_workout_target",
    "daily_step_target",
)


def generate_avatar_seed() -> str:
    """Return an opaque, PII-free 16-character lowercase hex seed."""
    return secrets.token_hex(8)


def build_dicebear_avatar_url(style: str, seed: str) -> str:
    """Build a canonical DiceBear 9.x PNG URL for an approved style and seed."""
    if style not in APPROVED_DICEBEAR_STYLES:
        raise ValueError("avatar_url style must be an approved DiceBear 9.x style.")
    if not _DICEBEAR_SEED_PATTERN.fullmatch(seed):
        raise ValueError("avatar_url seed must match ^[A-Za-z0-9_-]{1,64}$.")
    return f"https://api.dicebear.com/9.x/{style}/png?seed={seed}&size=128"


def validate_and_normalize_dicebear_url(raw_url: str) -> str:
    """Validate a DiceBear 9.x PNG URL and reconstruct its canonical form."""
    value = raw_url.strip()
    if not value or len(value) > 200:
        raise ValueError("avatar_url must be between 1 and 200 characters.")
    if "#" in value:
        raise ValueError("avatar_url must not contain URL fragments.")
    # Reject ASCII control characters and whitespace before urlsplit, which strips CR/LF/TAB.
    if any(ord(ch) < 0x21 or ord(ch) == 0x7F or ch.isspace() for ch in value):
        raise ValueError(
            "avatar_url must not contain whitespace or control characters."
        )

    parsed = urlsplit(value)
    if parsed.scheme != "https":
        raise ValueError("avatar_url must use the https scheme.")
    if (
        parsed.netloc != "api.dicebear.com"
        or parsed.username is not None
        or parsed.password is not None
        or parsed.port is not None
    ):
        raise ValueError("avatar_url host must be api.dicebear.com.")
    if parsed.fragment != "":
        raise ValueError("avatar_url must not contain a fragment.")

    path_match = _DICEBEAR_PATH_PATTERN.fullmatch(parsed.path)
    if path_match is None:
        raise ValueError("avatar_url path must match /9.x/<style>/png.")
    validated_style = path_match.group(1)
    if validated_style not in APPROVED_DICEBEAR_STYLES:
        raise ValueError("avatar_url style is not in the approved DiceBear allowlist.")

    try:
        query_params = parse_qs(
            parsed.query, keep_blank_values=True, strict_parsing=True
        )
    except ValueError as exc:
        raise ValueError("avatar_url query string is malformed.") from exc

    query_keys = set(query_params.keys())
    if query_keys not in ({"seed"}, {"seed", "size"}):
        raise ValueError(
            "avatar_url query string may only contain 'seed' and optional 'size=128'."
        )

    seed_values = query_params["seed"]
    if len(seed_values) != 1 or not _DICEBEAR_SEED_PATTERN.fullmatch(seed_values[0]):
        raise ValueError(
            "avatar_url 'seed' query parameter must be 1 to 64 URL-safe characters."
        )
    validated_seed = seed_values[0]

    if "size" in query_params and query_params["size"] != ["128"]:
        raise ValueError("avatar_url 'size' query parameter must equal '128'.")

    return build_dicebear_avatar_url(validated_style, validated_seed)


class ProfileResponse(BaseModel):
    """Account profile fields persisted in app.profiles."""

    display_name: str
    locale: str
    timezone: str
    unit_system: UnitSystem
    avatar_url: str
    theme_mode: ThemeMode
    dark_theme: DarkTheme
    light_theme: LightTheme
    weekly_workout_target: int = 4
    daily_step_target: int = 8000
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
    avatar_url: str | None = Field(default=None, min_length=1, max_length=200)
    theme_mode: ThemeMode | None = None
    dark_theme: DarkTheme | None = None
    light_theme: LightTheme | None = None
    weekly_workout_target: int | None = Field(default=None, strict=True, ge=1, le=14)
    daily_step_target: int | None = Field(default=None, strict=True, ge=1000, le=50000)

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

    @field_validator("display_name", "locale", "timezone", "avatar_url", mode="before")
    @classmethod
    def trim_string_fields(cls, value: Any) -> Any:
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

    @field_validator("timezone")
    @classmethod
    def validate_timezone(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if value not in _AVAILABLE_TIMEZONES:
            raise ValueError("timezone must be a valid IANA timezone identifier.")
        return value

    @field_validator("avatar_url")
    @classmethod
    def validate_avatar_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return validate_and_normalize_dicebear_url(value)
