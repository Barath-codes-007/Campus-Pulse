import { NextRequest, NextResponse } from 'next/server';
import { CSRF_COOKIE_NAME, requireApiAuth } from '@/lib/auth';
import { query } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const guard = await requireApiAuth(req);
  if (!guard.ok) return guard.response;

  const unreadRes = await query<{ cnt: string }>(
    'SELECT COUNT(*)::text AS cnt FROM notifications WHERE user_id = $1 AND is_read = FALSE',
    [guard.user.id]
  );

  return NextResponse.json({
    ok: true,
    user: {
      id: guard.user.id,
      email: guard.user.email,
      fullName: guard.user.fullName,
      role: guard.user.role,
      mfaEnabled: guard.user.mfaEnabled,
    },
    unreadNotifications: Number(unreadRes.rows[0]?.cnt ?? 0),
    csrfTokenPresent: Boolean(req.cookies.get(CSRF_COOKIE_NAME)?.value),
  });
}
