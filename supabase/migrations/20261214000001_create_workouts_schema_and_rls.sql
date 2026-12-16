-- US-0004 (TASK-0022):
-- Creates app.exercises, app.workout_sessions, and app.workout_sets in the
-- PostgREST-isolated `app` schema with modality CHECK constraints, FK/RLS
-- indexes, `app.set_updated_at()` triggers, least-privilege `authenticated`
-- grants (revoked from PUBLIC, anon, and elumia_api), and ENABLE + FORCE
-- ROW LEVEL SECURITY policies. Passwordless.

CREATE TABLE IF NOT EXISTS app.exercises (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    slug TEXT,
    name TEXT NOT NULL,
    modality TEXT NOT NULL,
    muscle_group TEXT NOT NULL,
    equipment TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT exercises_owner_slug_check CHECK (
        (user_id IS NULL AND slug IS NOT NULL AND slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$')
        OR (user_id IS NOT NULL AND slug IS NULL)
    ),
    CONSTRAINT exercises_name_length_check CHECK (
        char_length(btrim(name)) BETWEEN 1 AND 80
    ),
    CONSTRAINT exercises_modality_check CHECK (
        modality IN ('strength', 'cardio')
    ),
    CONSTRAINT exercises_muscle_group_check CHECK (
        muscle_group IN ('chest', 'back', 'legs', 'shoulders', 'arms', 'core', 'full_body', 'cardio')
    ),
    CONSTRAINT exercises_equipment_check CHECK (
        equipment IN (
            'barbell', 'dumbbell', 'machine', 'cable', 'bodyweight',
            'kettlebell', 'band', 'cardio_machine', 'none', 'other'
        )
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS exercises_global_slug_uq
    ON app.exercises (slug)
    WHERE user_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS exercises_user_name_uq
    ON app.exercises (user_id, lower(btrim(name)))
    WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS exercises_user_id_idx
    ON app.exercises (user_id)
    WHERE user_id IS NOT NULL;

DROP TRIGGER IF EXISTS set_app_exercises_updated_at ON app.exercises;
CREATE TRIGGER set_app_exercises_updated_at
    BEFORE UPDATE ON app.exercises
    FOR EACH ROW
    EXECUTE FUNCTION app.set_updated_at();

CREATE TABLE IF NOT EXISTS app.workout_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    performed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    duration_seconds INTEGER,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT workout_sessions_id_user_uq UNIQUE (id, user_id),
    CONSTRAINT workout_sessions_title_length_check CHECK (
        char_length(btrim(title)) BETWEEN 1 AND 120
    ),
    CONSTRAINT workout_sessions_duration_check CHECK (
        duration_seconds IS NULL OR (duration_seconds >= 0 AND duration_seconds <= 86400)
    ),
    CONSTRAINT workout_sessions_notes_length_check CHECK (
        notes IS NULL OR char_length(notes) <= 2000
    )
);

CREATE INDEX IF NOT EXISTS workout_sessions_user_performed_idx
    ON app.workout_sessions (user_id, performed_at DESC, id DESC);

DROP TRIGGER IF EXISTS set_app_workout_sessions_updated_at ON app.workout_sessions;
CREATE TRIGGER set_app_workout_sessions_updated_at
    BEFORE UPDATE ON app.workout_sessions
    FOR EACH ROW
    EXECUTE FUNCTION app.set_updated_at();

CREATE TABLE IF NOT EXISTS app.workout_sets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    exercise_id UUID NOT NULL REFERENCES app.exercises(id) ON DELETE RESTRICT,
    entry_order INTEGER NOT NULL,
    set_number INTEGER NOT NULL,
    modality TEXT NOT NULL,
    reps INTEGER,
    weight_kg NUMERIC(6, 2),
    duration_seconds INTEGER,
    distance_km NUMERIC(7, 3),
    rpe NUMERIC(3, 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT workout_sets_session_owner_fk
        FOREIGN KEY (session_id, user_id)
        REFERENCES app.workout_sessions(id, user_id)
        ON DELETE CASCADE,
    CONSTRAINT workout_sets_entry_order_check CHECK (entry_order >= 0 AND entry_order <= 200),
    CONSTRAINT workout_sets_set_number_check CHECK (set_number >= 1 AND set_number <= 100),
    CONSTRAINT workout_sets_modality_check CHECK (modality IN ('strength', 'cardio')),
    CONSTRAINT workout_sets_reps_check CHECK (reps IS NULL OR (reps >= 1 AND reps <= 1000)),
    CONSTRAINT workout_sets_weight_kg_check CHECK (weight_kg IS NULL OR (weight_kg >= 0 AND weight_kg <= 2000)),
    CONSTRAINT workout_sets_duration_check CHECK (duration_seconds IS NULL OR (duration_seconds >= 1 AND duration_seconds <= 86400)),
    CONSTRAINT workout_sets_distance_km_check CHECK (distance_km IS NULL OR (distance_km >= 0 AND distance_km <= 1000)),
    CONSTRAINT workout_sets_rpe_check CHECK (
        rpe IS NULL OR (rpe >= 1.0 AND rpe <= 10.0 AND (rpe * 2) = trunc(rpe * 2))
    ),
    CONSTRAINT workout_sets_modality_fields_check CHECK (
        (modality = 'strength' AND reps IS NOT NULL AND duration_seconds IS NULL AND distance_km IS NULL)
        OR (modality = 'cardio' AND duration_seconds IS NOT NULL AND reps IS NULL AND weight_kg IS NULL)
    )
);

CREATE INDEX IF NOT EXISTS workout_sets_session_order_idx
    ON app.workout_sets (session_id, entry_order, set_number);

CREATE INDEX IF NOT EXISTS workout_sets_user_exercise_idx
    ON app.workout_sets (user_id, exercise_id);

CREATE INDEX IF NOT EXISTS workout_sets_exercise_id_idx
    ON app.workout_sets (exercise_id);

-- Preserve `ON DELETE RESTRICT` on direct deletes of referenced exercises while
-- allowing `DELETE FROM auth.users` cascades to remove custom exercises and
-- their referencing sets cleanly regardless of FK trigger firing order.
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
    END IF;
    RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION app.cascade_delete_user_exercise_sets()
    FROM PUBLIC, anon, authenticated, elumia_api;

DROP TRIGGER IF EXISTS cascade_delete_app_exercise_sets ON app.exercises;
CREATE TRIGGER cascade_delete_app_exercise_sets
    BEFORE DELETE ON app.exercises
    FOR EACH ROW
    EXECUTE FUNCTION app.cascade_delete_user_exercise_sets();

REVOKE ALL ON TABLE app.exercises FROM PUBLIC, anon, authenticated, elumia_api;
REVOKE ALL ON TABLE app.workout_sessions FROM PUBLIC, anon, authenticated, elumia_api;
REVOKE ALL ON TABLE app.workout_sets FROM PUBLIC, anon, authenticated, elumia_api;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE app.exercises TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE app.workout_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE app.workout_sets TO authenticated;

ALTER TABLE app.exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.exercises FORCE ROW LEVEL SECURITY;

ALTER TABLE app.workout_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.workout_sessions FORCE ROW LEVEL SECURITY;

ALTER TABLE app.workout_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.workout_sets FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS exercises_select_catalog_or_own ON app.exercises;
CREATE POLICY exercises_select_catalog_or_own
    ON app.exercises
    FOR SELECT
    TO authenticated
    USING (user_id IS NULL OR user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS exercises_insert_own ON app.exercises;
CREATE POLICY exercises_insert_own
    ON app.exercises
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()) AND slug IS NULL);

DROP POLICY IF EXISTS exercises_update_own ON app.exercises;
CREATE POLICY exercises_update_own
    ON app.exercises
    FOR UPDATE
    TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()) AND slug IS NULL);

DROP POLICY IF EXISTS exercises_delete_own ON app.exercises;
CREATE POLICY exercises_delete_own
    ON app.exercises
    FOR DELETE
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS workout_sessions_select_own ON app.workout_sessions;
CREATE POLICY workout_sessions_select_own
    ON app.workout_sessions
    FOR SELECT
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS workout_sessions_insert_own ON app.workout_sessions;
CREATE POLICY workout_sessions_insert_own
    ON app.workout_sessions
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS workout_sessions_update_own ON app.workout_sessions;
CREATE POLICY workout_sessions_update_own
    ON app.workout_sessions
    FOR UPDATE
    TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS workout_sessions_delete_own ON app.workout_sessions;
CREATE POLICY workout_sessions_delete_own
    ON app.workout_sessions
    FOR DELETE
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS workout_sets_select_own ON app.workout_sets;
CREATE POLICY workout_sets_select_own
    ON app.workout_sets
    FOR SELECT
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS workout_sets_insert_own ON app.workout_sets;
CREATE POLICY workout_sets_insert_own
    ON app.workout_sets
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS workout_sets_update_own ON app.workout_sets;
CREATE POLICY workout_sets_update_own
    ON app.workout_sets
    FOR UPDATE
    TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS workout_sets_delete_own ON app.workout_sets;
CREATE POLICY workout_sets_delete_own
    ON app.workout_sets
    FOR DELETE
    TO authenticated
    USING (user_id = (SELECT auth.uid()));
