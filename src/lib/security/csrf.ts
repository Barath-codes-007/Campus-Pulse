import { NextRequest } from 'next/server';
import { env } from '../env';
import { hashToken, safeEqual } from './crypto';

export function verifyOrigin(req: NextRequest): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const origin = req.headers.get('origin');
  const referer = req.headers.get('referer');

  // Allow non-browser API clients only when authenticated via Bearer secret (e.g. cron job)
  if (!origin && !referer) {
    return !env.isProd || Boolean(req.headers.get('authorization'));
  }

  const allowed = new Set(env.allowedOrigins.map((o) => o.toLowerCase()));
  const host = req.headers.get('host');
  if (host) {
    allowed.add(`http://${host.toLowerCase()}`);
    allowed.add(`https://${host.toLowerCase()}`);
  }

  if (origin) {
    return allowed.has(origin.toLowerCase());
  }

  if (referer) {
    try {
      const refOrigin = new URL(referer).origin.toLowerCase();
      return allowed.has(refOrigin);
    } catch {
      return false;
    }
  }

  return false;
}

export function verifyCsrfToken(req: NextRequest, expectedCsrfTokenHash: string): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  const headerToken = req.headers.get('x-csrf-token');
  if (!headerToken) return false;
  const presentedHash = hashToken(headerToken, env.sessionSecret);
  return safeEqual(presentedHash, expectedCsrfTokenHash);
}
