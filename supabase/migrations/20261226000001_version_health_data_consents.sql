-- Versions the health data consent (US-0037): one row per user and accepted text
-- version. Existing rows become version 1; health_records writes now require
-- version 2 or later. Grants and the owner-only consent policies are unchanged.
--
-- Rollback (keeps each user's earliest accepted version; the other rows and the
-- version numbers are lost):
--   DROP POLICY health_records_insert_own ON app.health_records;
--   DROP POLICY health_records_update_own ON app.health_records;
--   DELETE FROM app.health_data_consents c
--       USING app.health_data_consents o
--       WHERE o.user_id = c.user_id AND o.version < c.version;
--   ALTER TABLE app.health_data_consents
--       DROP CONSTRAINT health_data_consents_pkey,
--       DROP COLUMN version,
--       ADD CONSTRAINT health_data_consents_pkey PRIMARY KEY (user_id);
--   Then recreate both policies as in 20261217000001_create_health_data_archive.sql.

ALTER TABLE app.health_data_consents
    ADD COLUMN version SMALLINT NOT NULL DEFAULT 1
        CONSTRAINT health_data_consents_version_check CHECK (version >= 1);

-- The default only backfills existing rows: every new row must state its version.
ALTER TABLE app.health_data_consents
    ALTER COLUMN version DROP DEFAULT,
    DROP CONSTRAINT health_data_consents_pkey,
    ADD CONSTRAINT health_data_consents_pkey PRIMARY KEY (user_id, version);

DROP POLICY health_records_insert_own ON app.health_records;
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
              AND c.version >= 2
        )
    );

DROP POLICY health_records_update_own ON app.health_records;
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
              AND c.version >= 2
        )
    );
