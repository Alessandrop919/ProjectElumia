-- US-0014 (TASK-0040):
-- Creates the health data archive in the PostgREST-isolated `app` schema:
-- app.health_data_consents, app.health_records (lossless source archive),
-- app.external_activities (projection of workout session records), and
-- app.health_data_imports. Least-privilege `authenticated` grants and ENABLE +
-- FORCE ROW LEVEL SECURITY policies; health_records writes also require a
-- consent row. Every table cascades from auth.users. Passwordless.
--
-- Rollback (permanently deletes imported health data and consent; workouts are
-- unaffected): drop app.external_activities, app.health_records,
-- app.health_data_imports, and app.health_data_consents, in that order.

CREATE TABLE app.health_data_consents (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    consented_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE app.health_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    source TEXT NOT NULL
        CONSTRAINT health_records_source_check CHECK (source = 'samsung_health'),
    channel TEXT NOT NULL
        CONSTRAINT health_records_channel_check CHECK (channel = 'export'),
    data_type TEXT NOT NULL
        CONSTRAINT health_records_data_type_check CHECK (
            char_length(data_type) BETWEEN 1 AND 128
        ),
    source_record_id TEXT NOT NULL
        CONSTRAINT health_records_source_record_id_check CHECK (
            char_length(source_record_id) BETWEEN 1 AND 128
        ),
    start_at TIMESTAMPTZ NOT NULL,
    end_at TIMESTAMPTZ,
    utc_offset_minutes SMALLINT
        CONSTRAINT health_records_utc_offset_minutes_check CHECK (
            utc_offset_minutes BETWEEN -840 AND 840
        ),
    payload JSONB NOT NULL
        CONSTRAINT health_records_payload_check CHECK (
            jsonb_typeof(payload -> 'row') IS NOT DISTINCT FROM 'object'
        ),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT health_records_id_owner_uq UNIQUE (id, user_id),
    -- Also serves owner reads and the import upsert.
    CONSTRAINT health_records_source_key_uq
        UNIQUE (user_id, source, channel, data_type, source_record_id),
    CONSTRAINT health_records_time_order_check CHECK (end_at IS NULL OR end_at >= start_at)
);

CREATE TRIGGER set_app_health_records_updated_at
    BEFORE UPDATE ON app.health_records
    FOR EACH ROW
    EXECUTE FUNCTION app.set_updated_at();

-- Foreign key checks bypass RLS, so the composite key is what rejects a
-- projection pointing at another user's archive row.
CREATE TABLE app.external_activities (
    record_id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    channel TEXT NOT NULL
        CONSTRAINT external_activities_channel_check CHECK (channel = 'export'),
    activity_type TEXT NOT NULL
        CONSTRAINT external_activities_activity_type_check CHECK (activity_type IN (
            'walking', 'running', 'cycling', 'hiking', 'swimming',
            'strength_training', 'circuit_training', 'elliptical', 'rowing',
            'stair_stepper', 'yoga', 'pilates', 'other')),
    source_type_code INTEGER NOT NULL
        CONSTRAINT external_activities_source_type_code_check CHECK (
            source_type_code BETWEEN 0 AND 99999
        ),
    start_at TIMESTAMPTZ NOT NULL,
    end_at TIMESTAMPTZ NOT NULL,
    utc_offset_minutes SMALLINT NOT NULL
        CONSTRAINT external_activities_utc_offset_minutes_check CHECK (
            utc_offset_minutes BETWEEN -840 AND 840
        ),
    duration_seconds INTEGER
        CONSTRAINT external_activities_duration_seconds_check CHECK (
            duration_seconds BETWEEN 0 AND 604800
        ),
    distance_km NUMERIC(8, 3)
        CONSTRAINT external_activities_distance_km_check CHECK (
            distance_km >= 0 AND distance_km <= 10000
        ),
    calories_kcal NUMERIC(7, 1)
        CONSTRAINT external_activities_calories_kcal_check CHECK (
            calories_kcal >= 0 AND calories_kcal <= 100000
        ),
    heart_rate_avg SMALLINT
        CONSTRAINT external_activities_heart_rate_avg_check CHECK (
            heart_rate_avg BETWEEN 20 AND 250
        ),
    heart_rate_min SMALLINT
        CONSTRAINT external_activities_heart_rate_min_check CHECK (
            heart_rate_min BETWEEN 20 AND 250
        ),
    heart_rate_max SMALLINT
        CONSTRAINT external_activities_heart_rate_max_check CHECK (
            heart_rate_max BETWEEN 20 AND 250
        ),

    CONSTRAINT external_activities_record_owner_fk
        FOREIGN KEY (record_id, user_id)
        REFERENCES app.health_records (id, user_id) ON DELETE CASCADE,
    CONSTRAINT external_activities_time_order_check CHECK (end_at >= start_at)
);

CREATE INDEX external_activities_user_start_idx
    ON app.external_activities (user_id, start_at DESC, record_id DESC);

CREATE TABLE app.health_data_imports (
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    channel TEXT NOT NULL
        CONSTRAINT health_data_imports_channel_check CHECK (channel = 'export'),
    last_completed_at TIMESTAMPTZ NOT NULL,

    CONSTRAINT health_data_imports_pkey PRIMARY KEY (user_id, channel)
);

REVOKE ALL ON TABLE app.health_data_consents FROM PUBLIC, anon, authenticated, elumia_api;
REVOKE ALL ON TABLE app.health_records FROM PUBLIC, anon, authenticated, elumia_api;
REVOKE ALL ON TABLE app.external_activities FROM PUBLIC, anon, authenticated, elumia_api;
REVOKE ALL ON TABLE app.health_data_imports FROM PUBLIC, anon, authenticated, elumia_api;

-- Consent is inserted once and never changed; account deletion removes it
-- through the cascade, which runs as the table owner.
GRANT SELECT, INSERT ON TABLE app.health_data_consents TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE app.health_records TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE app.external_activities TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE app.health_data_imports TO authenticated;

ALTER TABLE app.health_data_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.health_data_consents FORCE ROW LEVEL SECURITY;

ALTER TABLE app.health_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.health_records FORCE ROW LEVEL SECURITY;

ALTER TABLE app.external_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.external_activities FORCE ROW LEVEL SECURITY;

ALTER TABLE app.health_data_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.health_data_imports FORCE ROW LEVEL SECURITY;

CREATE POLICY health_data_consents_select_own
    ON app.health_data_consents
    FOR SELECT
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY health_data_consents_insert_own
    ON app.health_data_consents
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY health_records_select_own
    ON app.health_records
    FOR SELECT
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY health_records_insert_own
    ON app.health_records
    FOR INSERT
    TO authenticated
    WITH CHECK (
        user_id = (SELECT auth.uid())
        AND EXISTS (
            SELECT 1
            FROM app.health_data_consents c
            WHERE c.user_id = (SELECT auth.uid())
        )
    );

CREATE POLICY health_records_update_own
    ON app.health_records
    FOR UPDATE
    TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (
        user_id = (SELECT auth.uid())
        AND EXISTS (
            SELECT 1
            FROM app.health_data_consents c
            WHERE c.user_id = (SELECT auth.uid())
        )
    );

CREATE POLICY health_records_delete_own
    ON app.health_records
    FOR DELETE
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY external_activities_select_own
    ON app.external_activities
    FOR SELECT
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY external_activities_insert_own
    ON app.external_activities
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY external_activities_update_own
    ON app.external_activities
    FOR UPDATE
    TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY external_activities_delete_own
    ON app.external_activities
    FOR DELETE
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY health_data_imports_select_own
    ON app.health_data_imports
    FOR SELECT
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY health_data_imports_insert_own
    ON app.health_data_imports
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY health_data_imports_update_own
    ON app.health_data_imports
    FOR UPDATE
    TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY health_data_imports_delete_own
    ON app.health_data_imports
    FOR DELETE
    TO authenticated
    USING (user_id = (SELECT auth.uid()));
