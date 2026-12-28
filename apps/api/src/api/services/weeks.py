"""Shared ISO week boundary validation and resolution."""

from datetime import date, timedelta

from api.schemas.errors import ApiError

FIRST_WEEK_START = date(2000, 1, 3)


def resolve_week_start(week_start: date | None, today: date) -> date:
    """Resolve `week_start` to an allowed ISO Monday or default to `today`'s week."""
    current = today - timedelta(days=today.weekday())
    if week_start is None:
        return current
    if week_start.weekday() != 0 or not FIRST_WEEK_START <= week_start <= current:
        message = (
            f"week_start must be a Monday from {FIRST_WEEK_START} to the current week."
        )
        raise ApiError(
            status_code=422,
            code="validation_error",
            message=message,
            details=[
                {"loc": ["query", "week_start"], "msg": message, "type": "value_error"}
            ],
        )
    return week_start
