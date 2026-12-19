-- US-0020 (TASK-0091):
-- Creates the Nutrition Core tables app.nutrition_targets, app.custom_foods, and
-- app.nutrition_diary_entries in the PostgREST-isolated `app` schema, with
-- per 100g snapshot CHECK constraints, a canonical 12 <-> 13 digit barcode
-- unique index, a composite owner FK from diary entries to custom foods, and
-- updated_at triggers. Least-privilege `authenticated` grants and ENABLE + FORCE
-- ROW LEVEL SECURITY owner-only policies. Zero rows are seeded. Passwordless.
--
-- Rollback (permanently deletes nutrition data only):
-- DROP TABLE app.nutrition_diary_entries, app.custom_foods, app.nutrition_targets;

-- Lazy 1:1 row per user: unconfigured users simply have zero rows.
CREATE TABLE app.nutrition_targets (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    calories_kcal INTEGER NOT NULL,
    protein_g NUMERIC(6, 1) NOT NULL,
    carbs_g NUMERIC(6, 1) NOT NULL,
    fat_g NUMERIC(6, 1) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT nutrition_targets_calories_check CHECK (
        calories_kcal BETWEEN 500 AND 15000
    ),
    CONSTRAINT nutrition_targets_protein_check CHECK (
        protein_g >= 0 AND protein_g <= 2000
    ),
    CONSTRAINT nutrition_targets_carbs_check CHECK (
        carbs_g >= 0 AND carbs_g <= 2000
    ),
    CONSTRAINT nutrition_targets_fat_check CHECK (
        fat_g >= 0 AND fat_g <= 2000
    )
);

CREATE TRIGGER set_app_nutrition_targets_updated_at
    BEFORE UPDATE ON app.nutrition_targets
    FOR EACH ROW
    EXECUTE FUNCTION app.set_updated_at();

-- Private per-user food definitions.
CREATE TABLE app.custom_foods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    brand TEXT,
    barcode TEXT,
    calories_kcal_100g NUMERIC(6, 2) NOT NULL,
    protein_g_100g NUMERIC(5, 2) NOT NULL,
    carbs_g_100g NUMERIC(5, 2) NOT NULL,
    fat_g_100g NUMERIC(5, 2) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT custom_foods_id_user_uq UNIQUE (id, user_id),
    CONSTRAINT custom_foods_name_length_check CHECK (
        char_length(btrim(name)) BETWEEN 1 AND 120
    ),
    CONSTRAINT custom_foods_brand_length_check CHECK (
        brand IS NULL OR char_length(btrim(brand)) BETWEEN 1 AND 80
    ),
    CONSTRAINT custom_foods_barcode_format_check CHECK (
        barcode IS NULL OR barcode ~ '^([0-9]{8}|[0-9]{12,14})$'
    ),
    CONSTRAINT custom_foods_calories_100g_check CHECK (
        calories_kcal_100g >= 0 AND calories_kcal_100g <= 1200
    ),
    CONSTRAINT custom_foods_protein_100g_check CHECK (
        protein_g_100g >= 0 AND protein_g_100g <= 100
    ),
    CONSTRAINT custom_foods_carbs_100g_check CHECK (
        carbs_g_100g >= 0 AND carbs_g_100g <= 100
    ),
    CONSTRAINT custom_foods_fat_100g_check CHECK (
        fat_g_100g >= 0 AND fat_g_100g <= 100
    )
);

-- Prevents duplicate custom food names (case-insensitive, trimmed) per user when
-- brand is equal/absent. Its leading user_id column also covers the user FK.
CREATE UNIQUE INDEX custom_foods_user_name_brand_uq
    ON app.custom_foods (
        user_id,
        lower(btrim(name)),
        COALESCE(lower(btrim(brand)), '')
    );

-- Normalizes 12-digit UPC-A ('012345678905') to 13-digit EAN-13 ('0012345678905') so
-- iOS AVFoundation and Android/Web cannot create ambiguous duplicate barcodes and barcode
-- lookups use a single O(log N) index scan.
CREATE UNIQUE INDEX custom_foods_user_canonical_barcode_uq
    ON app.custom_foods (
        user_id,
        (CASE WHEN char_length(barcode) = 12 THEN '0' || barcode ELSE barcode END)
    )
    WHERE barcode IS NOT NULL;

CREATE TRIGGER set_app_custom_foods_updated_at
    BEFORE UPDATE ON app.custom_foods
    FOR EACH ROW
    EXECUTE FUNCTION app.set_updated_at();

-- Daily logged food items with inline per 100g snapshots.
CREATE TABLE app.nutrition_diary_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    entry_date DATE NOT NULL,
    meal_slot TEXT NOT NULL,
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
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- Foreign key checks bypass RLS, so the composite key is what rejects another
    -- user's custom food. SET NULL must list custom_food_id: user_id is NOT NULL.
    CONSTRAINT nutrition_diary_entries_custom_food_owner_fk
        FOREIGN KEY (custom_food_id, user_id)
        REFERENCES app.custom_foods (id, user_id)
        ON DELETE SET NULL (custom_food_id),
    CONSTRAINT nutrition_diary_entries_date_bounds_check CHECK (
        entry_date BETWEEN DATE '2000-01-01' AND DATE '2100-12-31'
    ),
    CONSTRAINT nutrition_diary_entries_meal_slot_check CHECK (
        meal_slot IN ('breakfast', 'lunch', 'dinner', 'snacks')
    ),
    -- 'custom' deliberately allows custom_food_id IS NULL: deleting the custom
    -- food sets it to NULL, and requiring it here would make that delete fail.
    CONSTRAINT nutrition_diary_entries_source_provenance_check CHECK (
        (source_type = 'open_food_facts'
            AND custom_food_id IS NULL
            AND off_code IS NOT NULL
            AND char_length(btrim(off_code)) BETWEEN 1 AND 64)
        OR (source_type = 'custom' AND off_code IS NULL)
    ),
    CONSTRAINT nutrition_diary_entries_food_name_check CHECK (
        char_length(btrim(food_name)) BETWEEN 1 AND 120
    ),
    CONSTRAINT nutrition_diary_entries_brand_check CHECK (
        brand IS NULL OR char_length(btrim(brand)) BETWEEN 1 AND 80
    ),
    CONSTRAINT nutrition_diary_entries_barcode_check CHECK (
        barcode IS NULL OR barcode ~ '^([0-9]{8}|[0-9]{12,14})$'
    ),
    CONSTRAINT nutrition_diary_entries_calories_100g_check CHECK (
        calories_kcal_100g >= 0 AND calories_kcal_100g <= 1200
    ),
    CONSTRAINT nutrition_diary_entries_protein_100g_check CHECK (
        protein_g_100g >= 0 AND protein_g_100g <= 100
    ),
    CONSTRAINT nutrition_diary_entries_carbs_100g_check CHECK (
        carbs_g_100g >= 0 AND carbs_g_100g <= 100
    ),
    CONSTRAINT nutrition_diary_entries_fat_100g_check CHECK (
        fat_g_100g >= 0 AND fat_g_100g <= 100
    ),
    CONSTRAINT nutrition_diary_entries_quantity_g_check CHECK (
        quantity_g >= 0.1 AND quantity_g <= 5000
    )
);

-- Leading user_id column also covers the user FK and the RLS owner column.
CREATE INDEX nutrition_diary_entries_user_date_order_idx
    ON app.nutrition_diary_entries (user_id, entry_date, created_at ASC, id ASC);

CREATE INDEX nutrition_diary_entries_custom_food_idx
    ON app.nutrition_diary_entries (custom_food_id, user_id)
    WHERE custom_food_id IS NOT NULL;

CREATE TRIGGER set_app_nutrition_diary_entries_updated_at
    BEFORE UPDATE ON app.nutrition_diary_entries
    FOR EACH ROW
    EXECUTE FUNCTION app.set_updated_at();

REVOKE ALL ON TABLE app.nutrition_targets FROM PUBLIC, anon, authenticated, elumia_api;
REVOKE ALL ON TABLE app.custom_foods FROM PUBLIC, anon, authenticated, elumia_api;
REVOKE ALL ON TABLE app.nutrition_diary_entries FROM PUBLIC, anon, authenticated, elumia_api;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE app.nutrition_targets TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE app.custom_foods TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE app.nutrition_diary_entries TO authenticated;

ALTER TABLE app.nutrition_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.nutrition_targets FORCE ROW LEVEL SECURITY;

ALTER TABLE app.custom_foods ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.custom_foods FORCE ROW LEVEL SECURITY;

ALTER TABLE app.nutrition_diary_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.nutrition_diary_entries FORCE ROW LEVEL SECURITY;

CREATE POLICY nutrition_targets_select_own
    ON app.nutrition_targets
    FOR SELECT
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY nutrition_targets_insert_own
    ON app.nutrition_targets
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY nutrition_targets_update_own
    ON app.nutrition_targets
    FOR UPDATE
    TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY nutrition_targets_delete_own
    ON app.nutrition_targets
    FOR DELETE
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY custom_foods_select_own
    ON app.custom_foods
    FOR SELECT
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY custom_foods_insert_own
    ON app.custom_foods
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY custom_foods_update_own
    ON app.custom_foods
    FOR UPDATE
    TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY custom_foods_delete_own
    ON app.custom_foods
    FOR DELETE
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY nutrition_diary_entries_select_own
    ON app.nutrition_diary_entries
    FOR SELECT
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY nutrition_diary_entries_insert_own
    ON app.nutrition_diary_entries
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY nutrition_diary_entries_update_own
    ON app.nutrition_diary_entries
    FOR UPDATE
    TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY nutrition_diary_entries_delete_own
    ON app.nutrition_diary_entries
    FOR DELETE
    TO authenticated
    USING (user_id = (SELECT auth.uid()));
