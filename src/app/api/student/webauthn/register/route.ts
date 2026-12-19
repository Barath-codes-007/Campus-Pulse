import { NextRequest, NextResponse } from 'next/server';
import type { RegistrationResponseJSON } from '@simplewebauthn/server';
import { requireApiAuth } from '@/lib/auth';
import { query } from '@/lib/db';
import { handleApiError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { resolveRpConfig } from '@/lib/webauthn/config';
import {
  beginStudentPasskeyRegistration,
  completeStudentPasskeyRegistration,
} from '@/lib/webauthn/service';

export async function POST(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['STUDENT']);
    if (!guard.ok) return guard.response;

    const rl = checkRateLimit(`webauthn-reg:${guard.user.id}`, 15, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, code: 'RATE_LIMITED', message: 'Too many enrollment attempts. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const parsed = await parseJsonBody<{
      action?: 'options' | 'verify';
      label?: string;
      consentAccepted?: boolean;
      response?: RegistrationResponseJSON;
    }>(req, 64 * 1024);
    if (!parsed.ok) return parsed.response;

    const studentRes = await query<{ id: string; class_id: string }>(
      'SELECT id, class_id FROM students WHERE user_id = $1',
      [guard.user.id]
    );
    const student = studentRes.rows[0];
    if (!student) {
      return NextResponse.json({ ok: false, error: 'Student profile not found' }, { status: 404 });
    }

    const rp = resolveRpConfig(req);
    const clientIp = resolveTrustedClientIp(req);

    if (parsed.data.action === 'options') {
      const result = await beginStudentPasskeyRegistration({
        userId: guard.user.id,
        email: guard.user.email,
        fullName: guard.user.fullName,
        classId: student.class_id,
        rp,
        clientIp,
      });
      if (!result.ok) {
        return NextResponse.json(
          { ok: false, code: result.code, message: result.message },
          { status: result.status }
        );
      }
      return NextResponse.json({
        ok: true,
        options: result.options,
        policy: result.policy,
        expiresAt: result.expiresAt,
      });
    }

    if (parsed.data.action === 'verify') {
      if (!parsed.data.response || typeof parsed.data.response !== 'object') {
        return NextResponse.json(
          { ok: false, code: 'MISSING_RESPONSE', message: 'Missing WebAuthn registration response.' },
          { status: 400 }
        );
      }
      const result = await completeStudentPasskeyRegistration({
        userId: guard.user.id,
        classId: student.class_id,
        response: parsed.data.response,
        label: typeof parsed.data.label === 'string' ? parsed.data.label : 'Platform Authenticator',
        consentAccepted: Boolean(parsed.data.consentAccepted),
        rp,
        clientIp,
      });
      if (!result.ok) {
        return NextResponse.json(
          { ok: false, code: result.code, message: result.message },
          { status: result.status }
        );
      }
      return NextResponse.json(
        {
          ok: true,
          message: 'Device authenticator enrolled successfully. Zero raw biometric data was collected.',
          credential: result.credential,
        },
        { status: 201 }
      );
    }

    return NextResponse.json(
      { ok: false, error: 'Invalid action. Expected "options" or "verify".' },
      { status: 400 }
    );
  } catch (err) {
    return handleApiError(err, 'student.webauthn_register');
  }
}
