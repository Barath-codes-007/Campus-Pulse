import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { query } from '@/lib/db';
import { handleApiError } from '@/lib/http';
import { resolveTrustedClientIp, verifyAuthorizedNetwork } from '@/lib/network/ip-verifier';
import {
  evaluateAttendanceWindow,
  getEffectiveScheduleForClass,
  getZonedNow,
} from '@/lib/attendance/schedule';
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

    const studentRes = await query<{
      student_id: string;
      admission_number: string;
      roll_number: string | null;
      avatar_url: string | null;
      guardian_name: string | null;
      class_id: string;
      class_name: string;
      section_id: string;
      section_name: string;
    }>(
      `SELECT s.id AS student_id, s.admission_number, s.roll_number, s.avatar_url, s.guardian_name,
              c.id AS class_id, c.name AS class_name, sec.id AS section_id, sec.name AS section_name
       FROM students s
       JOIN classes c ON c.id = s.class_id
       JOIN sections sec ON sec.id = s.section_id
       WHERE s.user_id = $1`,
      [guard.user.id]
    );

    const student = studentRes.rows[0];
    if (!student) {
      return NextResponse.json({ ok: false, error: 'Student profile not found' }, { status: 404 });
    }

    const schedule = await getEffectiveScheduleForClass(student.class_id);
    const zonedNow = getZonedNow(schedule.timezone);
    const requestedMonth = req.nextUrl.searchParams.get('month');
    const monthPrefix =
      requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth)
        ? requestedMonth
        : zonedNow.dateStr.slice(0, 7);

    const clientIp = resolveTrustedClientIp(req);
    const gatewayToken = req.headers.get('x-school-gateway-attestation');

    const [networkStatus, holidayRes, todayRecordRes, monthRecordsRes, recentRecordsRes, statsRes, notificationsRes, holidaysMonthRes, leavesRes, webauthnPolicy, activeCreds, recoveryStatus] =
      await Promise.all([
        verifyAuthorizedNetwork({ clientIp, gatewayToken }),
        query<{ title: string; holiday_type: string }>(
          'SELECT title, holiday_type FROM school_holidays WHERE holiday_date = $1',
          [zonedNow.dateStr]
        ),
        query<{
          id: string;
          status: string;
          marked_at: string | Date | null;
          verification_method: string | null;
          device_verification_method: string | null;
          webauthn_uv_verified: boolean;
          source: string;
        }>(
          'SELECT id, status, marked_at, verification_method, device_verification_method, webauthn_uv_verified, source FROM attendance_records WHERE student_id = $1 AND attendance_date = $2',
          [student.student_id, zonedNow.dateStr]
        ),
        query<{
          attendance_date: string | Date;
          status: string;
          marked_at: string | Date | null;
          source: string;
        }>(
          `SELECT to_char(attendance_date, 'YYYY-MM-DD') AS attendance_date, status, marked_at, source
           FROM attendance_records
           WHERE student_id = $1 AND to_char(attendance_date, 'YYYY-MM') = $2
           ORDER BY attendance_date ASC`,
          [student.student_id, monthPrefix]
        ),
        query<{
          id: string;
          attendance_date: string;
          status: string;
          marked_at: string | Date | null;
          source: string;
          verification_method: string | null;
          correction_reason: string | null;
        }>(
          `SELECT id, to_char(attendance_date, 'YYYY-MM-DD') AS attendance_date, status, marked_at, source, verification_method, correction_reason
           FROM attendance_records
           WHERE student_id = $1
           ORDER BY attendance_date DESC
           LIMIT 30`,
          [student.student_id]
        ),
        query<{
          present_days: string;
          late_days: string;
          absent_days: string;
          leave_days: string;
          holiday_days: string;
        }>(
          `SELECT
             COUNT(*) FILTER (WHERE status = 'PRESENT')::text AS present_days,
             COUNT(*) FILTER (WHERE status = 'LATE')::text AS late_days,
             COUNT(*) FILTER (WHERE status = 'ABSENT')::text AS absent_days,
             COUNT(*) FILTER (WHERE status = 'LEAVE')::text AS leave_days,
             COUNT(*) FILTER (WHERE status = 'HOLIDAY')::text AS holiday_days
           FROM attendance_records
           WHERE student_id = $1 AND to_char(attendance_date, 'YYYY-MM') = $2`,
          [student.student_id, monthPrefix]
        ),
        query<{
          id: string;
          title: string;
          message: string;
          type: string;
          is_read: boolean;
          created_at: string | Date;
        }>(
          'SELECT id, title, message, type, is_read, created_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 15',
          [guard.user.id]
        ),
        query<{ holiday_date: string; title: string; holiday_type: string }>(
          `SELECT to_char(holiday_date, 'YYYY-MM-DD') AS holiday_date, title, holiday_type
           FROM school_holidays
           WHERE to_char(holiday_date, 'YYYY-MM') = $1
           ORDER BY holiday_date ASC`,
          [monthPrefix]
        ),
        query<{
          id: string;
          start_date: string;
          end_date: string;
          leave_type: string;
          reason: string;
          status: string;
          review_note: string | null;
          created_at: string | Date;
        }>(
          `SELECT id, to_char(start_date, 'YYYY-MM-DD') AS start_date, to_char(end_date, 'YYYY-MM-DD') AS end_date,
                  leave_type, reason, status, review_note, created_at
           FROM leave_requests
           WHERE student_id = $1
           ORDER BY created_at DESC
           LIMIT 10`,
          [student.student_id]
        ),
        resolveEffectiveWebAuthnPolicy(student.class_id),
        listStudentCredentials(guard.user.id, false),
        hasActiveApprovedRecovery(student.student_id),
      ]);

    const holidayToday = holidayRes.rows[0] ?? null;
    const windowEval = evaluateAttendanceWindow({
      zonedNow,
      schedule,
      isHoliday: Boolean(holidayToday),
    });

    const statsRow = statsRes.rows[0];
    const presentDays = Number(statsRow?.present_days ?? 0);
    const lateDays = Number(statsRow?.late_days ?? 0);
    const absentDays = Number(statsRow?.absent_days ?? 0);
    const leaveDays = Number(statsRow?.leave_days ?? 0);
    const holidayDays = Number(statsRow?.holiday_days ?? 0);
    const workingCount = presentDays + lateDays + absentDays;
    const attendancePercentage =
      workingCount > 0 ? Math.round(((presentDays + lateDays) / workingCount) * 1000) / 10 : 100;

    return NextResponse.json({
      ok: true,
      school: {
        name: schedule.schoolName,
        logoUrl: schedule.schoolLogoUrl,
        timezone: schedule.timezone,
        academicYear: schedule.academicYear,
      },
      student: {
        id: student.student_id,
        fullName: guard.user.fullName,
        email: guard.user.email,
        admissionNumber: student.admission_number,
        rollNumber: student.roll_number,
        avatarUrl: student.avatar_url,
        guardianName: student.guardian_name,
        className: student.class_name,
        sectionName: student.section_name,
      },
      today: {
        date: zonedNow.dateStr,
        localTime: zonedNow.timeStr,
        windowState: windowEval.state,
        windowMessage: windowEval.message,
        schedule: {
          openTime: schedule.openTime,
          lateTime: schedule.lateTime,
          closeTime: schedule.closeTime,
        },
        holiday: holidayToday,
        record: todayRecordRes.rows[0] ?? null,
      },
      network: {
        authorized: networkStatus.authorized,
        networkLabel: networkStatus.matchedNetworkLabel,
        verificationMethod: networkStatus.verificationMethod,
        trustLevel: networkStatus.trustLevel,
        reason: networkStatus.reason,
      },
      deviceVerification: {
        policy: webauthnPolicy,
        activeCredentialCount: activeCreds.length,
        recoveryApproved: recoveryStatus.approved,
        verificationRequiredForMark:
          webauthnPolicy.enabled &&
          !recoveryStatus.approved &&
          (activeCreds.length > 0 || webauthnPolicy.enrollmentMode === 'REQUIRED'),
      },
      monthlySummary: {
        month: monthPrefix,
        presentDays,
        lateDays,
        absentDays,
        leaveDays,
        holidayDays,
        attendancePercentage,
        calendarRecords: monthRecordsRes.rows,
        holidays: holidaysMonthRes.rows,
      },
      recentHistory: recentRecordsRes.rows,
      leaves: leavesRes.rows,
      notifications: notificationsRes.rows,
    });
  } catch (err) {
    return handleApiError(err, 'student.dashboard');
  }
}
