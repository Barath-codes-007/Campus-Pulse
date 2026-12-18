import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { query, withTransaction } from '@/lib/db';
import { recordAuditInTx } from '@/lib/audit';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';
import { getTeacherAssignedClassIds } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

const actionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create_class'),
    name: z.string().trim().min(1).max(80),
    code: z.string().trim().min(1).max(24),
    displayOrder: z.number().int().min(0).max(999).default(0),
  }),
  z.object({
    action: z.literal('create_section'),
    classId: z.string().uuid(),
    name: z.string().trim().min(1).max(24),
    roomNumber: z.string().trim().max(30).optional(),
    capacity: z.number().int().min(1).max(200).default(40),
  }),
  z.object({
    action: z.literal('transfer_student'),
    studentId: z.string().uuid(),
    targetClassId: z.string().uuid(),
    targetSectionId: z.string().uuid(),
  }),
]);

export async function GET(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN', 'TEACHER']);
    if (!guard.ok) return guard.response;

    const teacherClassIds =
      guard.user.role === 'TEACHER' ? await getTeacherAssignedClassIds(guard.user.id) : null;

    const whereSql =
      teacherClassIds && teacherClassIds.length > 0
        ? 'WHERE c.id = ANY($1::uuid[])'
        : teacherClassIds
          ? 'WHERE FALSE'
          : '';
    const params = teacherClassIds && teacherClassIds.length > 0 ? [teacherClassIds] : [];

    const [classesRes, sectionsRes] = await Promise.all([
      query<{
        id: string;
        name: string;
        code: string;
        display_order: number;
        student_count: string;
      }>(
        `SELECT c.id, c.name, c.code, c.display_order,
                COUNT(s.id)::text AS student_count
         FROM classes c
         LEFT JOIN students s ON s.class_id = c.id
         LEFT JOIN users u ON u.id = s.user_id AND u.is_active = TRUE
         ${whereSql}
         GROUP BY c.id
         ORDER BY c.display_order ASC, c.name ASC`,
        params
      ),
      query<{
        id: string;
        class_id: string;
        name: string;
        room_number: string | null;
        capacity: number;
        student_count: string;
      }>(
        `SELECT sec.id, sec.class_id, sec.name, sec.room_number, sec.capacity,
                COUNT(s.id)::text AS student_count
         FROM sections sec
         LEFT JOIN students s ON s.section_id = sec.id
         GROUP BY sec.id
         ORDER BY sec.name ASC`
      ),
    ]);

    const sectionsByClass = new Map<string, typeof sectionsRes.rows>();
    for (const sec of sectionsRes.rows) {
      const list = sectionsByClass.get(sec.class_id) ?? [];
      list.push(sec);
      sectionsByClass.set(sec.class_id, list);
    }

    return NextResponse.json({
      ok: true,
      classes: classesRes.rows.map((c) => ({
        ...c,
        studentCount: Number(c.student_count),
        sections: (sectionsByClass.get(c.id) ?? []).map((sec) => ({
          ...sec,
          studentCount: Number(sec.student_count),
        })),
      })),
    });
  } catch (err) {
    return handleApiError(err, 'admin.classes_get');
  }
}

export async function POST(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
    if (!guard.ok) return guard.response;

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const body = actionSchema.parse(parsed.data);
    const ip = resolveTrustedClientIp(req);

    if (body.action === 'create_class') {
      const res = await withTransaction(async (client) => {
        const ins = await client.query<{ id: string }>(
          'INSERT INTO classes (name, code, display_order) VALUES ($1, $2, $3) RETURNING id',
          [body.name, body.code.toUpperCase(), body.displayOrder]
        );
        await recordAuditInTx(client, {
          actorUserId: guard.user.id,
          actorRole: guard.user.role,
          action: 'CLASS_CREATED',
          targetType: 'class',
          targetId: ins.rows[0]!.id,
          status: 'SUCCESS',
          ipAddress: ip,
          metadata: { name: body.name, code: body.code },
        });
        return ins.rows[0]!.id;
      });
      return NextResponse.json({ ok: true, id: res }, { status: 201 });
    }

    if (body.action === 'create_section') {
      const res = await withTransaction(async (client) => {
        const ins = await client.query<{ id: string }>(
          'INSERT INTO sections (class_id, name, room_number, capacity) VALUES ($1, $2, $3, $4) RETURNING id',
          [body.classId, body.name.toUpperCase(), body.roomNumber ?? null, body.capacity]
        );
        await recordAuditInTx(client, {
          actorUserId: guard.user.id,
          actorRole: guard.user.role,
          action: 'SECTION_CREATED',
          targetType: 'section',
          targetId: ins.rows[0]!.id,
          status: 'SUCCESS',
          ipAddress: ip,
          metadata: { classId: body.classId, name: body.name },
        });
        return ins.rows[0]!.id;
      });
      return NextResponse.json({ ok: true, id: res }, { status: 201 });
    }

    const transferOutcome = await withTransaction(async (client) => {
      const sec = await client.query(
        'SELECT id FROM sections WHERE id = $1 AND class_id = $2',
        [body.targetSectionId, body.targetClassId]
      );
      if (!sec.rows[0]) return { error: 'Target section does not belong to target class.', status: 400 as const };

      const upd = await client.query(
        'UPDATE students SET class_id = $1, section_id = $2, updated_at = NOW() WHERE id = $3 RETURNING id',
        [body.targetClassId, body.targetSectionId, body.studentId]
      );
      if (!upd.rows[0]) return { error: 'Student not found.', status: 404 as const };

      await recordAuditInTx(client, {
        actorUserId: guard.user.id,
        actorRole: guard.user.role,
        action: 'STUDENT_TRANSFERRED',
        targetType: 'student',
        targetId: body.studentId,
        status: 'SUCCESS',
        ipAddress: ip,
        metadata: { targetClassId: body.targetClassId, targetSectionId: body.targetSectionId },
      });
      return { ok: true as const };
    });

    if ('error' in transferOutcome) {
      return jsonError(transferOutcome.error ?? 'Error', transferOutcome.status);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, 'admin.classes_post');
  }
}
