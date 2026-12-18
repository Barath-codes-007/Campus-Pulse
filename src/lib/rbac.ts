import type { SessionUser } from './auth';
import { query } from './db';

export async function getTeacherAssignedClassIds(userId: string): Promise<string[]> {
  const res = await query<{ class_id: string }>(
    'SELECT DISTINCT class_id FROM teacher_assignments WHERE user_id = $1',
    [userId]
  );
  return res.rows.map((r) => r.class_id);
}

export async function assertTeacherCanAccessStudent(
  user: SessionUser,
  studentId: string
): Promise<boolean> {
  if (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN') return true;
  if (user.role !== 'TEACHER') return false;

  const res = await query<{ ok: number }>(
    `SELECT 1 AS ok
     FROM students s
     JOIN teacher_assignments ta ON ta.class_id = s.class_id
       AND (ta.section_id IS NULL OR ta.section_id = s.section_id)
     WHERE s.id = $1 AND ta.user_id = $2
     LIMIT 1`,
    [studentId, user.id]
  );
  return Boolean(res.rows[0]);
}
