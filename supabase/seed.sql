-- Local development seed only.
-- Staging and production environments do NOT execute seed.sql; they provision
-- the `elumia_api` database role password externally via managed secrets.
ALTER ROLE elumia_api WITH PASSWORD 'elumia_local_dev_password';
