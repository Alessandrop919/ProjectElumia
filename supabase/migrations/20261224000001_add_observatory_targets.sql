-- Weekly workout and daily step targets for the Weekly Observatory Briefing (US-0028).
-- The existing grants and owner-only policies on app.profiles cover both columns.
--
-- Rollback (only the saved targets are lost; the checks are dropped with the columns):
--   ALTER TABLE app.profiles
--       DROP COLUMN weekly_workout_target,
--       DROP COLUMN daily_step_target;

ALTER TABLE app.profiles
    ADD COLUMN weekly_workout_target SMALLINT NOT NULL DEFAULT 4
        CONSTRAINT profiles_weekly_workout_target_check
            CHECK (weekly_workout_target BETWEEN 1 AND 14),
    ADD COLUMN daily_step_target INTEGER NOT NULL DEFAULT 8000
        CONSTRAINT profiles_daily_step_target_check
            CHECK (daily_step_target BETWEEN 1000 AND 50000);
