-- ============================================================================
-- Migration 004: Modular Provider-Backed Biometric Verification Framework
-- ============================================================================
-- Supersedes the unwanted WebAuthn / passkey device-authentication workflow.
-- Security & Privacy guarantees:
--   - ZERO raw face images, fingerprint images, or biometric templates stored.
--   - Only cryptographic transaction IDs, nonces (SHA-256 hashed), provider
--     status, consent records, exception approvals, and audit trails are kept.
--   - Real biometric verification requires an approved external provider or
--     certified hardware bridge configured via environment variables.

-- 1. Disable legacy WebAuthn flag if migration 003 was previously applied
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'school_settings' AND column_name = 'webauthn_enabled'
  ) THEN
    UPDATE school_settings SET webauthn_enabled = FALSE WHERE id = 1;
  END IF;
END $$;

-- 2. Singleton biometric verification policy (defaults safely to non-blocking)
CREATE TABLE IF NOT EXISTS biometric_verification_policy (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  face_verification_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  fingerprint_verification_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  require_biometric_for_attendance BOOLEAN NOT NULL DEFAULT FALSE,
  require_explicit_consent BOOLEAN NOT NULL DEFAULT TRUE,
  allow_alternative_verification BOOLEAN NOT NULL DEFAULT TRUE,
  session_ttl_seconds INTEGER NOT NULL DEFAULT 180 CHECK (session_ttl_seconds BETWEEN 30 AND 600),
  consent_policy_version TEXT NOT NULL DEFAULT '2026.1',
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO biometric_verification_policy (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 3. Explicit per-student biometric consent ledger (no raw biometric data)
CREATE TABLE IF NOT EXISTS biometric_verification_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK (method IN ('FACE', 'FINGERPRINT')),
  policy_version TEXT NOT NULL DEFAULT '2026.1',
  consented BOOLEAN NOT NULL DEFAULT FALSE,
  consented_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, method)
);

CREATE INDEX IF NOT EXISTS idx_biometric_consents_student
  ON biometric_verification_consents (student_id, method);

-- 4. Short-lived single-use biometric verification transactions (replay guard)
CREATE TABLE IF NOT EXISTS biometric_verification_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id TEXT NOT NULL UNIQUE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK (method IN ('FACE', 'FINGERPRINT')),
  provider_id TEXT NOT NULL,
  nonce_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN (
    'PENDING',
    'VERIFIED',
    'FAILED',
    'EXPIRED',
    'CANCELLED',
    'UNAVAILABLE'
  )),
  provider_response_ref TEXT,
  confidence_band TEXT CHECK (confidence_band IS NULL OR confidence_band IN ('LOW', 'MEDIUM', 'HIGH')),
  liveness_passed BOOLEAN,
  failure_reason TEXT,
  client_ip TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  verified_at TIMESTAMPTZ,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_biometric_sessions_student_status
  ON biometric_verification_sessions (student_id, status, expires_at DESC);

CREATE INDEX IF NOT EXISTS idx_biometric_sessions_tx_id
  ON biometric_verification_sessions (transaction_id);

-- 5. Non-biometric alternative verification exceptions (accessibility / opt-out)
CREATE TABLE IF NOT EXISTS biometric_verification_exceptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason_type TEXT NOT NULL CHECK (reason_type IN (
    'HARDWARE_UNAVAILABLE',
    'ACCESSIBILITY_OR_MEDICAL',
    'CONSENT_DECLINED',
    'PROVIDER_OUTAGE'
  )),
  note TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED')),
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  review_note TEXT,
  expires_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_biometric_exceptions_student_status
  ON biometric_verification_exceptions (student_id, status, created_at DESC);

-- 6. Additive biometric verification metadata on attendance_records
-- Stores ONLY transaction reference & method, NEVER raw images or templates.
ALTER TABLE attendance_records
  ADD COLUMN IF NOT EXISTS biometric_method TEXT,
  ADD COLUMN IF NOT EXISTS biometric_provider TEXT,
  ADD COLUMN IF NOT EXISTS biometric_transaction_id TEXT;
