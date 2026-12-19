import type { NextRequest } from 'next/server';
import { env } from '../env';

export interface RpConfig {
  rpName: string;
  rpID: string;
  expectedOrigin: string;
  allowedOrigins: string[];
}

export function resolveRpConfig(req?: NextRequest): RpConfig {
  const configuredOrigin = env.appUrl.replace(/\/+$/, '');
  const allowedSet = new Set(env.allowedOrigins.map((o) => o.replace(/\/+$/, '').toLowerCase()));
  allowedSet.add(configuredOrigin.toLowerCase());

  let chosenOrigin = configuredOrigin;
  if (req) {
    const reqOrigin = req.headers.get('origin')?.replace(/\/+$/, '');
    const host = req.headers.get('host');
    if (host) {
      allowedSet.add(`http://${host.toLowerCase()}`);
      allowedSet.add(`https://${host.toLowerCase()}`);
    }
    if (reqOrigin && allowedSet.has(reqOrigin.toLowerCase())) {
      chosenOrigin = reqOrigin;
    } else if (host) {
      const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || (env.isProd ? 'https' : 'http');
      const derived = `${proto}://${host}`;
      if (allowedSet.has(derived.toLowerCase())) {
        chosenOrigin = derived;
      }
    }
  }

  let rpID = 'localhost';
  try {
    rpID = new URL(chosenOrigin).hostname;
  } catch {
    rpID = 'localhost';
  }

  return {
    rpName: 'CampusPulse School Attendance',
    rpID,
    expectedOrigin: chosenOrigin,
    allowedOrigins: Array.from(allowedSet),
  };
}

export const REGISTRATION_CHALLENGE_TTL_MS = 5 * 60_000; // 5 minutes
export const AUTH_CHALLENGE_TTL_MS = 2 * 60_000; // 2 minutes (short-lived for morning check-in)
export const MAX_CREDENTIALS_PER_STUDENT = 10;
