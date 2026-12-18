import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { query, withTransaction } from '@/lib/db';
import { recordAuditInTx } from '@/lib/audit';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';
import { assertTeacherCanAccessStudent, getTeacherAssignedClassIds } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

const reviewSchema = z.object({
  leaveId: z.string().uuid(),
  decision: z.enum(['APPROVED', 'REJECTED']),
  reviewNote: z.string().trim().max(300).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN', 'TEACHER']);
    if (!guard.ok) return guard.response;

    const status = req.nextUrl.searchParams.get('status') || '';
    const teacherClassIds =
      guard.user.role === 'TEACHER' ? await getTeacherAssignedClassIds(guard.user.id) : null;

    const params: unknown[] = [];
    const filters: string[] = [];

    if (teacherClassIds && teacherClassIds.length > 0) {
      params.push(teacherClassIds);
      filters.push(`s.class_id = ANY($${params.length}::uuid[])`);
    } else if (teacherClassIds) {
      filters.push('FALSE');
    }
    if (status) {
      params.push(status);
      filters.push(`lr.status = $${params.length}`);
    }

    const whereSql = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : '';
    const res = await query(
      `SELECT lr.id, lr.student_id, u.full_name AS student_name, s.admission_number,
              c.name AS class_name, sec.name AS section_name,
              to_char(lr.start_date, 'YYYY-MM-DD') AS start_date,
              to_char(lr.end_date, 'YYYY-MM-DD') AS end_date,
              lr.leave_type, lr.reason, lr.status, lr.review_note, lr.reviewed_at, lr.created_at
       FROM leave_requests lr
       JOIN students s ON s.id = lr.student_id
       JOIN users u ON u.id = s.user_id
       JOIN classes c ON c.id = s.class_id
       JOIN sections sec ON sec.id = s.section_id
       ${whereSql}
       ORDER BY CASE WHEN lr.status = 'PENDING' THEN 0 ELSE 1 END, lr.created_at DESC
       LIMIT 100`,
      params
    );

    return NextResponse.json({ ok: true, leaves: res.rows });
  } catch (err) {
    return handleApiError(err, 'admin.leaves_get');
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN', 'TEACHER']);
    if (!guard.ok) return guard.response;

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const data = reviewSchema.parse(parsed.data);

    const ip = resolveTrustedClientIp(req);

    const outcome = await withTransaction(async (client) => {
      const lrRes = await client.query<{
        id: string;
        student_id: string;
        start_date: string;
        end_date: string;
        user_id: string;
      }>(
        `SELECT lr.id, lr.student_id, to_char(lr.start_date, 'YYYY-MM-DD') AS start_date,
                to_char(lr.end_date, 'YYYY-MM-DD') AS end_date, s.user_id
         FROM leave_requests lr
         JOIN students s ON s.id = lr.student_id
         WHERE lr.id = $1 FOR UPDATE`,
        [data.leaveId]
      );
      const leave = lrRes.rows[0];
      if (!leave) return { error: 'Leave request not found', status: 404 as const };

      const canAccess = await assertTeacherCanAccessStudent(guard.user, leave.student_id);
      if (!canAccess) {
        return { error: 'Not authorized for this student’s class', status: 403 as const };
      }

      await client.query(
        `UPDATE leave_requests
         SET status = $1, reviewed_by = $2, review_note = $3, reviewed_at = NOW()
         WHERE id = $4`,
        [data.decision, guard.user.id, data.reviewNote ?? null, leave.id]
      );

      // Automatically record LEAVE days on approval (without overwriting existing PRESENT)
      if (data.decision === 'APPROVED') {
        await client.query(
          `INSERT INTO attendance_records (student_id, attendance_date, status, source, marked_at)
           SELECT $1, gs::date, 'LEAVE', 'LEAVE_AUTO', NOW()
           FROM generate_series($2::date, $3::date, interval '1 day') AS gs
           ON CONFLICT (student_id, attendance_date) DO NOTHING`,
          [leave.student_id, leave.start_date, leave.end_date]
        );
      }

      await client.query(
        `INSERT INTO notifications (user_id, title, message, type)
         VALUES ($1, $2, $3, $4)`,
        [
          leave.user_id,
          `Leave Request ${data.decision === 'APPROVED' ? 'Approved' : 'Rejected'}`,
          `Your leave request (${leave.start_date} to ${leave.end_date}) has been ${data.decision.toLowerCase()}.`,
          data.decision === 'APPROVED' ? 'SUCCESS' : 'WARNING',
        ]
      );

      await recordAuditInTx(client, {
        actorUserId: guard.user.id,
        actorRole: guard.user.role,
        action: `LEAVE_${data.decision}`,
        targetType: 'leave_request',
        targetId: leave.id,
        status: 'SUCCESS',
        ipAddress: ip,
        metadata: { startDate: leave.start_date, endDate: leave.end_date },
      });

      return { ok: true as const };
    });

    if ('error' in outcome) return jsonError(outcome.error ?? 'Error', outcome.status);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, 'admin.leaves_patch');
  }
}
