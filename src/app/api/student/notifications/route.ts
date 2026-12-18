import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { query } from '@/lib/db';
import { handleApiError } from '@/lib/http';

export async function PATCH(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req);
    if (!guard.ok) return guard.response;

    await query('UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND is_read = FALSE', [
      guard.user.id,
    ]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, 'notifications.mark_read');
  }
}
