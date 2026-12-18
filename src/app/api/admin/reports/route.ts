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
    const today = getZonedNow(schedule.timezone).dateStr;

    const sp = req.nextUrl.searchParams;
    const endDate = sp.get('endDate') || today;
    const period = sp.get('period') || 'monthly'; // daily | weekly | monthly
    const defaultStart =
      period === 'daily'
        ? endDate
        : period === 'weekly'
          ? new Date(new Date(`${endDate}T00:00:00Z`).getTime() - 6 * 86_400_000).toISOString().slice(0, 10)
          : `${endDate.slice(0, 7)}-01`;
    const startDate = sp.get('startDate') || defaultStart;
    const classId = sp.get('classId') ?? '';

    const teacherClassIds =
      guard.user.role === 'TEACHER' ? await getTeacherAssignedClassIds(guard.user.id) : null;

    const params: unknown[] = [startDate, endDate];
    const extraFilters: string[] = ['u.is_active = TRUE'];

    if (teacherClassIds && teacherClassIds.length > 0) {
      params.push(teacherClassIds);
      extraFilters.push(`s.class_id = ANY($${params.length}::uuid[])`);
    } else if (teacherClassIds) {
      extraFilters.push('FALSE');
    }

    if (classId) {
      params.push(classId);
      extraFilters.push(`s.class_id = $${params.length}::uuid`);
    }

    const whereExtra = extraFilters.join(' AND ');

    const [classSummaryRes, studentSummaryRes] = await Promise.all([
      query<{
        class_id: string;
        class_name: string;
        present_count: string;
        late_count: string;
        absent_count: string;
        leave_count: string;
      }>(
        `SELECT c.id AS class_id, c.name AS class_name,
                COUNT(ar.id) FILTER (WHERE ar.status = 'PRESENT')::text AS present_count,
                COUNT(ar.id) FILTER (WHERE ar.status = 'LATE')::text AS late_count,
                COUNT(ar.id) FILTER (WHERE ar.status = 'ABSENT')::text AS absent_count,
                COUNT(ar.id) FILTER (WHERE ar.status = 'LEAVE')::text AS leave_count
         FROM classes c
         JOIN students s ON s.class_id = c.id
         JOIN users u ON u.id = s.user_id
         LEFT JOIN attendance_records ar
           ON ar.student_id = s.id AND ar.attendance_date BETWEEN $1::date AND $2::date
         WHERE ${whereExtra}
         GROUP BY c.id, c.name, c.display_order
         ORDER BY c.display_order ASC, c.name ASC`,
        params
      ),
      query<{
        student_id: string;
        admission_number: string;
        full_name: string;
        class_name: string;
        section_name: string;
        present_count: string;
        late_count: string;
        absent_count: string;
        leave_count: string;
      }>(
        `SELECT s.id AS student_id, s.admission_number, u.full_name,
                c.name AS class_name, sec.name AS section_name,
                COUNT(ar.id) FILTER (WHERE ar.status = 'PRESENT')::text AS present_count,
                COUNT(ar.id) FILTER (WHERE ar.status = 'LATE')::text AS late_count,
                COUNT(ar.id) FILTER (WHERE ar.status = 'ABSENT')::text AS absent_count,
                COUNT(ar.id) FILTER (WHERE ar.status = 'LEAVE')::text AS leave_count
         FROM students s
         JOIN users u ON u.id = s.user_id
         JOIN classes c ON c.id = s.class_id
         JOIN sections sec ON sec.id = s.section_id
         LEFT JOIN attendance_records ar
           ON ar.student_id = s.id AND ar.attendance_date BETWEEN $1::date AND $2::date
         WHERE ${whereExtra}
         GROUP BY s.id, s.admission_number, u.full_name, c.name, sec.name, c.display_order
         ORDER BY c.display_order ASC, sec.name ASC, u.full_name ASC
         LIMIT 200`,
        params
      ),
    ]);

    const formatPct = (p: number, l: number, a: number) => {
      const denom = p + l + a;
      return denom > 0 ? Math.round(((p + l) / denom) * 1000) / 10 : 100;
    };

    return NextResponse.json({
      ok: true,
      period,
      startDate,
      endDate,
      classSummary: classSummaryRes.rows.map((r) => {
        const p = Number(r.present_count);
        const l = Number(r.late_count);
        const a = Number(r.absent_count);
        const lv = Number(r.leave_count);
        return {
          classId: r.class_id,
          className: r.class_name,
          present: p,
          late: l,
          absent: a,
          leave: lv,
          percentage: formatPct(p, l, a),
        };
      }),
      studentSummary: studentSummaryRes.rows.map((r) => {
        const p = Number(r.present_count);
        const l = Number(r.late_count);
        const a = Number(r.absent_count);
        const lv = Number(r.leave_count);
        return {
          studentId: r.student_id,
          admissionNumber: r.admission_number,
          fullName: r.full_name,
          className: r.class_name,
          sectionName: r.section_name,
          present: p,
          late: l,
          absent: a,
          leave: lv,
          percentage: formatPct(p, l, a),
        };
      }),
    });
  } catch (err) {
    return handleApiError(err, 'admin.reports_get');
  }
}
