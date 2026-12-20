import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';
import {
  adminEnrolStudentBiometric,
  adminRevokeStudentBiometric,
  getAdminBiometricsOverview,
  reviewBiometricException,
  updateBiometricPolicy,
} from '@/lib/biometrics/service';

export const dynamic = 'force-dynamic';

const policyPatchSchema = z.object({
  faceVerificationEnabled: z.boolean().optional(),
  fingerprintVerificationEnabled: z.boolean().optional(),
  requireBiometricForAttendance: z.boolean().optional(),
  requireExplicitConsent: z.boolean().optional(),
  allowAlternativeVerification: z.boolean().optional(),
  requireAdminEnrolment: z.boolean().optional(),
  sessionTtlSeconds: z.number().int().min(30).max(600).optional(),
  retentionDays: z.number().int().min(30).max(1825).optional(),
  reason: z.string().trim().min(3).max(300).optional(),
});

const adminPostSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('enrol_student'),
    studentId: z.string().uuid(),
    method: z.enum(['FACE', 'FINGERPRINT']),
    providerReference: z.string().trim().min(6).max(256),
    identityVerifiedMethod: z.string().trim().min(3).max(120),
    consentConfirmed: z.boolean(),
    reason: z.string().trim().min(3).max(300),
  }),
  z.object({
    action: z.literal('revoke_enrolment'),
    studentId: z.string().uuid(),
    method: z.enum(['FACE', 'FINGERPRINT']),
    reason: z.string().trim().min(3).max(300),
  }),
  z.object({
    action: z.literal('review_exception'),
    exceptionId: z.string().uuid(),
    decision: z.enum(['APPROVED', 'REJECTED', 'REVOKED']),
    reviewNote: z.string().trim().min(3).max(400),
    validDays: z.number().int().min(1).max(365).nullable().optional(),
  }),
  // Backwards-compatible exception decision shape
  z.object({
    action: z.undefined().optional(),
    exceptionId: z.string().uuid(),
    decision: z.enum(['APPROVED', 'REJECTED', 'REVOKED']),
    reviewNote: z.string().trim().min(3).max(400),
    validDays: z.number().int().min(1).max(365).nullable().optional(),
  }),
]);

export async function GET(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
    if (!guard.ok) return guard.response;

    const statusFilter = req.nextUrl.searchParams.get('exceptionStatus') ?? undefined;
    const search = req.nextUrl.searchParams.get('search') ?? '';
    const liveProbe = req.nextUrl.searchParams.get('probe') !== '0';

    const overview = await getAdminBiometricsOverview({
      search,
      exceptionStatus: statusFilter,
      liveProbe,
    });

    return NextResponse.json({
      ok: true,
      ...overview,
    });
  } catch (err) {
    return handleApiError(err, 'admin.biometrics_get');
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
    if (!guard.ok) return guard.response;

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const { reason, ...patch } = policyPatchSchema.parse(parsed.data);
    const ip = resolveTrustedClientIp(req);

    const res = await updateBiometricPolicy({
      actorUserId: guard.user.id,
      actorRole: guard.user.role,
      ipAddress: ip,
      reason: reason ?? 'Policy updated via Biometric Management console',
      patch,
    });
    if (!res.ok) {
      return jsonError(res.message ?? 'Could not update policy', 409, res.code);
    }
    return NextResponse.json({ ok: true, policy: res.policy });
  } catch (err) {
    return handleApiError(err, 'admin.biometrics_patch');
  }
}

export async function POST(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
    if (!guard.ok) return guard.response;

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const raw = parsed.data as Record<string, unknown>;
    const normalized = raw.action ? raw : { ...raw, action: 'review_exception' };
    const body = adminPostSchema.parse(normalized);
    const ip = resolveTrustedClientIp(req);

    if (body.action === 'enrol_student') {
      const res = await adminEnrolStudentBiometric({
        studentId: body.studentId,
        method: body.method,
        providerReference: body.providerReference,
        identityVerifiedMethod: body.identityVerifiedMethod,
        consentConfirmed: body.consentConfirmed,
        reason: body.reason,
        actorUserId: guard.user.id,
        actorRole: guard.user.role,
        ipAddress: ip,
      });
      return NextResponse.json(res, { status: res.httpStatus });
    }

    if (body.action === 'revoke_enrolment') {
      const res = await adminRevokeStudentBiometric({
        studentId: body.studentId,
        method: body.method,
        reason: body.reason,
        actorUserId: guard.user.id,
        actorRole: guard.user.role,
        ipAddress: ip,
      });
      return NextResponse.json(res, { status: res.httpStatus });
    }

    const res = await reviewBiometricException({
      exceptionId: body.exceptionId,
      decision: body.decision,
      reviewNote: body.reviewNote,
      validDays: body.validDays,
      reviewerUserId: guard.user.id,
      reviewerRole: guard.user.role,
      ipAddress: ip,
    });
    if (!res.ok) {
      return jsonError(res.error ?? 'Could not update exception', 404);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, 'admin.biometrics_post');
  }
}
