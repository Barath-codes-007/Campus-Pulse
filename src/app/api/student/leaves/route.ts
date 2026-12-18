import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { query } from '@/lib/db';
import { recordAudit } from '@/lib/audit';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';

const leaveSchema = z.object({
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  leaveType: z.enum(['MEDICAL', 'PERSONAL', 'ACADEMIC']),
  reason: z.string().trim().min(5).max(500),
});

export async function GET(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['STUDENT']);
    if (!guard.ok) return guard.response;

    const res = await query(
      `SELECT lr.id, to_char(lr.start_date, 'YYYY-MM-DD') AS start_date,
              to_char(lr.end_date, 'YYYY-MM-DD') AS end_date,
              lr.leave_type, lr.reason, lr.status, lr.review_note, lr.created_at
       FROM leave_requests lr
       JOIN students s ON s.id = lr.student_id
       WHERE s.user_id = $1
       ORDER BY lr.created_at DESC
       LIMIT 50`,
      [guard.user.id]
    );

    return NextResponse.json({ ok: true, leaves: res.rows });
  } catch (err) {
    return handleApiError(err, 'student.leaves_get');
  }
}

export async function POST(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['STUDENT']);
    if (!guard.ok) return guard.response;

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const data = leaveSchema.parse(parsed.data);

    if (data.endDate < data.startDate) {
      return jsonError('End date must be on or after start date.', 400);
    }

    const studentRes = await query<{ id: string }>('SELECT id FROM students WHERE user_id = $1', [
      guard.user.id,
    ]);
    const student = studentRes.rows[0];
    if (!student) return jsonError('Student profile not found.', 404);

    const ins = await query<{ id: string }>(
      `INSERT INTO leave_requests (student_id, start_date, end_date, leave_type, reason)
       VALUES ($1, $2::date, $3::date, $4, $5)
       RETURNING id`,
      [student.id, data.startDate, data.endDate, data.leaveType, data.reason]
    );

    await recordAudit({
      actorUserId: guard.user.id,
      actorRole: 'STUDENT',
      action: 'LEAVE_REQUEST_SUBMITTED',
      targetType: 'leave_request',
      targetId: ins.rows[0]?.id,
      status: 'SUCCESS',
      ipAddress: resolveTrustedClientIp(req),
      metadata: { startDate: data.startDate, endDate: data.endDate, leaveType: data.leaveType },
    });

    return NextResponse.json({ ok: true, id: ins.rows[0]?.id }, { status: 201 });
  } catch (err) {
    return handleApiError(err, 'student.leaves_post');
  }
}
