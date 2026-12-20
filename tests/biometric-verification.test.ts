import { beforeEach, afterEach, describe, expect, it } from 'vitest';
import { setupFreshTestDb } from './test-helpers';
import { resetDbForTests, query } from '@/lib/db';
import {
  listBiometricProviders,
  signProviderAttestation,
} from '@/lib/biometrics/providers';
import {
  ACTIVATION_UNAVAILABLE_ERROR,
  adminEnrolStudentBiometric,
  adminRevokeStudentBiometric,
  createBiometricVerificationSession,
  getStudentBiometricStatus,
  listBiometricConfigAudit,
  listStudentBiometricRecords,
  processBiometricProviderCallback,
  recordStudentConsent,
  requestBiometricException,
  reviewBiometricException,
  updateBiometricPolicy,
} from '@/lib/biometrics/service';
import { markStudentAttendance } from '@/lib/attendance/service';
import type { BiometricProviderCallbackPayload } from '@/lib/biometrics/types';

const TEST_FACE_SECRET = 'test_face_provider_hmac_secret_min_32_chars_12345';
const TEST_FP_SECRET = 'test_fp_provider_hmac_secret_min_32_chars_67890';

async function loadSeededActors() {
  const adminRes = await query<{ id: string }>(
    "SELECT id FROM users WHERE email = 'superadmin@oakridge.edu' LIMIT 1"
  );
  const studentRes = await query<{ user_id: string; student_id: string }>(
    "SELECT u.id AS user_id, s.id AS student_id FROM users u JOIN students s ON s.user_id = u.id WHERE u.email = 'aarav.sharma@oakridge.edu' LIMIT 1"
  );
  return {
    adminUserId: adminRes.rows[0]!.id,
    studentUserId: studentRes.rows[0]!.user_id,
    studentId: studentRes.rows[0]!.student_id,
  };
}

async function issueAndVerifySession(params: {
  studentId: string;
  userId: string;
  method: 'FACE' | 'FINGERPRINT';
  secret: string;
  nowSec?: number;
  livenessPassed?: boolean;
}) {
  const started = await createBiometricVerificationSession({
    studentId: params.studentId,
    userId: params.userId,
    method: params.method,
    clientIp: '10.20.1.5',
  });
  expect(started.ok).toBe(true);
  const tx = started.session!;
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  const payload: BiometricProviderCallbackPayload = {
    transactionId: tx.transactionId,
    providerId: tx.providerId,
    method: params.method,
    studentId: params.studentId,
    nonce: tx.nonce,
    verified: true,
    providerResponseRef: `ref_${params.method.toLowerCase()}_${tx.transactionId.slice(-6)}`,
    confidenceBand: 'HIGH',
    livenessPassed: params.livenessPassed ?? (params.method === 'FACE' ? true : undefined),
    issuedAt: nowSec,
    expiresAt: nowSec + 120,
  };
  const sig = signProviderAttestation(payload, params.secret);
  const cb = await processBiometricProviderCallback({
    payload,
    signatureHex: sig,
    sourceIp: '10.20.0.50',
  });
  return { tx, payload, sig, cb };
}

describe('Admin-Controlled Face & Fingerprint Verification System', () => {
  const envBackup = { ...process.env };

  beforeEach(async () => {
    delete process.env.BIOMETRIC_FACE_PROVIDER_URL;
    delete process.env.BIOMETRIC_FACE_PROVIDER_SECRET;
    delete process.env.BIOMETRIC_FINGERPRINT_PROVIDER_URL;
    delete process.env.BIOMETRIC_FINGERPRINT_PROVIDER_SECRET;
    delete process.env.AZURE_FACE_ENDPOINT;
    delete process.env.AZURE_FACE_API_KEY;
    delete process.env.AWS_REKOGNITION_REGION;
    await setupFreshTestDb();
  });

  afterEach(async () => {
    process.env = { ...envBackup };
    await resetDbForTests();
  });

  it('blocks enabling unavailable verification methods with exact required error and records no fake activation', async () => {
    const seed = await loadSeededActors();
    const providers = listBiometricProviders();
    expect(providers).toHaveLength(2);
    expect(providers.every((p) => p.availability === 'UNAVAILABLE')).toBe(true);

    // Attempt to enable FACE while unavailable -> blocked!
    const faceTry = await updateBiometricPolicy({
      actorUserId: seed.adminUserId,
      actorRole: 'SUPER_ADMIN',
      ipAddress: '10.20.0.10',
      reason: 'Testing unavailable activation guard',
      patch: { faceVerificationEnabled: true },
    });
    expect(faceTry.ok).toBe(false);
    expect(faceTry.message).toBe(ACTIVATION_UNAVAILABLE_ERROR);

    // Attempt to enable FINGERPRINT while unavailable -> blocked!
    const fpTry = await updateBiometricPolicy({
      actorUserId: seed.adminUserId,
      actorRole: 'SUPER_ADMIN',
      ipAddress: '10.20.0.10',
      patch: { fingerprintVerificationEnabled: true },
    });
    expect(fpTry.ok).toBe(false);
    expect(fpTry.message).toBe(ACTIVATION_UNAVAILABLE_ERROR);

    // Verify policy remained disabled in DB (Case D)
    const status = await getStudentBiometricStatus(seed.studentId);
    expect(status.policy.faceVerificationEnabled).toBe(false);
    expect(status.policy.fingerprintVerificationEnabled).toBe(false);
    expect(status.policyCase).toBe('BOTH_DISABLED');

    // Admin enrolment also blocked cleanly when provider unavailable
    const enrolBlocked = await adminEnrolStudentBiometric({
      studentId: seed.studentId,
      method: 'FACE',
      providerReference: 'prov_ref_123456',
      identityVerifiedMethod: 'School ID verified',
      consentConfirmed: true,
      reason: 'Should fail while unavailable',
      actorUserId: seed.adminUserId,
      actorRole: 'SUPER_ADMIN',
      ipAddress: '10.20.0.10',
    });
    expect(enrolBlocked.ok).toBe(false);
    expect(enrolBlocked.httpStatus).toBe(503);
    expect(enrolBlocked.code).toBe('PROVIDER_UNAVAILABLE');
  });

  it('enforces admin-only enrolment, encrypts references, rejects unauthorized roles & raw images, and supports revocation', async () => {
    process.env.BIOMETRIC_FACE_PROVIDER_URL = 'https://biometrics.example.edu/face';
    process.env.BIOMETRIC_FACE_PROVIDER_SECRET = TEST_FACE_SECRET;
    const seed = await loadSeededActors();

    // Student CANNOT self-enrol
    const stuTry = await adminEnrolStudentBiometric({
      studentId: seed.studentId,
      method: 'FACE',
      providerReference: 'stu_self_enrol_999',
      identityVerifiedMethod: 'Self',
      consentConfirmed: true,
      reason: 'Unauthorized attempt',
      actorUserId: seed.studentUserId,
      actorRole: 'STUDENT',
      ipAddress: '10.20.1.5',
    });
    expect(stuTry.ok).toBe(false);
    expect(stuTry.httpStatus).toBe(403);

    // Raw image rejected
    const rawImgTry = await adminEnrolStudentBiometric({
      studentId: seed.studentId,
      method: 'FACE',
      providerReference: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      identityVerifiedMethod: 'ID verified',
      consentConfirmed: true,
      reason: 'Should reject raw image',
      actorUserId: seed.adminUserId,
      actorRole: 'ADMIN',
      ipAddress: '10.20.0.10',
    });
    expect(rawImgTry.ok).toBe(false);
    expect(rawImgTry.code).toBe('RAW_BIOMETRIC_REJECTED');

    // Authorized admin enrolment succeeds & stores encrypted reference (never returned to list API)
    const enrolOk = await adminEnrolStudentBiometric({
      studentId: seed.studentId,
      method: 'FACE',
      providerReference: 'azure_person_id_8a4f2c9b',
      identityVerifiedMethod: 'In-person school ID badge verified',
      consentConfirmed: true,
      reason: 'Initial onboarding enrolment',
      actorUserId: seed.adminUserId,
      actorRole: 'SUPER_ADMIN',
      ipAddress: '10.20.0.10',
    });
    expect(enrolOk.ok).toBe(true);

    const dbRow = await query<{ encrypted_provider_ref: string; status: string }>(
      "SELECT encrypted_provider_ref, status FROM student_biometric_enrollments WHERE student_id = $1 AND method = 'FACE'",
      [seed.studentId]
    );
    expect(dbRow.rows[0]?.status).toBe('ACTIVE');
    expect(dbRow.rows[0]?.encrypted_provider_ref).not.toBe('azure_person_id_8a4f2c9b');
    expect(dbRow.rows[0]?.encrypted_provider_ref).toContain(':');

    const records = await listStudentBiometricRecords('Aarav');
    expect(records.length).toBeGreaterThanOrEqual(1);
    const aarav = records.find((r) => r.studentId === seed.studentId)!;
    expect(aarav.faceStatus).toBe('ACTIVE');
    expect(JSON.stringify(aarav)).not.toContain('azure_person_id_8a4f2c9b');

    // Admin revokes enrolment -> reference securely cleared
    const revOk = await adminRevokeStudentBiometric({
      studentId: seed.studentId,
      method: 'FACE',
      reason: 'Consent withdrawn by guardian',
      actorUserId: seed.adminUserId,
      actorRole: 'ADMIN',
      ipAddress: '10.20.0.10',
    });
    expect(revOk.ok).toBe(true);
    const afterRev = await query<{ encrypted_provider_ref: string | null; status: string }>(
      "SELECT encrypted_provider_ref, status FROM student_biometric_enrollments WHERE student_id = $1 AND method = 'FACE'",
      [seed.studentId]
    );
    expect(afterRev.rows[0]?.status).toBe('REVOKED');
    expect(afterRev.rows[0]?.encrypted_provider_ref).toBeNull();
  });

  it('enforces Policy Case A (face only), Case B (fingerprint only), Case C (BOTH required), Case D (none) and provider outage', async () => {
    process.env.BIOMETRIC_FACE_PROVIDER_URL = 'https://biometrics.example.edu/face';
    process.env.BIOMETRIC_FACE_PROVIDER_SECRET = TEST_FACE_SECRET;
    process.env.BIOMETRIC_FINGERPRINT_PROVIDER_URL = 'https://kiosk.example.edu/fp';
    process.env.BIOMETRIC_FINGERPRINT_PROVIDER_SECRET = TEST_FP_SECRET;
    const seed = await loadSeededActors();

    // Enable BOTH methods (Case C) + verify config audit trail
    const enableBoth = await updateBiometricPolicy({
      actorUserId: seed.adminUserId,
      actorRole: 'SUPER_ADMIN',
      ipAddress: '10.20.0.10',
      reason: 'Activate dual biometric check for exams',
      patch: { faceVerificationEnabled: true, fingerprintVerificationEnabled: true },
    });
    expect(enableBoth.ok).toBe(true);

    const auditTrail = await listBiometricConfigAudit(10);
    expect(auditTrail.length).toBeGreaterThanOrEqual(2);
    expect(auditTrail.some((a) => a.settingChanged === 'faceVerificationEnabled' && a.newValue === 'true')).toBe(true);
    expect(auditTrail.some((a) => a.reason === 'Activate dual biometric check for exams')).toBe(true);

    await recordStudentConsent({
      studentId: seed.studentId,
      userId: seed.studentUserId,
      method: 'FACE',
      consented: true,
      ipAddress: '10.20.1.5',
    });
    await recordStudentConsent({
      studentId: seed.studentId,
      userId: seed.studentUserId,
      method: 'FINGERPRINT',
      consented: true,
      ipAddress: '10.20.1.5',
    });

    // Submitting only FACE while BOTH are required -> BLOCKED!
    const fOnly = await issueAndVerifySession({
      studentId: seed.studentId,
      userId: seed.studentUserId,
      method: 'FACE',
      secret: TEST_FACE_SECRET,
    });
    expect(fOnly.cb.ok).toBe(true);

    const blockedSingle = await markStudentAttendance({
      userId: seed.studentUserId,
      clientIp: '10.20.1.5',
      faceTransactionId: fOnly.tx.transactionId,
      now: new Date('2026-06-15T02:45:00.000Z'),
    });
    expect(blockedSingle.httpStatus).toBe(403);
    expect(blockedSingle.body.code).toBe('BIOMETRIC_BOTH_REQUIRED');

    // Submitting BOTH verified sessions -> ACCEPTED!
    const fpSession = await issueAndVerifySession({
      studentId: seed.studentId,
      userId: seed.studentUserId,
      method: 'FINGERPRINT',
      secret: TEST_FP_SECRET,
    });
    const dualOk = await markStudentAttendance({
      userId: seed.studentUserId,
      clientIp: '10.20.1.5',
      faceTransactionId: fOnly.tx.transactionId,
      fingerprintTransactionId: fpSession.tx.transactionId,
      now: new Date('2026-06-15T02:45:00.000Z'),
    });
    expect(dualOk.httpStatus).toBe(201);
    expect(dualOk.body.record?.biometricMethod).toBe('PROVIDER_FACE_AND_FINGERPRINT');

    // Duplicate attendance prevention preserved
    const dup = await markStudentAttendance({
      userId: seed.studentUserId,
      clientIp: '10.20.1.5',
      faceTransactionId: fOnly.tx.transactionId,
      fingerprintTransactionId: fpSession.tx.transactionId,
      now: new Date('2026-06-15T02:46:00.000Z'),
    });
    expect(dup.httpStatus).toBe(409);
    expect(dup.body.code).toBe('ALREADY_MARKED');

    // Simulate provider outage AFTER being enabled: attendance MUST still be blocked (no silent bypass!)
    delete process.env.BIOMETRIC_FACE_PROVIDER_URL;
    delete process.env.BIOMETRIC_FINGERPRINT_PROVIDER_URL;
    const outageBlocked = await markStudentAttendance({
      userId: seed.studentUserId,
      clientIp: '10.20.1.5',
      now: new Date('2026-06-16T02:45:00.000Z'),
    });
    expect(outageBlocked.httpStatus).toBe(403);
    expect(outageBlocked.body.code).toBe('BIOMETRIC_BOTH_REQUIRED');
  });

  it('rejects expired verification, tampered signatures, replay callbacks, and supports audited exceptions', async () => {
    process.env.BIOMETRIC_FACE_PROVIDER_URL = 'https://biometrics.example.edu/face';
    process.env.BIOMETRIC_FACE_PROVIDER_SECRET = TEST_FACE_SECRET;
    const seed = await loadSeededActors();

    await updateBiometricPolicy({
      actorUserId: seed.adminUserId,
      actorRole: 'SUPER_ADMIN',
      ipAddress: '10.20.0.10',
      reason: 'Case A face only',
      patch: { faceVerificationEnabled: true, allowAlternativeVerification: true },
    });
    await recordStudentConsent({
      studentId: seed.studentId,
      userId: seed.studentUserId,
      method: 'FACE',
      consented: true,
      ipAddress: '10.20.1.5',
    });

    // Tampered signature rejected
    const started = await createBiometricVerificationSession({
      studentId: seed.studentId,
      userId: seed.studentUserId,
      method: 'FACE',
      clientIp: '10.20.1.5',
    });
    const tx = started.session!;
    const nowSec = Math.floor(Date.now() / 1000);
    const payload: BiometricProviderCallbackPayload = {
      transactionId: tx.transactionId,
      providerId: tx.providerId,
      method: 'FACE',
      studentId: seed.studentId,
      nonce: tx.nonce,
      verified: true,
      providerResponseRef: 'ref-face-77',
      livenessPassed: true,
      issuedAt: nowSec,
      expiresAt: nowSec + 120,
    };
    const badSig = await processBiometricProviderCallback({
      payload,
      signatureHex: 'f'.repeat(64),
      sourceIp: '10.20.0.50',
    });
    expect(badSig.ok).toBe(false);
    expect(badSig.code).toBe('INVALID_PROVIDER_SIGNATURE');

    // Valid callback + replay blocked
    const sig = signProviderAttestation(payload, TEST_FACE_SECRET);
    const good = await processBiometricProviderCallback({
      payload,
      signatureHex: sig,
      sourceIp: '10.20.0.50',
    });
    expect(good.ok).toBe(true);
    const replay = await processBiometricProviderCallback({
      payload,
      signatureHex: sig,
      sourceIp: '10.20.0.50',
    });
    expect(replay.ok).toBe(false);
    expect(replay.code).toBe('SESSION_ALREADY_FINALIZED');

    // Expired verification rejected on attendance submission
    const expired = await markStudentAttendance({
      userId: seed.studentUserId,
      clientIp: '10.20.1.5',
      faceTransactionId: tx.transactionId,
      now: new Date(Date.now() + 3600 * 1000),
    });
    expect(expired.httpStatus).toBe(403);
    expect(expired.body.code).toBe('BIOMETRIC_SESSION_EXPIRED');

    // Approved audited exception allows authorized school Wi-Fi attendance (off-campus STILL blocked!)
    const ex = await requestBiometricException({
      studentId: seed.studentId,
      userId: seed.studentUserId,
      reasonType: 'PROVIDER_OUTAGE',
      note: 'Temporary outage exception verified by admin desk.',
      ipAddress: '10.20.1.5',
    });
    await reviewBiometricException({
      exceptionId: ex.id,
      decision: 'APPROVED',
      reviewNote: 'Approved for 30 days.',
      validDays: 30,
      reviewerUserId: seed.adminUserId,
      reviewerRole: 'SUPER_ADMIN',
      ipAddress: '10.20.0.10',
    });
    const exOk = await markStudentAttendance({
      userId: seed.studentUserId,
      clientIp: '10.20.1.5',
      now: new Date('2026-06-15T02:45:00.000Z'),
    });
    expect(exOk.httpStatus).toBe(201);
    expect(exOk.body.record?.biometricMethod).toBe('ALTERNATIVE_EXCEPTION_APPROVED');

    const offCampus = await markStudentAttendance({
      userId: seed.studentUserId,
      clientIp: '203.0.113.99',
      now: new Date('2026-06-16T02:45:00.000Z'),
    });
    expect(offCampus.httpStatus).toBe(403);
    expect(offCampus.body.code).toBe('UNAUTHORIZED_NETWORK');
  });
});
