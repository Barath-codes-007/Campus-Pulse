import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { query, withTransaction } from '@/lib/db';
import { recordAuditInTx } from '@/lib/audit';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';
import { hashPassword, validatePasswordStrength } from '@/lib/security/password';
import { getTeacherAssignedClassIds } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

const createStudentSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
  admissionNumber: z.string().trim().min(2).max(40),
  classId: z.string().uuid(),
  sectionId: z.string().uuid(),
  rollNumber: z.string().trim().max(20).optional(),
  guardianName: z.string().trim().max(120).optional(),
  guardianPhone: z.string().trim().max(30).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN', 'TEACHER']);
    if (!guard.ok) return guard.response;

    const sp = req.nextUrl.searchParams;
    const search = (sp.get('search') ?? '').trim();
    const classId = sp.get('classId') ?? '';
    const sectionId = sp.get('sectionId') ?? '';
    const statusFilter = sp.get('status') ?? 'all';
    const page = Math.max(1, Number(sp.get('page') ?? 1));
    const pageSize = Math.min(100, Math.max(5, Number(sp.get('pageSize') ?? 20)));
    const offset = (page - 1) * pageSize;

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (guard.user.role === 'TEACHER') {
      const classIds = await getTeacherAssignedClassIds(guard.user.id);
      if (classIds.length === 0) {
        return NextResponse.json({ ok: true, students: [], total: 0, page, pageSize });
      }
      params.push(classIds);
      conditions.push(`s.class_id = ANY($${params.length}::uuid[])`);
    }

    if (search) {
      params.push(`%${search}%`);
      conditions.push(
        `(u.full_name ILIKE $${params.length} OR u.email ILIKE $${params.length} OR s.admission_number ILIKE $${params.length})`
      );
    }
    if (classId) {
      params.push(classId);
      conditions.push(`s.class_id = $${params.length}::uuid`);
    }
    if (sectionId) {
      params.push(sectionId);
      conditions.push(`s.section_id = $${params.length}::uuid`);
    }
    if (statusFilter === 'active') {
      conditions.push('u.is_active = TRUE');
    } else if (statusFilter === 'inactive') {
      conditions.push('u.is_active = FALSE');
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const countRes = await query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM students s JOIN users u ON u.id = s.user_id ${whereSql}`,
      params
    );

    const listParams = [...params, pageSize, offset];
    const rowsRes = await query(
      `SELECT s.id, s.user_id, u.full_name, u.email, u.is_active, s.admission_number,
              s.roll_number, s.guardian_name, s.guardian_phone,
              c.id AS class_id, c.name AS class_name,
              sec.id AS section_id, sec.name AS section_name,
              s.created_at
       FROM students s
       JOIN users u ON u.id = s.user_id
       JOIN classes c ON c.id = s.class_id
       JOIN sections sec ON sec.id = s.section_id
       ${whereSql}
       ORDER BY c.display_order ASC, sec.name ASC, u.full_name ASC
       LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams
    );

    return NextResponse.json({
      ok: true,
      students: rowsRes.rows,
      total: Number(countRes.rows[0]?.cnt ?? 0),
      page,
      pageSize,
    });
  } catch (err) {
    return handleApiError(err, 'admin.students_get');
  }
}

export async function POST(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
    if (!guard.ok) return guard.response;

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const data = createStudentSchema.parse(parsed.data);

    const pwCheck = validatePasswordStrength(data.password, 'STUDENT');
    if (!pwCheck.valid) return jsonError(pwCheck.message ?? 'Weak password', 400);

    const passwordHash = await hashPassword(data.password);
    const ip = resolveTrustedClientIp(req);

    const created = await withTransaction(async (client) => {
      const secCheck = await client.query<{ id: string }>(
        'SELECT id FROM sections WHERE id = $1 AND class_id = $2',
        [data.sectionId, data.classId]
      );
      if (!secCheck.rows[0]) {
        return { error: 'Selected section does not belong to the selected class.', status: 400 as const };
      }

      const dupCheck = await client.query<{ id: string }>(
        'SELECT id FROM users WHERE email = $1',
        [data.email.toLowerCase()]
      );
      if (dupCheck.rows[0]) {
        return { error: 'A user with this email already exists.', status: 409 as const };
      }

      const dupAdm = await client.query<{ id: string }>(
        'SELECT id FROM students WHERE admission_number = $1',
        [data.admissionNumber]
      );
      if (dupAdm.rows[0]) {
        return { error: 'Admission number is already assigned.', status: 409 as const };
      }

      const userIns = await client.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role)
         VALUES ($1, $2, $3, 'STUDENT') RETURNING id`,
        [data.email.toLowerCase(), passwordHash, data.fullName]
      );
      const userId = userIns.rows[0]!.id;

      const studIns = await client.query<{ id: string }>(
        `INSERT INTO students (user_id, admission_number, class_id, section_id, roll_number, guardian_name, guardian_phone)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [
          userId,
          data.admissionNumber,
          data.classId,
          data.sectionId,
          data.rollNumber ?? null,
          data.guardianName ?? null,
          data.guardianPhone ?? null,
        ]
      );

      await recordAuditInTx(client, {
        actorUserId: guard.user.id,
        actorRole: guard.user.role,
        action: 'STUDENT_CREATED',
        targetType: 'student',
        targetId: studIns.rows[0]!.id,
        status: 'SUCCESS',
        ipAddress: ip,
        metadata: { admissionNumber: data.admissionNumber, email: data.email.toLowerCase() },
      });

      return { id: studIns.rows[0]!.id, userId };
    });

    if ('error' in created) {
      return jsonError(created.error ?? 'Unable to create student', created.status);
    }

    return NextResponse.json({ ok: true, id: created.id, userId: created.userId }, { status: 201 });
  } catch (err) {
    return handleApiError(err, 'admin.students_post');
  }
}
