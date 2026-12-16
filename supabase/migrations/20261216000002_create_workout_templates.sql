-- US-0005 (TASK-0030):
-- Creates app.workout_templates and app.workout_template_sets in the
-- PostgREST-isolated `app` schema, adds the nullable origin reference
-- app.workout_sessions.template_id, and extends the account deletion function to
-- template sets. Least-privilege `authenticated` grants and ENABLE + FORCE ROW
-- LEVEL SECURITY policies. Passwordless.
--
-- Rollback (permanently deletes templates and origin references): restore the
-- app.cascade_delete_user_exercise_sets() body from 20261214000001, drop
-- app.workout_sessions.template_id, then drop app.workout_template_sets and
-- app.workout_templates.

CREATE TABLE app.workout_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT workout_templates_id_user_uq UNIQUE (id, user_id),
    CONSTRAINT workout_templates_name_length_check CHECK (
        char_length(btrim(name)) BETWEEN 1 AND 80
    )
);

CREATE UNIQUE INDEX workout_templates_user_name_uq
    ON app.workout_templates (user_id, lower(btrim(name)));

CREATE TRIGGER set_app_workout_templates_updated_at
    BEFORE UPDATE ON app.workout_templates
    FOR EACH ROW
    EXECUTE FUNCTION app.set_updated_at();

CREATE TABLE app.workout_template_sets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    template_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    exercise_id UUID NOT NULL REFERENCES app.exercises(id) ON DELETE RESTRICT,
    entry_order INTEGER NOT NULL,
    set_number INTEGER NOT NULL,
    modality TEXT NOT NULL,
    target_reps_min INTEGER,
    target_reps_max INTEGER,
    target_duration_seconds INTEGER,
    target_distance_km NUMERIC(7, 3),

    CONSTRAINT workout_template_sets_template_owner_fk
        FOREIGN KEY (template_id, user_id)
        REFERENCES app.workout_templates (id, user_id)
        ON DELETE CASCADE,
    CONSTRAINT workout_template_sets_position_uq
        UNIQUE (template_id, entry_order, set_number),
    CONSTRAINT workout_template_sets_entry_order_check CHECK (entry_order BETWEEN 0 AND 199),
    CONSTRAINT workout_template_sets_set_number_check CHECK (set_number BETWEEN 1 AND 100),
    CONSTRAINT workout_template_sets_target_reps_min_check CHECK (target_reps_min BETWEEN 1 AND 1000),
    CONSTRAINT workout_template_sets_target_reps_max_check CHECK (target_reps_max BETWEEN 1 AND 1000),
    CONSTRAINT workout_template_sets_target_duration_check CHECK (
        target_duration_seconds BETWEEN 1 AND 86400
    ),
    CONSTRAINT workout_template_sets_target_distance_km_check CHECK (
        target_distance_km > 0 AND target_distance_km <= 1000
    ),
    -- A fixed repetition target has one stored form: target_reps_max IS NULL.
    CONSTRAINT workout_template_sets_targets_check CHECK (
        (modality = 'strength'
            AND target_reps_min IS NOT NULL
            AND (target_reps_max IS NULL OR target_reps_max > target_reps_min)
            AND target_duration_seconds IS NULL
            AND target_distance_km IS NULL)
        OR (modality = 'cardio'
            AND (target_duration_seconds IS NOT NULL OR target_distance_km IS NOT NULL)
            AND target_reps_min IS NULL
            AND target_reps_max IS NULL)
    )
);

CREATE INDEX workout_template_sets_exercise_id_idx
    ON app.workout_template_sets (exercise_id);

CREATE INDEX workout_template_sets_user_id_idx
    ON app.workout_template_sets (user_id);

-- Foreign key checks bypass RLS, so the composite key is what rejects another
-- user's template. SET NULL must list template_id: user_id is NOT NULL.
ALTER TABLE app.workout_sessions
    ADD COLUMN template_id UUID,
    ADD CONSTRAINT workout_sessions_template_owner_fk
        FOREIGN KEY (template_id, user_id)
        REFERENCES app.workout_templates (id, user_id)
        ON DELETE SET NULL (template_id);

CREATE INDEX workout_sessions_template_performed_idx
    ON app.workout_sessions (template_id, performed_at DESC)
    WHERE template_id IS NOT NULL;

-- Same contract as 20261214000001, extended to template sets: direct deletes of
-- a referenced exercise stay restricted, while `DELETE FROM auth.users` cascades.
CREATE OR REPLACE FUNCTION app.cascade_delete_user_exercise_sets()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF OLD.user_id IS NOT NULL
       AND NOT EXISTS (
           SELECT 1
           FROM auth.users
           WHERE id = OLD.user_id
       ) THEN
        DELETE FROM app.workout_sets
        WHERE exercise_id = OLD.id
          AND user_id = OLD.user_id;
        DELETE FROM app.workout_template_sets
        WHERE exercise_id = OLD.id
          AND user_id = OLD.user_id;
    END IF;
    RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION app.cascade_delete_user_exercise_sets()
    FROM PUBLIC, anon, authenticated, elumia_api;

REVOKE ALL ON TABLE app.workout_templates FROM PUBLIC, anon, authenticated, elumia_api;
REVOKE ALL ON TABLE app.workout_template_sets FROM PUBLIC, anon, authenticated, elumia_api;

-- Template edits replace all sets, so template sets get no UPDATE grant or policy.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE app.workout_templates TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE app.workout_template_sets TO authenticated;

ALTER TABLE app.workout_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.workout_templates FORCE ROW LEVEL SECURITY;

ALTER TABLE app.workout_template_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.workout_template_sets FORCE ROW LEVEL SECURITY;

CREATE POLICY workout_templates_select_own
    ON app.workout_templates
    FOR SELECT
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY workout_templates_insert_own
    ON app.workout_templates
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY workout_templates_update_own
    ON app.workout_templates
    FOR UPDATE
    TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY workout_templates_delete_own
    ON app.workout_templates
    FOR DELETE
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY workout_template_sets_select_own
    ON app.workout_template_sets
    FOR SELECT
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY workout_template_sets_insert_own
    ON app.workout_template_sets
    FOR INSERT
    TO authenticated
    WITH CHECK (
        user_id = (SELECT auth.uid())
        AND EXISTS (
            SELECT 1
            FROM app.exercises e
            WHERE e.id = workout_template_sets.exercise_id
              AND (e.user_id IS NULL OR e.user_id = (SELECT auth.uid()))
        )
    );

CREATE POLICY workout_template_sets_delete_own
    ON app.workout_template_sets
    FOR DELETE
    TO authenticated
    USING (user_id = (SELECT auth.uid()));
