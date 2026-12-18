import { NextRequest, NextResponse } from 'next/server';
import {
  clearSessionCookies,
  CSRF_COOKIE_NAME,
  requireApiAuth,
  revokeSessionByToken,
  SESSION_COOKIE_NAME,
} from '@/lib/auth';
import { recordAudit } from '@/lib/audit';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';

export async function POST(req: NextRequest) {
  const guard = await requireApiAuth(req);
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    await revokeSessionByToken(token);
  }
  if (guard.ok) {
    await recordAudit({
      actorUserId: guard.user.id,
      actorRole: guard.user.role,
      action: 'LOGOUT',
      status: 'SUCCESS',
      ipAddress: resolveTrustedClientIp(req),
    });
  }
  const res = NextResponse.json({ ok: true });
  clearSessionCookies(res);
  res.cookies.delete(CSRF_COOKIE_NAME);
  return res;
}
