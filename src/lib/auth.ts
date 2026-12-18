import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { query, withTransaction } from './db';
import { env } from './env';
import { generateRandomToken, hashToken } from './security/crypto';
import { verifyCsrfToken, verifyOrigin } from './security/csrf';

export type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'TEACHER' | 'STUDENT';

export const SESSION_COOKIE_NAME = 'cp_session';
export const CSRF_COOKIE_NAME = 'cp_csrf';

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  mfaEnabled: boolean;
  sessionId: string;
  mfaVerified: boolean;
  csrfTokenHash: string;
}

export async function createSession(params: {
  userId: string;
  role: UserRole;
  ipAddress: string;
  userAgent: string;
  mfaVerified: boolean;
}): Promise<{ sessionToken: string; csrfToken: string; expiresAt: Date; sessionId: string }> {
  const sessionToken = generateRandomToken(32);
  const csrfToken = generateRandomToken(24);
  const tokenHash = hashToken(sessionToken, env.sessionSecret);
  const csrfTokenHash = hashToken(csrfToken, env.sessionSecret);

  const ttlMinutes =
    params.role === 'STUDENT' ? env.sessionTtlMinutes : env.adminSessionTtlMinutes;
  const expiresAt = new Date(Date.now() + ttlMinutes * 60_000);

  const res = await query<{ id: string }>(
    `INSERT INTO user_sessions
      (user_id, token_hash, csrf_token_hash, ip_address, user_agent, mfa_verified, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [
      params.userId,
      tokenHash,
      csrfTokenHash,
      params.ipAddress,
      params.userAgent.slice(0, 250),
      params.mfaVerified,
      expiresAt.toISOString(),
    ]
  );

  const sessionId = res.rows[0]?.id;
  if (!sessionId) throw new Error('Failed to create user session');

  return { sessionToken, csrfToken, expiresAt, sessionId };
}

export function attachSessionCookies(
  response: NextResponse,
  sessionToken: string,
  csrfToken: string,
  expiresAt: Date
): void {
  response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });
  // CSRF cookie is readable by client JS so it can echo in X-CSRF-Token header
  response.cookies.set(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    secure: env.cookieSecure,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });
}

export function clearSessionCookies(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  response.cookies.set(CSRF_COOKIE_NAME, '', {
    httpOnly: false,
    secure: env.cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function getSessionFromToken(sessionToken: string | undefined): Promise<SessionUser | null> {
  if (!sessionToken) return null;
  const tokenHash = hashToken(sessionToken, env.sessionSecret);

  const res = await query<{
    session_id: string;
    user_id: string;
    email: string;
    full_name: string;
    role: UserRole;
    is_active: boolean;
    mfa_enabled: boolean;
    mfa_verified: boolean;
    csrf_token_hash: string;
    expires_at: string | Date;
  }>(
    `SELECT s.id AS session_id, u.id AS user_id, u.email, u.full_name, u.role, u.is_active,
            u.mfa_enabled, s.mfa_verified, s.csrf_token_hash, s.expires_at
     FROM user_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1
       AND s.revoked_at IS NULL
       AND s.expires_at > NOW()`,
    [tokenHash]
  );

  const row = res.rows[0];
  if (!row || !row.is_active) return null;
  if (row.mfa_enabled && !row.mfa_verified) return null;

  return {
    id: row.user_id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    mfaEnabled: row.mfa_enabled,
    sessionId: row.session_id,
    mfaVerified: row.mfa_verified,
    csrfTokenHash: row.csrf_token_hash,
  };
}

export async function getServerSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getSessionFromToken(token);
}

export async function revokeSessionByToken(sessionToken: string | undefined): Promise<void> {
  if (!sessionToken) return;
  const tokenHash = hashToken(sessionToken, env.sessionSecret);
  await query('UPDATE user_sessions SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL', [
    tokenHash,
  ]);
}

export async function revokeAllUserSessions(userId: string): Promise<void> {
  await withTransaction(async (client) => {
    await client.query(
      'UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
      [userId]
    );
  });
}

export type AuthGuardResult =
  | { ok: true; user: SessionUser }
  | { ok: false; response: NextResponse };

export async function requireApiAuth(
  req: NextRequest,
  allowedRoles?: UserRole[]
): Promise<AuthGuardResult> {
  if (!verifyOrigin(req)) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Invalid request origin' }, { status: 403 }),
    };
  }

  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const user = await getSessionFromToken(token);
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }),
    };
  }

  if (!verifyCsrfToken(req, user.csrfTokenHash)) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Invalid or missing CSRF token' }, { status: 403 }),
    };
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 }),
    };
  }

  return { ok: true, user };
}
