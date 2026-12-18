-- US-0019 (TASK-0050, design decision S1):
-- Creates app.health_archive_imports, the current import generation per user.
-- Every startHealthArchiveImport replaces `generation`; deleting health data
-- removes the row so chunks of an older import are refused. Holds no progress.
-- Owner-only ENABLE + FORCE ROW LEVEL SECURITY, same grants as
-- app.health_data_imports. Cascades from auth.users. Passwordless.
--
-- Rollback (loses only the current import generation): drop
-- app.health_archive_imports.

CREATE TABLE app.health_archive_imports (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    generation UUID NOT NULL,
    started_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

REVOKE ALL ON TABLE app.health_archive_imports FROM PUBLIC, anon, authenticated, elumia_api;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE app.health_archive_imports TO authenticated;

ALTER TABLE app.health_archive_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.health_archive_imports FORCE ROW LEVEL SECURITY;

CREATE POLICY health_archive_imports_select_own
    ON app.health_archive_imports
    FOR SELECT
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY health_archive_imports_insert_own
    ON app.health_archive_imports
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY health_archive_imports_update_own
    ON app.health_archive_imports
    FOR UPDATE
    TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY health_archive_imports_delete_own
    ON app.health_archive_imports
    FOR DELETE
    TO authenticated
    USING (user_id = (SELECT auth.uid()));
