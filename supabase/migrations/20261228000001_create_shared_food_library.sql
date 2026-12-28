-- US-0040 (TASK-0310 / ADR-0005):
-- Creates the shared Open Food Facts catalog table app.food_library in the
-- PostgREST-isolated `app` schema with per-100g nutrient CHECK constraints,
-- Open Food Facts image host allowlist CHECK constraint, canonical 12 <-> 13
-- digit barcode index, read-only `authenticated` RLS policy requiring a non-null
-- JWT subject, and the narrow SECURITY DEFINER write function
-- app.upsert_food_library (SET search_path = ''). Zero rows are seeded.
-- Passwordless.
--
-- Rollback (permanently deletes cached shared food library rows only):
-- DROP FUNCTION IF EXISTS app.upsert_food_library(
--     TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT
-- );
-- DROP TABLE IF EXISTS app.food_library;

CREATE TABLE app.food_library (
    off_code TEXT PRIMARY KEY,
    barcode TEXT,
    food_name TEXT NOT NULL,
    brand TEXT,
    calories_kcal_100g NUMERIC(6, 2) NOT NULL,
    protein_g_100g NUMERIC(5, 2) NOT NULL,
    carbs_g_100g NUMERIC(5, 2) NOT NULL,
    fat_g_100g NUMERIC(5, 2) NOT NULL,
    image_url TEXT,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT food_library_off_code_check CHECK (
        off_code = btrim(off_code)
        AND char_length(off_code) BETWEEN 1 AND 64
    ),
    CONSTRAINT food_library_barcode_check CHECK (
        barcode IS NULL OR barcode ~ '^([0-9]{8}|[0-9]{12,14})$'
    ),
    CONSTRAINT food_library_food_name_check CHECK (
        char_length(btrim(food_name)) BETWEEN 1 AND 120
    ),
    CONSTRAINT food_library_brand_check CHECK (
        brand IS NULL OR char_length(btrim(brand)) BETWEEN 1 AND 80
    ),
    CONSTRAINT food_library_calories_100g_check CHECK (
        calories_kcal_100g >= 0 AND calories_kcal_100g <= 1200
    ),
    CONSTRAINT food_library_protein_100g_check CHECK (
        protein_g_100g >= 0 AND protein_g_100g <= 100
    ),
    CONSTRAINT food_library_carbs_100g_check CHECK (
        carbs_g_100g >= 0 AND carbs_g_100g <= 100
    ),
    CONSTRAINT food_library_fat_100g_check CHECK (
        fat_g_100g >= 0 AND fat_g_100g <= 100
    ),
    CONSTRAINT food_library_image_url_check CHECK (
        image_url IS NULL
        OR (
            char_length(image_url) <= 500
            AND image_url ~ '^https://images\.openfoodfacts\.org/[A-Za-z0-9/._~%!$&''()*+,;=:@-]+$'
        )
    )
);

-- Non-unique canonical 12 <-> 13 GTIN index: matches UPC-A ('012345678905') and
-- iOS EAN-13 ('0012345678905') in O(log N) without failing if Open Food Facts hosts
-- distinct 12- and 13-digit product codes.
CREATE INDEX food_library_canonical_barcode_idx
    ON app.food_library (
        (CASE WHEN char_length(barcode) = 12 THEN '0' || barcode ELSE barcode END)
    )
    WHERE barcode IS NOT NULL;

REVOKE ALL ON TABLE app.food_library FROM PUBLIC, anon, authenticated, elumia_api;
GRANT SELECT ON TABLE app.food_library TO authenticated;

ALTER TABLE app.food_library ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.food_library FORCE ROW LEVEL SECURITY;

CREATE POLICY food_library_select_authenticated
    ON app.food_library
    FOR SELECT
    TO authenticated
    USING ((SELECT auth.uid()) IS NOT NULL);

CREATE OR REPLACE FUNCTION app.upsert_food_library(
    p_off_code TEXT,
    p_barcode TEXT,
    p_food_name TEXT,
    p_brand TEXT,
    p_calories_kcal_100g NUMERIC(6, 2),
    p_protein_g_100g NUMERIC(5, 2),
    p_carbs_g_100g NUMERIC(5, 2),
    p_fat_g_100g NUMERIC(5, 2),
    p_image_url TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF (SELECT auth.uid()) IS NULL THEN
        RAISE EXCEPTION 'authenticated JWT subject required'
            USING ERRCODE = '42501';
    END IF;

    INSERT INTO app.food_library (
        off_code, barcode, food_name, brand,
        calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g,
        image_url, fetched_at
    )
    VALUES (
        p_off_code, p_barcode, p_food_name, p_brand,
        p_calories_kcal_100g, p_protein_g_100g, p_carbs_g_100g, p_fat_g_100g,
        p_image_url, pg_catalog.now()
    )
    ON CONFLICT (off_code) DO UPDATE
    SET
        barcode = EXCLUDED.barcode,
        food_name = EXCLUDED.food_name,
        brand = EXCLUDED.brand,
        calories_kcal_100g = EXCLUDED.calories_kcal_100g,
        protein_g_100g = EXCLUDED.protein_g_100g,
        carbs_g_100g = EXCLUDED.carbs_g_100g,
        fat_g_100g = EXCLUDED.fat_g_100g,
        image_url = EXCLUDED.image_url,
        fetched_at = pg_catalog.now();
END;
$$;

REVOKE ALL ON FUNCTION app.upsert_food_library(
    TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT
) FROM PUBLIC, anon, authenticated, elumia_api;

GRANT EXECUTE ON FUNCTION app.upsert_food_library(
    TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT
) TO authenticated;
