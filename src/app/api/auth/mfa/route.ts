import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { query } from '@/lib/db';
import { recordAudit } from '@/lib/audit';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';
import {
  buildTotpUri,
  decryptSecret,
  encryptSecret,
  generateBackupCodes,
  generateTotpSecret,
  verifyTotpCode,
} from '@/lib/security/crypto';

const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('begin_setup') }),
  z.object({ action: z.literal('confirm_setup'), code: z.string().trim().length(6) }),
  z.object({ action: z.literal('disable'), code: z.string().trim().length(6) }),
]);

export async function POST(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN', 'TEACHER']);
    if (!guard.ok) return guard.response;

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const body = actionSchema.parse(parsed.data);
    const ip = resolveTrustedClientIp(req);

    if (body.action === 'begin_setup') {
      const secret = generateTotpSecret();
      const encrypted = encryptSecret(secret);
      await query(
        'UPDATE users SET mfa_secret_enc = $1, mfa_enabled = FALSE, updated_at = NOW() WHERE id = $2',
        [encrypted, guard.user.id]
      );
      return NextResponse.json({
        ok: true,
        secret,
        otpauthUri: buildTotpUri(secret, guard.user.email),
      });
    }

    const userRes = await query<{ mfa_secret_enc: string | null; mfa_enabled: boolean }>(
      'SELECT mfa_secret_enc, mfa_enabled FROM users WHERE id = $1',
      [guard.user.id]
    );
    const row = userRes.rows[0];
    if (!row?.mfa_secret_enc) {
      return jsonError('MFA setup has not been initiated.', 400);
    }

    const secret = decryptSecret(row.mfa_secret_enc);
    if (!verifyTotpCode(secret, body.code)) {
      return jsonError('Invalid 6-digit authenticator code.', 400);
    }

    if (body.action === 'confirm_setup') {
      const backup = generateBackupCodes(8);
      await query(
        `UPDATE users SET mfa_enabled = TRUE, mfa_backup_codes_hash = $1::jsonb, updated_at = NOW() WHERE id = $2`,
        [JSON.stringify(backup.hashes), guard.user.id]
      );
      await query('UPDATE user_sessions SET mfa_verified = TRUE WHERE id = $1', [guard.user.sessionId]);
      await recordAudit({
        actorUserId: guard.user.id,
        actorRole: guard.user.role,
        action: 'MFA_ENABLED',
        status: 'SUCCESS',
        ipAddress: ip,
      });
      return NextResponse.json({
        ok: true,
        mfaEnabled: true,
        backupCodes: backup.plain,
      });
    }

    await query(
      `UPDATE users SET mfa_enabled = FALSE, mfa_secret_enc = NULL, mfa_backup_codes_hash = NULL, updated_at = NOW() WHERE id = $1`,
      [guard.user.id]
    );
    await recordAudit({
      actorUserId: guard.user.id,
      actorRole: guard.user.role,
      action: 'MFA_DISABLED',
      status: 'SUCCESS',
      ipAddress: ip,
    });
    return NextResponse.json({ ok: true, mfaEnabled: false });
  } catch (err) {
    return handleApiError(err, 'auth.mfa');
  }
}
