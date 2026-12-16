-- US-0004 (TASK-0022 / AC-1):
-- Idempotently seeds the 45 curated standard catalog exercises (35 strength +
-- 10 cardio) with user_id = NULL and unique kebab-case slugs matching
-- exercises_global_slug_uq. Passwordless.

INSERT INTO app.exercises (user_id, slug, name, modality, muscle_group, equipment)
VALUES
    -- Chest (5)
    (NULL, 'barbell-bench-press', 'Barbell Bench Press', 'strength', 'chest', 'barbell'),
    (NULL, 'incline-dumbbell-press', 'Incline Dumbbell Press', 'strength', 'chest', 'dumbbell'),
    (NULL, 'dumbbell-fly', 'Dumbbell Fly', 'strength', 'chest', 'dumbbell'),
    (NULL, 'push-up', 'Push-Up', 'strength', 'chest', 'bodyweight'),
    (NULL, 'chest-dip', 'Chest Dip', 'strength', 'chest', 'bodyweight'),

    -- Back (6)
    (NULL, 'conventional-deadlift', 'Conventional Deadlift', 'strength', 'back', 'barbell'),
    (NULL, 'pull-up', 'Pull-Up', 'strength', 'back', 'bodyweight'),
    (NULL, 'barbell-bent-over-row', 'Barbell Bent-Over Row', 'strength', 'back', 'barbell'),
    (NULL, 'lat-pulldown', 'Lat Pulldown', 'strength', 'back', 'cable'),
    (NULL, 'seated-cable-row', 'Seated Cable Row', 'strength', 'back', 'cable'),
    (NULL, 'single-arm-dumbbell-row', 'Single-Arm Dumbbell Row', 'strength', 'back', 'dumbbell'),

    -- Legs (8)
    (NULL, 'barbell-back-squat', 'Barbell Back Squat', 'strength', 'legs', 'barbell'),
    (NULL, 'front-squat', 'Front Squat', 'strength', 'legs', 'barbell'),
    (NULL, 'romanian-deadlift', 'Romanian Deadlift', 'strength', 'legs', 'barbell'),
    (NULL, 'leg-press', 'Leg Press', 'strength', 'legs', 'machine'),
    (NULL, 'bulgarian-split-squat', 'Bulgarian Split Squat', 'strength', 'legs', 'dumbbell'),
    (NULL, 'walking-lunge', 'Walking Lunge', 'strength', 'legs', 'dumbbell'),
    (NULL, 'leg-curl', 'Leg Curl', 'strength', 'legs', 'machine'),
    (NULL, 'standing-calf-raise', 'Standing Calf Raise', 'strength', 'legs', 'machine'),

    -- Shoulders (5)
    (NULL, 'overhead-press', 'Overhead Press', 'strength', 'shoulders', 'barbell'),
    (NULL, 'dumbbell-shoulder-press', 'Dumbbell Shoulder Press', 'strength', 'shoulders', 'dumbbell'),
    (NULL, 'lateral-raise', 'Lateral Raise', 'strength', 'shoulders', 'dumbbell'),
    (NULL, 'rear-delt-fly', 'Rear Delt Fly', 'strength', 'shoulders', 'dumbbell'),
    (NULL, 'face-pull', 'Face Pull', 'strength', 'shoulders', 'cable'),

    -- Arms (5)
    (NULL, 'barbell-curl', 'Barbell Curl', 'strength', 'arms', 'barbell'),
    (NULL, 'hammer-curl', 'Hammer Curl', 'strength', 'arms', 'dumbbell'),
    (NULL, 'tricep-rope-pushdown', 'Tricep Rope Pushdown', 'strength', 'arms', 'cable'),
    (NULL, 'overhead-tricep-extension', 'Overhead Tricep Extension', 'strength', 'arms', 'dumbbell'),
    (NULL, 'ez-bar-skullcrusher', 'EZ-Bar Skullcrusher', 'strength', 'arms', 'barbell'),

    -- Core (4)
    (NULL, 'plank', 'Plank', 'strength', 'core', 'bodyweight'),
    (NULL, 'hanging-leg-raise', 'Hanging Leg Raise', 'strength', 'core', 'bodyweight'),
    (NULL, 'cable-woodchop', 'Cable Woodchop', 'strength', 'core', 'cable'),
    (NULL, 'ab-wheel-rollout', 'Ab Wheel Rollout', 'strength', 'core', 'other'),

    -- Full Body (2)
    (NULL, 'kettlebell-swing', 'Kettlebell Swing', 'strength', 'full_body', 'kettlebell'),
    (NULL, 'farmers-carry', 'Farmer''s Carry', 'strength', 'full_body', 'dumbbell'),

    -- Cardio (10)
    (NULL, 'outdoor-run', 'Outdoor Run', 'cardio', 'cardio', 'none'),
    (NULL, 'treadmill-run', 'Treadmill Run', 'cardio', 'cardio', 'cardio_machine'),
    (NULL, 'cycling', 'Cycling', 'cardio', 'cardio', 'other'),
    (NULL, 'stationary-bike', 'Stationary Bike', 'cardio', 'cardio', 'cardio_machine'),
    (NULL, 'rowing-machine', 'Rowing Machine', 'cardio', 'cardio', 'cardio_machine'),
    (NULL, 'swimming', 'Swimming', 'cardio', 'cardio', 'none'),
    (NULL, 'jump-rope', 'Jump Rope', 'cardio', 'cardio', 'other'),
    (NULL, 'elliptical', 'Elliptical', 'cardio', 'cardio', 'cardio_machine'),
    (NULL, 'stair-climber', 'Stair Climber', 'cardio', 'cardio', 'cardio_machine'),
    (NULL, 'brisk-walk', 'Brisk Walk', 'cardio', 'cardio', 'none')
ON CONFLICT (slug) WHERE user_id IS NULL DO NOTHING;
