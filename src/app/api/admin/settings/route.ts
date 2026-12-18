import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { query, withTransaction } from '@/lib/db';
import { recordAuditInTx } from '@/lib/audit';
import { handleApiError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';

export const dynamic = 'force-dynamic';

const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

const updateSettingsSchema = z.object({
  action: z.literal('update_settings'),
  schoolName: z.string().trim().min(2).max(120),
  schoolLogoUrl: z.string().trim().max(300).default('/logo-mark.svg'),
  timezone: z.string().trim().min(2).max(80),
  academicYear: z.string().trim().min(4).max(30),
  openTime: z.string().regex(timeRegex),
  lateTime: z.string().regex(timeRegex),
  closeTime: z.string().regex(timeRegex),
  workingDays: z.array(z.number().int().min(1).max(7)).min(1),
  autoMarkAbsentEnabled: z.boolean(),
  requireGatewayAttestation: z.boolean().optional(),
});

const upsertClassScheduleSchema = z.object({
  action: z.literal('upsert_class_schedule'),
  classId: z.string().uuid(),
  openTime: z.string().regex(timeRegex),
  lateTime: z.string().regex(timeRegex),
  closeTime: z.string().regex(timeRegex),
  isActive: z.boolean().default(true),
});

const addHolidaySchema = z.object({
  action: z.literal('add_holiday'),
  holidayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(300).optional(),
  holidayType: z.enum(['PUBLIC', 'SCHOOL', 'VACATION']).default('SCHOOL'),
});

const addAcademicYearSchema = z.object({
  action: z.literal('add_academic_year'),
  name: z.string().trim().min(4).max(40),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  isActive: z.boolean().default(false),
});

const postSchema = z.discriminatedUnion('action', [
  updateSettingsSchema,
  upsertClassScheduleSchema,
  addHolidaySchema,
  addAcademicYearSchema,
]);

export async function GET(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
    if (!guard.ok) return guard.response;

    const [settingsRes, classSchedulesRes, holidaysRes, yearsRes] = await Promise.all([
      query('SELECT * FROM school_settings WHERE id = 1'),
      query(
        `SELECT cs.id, cs.class_id, c.name AS class_name, cs.open_time, cs.late_time, cs.close_time, cs.is_active
         FROM attendance_schedules cs
         JOIN classes c ON c.id = cs.class_id
         ORDER BY c.display_order ASC`
      ),
      query(
        `SELECT id, to_char(holiday_date, 'YYYY-MM-DD') AS holiday_date, title, description, holiday_type
         FROM school_holidays ORDER BY holiday_date ASC`
      ),
      query(
        `SELECT id, name, to_char(start_date, 'YYYY-MM-DD') AS start_date,
                to_char(end_date, 'YYYY-MM-DD') AS end_date, is_active
         FROM academic_years ORDER BY start_date DESC`
      ),
    ]);

    return NextResponse.json({
      ok: true,
      settings: settingsRes.rows[0],
      classSchedules: classSchedulesRes.rows,
      holidays: holidaysRes.rows,
      academicYears: yearsRes.rows,
    });
  } catch (err) {
    return handleApiError(err, 'admin.settings_get');
  }
}

export async function POST(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
    if (!guard.ok) return guard.response;

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const body = postSchema.parse(parsed.data);
    const ip = resolveTrustedClientIp(req);

    if (body.action === 'update_settings') {
      await withTransaction(async (client) => {
        await client.query(
          `UPDATE school_settings
           SET school_name = $1,
               school_logo_url = $2,
               timezone = $3,
               academic_year = $4,
               attendance_open_time = $5,
               attendance_late_time = $6,
               attendance_close_time = $7,
               working_days = $8::jsonb,
               auto_mark_absent_enabled = $9,
               require_gateway_attestation = COALESCE($10, require_gateway_attestation),
               updated_at = NOW()
           WHERE id = 1`,
          [
            body.schoolName,
            body.schoolLogoUrl,
            body.timezone,
            body.academicYear,
            body.openTime,
            body.lateTime,
            body.closeTime,
            JSON.stringify(body.workingDays),
            body.autoMarkAbsentEnabled,
            guard.user.role === 'SUPER_ADMIN' ? (body.requireGatewayAttestation ?? null) : null,
          ]
        );
        await recordAuditInTx(client, {
          actorUserId: guard.user.id,
          actorRole: guard.user.role,
          action: 'SCHOOL_SETTINGS_UPDATED',
          status: 'SUCCESS',
          ipAddress: ip,
          metadata: {
            openTime: body.openTime,
            lateTime: body.lateTime,
            closeTime: body.closeTime,
            timezone: body.timezone,
          },
        });
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'upsert_class_schedule') {
      await withTransaction(async (client) => {
        await client.query(
          `INSERT INTO attendance_schedules (class_id, open_time, late_time, close_time, is_active, updated_at)
           VALUES ($1, $2, $3, $4, $5, NOW())
           ON CONFLICT (class_id)
           DO UPDATE SET open_time = EXCLUDED.open_time, late_time = EXCLUDED.late_time, close_time = EXCLUDED.close_time, is_active = EXCLUDED.is_active, updated_at = NOW()`,
          [body.classId, body.openTime, body.lateTime, body.closeTime, body.isActive]
        );
        await recordAuditInTx(client, {
          actorUserId: guard.user.id,
          actorRole: guard.user.role,
          action: 'CLASS_SCHEDULE_UPDATED',
          targetType: 'class',
          targetId: body.classId,
          status: 'SUCCESS',
          ipAddress: ip,
        });
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'add_holiday') {
      await withTransaction(async (client) => {
        await client.query(
          `INSERT INTO school_holidays (holiday_date, title, description, holiday_type, created_by)
           VALUES ($1::date, $2, $3, $4, $5)
           ON CONFLICT (holiday_date) DO UPDATE SET title = EXCLUDED.title, description = EXCLUDED.description, holiday_type = EXCLUDED.holiday_type`,
          [body.holidayDate, body.title, body.description ?? null, body.holidayType, guard.user.id]
        );
        await recordAuditInTx(client, {
          actorUserId: guard.user.id,
          actorRole: guard.user.role,
          action: 'HOLIDAY_ADDED',
          status: 'SUCCESS',
          ipAddress: ip,
          metadata: { holidayDate: body.holidayDate, title: body.title },
        });
      });
      return NextResponse.json({ ok: true }, { status: 201 });
    }

    await withTransaction(async (client) => {
      if (body.isActive) {
        await client.query('UPDATE academic_years SET is_active = FALSE');
        await client.query('UPDATE school_settings SET academic_year = $1 WHERE id = 1', [body.name]);
      }
      await client.query(
        `INSERT INTO academic_years (name, start_date, end_date, is_active)
         VALUES ($1, $2::date, $3::date, $4)
         ON CONFLICT (name) DO UPDATE SET start_date = EXCLUDED.start_date, end_date = EXCLUDED.end_date, is_active = EXCLUDED.is_active`,
        [body.name, body.startDate, body.endDate, body.isActive]
      );
      await recordAuditInTx(client, {
        actorUserId: guard.user.id,
        actorRole: guard.user.role,
        action: 'ACADEMIC_YEAR_UPDATED',
        status: 'SUCCESS',
        ipAddress: ip,
        metadata: { name: body.name, isActive: body.isActive },
      });
    });

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    return handleApiError(err, 'admin.settings_post');
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
    if (!guard.ok) return guard.response;

    const holidayId = req.nextUrl.searchParams.get('holidayId');
    if (holidayId) {
      await query('DELETE FROM school_holidays WHERE id = $1', [holidayId]);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, 'admin.settings_delete');
  }
}
