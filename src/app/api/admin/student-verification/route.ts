import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { recordAuditInTx } from '@/lib/audit';
import { query, withTransaction } from '@/lib/db';
import { handleApiError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';

export const dynamic = 'force-dynamic';

const updateGlobalSchema = z.object({
  action: z.literal('update_global_policy'),
  webauthnEnabled: z.boolean(),
  requireUserVerification: z.boolean(),
  enrollmentMode: z.enum(['OPTIONAL', 'RECOMMENDED', 'REQUIRED']),
  allowRecovery: z.boolean(),
  requireConsent: z.boolean(),
});

const updateClassSchema = z.object({
  action: z.literal('update_class_policy'),
  classId: z.string().uuid(),
  webauthnEnabled: z.boolean().nullable(),
  requireUv: z.boolean().nullable(),
  enrollmentMode: z.enum(['OPTIONAL', 'RECOMMENDED', 'REQUIRED']).nullable(),
  allowRecovery: z.boolean().nullable(),
});

const revokeCredSchema = z.object({
  action: z.literal('revoke_credential'),
  credentialId: z.string().uuid(),
  reason: z.string().trim().min(4).max(240),
});

const reviewRecoverySchema = z.object({
  action: z.literal('review_recovery'),
  requestId: z.string().uuid(),
  decision: z.enum(['APPROVED', 'REJECTED', 'REVOKED']),
  reviewNote: z.string().trim().max(300).optional(),
  expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
});

const adminActionSchema = z.discriminatedUnion('action', [
  updateGlobalSchema,
  updateClassSchema,
  revokeCredSchema,
  reviewRecoverySchema,
]);

export async function GET(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
    if (!guard.ok) return guard.response;

    const [
      settingsRes,
      classesRes,
      statsRes,
      credentialsRes,
      recoveryRes,
      eventsRes,
    ] = await Promise.all([
      query<{
        webauthn_enabled: boolean;
        webauthn_require_uv: boolean;
        webauthn_enrollment_mode: string;
        webauthn_allow_recovery: boolean;
        webauthn_require_consent: boolean;
      }>(
        `SELECT webauthn_enabled, webauthn_require_uv, webauthn_enrollment_mode,
                webauthn_allow_recovery, webauthn_require_consent
         FROM school_settings
         WHERE id = 1`
      ),
      query(
        `SELECT c.id AS class_id, c.name AS class_name, c.code,
                p.webauthn_enabled, p.require_uv, p.enrollment_mode, p.allow_recovery, p.updated_at,
                (SELECT COUNT(*)::int FROM students s JOIN users u ON u.id = s.user_id WHERE s.class_id = c.id AND u.is_active = TRUE) AS student_count,
                (SELECT COUNT(DISTINCT s.id)::int
                 FROM students s
                 JOIN webauthn_credentials wc ON wc.user_id = s.user_id AND wc.revoked_at IS NULL
                 WHERE s.class_id = c.id) AS enrolled_count
         FROM classes c
         LEFT JOIN webauthn_class_policies p ON p.class_id = c.id
         ORDER BY c.display_order ASC, c.name ASC`
      ),
      query<{
        total_students: string;
        enrolled_students: string;
        active_credentials: string;
        revoked_credentials: string;
        pending_recoveries: string;
        approved_recoveries: string;
        failures_24h: string;
        uv_verified_today: string;
      }>(
        `SELECT
           (SELECT COUNT(*) FROM students s JOIN users u ON u.id = s.user_id WHERE u.is_active = TRUE)::text AS total_students,
           (SELECT COUNT(DISTINCT s.id) FROM students s JOIN webauthn_credentials wc ON wc.user_id = s.user_id AND wc.revoked_at IS NULL)::text AS enrolled_students,
           (SELECT COUNT(*) FROM webauthn_credentials WHERE revoked_at IS NULL)::text AS active_credentials,
           (SELECT COUNT(*) FROM webauthn_credentials WHERE revoked_at IS NOT NULL)::text AS revoked_credentials,
           (SELECT COUNT(*) FROM verification_recovery_requests WHERE status = 'PENDING')::text AS pending_recoveries,
           (SELECT COUNT(*) FROM verification_recovery_requests WHERE status = 'APPROVED' AND (expires_at IS NULL OR expires_at > NOW()))::text AS approved_recoveries,
           (SELECT COUNT(*) FROM audit_logs WHERE action LIKE 'WEBAUTHN_%' AND status IN ('FAILURE', 'BLOCKED') AND created_at > NOW() - interval '24 hours')::text AS failures_24h,
           (SELECT COUNT(*) FROM attendance_records WHERE attendance_date = CURRENT_DATE AND webauthn_uv_verified = TRUE)::text AS uv_verified_today`
      ),
      // Never return public_key, raw credential material, or any biometric data
      query(
        `SELECT wc.id, wc.label, wc.device_type, wc.backed_up, wc.created_at, wc.last_used_at,
                wc.revoked_at, wc.revocation_reason, wc.consent_accepted_at,
                u.full_name AS student_name, u.email AS student_email,
                s.admission_number, c.name AS class_name, sec.name AS section_name
         FROM webauthn_credentials wc
         JOIN users u ON u.id = wc.user_id
         LEFT JOIN students s ON s.user_id = u.id
         LEFT JOIN classes c ON c.id = s.class_id
         LEFT JOIN sections sec ON sec.id = s.section_id
         ORDER BY wc.revoked_at IS NOT NULL ASC, wc.created_at DESC
         LIMIT 100`
      ),
      query(
        `SELECT r.id, r.reason_type, r.note, r.status, r.review_note, r.expires_at, r.reviewed_at, r.created_at,
                u.full_name AS student_name, u.email AS student_email,
                s.admission_number, c.name AS class_name, sec.name AS section_name,
                rev.full_name AS reviewer_name
         FROM verification_recovery_requests r
         JOIN students s ON s.id = r.student_id
         JOIN users u ON u.id = r.user_id
         JOIN classes c ON c.id = s.class_id
         JOIN sections sec ON sec.id = s.section_id
         LEFT JOIN users rev ON rev.id = r.reviewed_by
         ORDER BY (r.status = 'PENDING') DESC, r.created_at DESC
         LIMIT 60`
      ),
      query(
        `SELECT al.id, al.action, al.status, al.ip_address, al.metadata, al.created_at,
                u.full_name AS actor_name, u.role AS actor_role
         FROM audit_logs al
         LEFT JOIN users u ON u.id = al.actor_user_id
         WHERE al.action LIKE 'WEBAUTHN_%'
         ORDER BY al.created_at DESC
         LIMIT 40`
      ),
    ]);

    const s = settingsRes.rows[0];
    const st = statsRes.rows[0];

    return NextResponse.json({
      ok: true,
      globalPolicy: {
        webauthnEnabled: s?.webauthn_enabled ?? false,
        requireUserVerification: s?.webauthn_require_uv ?? true,
        enrollmentMode: s?.webauthn_enrollment_mode ?? 'OPTIONAL',
        allowRecovery: s?.webauthn_allow_recovery ?? true,
        requireConsent: s?.webauthn_require_consent ?? true,
      },
      classPolicies: classesRes.rows,
      stats: {
        totalStudents: Number(st?.total_students ?? 0),
        enrolledStudents: Number(st?.enrolled_students ?? 0),
        activeCredentials: Number(st?.active_credentials ?? 0),
        revokedCredentials: Number(st?.revoked_credentials ?? 0),
        pendingRecoveries: Number(st?.pending_recoveries ?? 0),
        approvedRecoveries: Number(st?.approved_recoveries ?? 0),
        failures24h: Number(st?.failures_24h ?? 0),
        uvVerifiedToday: Number(st?.uv_verified_today ?? 0),
      },
      credentials: credentialsRes.rows,
      recoveryRequests: recoveryRes.rows,
      events: eventsRes.rows,
    });
  } catch (err) {
    return handleApiError(err, 'admin.student_verification_get');
  }
}

export async function POST(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
    if (!guard.ok) return guard.response;

    const parsed = await parseJsonBody(req, 16 * 1024);
    if (!parsed.ok) return parsed.response;

    const valid = adminActionSchema.safeParse(parsed.data);
    if (!valid.success) {
      return NextResponse.json(
        { ok: false, error: valid.error.issues[0]?.message ?? 'Invalid request payload' },
        { status: 400 }
      );
    }

    const clientIp = resolveTrustedClientIp(req);
    const data = valid.data;

    if (data.action === 'update_global_policy') {
      await withTransaction(async (client) => {
        await client.query(
          `UPDATE school_settings
           SET webauthn_enabled = $1,
               webauthn_require_uv = $2,
               webauthn_enrollment_mode = $3,
               webauthn_allow_recovery = $4,
               webauthn_require_consent = $5,
               updated_at = NOW()
           WHERE id = 1`,
          [
            data.webauthnEnabled,
            data.requireUserVerification,
            data.enrollmentMode,
            data.allowRecovery,
            data.requireConsent,
          ]
        );
        await recordAuditInTx(client, {
          actorUserId: guard.user.id,
          actorRole: guard.user.role,
          action: 'WEBAUTHN_POLICY_UPDATED',
          targetType: 'school_settings',
          targetId: '1',
          status: 'SUCCESS',
          ipAddress: clientIp,
          metadata: {
            scope: 'GLOBAL',
            webauthnEnabled: data.webauthnEnabled,
            requireUserVerification: data.requireUserVerification,
            enrollmentMode: data.enrollmentMode,
            allowRecovery: data.allowRecovery,
            requireConsent: data.requireConsent,
          },
        });
      });
      return NextResponse.json({ ok: true, message: 'Global student verification policy updated.' });
    }

    if (data.action === 'update_class_policy') {
      const clearOverride =
        data.webauthnEnabled === null &&
        data.requireUv === null &&
        data.enrollmentMode === null &&
        data.allowRecovery === null;

      await withTransaction(async (client) => {
        if (clearOverride) {
          await client.query('DELETE FROM webauthn_class_policies WHERE class_id = $1', [data.classId]);
        } else {
          await client.query(
            `INSERT INTO webauthn_class_policies
              (class_id, webauthn_enabled, require_uv, enrollment_mode, allow_recovery, updated_by, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, NOW())
             ON CONFLICT (class_id) DO UPDATE SET
               webauthn_enabled = EXCLUDED.webauthn_enabled,
               require_uv = EXCLUDED.require_uv,
               enrollment_mode = EXCLUDED.enrollment_mode,
               allow_recovery = EXCLUDED.allow_recovery,
               updated_by = EXCLUDED.updated_by,
               updated_at = NOW()`,
            [
              data.classId,
              data.webauthnEnabled,
              data.requireUv,
              data.enrollmentMode,
              data.allowRecovery,
              guard.user.id,
            ]
          );
        }

        await recordAuditInTx(client, {
          actorUserId: guard.user.id,
          actorRole: guard.user.role,
          action: 'WEBAUTHN_CLASS_POLICY_UPDATED',
          targetType: 'class',
          targetId: data.classId,
          status: 'SUCCESS',
          ipAddress: clientIp,
          metadata: {
            cleared: clearOverride,
            webauthnEnabled: data.webauthnEnabled,
            requireUv: data.requireUv,
            enrollmentMode: data.enrollmentMode,
            allowRecovery: data.allowRecovery,
          },
        });
      });
      return NextResponse.json({ ok: true, message: clearOverride ? 'Class reset to global policy.' : 'Class policy override saved.' });
    }

    if (data.action === 'revoke_credential') {
      const revoked = await withTransaction(async (client) => {
        const res = await client.query<{ id: string; user_id: string; label: string }>(
          `UPDATE webauthn_credentials
           SET revoked_at = NOW(),
               revoked_by = $1,
               revocation_reason = $2
           WHERE id = $3 AND revoked_at IS NULL
           RETURNING id, user_id, label`,
          [guard.user.id, data.reason, data.credentialId]
        );
        const row = res.rows[0];
        if (!row) return null;

        await recordAuditInTx(client, {
          actorUserId: guard.user.id,
          actorRole: guard.user.role,
          action: 'WEBAUTHN_CREDENTIAL_REVOKED',
          targetType: 'webauthn_credential',
          targetId: row.id,
          status: 'SUCCESS',
          ipAddress: clientIp,
          metadata: { targetUserId: row.user_id, label: row.label, reason: data.reason },
        });
        return row;
      });
      if (!revoked) {
        return NextResponse.json({ ok: false, error: 'Active credential not found' }, { status: 404 });
      }
      return NextResponse.json({ ok: true, message: 'Credential revoked successfully.' });
    }

    if (data.action === 'review_recovery') {
      const expiresAt =
        data.decision === 'APPROVED' && data.expiresInDays
          ? new Date(Date.now() + data.expiresInDays * 86_400_000).toISOString()
          : null;

      const updated = await withTransaction(async (client) => {
        const res = await client.query<{ id: string; student_id: string; reason_type: string }>(
          `UPDATE verification_recovery_requests
           SET status = $1,
               reviewed_by = $2,
               review_note = $3,
               expires_at = $4,
               reviewed_at = NOW()
           WHERE id = $5
           RETURNING id, student_id, reason_type`,
          [data.decision, guard.user.id, data.reviewNote ?? null, expiresAt, data.requestId]
        );
        const row = res.rows[0];
        if (!row) return null;

        await recordAuditInTx(client, {
          actorUserId: guard.user.id,
          actorRole: guard.user.role,
          action: 'WEBAUTHN_RECOVERY_REVIEWED',
          targetType: 'verification_recovery_request',
          targetId: row.id,
          status: 'SUCCESS',
          ipAddress: clientIp,
          metadata: {
            studentId: row.student_id,
            decision: data.decision,
            expiresAt,
            reasonType: row.reason_type,
          },
        });
        return row;
      });
      if (!updated) {
        return NextResponse.json({ ok: false, error: 'Recovery request not found' }, { status: 404 });
      }
      return NextResponse.json({ ok: true, message: `Recovery request ${data.decision.toLowerCase()}.` });
    }

    return NextResponse.json({ ok: false, error: 'Unsupported action' }, { status: 400 });
  } catch (err) {
    return handleApiError(err, 'admin.student_verification_post');
  }
}
