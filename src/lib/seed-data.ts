import { ensureDbReady, query, withTransaction } from './db';
import { hashPassword } from './security/password';
import { recordAuditInTx } from './audit';
import { getZonedNow } from './attendance/schedule';

export async function seedDatabase(): Promise<{ seeded: boolean; summary: string }> {
  await ensureDbReady();

  const existing = await query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM users');
  if (Number(existing.rows[0]?.cnt ?? 0) > 0) {
    return { seeded: false, summary: 'Database already contains user records; skipping seed.' };
  }

  const [superAdminHash, adminHash, teacherHash, studentHash] = await Promise.all([
    hashPassword('SuperAdmin@2026!'),
    hashPassword('AdminSchool@2026!'),
    hashPassword('TeacherPass@2026!'),
    hashPassword('Student@2026'),
  ]);

  await withTransaction(async (client) => {
    // 1. Academic Year & School Settings
    const ayRes = await client.query<{ id: string }>(
      `INSERT INTO academic_years (name, start_date, end_date, is_active)
       VALUES ('2026-2027', '2026-06-01', '2027-04-30', TRUE)
       RETURNING id`
    );
    const academicYearId = ayRes.rows[0]!.id;

    await client.query(
      `UPDATE school_settings
       SET school_name = 'Oakridge International Academy',
           timezone = 'Asia/Kolkata',
           academic_year = '2026-2027',
           attendance_open_time = '00:00',
           attendance_late_time = '23:30',
           attendance_close_time = '23:59',
           working_days = '[1,2,3,4,5,6,7]'::jsonb,
           auto_mark_absent_enabled = TRUE
       WHERE id = 1`
    );

    // 2. Staff Users
    const superAdminRes = await client.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, full_name, role)
       VALUES ('superadmin@oakridge.edu', $1, 'Dr. Eleanor Vance', 'SUPER_ADMIN') RETURNING id`,
      [superAdminHash]
    );
    const adminRes = await client.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, full_name, role)
       VALUES ('admin@oakridge.edu', $1, 'Marcus Sterling', 'ADMIN') RETURNING id`,
      [adminHash]
    );
    const teacherRes = await client.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, full_name, role)
       VALUES ('teacher@oakridge.edu', $1, 'Priya Nair', 'TEACHER') RETURNING id`,
      [teacherHash]
    );

    const superAdminId = superAdminRes.rows[0]!.id;
    const adminId = adminRes.rows[0]!.id;
    const teacherId = teacherRes.rows[0]!.id;

    await client.query(
      `INSERT INTO staff_profiles (user_id, employee_id, department, designation)
       VALUES
         ($1, 'EMP-001', 'Executive Leadership', 'Principal & Super Admin'),
         ($2, 'EMP-002', 'Student Affairs', 'Attendance Administrator'),
         ($3, 'EMP-003', 'Mathematics & Science', 'Senior Homeroom Teacher')`,
      [superAdminId, adminId, teacherId]
    );

    // 3. Classes & Sections
    const classDefs = [
      { name: 'Grade 9', code: 'G09', order: 1 },
      { name: 'Grade 10', code: 'G10', order: 2 },
      { name: 'Grade 11', code: 'G11', order: 3 },
      { name: 'Grade 12', code: 'G12', order: 4 },
    ];

    const classIds: string[] = [];
    const sectionPairs: { classId: string; sectionId: string; className: string; sectionName: string }[] = [];

    for (const c of classDefs) {
      const cRes = await client.query<{ id: string }>(
        `INSERT INTO classes (name, code, academic_year_id, display_order)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [c.name, c.code, academicYearId, c.order]
      );
      const classId = cRes.rows[0]!.id;
      classIds.push(classId);

      for (const secName of ['A', 'B']) {
        const sRes = await client.query<{ id: string }>(
          `INSERT INTO sections (class_id, name, room_number, capacity)
           VALUES ($1, $2, $3, 35) RETURNING id`,
          [classId, secName, `${c.code}-${secName}10`]
        );
        sectionPairs.push({
          classId,
          sectionId: sRes.rows[0]!.id,
          className: c.name,
          sectionName: secName,
        });
      }
    }

    // Assign teacher to Grade 9 & Grade 10
    await client.query(
      `INSERT INTO teacher_assignments (user_id, class_id, section_id, subject, is_class_teacher)
       VALUES ($1, $2, NULL, 'Homeroom & Mathematics', TRUE),
              ($1, $3, NULL, 'Physics', FALSE)`,
      [teacherId, classIds[0], classIds[1]]
    );

    // 4. Authorized Networks (Campus subnet + localhost for local demo verification)
    await client.query(
      `INSERT INTO authorized_networks (label, cidr, gateway_id, verification_mode, is_active, created_by)
       VALUES
         ('Main Campus Wi-Fi Subnet', '10.20.0.0/16', 'GW-CAMPUS-CORE-01', 'IP_CIDR', TRUE, $1),
         ('Campus Gateway Public IP (Demo Localhost)', '127.0.0.1/32', 'GW-LOCAL-DEV', 'IP_CIDR', TRUE, $1),
         ('Campus IPv6 Loopback (Demo Localhost)', '::1/128', 'GW-LOCAL-DEV', 'IP_CIDR', TRUE, $1)`,
      [superAdminId]
    );

    // 5. Students (16 realistic students across classes)
    const studentProfiles = [
      ['Aarav Sharma', 'aarav.sharma@oakridge.edu', 'ADM-2026-001', 0],
      ['Maya Patel', 'maya.patel@oakridge.edu', 'ADM-2026-002', 0],
      ['Liam O’Connor', 'liam.oconnor@oakridge.edu', 'ADM-2026-003', 1],
      ['Sofia Rodriguez', 'sofia.rodriguez@oakridge.edu', 'ADM-2026-004', 1],
      ['Noah Kim', 'noah.kim@oakridge.edu', 'ADM-2026-005', 2],
      ['Zara Hassan', 'zara.hassan@oakridge.edu', 'ADM-2026-006', 2],
      ['Ethan Brooks', 'ethan.brooks@oakridge.edu', 'ADM-2026-007', 3],
      ['Ananya Iyer', 'ananya.iyer@oakridge.edu', 'ADM-2026-008', 3],
      ['Lucas Meyer', 'lucas.meyer@oakridge.edu', 'ADM-2026-009', 4],
      ['Chloe Bennett', 'chloe.bennett@oakridge.edu', 'ADM-2026-010', 4],
      ['Rohan Deshmukh', 'rohan.deshmukh@oakridge.edu', 'ADM-2026-011', 5],
      ['Elena Petrova', 'elena.petrova@oakridge.edu', 'ADM-2026-012', 5],
      ['Oliver Wright', 'oliver.wright@oakridge.edu', 'ADM-2026-013', 6],
      ['Nadia Al-Mansoor', 'nadia.almansoor@oakridge.edu', 'ADM-2026-014', 6],
      ['Devika Menon', 'devika.menon@oakridge.edu', 'ADM-2026-015', 7],
      ['Hannah Park', 'hannah.park@oakridge.edu', 'ADM-2026-016', 7],
    ] as const;

    const createdStudentIds: { id: string; userId: string }[] = [];
    for (let idx = 0; idx < studentProfiles.length; idx++) {
      const [fullName, email, admNo, pairIdx] = studentProfiles[idx]!;
      const pair = sectionPairs[pairIdx]!;
      const uRes = await client.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role)
         VALUES ($1, $2, $3, 'STUDENT') RETURNING id`,
        [email, studentHash, fullName]
      );
      const sRes = await client.query<{ id: string }>(
        `INSERT INTO students (user_id, admission_number, class_id, section_id, roll_number, guardian_name, guardian_phone)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [
          uRes.rows[0]!.id,
          admNo,
          pair.classId,
          pair.sectionId,
          String((idx % 2) + 1).padStart(2, '0'),
          `Parent of ${fullName.split(' ')[0]}`,
          `+91-98000${String(10000 + idx)}`,
        ]
      );
      createdStudentIds.push({ id: sRes.rows[0]!.id, userId: uRes.rows[0]!.id });
    }

    // 6. Seed 10 past days of realistic attendance history (never marking today for primary demo student so student can test marking!)
    const zonedToday = getZonedNow('Asia/Kolkata').dateStr;
    const baseTime = new Date(`${zonedToday}T03:00:00Z`).getTime();

    for (let dayOffset = 1; dayOffset <= 10; dayOffset++) {
      const d = new Date(baseTime - dayOffset * 86_400_000).toISOString().slice(0, 10);
      for (let sIdx = 0; sIdx < createdStudentIds.length; sIdx++) {
        const st = createdStudentIds[sIdx]!;
        const mod = (sIdx + dayOffset) % 10;
        const status = mod === 0 ? 'ABSENT' : mod === 1 ? 'LATE' : 'PRESENT';
        const source = status === 'ABSENT' ? 'AUTO_ABSENT_JOB' : 'STUDENT_SELF';
        await client.query(
          `INSERT INTO attendance_records (student_id, attendance_date, status, marked_at, source, verification_method)
           VALUES ($1, $2::date, $3, $4::timestamptz, $5, $6)
           ON CONFLICT (student_id, attendance_date) DO NOTHING`,
          [
            st.id,
            d,
            status,
            `${d}T02:45:00Z`,
            source,
            source === 'STUDENT_SELF' ? 'IP_CIDR' : null,
          ]
        );
      }
    }

    // Mark some students today (but keep Aarav Sharma unmarked so student portal testing is immediate)
    for (let sIdx = 2; sIdx < 12; sIdx++) {
      const st = createdStudentIds[sIdx]!;
      const status = sIdx % 5 === 0 ? 'LATE' : 'PRESENT';
      await client.query(
        `INSERT INTO attendance_records (student_id, attendance_date, status, marked_at, source, client_ip, verification_method)
         VALUES ($1, $2::date, $3, NOW(), 'STUDENT_SELF', '10.20.4.18', 'IP_CIDR')
         ON CONFLICT (student_id, attendance_date) DO NOTHING`,
        [st.id, zonedToday, status]
      );
    }

    // 7. Sample Holiday & Leave Request
    const nextMonthDate = new Date(baseTime + 15 * 86_400_000).toISOString().slice(0, 10);
    await client.query(
      `INSERT INTO school_holidays (holiday_date, title, description, holiday_type, created_by)
       VALUES ($1::date, 'Annual Founders Day', 'Campus celebration and academic showcase', 'SCHOOL', $2)`,
      [nextMonthDate, superAdminId]
    );

    const tomorrowDate = new Date(baseTime + 86_400_000).toISOString().slice(0, 10);
    await client.query(
      `INSERT INTO leave_requests (student_id, start_date, end_date, leave_type, reason, status)
       VALUES ($1, $2::date, $2::date, 'MEDICAL', 'Scheduled dental appointment in the morning', 'PENDING')`,
      [createdStudentIds[1]!.id, tomorrowDate]
    );

    await client.query(
      `INSERT INTO notifications (user_id, title, message, type)
       VALUES ($1, 'Welcome to CampusPulse', 'Connect to the campus Wi-Fi network during the attendance window to check in.', 'INFO')`,
      [createdStudentIds[0]!.userId]
    );

    await recordAuditInTx(client, {
      actorUserId: superAdminId,
      actorRole: 'SUPER_ADMIN',
      action: 'SYSTEM_DATABASE_SEEDED',
      status: 'SUCCESS',
      metadata: { studentsCreated: createdStudentIds.length },
    });
  });

  return {
    seeded: true,
    summary: 'Seeded 4 classes, 8 sections, 16 students, 3 staff roles, authorized networks, and 10 days of history.',
  };
}
