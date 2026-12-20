import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { handleApiError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';
import {
  adminEnrolStudentBiometric,
  adminRevokeStudentBiometric,
  listStudentBiometricRecords,
} from '@/lib/biometrics/service';

export const dynamic = 'force-dynamic';

const enrolSchema = z.object({
  studentId: z.string().uuid(),
  method: z.enum(['FACE', 'FINGERPRINT']),
  providerReference: z.string().trim().min(6).max(256),
  identityVerifiedMethod: z.string().trim().min(3).max(120),
  consentConfirmed: z.boolean(),
  reason: z.string().trim().min(3).max(300),
});

const revokeSchema = z.object({
  studentId: z.string().uuid(),
  method: z.enum(['FACE', 'FINGERPRINT']),
  reason: z.string().trim().min(3).max(300),
});

/**
 * Strictly Admin-only enrolment management endpoint.
 * Students and teachers receive HTTP 403 Forbidden.
 */
export async function GET(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
    if (!guard.ok) return guard.response;
    const search = req.nextUrl.searchParams.get('search') ?? '';
    const records = await listStudentBiometricRecords(search);
    return NextResponse.json({ ok: true, records });
  } catch (err) {
    return handleApiError(err, 'admin.biometrics_enrollments_get');
  }
}

export async function POST(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
    if (!guard.ok) return guard.response;

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const body = enrolSchema.parse(parsed.data);

    const res = await adminEnrolStudentBiometric({
      ...body,
      actorUserId: guard.user.id,
      actorRole: guard.user.role,
      ipAddress: resolveTrustedClientIp(req),
    });
    return NextResponse.json(res, { status: res.httpStatus });
  } catch (err) {
    return handleApiError(err, 'admin.biometrics_enrollments_post');
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
    if (!guard.ok) return guard.response;

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const body = revokeSchema.parse(parsed.data);

    const res = await adminRevokeStudentBiometric({
      ...body,
      actorUserId: guard.user.id,
      actorRole: guard.user.role,
      ipAddress: resolveTrustedClientIp(req),
    });
    return NextResponse.json(res, { status: res.httpStatus });
  } catch (err) {
    return handleApiError(err, 'admin.biometrics_enrollments_delete');
  }
}
