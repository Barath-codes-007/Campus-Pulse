import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { recordAuditInTx } from '@/lib/audit';
import { query, withTransaction } from '@/lib/db';
import { handleApiError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';
import { resolveEffectiveWebAuthnPolicy } from '@/lib/webauthn/service';

const recoverySchema = z.object({
  reasonType: z.enum([
    'UNSUPPORTED_DEVICE',
    'LOST_DEVICE',
    'ACCESSIBILITY_OPT_OUT',
    'PARENT_CONSENT_OPT_OUT',
  ]),
  note: z.string().trim().min(8, 'Please explain why you need an approved alternative (at least 8 characters).').max(500),
});

export async function POST(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['STUDENT']);
    if (!guard.ok) return guard.response;

    const parsed = await parseJsonBody(req, 16 * 1024);
    if (!parsed.ok) return parsed.response;

    const valid = recoverySchema.safeParse(parsed.data);
    if (!valid.success) {
      return NextResponse.json(
        { ok: false, error: valid.error.issues[0]?.message ?? 'Invalid recovery request' },
        { status: 400 }
      );
    }

    const studentRes = await query<{ id: string; class_id: string }>(
      'SELECT id, class_id FROM students WHERE user_id = $1',
      [guard.user.id]
    );
    const student = studentRes.rows[0];
    if (!student) {
      return NextResponse.json({ ok: false, error: 'Student profile not found' }, { status: 404 });
    }

    const policy = await resolveEffectiveWebAuthnPolicy(student.class_id);
    if (!policy.allowRecovery && valid.data.reasonType !== 'PARENT_CONSENT_OPT_OUT' && valid.data.reasonType !== 'ACCESSIBILITY_OPT_OUT') {
      return NextResponse.json(
        { ok: false, error: 'Self-service recovery requests are currently disabled by school policy. Please visit the school administration office.' },
        { status: 403 }
      );
    }

    const clientIp = resolveTrustedClientIp(req);
    const created = await withTransaction(async (client) => {
      const existing = await client.query<{ id: string }>(
        `SELECT id FROM verification_recovery_requests WHERE student_id = $1 AND status = 'PENDING' LIMIT 1`,
        [student.id]
      );
      if (existing.rows[0]) {
        return { duplicate: true as const };
      }

      const ins = await client.query<{ id: string; status: string; created_at: string | Date }>(
        `INSERT INTO verification_recovery_requests (student_id, user_id, reason_type, note)
         VALUES ($1, $2, $3, $4)
         RETURNING id, status, created_at`,
        [student.id, guard.user.id, valid.data.reasonType, valid.data.note]
      );

      await recordAuditInTx(client, {
        actorUserId: guard.user.id,
        actorRole: 'STUDENT',
        action: 'WEBAUTHN_RECOVERY_REQUESTED',
        targetType: 'verification_recovery_request',
        targetId: ins.rows[0]!.id,
        status: 'SUCCESS',
        ipAddress: clientIp,
        metadata: { reasonType: valid.data.reasonType },
      });

      return { duplicate: false as const, row: ins.rows[0]! };
    });

    if (created.duplicate) {
      return NextResponse.json(
        { ok: false, error: 'You already have a pending verification recovery request under review.' },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { ok: true, request: created.row, message: 'Recovery request submitted for administrator review.' },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err, 'student.webauthn_recovery');
  }
}
