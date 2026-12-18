import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { processAutomaticAttendance } from '@/lib/attendance/service';
import { env } from '@/lib/env';
import { handleApiError, parseJsonBody } from '@/lib/http';
import { safeEqual } from '@/lib/security/crypto';

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization');
    const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const isCronAuth = Boolean(bearer && safeEqual(bearer, env.cronSecret));

    let actorUserId: string | null = null;
    if (!isCronAuth) {
      const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
      if (!guard.ok) return guard.response;
      actorUserId = guard.user.id;
    }

    const parsed = await parseJsonBody<{ targetDate?: string; forceAfterClose?: boolean }>(req);
    const body = parsed.ok ? parsed.data : {};

    const result = await processAutomaticAttendance({
      targetDate: body.targetDate,
      forceAfterClose: Boolean(body.forceAfterClose),
      actorUserId,
    });

    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return handleApiError(err, 'jobs.process_attendance');
  }
}
