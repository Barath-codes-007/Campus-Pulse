import { describe, it, expect, beforeEach } from 'vitest';
import { hashPassword, verifyPassword, validatePasswordStrength } from '@/lib/security/password';
import {
  decryptSecret,
  encryptSecret,
  generateTotpCode,
  generateTotpSecret,
  verifyTotpCode,
} from '@/lib/security/crypto';
import { verifyAuditChain } from '@/lib/audit';
import { query } from '@/lib/db';
import { POST as loginPost } from '@/app/api/auth/login/route';
import { POST as logoutPost } from '@/app/api/auth/logout/route';
import { POST as resetPost } from '@/app/api/auth/reset-password/route';
import { POST as mfaPost } from '@/app/api/auth/mfa/route';
import { GET as meGet } from '@/app/api/auth/me/route';
import { extractCookies, makeRequest, setupFreshTestDb } from './test-helpers';

describe('Authentication, Cryptography, MFA & Tamper-Resistant Audit', () => {
  beforeEach(async () => {
    await setupFreshTestDb();
  });

  it('hashes and verifies passwords with Argon2id and enforces strength policy', async () => {
    const h = await hashPassword('SecurePass#2026');
    expect(h.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(h, 'SecurePass#2026')).toBe(true);
    expect(await verifyPassword(h, 'WrongPass')).toBe(false);

    expect(validatePasswordStrength('short', 'STUDENT').valid).toBe(false);
    expect(validatePasswordStrength('Student@2026', 'STUDENT').valid).toBe(true);
    expect(validatePasswordStrength('Abcdef12', 'ADMIN').valid).toBe(false);
  });

  it('encrypts MFA secrets with AES-256-GCM and verifies TOTP codes', () => {
    const secret = generateTotpSecret();
    const enc = encryptSecret(secret);
    expect(enc).not.toContain(secret);
    expect(decryptSecret(enc)).toBe(secret);

    const code = generateTotpCode(secret);
    expect(verifyTotpCode(secret, code)).toBe(true);
    expect(verifyTotpCode(secret, '000000')).toBe(false);
  });

  it('authenticates student and admin on their respective portals and blocks cross-portal login', async () => {
    // Student blocked on admin portal
    const wrongPortal = await loginPost(
      makeRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        body: { email: 'aarav.sharma@oakridge.edu', password: 'Student@2026', portal: 'admin' },
      })
    );
    expect(wrongPortal.status).toBe(403);

    // Student succeeds on student portal
    const okStudent = await loginPost(
      makeRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        body: { email: 'aarav.sharma@oakridge.edu', password: 'Student@2026', portal: 'student' },
      })
    );
    expect(okStudent.status).toBe(200);
    const cookies = extractCookies(okStudent);
    expect(cookies.cp_session).toBeTruthy();
    expect(cookies.cp_csrf).toBeTruthy();

    // Session works and logout revokes it
    const meOk = await meGet(makeRequest('http://localhost:3000/api/auth/me', { cookies }));
    expect(meOk.status).toBe(200);

    const logoutRes = await logoutPost(
      makeRequest('http://localhost:3000/api/auth/logout', {
        method: 'POST',
        cookies,
        headers: { 'x-csrf-token': cookies.cp_csrf! },
      })
    );
    expect(logoutRes.status).toBe(200);

    const meAfterLogout = await meGet(makeRequest('http://localhost:3000/api/auth/me', { cookies }));
    expect(meAfterLogout.status).toBe(401);
  });

  it('locks account after repeated failed logins and supports single-use password reset', async () => {
    for (let i = 0; i < 5; i++) {
      const fail = await loginPost(
        makeRequest('http://localhost:3000/api/auth/login', {
          method: 'POST',
          body: { email: 'aarav.sharma@oakridge.edu', password: 'WrongPassword1', portal: 'student' },
        })
      );
      expect(fail.status).toBe(401);
    }

    const locked = await loginPost(
      makeRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        body: { email: 'aarav.sharma@oakridge.edu', password: 'Student@2026', portal: 'student' },
      })
    );
    expect(locked.status).toBe(423);

    // Reset password unlocks account and invalidates token after single use
    const reqReset = await resetPost(
      makeRequest('http://localhost:3000/api/auth/reset-password', {
        method: 'POST',
        body: { email: 'aarav.sharma@oakridge.edu' },
      })
    );
    const resetData = (await reqReset.json()) as { devResetToken: string };
    expect(resetData.devResetToken).toBeTruthy();

    const confirmReset = await resetPost(
      makeRequest('http://localhost:3000/api/auth/reset-password', {
        method: 'POST',
        body: { token: resetData.devResetToken, newPassword: 'NewStudent@2026' },
      })
    );
    expect(confirmReset.status).toBe(200);

    // Replay same reset token fails
    const replayReset = await resetPost(
      makeRequest('http://localhost:3000/api/auth/reset-password', {
        method: 'POST',
        body: { token: resetData.devResetToken, newPassword: 'NewStudent@2027' },
      })
    );
    expect(replayReset.status).toBe(400);

    // Login with new password succeeds
    const loginNew = await loginPost(
      makeRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        body: { email: 'aarav.sharma@oakridge.edu', password: 'NewStudent@2026', portal: 'student' },
      })
    );
    expect(loginNew.status).toBe(200);
  });

  it('enforces TOTP MFA enrollment and challenge on admin login', async () => {
    const loginRes = await loginPost(
      makeRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        body: { email: 'admin@oakridge.edu', password: 'AdminSchool@2026!', portal: 'admin' },
      })
    );
    const cookies = extractCookies(loginRes);

    const begin = await mfaPost(
      makeRequest('http://localhost:3000/api/auth/mfa', {
        method: 'POST',
        cookies,
        headers: { 'x-csrf-token': cookies.cp_csrf! },
        body: { action: 'begin_setup' },
      })
    );
    const { secret } = (await begin.json()) as { secret: string };
    const code = generateTotpCode(secret);

    const confirm = await mfaPost(
      makeRequest('http://localhost:3000/api/auth/mfa', {
        method: 'POST',
        cookies,
        headers: { 'x-csrf-token': cookies.cp_csrf! },
        body: { action: 'confirm_setup', code },
      })
    );
    expect(confirm.status).toBe(200);

    // Next login without TOTP fails with MFA_REQUIRED
    const noMfaLogin = await loginPost(
      makeRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        body: { email: 'admin@oakridge.edu', password: 'AdminSchool@2026!', portal: 'admin' },
      })
    );
    expect(noMfaLogin.status).toBe(401);
    const noMfaJson = (await noMfaLogin.json()) as { mfaRequired: boolean };
    expect(noMfaJson.mfaRequired).toBe(true);

    // Login with valid TOTP succeeds
    const okMfaLogin = await loginPost(
      makeRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        body: {
          email: 'admin@oakridge.edu',
          password: 'AdminSchool@2026!',
          portal: 'admin',
          totpCode: generateTotpCode(secret),
        },
      })
    );
    expect(okMfaLogin.status).toBe(200);
  });

  it('maintains tamper-resistant hash-chained audit logs', async () => {
    const chain = await verifyAuditChain(500);
    expect(chain.valid).toBe(true);
    expect(chain.checkedCount).toBeGreaterThan(0);

    await expect(
      query("UPDATE audit_logs SET action = 'TAMPERED'")
    ).rejects.toThrow(/append-only/);
    await expect(
      query('DELETE FROM audit_logs')
    ).rejects.toThrow(/append-only/);
  });
});
