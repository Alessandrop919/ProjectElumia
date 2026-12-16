-- A workout set may reference only a catalog exercise (user_id IS NULL) or a
-- custom exercise owned by the caller. The foreign key alone bypasses RLS, so a
-- row pointing at another user's custom exercise would block its deletion and
-- that user's account deletion (ON DELETE RESTRICT).
--
-- Rollback: recreate both policies with WITH CHECK (user_id = (SELECT auth.uid())).

DROP POLICY IF EXISTS workout_sets_insert_own ON app.workout_sets;
CREATE POLICY workout_sets_insert_own
    ON app.workout_sets
    FOR INSERT
    TO authenticated
    WITH CHECK (
        user_id = (SELECT auth.uid())
        AND EXISTS (
            SELECT 1
            FROM app.exercises e
            WHERE e.id = workout_sets.exercise_id
              AND (e.user_id IS NULL OR e.user_id = (SELECT auth.uid()))
        )
    );

DROP POLICY IF EXISTS workout_sets_update_own ON app.workout_sets;
CREATE POLICY workout_sets_update_own
    ON app.workout_sets
    FOR UPDATE
    TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (
        user_id = (SELECT auth.uid())
        AND EXISTS (
            SELECT 1
            FROM app.exercises e
            WHERE e.id = workout_sets.exercise_id
              AND (e.user_id IS NULL OR e.user_id = (SELECT auth.uid()))
        )
    );
