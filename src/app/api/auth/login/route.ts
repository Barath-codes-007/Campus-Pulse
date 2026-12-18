import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/lib/db';
import {
  attachSessionCookies,
  createSession,
  type UserRole,
} from '@/lib/auth';
import { recordAudit } from '@/lib/audit';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';
import { decryptSecret, hashToken, safeEqual, verifyTotpCode } from '@/lib/security/crypto';
import { verifyOrigin } from '@/lib/security/csrf';
import { verifyPassword } from '@/lib/security/password';
import { checkRateLimit } from '@/lib/security/rate-limit';

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
  portal: z.enum(['student', 'admin']).optional(),
  totpCode: z.string().trim().max(16).optional(),
});

export async function POST(req: NextRequest) {
  try {
    if (!verifyOrigin(req)) {
      return jsonError('Invalid request origin', 403, 'INVALID_ORIGIN');
    }

    const clientIp = resolveTrustedClientIp(req);
    const ipRate = checkRateLimit(`login:ip:${clientIp}`, 25, 10 * 60_000);
    if (!ipRate.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Too many login attempts from this network. Please try again later.',
          code: 'RATE_LIMITED',
        },
        { status: 429, headers: { 'Retry-After': String(ipRate.retryAfterSeconds) } }
      );
    }

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const { email, password, portal, totpCode } = loginSchema.parse(parsed.data);
    const normalizedEmail = email.toLowerCase();

    const userRes = await query<{
      id: string;
      email: string;
      password_hash: string;
      full_name: string;
      role: UserRole;
      is_active: boolean;
      mfa_enabled: boolean;
      mfa_secret_enc: string | null;
      mfa_backup_codes_hash: string[] | null;
      failed_login_attempts: number;
      locked_until: string | Date | null;
    }>(
      `SELECT id, email, password_hash, full_name, role, is_active, mfa_enabled,
              mfa_secret_enc, mfa_backup_codes_hash, failed_login_attempts, locked_until
       FROM users WHERE email = $1`,
      [normalizedEmail]
    );

    const user = userRes.rows[0];
    if (user?.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
      await recordAudit({
        actorUserId: user.id,
        actorRole: user.role,
        action: 'LOGIN_LOCKED_OUT',
        status: 'BLOCKED',
        ipAddress: clientIp,
        metadata: { email: normalizedEmail },
      });
      return jsonError(
        'Account temporarily locked due to repeated failed attempts. Try again later.',
        423,
        'ACCOUNT_LOCKED'
      );
    }

    const passwordValid = user ? await verifyPassword(user.password_hash, password) : false;

    if (!user || !passwordValid) {
      await query(
        'INSERT INTO login_attempts (email, ip_address, success, failure_reason) VALUES ($1, $2, FALSE, $3)',
        [normalizedEmail, clientIp, 'INVALID_CREDENTIALS']
      );

      if (user) {
        const nextAttempts = user.failed_login_attempts + 1;
        const lockMinutes = nextAttempts >= 10 ? 30 : nextAttempts >= 5 ? 5 : 0;
        await query(
          `UPDATE users
           SET failed_login_attempts = $1,
               locked_until = CASE WHEN $2 > 0 THEN NOW() + ($2 || ' minutes')::interval ELSE NULL END,
               updated_at = NOW()
           WHERE id = $3`,
          [nextAttempts, lockMinutes, user.id]
        );
      }

      await recordAudit({
        actorUserId: user?.id ?? null,
        actorRole: user?.role ?? null,
        action: 'LOGIN_FAILED',
        status: 'FAILURE',
        ipAddress: clientIp,
        metadata: { email: normalizedEmail },
      });

      return jsonError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    if (!user.is_active) {
      await recordAudit({
        actorUserId: user.id,
        actorRole: user.role,
        action: 'LOGIN_INACTIVE_ACCOUNT',
        status: 'BLOCKED',
        ipAddress: clientIp,
      });
      return jsonError('This account has been deactivated. Contact your administrator.', 403, 'ACCOUNT_INACTIVE');
    }

    // Strict portal separation check
    if (portal === 'student' && user.role !== 'STUDENT') {
      return jsonError('Staff accounts must sign in through the Admin Portal.', 403, 'WRONG_PORTAL');
    }
    if (portal === 'admin' && user.role === 'STUDENT') {
      return jsonError('Students must sign in through the Student Portal.', 403, 'WRONG_PORTAL');
    }

    // MFA Verification when enabled
    let mfaVerified = !user.mfa_enabled;
    if (user.mfa_enabled) {
      if (!totpCode) {
        return NextResponse.json(
          {
            ok: false,
            mfaRequired: true,
            code: 'MFA_REQUIRED',
            error: 'Enter your 6-digit authenticator code or backup code.',
          },
          { status: 401 }
        );
      }

      let codeOk = false;
      if (user.mfa_secret_enc) {
        const secret = decryptSecret(user.mfa_secret_enc);
        codeOk = verifyTotpCode(secret, totpCode);
      }

      // Check single-use backup codes if TOTP didn't match
      if (!codeOk && Array.isArray(user.mfa_backup_codes_hash)) {
        const candidateHash = hashToken(totpCode.toUpperCase(), 'mfa-backup');
        const idx = user.mfa_backup_codes_hash.findIndex((h) => safeEqual(h, candidateHash));
        if (idx !== -1) {
          codeOk = true;
          const remaining = user.mfa_backup_codes_hash.filter((_, i) => i !== idx);
          await query('UPDATE users SET mfa_backup_codes_hash = $1::jsonb WHERE id = $2', [
            JSON.stringify(remaining),
            user.id,
          ]);
        }
      }

      if (!codeOk) {
        await recordAudit({
          actorUserId: user.id,
          actorRole: user.role,
          action: 'LOGIN_MFA_FAILED',
          status: 'FAILURE',
          ipAddress: clientIp,
        });
        return jsonError('Invalid MFA verification code.', 401, 'INVALID_MFA');
      }
      mfaVerified = true;
    }

    // Reset lockout counter and record successful login
    await query(
      `UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [user.id]
    );
    await query(
      'INSERT INTO login_attempts (email, ip_address, success) VALUES ($1, $2, TRUE)',
      [normalizedEmail, clientIp]
    );

    const session = await createSession({
      userId: user.id,
      role: user.role,
      ipAddress: clientIp,
      userAgent: req.headers.get('user-agent') ?? 'unknown',
      mfaVerified,
    });

    await recordAudit({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'LOGIN_SUCCESS',
      status: 'SUCCESS',
      ipAddress: clientIp,
      metadata: { portal: portal ?? 'auto', mfaUsed: user.mfa_enabled },
    });

    const res = NextResponse.json({
      ok: true,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        mfaEnabled: user.mfa_enabled,
      },
      csrfToken: session.csrfToken,
    });

    attachSessionCookies(res, session.sessionToken, session.csrfToken, session.expiresAt);
    return res;
  } catch (err) {
    return handleApiError(err, 'auth.login');
  }
}
