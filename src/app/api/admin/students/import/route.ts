import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { withTransaction } from '@/lib/db';
import { recordAuditInTx } from '@/lib/audit';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';
import { hashPassword } from '@/lib/security/password';

const importSchema = z.object({
  csvText: z.string().min(5).max(512 * 1024),
  defaultPassword: z.string().min(8).max(128).default('Student@2026'),
});

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export async function POST(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
    if (!guard.ok) return guard.response;

    const parsed = await parseJsonBody(req, 600 * 1024);
    if (!parsed.ok) return parsed.response;
    const { csvText, defaultPassword } = importSchema.parse(parsed.data);

    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      return jsonError('CSV must include a header row and at least one student row.', 400);
    }

    const headers = parseCsvLine(lines[0]!).map((h) => h.toLowerCase().replace(/\s+/g, '_'));
    const required = ['full_name', 'email', 'admission_number', 'class_name', 'section_name'];
    for (const col of required) {
      if (!headers.includes(col)) {
        return jsonError(`Missing required CSV column: ${col}`, 400);
      }
    }

    const defaultHash = await hashPassword(defaultPassword);
    const ip = resolveTrustedClientIp(req);

    const summary = await withTransaction(async (client) => {
      let imported = 0;
      const errors: string[] = [];

      for (let i = 1; i < lines.length; i++) {
        const cols = parseCsvLine(lines[i]!);
        const row: Record<string, string> = {};
        headers.forEach((h, idx) => {
          row[h] = cols[idx] ?? '';
        });

        const fullName = row.full_name ?? '';
        const email = (row.email ?? '').toLowerCase();
        const admissionNumber = row.admission_number ?? '';
        const className = row.class_name ?? '';
        const sectionName = row.section_name ?? '';

        if (!fullName || !email || !admissionNumber || !className || !sectionName) {
          errors.push(`Row ${i + 1}: Missing required fields`);
          continue;
        }

        const secRes = await client.query<{ class_id: string; section_id: string }>(
          `SELECT c.id AS class_id, sec.id AS section_id
           FROM classes c
           JOIN sections sec ON sec.class_id = c.id
           WHERE LOWER(c.name) = LOWER($1) AND LOWER(sec.name) = LOWER($2)`,
          [className, sectionName]
        );
        const target = secRes.rows[0];
        if (!target) {
          errors.push(`Row ${i + 1}: Unknown class/section "${className} - ${sectionName}"`);
          continue;
        }

        const exists = await client.query(
          'SELECT 1 FROM users WHERE email = $1 UNION ALL SELECT 1 FROM students WHERE admission_number = $2',
          [email, admissionNumber]
        );
        if (exists.rows.length > 0) {
          errors.push(`Row ${i + 1}: Duplicate email or admission number (${admissionNumber})`);
          continue;
        }

        const uRes = await client.query<{ id: string }>(
          `INSERT INTO users (email, password_hash, full_name, role) VALUES ($1, $2, $3, 'STUDENT') RETURNING id`,
          [email, defaultHash, fullName]
        );
        await client.query(
          `INSERT INTO students (user_id, admission_number, class_id, section_id, roll_number, guardian_name, guardian_phone)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            uRes.rows[0]!.id,
            admissionNumber,
            target.class_id,
            target.section_id,
            row.roll_number || null,
            row.guardian_name || null,
            row.guardian_phone || null,
          ]
        );
        imported++;
      }

      await recordAuditInTx(client, {
        actorUserId: guard.user.id,
        actorRole: guard.user.role,
        action: 'STUDENTS_CSV_IMPORTED',
        status: 'SUCCESS',
        ipAddress: ip,
        metadata: { imported, failedRows: errors.length },
      });

      return { imported, errors };
    });

    return NextResponse.json({ ok: true, ...summary });
  } catch (err) {
    return handleApiError(err, 'admin.students_import');
  }
}
