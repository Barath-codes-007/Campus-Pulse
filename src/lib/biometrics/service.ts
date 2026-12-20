import { query, withTransaction, type DbClient } from '../db';
import { recordAuditInTx } from '../audit';
import { encryptSecret } from '../security/crypto';
import {
  generateBiometricTransaction,
  hashBiometricNonce,
  resolveBiometricProvider,
  verifyProviderAttestationSignature,
} from './providers';
import { inspectBiometricProvidersHealth, listAdapterCatalog } from './adapters/registry';
import {
  derivePolicyCase,
  type BiometricConfigAuditRecord,
  type BiometricConsentRecord,
  type BiometricEnrollmentStatus,
  type BiometricExceptionRecord,
  type BiometricMethod,
  type BiometricPolicy,
  type BiometricProviderCallbackPayload,
  type BiometricSessionSummary,
  type StudentBiometricEnrollmentSummary,
} from './types';

function executor(client?: DbClient) {
  return client ?? { query };
}

export const ACTIVATION_UNAVAILABLE_ERROR =
  'Cannot activate this verification method. Required API or hardware is unavailable.';

export async function getBiometricPolicy(client?: DbClient): Promise<BiometricPolicy> {
  const res = await executor(client).query<{
    face_verification_enabled: boolean;
    fingerprint_verification_enabled: boolean;
    require_biometric_for_attendance: boolean;
    require_explicit_consent: boolean;
    allow_alternative_verification: boolean;
    require_admin_enrolment: boolean;
    session_ttl_seconds: number;
    retention_days: number;
    consent_policy_version: string;
    last_config_reason: string | null;
  }>(
    `SELECT face_verification_enabled, fingerprint_verification_enabled,
            require_biometric_for_attendance, require_explicit_consent,
            allow_alternative_verification, require_admin_enrolment,
            session_ttl_seconds, retention_days, consent_policy_version,
            last_config_reason
     FROM biometric_verification_policy
     WHERE id = 1`
  );
  const row = res.rows[0];
  if (!row) {
    return {
      faceVerificationEnabled: false,
      fingerprintVerificationEnabled: false,
      requireBiometricForAttendance: false,
      requireExplicitConsent: true,
      allowAlternativeVerification: true,
      requireAdminEnrolment: true,
      sessionTtlSeconds: 180,
      retentionDays: 365,
      consentPolicyVersion: '2026.1',
      lastConfigReason: null,
    };
  }
  return {
    faceVerificationEnabled: Boolean(row.face_verification_enabled),
    fingerprintVerificationEnabled: Boolean(row.fingerprint_verification_enabled),
    requireBiometricForAttendance: Boolean(row.require_biometric_for_attendance),
    requireExplicitConsent: Boolean(row.require_explicit_consent),
    allowAlternativeVerification: Boolean(row.allow_alternative_verification),
    requireAdminEnrolment: row.require_admin_enrolment !== false,
    sessionTtlSeconds: Number(row.session_ttl_seconds ?? 180),
    retentionDays: Number(row.retention_days ?? 365),
    consentPolicyVersion: row.consent_policy_version ?? '2026.1',
    lastConfigReason: row.last_config_reason ?? null,
  };
}

async function recordConfigAuditInTx(
  client: DbClient,
  params: {
    adminUserId: string;
    adminRole: string;
    settingChanged: string;
    previousValue: string;
    newValue: string;
    reason: string;
    ipAddress: string;
  }
) {
  await client.query(
    `INSERT INTO biometric_config_audit
       (admin_user_id, admin_role, setting_changed, previous_value, new_value, reason, ip_address)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      params.adminUserId,
      params.adminRole,
      params.settingChanged,
      params.previousValue,
      params.newValue,
      params.reason,
      params.ipAddress,
    ]
  );
}

/**
 * Updates biometric policy with strict activation validation.
 * Attempting to enable FACE or FINGERPRINT when its required API/provider or
 * hardware is UNAVAILABLE is rejected without changing the stored setting.
 * Records every change in both `biometric_config_audit` and SHA-256 `audit_logs`.
 */
export async function updateBiometricPolicy(params: {
  actorUserId: string;
  actorRole: string;
  ipAddress: string;
  reason?: string;
  liveProbe?: boolean;
  patch: Partial<{
    faceVerificationEnabled: boolean;
    fingerprintVerificationEnabled: boolean;
    requireBiometricForAttendance: boolean;
    requireExplicitConsent: boolean;
    allowAlternativeVerification: boolean;
    requireAdminEnrolment: boolean;
    sessionTtlSeconds: number;
    retentionDays: number;
  }>;
}): Promise<{ ok: boolean; code?: string; message?: string; policy?: BiometricPolicy }> {
  const healthChecks = await inspectBiometricProvidersHealth({
    liveProbe: params.liveProbe !== false,
  });
  const faceHealth = healthChecks.find((p) => p.method === 'FACE')!;
  const fpHealth = healthChecks.find((p) => p.method === 'FINGERPRINT')!;
  const reason = (params.reason ?? 'Administrator biometric policy update').trim();

  return withTransaction(async (client) => {
    const current = await getBiometricPolicy(client);
    const next: BiometricPolicy = {
      ...current,
      ...params.patch,
      sessionTtlSeconds: Math.min(
        600,
        Math.max(30, params.patch.sessionTtlSeconds ?? current.sessionTtlSeconds)
      ),
      retentionDays: Math.min(
        1825,
        Math.max(30, params.patch.retentionDays ?? current.retentionDays)
      ),
      lastConfigReason: reason,
    };

    // Strict Activation Rule: cannot enable FACE if unavailable
    if (params.patch.faceVerificationEnabled === true && !current.faceVerificationEnabled) {
      if (faceHealth.availability !== 'AVAILABLE' || faceHealth.state !== 'READY') {
        await recordAuditInTx(client, {
          actorUserId: params.actorUserId,
          actorRole: params.actorRole,
          action: 'BIOMETRIC_ACTIVATION_BLOCKED',
          targetType: 'biometric_policy',
          targetId: 'FACE',
          status: 'BLOCKED',
          ipAddress: params.ipAddress,
          metadata: { method: 'FACE', reason: faceHealth.reason ?? faceHealth.statusMessage },
        });
        return {
          ok: false,
          code: 'METHOD_UNAVAILABLE',
          message: ACTIVATION_UNAVAILABLE_ERROR,
        };
      }
    }

    // Strict Activation Rule: cannot enable FINGERPRINT if unavailable
    if (
      params.patch.fingerprintVerificationEnabled === true &&
      !current.fingerprintVerificationEnabled
    ) {
      if (fpHealth.availability !== 'AVAILABLE' || fpHealth.state !== 'READY') {
        await recordAuditInTx(client, {
          actorUserId: params.actorUserId,
          actorRole: params.actorRole,
          action: 'BIOMETRIC_ACTIVATION_BLOCKED',
          targetType: 'biometric_policy',
          targetId: 'FINGERPRINT',
          status: 'BLOCKED',
          ipAddress: params.ipAddress,
          metadata: { method: 'FINGERPRINT', reason: fpHealth.reason ?? fpHealth.statusMessage },
        });
        return {
          ok: false,
          code: 'METHOD_UNAVAILABLE',
          message: ACTIVATION_UNAVAILABLE_ERROR,
        };
      }
    }

    // Auto-derive mandatory flag if admin explicitly toggles methods without overriding requireBiometricForAttendance
    if (params.patch.requireBiometricForAttendance === true) {
      const faceReady = next.faceVerificationEnabled && faceHealth.availability === 'AVAILABLE';
      const fpReady = next.fingerprintVerificationEnabled && fpHealth.availability === 'AVAILABLE';
      if (!faceReady && !fpReady) {
        return {
          ok: false,
          code: 'NO_READY_PROVIDER',
          message: ACTIVATION_UNAVAILABLE_ERROR,
        };
      }
    }

    await client.query(
      `UPDATE biometric_verification_policy
       SET face_verification_enabled = $1,
           fingerprint_verification_enabled = $2,
           require_biometric_for_attendance = $3,
           require_explicit_consent = $4,
           allow_alternative_verification = $5,
           require_admin_enrolment = $6,
           session_ttl_seconds = $7,
           retention_days = $8,
           last_config_reason = $9,
           updated_by = $10,
           updated_at = NOW()
       WHERE id = 1`,
      [
        next.faceVerificationEnabled,
        next.fingerprintVerificationEnabled,
        next.requireBiometricForAttendance,
        next.requireExplicitConsent,
        next.allowAlternativeVerification,
        next.requireAdminEnrolment,
        next.sessionTtlSeconds,
        next.retentionDays,
        reason,
        params.actorUserId,
      ]
    );

    const trackedKeys: (keyof BiometricPolicy)[] = [
      'faceVerificationEnabled',
      'fingerprintVerificationEnabled',
      'requireBiometricForAttendance',
      'requireExplicitConsent',
      'allowAlternativeVerification',
      'requireAdminEnrolment',
      'sessionTtlSeconds',
      'retentionDays',
    ];
    for (const key of trackedKeys) {
      if (String(current[key]) !== String(next[key])) {
        await recordConfigAuditInTx(client, {
          adminUserId: params.actorUserId,
          adminRole: params.actorRole,
          settingChanged: key,
          previousValue: String(current[key]),
          newValue: String(next[key]),
          reason,
          ipAddress: params.ipAddress,
        });
      }
    }

    await recordAuditInTx(client, {
      actorUserId: params.actorUserId,
      actorRole: params.actorRole,
      action: 'BIOMETRIC_POLICY_UPDATED',
      targetType: 'biometric_policy',
      targetId: '1',
      status: 'SUCCESS',
      ipAddress: params.ipAddress,
      metadata: { policyCase: derivePolicyCase(next), reason, ...next },
    });

    return { ok: true, policy: next };
  });
}

export async function listBiometricConfigAudit(limit = 50): Promise<BiometricConfigAuditRecord[]> {
  const res = await query<{
    id: string;
    admin_user_id: string | null;
    admin_name: string | null;
    admin_email: string | null;
    admin_role: string;
    setting_changed: string;
    previous_value: string;
    new_value: string;
    reason: string;
    ip_address: string | null;
    created_at: string | Date;
  }>(
    `SELECT a.id, a.admin_user_id, u.full_name AS admin_name, u.email AS admin_email,
            a.admin_role, a.setting_changed, a.previous_value, a.new_value,
            a.reason, a.ip_address, a.created_at
     FROM biometric_config_audit a
     LEFT JOIN users u ON u.id = a.admin_user_id
     ORDER BY a.created_at DESC
     LIMIT $1`,
    [Math.min(200, Math.max(1, limit))]
  );
  return res.rows.map((r) => ({
    id: r.id,
    adminUserId: r.admin_user_id,
    adminName: r.admin_name,
    adminEmail: r.admin_email,
    adminRole: r.admin_role,
    settingChanged: r.setting_changed,
    previousValue: r.previous_value,
    newValue: r.new_value,
    reason: r.reason,
    ipAddress: r.ip_address,
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

/**
 * Lists all students from the real database alongside their face/fingerprint
 * enrolment status and verification status. NEVER selects or exposes raw
 * biometric images, templates, or encrypted provider references.
 */
export async function listStudentBiometricRecords(
  search = ''
): Promise<StudentBiometricEnrollmentSummary[]> {
  const trimmed = search.trim();
  const params: unknown[] = [];
  let where = 'WHERE u.is_active = TRUE';
  if (trimmed) {
    params.push(`%${trimmed}%`);
    where += ` AND (u.full_name ILIKE $1 OR s.admission_number ILIKE $1 OR c.name ILIKE $1)`;
  }

  const res = await query<{
    student_id: string;
    admission_number: string;
    student_name: string;
    class_name: string;
    section_name: string;
    face_status: BiometricEnrollmentStatus | null;
    face_provider_id: string | null;
    face_enrolled_at: string | Date | null;
    face_updated_at: string | Date | null;
    face_last_verified_at: string | Date | null;
    face_last_verification_status: string | null;
    face_consent: boolean | null;
    fp_status: BiometricEnrollmentStatus | null;
    fp_provider_id: string | null;
    fp_enrolled_at: string | Date | null;
    fp_updated_at: string | Date | null;
    fp_last_verified_at: string | Date | null;
    fp_last_verification_status: string | null;
    fp_consent: boolean | null;
    exception_status: string | null;
  }>(
    `SELECT s.id AS student_id,
            s.admission_number,
            u.full_name AS student_name,
            c.name AS class_name,
            sec.name AS section_name,
            ef.status AS face_status,
            ef.provider_id AS face_provider_id,
            ef.enrolled_at AS face_enrolled_at,
            ef.updated_at AS face_updated_at,
            ef.last_verified_at AS face_last_verified_at,
            ef.last_verification_status AS face_last_verification_status,
            (cf.consented AND cf.revoked_at IS NULL) AS face_consent,
            ep.status AS fp_status,
            ep.provider_id AS fp_provider_id,
            ep.enrolled_at AS fp_enrolled_at,
            ep.updated_at AS fp_updated_at,
            ep.last_verified_at AS fp_last_verified_at,
            ep.last_verification_status AS fp_last_verification_status,
            (cp.consented AND cp.revoked_at IS NULL) AS fp_consent,
            (
              SELECT e.status
              FROM biometric_verification_exceptions e
              WHERE e.student_id = s.id AND e.status = 'APPROVED'
                AND (e.expires_at IS NULL OR e.expires_at > NOW())
              ORDER BY e.reviewed_at DESC NULLS LAST
              LIMIT 1
            ) AS exception_status
     FROM students s
     JOIN users u ON u.id = s.user_id
     JOIN classes c ON c.id = s.class_id
     JOIN sections sec ON sec.id = s.section_id
     LEFT JOIN student_biometric_enrollments ef
       ON ef.student_id = s.id AND ef.method = 'FACE'
     LEFT JOIN student_biometric_enrollments ep
       ON ep.student_id = s.id AND ep.method = 'FINGERPRINT'
     LEFT JOIN biometric_verification_consents cf
       ON cf.student_id = s.id AND cf.method = 'FACE'
     LEFT JOIN biometric_verification_consents cp
       ON cp.student_id = s.id AND cp.method = 'FINGERPRINT'
     ${where}
     ORDER BY u.full_name ASC
     LIMIT 250`,
    params
  );

  const policy = await getBiometricPolicy();

  return res.rows.map((r) => {
    const faceStatus: BiometricEnrollmentStatus = r.face_status ?? 'NOT_ENROLLED';
    const fpStatus: BiometricEnrollmentStatus = r.fp_status ?? 'NOT_ENROLLED';
    const fUpd = r.face_updated_at ? new Date(r.face_updated_at).getTime() : 0;
    const pUpd = r.fp_updated_at ? new Date(r.fp_updated_at).getTime() : 0;
    const latestMs = Math.max(fUpd, pUpd);

    let overall = 'STANDARD_WIFI';
    if (r.exception_status === 'APPROVED') {
      overall = 'EXCEPTION_APPROVED';
    } else if (policy.faceVerificationEnabled && policy.fingerprintVerificationEnabled) {
      overall =
        faceStatus === 'ACTIVE' && fpStatus === 'ACTIVE'
          ? 'READY'
          : 'ENROLMENT_REQUIRED';
    } else if (policy.faceVerificationEnabled) {
      overall = faceStatus === 'ACTIVE' ? 'READY' : 'ENROLMENT_REQUIRED';
    } else if (policy.fingerprintVerificationEnabled) {
      overall = fpStatus === 'ACTIVE' ? 'READY' : 'ENROLMENT_REQUIRED';
    } else if (faceStatus === 'ACTIVE' || fpStatus === 'ACTIVE') {
      overall = 'ENROLLED_INACTIVE';
    }

    return {
      studentId: r.student_id,
      admissionNumber: r.admission_number,
      studentName: r.student_name,
      className: r.class_name,
      sectionName: r.section_name,
      faceStatus,
      faceProviderId: r.face_provider_id,
      faceEnrolledAt: r.face_enrolled_at ? new Date(r.face_enrolled_at).toISOString() : null,
      faceUpdatedAt: r.face_updated_at ? new Date(r.face_updated_at).toISOString() : null,
      faceLastVerifiedAt: r.face_last_verified_at
        ? new Date(r.face_last_verified_at).toISOString()
        : null,
      faceLastVerificationStatus: r.face_last_verification_status,
      faceConsentGranted: Boolean(r.face_consent),
      fingerprintStatus: fpStatus,
      fingerprintProviderId: r.fp_provider_id,
      fingerprintEnrolledAt: r.fp_enrolled_at ? new Date(r.fp_enrolled_at).toISOString() : null,
      fingerprintUpdatedAt: r.fp_updated_at ? new Date(r.fp_updated_at).toISOString() : null,
      fingerprintLastVerifiedAt: r.fp_last_verified_at
        ? new Date(r.fp_last_verified_at).toISOString()
        : null,
      fingerprintLastVerificationStatus: r.fp_last_verification_status,
      fingerprintConsentGranted: Boolean(r.fp_consent),
      lastEnrolmentUpdate: latestMs > 0 ? new Date(latestMs).toISOString() : null,
      overallVerificationStatus: overall,
      activeExceptionStatus: r.exception_status,
    };
  });
}

/**
 * Admin-only student biometric enrolment / update.
 * NEVER creates fake enrolments when provider or hardware is unavailable.
 * Stores ONLY an AES-256-GCM encrypted opaque provider-managed reference ID.
 */
export async function adminEnrolStudentBiometric(params: {
  studentId: string;
  method: BiometricMethod;
  providerReference: string;
  identityVerifiedMethod: string;
  consentConfirmed: boolean;
  reason: string;
  actorUserId: string;
  actorRole: string;
  ipAddress: string;
  liveProbe?: boolean;
}): Promise<{ ok: boolean; httpStatus: number; code: string; message: string }> {
  if (params.actorRole !== 'SUPER_ADMIN' && params.actorRole !== 'ADMIN') {
    return {
      ok: false,
      httpStatus: 403,
      code: 'FORBIDDEN',
      message: 'Only authorized administrators may enrol or update student biometrics.',
    };
  }
  if (!params.consentConfirmed) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'CONSENT_NOT_VERIFIED',
      message: 'Confirmed student/guardian biometric consent is required prior to enrolment.',
    };
  }

  const healthList = await inspectBiometricProvidersHealth({
    liveProbe: params.liveProbe !== false,
  });
  const provider = healthList.find((p) => p.method === params.method)!;
  if (provider.availability !== 'AVAILABLE' || provider.state !== 'READY') {
    await withTransaction(async (client) => {
      await recordAuditInTx(client, {
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        action: 'BIOMETRIC_ENROLMENT_BLOCKED_UNAVAILABLE',
        targetType: 'student',
        targetId: params.studentId,
        status: 'BLOCKED',
        ipAddress: params.ipAddress,
        metadata: { method: params.method, reason: provider.reason ?? provider.statusMessage },
      });
    });
    return {
      ok: false,
      httpStatus: 503,
      code: 'PROVIDER_UNAVAILABLE',
      message: `${params.method === 'FACE' ? 'Face' : 'Fingerprint'} enrolment unavailable: ${provider.reason ?? provider.statusMessage}`,
    };
  }

  const cleanRef = params.providerReference.trim();
  if (cleanRef.length < 6 || cleanRef.length > 256) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'INVALID_PROVIDER_REFERENCE',
      message: 'A valid opaque provider-managed enrolment reference (6–256 chars) is required.',
    };
  }
  // Guard against accidentally submitting base64 raw images or templates into the reference field
  if (cleanRef.startsWith('data:image/') || cleanRef.length > 256) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'RAW_BIOMETRIC_REJECTED',
      message: 'Raw face photographs or fingerprint images must never be stored in CampusPulse.',
    };
  }

  return withTransaction(async (client) => {
    const stuRes = await client.query<{ id: string; user_id: string; admission_number: string }>(
      'SELECT id, user_id, admission_number FROM students WHERE id = $1',
      [params.studentId]
    );
    const student = stuRes.rows[0];
    if (!student) {
      return {
        ok: false,
        httpStatus: 404,
        code: 'STUDENT_NOT_FOUND',
        message: 'Student record not found.',
      };
    }

    const policy = await getBiometricPolicy(client);
    const existingRes = await client.query<{ status: string }>(
      'SELECT status FROM student_biometric_enrollments WHERE student_id = $1 AND method = $2',
      [params.studentId, params.method]
    );
    const isUpdate = existingRes.rows[0]?.status === 'ACTIVE';
    const encryptedRef = encryptSecret(cleanRef);
    const retentionExpiresAt = new Date(
      Date.now() + policy.retentionDays * 86_400_000
    ).toISOString();

    await client.query(
      `INSERT INTO student_biometric_enrollments
         (student_id, method, provider_id, encrypted_provider_ref, status,
          consent_verified, consent_policy_version, identity_verified_method,
          identity_verified_by, enrolled_by, enrolled_at, updated_at,
          revoked_by, revoked_at, revoke_reason, retention_expires_at)
       VALUES ($1, $2, $3, $4, 'ACTIVE', TRUE, $5, $6, $7, $7, NOW(), NOW(), NULL, NULL, NULL, $8)
       ON CONFLICT (student_id, method) DO UPDATE SET
         provider_id = EXCLUDED.provider_id,
         encrypted_provider_ref = EXCLUDED.encrypted_provider_ref,
         status = 'ACTIVE',
         consent_verified = TRUE,
         consent_policy_version = EXCLUDED.consent_policy_version,
         identity_verified_method = EXCLUDED.identity_verified_method,
         identity_verified_by = EXCLUDED.identity_verified_by,
         enrolled_by = EXCLUDED.enrolled_by,
         enrolled_at = COALESCE(student_biometric_enrollments.enrolled_at, NOW()),
         updated_at = NOW(),
         revoked_by = NULL,
         revoked_at = NULL,
         revoke_reason = NULL,
         retention_expires_at = EXCLUDED.retention_expires_at`,
      [
        params.studentId,
        params.method,
        provider.providerId,
        encryptedRef,
        policy.consentPolicyVersion,
        params.identityVerifiedMethod.trim(),
        params.actorUserId,
        retentionExpiresAt,
      ]
    );

    // Record consent verified at enrolment time
    await client.query(
      `INSERT INTO biometric_verification_consents
         (student_id, user_id, method, policy_version, consented, consented_at, revoked_at, updated_at)
       VALUES ($1, $2, $3, $4, TRUE, NOW(), NULL, NOW())
       ON CONFLICT (student_id, method) DO UPDATE SET
         policy_version = EXCLUDED.policy_version,
         consented = TRUE,
         consented_at = COALESCE(biometric_verification_consents.consented_at, NOW()),
         revoked_at = NULL,
         updated_at = NOW()`,
      [params.studentId, student.user_id, params.method, policy.consentPolicyVersion]
    );

    await recordAuditInTx(client, {
      actorUserId: params.actorUserId,
      actorRole: params.actorRole,
      action: isUpdate ? 'BIOMETRIC_ENROLMENT_UPDATED' : 'BIOMETRIC_ENROLLED_BY_ADMIN',
      targetType: 'student',
      targetId: params.studentId,
      status: 'SUCCESS',
      ipAddress: params.ipAddress,
      metadata: {
        method: params.method,
        providerId: provider.providerId,
        admissionNumber: student.admission_number,
        identityVerifiedMethod: params.identityVerifiedMethod,
        reason: params.reason,
        retentionExpiresAt,
      },
    });

    return {
      ok: true,
      httpStatus: isUpdate ? 200 : 201,
      code: isUpdate ? 'ENROLMENT_UPDATED' : 'ENROLMENT_ACTIVE',
      message: `${params.method === 'FACE' ? 'Face' : 'Fingerprint'} enrolment reference securely ${isUpdate ? 'updated' : 'saved'} for ${student.admission_number}.`,
    };
  });
}

/**
 * Admin-only revocation & secure deletion of stored biometric reference.
 */
export async function adminRevokeStudentBiometric(params: {
  studentId: string;
  method: BiometricMethod;
  reason: string;
  actorUserId: string;
  actorRole: string;
  ipAddress: string;
}): Promise<{ ok: boolean; httpStatus: number; code: string; message: string }> {
  if (params.actorRole !== 'SUPER_ADMIN' && params.actorRole !== 'ADMIN') {
    return {
      ok: false,
      httpStatus: 403,
      code: 'FORBIDDEN',
      message: 'Only authorized administrators may revoke student biometric enrolments.',
    };
  }

  return withTransaction(async (client) => {
    const upd = await client.query<{ id: string }>(
      `UPDATE student_biometric_enrollments
       SET status = 'REVOKED',
           encrypted_provider_ref = NULL,
           revoked_by = $1,
           revoked_at = NOW(),
           revoke_reason = $2,
           updated_at = NOW()
       WHERE student_id = $3 AND method = $4
       RETURNING id`,
      [params.actorUserId, params.reason.trim(), params.studentId, params.method]
    );
    if (!upd.rows[0]) {
      return {
        ok: false,
        httpStatus: 404,
        code: 'ENROLMENT_NOT_FOUND',
        message: 'No enrolment record exists for this student and method.',
      };
    }

    await recordAuditInTx(client, {
      actorUserId: params.actorUserId,
      actorRole: params.actorRole,
      action: 'BIOMETRIC_ENROLMENT_REVOKED',
      targetType: 'student',
      targetId: params.studentId,
      status: 'SUCCESS',
      ipAddress: params.ipAddress,
      metadata: { method: params.method, reason: params.reason.trim() },
    });

    return {
      ok: true,
      httpStatus: 200,
      code: 'ENROLMENT_REVOKED',
      message: `${params.method === 'FACE' ? 'Face' : 'Fingerprint'} enrolment revoked and reference purged.`,
    };
  });
}

export async function getStudentConsents(
  studentId: string,
  client?: DbClient
): Promise<BiometricConsentRecord[]> {
  const res = await executor(client).query<{
    method: BiometricMethod;
    policy_version: string;
    consented: boolean;
    consented_at: string | Date | null;
    revoked_at: string | Date | null;
  }>(
    `SELECT method, policy_version, consented, consented_at, revoked_at
     FROM biometric_verification_consents
     WHERE student_id = $1`,
    [studentId]
  );

  const byMethod = new Map<BiometricMethod, BiometricConsentRecord>();
  for (const row of res.rows) {
    byMethod.set(row.method, {
      method: row.method,
      policyVersion: row.policy_version,
      consented: Boolean(row.consented && !row.revoked_at),
      consentedAt: row.consented_at ? new Date(row.consented_at).toISOString() : null,
      revokedAt: row.revoked_at ? new Date(row.revoked_at).toISOString() : null,
    });
  }

  return (['FACE', 'FINGERPRINT'] as BiometricMethod[]).map(
    (m) =>
      byMethod.get(m) ?? {
        method: m,
        policyVersion: '2026.1',
        consented: false,
        consentedAt: null,
        revokedAt: null,
      }
  );
}

export async function recordStudentConsent(params: {
  studentId: string;
  userId: string;
  method: BiometricMethod;
  consented: boolean;
  ipAddress: string;
}): Promise<BiometricConsentRecord> {
  return withTransaction(async (client) => {
    const policy = await getBiometricPolicy(client);
    const res = await client.query<{
      method: BiometricMethod;
      policy_version: string;
      consented: boolean;
      consented_at: string | Date | null;
      revoked_at: string | Date | null;
    }>(
      `INSERT INTO biometric_verification_consents
        (student_id, user_id, method, policy_version, consented, consented_at, revoked_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, CASE WHEN $5 THEN NOW() ELSE NULL END, CASE WHEN $5 THEN NULL ELSE NOW() END, NOW())
       ON CONFLICT (student_id, method) DO UPDATE SET
         policy_version = EXCLUDED.policy_version,
         consented = EXCLUDED.consented,
         consented_at = CASE WHEN EXCLUDED.consented THEN NOW() ELSE biometric_verification_consents.consented_at END,
         revoked_at = CASE WHEN EXCLUDED.consented THEN NULL ELSE NOW() END,
         updated_at = NOW()
       RETURNING method, policy_version, consented, consented_at, revoked_at`,
      [params.studentId, params.userId, params.method, policy.consentPolicyVersion, params.consented]
    );

    await recordAuditInTx(client, {
      actorUserId: params.userId,
      actorRole: 'STUDENT',
      action: params.consented ? 'BIOMETRIC_CONSENT_GRANTED' : 'BIOMETRIC_CONSENT_REVOKED',
      targetType: 'student',
      targetId: params.studentId,
      status: 'SUCCESS',
      ipAddress: params.ipAddress,
      metadata: { method: params.method, policyVersion: policy.consentPolicyVersion },
    });

    const row = res.rows[0]!;
    return {
      method: row.method,
      policyVersion: row.policy_version,
      consented: Boolean(row.consented && !row.revoked_at),
      consentedAt: row.consented_at ? new Date(row.consented_at).toISOString() : null,
      revokedAt: row.revoked_at ? new Date(row.revoked_at).toISOString() : null,
    };
  });
}

export async function hasActiveBiometricException(
  studentId: string,
  client?: DbClient
): Promise<{ approved: boolean; exception?: BiometricExceptionRecord }> {
  const res = await executor(client).query<{
    id: string;
    student_id: string;
    reason_type: BiometricExceptionRecord['reasonType'];
    note: string;
    status: BiometricExceptionRecord['status'];
    review_note: string | null;
    expires_at: string | Date | null;
    reviewed_at: string | Date | null;
    created_at: string | Date;
  }>(
    `SELECT id, student_id, reason_type, note, status, review_note, expires_at, reviewed_at, created_at
     FROM biometric_verification_exceptions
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
    exception: {
      id: row.id,
      studentId: row.student_id,
      reasonType: row.reason_type,
      note: row.note,
      status: row.status,
      reviewNote: row.review_note,
      expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
      reviewedAt: row.reviewed_at ? new Date(row.reviewed_at).toISOString() : null,
      createdAt: new Date(row.created_at).toISOString(),
    },
  };
}

export async function listStudentBiometricExceptions(
  studentId: string,
  client?: DbClient
): Promise<BiometricExceptionRecord[]> {
  const res = await executor(client).query<{
    id: string;
    student_id: string;
    reason_type: BiometricExceptionRecord['reasonType'];
    note: string;
    status: BiometricExceptionRecord['status'];
    review_note: string | null;
    expires_at: string | Date | null;
    reviewed_at: string | Date | null;
    created_at: string | Date;
  }>(
    `SELECT id, student_id, reason_type, note, status, review_note, expires_at, reviewed_at, created_at
     FROM biometric_verification_exceptions
     WHERE student_id = $1
     ORDER BY created_at DESC
     LIMIT 15`,
    [studentId]
  );
  return res.rows.map((r) => ({
    id: r.id,
    studentId: r.student_id,
    reasonType: r.reason_type,
    note: r.note,
    status: r.status,
    reviewNote: r.review_note,
    expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
    reviewedAt: r.reviewed_at ? new Date(r.reviewed_at).toISOString() : null,
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

export async function listAllBiometricExceptions(
  statusFilter?: string
): Promise<BiometricExceptionRecord[]> {
  const params: unknown[] = [];
  let where = '';
  if (statusFilter) {
    params.push(statusFilter);
    where = 'WHERE e.status = $1';
  }
  const res = await query<{
    id: string;
    student_id: string;
    student_name: string;
    admission_number: string;
    class_name: string;
    reason_type: BiometricExceptionRecord['reasonType'];
    note: string;
    status: BiometricExceptionRecord['status'];
    review_note: string | null;
    expires_at: string | Date | null;
    reviewed_at: string | Date | null;
    created_at: string | Date;
  }>(
    `SELECT e.id, e.student_id, u.full_name AS student_name, s.admission_number, c.name AS class_name,
            e.reason_type, e.note, e.status, e.review_note, e.expires_at, e.reviewed_at, e.created_at
     FROM biometric_verification_exceptions e
     JOIN students s ON s.id = e.student_id
     JOIN users u ON u.id = s.user_id
     JOIN classes c ON c.id = s.class_id
     ${where}
     ORDER BY
       CASE WHEN e.status = 'PENDING' THEN 0 ELSE 1 END,
       e.created_at DESC
     LIMIT 100`,
    params
  );

  return res.rows.map((r) => ({
    id: r.id,
    studentId: r.student_id,
    studentName: r.student_name,
    admissionNumber: r.admission_number,
    className: r.class_name,
    reasonType: r.reason_type,
    note: r.note,
    status: r.status,
    reviewNote: r.review_note,
    expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
    reviewedAt: r.reviewed_at ? new Date(r.reviewed_at).toISOString() : null,
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

export async function requestBiometricException(params: {
  studentId: string;
  userId: string;
  reasonType: BiometricExceptionRecord['reasonType'];
  note: string;
  ipAddress: string;
}): Promise<BiometricExceptionRecord> {
  return withTransaction(async (client) => {
    const res = await client.query<{
      id: string;
      student_id: string;
      reason_type: BiometricExceptionRecord['reasonType'];
      note: string;
      status: BiometricExceptionRecord['status'];
      review_note: string | null;
      expires_at: string | Date | null;
      reviewed_at: string | Date | null;
      created_at: string | Date;
    }>(
      `INSERT INTO biometric_verification_exceptions (student_id, user_id, reason_type, note, status)
       VALUES ($1, $2, $3, $4, 'PENDING')
       RETURNING id, student_id, reason_type, note, status, review_note, expires_at, reviewed_at, created_at`,
      [params.studentId, params.userId, params.reasonType, params.note.trim()]
    );

    const row = res.rows[0]!;
    await recordAuditInTx(client, {
      actorUserId: params.userId,
      actorRole: 'STUDENT',
      action: 'BIOMETRIC_EXCEPTION_REQUESTED',
      targetType: 'biometric_exception',
      targetId: row.id,
      status: 'SUCCESS',
      ipAddress: params.ipAddress,
      metadata: { reasonType: params.reasonType },
    });

    return {
      id: row.id,
      studentId: row.student_id,
      reasonType: row.reason_type,
      note: row.note,
      status: row.status,
      reviewNote: row.review_note,
      expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
      reviewedAt: row.reviewed_at ? new Date(row.reviewed_at).toISOString() : null,
      createdAt: new Date(row.created_at).toISOString(),
    };
  });
}

export async function reviewBiometricException(params: {
  exceptionId: string;
  decision: 'APPROVED' | 'REJECTED' | 'REVOKED';
  reviewNote: string;
  validDays?: number | null;
  reviewerUserId: string;
  reviewerRole: string;
  ipAddress: string;
}): Promise<{ ok: boolean; error?: string }> {
  return withTransaction(async (client) => {
    const expiresAt =
      params.decision === 'APPROVED' && params.validDays && params.validDays > 0
        ? new Date(Date.now() + params.validDays * 86_400_000).toISOString()
        : null;

    const upd = await client.query<{ id: string; student_id: string }>(
      `UPDATE biometric_verification_exceptions
       SET status = $1,
           review_note = $2,
           reviewed_by = $3,
           reviewed_at = NOW(),
           expires_at = $4
       WHERE id = $5
       RETURNING id, student_id`,
      [params.decision, params.reviewNote.trim(), params.reviewerUserId, expiresAt, params.exceptionId]
    );
    const row = upd.rows[0];
    if (!row) return { ok: false, error: 'Exception request not found.' };

    await recordAuditInTx(client, {
      actorUserId: params.reviewerUserId,
      actorRole: params.reviewerRole,
      action: `BIOMETRIC_EXCEPTION_${params.decision}`,
      targetType: 'biometric_exception',
      targetId: row.id,
      status: 'SUCCESS',
      ipAddress: params.ipAddress,
      metadata: { studentId: row.student_id, validDays: params.validDays ?? null },
    });

    return { ok: true };
  });
}

export async function getAdminBiometricsOverview(options?: {
  search?: string;
  exceptionStatus?: string;
  liveProbe?: boolean;
}) {
  const [policy, providers, adapterCatalog, studentRecords, exceptions, configAudit] =
    await Promise.all([
      getBiometricPolicy(),
      inspectBiometricProvidersHealth({ liveProbe: options?.liveProbe }),
      listAdapterCatalog(),
      listStudentBiometricRecords(options?.search ?? ''),
      listAllBiometricExceptions(options?.exceptionStatus),
      listBiometricConfigAudit(60),
    ]);

  return {
    policy,
    policyCase: derivePolicyCase(policy),
    providers,
    adapterCatalog,
    studentRecords,
    exceptions,
    configAudit,
  };
}

export async function getStudentBiometricStatus(studentId: string, client?: DbClient) {
  const [policy, providers, consents, exceptionCheck, exceptions, enrollRes, recentSessionsRes] =
    await Promise.all([
      getBiometricPolicy(client),
      inspectBiometricProvidersHealth({ liveProbe: false }),
      getStudentConsents(studentId, client),
      hasActiveBiometricException(studentId, client),
      listStudentBiometricExceptions(studentId, client),
      executor(client).query<{
        method: BiometricMethod;
        status: BiometricEnrollmentStatus;
        updated_at: string | Date;
        last_verified_at: string | Date | null;
      }>(
        `SELECT method, status, updated_at, last_verified_at
         FROM student_biometric_enrollments
         WHERE student_id = $1`,
        [studentId]
      ),
      executor(client).query<{
        transaction_id: string;
        method: BiometricMethod;
        provider_id: string;
        purpose: 'VERIFICATION' | 'ENROLMENT';
        status: BiometricSessionSummary['status'];
        confidence_band: BiometricSessionSummary['confidenceBand'];
        liveness_passed: boolean | null;
        failure_reason: string | null;
        expires_at: string | Date;
        verified_at: string | Date | null;
        consumed_at: string | Date | null;
      }>(
        `SELECT transaction_id, method, provider_id, purpose, status, confidence_band,
                liveness_passed, failure_reason, expires_at, verified_at, consumed_at
         FROM biometric_verification_sessions
         WHERE student_id = $1
         ORDER BY created_at DESC
         LIMIT 8`,
        [studentId]
      ),
    ]);

  const enrolledMap = new Map<BiometricMethod, BiometricEnrollmentStatus>();
  for (const row of enrollRes.rows) {
    enrolledMap.set(row.method, row.status);
  }
  const faceEnrolled = enrolledMap.get('FACE') === 'ACTIVE';
  const fingerprintEnrolled = enrolledMap.get('FINGERPRINT') === 'ACTIVE';

  const requiredMethods: BiometricMethod[] = [
    ...(policy.faceVerificationEnabled ? (['FACE'] as BiometricMethod[]) : []),
    ...(policy.fingerprintVerificationEnabled ? (['FINGERPRINT'] as BiometricMethod[]) : []),
  ];

  const faceReady =
    policy.faceVerificationEnabled &&
    providers.some((p) => p.method === 'FACE' && p.availability === 'AVAILABLE');
  const fingerprintReady =
    policy.fingerprintVerificationEnabled &&
    providers.some((p) => p.method === 'FINGERPRINT' && p.availability === 'AVAILABLE');

  const requiresAny =
    requiredMethods.length > 0 || policy.requireBiometricForAttendance;

  return {
    policy,
    policyCase: derivePolicyCase(policy),
    providers,
    consents,
    enrolments: {
      face: enrolledMap.get('FACE') ?? 'NOT_ENROLLED',
      fingerprint: enrolledMap.get('FINGERPRINT') ?? 'NOT_ENROLLED',
      faceEnrolled,
      fingerprintEnrolled,
    },
    alternativeExceptionApproved: exceptionCheck.approved,
    activeException: exceptionCheck.exception ?? null,
    exceptions,
    requiredMethods,
    availableActiveMethods: [
      ...(faceReady ? (['FACE'] as BiometricMethod[]) : []),
      ...(fingerprintReady ? (['FINGERPRINT'] as BiometricMethod[]) : []),
    ],
    verificationRequiredForMark: requiresAny && !exceptionCheck.approved,
    recentSessions: recentSessionsRes.rows.map((s) => ({
      transactionId: s.transaction_id,
      method: s.method,
      providerId: s.provider_id,
      purpose: s.purpose,
      status: s.status,
      confidenceBand: s.confidence_band,
      livenessPassed: s.liveness_passed,
      failureReason: s.failure_reason,
      expiresAt: new Date(s.expires_at).toISOString(),
      verifiedAt: s.verified_at ? new Date(s.verified_at).toISOString() : null,
      consumedAt: s.consumed_at ? new Date(s.consumed_at).toISOString() : null,
    })),
  };
}

/**
 * Initiates a cryptographic biometric VERIFICATION transaction (never enrolment).
 * Enrolment is strictly administrator-controlled.
 */
export async function createBiometricVerificationSession(params: {
  studentId: string;
  userId: string;
  method: BiometricMethod;
  clientIp: string;
  purpose?: 'VERIFICATION' | 'ENROLMENT';
  initiatedBy?: string;
}): Promise<{
  ok: boolean;
  httpStatus: number;
  code: string;
  message: string;
  session?: {
    transactionId: string;
    method: BiometricMethod;
    providerId: string;
    nonce: string;
    expiresAt: string;
  };
}> {
  const purpose = params.purpose ?? 'VERIFICATION';
  const provider = resolveBiometricProvider(params.method);

  return withTransaction(async (client) => {
    const policy = await getBiometricPolicy(client);

    if (policy.requireExplicitConsent) {
      const consents = await getStudentConsents(params.studentId, client);
      const consent = consents.find((c) => c.method === params.method);
      if (!consent?.consented) {
        await recordAuditInTx(client, {
          actorUserId: params.initiatedBy ?? params.userId,
          actorRole: purpose === 'ENROLMENT' ? 'ADMIN' : 'STUDENT',
          action: 'BIOMETRIC_CONSENT_REQUIRED',
          targetType: 'student',
          targetId: params.studentId,
          status: 'BLOCKED',
          ipAddress: params.clientIp,
          metadata: { method: params.method, purpose },
        });
        return {
          ok: false,
          httpStatus: 403,
          code: 'CONSENT_REQUIRED',
          message: `Explicit student consent is required before starting ${params.method.toLowerCase()} ${purpose.toLowerCase()}.`,
        };
      }
    }

    if (purpose === 'VERIFICATION') {
      const methodEnabled =
        params.method === 'FACE'
          ? policy.faceVerificationEnabled
          : policy.fingerprintVerificationEnabled;

      if (!methodEnabled) {
        return {
          ok: false,
          httpStatus: 409,
          code: 'METHOD_DISABLED',
          message: `${params.method === 'FACE' ? 'Face' : 'Fingerprint'} verification is currently disabled by school policy.`,
        };
      }
    }

    if (provider.state !== 'READY') {
      await recordAuditInTx(client, {
        actorUserId: params.initiatedBy ?? params.userId,
        actorRole: purpose === 'ENROLMENT' ? 'ADMIN' : 'STUDENT',
        action: 'BIOMETRIC_PROVIDER_UNAVAILABLE',
        targetType: 'student',
        targetId: params.studentId,
        status: 'BLOCKED',
        ipAddress: params.clientIp,
        metadata: { method: params.method, providerState: provider.state, purpose },
      });
      return {
        ok: false,
        httpStatus: 503,
        code: 'PROVIDER_NOT_CONFIGURED',
        message: provider.statusMessage,
      };
    }

    const { transactionId, nonce, nonceHash } = generateBiometricTransaction();
    const expiresAt = new Date(Date.now() + policy.sessionTtlSeconds * 1000).toISOString();

    await client.query(
      `INSERT INTO biometric_verification_sessions
        (transaction_id, student_id, user_id, method, provider_id, nonce_hash, status, purpose, initiated_by, client_ip, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', $7, $8, $9, $10)`,
      [
        transactionId,
        params.studentId,
        params.userId,
        params.method,
        provider.providerId,
        nonceHash,
        purpose,
        params.initiatedBy ?? params.userId,
        params.clientIp,
        expiresAt,
      ]
    );

    await recordAuditInTx(client, {
      actorUserId: params.initiatedBy ?? params.userId,
      actorRole: purpose === 'ENROLMENT' ? 'ADMIN' : 'STUDENT',
      action:
        purpose === 'ENROLMENT'
          ? 'BIOMETRIC_ENROLMENT_SESSION_CREATED'
          : 'BIOMETRIC_SESSION_CREATED',
      targetType: 'biometric_session',
      targetId: transactionId,
      status: 'SUCCESS',
      ipAddress: params.clientIp,
      metadata: { method: params.method, providerId: provider.providerId, purpose },
    });

    return {
      ok: true,
      httpStatus: 201,
      code: 'SESSION_CREATED',
      message: `Verification session initiated with ${provider.displayName}.`,
      session: {
        transactionId,
        method: params.method,
        providerId: provider.providerId,
        nonce,
        expiresAt,
      },
    };
  });
}

/**
 * Validates and records a cryptographically signed response from an approved
 * external face-verification provider or certified hardware fingerprint bridge.
 */
export async function processBiometricProviderCallback(params: {
  payload: BiometricProviderCallbackPayload;
  signatureHex: string;
  sourceIp: string;
  nowMs?: number;
}): Promise<{ ok: boolean; httpStatus: number; code: string; message: string }> {
  const provider = resolveBiometricProvider(params.payload.method);
  if (provider.state !== 'READY' || !provider.signingSecret) {
    return {
      ok: false,
      httpStatus: 503,
      code: 'PROVIDER_NOT_CONFIGURED',
      message: provider.statusMessage,
    };
  }

  const sigCheck = verifyProviderAttestationSignature({
    payload: params.payload,
    signatureHex: params.signatureHex,
    secret: provider.signingSecret,
    nowMs: params.nowMs,
  });

  if (!sigCheck.ok) {
    await withTransaction(async (client) => {
      await recordAuditInTx(client, {
        actorRole: 'BIOMETRIC_PROVIDER',
        action: 'BIOMETRIC_SIGNATURE_REJECTED',
        targetType: 'biometric_session',
        targetId: params.payload.transactionId,
        status: 'BLOCKED',
        ipAddress: params.sourceIp,
        metadata: { code: sigCheck.code, method: params.payload.method },
      });
    });
    return {
      ok: false,
      httpStatus: 403,
      code: sigCheck.code ?? 'INVALID_PROVIDER_SIGNATURE',
      message: sigCheck.message ?? 'Provider response rejected.',
    };
  }

  const now = new Date(params.nowMs ?? Date.now());

  return withTransaction(async (client) => {
    const sessRes = await client.query<{
      id: string;
      student_id: string;
      user_id: string;
      method: BiometricMethod;
      provider_id: string;
      nonce_hash: string;
      status: string;
      expires_at: string | Date;
    }>(
      `SELECT id, student_id, user_id, method, provider_id, nonce_hash, status, expires_at
       FROM biometric_verification_sessions
       WHERE transaction_id = $1
       FOR UPDATE`,
      [params.payload.transactionId]
    );
    const sess = sessRes.rows[0];
    if (!sess) {
      return {
        ok: false,
        httpStatus: 404,
        code: 'SESSION_NOT_FOUND',
        message: 'Biometric verification session not found.',
      };
    }

    if (sess.status !== 'PENDING') {
      await recordAuditInTx(client, {
        actorUserId: sess.user_id,
        actorRole: 'BIOMETRIC_PROVIDER',
        action: 'BIOMETRIC_REPLAY_BLOCKED',
        targetType: 'biometric_session',
        targetId: params.payload.transactionId,
        status: 'BLOCKED',
        ipAddress: params.sourceIp,
        metadata: { currentStatus: sess.status },
      });
      return {
        ok: false,
        httpStatus: 409,
        code: 'SESSION_ALREADY_FINALIZED',
        message: 'Biometric verification session has already been processed.',
      };
    }

    if (new Date(sess.expires_at).getTime() < now.getTime()) {
      await client.query(
        `UPDATE biometric_verification_sessions SET status = 'EXPIRED' WHERE id = $1`,
        [sess.id]
      );
      return {
        ok: false,
        httpStatus: 410,
        code: 'SESSION_EXPIRED',
        message: 'Biometric verification session has expired.',
      };
    }

    if (
      sess.student_id !== params.payload.studentId ||
      sess.method !== params.payload.method ||
      sess.provider_id !== params.payload.providerId ||
      sess.nonce_hash !== hashBiometricNonce(params.payload.nonce)
    ) {
      await recordAuditInTx(client, {
        actorUserId: sess.user_id,
        actorRole: 'BIOMETRIC_PROVIDER',
        action: 'BIOMETRIC_BINDING_MISMATCH',
        targetType: 'biometric_session',
        targetId: params.payload.transactionId,
        status: 'BLOCKED',
        ipAddress: params.sourceIp,
      });
      return {
        ok: false,
        httpStatus: 403,
        code: 'BINDING_MISMATCH',
        message: 'Provider attestation does not match the issued session binding.',
      };
    }

    const passed =
      params.payload.verified &&
      (params.payload.method !== 'FACE' || params.payload.livenessPassed !== false);

    await client.query(
      `UPDATE biometric_verification_sessions
       SET status = $1,
           provider_response_ref = $2,
           confidence_band = $3,
           liveness_passed = $4,
           failure_reason = $5,
           verified_at = CASE WHEN $1 = 'VERIFIED' THEN $6::timestamptz ELSE NULL END
       WHERE id = $7`,
      [
        passed ? 'VERIFIED' : 'FAILED',
        params.payload.providerResponseRef,
        params.payload.confidenceBand ?? null,
        params.payload.livenessPassed ?? null,
        passed
          ? null
          : (params.payload.failureReason ?? 'Verification failed or liveness check declined.'),
        now.toISOString(),
        sess.id,
      ]
    );

    // Update last verification status on enrolment summary (if an admin enrolment row exists)
    await client.query(
      `UPDATE student_biometric_enrollments
       SET last_verified_at = $1::timestamptz,
           last_verification_status = $2
       WHERE student_id = $3 AND method = $4`,
      [now.toISOString(), passed ? 'VERIFIED' : 'FAILED', sess.student_id, sess.method]
    );

    await recordAuditInTx(client, {
      actorUserId: sess.user_id,
      actorRole: 'BIOMETRIC_PROVIDER',
      action: passed ? 'BIOMETRIC_VERIFICATION_SUCCEEDED' : 'BIOMETRIC_VERIFICATION_FAILED',
      targetType: 'biometric_session',
      targetId: params.payload.transactionId,
      status: passed ? 'SUCCESS' : 'FAILURE',
      ipAddress: params.sourceIp,
      metadata: {
        method: sess.method,
        providerId: sess.provider_id,
        confidenceBand: params.payload.confidenceBand ?? null,
        livenessPassed: params.payload.livenessPassed ?? null,
      },
    });

    return {
      ok: passed,
      httpStatus: passed ? 200 : 403,
      code: passed ? 'BIOMETRIC_VERIFIED' : 'BIOMETRIC_FAILED',
      message: passed
        ? 'Biometric identity verification recorded.'
        : (params.payload.failureReason ?? 'Biometric verification failed.'),
    };
  });
}

/**
 * Atomically verifies and consumes a single-use VERIFIED biometric session
 * during attendance submission. Enforces method match, ownership, expiry, and replay guard.
 */
export async function consumeVerifiedBiometricSessionInTx(
  client: DbClient,
  params: {
    studentId: string;
    userId: string;
    transactionId: string;
    expectedMethod?: BiometricMethod;
    clientIp: string;
    now: Date;
  }
): Promise<{
  ok: boolean;
  code?: string;
  message?: string;
  method?: string;
  biometricMethod?: BiometricMethod;
  providerId?: string;
}> {
  const res = await client.query<{
    id: string;
    student_id: string;
    method: BiometricMethod;
    provider_id: string;
    status: string;
    expires_at: string | Date;
    consumed_at: string | Date | null;
  }>(
    `SELECT id, student_id, method, provider_id, status, expires_at, consumed_at
     FROM biometric_verification_sessions
     WHERE transaction_id = $1
     FOR UPDATE`,
    [params.transactionId]
  );

  const sess = res.rows[0];
  if (!sess) {
    return {
      ok: false,
      code: 'BIOMETRIC_SESSION_NOT_FOUND',
      message: 'Biometric verification transaction not found.',
    };
  }
  if (params.expectedMethod && sess.method !== params.expectedMethod) {
    return {
      ok: false,
      code: 'BIOMETRIC_METHOD_MISMATCH',
      message: `Expected ${params.expectedMethod} verification transaction, received ${sess.method}.`,
    };
  }
  if (sess.student_id !== params.studentId) {
    await recordAuditInTx(client, {
      actorUserId: params.userId,
      actorRole: 'STUDENT',
      action: 'BIOMETRIC_CROSS_STUDENT_ATTEMPT',
      targetType: 'biometric_session',
      targetId: params.transactionId,
      status: 'BLOCKED',
      ipAddress: params.clientIp,
    });
    return {
      ok: false,
      code: 'BIOMETRIC_IDENTITY_MISMATCH',
      message: 'Biometric verification transaction does not belong to this student.',
    };
  }
  if (sess.consumed_at) {
    await recordAuditInTx(client, {
      actorUserId: params.userId,
      actorRole: 'STUDENT',
      action: 'BIOMETRIC_REPLAY_BLOCKED',
      targetType: 'biometric_session',
      targetId: params.transactionId,
      status: 'BLOCKED',
      ipAddress: params.clientIp,
    });
    return {
      ok: false,
      code: 'BIOMETRIC_SESSION_REPLAYED',
      message: 'Biometric verification transaction has already been used.',
    };
  }
  if (new Date(sess.expires_at).getTime() < params.now.getTime()) {
    await client.query(`UPDATE biometric_verification_sessions SET status = 'EXPIRED' WHERE id = $1`, [
      sess.id,
    ]);
    return {
      ok: false,
      code: 'BIOMETRIC_SESSION_EXPIRED',
      message: 'Biometric verification transaction has expired. Please verify again.',
    };
  }
  if (sess.status !== 'VERIFIED') {
    return {
      ok: false,
      code: 'BIOMETRIC_NOT_VERIFIED',
      message: `Biometric verification is not complete (status: ${sess.status}).`,
    };
  }

  await client.query(
    `UPDATE biometric_verification_sessions SET consumed_at = $1 WHERE id = $2`,
    [params.now.toISOString(), sess.id]
  );

  return {
    ok: true,
    method: `PROVIDER_${sess.method}`,
    biometricMethod: sess.method,
    providerId: sess.provider_id,
  };
}
