import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { markStudentAttendance } from '@/lib/attendance/service';
import { handleApiError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';
import { checkRateLimit } from '@/lib/security/rate-limit';

export async function POST(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['STUDENT']);
    if (!guard.ok) return guard.response;

    const rl = checkRateLimit(`mark:${guard.user.id}`, 20, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, code: 'RATE_LIMITED', message: 'Too many requests. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const parsed = await parseJsonBody<{
      idempotencyKey?: string;
      biometricTransactionId?: string;
      faceTransactionId?: string;
      fingerprintTransactionId?: string;
    }>(req, 32 * 1024);
    if (!parsed.ok) return parsed.response;

    const idempotencyKey =
      req.headers.get('idempotency-key')?.slice(0, 128) ??
      (typeof parsed.data.idempotencyKey === 'string'
        ? parsed.data.idempotencyKey.slice(0, 128)
        : null);

    // Client IP is resolved strictly server-side; any IP in body is ignored
    const clientIp = resolveTrustedClientIp(req);
    const gatewayToken = req.headers.get('x-school-gateway-attestation');
    const cleanId = (val: unknown) =>
      typeof val === 'string' && val.trim().length > 0 ? val.trim().slice(0, 128) : null;

    const result = await markStudentAttendance({
      userId: guard.user.id,
      clientIp,
      gatewayToken,
      idempotencyKey,
      biometricTransactionId: cleanId(parsed.data.biometricTransactionId),
      faceTransactionId: cleanId(parsed.data.faceTransactionId),
      fingerprintTransactionId: cleanId(parsed.data.fingerprintTransactionId),
    });

    return NextResponse.json(result.body, { status: result.httpStatus });
  } catch (err) {
    return handleApiError(err, 'student.mark_attendance');
  }
}
