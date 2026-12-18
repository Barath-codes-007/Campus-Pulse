-- ============================================================================
-- Production Least-Privilege PostgreSQL Role Provisioning
-- Run as PostgreSQL superuser during initial infrastructure setup.
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'attendance_migrator') THEN
    CREATE ROLE attendance_migrator LOGIN PASSWORD 'REPLACE_MIGRATOR_PASSWORD' NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'attendance_app') THEN
    CREATE ROLE attendance_app LOGIN PASSWORD 'REPLACE_APP_PASSWORD' NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'attendance_readonly') THEN
    CREATE ROLE attendance_readonly LOGIN PASSWORD 'REPLACE_READONLY_PASSWORD' NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

GRANT CONNECT ON DATABASE school_attendance TO attendance_migrator, attendance_app, attendance_readonly;
GRANT USAGE ON SCHEMA public TO attendance_migrator, attendance_app, attendance_readonly;

-- App runtime role: CRUD on operational tables, INSERT+SELECT ONLY on audit_logs (never UPDATE/DELETE)
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO attendance_app;
REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM attendance_app;
REVOKE TRUNCATE ON attendance_records FROM attendance_app;

-- Read-only analytics/backup verification role
GRANT SELECT ON ALL TABLES IN SCHEMA public TO attendance_readonly;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO attendance_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO attendance_readonly;
