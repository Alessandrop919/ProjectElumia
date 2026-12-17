"""Exercise resolution and locking shared by workout session and template writes."""

from collections.abc import Sequence
from typing import Any
from uuid import UUID

from api.schemas.errors import ApiError
from api.schemas.exercises import Modality

_SELECT_EXERCISES_FOR_WRITE_SQL = """
SELECT id, modality, user_id
FROM app.exercises
WHERE id = ANY(%s)
"""

_LOCK_OWNED_EXERCISES_KEY_SHARE_SQL = """
SELECT id, modality
FROM app.exercises
WHERE id = ANY(%s)
ORDER BY id ASC
FOR KEY SHARE
"""


def _inaccessible_exercises_error(locs: list[list[str | int]]) -> ApiError:
    return ApiError(
        status_code=422,
        code="validation_error",
        message="One or more referenced exercises do not exist or are not accessible.",
        details=[
            {
                "loc": loc,
                "msg": "Exercise was not found or is not accessible.",
                "type": "value_error",
            }
            for loc in locs
        ],
    )


async def resolve_exercise_modalities(
    cur: Any,
    references: Sequence[tuple[UUID, list[str | int]]],
) -> dict[UUID, Modality]:
    """Return the modality of each referenced exercise, locking custom ones.

    Each reference pairs an exercise id with the request `loc` reported in the 422
    details when that exercise is missing or not visible to the caller.
    """
    unique_ids = sorted({exercise_id for exercise_id, _loc in references})
    await cur.execute(_SELECT_EXERCISES_FOR_WRITE_SQL, (unique_ids,))
    rows = await cur.fetchall()
    found: dict[UUID, tuple[Modality, UUID | None]] = {
        row[0]: (row[1], row[2]) for row in rows
    }

    missing = [loc for exercise_id, loc in references if exercise_id not in found]
    if missing:
        raise _inaccessible_exercises_error(missing)

    # Lock only user-owned custom exercises FOR KEY SHARE so concurrent PUT/DELETE
    # /v1/exercises/{id} serializes cleanly. Global rows (user_id IS NULL) are
    # immutable and PostgreSQL applies the UPDATE RLS policy to FOR KEY SHARE.
    owned_ids = sorted(
        ex_id for ex_id, (_mod, owner_id) in found.items() if owner_id is not None
    )
    modality_by_id: dict[UUID, Modality] = {
        ex_id: modality for ex_id, (modality, _owner_id) in found.items()
    }
    if owned_ids:
        owned_id_set = set(owned_ids)
        await cur.execute(_LOCK_OWNED_EXERCISES_KEY_SHARE_SQL, (owned_ids,))
        locked_rows = await cur.fetchall()
        locked_modalities: dict[UUID, Modality] = {
            row[0]: row[1] for row in locked_rows
        }
        concurrently_missing = [
            loc
            for exercise_id, loc in references
            if exercise_id in owned_id_set and exercise_id not in locked_modalities
        ]
        if concurrently_missing:
            raise _inaccessible_exercises_error(concurrently_missing)
        modality_by_id.update(locked_modalities)

    return modality_by_id
