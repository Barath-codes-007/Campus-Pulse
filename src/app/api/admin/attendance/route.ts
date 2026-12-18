import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { query } from '@/lib/db';
import { handleApiError } from '@/lib/http';
import { getEffectiveScheduleForClass, getZonedNow } from '@/lib/attendance/schedule';
import { getTeacherAssignedClassIds } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN', 'TEACHER']);
    if (!guard.ok) return guard.response;

    const schedule = await getEffectiveScheduleForClass(null);
    const defaultDate = getZonedNow(schedule.timezone).dateStr;

    const sp = req.nextUrl.searchParams;
    const date = sp.get('date') || defaultDate;
    const classId = sp.get('classId') ?? '';
    const sectionId = sp.get('sectionId') ?? '';
    const status = sp.get('status') ?? '';
    const search = (sp.get('search') ?? '').trim();
    const page = Math.max(1, Number(sp.get('page') ?? 1));
    const pageSize = Math.min(100, Math.max(5, Number(sp.get('pageSize') ?? 25)));
    const offset = (page - 1) * pageSize;

    const params: unknown[] = [date];
    const conditions: string[] = ['u.is_active = TRUE'];

    if (guard.user.role === 'TEACHER') {
      const classIds = await getTeacherAssignedClassIds(guard.user.id);
      if (classIds.length === 0) {
        return NextResponse.json({ ok: true, date, records: [], total: 0, page, pageSize });
      }
      params.push(classIds);
      conditions.push(`s.class_id = ANY($${params.length}::uuid[])`);
    }

    if (classId) {
      params.push(classId);
      conditions.push(`s.class_id = $${params.length}::uuid`);
    }
    if (sectionId) {
      params.push(sectionId);
      conditions.push(`s.section_id = $${params.length}::uuid`);
    }
    if (status === 'UNMARKED') {
      conditions.push('ar.id IS NULL');
    } else if (status) {
      params.push(status);
      conditions.push(`ar.status = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      conditions.push(
        `(u.full_name ILIKE $${params.length} OR s.admission_number ILIKE $${params.length})`
      );
    }

    const whereSql = `WHERE ${conditions.join(' AND ')}`;

    const countRes = await query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM students s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN attendance_records ar ON ar.student_id = s.id AND ar.attendance_date = $1::date
       ${whereSql}`,
      params
    );

    const listParams = [...params, pageSize, offset];
    const rowsRes = await query(
      `SELECT s.id AS student_id, u.full_name AS student_name, s.admission_number,
              c.name AS class_name, sec.name AS section_name,
              ar.id AS attendance_id, COALESCE(ar.status, 'UNMARKED') AS status,
              ar.marked_at, ar.source, ar.client_ip, ar.verification_method,
              ar.correction_reason, ar.corrected_at,
              corr.full_name AS corrected_by_name
       FROM students s
       JOIN users u ON u.id = s.user_id
       JOIN classes c ON c.id = s.class_id
       JOIN sections sec ON sec.id = s.section_id
       LEFT JOIN attendance_records ar ON ar.student_id = s.id AND ar.attendance_date = $1::date
       LEFT JOIN users corr ON corr.id = ar.corrected_by
       ${whereSql}
       ORDER BY c.display_order ASC, sec.name ASC, u.full_name ASC
       LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams
    );

    return NextResponse.json({
      ok: true,
      date,
      records: rowsRes.rows,
      total: Number(countRes.rows[0]?.cnt ?? 0),
      page,
      pageSize,
    });
  } catch (err) {
    return handleApiError(err, 'admin.attendance_get');
  }
}
