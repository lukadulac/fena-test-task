-- Runs once, when the Postgres container starts with an empty data volume
-- (mounted into /docker-entrypoint-initdb.d by docker-compose.yml).
-- The main database "fena" is created from POSTGRES_DB; this adds a separate
-- database for integration tests so tests never touch development data.
-- If the volume already existed before this script, the test setup still works:
-- `prisma migrate deploy` (run before the tests) creates a missing database.
CREATE DATABASE fena_test OWNER fena;
