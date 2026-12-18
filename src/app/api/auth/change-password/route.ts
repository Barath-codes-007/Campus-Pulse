import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { query, withTransaction } from '@/lib/db';
import { recordAuditInTx } from '@/lib/audit';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';
import { hashPassword, validatePasswordStrength, verifyPassword } from '@/lib/security/password';

const changeSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});

export async function POST(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req);
    if (!guard.ok) return guard.response;

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const { currentPassword, newPassword } = changeSchema.parse(parsed.data);

    const strength = validatePasswordStrength(newPassword, guard.user.role);
    if (!strength.valid) return jsonError(strength.message ?? 'Weak password', 400);

    const userRes = await query<{ password_hash: string }>(
      'SELECT password_hash FROM users WHERE id = $1',
      [guard.user.id]
    );
    const currentHash = userRes.rows[0]?.password_hash;
    if (!currentHash || !(await verifyPassword(currentHash, currentPassword))) {
      return jsonError('Current password is incorrect.', 401);
    }

    const newHash = await hashPassword(newPassword);
    const ip = resolveTrustedClientIp(req);

    await withTransaction(async (client) => {
      await client.query(
        'UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2',
        [newHash, guard.user.id]
      );
      await client.query(
        'UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL',
        [guard.user.id, guard.user.sessionId]
      );
      await recordAuditInTx(client, {
        actorUserId: guard.user.id,
        actorRole: guard.user.role,
        action: 'PASSWORD_CHANGED',
        status: 'SUCCESS',
        ipAddress: ip,
      });
    });

    return NextResponse.json({ ok: true, message: 'Password updated successfully.' });
  } catch (err) {
    return handleApiError(err, 'auth.change_password');
  }
}
