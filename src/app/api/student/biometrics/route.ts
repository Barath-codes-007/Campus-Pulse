import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { query } from '@/lib/db';
import { handleApiError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';
import {
  createBiometricVerificationSession,
  getStudentBiometricStatus,
  recordStudentConsent,
  requestBiometricException,
} from '@/lib/biometrics/service';

export const dynamic = 'force-dynamic';

const actionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('set_consent'),
    method: z.enum(['FACE', 'FINGERPRINT']),
    consented: z.boolean(),
  }),
  z.object({
    action: z.literal('start_session'),
    method: z.enum(['FACE', 'FINGERPRINT']),
  }),
  z.object({
    action: z.literal('request_exception'),
    reasonType: z.enum([
      'HARDWARE_UNAVAILABLE',
      'ACCESSIBILITY_OR_MEDICAL',
      'CONSENT_DECLINED',
      'PROVIDER_OUTAGE',
    ]),
    note: z.string().trim().min(8).max(500),
  }),
]);

async function getStudentId(userId: string): Promise<string | null> {
  const res = await query<{ id: string }>('SELECT id FROM students WHERE user_id = $1', [userId]);
  return res.rows[0]?.id ?? null;
}

export async function GET(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['STUDENT']);
    if (!guard.ok) return guard.response;

    const studentId = await getStudentId(guard.user.id);
    if (!studentId) {
      return NextResponse.json({ ok: false, error: 'Student profile not found.' }, { status: 404 });
    }

    const status = await getStudentBiometricStatus(studentId);
    return NextResponse.json({ ok: true, ...status });
  } catch (err) {
    return handleApiError(err, 'student.biometrics_get');
  }
}

export async function POST(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['STUDENT']);
    if (!guard.ok) return guard.response;

    const studentId = await getStudentId(guard.user.id);
    if (!studentId) {
      return NextResponse.json({ ok: false, error: 'Student profile not found.' }, { status: 404 });
    }

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const body = actionSchema.parse(parsed.data);
    const clientIp = resolveTrustedClientIp(req);

    if (body.action === 'set_consent') {
      const consent = await recordStudentConsent({
        studentId,
        userId: guard.user.id,
        method: body.method,
        consented: body.consented,
        ipAddress: clientIp,
      });
      return NextResponse.json({ ok: true, consent });
    }

    if (body.action === 'start_session') {
      const result = await createBiometricVerificationSession({
        studentId,
        userId: guard.user.id,
        method: body.method,
        clientIp,
      });
      return NextResponse.json(result, { status: result.httpStatus });
    }

    const exception = await requestBiometricException({
      studentId,
      userId: guard.user.id,
      reasonType: body.reasonType,
      note: body.note,
      ipAddress: clientIp,
    });
    return NextResponse.json({ ok: true, exception }, { status: 201 });
  } catch (err) {
    return handleApiError(err, 'student.biometrics_post');
  }
}
