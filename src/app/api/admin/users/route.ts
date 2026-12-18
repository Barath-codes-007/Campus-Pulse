import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { query, withTransaction } from '@/lib/db';
import { recordAuditInTx } from '@/lib/audit';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';
import { hashPassword, validatePasswordStrength } from '@/lib/security/password';

export const dynamic = 'force-dynamic';

const createStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  password: z.string().min(10).max(128),
  role: z.enum(['SUPER_ADMIN', 'ADMIN', 'TEACHER']),
  employeeId: z.string().trim().min(2).max(40),
  department: z.string().trim().max(80).default('Administration'),
  designation: z.string().trim().max(80).default('Staff'),
  assignedClassId: z.string().uuid().optional(),
  assignedSectionId: z.string().uuid().optional(),
});

const patchStaffSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(['SUPER_ADMIN', 'ADMIN', 'TEACHER']).optional(),
  isActive: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
    if (!guard.ok) return guard.response;

    const usersRes = await query(
      `SELECT u.id, u.email, u.full_name, u.role, u.is_active, u.mfa_enabled, u.last_login_at,
              sp.employee_id, sp.department, sp.designation
       FROM users u
       LEFT JOIN staff_profiles sp ON sp.user_id = u.id
       WHERE u.role IN ('SUPER_ADMIN', 'ADMIN', 'TEACHER')
       ORDER BY u.role ASC, u.full_name ASC`
    );

    const assignmentsRes = await query(
      `SELECT ta.user_id, c.name AS class_name, sec.name AS section_name, ta.subject
       FROM teacher_assignments ta
       JOIN classes c ON c.id = ta.class_id
       LEFT JOIN sections sec ON sec.id = ta.section_id`
    );

    return NextResponse.json({
      ok: true,
      users: usersRes.rows,
      assignments: assignmentsRes.rows,
    });
  } catch (err) {
    return handleApiError(err, 'admin.users_get');
  }
}

export async function POST(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN']);
    if (!guard.ok) return guard.response;

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const data = createStaffSchema.parse(parsed.data);

    const pw = validatePasswordStrength(data.password, data.role);
    if (!pw.valid) return jsonError(pw.message ?? 'Weak password', 400);
    const pwHash = await hashPassword(data.password);
    const ip = resolveTrustedClientIp(req);

    const outcome = await withTransaction(async (client) => {
      const dup = await client.query('SELECT id FROM users WHERE email = $1', [
        data.email.toLowerCase(),
      ]);
      if (dup.rows[0]) return { error: 'Email already exists.', status: 409 as const };

      const uIns = await client.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [data.email.toLowerCase(), pwHash, data.fullName, data.role]
      );
      const userId = uIns.rows[0]!.id;

      await client.query(
        `INSERT INTO staff_profiles (user_id, employee_id, department, designation)
         VALUES ($1, $2, $3, $4)`,
        [userId, data.employeeId, data.department, data.designation]
      );

      if (data.role === 'TEACHER' && data.assignedClassId) {
        await client.query(
          `INSERT INTO teacher_assignments (user_id, class_id, section_id, subject, is_class_teacher)
           VALUES ($1, $2, $3, 'Homeroom', TRUE)`,
          [userId, data.assignedClassId, data.assignedSectionId ?? null]
        );
      }

      await recordAuditInTx(client, {
        actorUserId: guard.user.id,
        actorRole: guard.user.role,
        action: 'STAFF_USER_CREATED',
        targetType: 'user',
        targetId: userId,
        status: 'SUCCESS',
        ipAddress: ip,
        metadata: { role: data.role, email: data.email.toLowerCase() },
      });

      return { id: userId };
    });

    if ('error' in outcome) return jsonError(outcome.error ?? 'Error', outcome.status);
    return NextResponse.json({ ok: true, id: outcome.id }, { status: 201 });
  } catch (err) {
    return handleApiError(err, 'admin.users_post');
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN']);
    if (!guard.ok) return guard.response;

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const data = patchStaffSchema.parse(parsed.data);

    if (data.userId === guard.user.id && data.isActive === false) {
      return jsonError('You cannot deactivate your own Super Admin account.', 400);
    }

    const ip = resolveTrustedClientIp(req);
    await withTransaction(async (client) => {
      await client.query(
        `UPDATE users
         SET role = COALESCE($1, role),
             is_active = COALESCE($2, is_active),
             updated_at = NOW()
         WHERE id = $3`,
        [data.role ?? null, data.isActive ?? null, data.userId]
      );
      if (data.isActive === false || data.role) {
        await client.query(
          'UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
          [data.userId]
        );
      }
      await recordAuditInTx(client, {
        actorUserId: guard.user.id,
        actorRole: guard.user.role,
        action: 'USER_PERMISSIONS_UPDATED',
        targetType: 'user',
        targetId: data.userId,
        status: 'SUCCESS',
        ipAddress: ip,
        metadata: { role: data.role, isActive: data.isActive },
      });
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, 'admin.users_patch');
  }
}
