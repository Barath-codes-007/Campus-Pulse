-- ============================================================================
-- Migration 005: Admin-Controlled Biometric Enrolment, Hardware Diagnostics &
--                Immutable Configuration Audit Log
-- ============================================================================
-- Strict Privacy & Security Architecture:
--   - Administrators control biometric policy and perform authorized student
--     enrolment; students CANNOT independently register or replace biometrics.
--   - ZERO raw face images, fingerprint images, or biometric templates stored.
--   - Only AES-256-GCM encrypted opaque provider-managed reference IDs are kept.
--   - Every config change records admin ID, setting, previous/new values,
--     timestamp, and reason.

-- 1. Extend biometric policy with retention & admin-enrolment controls
ALTER TABLE biometric_verification_policy
  ADD COLUMN IF NOT EXISTS require_admin_enrolment BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS retention_days INTEGER NOT NULL DEFAULT 365
    CHECK (retention_days BETWEEN 30 AND 1825),
  ADD COLUMN IF NOT EXISTS last_config_reason TEXT;

-- 2. Extend sessions to distinguish attendance verification from admin enrolment
ALTER TABLE biometric_verification_sessions
  ADD COLUMN IF NOT EXISTS purpose TEXT NOT NULL DEFAULT 'VERIFICATION'
    CHECK (purpose IN ('VERIFICATION', 'ENROLMENT')),
  ADD COLUMN IF NOT EXISTS initiated_by UUID REFERENCES users(id) ON DELETE SET NULL;

-- 3. Admin-controlled student biometric enrolment references (NO raw images/templates)
CREATE TABLE IF NOT EXISTS student_biometric_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK (method IN ('FACE', 'FINGERPRINT')),
  provider_id TEXT NOT NULL,
  -- AES-256-GCM encrypted opaque provider-managed reference token (never returned to browser)
  encrypted_provider_ref TEXT,
  status TEXT NOT NULL DEFAULT 'NOT_ENROLLED' CHECK (status IN (
    'NOT_ENROLLED',
    'PENDING_IDENTITY_CHECK',
    'ACTIVE',
    'REVOKED'
  )),
  consent_verified BOOLEAN NOT NULL DEFAULT FALSE,
  consent_policy_version TEXT NOT NULL DEFAULT '2026.1',
  identity_verified_method TEXT,
  identity_verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
  enrolled_by UUID REFERENCES users(id) ON DELETE SET NULL,
  enrolled_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_by UUID REFERENCES users(id) ON DELETE SET NULL,
  revoked_at TIMESTAMPTZ,
  revoke_reason TEXT,
  last_verified_at TIMESTAMPTZ,
  last_verification_status TEXT CHECK (
    last_verification_status IS NULL OR
    last_verification_status IN ('VERIFIED', 'FAILED', 'EXPIRED', 'UNAVAILABLE')
  ),
  retention_expires_at TIMESTAMPTZ,
  UNIQUE (student_id, method)
);

CREATE INDEX IF NOT EXISTS idx_student_bio_enrollments_student
  ON student_biometric_enrollments (student_id, method, status);

-- 4. Append-only biometric policy & configuration audit table
CREATE TABLE IF NOT EXISTS biometric_config_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  admin_role TEXT NOT NULL,
  setting_changed TEXT NOT NULL,
  previous_value TEXT NOT NULL,
  new_value TEXT NOT NULL,
  reason TEXT NOT NULL,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_biometric_config_audit_created
  ON biometric_config_audit (created_at DESC);

-- 5. Dual-factor biometric transaction links on attendance_records
-- Supports Case A (FACE), Case B (FINGERPRINT), and Case C (BOTH required).
ALTER TABLE attendance_records
  ADD COLUMN IF NOT EXISTS face_transaction_id TEXT,
  ADD COLUMN IF NOT EXISTS fingerprint_transaction_id TEXT;
