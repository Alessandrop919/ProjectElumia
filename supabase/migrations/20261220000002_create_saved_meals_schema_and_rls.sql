-- US-0020 (TASK-0092):
-- Creates the Saved Meals tables app.saved_meals and app.saved_meal_items in the
-- PostgREST-isolated `app` schema, with inline per 100g item snapshots, composite
-- owner FKs to app.saved_meals (ON DELETE CASCADE) and app.custom_foods
-- (ON DELETE SET NULL (custom_food_id)), item_order 0..29 uniqueness, and an
-- updated_at trigger on saved meals. Least-privilege `authenticated` grants and
-- ENABLE + FORCE ROW LEVEL SECURITY owner-only policies. Zero rows are seeded.
-- Passwordless.
--
-- Rollback (permanently deletes saved meals data only):
-- DROP TABLE app.saved_meal_items, app.saved_meals;

-- Private reusable meal templates.
CREATE TABLE app.saved_meals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT saved_meals_id_user_uq UNIQUE (id, user_id),
    CONSTRAINT saved_meals_name_length_check CHECK (
        char_length(btrim(name)) BETWEEN 1 AND 80
    )
);

-- Prevents duplicate saved meal names (case-insensitive, trimmed) per user. Its
-- leading user_id column also covers the user FK and the RLS owner column.
CREATE UNIQUE INDEX saved_meals_user_name_uq
    ON app.saved_meals (user_id, lower(btrim(name)));

CREATE TRIGGER set_app_saved_meals_updated_at
    BEFORE UPDATE ON app.saved_meals
    FOR EACH ROW
    EXECUTE FUNCTION app.set_updated_at();

-- Ordered saved meal items with inline per 100g snapshots. Edits replace items
-- atomically via DELETE + INSERT, so there is no updated_at column.
CREATE TABLE app.saved_meal_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    saved_meal_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    item_order INTEGER NOT NULL,
    source_type TEXT NOT NULL,
    custom_food_id UUID,
    off_code TEXT,
    food_name TEXT NOT NULL,
    brand TEXT,
    barcode TEXT,
    calories_kcal_100g NUMERIC(6, 2) NOT NULL,
    protein_g_100g NUMERIC(5, 2) NOT NULL,
    carbs_g_100g NUMERIC(5, 2) NOT NULL,
    fat_g_100g NUMERIC(5, 2) NOT NULL,
    quantity_g NUMERIC(7, 2) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- Foreign key checks bypass RLS, so the composite keys are what reject another
    -- user's saved meal or custom food. SET NULL must list custom_food_id: user_id
    -- is NOT NULL.
    CONSTRAINT saved_meal_items_meal_owner_fk
        FOREIGN KEY (saved_meal_id, user_id)
        REFERENCES app.saved_meals (id, user_id)
        ON DELETE CASCADE,
    CONSTRAINT saved_meal_items_custom_food_owner_fk
        FOREIGN KEY (custom_food_id, user_id)
        REFERENCES app.custom_foods (id, user_id)
        ON DELETE SET NULL (custom_food_id),
    -- Its leading saved_meal_id column also covers the saved meal FK lookups.
    CONSTRAINT saved_meal_items_position_uq
        UNIQUE (saved_meal_id, item_order),
    CONSTRAINT saved_meal_items_order_check CHECK (
        item_order BETWEEN 0 AND 29
    ),
    -- 'custom' deliberately allows custom_food_id IS NULL: deleting the custom
    -- food sets it to NULL, and requiring it here would make that delete fail.
    CONSTRAINT saved_meal_items_source_provenance_check CHECK (
        (source_type = 'open_food_facts'
            AND custom_food_id IS NULL
            AND off_code IS NOT NULL
            AND char_length(btrim(off_code)) BETWEEN 1 AND 64)
        OR (source_type = 'custom' AND off_code IS NULL)
    ),
    CONSTRAINT saved_meal_items_food_name_check CHECK (
        char_length(btrim(food_name)) BETWEEN 1 AND 120
    ),
    CONSTRAINT saved_meal_items_brand_check CHECK (
        brand IS NULL OR char_length(btrim(brand)) BETWEEN 1 AND 80
    ),
    CONSTRAINT saved_meal_items_barcode_check CHECK (
        barcode IS NULL OR barcode ~ '^([0-9]{8}|[0-9]{12,14})$'
    ),
    CONSTRAINT saved_meal_items_calories_100g_check CHECK (
        calories_kcal_100g >= 0 AND calories_kcal_100g <= 1200
    ),
    CONSTRAINT saved_meal_items_protein_100g_check CHECK (
        protein_g_100g >= 0 AND protein_g_100g <= 100
    ),
    CONSTRAINT saved_meal_items_carbs_100g_check CHECK (
        carbs_g_100g >= 0 AND carbs_g_100g <= 100
    ),
    CONSTRAINT saved_meal_items_fat_100g_check CHECK (
        fat_g_100g >= 0 AND fat_g_100g <= 100
    ),
    CONSTRAINT saved_meal_items_quantity_g_check CHECK (
        quantity_g >= 0.1 AND quantity_g <= 5000
    )
);

-- Covers the user FK and the RLS owner column.
CREATE INDEX saved_meal_items_user_id_idx
    ON app.saved_meal_items (user_id);

CREATE INDEX saved_meal_items_custom_food_idx
    ON app.saved_meal_items (custom_food_id, user_id)
    WHERE custom_food_id IS NOT NULL;

REVOKE ALL ON TABLE app.saved_meals FROM PUBLIC, anon, authenticated, elumia_api;
REVOKE ALL ON TABLE app.saved_meal_items FROM PUBLIC, anon, authenticated, elumia_api;

-- UPDATE on saved_meal_items lets ON DELETE SET NULL (custom_food_id) succeed under
-- FORCE ROW LEVEL SECURITY when a user deletes a referenced custom food.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE app.saved_meals TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE app.saved_meal_items TO authenticated;

ALTER TABLE app.saved_meals ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.saved_meals FORCE ROW LEVEL SECURITY;

ALTER TABLE app.saved_meal_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.saved_meal_items FORCE ROW LEVEL SECURITY;

CREATE POLICY saved_meals_select_own
    ON app.saved_meals
    FOR SELECT
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY saved_meals_insert_own
    ON app.saved_meals
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY saved_meals_update_own
    ON app.saved_meals
    FOR UPDATE
    TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY saved_meals_delete_own
    ON app.saved_meals
    FOR DELETE
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY saved_meal_items_select_own
    ON app.saved_meal_items
    FOR SELECT
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY saved_meal_items_insert_own
    ON app.saved_meal_items
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY saved_meal_items_update_own
    ON app.saved_meal_items
    FOR UPDATE
    TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY saved_meal_items_delete_own
    ON app.saved_meal_items
    FOR DELETE
    TO authenticated
    USING (user_id = (SELECT auth.uid()));
