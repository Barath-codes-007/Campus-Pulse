import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { query } from '@/lib/db';
import { buildCsv } from '@/lib/export';
import { handleApiError } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['STUDENT']);
    if (!guard.ok) return guard.response;

    const rowsRes = await query<{
      attendance_date: string;
      status: string;
      marked_at: string | Date | null;
      source: string;
      verification_method: string | null;
    }>(
      `SELECT to_char(ar.attendance_date, 'YYYY-MM-DD') AS attendance_date,
              ar.status, ar.marked_at, ar.source, ar.verification_method
       FROM attendance_records ar
       JOIN students s ON s.id = ar.student_id
       WHERE s.user_id = $1
       ORDER BY ar.attendance_date DESC
       LIMIT 365`,
      [guard.user.id]
    );

    const csv = buildCsv(
      ['Date', 'Status', 'Marked At (UTC)', 'Source', 'Verification Method'],
      rowsRes.rows.map((r) => [
        r.attendance_date,
        r.status,
        r.marked_at ? new Date(r.marked_at).toISOString() : '',
        r.source,
        r.verification_method ?? '',
      ])
    );

    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="my-attendance-history.csv"',
      },
    });
  } catch (err) {
    return handleApiError(err, 'student.attendance_export');
  }
}
