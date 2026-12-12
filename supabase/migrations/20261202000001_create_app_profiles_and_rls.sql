-- Wave 1 (TASK-0001 / ADR-0001):
-- Creates PostgREST-isolated schema `app`, table `app.profiles`, `updated_at` trigger,
-- passwordless least-privilege login role `elumia_api` (NOINHERIT NOBYPASSRLS),
-- minimal `authenticated` grants, and FORCE ROW LEVEL SECURITY policies.

CREATE SCHEMA IF NOT EXISTS app;

CREATE TABLE IF NOT EXISTS app.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    display_name TEXT NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 80),
    locale TEXT NOT NULL DEFAULT 'en' CHECK (char_length(btrim(locale)) BETWEEN 2 AND 35),
    timezone TEXT NOT NULL DEFAULT 'UTC' CHECK (char_length(btrim(timezone)) BETWEEN 1 AND 64),
    unit_system TEXT NOT NULL DEFAULT 'metric' CHECK (unit_system IN ('metric', 'imperial')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION app.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at := pg_catalog.now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_app_profiles_updated_at ON app.profiles;
CREATE TRIGGER set_app_profiles_updated_at
    BEFORE UPDATE ON app.profiles
    FOR EACH ROW
    EXECUTE FUNCTION app.set_updated_at();

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_roles
        WHERE rolname = 'elumia_api'
    ) THEN
        CREATE ROLE elumia_api
            LOGIN
            NOSUPERUSER
            NOCREATEDB
            NOCREATEROLE
            NOINHERIT
            NOBYPASSRLS;
    END IF;
END
$$;

REVOKE ALL ON SCHEMA app FROM PUBLIC;
REVOKE ALL ON TABLE app.profiles FROM PUBLIC;
REVOKE ALL ON TABLE app.profiles FROM anon;
REVOKE ALL ON TABLE app.profiles FROM elumia_api;

GRANT authenticated TO elumia_api;
GRANT USAGE ON SCHEMA app TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE app.profiles TO authenticated;

ALTER TABLE app.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.profiles FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiles_select_own ON app.profiles;
CREATE POLICY profiles_select_own
    ON app.profiles
    FOR SELECT
    TO authenticated
    USING (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS profiles_insert_own ON app.profiles;
CREATE POLICY profiles_insert_own
    ON app.profiles
    FOR INSERT
    TO authenticated
    WITH CHECK (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS profiles_update_own ON app.profiles;
CREATE POLICY profiles_update_own
    ON app.profiles
    FOR UPDATE
    TO authenticated
    USING (id = (SELECT auth.uid()))
    WITH CHECK (id = (SELECT auth.uid()));
