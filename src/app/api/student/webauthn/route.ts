import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { recordAuditInTx } from '@/lib/audit';
import { query, withTransaction } from '@/lib/db';
import { handleApiError } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';
import {
  hasActiveApprovedRecovery,
  listStudentCredentials,
  resolveEffectiveWebAuthnPolicy,
} from '@/lib/webauthn/service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['STUDENT']);
    if (!guard.ok) return guard.response;

    const studentRes = await query<{ id: string; class_id: string }>(
      'SELECT id, class_id FROM students WHERE user_id = $1',
      [guard.user.id]
    );
    const student = studentRes.rows[0];
    if (!student) {
      return NextResponse.json({ ok: false, error: 'Student profile not found' }, { status: 404 });
    }

    const [policy, credentials, recovery, recoveryRequestsRes] = await Promise.all([
      resolveEffectiveWebAuthnPolicy(student.class_id),
      listStudentCredentials(guard.user.id, true),
      hasActiveApprovedRecovery(student.id),
      query<{
        id: string;
        reason_type: string;
        note: string;
        status: string;
        review_note: string | null;
        expires_at: string | Date | null;
        created_at: string | Date;
      }>(
        `SELECT id, reason_type, note, status, review_note, expires_at, created_at
         FROM verification_recovery_requests
         WHERE student_id = $1
         ORDER BY created_at DESC
         LIMIT 10`,
        [student.id]
      ),
    ]);

    return NextResponse.json({
      ok: true,
      policy,
      credentials: credentials.map((c) => ({
        id: c.id,
        label: c.label,
        deviceType: c.deviceType,
        backedUp: c.backedUp,
        transports: c.transports,
        createdAt: c.createdAt,
        lastUsedAt: c.lastUsedAt,
        revokedAt: c.revokedAt,
        revocationReason: c.revocationReason,
      })),
      activeCredentialCount: credentials.filter((c) => !c.revokedAt).length,
      recoveryApproved: recovery.approved,
      recoveryRequests: recoveryRequestsRes.rows,
    });
  } catch (err) {
    return handleApiError(err, 'student.webauthn_get');
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['STUDENT']);
    if (!guard.ok) return guard.response;

    const id = req.nextUrl.searchParams.get('id');
    if (!id) {
      return NextResponse.json({ ok: false, error: 'Credential ID is required' }, { status: 400 });
    }

    const clientIp = resolveTrustedClientIp(req);
    const result = await withTransaction(async (client) => {
      const upd = await client.query<{ id: string; label: string }>(
        `UPDATE webauthn_credentials
         SET revoked_at = NOW(),
             revoked_by = $1,
             revocation_reason = 'Removed by student'
         WHERE id = $2 AND user_id = $1 AND revoked_at IS NULL
         RETURNING id, label`,
        [guard.user.id, id]
      );
      const row = upd.rows[0];
      if (!row) return null;

      await recordAuditInTx(client, {
        actorUserId: guard.user.id,
        actorRole: 'STUDENT',
        action: 'WEBAUTHN_CREDENTIAL_REVOKED',
        targetType: 'webauthn_credential',
        targetId: row.id,
        status: 'SUCCESS',
        ipAddress: clientIp,
        metadata: { label: row.label, revokedByRole: 'STUDENT' },
      });
      return row;
    });

    if (!result) {
      return NextResponse.json({ ok: false, error: 'Active credential not found' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, revokedId: result.id });
  } catch (err) {
    return handleApiError(err, 'student.webauthn_delete');
  }
}
