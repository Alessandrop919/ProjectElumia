-- Wave 1 (TASK-0010 / US-0002 / v1-1-app-shell-avatar-theme):
-- Additively extends `app.profiles` with `avatar_url`, `theme_mode`, and `accent_color`.
-- Pre-existing rows receive a deterministic, PII-free DiceBear avatar URL seeded by the
-- first 16 lowercase hex characters of a salted SHA-256 digest of the profile id
-- (PostgreSQL 17 core functions only; no extensions). The `updated_at` trigger is
-- temporarily disabled during the backfill so historical timestamps are preserved.
-- Existing grants, `elumia_api` (NOINHERIT NOBYPASSRLS), RLS policies, and
-- FORCE ROW LEVEL SECURITY are left unchanged. Passwordless.

ALTER TABLE app.profiles
    ADD COLUMN IF NOT EXISTS avatar_url TEXT,
    ADD COLUMN IF NOT EXISTS theme_mode TEXT NOT NULL DEFAULT 'system',
    ADD COLUMN IF NOT EXISTS accent_color TEXT NOT NULL DEFAULT 'indigo';

ALTER TABLE app.profiles DISABLE TRIGGER set_app_profiles_updated_at;

UPDATE app.profiles
SET avatar_url = 'https://api.dicebear.com/9.x/bottts-neutral/png?seed='
    || pg_catalog.substr(
        pg_catalog.encode(
            pg_catalog.sha256(
                pg_catalog.convert_to('elumia-avatar-v1:' || id::text, 'UTF8')
            ),
            'hex'
        ),
        1,
        16
    )
    || '&size=128'
WHERE avatar_url IS NULL;

ALTER TABLE app.profiles ENABLE TRIGGER set_app_profiles_updated_at;

-- No static DEFAULT on `avatar_url`: every INSERT must supply a per-user seeded URL.
ALTER TABLE app.profiles ALTER COLUMN avatar_url SET NOT NULL;

ALTER TABLE app.profiles
    ADD CONSTRAINT profiles_avatar_url_dicebear_check
    CHECK (
        char_length(avatar_url) <= 200
        AND avatar_url ~ '^https://api\.dicebear\.com/9\.x/(bottts-neutral|lorelei|pixel-art|thumbs|shapes|identicon)/png\?seed=[A-Za-z0-9_-]{1,64}&size=128$'
    );

ALTER TABLE app.profiles
    ADD CONSTRAINT profiles_theme_mode_check
    CHECK (theme_mode IN ('system', 'light', 'dark'));

ALTER TABLE app.profiles
    ADD CONSTRAINT profiles_accent_color_check
    CHECK (accent_color IN ('indigo', 'emerald', 'ocean', 'amber', 'rose', 'violet'));
