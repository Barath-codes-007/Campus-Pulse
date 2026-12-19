import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { query } from '@/lib/db';
import { handleApiError } from '@/lib/http';
import { resolveTrustedClientIp, verifyAuthorizedNetwork } from '@/lib/network/ip-verifier';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { resolveRpConfig } from '@/lib/webauthn/config';
import { beginAttendanceAssertionChallenge } from '@/lib/webauthn/service';

/**
 * Generates a short-lived WebAuthn authentication challenge ONLY after
 * server-side school network & gateway attestation checks pass.
 */
export async function POST(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['STUDENT']);
    if (!guard.ok) return guard.response;

    const rl = checkRateLimit(`webauthn-auth:${guard.user.id}`, 25, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, code: 'RATE_LIMITED', message: 'Too many verification attempts. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    // 1. Existing school IP / gateway attestation check runs FIRST
    const clientIp = resolveTrustedClientIp(req);
    const gatewayToken = req.headers.get('x-school-gateway-attestation');
    const networkCheck = await verifyAuthorizedNetwork({ clientIp, gatewayToken });

    if (!networkCheck.authorized) {
      return NextResponse.json(
        {
          ok: false,
          code: 'UNAUTHORIZED_NETWORK',
          message: networkCheck.reason,
        },
        { status: 403 }
      );
    }

    const studentRes = await query<{ id: string; class_id: string }>(
      'SELECT id, class_id FROM students WHERE user_id = $1',
      [guard.user.id]
    );
    const student = studentRes.rows[0];
    if (!student) {
      return NextResponse.json({ ok: false, error: 'Student profile not found' }, { status: 404 });
    }

    const rp = resolveRpConfig(req);
    const result = await beginAttendanceAssertionChallenge({
      userId: guard.user.id,
      studentId: student.id,
      classId: student.class_id,
      rp,
      clientIp: networkCheck.clientIp,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          code: result.code,
          message: result.message,
          recoveryApproved: result.recoveryApproved,
          policy: result.policy,
        },
        { status: result.status }
      );
    }

    return NextResponse.json({
      ok: true,
      options: result.options,
      policy: result.policy,
      expiresAt: result.expiresAt,
    });
  } catch (err) {
    return handleApiError(err, 'student.webauthn_authenticate');
  }
}
