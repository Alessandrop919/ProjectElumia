"""Shared resolution of the user's `app.profiles.timezone`."""

from zoneinfo import ZoneInfo, ZoneInfoNotFoundError, available_timezones

_FALLBACK_TIMEZONE = "UTC"
_AVAILABLE_TIMEZONES: frozenset[str] = frozenset(available_timezones())


def resolve_valid_timezone(raw_tz: str | None) -> str:
    """Return a valid IANA timezone from `profiles.timezone`, else "UTC"."""
    if not raw_tz:
        return _FALLBACK_TIMEZONE
    candidate = raw_tz.strip()
    if not candidate or candidate not in _AVAILABLE_TIMEZONES:
        return _FALLBACK_TIMEZONE
    try:
        ZoneInfo(candidate)
    except (ZoneInfoNotFoundError, ValueError):
        return _FALLBACK_TIMEZONE
    return candidate
