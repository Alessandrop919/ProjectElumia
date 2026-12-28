import asyncio
from collections.abc import Callable
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import httpx
import psycopg
import pytest
from conftest import (
    delete_auth_user,
    get_local_admin_database_url,
    get_local_database_url,
    is_local_supabase_postgres_reachable,
    seed_auth_user,
)
from psycopg import errors as pg_errors
from rls_helpers import (  # noqa: F401 - templates_api is a fixture
    _HEALTH_END_AT,
    _HEALTH_START_AT,
    _INSERT_CONSENT,
    _INSERT_EXTERNAL_ACTIVITY,
    _INSERT_HEALTH_RECORD,
    _NUTRITION_DATE,
    _OFF_SNAPSHOT,
    _health_record_params,
    _off_diary_body,
    _set_rls_context,
    _TemplatesApi,
    _wait_for_blocked_pids,
    templates_api,
)

from api.routers.nutrition_diary import _LOCK_USER_DAY_ENTRIES_SQL
from api.routers.nutrition_foods import _LOCK_USER_CUSTOM_FOODS_SQL
from api.routers.saved_meals import _LOCK_USER_SAVED_MEALS_SQL

pytestmark = pytest.mark.skipif(
    not is_local_supabase_postgres_reachable(),
    reason="Local Supabase PostgreSQL on 127.0.0.1:54322 is unreachable.",
)

# --- US-0020 Nutrition Core ----------------------------------------------------------------

_NUTRITION_TABLES = (
    "app.nutrition_targets",
    "app.custom_foods",
    "app.nutrition_diary_entries",
    "app.saved_meals",
    "app.saved_meal_items",
)
_INSERT_TARGETS = (
    "INSERT INTO app.nutrition_targets "
    "(user_id, calories_kcal, protein_g, carbs_g, fat_g) "
    "VALUES (%s, 2200, 150, 250, 70)"
)
_INSERT_CUSTOM_FOOD = (
    "INSERT INTO app.custom_foods "
    "(id, user_id, name, barcode, calories_kcal_100g, protein_g_100g, "
    "carbs_g_100g, fat_g_100g) "
    "VALUES (%s, %s, %s, %s, 120, 10, 15, 2.5)"
)
_INSERT_CUSTOM_DIARY_ENTRY = (
    "INSERT INTO app.nutrition_diary_entries "
    "(id, user_id, entry_date, meal_slot, source_type, custom_food_id, food_name, "
    "calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g, quantity_g) "
    "VALUES (%s, %s, '2026-12-15', 'lunch', 'custom', %s, 'Snapshot food', "
    "120, 10, 15, 2.5, 150)"
)
_INSERT_SAVED_MEAL = (
    "INSERT INTO app.saved_meals (id, user_id, name) VALUES (%s, %s, %s)"
)
_INSERT_CUSTOM_MEAL_ITEM = (
    "INSERT INTO app.saved_meal_items "
    "(saved_meal_id, user_id, item_order, source_type, custom_food_id, food_name, "
    "calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g, quantity_g) "
    "VALUES (%s, %s, %s, 'custom', %s, 'Snapshot food', 120, 10, 15, 2.5, 80)"
)


def _custom_food_body(name: str, barcode: str | None = None) -> dict[str, Any]:
    return {
        "name": name,
        "brand": None,
        "barcode": barcode,
        "calories_kcal_100g": 250,
        "protein_g_100g": 12.5,
        "carbs_g_100g": 30,
        "fat_g_100g": 8.25,
    }


def _off_saved_meal_body(name: str) -> dict[str, Any]:
    return {
        "name": name,
        "items": [
            {
                "source_type": "open_food_facts",
                "off_code": "4006381333931",
                "snapshot": _OFF_SNAPSHOT,
                "quantity_g": 250,
            }
        ],
    }


async def _seed_nutrition_rows(
    conn: psycopg.AsyncConnection[Any], user_id: UUID, *, barcode: str | None = None
) -> dict[str, UUID]:
    """Insert one row per nutrition table, cross-referenced, under the user's RLS context."""
    ids = {"food": uuid4(), "entry": uuid4(), "meal": uuid4()}
    await conn.execute(_INSERT_TARGETS, (user_id,))
    await conn.execute(
        _INSERT_CUSTOM_FOOD, (ids["food"], user_id, "Seed food", barcode)
    )
    await conn.execute(_INSERT_CUSTOM_DIARY_ENTRY, (ids["entry"], user_id, ids["food"]))
    await conn.execute(_INSERT_SAVED_MEAL, (ids["meal"], user_id, "Seed meal"))
    await conn.execute(_INSERT_CUSTOM_MEAL_ITEM, (ids["meal"], user_id, 0, ids["food"]))
    return ids


async def _count_user_rows(
    admin_conn: psycopg.AsyncConnection[Any], tables: tuple[str, ...], user_id: UUID
) -> dict[str, int]:
    counts: dict[str, int] = {}
    for table_name in tables:
        cur = await admin_conn.execute(
            f"SELECT count(*) FROM {table_name} WHERE user_id = %s", (user_id,)
        )
        row = await cur.fetchone()
        assert row is not None
        counts[table_name] = int(row[0])
    return counts


async def test_elumia_api_fails_closed_on_nutrition_tables_without_set_local_role() -> (
    None
):
    async with await psycopg.AsyncConnection.connect(
        get_local_database_url(), autocommit=True
    ) as conn:
        for table_name in _NUTRITION_TABLES:
            with pytest.raises(pg_errors.InsufficientPrivilege):
                await conn.execute(f"SELECT * FROM {table_name} LIMIT 1")


async def test_nutrition_rls_isolation_across_all_tables() -> None:
    """User B can neither read, change, delete, nor forge User A's nutrition rows."""
    owner = uuid4()
    intruder = uuid4()

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=owner)
        await seed_auth_user(admin_conn, user_id=intruder)
        try:
            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn:
                async with conn.transaction():
                    await _set_rls_context(conn, owner)
                    ids = await _seed_nutrition_rows(conn, owner)
                    for table_name in _NUTRITION_TABLES:
                        cur = await conn.execute(f"SELECT count(*) FROM {table_name}")
                        assert await cur.fetchone() == (1,)

                async with conn.transaction():
                    await _set_rls_context(conn, intruder)
                    for table_name in _NUTRITION_TABLES:
                        cur = await conn.execute(f"SELECT user_id FROM {table_name}")
                        assert await cur.fetchall() == []
                        deleted = await conn.execute(f"DELETE FROM {table_name}")
                        assert deleted.rowcount == 0
                    for sql in (
                        "UPDATE app.nutrition_targets SET calories_kcal = 900",
                        "UPDATE app.custom_foods SET name = 'Tampered'",
                        "UPDATE app.nutrition_diary_entries SET quantity_g = 1",
                        "UPDATE app.saved_meals SET name = 'Tampered'",
                        "UPDATE app.saved_meal_items SET quantity_g = 1",
                    ):
                        changed = await conn.execute(sql)
                        assert changed.rowcount == 0

                    forged_inserts: list[tuple[str, tuple[object, ...]]] = [
                        (_INSERT_TARGETS, (owner,)),
                        (_INSERT_CUSTOM_FOOD, (uuid4(), owner, "Forged", None)),
                        (_INSERT_CUSTOM_DIARY_ENTRY, (uuid4(), owner, None)),
                        (_INSERT_SAVED_MEAL, (uuid4(), owner, "Forged")),
                        (_INSERT_CUSTOM_MEAL_ITEM, (ids["meal"], owner, 1, None)),
                    ]
                    for sql, params in forged_inserts:
                        with pytest.raises(
                            pg_errors.InsufficientPrivilege,
                            match="row-level security policy",
                        ):
                            async with conn.transaction():
                                await conn.execute(sql, params)

            counts = await _count_user_rows(admin_conn, _NUTRITION_TABLES, owner)
            assert counts == dict.fromkeys(_NUTRITION_TABLES, 1)
            cur = await admin_conn.execute(
                "SELECT n.calories_kcal, f.name, e.quantity_g, m.name, i.quantity_g "
                "FROM app.nutrition_targets n "
                "JOIN app.custom_foods f ON f.user_id = n.user_id "
                "JOIN app.nutrition_diary_entries e ON e.user_id = n.user_id "
                "JOIN app.saved_meals m ON m.user_id = n.user_id "
                "JOIN app.saved_meal_items i ON i.saved_meal_id = m.id "
                "WHERE n.user_id = %s",
                (owner,),
            )
            assert await cur.fetchone() == (
                2200,
                "Seed food",
                Decimal("150.00"),
                "Seed meal",
                Decimal("80.00"),
            )
        finally:
            await delete_auth_user(admin_conn, intruder)
            await delete_auth_user(admin_conn, owner)


async def test_nutrition_api_isolation_between_users(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    client = templates_api.client
    headers_a, headers_b = templates_api.headers

    food = await client.post(
        "/v1/nutrition/custom-foods",
        headers=headers_a,
        json=_custom_food_body("Private food", "012345678905"),
    )
    assert food.status_code == 201
    food_id = food.json()["id"]
    targets = await client.put(
        "/v1/nutrition/targets",
        headers=headers_a,
        json={"calories_kcal": 2000, "protein_g": 140, "carbs_g": 220, "fat_g": 60},
    )
    assert targets.status_code == 200
    entry = await client.post(
        "/v1/nutrition/diary/entries", headers=headers_a, json=_off_diary_body()
    )
    assert entry.status_code == 201
    entry_id = entry.json()["id"]
    meal = await client.post(
        "/v1/nutrition/saved-meals",
        headers=headers_a,
        json=_off_saved_meal_body("Private meal"),
    )
    assert meal.status_code == 201
    meal_id = meal.json()["id"]

    # User B sees nothing of User A's data.
    listed = await client.get("/v1/nutrition/custom-foods", headers=headers_b)
    assert listed.status_code == 200
    assert listed.json()["total"] == 0
    targets_b = await client.get("/v1/nutrition/targets", headers=headers_b)
    assert targets_b.json() == {"configured": False, "targets": None}
    diary_b = await client.get(
        "/v1/nutrition/diary", headers=headers_b, params={"date": _NUTRITION_DATE}
    )
    assert diary_b.status_code == 200
    assert all(slot["entries"] == [] for slot in diary_b.json()["slots"])
    meals_b = await client.get("/v1/nutrition/saved-meals", headers=headers_b)
    assert meals_b.status_code == 200
    assert meals_b.json() == []

    # User B cannot read, change, delete, or apply User A's rows by id.
    for method, path, body in (
        ("GET", f"/v1/nutrition/saved-meals/{meal_id}", None),
        ("DELETE", f"/v1/nutrition/saved-meals/{meal_id}", None),
        (
            "POST",
            f"/v1/nutrition/saved-meals/{meal_id}/apply",
            {"entry_date": _NUTRITION_DATE, "meal_slot": "dinner"},
        ),
        (
            "PUT",
            f"/v1/nutrition/custom-foods/{food_id}",
            _custom_food_body("Tampered"),
        ),
        ("DELETE", f"/v1/nutrition/custom-foods/{food_id}", None),
        ("PUT", f"/v1/nutrition/diary/entries/{entry_id}", {"quantity_g": 1}),
        ("DELETE", f"/v1/nutrition/diary/entries/{entry_id}", None),
    ):
        response = await client.request(method, path, headers=headers_b, json=body)
        assert response.status_code == 404, (method, path, response.text)

    # User B cannot log or save User A's custom food through the API.
    stolen_entry = await client.post(
        "/v1/nutrition/diary/entries",
        headers=headers_b,
        json={
            "entry_date": _NUTRITION_DATE,
            "meal_slot": "lunch",
            "item": {
                "source_type": "custom",
                "custom_food_id": food_id,
                "quantity_g": 100,
            },
        },
    )
    assert stolen_entry.status_code == 422
    stolen_meal = await client.post(
        "/v1/nutrition/saved-meals",
        headers=headers_b,
        json={
            "name": "Stolen",
            "items": [
                {"source_type": "custom", "custom_food_id": food_id, "quantity_g": 50}
            ],
        },
    )
    assert stolen_meal.status_code == 422

    # User A's rows are untouched.
    meal_a = await client.get(f"/v1/nutrition/saved-meals/{meal_id}", headers=headers_a)
    assert meal_a.status_code == 200
    assert meal_a.json()["name"] == "Private meal"
    foods_a = await client.get("/v1/nutrition/custom-foods", headers=headers_a)
    assert [item["name"] for item in foods_a.json()["items"]] == ["Private food"]


async def test_nutrition_composite_fks_reject_cross_owner_references() -> None:
    """FK checks bypass RLS, so composite owner keys must reject other users' parents."""
    owner = uuid4()
    intruder = uuid4()

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=owner)
        await seed_auth_user(admin_conn, user_id=intruder)
        try:
            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn:
                async with conn.transaction():
                    await _set_rls_context(conn, owner)
                    ids = await _seed_nutrition_rows(conn, owner)

                async with conn.transaction():
                    await _set_rls_context(conn, intruder)
                    own_meal = uuid4()
                    await conn.execute(_INSERT_SAVED_MEAL, (own_meal, intruder, "Mine"))
                    cases: list[tuple[str, tuple[object, ...], str]] = [
                        (
                            _INSERT_CUSTOM_DIARY_ENTRY,
                            (uuid4(), intruder, ids["food"]),
                            "nutrition_diary_entries_custom_food_owner_fk",
                        ),
                        (
                            _INSERT_CUSTOM_MEAL_ITEM,
                            (own_meal, intruder, 0, ids["food"]),
                            "saved_meal_items_custom_food_owner_fk",
                        ),
                        (
                            _INSERT_CUSTOM_MEAL_ITEM,
                            (ids["meal"], intruder, 1, None),
                            "saved_meal_items_meal_owner_fk",
                        ),
                    ]
                    for sql, params, constraint in cases:
                        with pytest.raises(pg_errors.ForeignKeyViolation) as exc_info:
                            async with conn.transaction():
                                await conn.execute(sql, params)
                        assert exc_info.value.diag.constraint_name == constraint

            # The admin connection bypasses RLS: the composite FK alone still refuses.
            with pytest.raises(pg_errors.ForeignKeyViolation):
                await admin_conn.execute(
                    _INSERT_CUSTOM_DIARY_ENTRY, (uuid4(), intruder, ids["food"])
                )
            counts = await _count_user_rows(admin_conn, _NUTRITION_TABLES, intruder)
            assert counts["app.nutrition_diary_entries"] == 0
            assert counts["app.saved_meal_items"] == 0
        finally:
            await delete_auth_user(admin_conn, intruder)
            await delete_auth_user(admin_conn, owner)


async def test_custom_foods_canonical_barcode_unique_index(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    client, admin_conn = templates_api.client, templates_api.admin_conn
    user_a, user_b = templates_api.users
    headers_a, headers_b = templates_api.headers

    async with await psycopg.AsyncConnection.connect(
        get_local_database_url(), autocommit=True
    ) as conn:
        async with conn.transaction():
            await _set_rls_context(conn, user_a)
            await conn.execute(
                _INSERT_CUSTOM_FOOD, (uuid4(), user_a, "UPC food", "012345678905")
            )
            with pytest.raises(pg_errors.UniqueViolation) as exc_info:
                async with conn.transaction():
                    await conn.execute(
                        _INSERT_CUSTOM_FOOD,
                        (uuid4(), user_a, "EAN food", "0012345678905"),
                    )
            assert (
                exc_info.value.diag.constraint_name
                == "custom_foods_user_canonical_barcode_uq"
            )

        # The same canonical barcode is allowed for a distinct user.
        async with conn.transaction():
            await _set_rls_context(conn, user_b)
            await conn.execute(
                _INSERT_CUSTOM_FOOD, (uuid4(), user_b, "EAN food", "0012345678905")
            )

    # The API maps the canonical collision to 409 in both directions.
    duplicate = await client.post(
        "/v1/nutrition/custom-foods",
        headers=headers_a,
        json=_custom_food_body("Another EAN food", "0012345678905"),
    )
    assert duplicate.status_code == 409
    assert (
        duplicate.json()["error"]["message"]
        == "A custom food with this barcode already exists."
    )
    duplicate_b = await client.post(
        "/v1/nutrition/custom-foods",
        headers=headers_b,
        json=_custom_food_body("Another UPC food", "012345678905"),
    )
    assert duplicate_b.status_code == 409

    # Barcode lookup resolves the other form from the user's own custom food only
    # (no Open Food Facts client is configured, so a miss would be a 503).
    lookup_a = await client.get(
        "/v1/nutrition/foods/barcode/0012345678905", headers=headers_a
    )
    assert lookup_a.status_code == 200
    assert lookup_a.json()["found"] is True
    assert lookup_a.json()["food"]["food_name"] == "UPC food"
    lookup_b = await client.get(
        "/v1/nutrition/foods/barcode/012345678905", headers=headers_b
    )
    assert lookup_b.status_code == 200
    assert lookup_b.json()["food"]["food_name"] == "EAN food"

    cur = await admin_conn.execute(
        "SELECT count(*) FROM app.custom_foods WHERE user_id = ANY(%s)",
        ([user_a, user_b],),
    )
    assert await cur.fetchone() == (2,)


async def test_custom_food_deletion_sets_null_and_preserves_snapshots(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    client, admin_conn = templates_api.client, templates_api.admin_conn
    user_id, headers = templates_api.users[0], templates_api.headers[0]

    food = await client.post(
        "/v1/nutrition/custom-foods",
        headers=headers,
        json={**_custom_food_body("Greek yogurt", "4006381333931"), "brand": "Farm"},
    )
    assert food.status_code == 201
    food_id = food.json()["id"]
    entry = await client.post(
        "/v1/nutrition/diary/entries",
        headers=headers,
        json={
            "entry_date": _NUTRITION_DATE,
            "meal_slot": "breakfast",
            "item": {
                "source_type": "custom",
                "custom_food_id": food_id,
                "quantity_g": 150,
            },
        },
    )
    assert entry.status_code == 201
    meal = await client.post(
        "/v1/nutrition/saved-meals",
        headers=headers,
        json={
            "name": "Yogurt bowl",
            "items": [
                {"source_type": "custom", "custom_food_id": food_id, "quantity_g": 200}
            ],
        },
    )
    assert meal.status_code == 201
    meal_id = meal.json()["id"]

    snapshot_sql = (
        "SELECT source_type, custom_food_id, off_code, food_name, brand, barcode, "
        "calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g, quantity_g "
        "FROM {table} WHERE user_id = %s"
    )

    async def _snapshots() -> list[tuple[Any, ...]]:
        rows: list[tuple[Any, ...]] = []
        for table_name in ("app.nutrition_diary_entries", "app.saved_meal_items"):
            cur = await admin_conn.execute(
                snapshot_sql.format(table=table_name), (user_id,)
            )
            rows.extend(await cur.fetchall())
        return rows

    before = await _snapshots()
    assert [row[1] for row in before] == [UUID(food_id), UUID(food_id)]

    deleted = await client.delete(
        f"/v1/nutrition/custom-foods/{food_id}", headers=headers
    )
    assert deleted.status_code == 204

    after = await _snapshots()
    assert [row[1] for row in after] == [None, None]
    assert [(row[0], *row[2:]) for row in after] == [
        (row[0], *row[2:]) for row in before
    ]
    assert after[0][3:6] == ("Greek yogurt", "Farm", "4006381333931")

    # The API still returns both snapshots, now detached from the custom food.
    diary = await client.get(
        "/v1/nutrition/diary", headers=headers, params={"date": _NUTRITION_DATE}
    )
    entries = [e for slot in diary.json()["slots"] for e in slot["entries"]]
    assert [(e["custom_food_id"], e["food_name"]) for e in entries] == [
        (None, "Greek yogurt")
    ]
    meal_detail = await client.get(
        f"/v1/nutrition/saved-meals/{meal_id}", headers=headers
    )
    assert meal_detail.status_code == 200
    items = meal_detail.json()["items"]
    assert [(i["custom_food_id"], i["food_name"]) for i in items] == [
        (None, "Greek yogurt")
    ]


async def test_nutrition_tables_cascade_on_account_deletion() -> None:
    user_id = uuid4()

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_id)
        try:
            async with (
                await psycopg.AsyncConnection.connect(
                    get_local_database_url(), autocommit=True
                ) as conn,
                conn.transaction(),
            ):
                await _set_rls_context(conn, user_id)
                await _seed_nutrition_rows(conn, user_id, barcode="012345678905")
            counts = await _count_user_rows(admin_conn, _NUTRITION_TABLES, user_id)
            assert counts == dict.fromkeys(_NUTRITION_TABLES, 1)
        finally:
            await delete_auth_user(admin_conn, user_id)

        counts = await _count_user_rows(admin_conn, _NUTRITION_TABLES, user_id)
        assert counts == dict.fromkeys(_NUTRITION_TABLES, 0)


async def _race_two_creates(
    api: _TemplatesApi,
    lock_sql: str,
    lock_params: tuple[object, ...],
    create: Callable[[str], Any],
) -> tuple[httpx.Response, httpx.Response]:
    """Hold the advisory lock until both requests wait on it, then release."""
    async with (
        asyncio.TaskGroup() as tasks,
        api.pool.connection() as holder,
        holder.transaction(),
    ):
        await holder.execute(lock_sql, lock_params)
        requests = [tasks.create_task(create(name)) for name in ("Race A", "Race B")]
        await _wait_for_blocked_pids(api.admin_conn, holder.info.backend_pid, 2)
    created, rejected = sorted(
        (task.result() for task in requests), key=lambda resp: resp.status_code
    )
    return created, rejected


async def test_concurrent_custom_food_creation_at_cap_yields_one_conflict(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    client, admin_conn = templates_api.client, templates_api.admin_conn
    user_id, headers = templates_api.users[0], templates_api.headers[0]
    await admin_conn.execute(
        "INSERT INTO app.custom_foods "
        "(user_id, name, calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g) "
        "SELECT %s, 'Food ' || n, 100, 1, 1, 1 FROM generate_series(1, 499) AS n",
        (user_id,),
    )

    async def _create(name: str) -> httpx.Response:
        return await client.post(
            "/v1/nutrition/custom-foods", headers=headers, json=_custom_food_body(name)
        )

    created, rejected = await _race_two_creates(
        templates_api, _LOCK_USER_CUSTOM_FOODS_SQL, (user_id,), _create
    )
    assert (created.status_code, rejected.status_code) == (201, 409)
    assert rejected.json()["error"]["message"] == "Maximum of 500 custom foods reached."
    counts = await _count_user_rows(admin_conn, ("app.custom_foods",), user_id)
    assert counts == {"app.custom_foods": 500}

    # Other users are unaffected by this user's cap.
    other = await client.post(
        "/v1/nutrition/custom-foods",
        headers=templates_api.headers[1],
        json=_custom_food_body("Other user food"),
    )
    assert other.status_code == 201


async def test_concurrent_saved_meal_creation_at_cap_yields_one_conflict(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    client, admin_conn = templates_api.client, templates_api.admin_conn
    user_id, headers = templates_api.users[0], templates_api.headers[0]
    await admin_conn.execute(
        "INSERT INTO app.saved_meals (user_id, name) "
        "SELECT %s, 'Meal ' || n FROM generate_series(1, 99) AS n",
        (user_id,),
    )

    async def _create(name: str) -> httpx.Response:
        return await client.post(
            "/v1/nutrition/saved-meals",
            headers=headers,
            json=_off_saved_meal_body(name),
        )

    created, rejected = await _race_two_creates(
        templates_api, _LOCK_USER_SAVED_MEALS_SQL, (user_id,), _create
    )
    assert (created.status_code, rejected.status_code) == (201, 409)
    assert rejected.json()["error"]["message"] == "Maximum of 100 saved meals reached."
    counts = await _count_user_rows(admin_conn, ("app.saved_meals",), user_id)
    assert counts == {"app.saved_meals": 100}

    # The cap also applies to capturing a meal slot as a Saved Meal.
    entry = await client.post(
        "/v1/nutrition/diary/entries", headers=headers, json=_off_diary_body()
    )
    assert entry.status_code == 201
    from_slot = await client.post(
        "/v1/nutrition/saved-meals/from-slot",
        headers=headers,
        json={
            "name": "From slot",
            "entry_date": _NUTRITION_DATE,
            "meal_slot": "breakfast",
        },
    )
    assert from_slot.status_code == 409


async def test_concurrent_diary_entry_creation_at_daily_cap_yields_one_conflict(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    client, admin_conn = templates_api.client, templates_api.admin_conn
    user_id, headers = templates_api.users[0], templates_api.headers[0]
    await admin_conn.execute(
        "INSERT INTO app.nutrition_diary_entries "
        "(user_id, entry_date, meal_slot, source_type, off_code, food_name, "
        "calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g, quantity_g) "
        "SELECT %s, %s, 'snacks', 'open_food_facts', 'code-' || n, 'Food ' || n, "
        "100, 1, 1, 1, 10 FROM generate_series(1, 99) AS n",
        (user_id, _NUTRITION_DATE),
    )

    async def _create(_name: str) -> httpx.Response:
        return await client.post(
            "/v1/nutrition/diary/entries", headers=headers, json=_off_diary_body()
        )

    created, rejected = await _race_two_creates(
        templates_api,
        _LOCK_USER_DAY_ENTRIES_SQL,
        (user_id, _NUTRITION_DATE),
        _create,
    )
    assert (created.status_code, rejected.status_code) == (201, 409)
    assert (
        rejected.json()["error"]["message"]
        == "Maximum of 100 diary entries per day reached."
    )
    cur = await admin_conn.execute(
        "SELECT entry_date::text, count(*) FROM app.nutrition_diary_entries "
        "WHERE user_id = %s GROUP BY entry_date",
        (user_id,),
    )
    assert await cur.fetchall() == [(_NUTRITION_DATE, 100)]

    # Applying a Saved Meal is capped too, while another day is still free.
    meal = await client.post(
        "/v1/nutrition/saved-meals",
        headers=headers,
        json=_off_saved_meal_body("Capped meal"),
    )
    assert meal.status_code == 201
    apply_path = f"/v1/nutrition/saved-meals/{meal.json()['id']}/apply"
    capped = await client.post(
        apply_path,
        headers=headers,
        json={"entry_date": _NUTRITION_DATE, "meal_slot": "dinner"},
    )
    assert capped.status_code == 409
    next_day = await client.post(
        apply_path,
        headers=headers,
        json={"entry_date": "2026-12-16", "meal_slot": "dinner"},
    )
    assert next_day.status_code == 201


async def test_samsung_health_deletion_and_nutrition_deletes_are_isolated(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    """AC-11: health data deletion and nutrition deletes never touch each other."""
    client, admin_conn = templates_api.client, templates_api.admin_conn
    user_id, headers = templates_api.users[0], templates_api.headers[0]
    record_id = uuid4()
    nutrition_tables = _NUTRITION_TABLES
    health_tables = ("app.health_records", "app.external_activities")

    async with (
        await psycopg.AsyncConnection.connect(
            get_local_database_url(), autocommit=True
        ) as conn,
        conn.transaction(),
    ):
        await _set_rls_context(conn, user_id)
        ids = await _seed_nutrition_rows(conn, user_id)
        await conn.execute(_INSERT_CONSENT, (user_id,))
        await conn.execute(
            _INSERT_HEALTH_RECORD, _health_record_params(record_id, user_id)
        )
        await conn.execute(
            _INSERT_EXTERNAL_ACTIVITY,
            (record_id, user_id, "export", _HEALTH_START_AT, _HEALTH_END_AT),
        )

    # Nutrition deletes leave Samsung Health data untouched.
    second_entry = await client.post(
        "/v1/nutrition/diary/entries", headers=headers, json=_off_diary_body()
    )
    assert second_entry.status_code == 201
    for path in (
        f"/v1/nutrition/diary/entries/{second_entry.json()['id']}",
        f"/v1/nutrition/saved-meals/{ids['meal']}",
    ):
        assert (await client.delete(path, headers=headers)).status_code == 204
    assert await _count_user_rows(admin_conn, health_tables, user_id) == {
        "app.health_records": 1,
        "app.external_activities": 1,
    }

    before = await _count_user_rows(admin_conn, nutrition_tables, user_id)
    assert before == {
        "app.nutrition_targets": 1,
        "app.custom_foods": 1,
        "app.nutrition_diary_entries": 1,
        "app.saved_meals": 0,
        "app.saved_meal_items": 0,
    }

    # Samsung Health "Delete imported data" leaves every nutrition table untouched.
    deleted = await client.delete("/v1/health/data", headers=headers)
    assert deleted.status_code == 204
    assert await _count_user_rows(admin_conn, health_tables, user_id) == {
        "app.health_records": 0,
        "app.external_activities": 0,
    }
    assert await _count_user_rows(admin_conn, nutrition_tables, user_id) == before
    cur = await admin_conn.execute(
        "SELECT custom_food_id FROM app.nutrition_diary_entries WHERE id = %s",
        (ids["entry"],),
    )
    assert await cur.fetchone() == (ids["food"],)


# --- US-0040 Shared Food Library (TASK-0310 / ADR-0005) ------------------------------------

_UPSERT_FOOD_LIBRARY_SQL = (
    "SELECT app.upsert_food_library(%s, %s, %s, %s, %s, %s, %s, %s, %s)"
)
_SELECT_FOOD_LIBRARY_BY_CODE_SQL = (
    "SELECT off_code, barcode, food_name, brand, calories_kcal_100g, "
    "protein_g_100g, carbs_g_100g, fat_g_100g, image_url, fetched_at "
    "FROM app.food_library WHERE off_code = %s"
)
_CANONICAL_BARCODE_LOOKUP_SQL = (
    "SELECT off_code, barcode FROM app.food_library "
    "WHERE barcode IS NOT NULL "
    "AND (CASE WHEN char_length(barcode) = 12 THEN '0' || barcode ELSE barcode END) "
    "= (CASE WHEN char_length(%s) = 12 THEN '0' || %s ELSE %s END) "
    "ORDER BY (off_code = %s) DESC, fetched_at DESC LIMIT 1"
)
_VALID_OFF_IMAGE_URL = (
    "https://images.openfoodfacts.org/images/products/400/638/133/3931/front_en.3.200.jpg"
)


def _food_library_args(
    *,
    off_code: str = "4006381333931",
    barcode: str | None = "4006381333931",
    food_name: str = "Rolled Oats",
    brand: str | None = "Elumia Mill",
    calories_kcal_100g: Decimal | str = Decimal("370.00"),
    protein_g_100g: Decimal | str = Decimal("13.00"),
    carbs_g_100g: Decimal | str = Decimal("60.00"),
    fat_g_100g: Decimal | str = Decimal("7.00"),
    image_url: str | None = _VALID_OFF_IMAGE_URL,
) -> tuple[object, ...]:
    return (
        off_code,
        barcode,
        food_name,
        brand,
        Decimal(calories_kcal_100g),
        Decimal(protein_g_100g),
        Decimal(carbs_g_100g),
        Decimal(fat_g_100g),
        image_url,
    )


async def test_food_library_shared_read_upsert_update_and_no_user_columns() -> None:
    """User A upserts via app.upsert_food_library; User A & B read; re-upsert updates row."""
    user_a = uuid4()
    user_b = uuid4()
    off_code = f"off-shared-{uuid4().hex[:12]}"

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        col_cur = await admin_conn.execute(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_schema = 'app' AND table_name = 'food_library' "
            "ORDER BY ordinal_position"
        )
        assert [row[0] for row in await col_cur.fetchall()] == [
            "off_code",
            "barcode",
            "food_name",
            "brand",
            "calories_kcal_100g",
            "protein_g_100g",
            "carbs_g_100g",
            "fat_g_100g",
            "image_url",
            "fetched_at",
        ]

        await seed_auth_user(admin_conn, user_id=user_a)
        await seed_auth_user(admin_conn, user_id=user_b)
        try:
            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn:
                async with conn.transaction():
                    await _set_rls_context(conn, user_a)
                    await conn.execute(
                        _UPSERT_FOOD_LIBRARY_SQL,
                        _food_library_args(
                            off_code=off_code,
                            barcode="4006381333931",
                            food_name="Initial Oats",
                            brand="Brand One",
                            calories_kcal_100g="350.50",
                            protein_g_100g="12.25",
                            carbs_g_100g="58.75",
                            fat_g_100g="6.50",
                            image_url=_VALID_OFF_IMAGE_URL,
                        ),
                    )
                    cur_a = await conn.execute(
                        _SELECT_FOOD_LIBRARY_BY_CODE_SQL, (off_code,)
                    )
                    row_a = await cur_a.fetchone()
                    assert row_a is not None

                async with conn.transaction():
                    await _set_rls_context(conn, user_b)
                    cur_b = await conn.execute(
                        _SELECT_FOOD_LIBRARY_BY_CODE_SQL, (off_code,)
                    )
                    row_b = await cur_b.fetchone()
                    assert row_b == row_a
                    assert row_b[:9] == (
                        off_code,
                        "4006381333931",
                        "Initial Oats",
                        "Brand One",
                        Decimal("350.50"),
                        Decimal("12.25"),
                        Decimal("58.75"),
                        Decimal("6.50"),
                        _VALID_OFF_IMAGE_URL,
                    )
                    initial_fetched_at = row_b[9]

                await asyncio.sleep(0.02)

                updated_image = (
                    "https://images.openfoodfacts.org/images/products/updated.jpg"
                )
                async with conn.transaction():
                    await _set_rls_context(conn, user_b)
                    await conn.execute(
                        _UPSERT_FOOD_LIBRARY_SQL,
                        _food_library_args(
                            off_code=off_code,
                            barcode="012345678905",
                            food_name="Updated Oats",
                            brand=None,
                            calories_kcal_100g="380.00",
                            protein_g_100g="14.00",
                            carbs_g_100g="62.00",
                            fat_g_100g="8.00",
                            image_url=updated_image,
                        ),
                    )

                async with conn.transaction():
                    await _set_rls_context(conn, user_a)
                    cur_after = await conn.execute(
                        _SELECT_FOOD_LIBRARY_BY_CODE_SQL, (off_code,)
                    )
                    updated_row = await cur_after.fetchone()
                    assert updated_row is not None
                    assert updated_row[:9] == (
                        off_code,
                        "012345678905",
                        "Updated Oats",
                        None,
                        Decimal("380.00"),
                        Decimal("14.00"),
                        Decimal("62.00"),
                        Decimal("8.00"),
                        updated_image,
                    )
                    assert updated_row[9] > initial_fetched_at
        finally:
            await admin_conn.execute(
                "DELETE FROM app.food_library WHERE off_code = %s", (off_code,)
            )
            await delete_auth_user(admin_conn, user_b)
            await delete_auth_user(admin_conn, user_a)


async def test_food_library_privileges_and_fail_closed_roles() -> None:
    """Direct writes by authenticated, claimless authenticated, anon, and elumia_api fail closed."""
    user_id = uuid4()
    off_code = f"off-priv-{uuid4().hex[:12]}"
    forged_code = f"off-forged-{uuid4().hex[:12]}"

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_id)
        try:
            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn:
                # Seed one valid row via the SECURITY DEFINER function as an authenticated user.
                async with conn.transaction():
                    await _set_rls_context(conn, user_id)
                    await conn.execute(
                        _UPSERT_FOOD_LIBRARY_SQL,
                        _food_library_args(off_code=off_code),
                    )

                    # Direct INSERT, UPDATE, and DELETE on app.food_library by authenticated fail.
                    direct_insert_sql = (
                        "INSERT INTO app.food_library "
                        "(off_code, food_name, calories_kcal_100g, protein_g_100g, "
                        "carbs_g_100g, fat_g_100g) "
                        "VALUES (%s, 'Direct Insert', 100, 5, 10, 2)"
                    )
                    direct_update_sql = (
                        "UPDATE app.food_library SET food_name = 'Tampered' "
                        "WHERE off_code = %s"
                    )
                    direct_writes: tuple[tuple[str, tuple[object, ...]], ...] = (
                        (direct_insert_sql, (forged_code,)),
                        (direct_update_sql, (off_code,)),
                        (
                            "DELETE FROM app.food_library WHERE off_code = %s",
                            (off_code,),
                        ),
                    )
                    for sql, params in direct_writes:
                        with pytest.raises(pg_errors.InsufficientPrivilege):
                            async with conn.transaction():
                                await conn.execute(sql, params)

                # authenticated without JWT claims (auth.uid() IS NULL) reads 0 rows
                # and app.upsert_food_library fails with ERRCODE 42501.
                async with conn.transaction():
                    await conn.execute(
                        "SELECT pg_catalog.set_config('request.jwt.claims', '', true), "
                        "pg_catalog.set_config('request.jwt.claim.sub', '', true)"
                    )
                    await conn.execute("SET LOCAL ROLE authenticated")
                    uid_cur = await conn.execute("SELECT auth.uid()")
                    assert await uid_cur.fetchone() == (None,)

                    select_cur = await conn.execute(
                        _SELECT_FOOD_LIBRARY_BY_CODE_SQL, (off_code,)
                    )
                    assert await select_cur.fetchall() == []

                    with pytest.raises(
                        pg_errors.InsufficientPrivilege,
                        match="authenticated JWT subject required",
                    ) as exc_info:
                        async with conn.transaction():
                            await conn.execute(
                                _UPSERT_FOOD_LIBRARY_SQL,
                                _food_library_args(off_code=forged_code),
                            )
                    assert exc_info.value.sqlstate == "42501"

                # Raw elumia_api (without SET LOCAL ROLE) fails closed on table and function.
                with pytest.raises(pg_errors.InsufficientPrivilege):
                    await conn.execute(
                        _SELECT_FOOD_LIBRARY_BY_CODE_SQL, (off_code,)
                    )
                with pytest.raises(pg_errors.InsufficientPrivilege):
                    await conn.execute(
                        _UPSERT_FOOD_LIBRARY_SQL,
                        _food_library_args(off_code=forged_code),
                    )

            # anon fails closed on both app.food_library and app.upsert_food_library.
            async with admin_conn.transaction():
                await admin_conn.execute("SET LOCAL ROLE anon")
                with pytest.raises(pg_errors.InsufficientPrivilege):
                    async with admin_conn.transaction():
                        await admin_conn.execute(
                            _SELECT_FOOD_LIBRARY_BY_CODE_SQL, (off_code,)
                        )
                with pytest.raises(pg_errors.InsufficientPrivilege):
                    async with admin_conn.transaction():
                        await admin_conn.execute(
                            _UPSERT_FOOD_LIBRARY_SQL,
                            _food_library_args(off_code=forged_code),
                        )

            # Confirm the legitimate row remained unmodified and no forged row exists.
            cur = await admin_conn.execute(
                "SELECT off_code, food_name FROM app.food_library "
                "WHERE off_code = ANY(%s)",
                ([off_code, forged_code],),
            )
            assert await cur.fetchall() == [(off_code, "Rolled Oats")]
        finally:
            await admin_conn.execute(
                "DELETE FROM app.food_library WHERE off_code = ANY(%s)",
                ([off_code, forged_code],),
            )
            await delete_auth_user(admin_conn, user_id)


async def test_food_library_check_constraint_boundaries() -> None:
    """Exact column limits succeed; values just outside each single boundary fail."""
    user_id = uuid4()
    image_prefix = "https://images.openfoodfacts.org/"
    image_500 = f"{image_prefix}{'a' * (500 - len(image_prefix) - 4)}.jpg"
    image_501 = f"{image_prefix}{'a' * (501 - len(image_prefix) - 4)}.jpg"
    assert len(image_500) == 500
    assert len(image_501) == 501

    tag = uuid4().hex[:8]
    code_64 = f"{tag}{'x' * (64 - len(tag))}"
    assert len(code_64) == 64

    valid_cases: list[dict[str, Any]] = [
        {"off_code": "9"},
        {"off_code": code_64},
        {"off_code": f"{tag}-bc-null", "barcode": None},
        {"off_code": f"{tag}-bc-8", "barcode": "12345678"},
        {"off_code": f"{tag}-bc-12", "barcode": "012345678905"},
        {"off_code": f"{tag}-bc-13", "barcode": "4006381333931"},
        {"off_code": f"{tag}-bc-14", "barcode": "12345678901234"},
        {"off_code": f"{tag}-fn-1", "food_name": "A"},
        {"off_code": f"{tag}-fn-120", "food_name": "F" * 120},
        {"off_code": f"{tag}-br-null", "brand": None},
        {"off_code": f"{tag}-br-1", "brand": "B"},
        {"off_code": f"{tag}-br-80", "brand": "M" * 80},
        {"off_code": f"{tag}-cal-0", "calories_kcal_100g": "0.00"},
        {"off_code": f"{tag}-cal-max", "calories_kcal_100g": "1200.00"},
        {"off_code": f"{tag}-pro-0", "protein_g_100g": "0.00"},
        {"off_code": f"{tag}-pro-max", "protein_g_100g": "100.00"},
        {"off_code": f"{tag}-carb-0", "carbs_g_100g": "0.00"},
        {"off_code": f"{tag}-carb-max", "carbs_g_100g": "100.00"},
        {"off_code": f"{tag}-fat-0", "fat_g_100g": "0.00"},
        {"off_code": f"{tag}-fat-max", "fat_g_100g": "100.00"},
        {"off_code": f"{tag}-img-null", "image_url": None},
        {"off_code": f"{tag}-img-500", "image_url": image_500},
    ]
    created_codes = [case["off_code"] for case in valid_cases]
    invalid_base_code = f"{tag}-invalid"
    created_codes.append(invalid_base_code)

    invalid_cases: tuple[tuple[dict[str, Any], str], ...] = (
        ({"off_code": ""}, "food_library_off_code_check"),
        ({"off_code": f" {tag}"}, "food_library_off_code_check"),
        ({"off_code": f"{tag} "}, "food_library_off_code_check"),
        ({"off_code": "x" * 65}, "food_library_off_code_check"),
        (
            {"off_code": invalid_base_code, "barcode": "1234567"},
            "food_library_barcode_check",
        ),
        (
            {"off_code": invalid_base_code, "barcode": "123456789"},
            "food_library_barcode_check",
        ),
        (
            {"off_code": invalid_base_code, "barcode": "12345678901"},
            "food_library_barcode_check",
        ),
        (
            {"off_code": invalid_base_code, "barcode": "123456789012345"},
            "food_library_barcode_check",
        ),
        (
            {"off_code": invalid_base_code, "barcode": "123456789012a"},
            "food_library_barcode_check",
        ),
        (
            {"off_code": invalid_base_code, "food_name": ""},
            "food_library_food_name_check",
        ),
        (
            {"off_code": invalid_base_code, "food_name": "   "},
            "food_library_food_name_check",
        ),
        (
            {"off_code": invalid_base_code, "food_name": "F" * 121},
            "food_library_food_name_check",
        ),
        (
            {"off_code": invalid_base_code, "brand": ""},
            "food_library_brand_check",
        ),
        (
            {"off_code": invalid_base_code, "brand": "   "},
            "food_library_brand_check",
        ),
        (
            {"off_code": invalid_base_code, "brand": "M" * 81},
            "food_library_brand_check",
        ),
        (
            {"off_code": invalid_base_code, "calories_kcal_100g": "-0.01"},
            "food_library_calories_100g_check",
        ),
        (
            {"off_code": invalid_base_code, "calories_kcal_100g": "1200.01"},
            "food_library_calories_100g_check",
        ),
        (
            {"off_code": invalid_base_code, "protein_g_100g": "-0.01"},
            "food_library_protein_100g_check",
        ),
        (
            {"off_code": invalid_base_code, "protein_g_100g": "100.01"},
            "food_library_protein_100g_check",
        ),
        (
            {"off_code": invalid_base_code, "carbs_g_100g": "-0.01"},
            "food_library_carbs_100g_check",
        ),
        (
            {"off_code": invalid_base_code, "carbs_g_100g": "100.01"},
            "food_library_carbs_100g_check",
        ),
        (
            {"off_code": invalid_base_code, "fat_g_100g": "-0.01"},
            "food_library_fat_100g_check",
        ),
        (
            {"off_code": invalid_base_code, "fat_g_100g": "100.01"},
            "food_library_fat_100g_check",
        ),
        (
            {"off_code": invalid_base_code, "image_url": image_501},
            "food_library_image_url_check",
        ),
        (
            {
                "off_code": invalid_base_code,
                "image_url": "http://images.openfoodfacts.org/images/products/1.jpg",
            },
            "food_library_image_url_check",
        ),
        (
            {
                "off_code": invalid_base_code,
                "image_url": "https://world.openfoodfacts.org/images/products/1.jpg",
            },
            "food_library_image_url_check",
        ),
        (
            {
                "off_code": invalid_base_code,
                "image_url": "https://images.openfoodfacts.org/",
            },
            "food_library_image_url_check",
        ),
        (
            {
                "off_code": invalid_base_code,
                "image_url": "https://images.openfoodfacts.org/images/products/1.jpg?a=1",
            },
            "food_library_image_url_check",
        ),
        (
            {
                "off_code": invalid_base_code,
                "image_url": "https://images.openfoodfacts.org/images/products/1.jpg#x",
            },
            "food_library_image_url_check",
        ),
        (
            {
                "off_code": invalid_base_code,
                "image_url": "https://images.openfoodfacts.org/images/products/1 .jpg",
            },
            "food_library_image_url_check",
        ),
    )

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_id)
        try:
            async with (
                await psycopg.AsyncConnection.connect(
                    get_local_database_url(), autocommit=True
                ) as conn,
                conn.transaction(),
            ):
                await _set_rls_context(conn, user_id)

                for overrides in valid_cases:
                    args = _food_library_args(**overrides)
                    await conn.execute(_UPSERT_FOOD_LIBRARY_SQL, args)
                    cur = await conn.execute(
                        _SELECT_FOOD_LIBRARY_BY_CODE_SQL, (overrides["off_code"],)
                    )
                    row = await cur.fetchone()
                    assert row is not None
                    assert row[:9] == args

                for overrides, expected_constraint in invalid_cases:
                    with pytest.raises(pg_errors.CheckViolation) as exc_info:
                        async with conn.transaction():
                            await conn.execute(
                                _UPSERT_FOOD_LIBRARY_SQL,
                                _food_library_args(**overrides),
                            )
                    assert exc_info.value.diag.constraint_name == expected_constraint

                cur_invalid = await conn.execute(
                    _SELECT_FOOD_LIBRARY_BY_CODE_SQL, (invalid_base_code,)
                )
                assert await cur_invalid.fetchone() is None
        finally:
            await admin_conn.execute(
                "DELETE FROM app.food_library WHERE off_code = ANY(%s)",
                (created_codes,),
            )
            await delete_auth_user(admin_conn, user_id)


async def test_food_library_canonical_barcode_index_lookup() -> None:
    """12 <-> 13 digit canonical GTIN lookup uses food_library_canonical_barcode_idx."""
    user_id = uuid4()
    upc_12 = "012345678905"
    ean_13_of_upc = "0012345678905"
    ean_13_only = "0098765432109"
    upc_12_of_ean = "098765432109"
    code_upc = f"off-upc-{uuid4().hex[:8]}"
    code_ean_only = f"off-ean-{uuid4().hex[:8]}"
    created_codes = [code_upc, code_ean_only, ean_13_of_upc]

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        idx_cur = await admin_conn.execute(
            "SELECT i.indisunique "
            "FROM pg_catalog.pg_class c "
            "JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace "
            "JOIN pg_catalog.pg_index i ON i.indexrelid = c.oid "
            "WHERE n.nspname = 'app' AND c.relname = 'food_library_canonical_barcode_idx'"
        )
        assert await idx_cur.fetchone() == (False,)

        await seed_auth_user(admin_conn, user_id=user_id)
        try:
            async with (
                await psycopg.AsyncConnection.connect(
                    get_local_database_url(), autocommit=True
                ) as conn,
                conn.transaction(),
            ):
                await _set_rls_context(conn, user_id)
                await conn.execute(
                    _UPSERT_FOOD_LIBRARY_SQL,
                    _food_library_args(off_code=code_upc, barcode=upc_12),
                )
                await conn.execute(
                    _UPSERT_FOOD_LIBRARY_SQL,
                    _food_library_args(off_code=code_ean_only, barcode=ean_13_only),
                )

                # 13-digit lookup finds the stored 12-digit UPC-A row.
                cur_13_to_12 = await conn.execute(
                    _CANONICAL_BARCODE_LOOKUP_SQL,
                    (ean_13_of_upc, ean_13_of_upc, ean_13_of_upc, ean_13_of_upc),
                )
                assert await cur_13_to_12.fetchone() == (code_upc, upc_12)

                # 12-digit lookup finds the stored 13-digit EAN-13 row.
                cur_12_to_13 = await conn.execute(
                    _CANONICAL_BARCODE_LOOKUP_SQL,
                    (upc_12_of_ean, upc_12_of_ean, upc_12_of_ean, upc_12_of_ean),
                )
                assert await cur_12_to_13.fetchone() == (code_ean_only, ean_13_only)

                # Non-unique index allows distinct 12- and 13-digit OFF codes to coexist,
                # while ORDER BY (off_code = %s) DESC prefers an exact off_code match.
                await conn.execute(
                    _UPSERT_FOOD_LIBRARY_SQL,
                    _food_library_args(
                        off_code=ean_13_of_upc, barcode=ean_13_of_upc
                    ),
                )
                cur_exact = await conn.execute(
                    _CANONICAL_BARCODE_LOOKUP_SQL,
                    (ean_13_of_upc, ean_13_of_upc, ean_13_of_upc, ean_13_of_upc),
                )
                assert await cur_exact.fetchone() == (ean_13_of_upc, ean_13_of_upc)

            # Verify PostgreSQL's planner can satisfy the canonical lookup via the index.
            async with admin_conn.transaction():
                await admin_conn.execute("SET LOCAL enable_seqscan = off")
                plan_cur = await admin_conn.execute(
                    f"EXPLAIN (COSTS OFF) {_CANONICAL_BARCODE_LOOKUP_SQL}",
                    (ean_13_of_upc, ean_13_of_upc, ean_13_of_upc, ean_13_of_upc),
                )
                plan_text = "\n".join(row[0] for row in await plan_cur.fetchall())
                assert "food_library_canonical_barcode_idx" in plan_text
        finally:
            await admin_conn.execute(
                "DELETE FROM app.food_library WHERE off_code = ANY(%s)",
                (created_codes,),
            )
            await delete_auth_user(admin_conn, user_id)


# --- US-0040 Personal Food List (TASK-0311 / ADR-0005) -------------------------------------

_PERSONAL_FOODS_MIGRATION_PATH = (
    Path(__file__).resolve().parents[3]
    / "supabase"
    / "migrations"
    / "20261228000002_create_personal_food_list.sql"
)
_INSERT_PERSONAL_FOOD_SQL = (
    "INSERT INTO app.personal_foods (user_id, off_code, last_used_at) "
    "VALUES (%s, %s, %s)"
)
_SELECT_PERSONAL_FOODS_SQL = (
    "SELECT user_id, off_code, last_used_at FROM app.personal_foods "
    "ORDER BY last_used_at DESC, off_code ASC"
)


def _extract_personal_foods_backfill_sql() -> str:
    migration_sql = _PERSONAL_FOODS_MIGRATION_PATH.read_text(encoding="utf-8")
    marker = "INSERT INTO app.personal_foods"
    return migration_sql[migration_sql.index(marker) :].strip()


async def test_personal_foods_owner_rls_isolation_and_no_library_fk() -> None:
    """Each user reads/writes only their own rows; off_code needs no app.food_library row."""
    user_a = uuid4()
    user_b = uuid4()
    unlisted_code = f"off-unlisted-{uuid4().hex[:10]}"
    second_code = f"off-second-{uuid4().hex[:10]}"
    t_old = datetime(2026, 12, 10, 8, 0, tzinfo=UTC)
    t_mid = datetime(2026, 12, 12, 9, 30, tzinfo=UTC)
    t_new = datetime(2026, 12, 15, 18, 45, tzinfo=UTC)

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        col_cur = await admin_conn.execute(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_schema = 'app' AND table_name = 'personal_foods' "
            "ORDER BY ordinal_position"
        )
        assert [row[0] for row in await col_cur.fetchall()] == [
            "user_id",
            "off_code",
            "last_used_at",
        ]

        # Confirm single FK to auth.users (ON DELETE CASCADE) and NO FK to app.food_library.
        fk_cur = await admin_conn.execute(
            "SELECT rn.nspname, rc.relname, c.confdeltype "
            "FROM pg_catalog.pg_constraint c "
            "JOIN pg_catalog.pg_class t ON t.oid = c.conrelid "
            "JOIN pg_catalog.pg_namespace tn ON tn.oid = t.relnamespace "
            "JOIN pg_catalog.pg_class rc ON rc.oid = c.confrelid "
            "JOIN pg_catalog.pg_namespace rn ON rn.oid = rc.relnamespace "
            "WHERE tn.nspname = 'app' AND t.relname = 'personal_foods' "
            "AND c.contype = 'f'"
        )
        assert await fk_cur.fetchall() == [("auth", "users", "c")]

        idx_cur = await admin_conn.execute(
            "SELECT 1 FROM pg_catalog.pg_class c "
            "JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace "
            "WHERE n.nspname = 'app' AND c.relname = 'personal_foods_user_last_used_idx'"
        )
        assert await idx_cur.fetchone() == (1,)

        lib_cur = await admin_conn.execute(
            "SELECT count(*) FROM app.food_library WHERE off_code = ANY(%s)",
            ([unlisted_code, second_code],),
        )
        assert await lib_cur.fetchone() == (0,)

        await seed_auth_user(admin_conn, user_id=user_a)
        await seed_auth_user(admin_conn, user_id=user_b)
        try:
            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn:
                # User A inserts two codes without any matching app.food_library row,
                # updates one timestamp, and reads them ordered by last_used_at DESC.
                async with conn.transaction():
                    await _set_rls_context(conn, user_a)
                    await conn.execute(
                        _INSERT_PERSONAL_FOOD_SQL, (user_a, unlisted_code, t_old)
                    )
                    await conn.execute(
                        _INSERT_PERSONAL_FOOD_SQL, (user_a, second_code, t_mid)
                    )
                    cur_a = await conn.execute(_SELECT_PERSONAL_FOODS_SQL)
                    assert await cur_a.fetchall() == [
                        (user_a, second_code, t_mid),
                        (user_a, unlisted_code, t_old),
                    ]

                    updated_a = await conn.execute(
                        "UPDATE app.personal_foods SET last_used_at = %s "
                        "WHERE off_code = %s",
                        (t_new, unlisted_code),
                    )
                    assert updated_a.rowcount == 1
                    cur_a_after = await conn.execute(_SELECT_PERSONAL_FOODS_SQL)
                    assert await cur_a_after.fetchall() == [
                        (user_a, unlisted_code, t_new),
                        (user_a, second_code, t_mid),
                    ]

                # User B sees 0 of User A's rows, can store the same off_code under
                # User B's own user_id, and cannot read, insert, update, or delete User A's rows.
                async with conn.transaction():
                    await _set_rls_context(conn, user_b)
                    cur_b_empty = await conn.execute(_SELECT_PERSONAL_FOODS_SQL)
                    assert await cur_b_empty.fetchall() == []

                    await conn.execute(
                        _INSERT_PERSONAL_FOOD_SQL, (user_b, unlisted_code, t_old)
                    )
                    cur_b = await conn.execute(_SELECT_PERSONAL_FOODS_SQL)
                    assert await cur_b.fetchall() == [
                        (user_b, unlisted_code, t_old)
                    ]

                    with pytest.raises(
                        pg_errors.InsufficientPrivilege,
                        match="row-level security policy",
                    ):
                        async with conn.transaction():
                            await conn.execute(
                                _INSERT_PERSONAL_FOOD_SQL,
                                (user_a, f"forged-{uuid4().hex[:6]}", t_new),
                            )

                    tamper_update = await conn.execute(
                        "UPDATE app.personal_foods SET last_used_at = %s "
                        "WHERE user_id = %s",
                        (t_old, user_a),
                    )
                    assert tamper_update.rowcount == 0

                    with pytest.raises(
                        pg_errors.InsufficientPrivilege,
                        match="row-level security policy",
                    ):
                        async with conn.transaction():
                            await conn.execute(
                                "UPDATE app.personal_foods SET user_id = %s "
                                "WHERE user_id = %s",
                                (user_a, user_b),
                            )

                    tamper_delete = await conn.execute(
                        "DELETE FROM app.personal_foods WHERE user_id = %s",
                        (user_a,),
                    )
                    assert tamper_delete.rowcount == 0

                # User A's rows are untouched and User A can delete their own row.
                async with conn.transaction():
                    await _set_rls_context(conn, user_a)
                    cur_a_intact = await conn.execute(_SELECT_PERSONAL_FOODS_SQL)
                    assert await cur_a_intact.fetchall() == [
                        (user_a, unlisted_code, t_new),
                        (user_a, second_code, t_mid),
                    ]
                    deleted_a = await conn.execute(
                        "DELETE FROM app.personal_foods WHERE off_code = %s",
                        (second_code,),
                    )
                    assert deleted_a.rowcount == 1
                    cur_a_remaining = await conn.execute(_SELECT_PERSONAL_FOODS_SQL)
                    assert await cur_a_remaining.fetchall() == [
                        (user_a, unlisted_code, t_new)
                    ]
        finally:
            await delete_auth_user(admin_conn, user_b)
            await delete_auth_user(admin_conn, user_a)


async def test_personal_foods_privileges_and_fail_closed_roles() -> None:
    """authenticated without JWT claims, anon, and raw elumia_api all fail closed."""
    user_id = uuid4()
    off_code = f"off-pf-priv-{uuid4().hex[:8]}"
    used_at = datetime(2026, 12, 18, 12, 0, tzinfo=UTC)

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_id)
        try:
            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn:
                async with conn.transaction():
                    await _set_rls_context(conn, user_id)
                    await conn.execute(
                        _INSERT_PERSONAL_FOOD_SQL, (user_id, off_code, used_at)
                    )

                # authenticated without JWT claims (auth.uid() IS NULL) fails closed.
                async with conn.transaction():
                    await conn.execute(
                        "SELECT pg_catalog.set_config('request.jwt.claims', '', true), "
                        "pg_catalog.set_config('request.jwt.claim.sub', '', true)"
                    )
                    await conn.execute("SET LOCAL ROLE authenticated")
                    uid_cur = await conn.execute("SELECT auth.uid()")
                    assert await uid_cur.fetchone() == (None,)

                    select_cur = await conn.execute(_SELECT_PERSONAL_FOODS_SQL)
                    assert await select_cur.fetchall() == []

                    with pytest.raises(
                        pg_errors.InsufficientPrivilege,
                        match="row-level security policy",
                    ):
                        async with conn.transaction():
                            await conn.execute(
                                _INSERT_PERSONAL_FOOD_SQL,
                                (user_id, "forged-code", used_at),
                            )

                    updated = await conn.execute(
                        "UPDATE app.personal_foods SET last_used_at = now()"
                    )
                    assert updated.rowcount == 0
                    deleted = await conn.execute("DELETE FROM app.personal_foods")
                    assert deleted.rowcount == 0

                # Raw elumia_api (without SET LOCAL ROLE) fails closed on every operation.
                raw_statements: tuple[tuple[str, tuple[object, ...]], ...] = (
                    (_SELECT_PERSONAL_FOODS_SQL, ()),
                    (
                        _INSERT_PERSONAL_FOOD_SQL,
                        (user_id, "forged-raw", used_at),
                    ),
                    ("UPDATE app.personal_foods SET last_used_at = now()", ()),
                    ("DELETE FROM app.personal_foods", ()),
                )
                for sql, params in raw_statements:
                    with pytest.raises(pg_errors.InsufficientPrivilege):
                        await conn.execute(sql, params)

            # anon fails closed on every operation.
            async with admin_conn.transaction():
                await admin_conn.execute("SET LOCAL ROLE anon")
                for sql, params in raw_statements:
                    with pytest.raises(pg_errors.InsufficientPrivilege):
                        async with admin_conn.transaction():
                            await admin_conn.execute(sql, params)

            cur = await admin_conn.execute(
                "SELECT user_id, off_code, last_used_at FROM app.personal_foods "
                "WHERE user_id = %s",
                (user_id,),
            )
            assert await cur.fetchall() == [(user_id, off_code, used_at)]
        finally:
            await delete_auth_user(admin_conn, user_id)


async def test_personal_foods_off_code_check_constraint_boundaries() -> None:
    """1-char and 64-char trimmed off_code succeed; empty, untrimmed, and 65-char fail."""
    user_id = uuid4()
    code_1 = "7"
    code_64 = "k" * 64
    assert len(code_64) == 64

    invalid_codes = (
        "",
        " ",
        " 123",
        "123 ",
        " 123 ",
        "k" * 65,
    )

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_id)
        try:
            async with (
                await psycopg.AsyncConnection.connect(
                    get_local_database_url(), autocommit=True
                ) as conn,
                conn.transaction(),
            ):
                await _set_rls_context(conn, user_id)
                for valid_code in (code_1, code_64):
                    await conn.execute(
                        "INSERT INTO app.personal_foods (user_id, off_code) "
                        "VALUES (%s, %s)",
                        (user_id, valid_code),
                    )

                for invalid_code in invalid_codes:
                    with pytest.raises(pg_errors.CheckViolation) as exc_info:
                        async with conn.transaction():
                            await conn.execute(
                                "INSERT INTO app.personal_foods (user_id, off_code) "
                                "VALUES (%s, %s)",
                                (user_id, invalid_code),
                            )
                    assert (
                        exc_info.value.diag.constraint_name
                        == "personal_foods_off_code_check"
                    )

                cur = await conn.execute(
                    "SELECT off_code FROM app.personal_foods ORDER BY char_length(off_code)"
                )
                assert [row[0] for row in await cur.fetchall()] == [code_1, code_64]
        finally:
            await delete_auth_user(admin_conn, user_id)


async def test_personal_foods_cascades_on_account_deletion() -> None:
    """Deleting a user from auth.users cascades only that user's app.personal_foods rows."""
    deleted_user = uuid4()
    surviving_user = uuid4()
    shared_code = f"off-cascade-{uuid4().hex[:8]}"

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=deleted_user)
        await seed_auth_user(admin_conn, user_id=surviving_user)
        try:
            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn:
                for uid in (deleted_user, surviving_user):
                    async with conn.transaction():
                        await _set_rls_context(conn, uid)
                        await conn.execute(
                            "INSERT INTO app.personal_foods (user_id, off_code) "
                            "VALUES (%s, %s)",
                            (uid, shared_code),
                        )

            await delete_auth_user(admin_conn, deleted_user)

            counts_deleted = await _count_user_rows(
                admin_conn, ("app.personal_foods",), deleted_user
            )
            counts_surviving = await _count_user_rows(
                admin_conn, ("app.personal_foods",), surviving_user
            )
            assert counts_deleted == {"app.personal_foods": 0}
            assert counts_surviving == {"app.personal_foods": 1}
        finally:
            await delete_auth_user(admin_conn, surviving_user)
            await delete_auth_user(admin_conn, deleted_user)


async def test_personal_foods_migration_backfill_deduplicates_max_ts_and_leaves_library_empty() -> (
    None
):
    """Backfill SQL inserts 1 row per (user_id, btrim(off_code)) with MAX(ts) and 0 library rows."""
    user_a = uuid4()
    user_b = uuid4()
    code_meal_wins = f"off-meal-wins-{uuid4().hex[:8]}"
    code_diary_wins = f"off-diary-wins-{uuid4().hex[:8]}"
    code_meal_only = f"off-meal-only-{uuid4().hex[:8]}"
    t1 = datetime(2026, 12, 10, 8, 0, tzinfo=UTC)
    t2 = datetime(2026, 12, 12, 9, 30, tzinfo=UTC)
    t3 = datetime(2026, 12, 15, 18, 45, tzinfo=UTC)
    t4 = datetime(2026, 12, 20, 11, 15, tzinfo=UTC)
    backfill_sql = _extract_personal_foods_backfill_sql()

    insert_off_diary_sql = (
        "INSERT INTO app.nutrition_diary_entries "
        "(user_id, entry_date, meal_slot, source_type, off_code, food_name, "
        "calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g, quantity_g, "
        "created_at, updated_at) "
        "VALUES (%s, '2026-12-15', 'breakfast', 'open_food_facts', %s, 'OFF Diary Food', "
        "350, 12, 58, 6, 100, %s, %s)"
    )
    insert_off_meal_item_sql = (
        "INSERT INTO app.saved_meal_items "
        "(saved_meal_id, user_id, item_order, source_type, off_code, food_name, "
        "calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g, quantity_g, "
        "created_at) "
        "VALUES (%s, %s, %s, 'open_food_facts', %s, 'OFF Meal Food', "
        "350, 12, 58, 6, 80, %s)"
    )

    async with await psycopg.AsyncConnection.connect(
        get_local_admin_database_url(), autocommit=True
    ) as admin_conn:
        await seed_auth_user(admin_conn, user_id=user_a)
        await seed_auth_user(admin_conn, user_id=user_b)
        try:
            lib_before_cur = await admin_conn.execute(
                "SELECT count(*) FROM app.food_library"
            )
            assert await lib_before_cur.fetchone() == (0,)

            async with await psycopg.AsyncConnection.connect(
                get_local_database_url(), autocommit=True
            ) as conn:
                # User A: custom food + custom diary/meal rows (must be ignored) and
                # duplicate open_food_facts codes across diary (including padded off_code)
                # and saved meals with distinct timestamps.
                async with conn.transaction():
                    await _set_rls_context(conn, user_a)
                    ids_a = await _seed_nutrition_rows(conn, user_a)
                    await conn.execute(
                        insert_off_diary_sql,
                        (user_a, f"  {code_meal_wins}  ", t1, t1),
                    )
                    await conn.execute(
                        insert_off_diary_sql,
                        (user_a, code_meal_wins, t1, t2),
                    )
                    await conn.execute(
                        insert_off_meal_item_sql,
                        (ids_a["meal"], user_a, 1, code_meal_wins, t3),
                    )
                    await conn.execute(
                        insert_off_meal_item_sql,
                        (ids_a["meal"], user_a, 2, code_diary_wins, t1),
                    )
                    await conn.execute(
                        insert_off_diary_sql,
                        (user_a, code_diary_wins, t1, t4),
                    )
                    await conn.execute(
                        insert_off_meal_item_sql,
                        (ids_a["meal"], user_a, 3, f" {code_meal_only} ", t2),
                    )

                # User B: shares code_meal_wins with an earlier timestamp + custom rows.
                async with conn.transaction():
                    await _set_rls_context(conn, user_b)
                    await _seed_nutrition_rows(conn, user_b)
                    await conn.execute(
                        insert_off_diary_sql,
                        (user_b, code_meal_wins, t1, t1),
                    )

            pre_cur = await admin_conn.execute(
                "SELECT count(*) FROM app.personal_foods WHERE user_id = ANY(%s)",
                ([user_a, user_b],),
            )
            assert await pre_cur.fetchone() == (0,)

            # Execute the exact migration backfill SQL and verify deduplicated MAX(ts).
            await admin_conn.execute(backfill_sql)

            expected_rows = [
                (user_a, code_diary_wins, t4),
                (user_a, code_meal_wins, t3),
                (user_a, code_meal_only, t2),
                (user_b, code_meal_wins, t1),
            ]
            rows_cur = await admin_conn.execute(
                "SELECT user_id, off_code, last_used_at FROM app.personal_foods "
                "WHERE user_id = ANY(%s) "
                "ORDER BY user_id = %s DESC, last_used_at DESC, off_code ASC",
                ([user_a, user_b], user_a),
            )
            assert await rows_cur.fetchall() == expected_rows

            # Re-applying the migration backfill SQL is idempotent (ON CONFLICT DO NOTHING).
            second_run = await admin_conn.execute(backfill_sql)
            assert second_run.rowcount == 0
            rows_after_cur = await admin_conn.execute(
                "SELECT user_id, off_code, last_used_at FROM app.personal_foods "
                "WHERE user_id = ANY(%s) "
                "ORDER BY user_id = %s DESC, last_used_at DESC, off_code ASC",
                ([user_a, user_b], user_a),
            )
            assert await rows_after_cur.fetchall() == expected_rows

            # Zero rows were written to app.food_library.
            lib_after_cur = await admin_conn.execute(
                "SELECT count(*) FROM app.food_library"
            )
            assert await lib_after_cur.fetchone() == (0,)
        finally:
            await delete_auth_user(admin_conn, user_b)
            await delete_auth_user(admin_conn, user_a)


# --- US-0040 Food library list (TASK-0315 / ADR-0005) --------------------------------------

_LIBRARY_PATH = "/v1/nutrition/library"


def _used_at(day: int) -> datetime:
    return datetime(2026, 12, day, 12, 0, tzinfo=UTC)


async def _seed_personal_food(
    admin_conn: psycopg.AsyncConnection[Any],
    user_id: UUID,
    off_code: str,
    used_at: datetime,
) -> None:
    await admin_conn.execute(_INSERT_PERSONAL_FOOD_SQL, (user_id, off_code, used_at))


async def _seed_library_row(
    admin_conn: psycopg.AsyncConnection[Any],
    off_code: str,
    food_name: str,
    brand: str | None = None,
) -> None:
    await admin_conn.execute(
        "INSERT INTO app.food_library (off_code, barcode, food_name, brand, "
        "calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g, image_url) "
        "VALUES (%s, NULL, %s, %s, 370, 13, 60, 7, %s)",
        (off_code, food_name, brand, _VALID_OFF_IMAGE_URL),
    )


async def _seed_library_custom_food(
    admin_conn: psycopg.AsyncConnection[Any],
    user_id: UUID,
    name: str,
    used_at: datetime,
    brand: str | None = None,
) -> UUID:
    food_id = uuid4()
    await admin_conn.execute(
        "INSERT INTO app.custom_foods (id, user_id, name, brand, calories_kcal_100g, "
        "protein_g_100g, carbs_g_100g, fat_g_100g, updated_at) "
        "VALUES (%s, %s, %s, %s, 120, 10, 15, 2.5, %s)",
        (food_id, user_id, name, brand, used_at),
    )
    return food_id


async def _seed_diary_snapshot(
    admin_conn: psycopg.AsyncConnection[Any],
    user_id: UUID,
    off_code: str,
    food_name: str,
    used_at: datetime,
    brand: str | None = None,
) -> None:
    # created_at is deliberately the oldest: diary recency is updated_at.
    await admin_conn.execute(
        "INSERT INTO app.nutrition_diary_entries (user_id, entry_date, meal_slot, "
        "source_type, off_code, food_name, brand, calories_kcal_100g, "
        "protein_g_100g, carbs_g_100g, fat_g_100g, quantity_g, created_at, updated_at) "
        "VALUES (%s, '2026-12-15', 'lunch', 'open_food_facts', %s, %s, %s, "
        "200, 8, 20, 4, 100, %s, %s)",
        (user_id, off_code, food_name, brand, _used_at(1), used_at),
    )


async def _seed_meal_snapshot(
    admin_conn: psycopg.AsyncConnection[Any],
    user_id: UUID,
    off_code: str,
    food_name: str,
    used_at: datetime,
) -> None:
    meal_id = uuid4()
    await admin_conn.execute(_INSERT_SAVED_MEAL, (meal_id, user_id, f"M {meal_id}"))
    await admin_conn.execute(
        "INSERT INTO app.saved_meal_items (saved_meal_id, user_id, item_order, "
        "source_type, off_code, food_name, calories_kcal_100g, protein_g_100g, "
        "carbs_g_100g, fat_g_100g, quantity_g, created_at) "
        "VALUES (%s, %s, 0, 'open_food_facts', %s, %s, 300, 9, 30, 5, 100, %s)",
        (meal_id, user_id, off_code, food_name, used_at),
    )


async def _list_library(
    api: _TemplatesApi, user_index: int = 0, **params: Any
) -> dict[str, Any]:
    response = await api.client.get(
        _LIBRARY_PATH, headers=api.headers[user_index], params=params
    )
    assert response.status_code == 200, response.text
    return response.json()


def _names(page: dict[str, Any]) -> list[str]:
    return [item["food_name"] for item in page["items"]]


async def _delete_library_rows(
    admin_conn: psycopg.AsyncConnection[Any], codes: list[str]
) -> None:
    await admin_conn.execute(
        "DELETE FROM app.food_library WHERE off_code = ANY(%s)", (codes,)
    )


async def test_library_merges_both_sources_with_order_search_and_pages(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    admin_conn, user_id = api.admin_conn, api.users[0]
    tag = uuid4().hex[:10]
    code_a, code_b, code_c = (f"lib-{tag}-{letter}" for letter in "abc")

    try:
        await _seed_library_row(admin_conn, code_a, "Alpha 100% oats")
        await _seed_library_row(admin_conn, code_b, "Beta_bar", "Mill")
        await _seed_library_row(admin_conn, code_c, "Gamma milk", "Farm")
        # A snapshot never overrides a library row, not even its NULL brand.
        await _seed_diary_snapshot(
            admin_conn, user_id, code_a, "Stale name", _used_at(20), "Stale brand"
        )
        await _seed_personal_food(admin_conn, user_id, code_a, _used_at(14))
        await _seed_personal_food(admin_conn, user_id, code_c, _used_at(10))
        await _seed_personal_food(admin_conn, user_id, code_b, _used_at(10))
        newest = await _seed_library_custom_food(
            admin_conn, user_id, "Delta soup", _used_at(16), "Home"
        )
        await _seed_library_custom_food(
            admin_conn, user_id, "Epsilon 1000 oatsXbar", _used_at(12)
        )
        await _seed_library_custom_food(
            admin_conn, user_id, "Zeta tie", _used_at(10)
        )

        # Newest first; on a tie custom foods come first, then off_code ascending.
        ordered = [
            "Delta soup",
            "Alpha 100% oats",
            "Epsilon 1000 oatsXbar",
            "Zeta tie",
            "Beta_bar",
            "Gamma milk",
        ]
        everything = await _list_library(api)
        assert _names(everything) == ordered
        assert (everything["total"], everything["has_more"]) == (6, False)
        custom, library = everything["items"][:2]
        assert (custom["source_type"], custom["custom_food_id"]) == (
            "custom",
            str(newest),
        )
        assert (custom["off_code"], custom["image_url"]) == (None, None)
        assert custom["calories_kcal_100g"] == 120
        assert datetime.fromisoformat(custom["last_used_at"]) == _used_at(16)
        assert (library["source_type"], library["off_code"]) == (
            "open_food_facts",
            code_a,
        )
        assert (library["brand"], library["image_url"]) == (None, _VALID_OFF_IMAGE_URL)
        assert library["calories_kcal_100g"] == 370
        assert datetime.fromisoformat(library["last_used_at"]) == _used_at(14)

        # Search spans name and brand of both sources; % and _ are literals.
        for search, expected in (
            ("  oAtS ", ["Alpha 100% oats", "Epsilon 1000 oatsXbar"]),
            ("m", ["Delta soup", "Beta_bar", "Gamma milk"]),
            ("farm", ["Gamma milk"]),
            ("home", ["Delta soup"]),
            ("100%", ["Alpha 100% oats"]),
            ("%", ["Alpha 100% oats"]),
            ("_", ["Beta_bar"]),
            ("Stale", []),
        ):
            found = await _list_library(api, search=search)
            assert (_names(found), found["total"]) == (expected, len(expected)), search

        first = await _list_library(api, limit=4)
        assert (_names(first), first["total"], first["has_more"]) == (
            ordered[:4],
            6,
            True,
        )
        last = await _list_library(api, limit=4, offset=4)
        assert (_names(last), last["total"], last["has_more"]) == (
            ordered[4:],
            6,
            False,
        )
        one = await _list_library(api, limit=1, offset=5)
        assert (_names(one), one["has_more"]) == (ordered[5:], False)
        for offset in (6, 7, 2_147_483_647):
            past = await _list_library(api, offset=offset)
            assert (past["items"], past["total"], past["has_more"]) == ([], 6, False)
    finally:
        await _delete_library_rows(admin_conn, [code_a, code_b, code_c])


async def test_library_snapshot_fallback_latest_wins_and_omits_unknown_codes(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    admin_conn, user_id = api.admin_conn, api.users[0]
    diary_wins, meal_wins, unknown = "snap-diary", "snap-meal", "snap-none"

    await _seed_personal_food(admin_conn, user_id, diary_wins, _used_at(18))
    await _seed_personal_food(admin_conn, user_id, meal_wins, _used_at(17))
    await _seed_personal_food(admin_conn, user_id, unknown, _used_at(19))

    await _seed_meal_snapshot(
        admin_conn, user_id, diary_wins, "Old meal", _used_at(10)
    )
    await _seed_diary_snapshot(
        admin_conn, user_id, diary_wins, "Older diary", _used_at(9)
    )
    await _seed_diary_snapshot(
        admin_conn, user_id, f"  {diary_wins}  ", "New diary", _used_at(11), "Oaty"
    )
    await _seed_diary_snapshot(
        admin_conn, user_id, meal_wins, "Old diary", _used_at(12)
    )
    await _seed_meal_snapshot(
        admin_conn, user_id, f" {meal_wins} ", "New meal", _used_at(13)
    )

    page = await _list_library(api)
    assert (_names(page), page["total"], page["has_more"]) == (
        ["New diary", "New meal"],
        2,
        False,
    )
    from_diary, from_meal = page["items"]
    assert from_diary == {
        "source_type": "open_food_facts",
        "custom_food_id": None,
        "off_code": diary_wins,
        "food_name": "New diary",
        "brand": "Oaty",
        "barcode": None,
        "calories_kcal_100g": 200.0,
        "protein_g_100g": 8.0,
        "carbs_g_100g": 20.0,
        "fat_g_100g": 4.0,
        "image_url": None,
        "last_used_at": from_diary["last_used_at"],
    }
    assert datetime.fromisoformat(from_diary["last_used_at"]) == _used_at(18)
    assert (from_meal["calories_kcal_100g"], from_meal["image_url"]) == (300, None)

    assert _names(await _list_library(api, search="oaty")) == ["New diary"]
    assert (await _list_library(api, search="Old"))["total"] == 0


async def test_library_is_empty_and_isolated_between_users(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    admin_conn = api.admin_conn
    user_a, user_b = api.users
    shared = f"lib-shared-{uuid4().hex[:10]}"
    private = "snap-private"
    empty = {"items": [], "total": 0, "limit": 50, "offset": 0, "has_more": False}

    assert await _list_library(api) == empty

    try:
        await _seed_library_row(admin_conn, shared, "Shared oats")
        await _seed_personal_food(admin_conn, user_a, shared, _used_at(10))
        await _seed_personal_food(admin_conn, user_a, private, _used_at(11))
        await _seed_diary_snapshot(
            admin_conn, user_a, private, "Private snack", _used_at(11)
        )
        await _seed_library_custom_food(admin_conn, user_a, "Private soup", _used_at(9))

        # Neither the shared library nor another user's rows fill B's list.
        assert await _list_library(api, 1) == empty

        # B's own code without a library row never borrows A's snapshot.
        await _seed_personal_food(admin_conn, user_b, private, _used_at(12))
        assert await _list_library(api, 1) == empty

        await _seed_personal_food(admin_conn, user_b, shared, _used_at(12))
        assert _names(await _list_library(api, 1)) == ["Shared oats"]
        assert _names(await _list_library(api)) == [
            "Private snack",
            "Shared oats",
            "Private soup",
        ]
    finally:
        await _delete_library_rows(admin_conn, [shared])


async def test_library_removal_keeps_library_history_and_others_until_logged_again(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    admin_conn = api.admin_conn
    headers_a, headers_b = api.headers
    # Not digit-only, so logging it never schedules an Open Food Facts download.
    code = f"lib-remove-{uuid4().hex[:10]}"
    path = f"{_LIBRARY_PATH}/{code}"
    diary_body = _off_diary_body()
    diary_body["item"]["off_code"] = code

    async def kept_rows() -> list[list[tuple[Any, ...]]]:
        rows = []
        for table in ("food_library", "nutrition_diary_entries", "saved_meal_items"):
            cur = await admin_conn.execute(
                f"SELECT * FROM app.{table} WHERE off_code = %s ORDER BY 1", (code,)
            )
            rows.append(await cur.fetchall())
        return rows

    try:
        await _seed_library_row(admin_conn, code, "Removable oats")
        for headers in api.headers:
            logged = await api.client.post(
                "/v1/nutrition/diary/entries", headers=headers, json=diary_body
            )
            assert logged.status_code == 201, logged.text
        meal = await api.client.post(
            "/v1/nutrition/saved-meals",
            headers=headers_a,
            json={"name": "Keeps the food", "items": [diary_body["item"]]},
        )
        assert meal.status_code == 201, meal.text
        before = await kept_rows()
        assert [len(rows) for rows in before] == [1, 2, 1]
        list_b = await _list_library(api, 1)
        assert _names(list_b) == ["Removable oats"]

        removed = await api.client.delete(path, headers=headers_a)
        assert removed.status_code == 204, removed.text
        assert (await _list_library(api))["total"] == 0
        assert await kept_rows() == before
        assert await _list_library(api, 1) == list_b

        # Now only the other user lists the code: a 404 that leaves their list alone.
        again = await api.client.delete(path, headers=headers_a)
        assert again.status_code == 404
        assert await _list_library(api, 1) == list_b

        relogged = await api.client.post(
            "/v1/nutrition/diary/entries", headers=headers_a, json=diary_body
        )
        assert relogged.status_code == 201, relogged.text
        assert _names(await _list_library(api)) == ["Removable oats"]
        assert (await api.client.delete(path, headers=headers_b)).status_code == 204
        assert _names(await _list_library(api)) == ["Removable oats"]
    finally:
        await _delete_library_rows(admin_conn, [code])


async def test_diary_entries_read_photos_from_the_library(
    templates_api: _TemplatesApi,  # noqa: F811
) -> None:
    api = templates_api
    admin_conn, headers = api.admin_conn, api.headers[0]
    # Not digit-only, so logging them never schedules an Open Food Facts download.
    tag = uuid4().hex[:10]
    with_photo, no_photo, no_row = (f"photo-{tag}-{letter}" for letter in "abc")
    food_id = await _seed_library_custom_food(
        admin_conn, api.users[0], "Home soup", _used_at(1)
    )
    custom_body = _off_diary_body()
    custom_body["item"] = {
        "source_type": "custom",
        "custom_food_id": str(food_id),
        "quantity_g": 100,
    }

    try:
        await _seed_library_row(admin_conn, with_photo, "Library name")
        await _seed_library_row(admin_conn, no_photo, "Library name")
        await admin_conn.execute(
            "UPDATE app.food_library SET image_url = NULL WHERE off_code = %s",
            (no_photo,),
        )
        entries: dict[str, dict[str, Any]] = {}
        for code, expected in (
            (with_photo, _VALID_OFF_IMAGE_URL),
            (no_photo, None),
            (no_row, None),
            (None, None),
        ):
            body = custom_body
            if code is not None:
                body = _off_diary_body()
                body["item"]["off_code"] = code
            created = await api.client.post(
                "/v1/nutrition/diary/entries", headers=headers, json=body
            )
            assert created.status_code == 201, created.text
            entry = created.json()
            assert (entry["off_code"], entry["image_url"]) == (code, expected)
            if code is not None:
                assert entry["food_name"] == body["item"]["snapshot"]["food_name"]

            updated = await api.client.put(
                f"/v1/nutrition/diary/entries/{entry['id']}",
                headers=headers,
                json={"meal_slot": "snacks"},
            )
            assert updated.status_code == 200, updated.text
            assert updated.json() == {
                **entry,
                "meal_slot": "snacks",
                "updated_at": updated.json()["updated_at"],
            }
            entries[entry["id"]] = updated.json()

        day = await api.client.get(
            "/v1/nutrition/diary", headers=headers, params={"date": _NUTRITION_DATE}
        )
        assert day.status_code == 200, day.text
        listed = [e for slot in day.json()["slots"] for e in slot["entries"]]
        assert {e["id"]: e for e in listed} == entries
        assert len(listed) == 4

        # Applying a Saved Meal returns the same day shape.
        meal_item = _off_diary_body()["item"]
        meal_item["off_code"] = with_photo
        meal = await api.client.post(
            "/v1/nutrition/saved-meals",
            headers=headers,
            json={"name": "Photo meal", "items": [meal_item]},
        )
        assert meal.status_code == 201, meal.text
        applied = await api.client.post(
            f"/v1/nutrition/saved-meals/{meal.json()['id']}/apply",
            headers=headers,
            json={"entry_date": _NUTRITION_DATE, "meal_slot": "dinner"},
        )
        assert applied.status_code == 201, applied.text
        dinner = applied.json()["slots"][2]["entries"]
        assert [e["image_url"] for e in dinner] == [_VALID_OFF_IMAGE_URL]
    finally:
        await _delete_library_rows(admin_conn, [with_photo, no_photo, no_row])
