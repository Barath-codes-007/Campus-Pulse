import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
  type AuthenticatorTransport,
} from '@simplewebauthn/server';
import { query, withTransaction, type DbClient } from '../db';
import { recordAuditInTx } from '../audit';
import {
  AUTH_CHALLENGE_TTL_MS,
  MAX_CREDENTIALS_PER_STUDENT,
  REGISTRATION_CHALLENGE_TTL_MS,
  type RpConfig,
} from './config';

export type EnrollmentMode = 'OPTIONAL' | 'RECOMMENDED' | 'REQUIRED';

export interface EffectiveWebAuthnPolicy {
  enabled: boolean;
  requireUserVerification: boolean;
  enrollmentMode: EnrollmentMode;
  allowRecovery: boolean;
  requireConsent: boolean;
  source: 'GLOBAL' | 'CLASS_OVERRIDE';
}

export interface StoredCredentialSummary {
  id: string;
  credentialId: string;
  label: string;
  deviceType: string;
  backedUp: boolean;
  transports: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
  consentAcceptedAt: string | null;
}

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

function fromBase64Url(b64url: string): Uint8Array<ArrayBuffer> {
  const buf = Buffer.from(b64url, 'base64url');
  const ab = new ArrayBuffer(buf.byteLength);
  const view = new Uint8Array(ab);
  view.set(buf);
  return view;
}

function extractChallengeFromClientData(clientDataJSONB64Url: string): string | null {
  try {
    const json = Buffer.from(clientDataJSONB64Url, 'base64url').toString('utf8');
    const parsed = JSON.parse(json) as { challenge?: unknown };
    return typeof parsed.challenge === 'string' && parsed.challenge.length > 0
      ? parsed.challenge
      : null;
  } catch {
    return null;
  }
}

export async function resolveEffectiveWebAuthnPolicy(
  classId: string | null,
  client?: DbClient
): Promise<EffectiveWebAuthnPolicy> {
  const runQuery = <T extends Record<string, unknown>>(text: string, params?: unknown[]) =>
    client ? client.query<T>(text, params) : query<T>(text, params);

  const settingsRes = await runQuery<{
    webauthn_enabled: boolean;
    webauthn_require_uv: boolean;
    webauthn_enrollment_mode: EnrollmentMode;
    webauthn_allow_recovery: boolean;
    webauthn_require_consent: boolean;
  }>(
    `SELECT webauthn_enabled, webauthn_require_uv, webauthn_enrollment_mode,
            webauthn_allow_recovery, webauthn_require_consent
     FROM school_settings
     WHERE id = 1`
  );

  const g = settingsRes.rows[0] ?? {
    webauthn_enabled: false,
    webauthn_require_uv: true,
    webauthn_enrollment_mode: 'OPTIONAL' as EnrollmentMode,
    webauthn_allow_recovery: true,
    webauthn_require_consent: true,
  };

  if (!classId) {
    return {
      enabled: g.webauthn_enabled,
      requireUserVerification: g.webauthn_require_uv,
      enrollmentMode: g.webauthn_enrollment_mode,
      allowRecovery: g.webauthn_allow_recovery,
      requireConsent: g.webauthn_require_consent,
      source: 'GLOBAL',
    };
  }

  const classRes = await runQuery<{
    webauthn_enabled: boolean | null;
    require_uv: boolean | null;
    enrollment_mode: EnrollmentMode | null;
    allow_recovery: boolean | null;
  }>(
    `SELECT webauthn_enabled, require_uv, enrollment_mode, allow_recovery
     FROM webauthn_class_policies
     WHERE class_id = $1`,
    [classId]
  );

  const c = classRes.rows[0];
  if (!c) {
    return {
      enabled: g.webauthn_enabled,
      requireUserVerification: g.webauthn_require_uv,
      enrollmentMode: g.webauthn_enrollment_mode,
      allowRecovery: g.webauthn_allow_recovery,
      requireConsent: g.webauthn_require_consent,
      source: 'GLOBAL',
    };
  }

  return {
    enabled: c.webauthn_enabled ?? g.webauthn_enabled,
    requireUserVerification: c.require_uv ?? g.webauthn_require_uv,
    enrollmentMode: c.enrollment_mode ?? g.webauthn_enrollment_mode,
    allowRecovery: c.allow_recovery ?? g.webauthn_allow_recovery,
    requireConsent: g.webauthn_require_consent,
    source: 'CLASS_OVERRIDE',
  };
}

export async function listStudentCredentials(
  userId: string,
  includeRevoked = false,
  client?: DbClient
): Promise<StoredCredentialSummary[]> {
  const runQuery = <T extends Record<string, unknown>>(text: string, params?: unknown[]) =>
    client ? client.query<T>(text, params) : query<T>(text, params);

  const sql = includeRevoked
    ? `SELECT id, credential_id, label, device_type, backed_up, transports,
              created_at, last_used_at, revoked_at, revocation_reason, consent_accepted_at
       FROM webauthn_credentials
       WHERE user_id = $1
       ORDER BY revoked_at IS NOT NULL ASC, created_at DESC`
    : `SELECT id, credential_id, label, device_type, backed_up, transports,
              created_at, last_used_at, revoked_at, revocation_reason, consent_accepted_at
       FROM webauthn_credentials
       WHERE user_id = $1 AND revoked_at IS NULL
       ORDER BY created_at DESC`;

  const res = await runQuery<{
    id: string;
    credential_id: string;
    label: string;
    device_type: string;
    backed_up: boolean;
    transports: string[] | null;
    created_at: string | Date;
    last_used_at: string | Date | null;
    revoked_at: string | Date | null;
    revocation_reason: string | null;
    consent_accepted_at: string | Date | null;
  }>(sql, [userId]);

  const toIso = (v: string | Date | null) =>
    v ? (v instanceof Date ? v.toISOString() : new Date(v).toISOString()) : null;

  return res.rows.map((r) => ({
    id: r.id,
    credentialId: r.credential_id,
    label: r.label,
    deviceType: r.device_type,
    backedUp: r.backed_up,
    transports: Array.isArray(r.transports) ? r.transports : [],
    createdAt: toIso(r.created_at) ?? new Date().toISOString(),
    lastUsedAt: toIso(r.last_used_at),
    revokedAt: toIso(r.revoked_at),
    revocationReason: r.revocation_reason,
    consentAcceptedAt: toIso(r.consent_accepted_at),
  }));
}

export async function hasActiveApprovedRecovery(
  studentId: string,
  client?: DbClient
): Promise<{ approved: boolean; requestId?: string; reasonType?: string; expiresAt?: string | null }> {
  const runQuery = <T extends Record<string, unknown>>(text: string, params?: unknown[]) =>
    client ? client.query<T>(text, params) : query<T>(text, params);

  const res = await runQuery<{
    id: string;
    reason_type: string;
    expires_at: string | Date | null;
  }>(
    `SELECT id, reason_type, expires_at
     FROM verification_recovery_requests
     WHERE student_id = $1
       AND status = 'APPROVED'
       AND (expires_at IS NULL OR expires_at > NOW())
     ORDER BY reviewed_at DESC NULLS LAST, created_at DESC
     LIMIT 1`,
    [studentId]
  );

  const row = res.rows[0];
  if (!row) return { approved: false };
  return {
    approved: true,
    requestId: row.id,
    reasonType: row.reason_type,
    expiresAt: row.expires_at
      ? row.expires_at instanceof Date
        ? row.expires_at.toISOString()
        : new Date(row.expires_at).toISOString()
      : null,
  };
}

export async function beginStudentPasskeyRegistration(params: {
  userId: string;
  email: string;
  fullName: string;
  classId: string | null;
  rp: RpConfig;
  clientIp: string;
}) {
  const policy = await resolveEffectiveWebAuthnPolicy(params.classId);
  const existing = await listStudentCredentials(params.userId, false);

  if (existing.length >= MAX_CREDENTIALS_PER_STUDENT) {
    return {
      ok: false as const,
      status: 400,
      code: 'CREDENTIAL_LIMIT_REACHED',
      message: `Maximum of ${MAX_CREDENTIALS_PER_STUDENT} active device credentials reached. Remove an old device first.`,
    };
  }

  const userIDBytes = new TextEncoder().encode(params.userId);
  const options = await generateRegistrationOptions({
    rpName: params.rp.rpName,
    rpID: params.rp.rpID,
    userID: userIDBytes,
    userName: params.email,
    userDisplayName: params.fullName,
    attestationType: 'none',
    timeout: 60_000,
    excludeCredentials: existing.map((c) => ({
      id: c.credentialId,
      transports: c.transports as AuthenticatorTransport[],
    })),
    authenticatorSelection: {
      authenticatorAttachment: 'platform',
      residentKey: 'preferred',
      userVerification: policy.requireUserVerification ? 'required' : 'preferred',
    },
  });

  const expiresAt = new Date(Date.now() + REGISTRATION_CHALLENGE_TTL_MS);
  await withTransaction(async (client) => {
    // Cleanup expired challenges opportunistically for this user
    await client.query(
      `DELETE FROM webauthn_challenges WHERE user_id = $1 AND expires_at < NOW()`,
      [params.userId]
    );
    await client.query(
      `INSERT INTO webauthn_challenges (user_id, challenge, purpose, rp_id, origin, client_ip, expires_at)
       VALUES ($1, $2, 'REGISTRATION', $3, $4, $5, $6)`,
      [
        params.userId,
        options.challenge,
        params.rp.rpID,
        params.rp.expectedOrigin,
        params.clientIp,
        expiresAt.toISOString(),
      ]
    );
  });

  return {
    ok: true as const,
    status: 200,
    options,
    policy,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function completeStudentPasskeyRegistration(params: {
  userId: string;
  classId: string | null;
  response: RegistrationResponseJSON;
  label: string;
  consentAccepted: boolean;
  rp: RpConfig;
  clientIp: string;
}) {
  const policy = await resolveEffectiveWebAuthnPolicy(params.classId);
  if (policy.requireConsent && !params.consentAccepted) {
    return {
      ok: false as const,
      status: 400,
      code: 'CONSENT_REQUIRED',
      message: 'Please review and confirm the privacy notice before enrolling a device authenticator.',
    };
  }

  const presentedChallenge = extractChallengeFromClientData(params.response.response.clientDataJSON);
  if (!presentedChallenge) {
    return {
      ok: false as const,
      status: 400,
      code: 'MALFORMED_CLIENT_DATA',
      message: 'Invalid WebAuthn registration response.',
    };
  }

  return withTransaction(async (client) => {
    // Atomically consume single-use challenge before verification (blocks replay races)
    const chRes = await client.query<{
      id: string;
      challenge: string;
      rp_id: string;
      origin: string;
      expires_at: string | Date;
      consumed_at: string | Date | null;
    }>(
      `UPDATE webauthn_challenges
       SET consumed_at = NOW()
       WHERE user_id = $1
         AND challenge = $2
         AND purpose = 'REGISTRATION'
         AND consumed_at IS NULL
         AND expires_at > NOW()
       RETURNING id, challenge, rp_id, origin, expires_at, consumed_at`,
      [params.userId, presentedChallenge]
    );

    const chRow = chRes.rows[0];
    if (!chRow) {
      await recordAuditInTx(client, {
        actorUserId: params.userId,
        actorRole: 'STUDENT',
        action: 'WEBAUTHN_ENROLLMENT_FAILED',
        targetType: 'user',
        targetId: params.userId,
        status: 'BLOCKED',
        ipAddress: params.clientIp,
        metadata: { reason: 'Invalid, expired, or already-used registration challenge' },
      });
      return {
        ok: false as const,
        status: 400,
        code: 'INVALID_OR_EXPIRED_CHALLENGE',
        message: 'Registration challenge is invalid, expired, or has already been used.',
      };
    }

    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response: params.response,
        expectedChallenge: chRow.challenge,
        expectedOrigin: chRow.origin,
        expectedRPID: chRow.rp_id,
        requireUserVerification: policy.requireUserVerification,
      });
    } catch (err) {
      await recordAuditInTx(client, {
        actorUserId: params.userId,
        actorRole: 'STUDENT',
        action: 'WEBAUTHN_ENROLLMENT_FAILED',
        targetType: 'user',
        targetId: params.userId,
        status: 'FAILURE',
        ipAddress: params.clientIp,
        metadata: { reason: err instanceof Error ? err.message : 'Verification error' },
      });
      return {
        ok: false as const,
        status: 400,
        code: 'REGISTRATION_VERIFICATION_FAILED',
        message: err instanceof Error ? err.message : 'Passkey registration verification failed.',
      };
    }

    if (!verification.verified || !verification.registrationInfo) {
      return {
        ok: false as const,
        status: 400,
        code: 'REGISTRATION_NOT_VERIFIED',
        message: 'Device authenticator verification did not succeed.',
      };
    }

    const { credential, credentialDeviceType, credentialBackedUp, aaguid, userVerified } =
      verification.registrationInfo;

    const cleanLabel = params.label.trim().slice(0, 64) || 'Platform Authenticator';
    const transports = Array.isArray(credential.transports) ? credential.transports : [];

    // Ensure credentialId is not already registered globally
    const dupCheck = await client.query<{ id: string }>(
      'SELECT id FROM webauthn_credentials WHERE credential_id = $1 LIMIT 1',
      [credential.id]
    );
    if (dupCheck.rows[0]) {
      return {
        ok: false as const,
        status: 409,
        code: 'CREDENTIAL_ALREADY_REGISTERED',
        message: 'This device authenticator is already enrolled.',
      };
    }

    const insertRes = await client.query<{ id: string; created_at: string | Date }>(
      `INSERT INTO webauthn_credentials
        (user_id, credential_id, public_key, counter, device_type, backed_up, transports, label, aaguid, consent_accepted_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10)
       RETURNING id, created_at`,
      [
        params.userId,
        credential.id,
        toBase64Url(credential.publicKey),
        credential.counter,
        credentialDeviceType,
        credentialBackedUp,
        JSON.stringify(transports),
        cleanLabel,
        aaguid || null,
        params.consentAccepted ? new Date().toISOString() : null,
      ]
    );

    const inserted = insertRes.rows[0]!;
    await recordAuditInTx(client, {
      actorUserId: params.userId,
      actorRole: 'STUDENT',
      action: 'WEBAUTHN_CREDENTIAL_ENROLLED',
      targetType: 'webauthn_credential',
      targetId: inserted.id,
      status: 'SUCCESS',
      ipAddress: params.clientIp,
      metadata: {
        label: cleanLabel,
        deviceType: credentialDeviceType,
        backedUp: credentialBackedUp,
        userVerified,
        // Never log raw keys, biometrics, or attestation blobs
      },
    });

    return {
      ok: true as const,
      status: 201,
      credential: {
        id: inserted.id,
        label: cleanLabel,
        deviceType: credentialDeviceType,
        backedUp: credentialBackedUp,
        userVerified,
        createdAt:
          inserted.created_at instanceof Date
            ? inserted.created_at.toISOString()
            : new Date(inserted.created_at).toISOString(),
      },
    };
  });
}

export async function beginAttendanceAssertionChallenge(params: {
  userId: string;
  studentId: string;
  classId: string;
  rp: RpConfig;
  clientIp: string;
}) {
  const policy = await resolveEffectiveWebAuthnPolicy(params.classId);
  const credentials = await listStudentCredentials(params.userId, false);
  const recovery = await hasActiveApprovedRecovery(params.studentId);

  if (credentials.length === 0) {
    return {
      ok: false as const,
      status: 409,
      code: 'NO_CREDENTIAL_ENROLLED',
      message: 'No device authenticator is enrolled yet. Enroll a passkey in Device Verification settings or request an approved recovery exception.',
      policy,
      recoveryApproved: recovery.approved,
    };
  }

  const options = await generateAuthenticationOptions({
    rpID: params.rp.rpID,
    timeout: 60_000,
    userVerification: policy.requireUserVerification ? 'required' : 'preferred',
    allowCredentials: credentials.map((c) => ({
      id: c.credentialId,
      transports: c.transports as AuthenticatorTransport[],
    })),
  });

  const expiresAt = new Date(Date.now() + AUTH_CHALLENGE_TTL_MS);
  await withTransaction(async (client) => {
    await client.query(
      `DELETE FROM webauthn_challenges WHERE user_id = $1 AND expires_at < NOW()`,
      [params.userId]
    );
    await client.query(
      `INSERT INTO webauthn_challenges (user_id, challenge, purpose, rp_id, origin, client_ip, expires_at)
       VALUES ($1, $2, 'AUTHENTICATION', $3, $4, $5, $6)`,
      [
        params.userId,
        options.challenge,
        params.rp.rpID,
        params.rp.expectedOrigin,
        params.clientIp,
        expiresAt.toISOString(),
      ]
    );
  });

  return {
    ok: true as const,
    status: 200,
    options,
    policy,
    expiresAt: expiresAt.toISOString(),
  };
}

export interface AssertionVerificationResult {
  ok: boolean;
  code?: string;
  message?: string;
  credentialRowId?: string;
  uvVerified?: boolean;
  method?: 'WEBAUTHN_UV' | 'WEBAUTHN_UP';
}

export async function verifyAttendanceAssertionInTx(
  client: DbClient,
  params: {
    userId: string;
    studentId: string;
    response: AuthenticationResponseJSON;
    requireUserVerification: boolean;
    clientIp: string;
  }
): Promise<AssertionVerificationResult> {
  const presentedChallenge = extractChallengeFromClientData(params.response.response.clientDataJSON);
  if (!presentedChallenge) {
    return {
      ok: false,
      code: 'WEBAUTHN_MALFORMED',
      message: 'Malformed WebAuthn assertion payload.',
    };
  }

  // Atomically consume short-lived challenge (single-use, replay-proof)
  const chRes = await client.query<{
    id: string;
    challenge: string;
    rp_id: string;
    origin: string;
  }>(
    `UPDATE webauthn_challenges
     SET consumed_at = NOW()
     WHERE user_id = $1
       AND challenge = $2
       AND purpose = 'AUTHENTICATION'
       AND consumed_at IS NULL
       AND expires_at > NOW()
     RETURNING id, challenge, rp_id, origin`,
    [params.userId, presentedChallenge]
  );

  const chRow = chRes.rows[0];
  if (!chRow) {
    await recordAuditInTx(client, {
      actorUserId: params.userId,
      actorRole: 'STUDENT',
      action: 'WEBAUTHN_ASSERTION_FAILED',
      targetType: 'student',
      targetId: params.studentId,
      status: 'BLOCKED',
      ipAddress: params.clientIp,
      metadata: { reason: 'Expired, invalid, or replayed authentication challenge' },
    });
    return {
      ok: false,
      code: 'WEBAUTHN_CHALLENGE_EXPIRED',
      message: 'Device verification challenge expired or was already used. Please try again.',
    };
  }

  // Lock credential row belonging STRICTLY to this authenticated student
  const credRes = await client.query<{
    id: string;
    credential_id: string;
    public_key: string;
    counter: string | number;
    transports: string[] | null;
    revoked_at: string | Date | null;
  }>(
    `SELECT id, credential_id, public_key, counter, transports, revoked_at
     FROM webauthn_credentials
     WHERE user_id = $1 AND credential_id = $2
     FOR UPDATE`,
    [params.userId, params.response.id]
  );

  const credRow = credRes.rows[0];
  if (!credRow || credRow.revoked_at) {
    await recordAuditInTx(client, {
      actorUserId: params.userId,
      actorRole: 'STUDENT',
      action: 'WEBAUTHN_ASSERTION_FAILED',
      targetType: 'student',
      targetId: params.studentId,
      status: 'BLOCKED',
      ipAddress: params.clientIp,
      metadata: { reason: credRow?.revoked_at ? 'Revoked credential' : 'Unknown credential for student' },
    });
    return {
      ok: false,
      code: 'WEBAUTHN_CREDENTIAL_INVALID',
      message: 'This device authenticator is revoked or not associated with your account.',
    };
  }

  const storedCounter = Number(credRow.counter);
  let verifiedResult;
  try {
    verifiedResult = await verifyAuthenticationResponse({
      response: params.response,
      expectedChallenge: chRow.challenge,
      expectedOrigin: chRow.origin,
      expectedRPID: chRow.rp_id,
      requireUserVerification: params.requireUserVerification,
      credential: {
        id: credRow.credential_id,
        publicKey: fromBase64Url(credRow.public_key),
        counter: storedCounter,
        transports: (Array.isArray(credRow.transports)
          ? credRow.transports
          : []) as AuthenticatorTransport[],
      },
    });
  } catch (err) {
    await recordAuditInTx(client, {
      actorUserId: params.userId,
      actorRole: 'STUDENT',
      action: 'WEBAUTHN_ASSERTION_FAILED',
      targetType: 'student',
      targetId: params.studentId,
      status: 'FAILURE',
      ipAddress: params.clientIp,
      metadata: { reason: err instanceof Error ? err.message : 'Signature verification failed' },
    });
    return {
      ok: false,
      code: 'WEBAUTHN_VERIFICATION_FAILED',
      message: err instanceof Error ? err.message : 'Cryptographic device verification failed.',
    };
  }

  if (!verifiedResult.verified) {
    await recordAuditInTx(client, {
      actorUserId: params.userId,
      actorRole: 'STUDENT',
      action: 'WEBAUTHN_ASSERTION_FAILED',
      targetType: 'student',
      targetId: params.studentId,
      status: 'FAILURE',
      ipAddress: params.clientIp,
      metadata: { reason: 'Assertion signature or flags invalid' },
    });
    return {
      ok: false,
      code: 'WEBAUTHN_VERIFICATION_FAILED',
      message: 'Device verification assertion was rejected.',
    };
  }

  const newCounter = verifiedResult.authenticationInfo.newCounter;
  // Replay / cloned authenticator check (when authenticator reports non-zero counter)
  if ((storedCounter > 0 || newCounter > 0) && newCounter <= storedCounter) {
    await recordAuditInTx(client, {
      actorUserId: params.userId,
      actorRole: 'STUDENT',
      action: 'WEBAUTHN_REPLAY_DETECTED',
      targetType: 'webauthn_credential',
      targetId: credRow.id,
      status: 'BLOCKED',
      ipAddress: params.clientIp,
      metadata: { storedCounter, newCounter },
    });
    return {
      ok: false,
      code: 'WEBAUTHN_REPLAY_DETECTED',
      message: 'Security check failed: authenticator counter did not advance. Contact administration.',
    };
  }

  await client.query(
    `UPDATE webauthn_credentials
     SET counter = $1,
         backed_up = $2,
         last_used_at = NOW()
     WHERE id = $3`,
    [newCounter, verifiedResult.authenticationInfo.credentialBackedUp, credRow.id]
  );

  const uvVerified = Boolean(verifiedResult.authenticationInfo.userVerified);
  return {
    ok: true,
    credentialRowId: credRow.id,
    uvVerified,
    method: uvVerified ? 'WEBAUTHN_UV' : 'WEBAUTHN_UP',
  };
}
