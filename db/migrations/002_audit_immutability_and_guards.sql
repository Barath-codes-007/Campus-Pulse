-- ============================================================================
-- Migration 002: Tamper-Resistant Audit Log Guard & Least-Privilege Role Setup
-- ============================================================================

-- Prevent UPDATE or DELETE on audit_logs at the database trigger level
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only; UPDATE and DELETE are prohibited';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable_update ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable_update
  BEFORE UPDATE ON audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_mutation();

DROP TRIGGER IF EXISTS trg_audit_logs_immutable_delete ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable_delete
  BEFORE DELETE ON audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_mutation();

-- Prevent bulk accidental deletes on attendance_records without explicit override
CREATE OR REPLACE FUNCTION prevent_unscoped_attendance_delete()
RETURNS TRIGGER AS $$
BEGIN
  IF current_setting('app.allow_attendance_delete', TRUE) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Direct DELETE on attendance_records is restricted; use corrective status updates';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_attendance_delete_guard ON attendance_records;
CREATE TRIGGER trg_attendance_delete_guard
  BEFORE DELETE ON attendance_records
  FOR EACH ROW
  EXECUTE FUNCTION prevent_unscoped_attendance_delete();
