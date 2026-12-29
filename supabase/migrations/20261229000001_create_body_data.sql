-- US-0042 (TASK-0329):
-- Creates the private per-user table app.body_data in the PostgREST-isolated
-- `app` schema with nullable health attributes, range CHECK constraints,
-- ON DELETE CASCADE from auth.users, updated_at trigger, least-privilege
-- `authenticated` grants, and ENABLE + FORCE ROW LEVEL SECURITY owner-only
-- policies. Zero rows are seeded. Passwordless.
--
-- Rollback (permanently deletes body data only; profiles and nutrition targets
-- are unaffected):
-- DROP TABLE app.body_data;

CREATE TABLE app.body_data (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    weight_kg NUMERIC(5, 2),
    height_cm NUMERIC(5, 1),
    birth_year SMALLINT,
    sex TEXT,
    activity_level TEXT,
    goal TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT body_data_weight_kg_check CHECK (
        weight_kg IS NULL OR (weight_kg >= 20 AND weight_kg <= 350)
    ),
    CONSTRAINT body_data_height_cm_check CHECK (
        height_cm IS NULL OR (height_cm >= 100 AND height_cm <= 250)
    ),
    CONSTRAINT body_data_birth_year_check CHECK (
        birth_year IS NULL OR (birth_year BETWEEN 1900 AND 2100)
    ),
    CONSTRAINT body_data_sex_check CHECK (
        sex IS NULL OR sex IN ('female', 'male', 'prefer_not_to_say')
    ),
    CONSTRAINT body_data_activity_level_check CHECK (
        activity_level IS NULL OR activity_level IN (
            'sedentary',
            'lightly_active',
            'moderately_active',
            'very_active',
            'extra_active'
        )
    ),
    CONSTRAINT body_data_goal_check CHECK (
        goal IS NULL OR goal IN ('lose', 'maintain', 'gain')
    )
);

-- Reuses app.set_updated_at() (defined with SET search_path = '' in
-- 20261202000001_create_app_profiles_and_rls.sql).
CREATE TRIGGER set_app_body_data_updated_at
    BEFORE UPDATE ON app.body_data
    FOR EACH ROW
    EXECUTE FUNCTION app.set_updated_at();

REVOKE ALL ON TABLE app.body_data FROM PUBLIC, anon, authenticated, elumia_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE app.body_data TO authenticated;

ALTER TABLE app.body_data ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.body_data FORCE ROW LEVEL SECURITY;

CREATE POLICY body_data_select_own
    ON app.body_data
    FOR SELECT
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY body_data_insert_own
    ON app.body_data
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY body_data_update_own
    ON app.body_data
    FOR UPDATE
    TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY body_data_delete_own
    ON app.body_data
    FOR DELETE
    TO authenticated
    USING (user_id = (SELECT auth.uid()));
