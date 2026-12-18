import { PGlite } from '@electric-sql/pglite';
import { NextRequest } from 'next/server';
import { resetDbForTests, setTestDatabase } from '@/lib/db';
import { seedDatabase } from '@/lib/seed-data';
import { clearRateLimitsForTest } from '@/lib/security/rate-limit';

export async function setupFreshTestDb() {
  await resetDbForTests();
  clearRateLimitsForTest();
  const pg = new PGlite();
  await pg.waitReady;
  await setTestDatabase(pg);
  await seedDatabase();
  return pg;
}

export function makeRequest(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
    cookies?: Record<string, string>;
  } = {}
): NextRequest {
  const headers = new Headers(options.headers);
  headers.set('host', 'localhost:3000');
  if (options.method && options.method !== 'GET') {
    headers.set('origin', 'http://localhost:3000');
  }
  if (options.body !== undefined && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
  if (options.cookies && Object.keys(options.cookies).length > 0) {
    headers.set(
      'cookie',
      Object.entries(options.cookies)
        .map(([k, v]) => `${k}=${v}`)
        .join('; ')
    );
  }

  return new NextRequest(url, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

export function extractCookies(res: Response): Record<string, string> {
  const map: Record<string, string> = {};
  const setCookies = res.headers.getSetCookie?.() ?? [];
  for (const raw of setCookies) {
    const pair = raw.split(';')[0];
    if (!pair) continue;
    const eq = pair.indexOf('=');
    if (eq > 0) {
      map[pair.slice(0, eq)] = decodeURIComponent(pair.slice(eq + 1));
    }
  }
  return map;
}
