import asyncio
from collections.abc import Callable
from decimal import Decimal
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
