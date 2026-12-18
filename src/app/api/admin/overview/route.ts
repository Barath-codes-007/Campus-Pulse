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
    const zonedNow = getZonedNow(schedule.timezone);
    const today = zonedNow.dateStr;

    const teacherClassIds =
      guard.user.role === 'TEACHER' ? await getTeacherAssignedClassIds(guard.user.id) : null;

    const classFilterSql =
      teacherClassIds && teacherClassIds.length > 0
        ? 'AND s.class_id = ANY($2::uuid[])'
        : teacherClassIds
          ? 'AND FALSE'
          : '';
    const params: unknown[] =
      teacherClassIds && teacherClassIds.length > 0 ? [today, teacherClassIds] : [today];

    const [kpiRes, classStatsRes, trendRes, recentActivityRes, securityAlertsRes] = await Promise.all([
      query<{
        total_students: string;
        present_count: string;
        late_count: string;
        absent_count: string;
        leave_count: string;
        holiday_count: string;
      }>(
        `SELECT
           COUNT(DISTINCT s.id)::text AS total_students,
           COUNT(ar.id) FILTER (WHERE ar.status = 'PRESENT')::text AS present_count,
           COUNT(ar.id) FILTER (WHERE ar.status = 'LATE')::text AS late_count,
           COUNT(ar.id) FILTER (WHERE ar.status = 'ABSENT')::text AS absent_count,
           COUNT(ar.id) FILTER (WHERE ar.status = 'LEAVE')::text AS leave_count,
           COUNT(ar.id) FILTER (WHERE ar.status = 'HOLIDAY')::text AS holiday_count
         FROM students s
         JOIN users u ON u.id = s.user_id AND u.is_active = TRUE
         LEFT JOIN attendance_records ar ON ar.student_id = s.id AND ar.attendance_date = $1::date
         WHERE 1=1 ${classFilterSql}`,
        params
      ),
      query<{
        class_id: string;
        class_name: string;
        total_students: string;
        present_count: string;
        late_count: string;
        absent_count: string;
      }>(
        `SELECT c.id AS class_id, c.name AS class_name,
                COUNT(DISTINCT s.id)::text AS total_students,
                COUNT(ar.id) FILTER (WHERE ar.status = 'PRESENT')::text AS present_count,
                COUNT(ar.id) FILTER (WHERE ar.status = 'LATE')::text AS late_count,
                COUNT(ar.id) FILTER (WHERE ar.status = 'ABSENT')::text AS absent_count
         FROM classes c
         LEFT JOIN students s ON s.class_id = c.id
         LEFT JOIN users u ON u.id = s.user_id AND u.is_active = TRUE
         LEFT JOIN attendance_records ar ON ar.student_id = s.id AND ar.attendance_date = $1::date
         ${
           teacherClassIds && teacherClassIds.length > 0
             ? 'WHERE c.id = ANY($2::uuid[])'
             : teacherClassIds
               ? 'WHERE FALSE'
               : ''
         }
         GROUP BY c.id, c.name, c.display_order
         ORDER BY c.display_order ASC, c.name ASC`,
        params
      ),
      query<{
        day: string;
        present_count: string;
        late_count: string;
        absent_count: string;
      }>(
        `SELECT to_char(ar.attendance_date, 'YYYY-MM-DD') AS day,
                COUNT(*) FILTER (WHERE ar.status = 'PRESENT')::text AS present_count,
                COUNT(*) FILTER (WHERE ar.status = 'LATE')::text AS late_count,
                COUNT(*) FILTER (WHERE ar.status = 'ABSENT')::text AS absent_count
         FROM attendance_records ar
         JOIN students s ON s.id = ar.student_id
         WHERE ar.attendance_date >= ($1::date - interval '13 days')
           AND ar.attendance_date <= $1::date
           ${classFilterSql}
         GROUP BY ar.attendance_date
         ORDER BY ar.attendance_date ASC`,
        params
      ),
      query<{
        id: string;
        student_name: string;
        admission_number: string;
        class_name: string;
        section_name: string;
        status: string;
        source: string;
        marked_at: string | Date | null;
        attendance_date: string;
      }>(
        `SELECT ar.id, u.full_name AS student_name, s.admission_number, c.name AS class_name,
                sec.name AS section_name, ar.status, ar.source, ar.marked_at,
                to_char(ar.attendance_date, 'YYYY-MM-DD') AS attendance_date
         FROM attendance_records ar
         JOIN students s ON s.id = ar.student_id
         JOIN users u ON u.id = s.user_id
         JOIN classes c ON c.id = s.class_id
         JOIN sections sec ON sec.id = s.section_id
         WHERE 1=1 ${teacherClassIds && teacherClassIds.length > 0 ? 'AND s.class_id = ANY($1::uuid[])' : teacherClassIds ? 'AND FALSE' : ''}
         ORDER BY COALESCE(ar.marked_at, ar.created_at) DESC
         LIMIT 12`,
        teacherClassIds && teacherClassIds.length > 0 ? [teacherClassIds] : []
      ),
      guard.user.role === 'TEACHER'
        ? Promise.resolve({ rows: [] })
        : query<{
            id: string;
            action: string;
            status: string;
            ip_address: string | null;
            metadata: Record<string, unknown>;
            created_at: string | Date;
          }>(
            `SELECT id, action, status, ip_address, metadata, created_at
             FROM audit_logs
             WHERE status IN ('FAILURE', 'BLOCKED')
             ORDER BY created_at DESC
             LIMIT 8`
          ),
    ]);

    const kpi = kpiRes.rows[0];
    const totalStudents = Number(kpi?.total_students ?? 0);
    const presentToday = Number(kpi?.present_count ?? 0);
    const lateToday = Number(kpi?.late_count ?? 0);
    const absentToday = Number(kpi?.absent_count ?? 0);
    const leaveToday = Number(kpi?.leave_count ?? 0);
    const holidayToday = Number(kpi?.holiday_count ?? 0);
    const markedCount = presentToday + lateToday + absentToday + leaveToday + holidayToday;
    const pendingVerification = Math.max(0, totalStudents - markedCount);
    const overallPercentage =
      totalStudents > 0 ? Math.round(((presentToday + lateToday) / totalStudents) * 1000) / 10 : 0;

    return NextResponse.json({
      ok: true,
      school: {
        name: schedule.schoolName,
        logoUrl: schedule.schoolLogoUrl,
        timezone: schedule.timezone,
        academicYear: schedule.academicYear,
      },
      today,
      kpis: {
        totalStudents,
        presentToday,
        lateToday,
        absentToday,
        leaveToday,
        pendingVerification,
        overallPercentage,
      },
      classStats: classStatsRes.rows.map((c) => {
        const tot = Number(c.total_students);
        const pres = Number(c.present_count) + Number(c.late_count);
        return {
          classId: c.class_id,
          className: c.class_name,
          totalStudents: tot,
          presentCount: Number(c.present_count),
          lateCount: Number(c.late_count),
          absentCount: Number(c.absent_count),
          percentage: tot > 0 ? Math.round((pres / tot) * 1000) / 10 : 0,
        };
      }),
      dailyTrend: trendRes.rows.map((d) => ({
        date: d.day,
        present: Number(d.present_count),
        late: Number(d.late_count),
        absent: Number(d.absent_count),
      })),
      recentActivity: recentActivityRes.rows,
      securityAlerts: securityAlertsRes.rows,
    });
  } catch (err) {
    return handleApiError(err, 'admin.overview');
  }
}
