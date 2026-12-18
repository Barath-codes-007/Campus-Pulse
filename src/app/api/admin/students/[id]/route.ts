import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { withTransaction } from '@/lib/db';
import { recordAuditInTx } from '@/lib/audit';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';
import { hashPassword, validatePasswordStrength } from '@/lib/security/password';

const patchSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().max(254).optional(),
  admissionNumber: z.string().trim().min(2).max(40).optional(),
  classId: z.string().uuid().optional(),
  sectionId: z.string().uuid().optional(),
  rollNumber: z.string().trim().max(20).nullable().optional(),
  guardianName: z.string().trim().max(120).nullable().optional(),
  guardianPhone: z.string().trim().max(30).nullable().optional(),
  isActive: z.boolean().optional(),
  newPassword: z.string().min(8).max(128).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
    if (!guard.ok) return guard.response;

    const { id } = await context.params;
    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const data = patchSchema.parse(parsed.data);

    let newPasswordHash: string | null = null;
    if (data.newPassword) {
      const check = validatePasswordStrength(data.newPassword, 'STUDENT');
      if (!check.valid) return jsonError(check.message ?? 'Weak password', 400);
      newPasswordHash = await hashPassword(data.newPassword);
    }

    const ip = resolveTrustedClientIp(req);
    const outcome = await withTransaction(async (client) => {
      const studRes = await client.query<{ user_id: string; class_id: string; section_id: string }>(
        'SELECT user_id, class_id, section_id FROM students WHERE id = $1 FOR UPDATE',
        [id]
      );
      const existing = studRes.rows[0];
      if (!existing) return { error: 'Student not found', status: 404 as const };

      const targetClassId = data.classId ?? existing.class_id;
      const targetSectionId = data.sectionId ?? existing.section_id;
      const secCheck = await client.query(
        'SELECT id FROM sections WHERE id = $1 AND class_id = $2',
        [targetSectionId, targetClassId]
      );
      if (!secCheck.rows[0]) {
        return { error: 'Section does not match class', status: 400 as const };
      }

      if (data.fullName !== undefined || data.email !== undefined || data.isActive !== undefined || newPasswordHash) {
        await client.query(
          `UPDATE users
           SET full_name = COALESCE($1, full_name),
               email = COALESCE($2, email),
               is_active = COALESCE($3, is_active),
               password_hash = COALESCE($4, password_hash),
               updated_at = NOW()
           WHERE id = $5`,
          [
            data.fullName ?? null,
            data.email ? data.email.toLowerCase() : null,
            data.isActive ?? null,
            newPasswordHash,
            existing.user_id,
          ]
        );

        if (data.isActive === false || newPasswordHash) {
          await client.query(
            'UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
            [existing.user_id]
          );
        }
      }

      await client.query(
        `UPDATE students
         SET admission_number = COALESCE($1, admission_number),
             class_id = $2,
             section_id = $3,
             roll_number = COALESCE($4, roll_number),
             guardian_name = COALESCE($5, guardian_name),
             guardian_phone = COALESCE($6, guardian_phone),
             updated_at = NOW()
         WHERE id = $7`,
        [
          data.admissionNumber ?? null,
          targetClassId,
          targetSectionId,
          data.rollNumber ?? null,
          data.guardianName ?? null,
          data.guardianPhone ?? null,
          id,
        ]
      );

      await recordAuditInTx(client, {
        actorUserId: guard.user.id,
        actorRole: guard.user.role,
        action: newPasswordHash ? 'STUDENT_CREDENTIAL_RESET' : 'STUDENT_UPDATED',
        targetType: 'student',
        targetId: id,
        status: 'SUCCESS',
        ipAddress: ip,
        metadata: {
          updatedFields: Object.keys(data).filter((k) => k !== 'newPassword'),
          passwordReset: Boolean(newPasswordHash),
        },
      });

      return { ok: true as const };
    });

    if ('error' in outcome) return jsonError(outcome.error ?? 'Error', outcome.status);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, 'admin.student_patch');
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
    if (!guard.ok) return guard.response;

    const { id } = await context.params;
    const ip = resolveTrustedClientIp(req);

    const result = await withTransaction(async (client) => {
      const studRes = await client.query<{ user_id: string; admission_number: string }>(
        'SELECT user_id, admission_number FROM students WHERE id = $1',
        [id]
      );
      const student = studRes.rows[0];
      if (!student) return { error: 'Student not found', status: 404 as const };

      // Soft deactivate by default so historical attendance & audit integrity are preserved
      await client.query('UPDATE users SET is_active = FALSE, updated_at = NOW() WHERE id = $1', [
        student.user_id,
      ]);
      await client.query('UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [
        student.user_id,
      ]);

      await recordAuditInTx(client, {
        actorUserId: guard.user.id,
        actorRole: guard.user.role,
        action: 'STUDENT_DEACTIVATED',
        targetType: 'student',
        targetId: id,
        status: 'SUCCESS',
        ipAddress: ip,
        metadata: { admissionNumber: student.admission_number },
      });

      return { ok: true as const };
    });

    if ('error' in result) return jsonError(result.error ?? 'Error', result.status);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, 'admin.student_delete');
  }
}
