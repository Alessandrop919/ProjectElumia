-- US-0040 (TASK-0311 / ADR-0005):
-- Creates the private per-user Open Food Facts food list table
-- app.personal_foods in the PostgREST-isolated `app` schema, keyed by
-- (user_id, off_code) with ON DELETE CASCADE from auth.users(id), no foreign
-- key to app.food_library, trimmed off_code 1..64 CHECK constraint, index
-- personal_foods_user_last_used_idx, least-privilege `authenticated` grants,
-- and ENABLE + FORCE ROW LEVEL SECURITY owner-only policies. Backfills one row
-- per (user_id, btrim(off_code)) across existing open_food_facts rows in
-- app.nutrition_diary_entries (updated_at) and app.saved_meal_items
-- (created_at) using MAX(ts) as last_used_at, copying zero nutrition values and
-- writing nothing to app.food_library. Passwordless.
--
-- Rollback (permanently deletes personal food list rows only):
-- DROP TABLE IF EXISTS app.personal_foods;

CREATE TABLE app.personal_foods (
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    off_code TEXT NOT NULL,
    last_used_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT personal_foods_pkey PRIMARY KEY (user_id, off_code),
    CONSTRAINT personal_foods_off_code_check CHECK (
        off_code = btrim(off_code)
        AND char_length(off_code) BETWEEN 1 AND 64
    )
);

CREATE INDEX personal_foods_user_last_used_idx
    ON app.personal_foods (user_id, last_used_at DESC, off_code ASC);

REVOKE ALL ON TABLE app.personal_foods FROM PUBLIC, anon, authenticated, elumia_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE app.personal_foods TO authenticated;

ALTER TABLE app.personal_foods ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.personal_foods FORCE ROW LEVEL SECURITY;

CREATE POLICY personal_foods_select_own
    ON app.personal_foods
    FOR SELECT
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY personal_foods_insert_own
    ON app.personal_foods
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY personal_foods_update_own
    ON app.personal_foods
    FOR UPDATE
    TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY personal_foods_delete_own
    ON app.personal_foods
    FOR DELETE
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

INSERT INTO app.personal_foods (user_id, off_code, last_used_at)
SELECT
    used.user_id,
    used.trimmed_off_code,
    MAX(used.used_at) AS last_used_at
FROM (
    SELECT
        user_id,
        btrim(off_code) AS trimmed_off_code,
        updated_at AS used_at
    FROM app.nutrition_diary_entries
    WHERE source_type = 'open_food_facts'
      AND off_code IS NOT NULL
      AND char_length(btrim(off_code)) BETWEEN 1 AND 64

    UNION ALL

    SELECT
        user_id,
        btrim(off_code) AS trimmed_off_code,
        created_at AS used_at
    FROM app.saved_meal_items
    WHERE source_type = 'open_food_facts'
      AND off_code IS NOT NULL
      AND char_length(btrim(off_code)) BETWEEN 1 AND 64
) AS used
GROUP BY used.user_id, used.trimmed_off_code
ON CONFLICT (user_id, off_code) DO NOTHING;
