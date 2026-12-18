import { describe, it, expect, beforeEach } from 'vitest';
import { query, withTransaction } from '@/lib/db';
import { markStudentAttendance, processAutomaticAttendance } from '@/lib/attendance/service';
import { getZonedNow } from '@/lib/attendance/schedule';
import { buildAttendancePdfBuffer, buildCsv } from '@/lib/export';
import { POST as loginPost } from '@/app/api/auth/login/route';
import { POST as markPost } from '@/app/api/student/attendance/route';
import { GET as adminOverviewGet } from '@/app/api/admin/overview/route';
import { POST as networksPost } from '@/app/api/admin/networks/route';
import { POST as correctPost } from '@/app/api/admin/attendance/correct/route';
import { extractCookies, makeRequest, setupFreshTestDb } from './test-helpers';

describe('Attendance Engine, Concurrency, Automation, RBAC & Exports', () => {
  beforeEach(async () => {
    await setupFreshTestDb();
  });

  async function getStudentUserId(email = 'aarav.sharma@oakridge.edu') {
    const res = await query<{ id: string }>('SELECT id FROM users WHERE email = $1', [email]);
    return res.rows[0]!.id;
  }

  it('allows attendance on authorized Wi-Fi, blocks unauthorized network, and prevents duplicates', async () => {
    const userId = await getStudentUserId();

    // Unauthorized external IP rejected
    const rejected = await markStudentAttendance({
      userId,
      clientIp: '203.0.113.55',
      idempotencyKey: 'k-unauth',
    });
    expect(rejected.httpStatus).toBe(403);
    expect(rejected.body.code).toBe('UNAUTHORIZED_NETWORK');

    // Authorized school subnet accepted
    const ok = await markStudentAttendance({
      userId,
      clientIp: '10.20.10.25',
      idempotencyKey: 'k-ok-1',
    });
    expect(ok.httpStatus).toBe(201);
    expect(ok.body.ok).toBe(true);
    expect(ok.body.record?.status).toBe('PRESENT');

    // Idempotent retry returns exact cached 201 without creating duplicate
    const retry = await markStudentAttendance({
      userId,
      clientIp: '10.20.10.25',
      idempotencyKey: 'k-ok-1',
    });
    expect(retry.httpStatus).toBe(201);

    // Different idempotency key on same day returns 409 ALREADY_MARKED
    const dup = await markStudentAttendance({
      userId,
      clientIp: '10.20.10.25',
      idempotencyKey: 'k-ok-2',
    });
    expect(dup.httpStatus).toBe(409);
    expect(dup.body.code).toBe('ALREADY_MARKED');
  });

  it('handles simultaneous concurrent submissions safely with exactly one DB record', async () => {
    const userId = await getStudentUserId('maya.patel@oakridge.edu');
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        markStudentAttendance({
          userId,
          clientIp: '10.20.3.44',
          idempotencyKey: `burst-${i}`,
        })
      )
    );

    const createdCount = results.filter((r) => r.httpStatus === 201).length;
    const conflictCount = results.filter((r) => r.httpStatus === 409).length;
    expect(createdCount).toBe(1);
    expect(conflictCount).toBe(11);
  });

  it('enforces attendance window boundaries and holidays', async () => {
    const userId = await getStudentUserId();
    await query(
      `UPDATE school_settings
       SET attendance_open_time = '08:00', attendance_late_time = '08:30', attendance_close_time = '09:00'
       WHERE id = 1`
    );

    const zonedToday = getZonedNow('Asia/Kolkata').dateStr;
    // 07:30 IST = 02:00 UTC -> before open
    const beforeOpen = await markStudentAttendance({
      userId,
      clientIp: '10.20.1.2',
      now: new Date(`${zonedToday}T02:00:00Z`),
    });
    expect(beforeOpen.httpStatus).toBe(422);
    expect(beforeOpen.body.code).toBe('BEFORE_OPEN');

    // 08:45 IST = 03:15 UTC -> late window
    const lateMark = await markStudentAttendance({
      userId,
      clientIp: '10.20.1.2',
      now: new Date(`${zonedToday}T03:15:00Z`),
    });
    expect(lateMark.httpStatus).toBe(201);
    expect(lateMark.body.record?.status).toBe('LATE');
  });

  it('runs automatic close-out idempotently respecting holidays and approved leaves', async () => {
    const zonedToday = getZonedNow('Asia/Kolkata').dateStr;

    // Create approved leave for Aarav tomorrow & test close-out on tomorrow
    const tomorrow = new Date(new Date(`${zonedToday}T12:00:00Z`).getTime() + 86_400_000)
      .toISOString()
      .slice(0, 10);

    const studRes = await query<{ id: string }>(
      `SELECT s.id FROM students s JOIN users u ON u.id = s.user_id WHERE u.email = 'aarav.sharma@oakridge.edu'`
    );
    await query(
      `INSERT INTO leave_requests (student_id, start_date, end_date, leave_type, reason, status)
       VALUES ($1, $2::date, $2::date, 'MEDICAL', 'Approved checkup', 'APPROVED')`,
      [studRes.rows[0]!.id, tomorrow]
    );

    const firstRun = await processAutomaticAttendance({
      targetDate: tomorrow,
      forceAfterClose: true,
    });
    expect(firstRun.leavesMarked).toBe(1);
    expect(firstRun.absentsMarked).toBe(15);

    // Second run must be completely idempotent
    const secondRun = await processAutomaticAttendance({
      targetDate: tomorrow,
      forceAfterClose: true,
    });
    expect(secondRun.leavesMarked).toBe(0);
    expect(secondRun.absentsMarked).toBe(0);

    // Holiday date skips absent marking
    const holidayDate = new Date(new Date(`${zonedToday}T12:00:00Z`).getTime() + 3 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    await query(
      `INSERT INTO school_holidays (holiday_date, title, holiday_type) VALUES ($1::date, 'Test Holiday', 'SCHOOL')`,
      [holidayDate]
    );
    const holidayRun = await processAutomaticAttendance({
      targetDate: holidayDate,
      forceAfterClose: true,
    });
    expect(holidayRun.absentsMarked).toBe(0);
    expect(holidayRun.holidaysMarked).toBe(16);
  });

  it('enforces backend RBAC and prevents students/teachers from unauthorized endpoints', async () => {
    // Student login
    const studLogin = await loginPost(
      makeRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        body: { email: 'aarav.sharma@oakridge.edu', password: 'Student@2026', portal: 'student' },
      })
    );
    const studCookies = extractCookies(studLogin);

    // Student cannot read admin overview or correct attendance
    const studAdminOverview = await adminOverviewGet(
      makeRequest('http://localhost:3000/api/admin/overview', { cookies: studCookies })
    );
    expect(studAdminOverview.status).toBe(403);

    // Student marking via HTTP endpoint ignores spoofed IP in body
    const markHttp = await markPost(
      makeRequest('http://localhost:3000/api/student/attendance', {
        method: 'POST',
        cookies: studCookies,
        headers: { 'x-csrf-token': studCookies.cp_csrf!, 'idempotency-key': 'http-1' },
        body: { clientIp: '198.51.100.1' },
      })
    );
    expect(markHttp.status).toBe(201);

    // Admin cannot create authorized network (SUPER_ADMIN only)
    const adminLogin = await loginPost(
      makeRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        body: { email: 'admin@oakridge.edu', password: 'AdminSchool@2026!', portal: 'admin' },
      })
    );
    const adminCookies = extractCookies(adminLogin);
    const adminNetAttempt = await networksPost(
      makeRequest('http://localhost:3000/api/admin/networks', {
        method: 'POST',
        cookies: adminCookies,
        headers: { 'x-csrf-token': adminCookies.cp_csrf! },
        body: { label: 'Rogue', cidr: '0.0.0.0/0' },
      })
    );
    expect(adminNetAttempt.status).toBe(403);

    // Teacher cannot correct attendance for unassigned Grade 12 student
    const teacherLogin = await loginPost(
      makeRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        body: { email: 'teacher@oakridge.edu', password: 'TeacherPass@2026!', portal: 'admin' },
      })
    );
    const teacherCookies = extractCookies(teacherLogin);

    const g12Student = await query<{ id: string }>(
      `SELECT s.id FROM students s JOIN classes c ON c.id = s.class_id WHERE c.code = 'G12' LIMIT 1`
    );
    const teacherUnassigned = await correctPost(
      makeRequest('http://localhost:3000/api/admin/attendance/correct', {
        method: 'POST',
        cookies: teacherCookies,
        headers: { 'x-csrf-token': teacherCookies.cp_csrf! },
        body: {
          studentId: g12Student.rows[0]!.id,
          attendanceDate: getZonedNow('Asia/Kolkata').dateStr,
          status: 'PRESENT',
          reason: 'Unauthorized cross-grade test',
        },
      })
    );
    expect(teacherUnassigned.status).toBe(403);
  });

  it('retries retryable database transaction errors and sanitizes CSV/PDF exports', async () => {
    let attempts = 0;
    const val = await withTransaction(async () => {
      attempts++;
      if (attempts < 2) {
        const err = new Error('serialization failure') as Error & { code: string };
        err.code = '40001';
        throw err;
      }
      return 'ok';
    });
    expect(val).toBe('ok');
    expect(attempts).toBe(2);

    const csv = buildCsv(['Name', 'Note'], [['=CMD()', 'Normal']]);
    expect(csv).toContain(`"'=CMD()"`);

    const pdf = buildAttendancePdfBuffer({
      schoolName: 'Oakridge',
      title: 'Test Report',
      subtitle: '2026',
      headers: ['Student', 'Status'],
      rows: [['Aarav', 'PRESENT']],
    });
    expect(Buffer.from(pdf.slice(0, 4)).toString('ascii')).toBe('%PDF');
  });
});
