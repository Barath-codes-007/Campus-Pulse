import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { query } from '@/lib/db';
import { buildAttendancePdfBuffer, buildCsv } from '@/lib/export';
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
    const format = sp.get('format') === 'pdf' ? 'pdf' : 'csv';
    const startDate = sp.get('startDate') || `${today.slice(0, 7)}-01`;
    const endDate = sp.get('endDate') || today;
    const classId = sp.get('classId') ?? '';

    const teacherClassIds =
      guard.user.role === 'TEACHER' ? await getTeacherAssignedClassIds(guard.user.id) : null;

    const params: unknown[] = [startDate, endDate];
    const filters: string[] = ['u.is_active = TRUE'];

    if (teacherClassIds && teacherClassIds.length > 0) {
      params.push(teacherClassIds);
      filters.push(`s.class_id = ANY($${params.length}::uuid[])`);
    } else if (teacherClassIds) {
      filters.push('FALSE');
    }
    if (classId) {
      params.push(classId);
      filters.push(`s.class_id = $${params.length}::uuid`);
    }

    const rowsRes = await query<{
      admission_number: string;
      full_name: string;
      class_name: string;
      section_name: string;
      present_count: string;
      late_count: string;
      absent_count: string;
      leave_count: string;
    }>(
      `SELECT s.admission_number, u.full_name, c.name AS class_name, sec.name AS section_name,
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
       WHERE ${filters.join(' AND ')}
       GROUP BY s.id, s.admission_number, u.full_name, c.name, sec.name, c.display_order
       ORDER BY c.display_order ASC, sec.name ASC, u.full_name ASC`,
      params
    );

    const headers = ['Admission No', 'Student Name', 'Class', 'Section', 'Present', 'Late', 'Absent', 'Leave', 'Attendance %'];
    const tableRows = rowsRes.rows.map((r) => {
      const p = Number(r.present_count);
      const l = Number(r.late_count);
      const a = Number(r.absent_count);
      const lv = Number(r.leave_count);
      const denom = p + l + a;
      const pct = denom > 0 ? `${(Math.round(((p + l) / denom) * 1000) / 10).toFixed(1)}%` : '100.0%';
      return [r.admission_number, r.full_name, r.class_name, r.section_name, p, l, a, lv, pct];
    });

    if (format === 'pdf') {
      const pdf = buildAttendancePdfBuffer({
        schoolName: schedule.schoolName,
        title: 'Student Attendance Summary Report',
        subtitle: `Period: ${startDate} to ${endDate}`,
        headers,
        rows: tableRows,
      });
      return new NextResponse(Buffer.from(pdf), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="attendance-report-${startDate}-to-${endDate}.pdf"`,
        },
      });
    }

    const csv = buildCsv(headers, tableRows);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="attendance-report-${startDate}-to-${endDate}.csv"`,
      },
    });
  } catch (err) {
    return handleApiError(err, 'admin.reports_export');
  }
}
