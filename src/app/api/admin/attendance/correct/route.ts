import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { withTransaction } from '@/lib/db';
import { recordAuditInTx } from '@/lib/audit';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';
import { assertTeacherCanAccessStudent } from '@/lib/rbac';

const correctSchema = z.object({
  studentId: z.string().uuid(),
  attendanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['PRESENT', 'LATE', 'ABSENT', 'HOLIDAY', 'LEAVE']),
  reason: z.string().trim().min(5).max(300),
});

export async function POST(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN', 'TEACHER']);
    if (!guard.ok) return guard.response;

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const data = correctSchema.parse(parsed.data);

    const canAccess = await assertTeacherCanAccessStudent(guard.user, data.studentId);
    if (!canAccess) {
      return jsonError('You are not assigned to this student’s class or section.', 403);
    }

    const ip = resolveTrustedClientIp(req);

    const outcome = await withTransaction(async (client) => {
      const studRes = await client.query<{ user_id: string; admission_number: string }>(
        'SELECT user_id, admission_number FROM students WHERE id = $1 FOR UPDATE',
        [data.studentId]
      );
      const student = studRes.rows[0];
      if (!student) return { error: 'Student not found', status: 404 as const };

      const prevRes = await client.query<{ id: string; status: string }>(
        'SELECT id, status FROM attendance_records WHERE student_id = $1 AND attendance_date = $2::date',
        [data.studentId, data.attendanceDate]
      );
      const prevStatus = prevRes.rows[0]?.status ?? 'UNMARKED';

      const upsertRes = await client.query<{ id: string }>(
        `INSERT INTO attendance_records
          (student_id, attendance_date, status, marked_at, source, correction_reason, corrected_by, corrected_at)
         VALUES ($1, $2::date, $3, NOW(), 'ADMIN_MANUAL', $4, $5, NOW())
         ON CONFLICT (student_id, attendance_date)
         DO UPDATE SET
           status = EXCLUDED.status,
           source = 'ADMIN_MANUAL',
           correction_reason = EXCLUDED.correction_reason,
           corrected_by = EXCLUDED.corrected_by,
           corrected_at = NOW(),
           updated_at = NOW()
         RETURNING id`,
        [data.studentId, data.attendanceDate, data.status, data.reason, guard.user.id]
      );

      await client.query(
        `INSERT INTO notifications (user_id, title, message, type)
         VALUES ($1, $2, $3, 'INFO')`,
        [
          student.user_id,
          'Attendance Record Updated',
          `Your attendance for ${data.attendanceDate} was updated to ${data.status} by ${guard.user.fullName}. Reason: ${data.reason}`,
        ]
      );

      await recordAuditInTx(client, {
        actorUserId: guard.user.id,
        actorRole: guard.user.role,
        action: 'ATTENDANCE_MANUAL_CORRECTION',
        targetType: 'attendance_record',
        targetId: upsertRes.rows[0]!.id,
        status: 'SUCCESS',
        ipAddress: ip,
        metadata: {
          studentId: data.studentId,
          admissionNumber: student.admission_number,
          attendanceDate: data.attendanceDate,
          previousStatus: prevStatus,
          newStatus: data.status,
          reason: data.reason,
        },
      });

      return { id: upsertRes.rows[0]!.id };
    });

    if ('error' in outcome) return jsonError(outcome.error ?? 'Error', outcome.status);
    return NextResponse.json({ ok: true, id: outcome.id });
  } catch (err) {
    return handleApiError(err, 'admin.attendance_correct');
  }
}
