-- ============================================================================
-- Migration 003: WebAuthn / FIDO2 Device Verification & Student Policy Controls
-- ============================================================================
-- Zero raw biometric data or private keys are ever stored.
-- Only public keys, credential IDs, metadata, replay counters, and audit state.

-- 1. Extend singleton school_settings with server-enforced WebAuthn policy defaults
ALTER TABLE school_settings
  ADD COLUMN IF NOT EXISTS webauthn_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS webauthn_require_uv BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS webauthn_enrollment_mode TEXT NOT NULL DEFAULT 'OPTIONAL',
  ADD COLUMN IF NOT EXISTS webauthn_allow_recovery BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS webauthn_require_consent BOOLEAN NOT NULL DEFAULT TRUE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_school_settings_webauthn_enrollment_mode'
  ) THEN
    ALTER TABLE school_settings
      ADD CONSTRAINT chk_school_settings_webauthn_enrollment_mode
      CHECK (webauthn_enrollment_mode IN ('OPTIONAL', 'RECOMMENDED', 'REQUIRED'));
  END IF;
END $$;

-- 2. Per-class WebAuthn policy overrides (nullable fields inherit global school_settings)
CREATE TABLE IF NOT EXISTS webauthn_class_policies (
  class_id UUID PRIMARY KEY REFERENCES classes(id) ON DELETE CASCADE,
  webauthn_enabled BOOLEAN,
  require_uv BOOLEAN,
  enrollment_mode TEXT CHECK (enrollment_mode IS NULL OR enrollment_mode IN ('OPTIONAL', 'RECOMMENDED', 'REQUIRED')),
  allow_recovery BOOLEAN,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Registered FIDO2 / WebAuthn platform passkey credentials
CREATE TABLE IF NOT EXISTS webauthn_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE,
  public_key TEXT NOT NULL,
  counter BIGINT NOT NULL DEFAULT 0,
  device_type TEXT NOT NULL DEFAULT 'singleDevice' CHECK (device_type IN ('singleDevice', 'multiDevice')),
  backed_up BOOLEAN NOT NULL DEFAULT FALSE,
  transports JSONB NOT NULL DEFAULT '[]'::jsonb,
  label TEXT NOT NULL DEFAULT 'Platform Authenticator',
  aaguid TEXT,
  consent_accepted_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES users(id) ON DELETE SET NULL,
  revocation_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webauthn_creds_user_active
  ON webauthn_credentials (user_id, revoked_at);

-- 4. Short-lived single-use cryptographic challenges (replay protection)
CREATE TABLE IF NOT EXISTS webauthn_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  challenge TEXT NOT NULL UNIQUE,
  purpose TEXT NOT NULL CHECK (purpose IN ('REGISTRATION', 'AUTHENTICATION')),
  rp_id TEXT NOT NULL,
  origin TEXT NOT NULL,
  client_ip TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webauthn_challenges_user_purpose
  ON webauthn_challenges (user_id, purpose, expires_at DESC);

-- 5. Approved recovery / non-biometric alternative requests (minor privacy & accessibility)
CREATE TABLE IF NOT EXISTS verification_recovery_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason_type TEXT NOT NULL CHECK (reason_type IN (
    'UNSUPPORTED_DEVICE',
    'LOST_DEVICE',
    'ACCESSIBILITY_OPT_OUT',
    'PARENT_CONSENT_OPT_OUT'
  )),
  note TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED')),
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  review_note TEXT,
  expires_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recovery_requests_student_status
  ON verification_recovery_requests (student_id, status, created_at DESC);

-- 6. Additive device verification metadata on attendance_records
ALTER TABLE attendance_records
  ADD COLUMN IF NOT EXISTS device_verification_method TEXT,
  ADD COLUMN IF NOT EXISTS webauthn_credential_id UUID REFERENCES webauthn_credentials(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS webauthn_uv_verified BOOLEAN NOT NULL DEFAULT FALSE;
