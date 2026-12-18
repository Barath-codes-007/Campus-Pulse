import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { query } from '@/lib/db';
import { buildCsv } from '@/lib/export';
import { handleApiError } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
    if (!guard.ok) return guard.response;

    const res = await query<{
      admission_number: string;
      full_name: string;
      email: string;
      class_name: string;
      section_name: string;
      roll_number: string | null;
      guardian_name: string | null;
      guardian_phone: string | null;
      is_active: boolean;
    }>(
      `SELECT s.admission_number, u.full_name, u.email, c.name AS class_name, sec.name AS section_name,
              s.roll_number, s.guardian_name, s.guardian_phone, u.is_active
       FROM students s
       JOIN users u ON u.id = s.user_id
       JOIN classes c ON c.id = s.class_id
       JOIN sections sec ON sec.id = s.section_id
       ORDER BY c.display_order ASC, sec.name ASC, u.full_name ASC`
    );

    const csv = buildCsv(
      [
        'Admission Number',
        'Full Name',
        'Email',
        'Class',
        'Section',
        'Roll Number',
        'Guardian Name',
        'Guardian Phone',
        'Active',
      ],
      res.rows.map((r) => [
        r.admission_number,
        r.full_name,
        r.email,
        r.class_name,
        r.section_name,
        r.roll_number ?? '',
        r.guardian_name ?? '',
        r.guardian_phone ?? '',
        r.is_active ? 'Active' : 'Inactive',
      ])
    );

    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="students-directory.csv"',
      },
    });
  } catch (err) {
    return handleApiError(err, 'admin.students_export');
  }
}
