import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query, withTransaction } from '@/lib/db';
import { env } from '@/lib/env';
import { recordAudit, recordAuditInTx } from '@/lib/audit';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';
import { generateRandomToken, hashToken } from '@/lib/security/crypto';
import { verifyOrigin } from '@/lib/security/csrf';
import { hashPassword, validatePasswordStrength } from '@/lib/security/password';
import { checkRateLimit } from '@/lib/security/rate-limit';
import type { UserRole } from '@/lib/auth';

const requestSchema = z.object({
  email: z.string().trim().email(),
});

const confirmSchema = z.object({
  token: z.string().min(32).max(128),
  newPassword: z.string().min(8).max(128),
});

export async function POST(req: NextRequest) {
  try {
    if (!verifyOrigin(req)) return jsonError('Invalid request origin', 403);
    const clientIp = resolveTrustedClientIp(req);
    const rl = checkRateLimit(`pwreset:${clientIp}`, 10, 15 * 60_000);
    if (!rl.allowed) return jsonError('Too many reset requests. Please try later.', 429);

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;

    const body = parsed.data as Record<string, unknown>;
    if ('token' in body && 'newPassword' in body) {
      const { token, newPassword } = confirmSchema.parse(body);
      const tokenHash = hashToken(token, env.passwordResetSecret);

      const outcome = await withTransaction(async (client) => {
        const tokRes = await client.query<{
          id: string;
          user_id: string;
          role: UserRole;
        }>(
          `SELECT prt.id, prt.user_id, u.role
           FROM password_reset_tokens prt
           JOIN users u ON u.id = prt.user_id
           WHERE prt.token_hash = $1 AND prt.used_at IS NULL AND prt.expires_at > NOW()
           FOR UPDATE`,
          [tokenHash]
        );
        const row = tokRes.rows[0];
        if (!row) {
          return { ok: false as const, status: 400, error: 'Invalid or expired reset token.' };
        }

        const strength = validatePasswordStrength(newPassword, row.role);
        if (!strength.valid) {
          return { ok: false as const, status: 400, error: strength.message ?? 'Weak password' };
        }

        const newHash = await hashPassword(newPassword);
        await client.query(
          'UPDATE users SET password_hash = $1, failed_login_attempts = 0, locked_until = NULL, updated_at = NOW() WHERE id = $2',
          [newHash, row.user_id]
        );
        await client.query('UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1', [row.id]);
        await client.query('UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [
          row.user_id,
        ]);

        await recordAuditInTx(client, {
          actorUserId: row.user_id,
          actorRole: row.role,
          action: 'PASSWORD_RESET_COMPLETED',
          status: 'SUCCESS',
          ipAddress: clientIp,
        });

        return { ok: true as const };
      });

      if (!outcome.ok) return jsonError(outcome.error, outcome.status);
      return NextResponse.json({ ok: true, message: 'Password updated successfully. Please sign in.' });
    }

    const { email } = requestSchema.parse(body);
    const userRes = await query<{ id: string; role: UserRole; is_active: boolean }>(
      'SELECT id, role, is_active FROM users WHERE email = $1',
      [email.toLowerCase()]
    );

    const user = userRes.rows[0];
    let devResetToken: string | undefined;
    if (user && user.is_active) {
      const rawToken = generateRandomToken(32);
      const tokenHash = hashToken(rawToken, env.passwordResetSecret);
      await query(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, NOW() + interval '30 minutes')`,
        [user.id, tokenHash]
      );
      await recordAudit({
        actorUserId: user.id,
        actorRole: user.role,
        action: 'PASSWORD_RESET_REQUESTED',
        status: 'SUCCESS',
        ipAddress: clientIp,
      });
      if (!env.isProd) {
        devResetToken = rawToken;
      }
    }

    return NextResponse.json({
      ok: true,
      message: 'If an active account matches that email, password reset instructions have been issued.',
      ...(devResetToken ? { devResetToken } : {}),
    });
  } catch (err) {
    return handleApiError(err, 'auth.password_reset');
  }
}
