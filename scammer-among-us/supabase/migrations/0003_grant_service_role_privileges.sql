-- SCAMMER AMONG US?! (QOK) — Grant table privileges to service_role only
-- Fixes SQLSTATE 42501 (permission denied for table ...) when auto-grant is OFF.
-- Does NOT expand anon or authenticated access; RLS lockdown stays intact.

GRANT USAGE ON SCHEMA public TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;

DO $$
BEGIN
  ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO service_role;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Skipped ALTER DEFAULT PRIVILEGES; grant service_role explicitly in future migrations.';
END;
$$;