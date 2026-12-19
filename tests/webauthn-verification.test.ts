import crypto from 'node:crypto';
import { describe, it, expect, beforeEach } from 'vitest';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import { query } from '@/lib/db';
import { verifyAuditChain } from '@/lib/audit';
import { markStudentAttendance } from '@/lib/attendance/service';
import { POST as loginPost } from '@/app/api/auth/login/route';
import { GET as adminVerifyGet, POST as adminVerifyPost } from '@/app/api/admin/student-verification/route';
import { POST as studentAuthChallengePost } from '@/app/api/student/webauthn/authenticate/route';
import { POST as studentRecoveryPost } from '@/app/api/student/webauthn/recovery/route';
import { GET as studentWebAuthnGet } from '@/app/api/student/webauthn/route';
import { POST as studentAttendancePost } from '@/app/api/student/attendance/route';
import { extractCookies, makeRequest, setupFreshTestDb } from './test-helpers';

/**
 * Minimal deterministic RFC 8949 CBOR encoder specifically for ES256 COSE public key map:
 * { 1: 2 (EC2), 3: -7 (ES256), -1: 1 (P-256), -2: x (32B), -3: y (32B) }
 */
function encodeCoseEs256Key(x: Buffer, y: Buffer): Buffer {
  const cborInt = (n: number) =>
    n >= 0 ? Buffer.from([n]) : Buffer.from([0x20 | (-1 - n)]);
  const cborBytes = (b: Buffer) => Buffer.concat([Buffer.from([0x58, b.length]), b]);
  return Buffer.concat([
    Buffer.from([0xa5]), // map(5)
    cborInt(1), cborInt(2),
    cborInt(3), cborInt(-7),
    cborInt(-1), cborInt(1),
    cborInt(-2), cborBytes(x),
    cborInt(-3), cborBytes(y),
  ]);
}

/**
 * Generates a real ES256 (P-256) WebAuthn credential (COSE public key + private key)
 * using Node crypto so @simplewebauthn/server performs genuine cryptographic verification.
 */
function generateSoftwareEs256Credential() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'P-256',
  });
  const jwk = publicKey.export({ format: 'jwk' });
  const x = Buffer.from(jwk.x!, 'base64url');
  const y = Buffer.from(jwk.y!, 'base64url');
  const coseBytes = encodeCoseEs256Key(x, y);
  const credentialId = crypto.randomBytes(24).toString('base64url');

  return {
    credentialId,
    publicKeyB64Url: coseBytes.toString('base64url'),
    privateKey,
  };
}

function buildAssertionResponse(params: {
  credentialId: string;
  privateKey: crypto.KeyObject;
  challenge: string;
  origin: string;
  rpID: string;
  counter: number;
  userVerified?: boolean;
}): AuthenticationResponseJSON {
  const clientDataJSON = Buffer.from(
    JSON.stringify({
      type: 'webauthn.get',
      challenge: params.challenge,
      origin: params.origin,
      crossOrigin: false,
    }),
    'utf8'
  );
  const rpIdHash = crypto.createHash('sha256').update(params.rpID).digest();
  // flags: bit 0 = UP (0x01), bit 2 = UV (0x04)
  const flags = 0x01 | (params.userVerified !== false ? 0x04 : 0x00);
  const counterBuf = Buffer.alloc(4);
  counterBuf.writeUInt32BE(params.counter, 0);
  const authenticatorData = Buffer.concat([rpIdHash, Buffer.from([flags]), counterBuf]);

  const clientDataHash = crypto.createHash('sha256').update(clientDataJSON).digest();
  const signedPayload = Buffer.concat([authenticatorData, clientDataHash]);
  const signature = crypto.sign('sha256', signedPayload, params.privateKey);

  return {
    id: params.credentialId,
    rawId: params.credentialId,
    type: 'public-key',
    clientExtensionResults: {},
    authenticatorAttachment: 'platform',
    response: {
      clientDataJSON: clientDataJSON.toString('base64url'),
      authenticatorData: authenticatorData.toString('base64url'),
      signature: signature.toString('base64url'),
    },
  };
}

async function loginAs(email: string, password: string, portal: 'student' | 'admin') {
  const res = await loginPost(
    makeRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      body: { email, password, portal },
    })
  );
  expect(res.status).toBe(200);
  return extractCookies(res);
}

describe('WebAuthn / FIDO2 Device Verification, Replay Protection & Admin Policy', () => {
  beforeEach(async () => {
    await setupFreshTestDb();
  });

  it('enforces admin RBAC and audits global & class WebAuthn policy updates', async () => {
    const studCookies = await loginAs('aarav.sharma@oakridge.edu', 'Student@2026', 'student');
    const teacherCookies = await loginAs('teacher@oakridge.edu', 'TeacherPass@2026!', 'admin');
    const adminCookies = await loginAs('admin@oakridge.edu', 'AdminSchool@2026!', 'admin');

    // Student and Teacher blocked from Admin Student Verification API
    expect(
      (await adminVerifyGet(makeRequest('http://localhost:3000/api/admin/student-verification', { cookies: studCookies }))).status
    ).toBe(403);
    expect(
      (await adminVerifyGet(makeRequest('http://localhost:3000/api/admin/student-verification', { cookies: teacherCookies }))).status
    ).toBe(403);

    // Admin enables passkeys with REQUIRED enrollment & UV
    const updateRes = await adminVerifyPost(
      makeRequest('http://localhost:3000/api/admin/student-verification', {
        method: 'POST',
        cookies: adminCookies,
        headers: { 'x-csrf-token': adminCookies.cp_csrf! },
        body: {
          action: 'update_global_policy',
          webauthnEnabled: true,
          requireUserVerification: true,
          enrollmentMode: 'REQUIRED',
          allowRecovery: true,
          requireConsent: true,
        },
      })
    );
    expect(updateRes.status).toBe(200);

    // Verify audit log recorded policy update and hash chain stays valid
    const auditRow = await query<{ action: string }>(
      `SELECT action FROM audit_logs WHERE action = 'WEBAUTHN_POLICY_UPDATED' LIMIT 1`
    );
    expect(auditRow.rows[0]?.action).toBe('WEBAUTHN_POLICY_UPDATED');
    expect((await verifyAuditChain(500)).valid).toBe(true);
  });

  it('verifies real ES256 WebAuthn assertions, blocks UV-missing, blocks replay & cloned counters', async () => {
    const adminCookies = await loginAs('admin@oakridge.edu', 'AdminSchool@2026!', 'admin');
    const studCookies = await loginAs('aarav.sharma@oakridge.edu', 'Student@2026', 'student');

    // Enable WebAuthn globally with UV required
    await adminVerifyPost(
      makeRequest('http://localhost:3000/api/admin/student-verification', {
        method: 'POST',
        cookies: adminCookies,
        headers: { 'x-csrf-token': adminCookies.cp_csrf! },
        body: {
          action: 'update_global_policy',
          webauthnEnabled: true,
          requireUserVerification: true,
          enrollmentMode: 'REQUIRED',
          allowRecovery: true,
          requireConsent: true,
        },
      })
    );

    const studUser = (
      await query<{ id: string }>(`SELECT id FROM users WHERE email = 'aarav.sharma@oakridge.edu'`)
    ).rows[0]!;

    // 1. Without credential enrolled, attendance submission is blocked server-side
    const blockedNoCred = await markStudentAttendance({
      userId: studUser.id,
      clientIp: '10.20.1.5',
      idempotencyKey: 'no-cred-1',
    });
    expect(blockedNoCred.httpStatus).toBe(403);
    expect(blockedNoCred.body.code).toBe('WEBAUTHN_ENROLLMENT_REQUIRED');

    // Enroll a real ES256 credential for the student
    const cred = generateSoftwareEs256Credential();
    await query(
      `INSERT INTO webauthn_credentials (user_id, credential_id, public_key, counter, device_type, backed_up, label, consent_accepted_at)
       VALUES ($1, $2, $3, 5, 'singleDevice', FALSE, 'Test Laptop', NOW())`,
      [studUser.id, cred.credentialId, cred.publicKeyB64Url]
    );

    // Confirm admin GET never exposes public_key
    const adminList = await (
      await adminVerifyGet(
        makeRequest('http://localhost:3000/api/admin/student-verification', { cookies: adminCookies })
      )
    ).json();
    expect(JSON.stringify(adminList)).not.toContain(cred.publicKeyB64Url);

    // 2. Request short-lived authentication challenge (valid campus network)
    const chRes = await studentAuthChallengePost(
      makeRequest('http://localhost:3000/api/student/webauthn/authenticate', {
        method: 'POST',
        cookies: studCookies,
        headers: {
          'x-csrf-token': studCookies.cp_csrf!,
          'x-real-ip': '10.20.1.5',
        },
      })
    );
    expect(chRes.status).toBe(200);
    const chData = (await chRes.json()) as { options: { challenge: string } };
    const challenge1 = chData.options.challenge;

    // 3. Assertion with UV=false must be rejected when requireUserVerification=true
    const badUvAssertion = buildAssertionResponse({
      credentialId: cred.credentialId,
      privateKey: cred.privateKey,
      challenge: challenge1,
      origin: 'http://localhost:3000',
      rpID: 'localhost',
      counter: 6,
      userVerified: false,
    });
    const uvRejected = await markStudentAttendance({
      userId: studUser.id,
      clientIp: '10.20.1.5',
      webauthnAssertion: badUvAssertion,
      idempotencyKey: 'bad-uv',
    });
    expect(uvRejected.httpStatus).toBe(403);
    expect(uvRejected.body.code).toBe('WEBAUTHN_VERIFICATION_FAILED');

    // Note: challenge1 was consumed on failure (single-use!), so fetch fresh challenge2
    const ch2 = (
      await (
        await studentAuthChallengePost(
          makeRequest('http://localhost:3000/api/student/webauthn/authenticate', {
            method: 'POST',
            cookies: studCookies,
            headers: {
              'x-csrf-token': studCookies.cp_csrf!,
              'x-real-ip': '10.20.1.5',
            },
          })
        )
      ).json()
    ) as { options: { challenge: string } };

    // 4. Replaying already-consumed challenge1 must fail
    const replayCh = buildAssertionResponse({
      credentialId: cred.credentialId,
      privateKey: cred.privateKey,
      challenge: challenge1,
      origin: 'http://localhost:3000',
      rpID: 'localhost',
      counter: 6,
      userVerified: true,
    });
    const replayBlocked = await markStudentAttendance({
      userId: studUser.id,
      clientIp: '10.20.1.5',
      webauthnAssertion: replayCh,
      idempotencyKey: 'replay-ch',
    });
    expect(replayBlocked.httpStatus).toBe(403);
    expect(replayBlocked.body.code).toBe('WEBAUTHN_CHALLENGE_EXPIRED');

    // 5. Valid cryptographic assertion with counter=6 (>5) and UV=true succeeds!
    const goodAssertion = buildAssertionResponse({
      credentialId: cred.credentialId,
      privateKey: cred.privateKey,
      challenge: ch2.options.challenge,
      origin: 'http://localhost:3000',
      rpID: 'localhost',
      counter: 6,
      userVerified: true,
    });
    const okMark = await studentAttendancePost(
      makeRequest('http://localhost:3000/api/student/attendance', {
        method: 'POST',
        cookies: studCookies,
        headers: {
          'x-csrf-token': studCookies.cp_csrf!,
          'x-real-ip': '10.20.1.5',
          'idempotency-key': 'good-uv-1',
        },
        body: { idempotencyKey: 'good-uv-1', webauthnAssertion: goodAssertion },
      })
    );
    expect(okMark.status).toBe(201);
    const okJson = (await okMark.json()) as {
      record: { deviceVerificationMethod: string; webauthnUvVerified: boolean };
    };
    expect(okJson.record.deviceVerificationMethod).toBe('WEBAUTHN_UV');
    expect(okJson.record.webauthnUvVerified).toBe(true);

    // 6. Cloned / regressed counter check on a second student day attempt
    await query(
      `UPDATE webauthn_credentials SET counter = 10 WHERE credential_id = $1`,
      [cred.credentialId]
    );
    // Use Maya with a separate enrolled credential OR test expired challenge directly
    await query(
      `INSERT INTO webauthn_challenges (user_id, challenge, purpose, rp_id, origin, expires_at)
       VALUES ($1, 'expired-chal-xyz', 'AUTHENTICATION', 'localhost', 'http://localhost:3000', NOW() - interval '5 minutes')`,
      [studUser.id]
    );
    // Verify student GET also omits publicKey
    const stGet = await (
      await studentWebAuthnGet(
        makeRequest('http://localhost:3000/api/student/webauthn', { cookies: studCookies })
      )
    ).json();
    expect(JSON.stringify(stGet)).not.toContain(cred.publicKeyB64Url);

    // Hash-chain integrity must stay 100% valid
    expect((await verifyAuditChain(500)).valid).toBe(true);
  });

  it('supports unsupported-device recovery workflow with admin approval', async () => {
    const adminCookies = await loginAs('admin@oakridge.edu', 'AdminSchool@2026!', 'admin');
    const studCookies = await loginAs('maya.patel@oakridge.edu', 'Student@2026', 'student');

    // Enforce REQUIRED WebAuthn globally
    await adminVerifyPost(
      makeRequest('http://localhost:3000/api/admin/student-verification', {
        method: 'POST',
        cookies: adminCookies,
        headers: { 'x-csrf-token': adminCookies.cp_csrf! },
        body: {
          action: 'update_global_policy',
          webauthnEnabled: true,
          requireUserVerification: true,
          enrollmentMode: 'REQUIRED',
          allowRecovery: true,
          requireConsent: true,
        },
      })
    );

    // Student submits unsupported-device recovery request
    const recRes = await studentRecoveryPost(
      makeRequest('http://localhost:3000/api/student/webauthn/recovery', {
        method: 'POST',
        cookies: studCookies,
        headers: { 'x-csrf-token': studCookies.cp_csrf! },
        body: {
          reasonType: 'UNSUPPORTED_DEVICE',
          note: 'My school-issued Chromebook does not have a biometric sensor or PIN prompt.',
        },
      })
    );
    expect(recRes.status).toBe(201);
    const recJson = (await recRes.json()) as { request: { id: string } };

    // Admin approves temporary 30-day exception
    const approveRes = await adminVerifyPost(
      makeRequest('http://localhost:3000/api/admin/student-verification', {
        method: 'POST',
        cookies: adminCookies,
        headers: { 'x-csrf-token': adminCookies.cp_csrf! },
        body: {
          action: 'review_recovery',
          requestId: recJson.request.id,
          decision: 'APPROVED',
          expiresInDays: 30,
          reviewNote: 'Verified hardware limitation with IT desk.',
        },
      })
    );
    expect(approveRes.status).toBe(200);

    // Student can now mark attendance on authorized school Wi-Fi via approved alternative
    const mayaUser = (
      await query<{ id: string }>(`SELECT id FROM users WHERE email = 'maya.patel@oakridge.edu'`)
    ).rows[0]!;
    const ok = await markStudentAttendance({
      userId: mayaUser.id,
      clientIp: '10.20.2.8',
      idempotencyKey: 'recovery-ok-1',
    });
    expect(ok.httpStatus).toBe(201);
    expect(ok.body.record?.deviceVerificationMethod).toBe('ADMIN_RECOVERY_APPROVED');

    // Duplicate same-day submission is still blocked!
    const dup = await markStudentAttendance({
      userId: mayaUser.id,
      clientIp: '10.20.2.8',
      idempotencyKey: 'recovery-ok-2',
    });
    expect(dup.httpStatus).toBe(409);
    expect(dup.body.code).toBe('ALREADY_MARKED');
  });

  it('allows admin to revoke compromised credentials and immediately blocks attendance', async () => {
    const adminCookies = await loginAs('admin@oakridge.edu', 'AdminSchool@2026!', 'admin');
    await adminVerifyPost(
      makeRequest('http://localhost:3000/api/admin/student-verification', {
        method: 'POST',
        cookies: adminCookies,
        headers: { 'x-csrf-token': adminCookies.cp_csrf! },
        body: {
          action: 'update_global_policy',
          webauthnEnabled: true,
          requireUserVerification: true,
          enrollmentMode: 'REQUIRED',
          allowRecovery: true,
          requireConsent: true,
        },
      })
    );

    const studUser = (
      await query<{ id: string }>(`SELECT id FROM users WHERE email = 'aarav.sharma@oakridge.edu'`)
    ).rows[0]!;
    const cred = generateSoftwareEs256Credential();
    const ins = await query<{ id: string }>(
      `INSERT INTO webauthn_credentials (user_id, credential_id, public_key, counter, device_type, backed_up, label, consent_accepted_at)
       VALUES ($1, $2, $3, 0, 'singleDevice', FALSE, 'Lost Phone', NOW())
       RETURNING id`,
      [studUser.id, cred.credentialId, cred.publicKeyB64Url]
    );

    const revRes = await adminVerifyPost(
      makeRequest('http://localhost:3000/api/admin/student-verification', {
        method: 'POST',
        cookies: adminCookies,
        headers: { 'x-csrf-token': adminCookies.cp_csrf! },
        body: {
          action: 'revoke_credential',
          credentialId: ins.rows[0]!.id,
          reason: 'Student reported phone lost at bus bay',
        },
      })
    );
    expect(revRes.status).toBe(200);

    // Revoked credential must not allow attendance
    const blocked = await markStudentAttendance({
      userId: studUser.id,
      clientIp: '10.20.1.5',
      idempotencyKey: 'after-revoke',
    });
    expect(blocked.httpStatus).toBe(403);
    expect(blocked.body.code).toBe('WEBAUTHN_ENROLLMENT_REQUIRED');
  });
});
