import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { logger } from './logger';

export function jsonError(message: string, status = 400, code?: string) {
  return NextResponse.json(
    { ok: false, error: message, ...(code ? { code } : {}) },
    { status }
  );
}

export async function parseJsonBody<T>(
  req: NextRequest,
  maxBytes = 256 * 1024
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  const contentLength = Number(req.headers.get('content-length') ?? '0');
  if (contentLength > maxBytes) {
    return {
      ok: false,
      response: jsonError('Request payload exceeds maximum allowed size', 413, 'PAYLOAD_TOO_LARGE'),
    };
  }
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
      return {
        ok: false,
        response: jsonError('Request payload exceeds maximum allowed size', 413, 'PAYLOAD_TOO_LARGE'),
      };
    }
    const data = raw ? (JSON.parse(raw) as T) : ({} as T);
    return { ok: true, data };
  } catch {
    return { ok: false, response: jsonError('Malformed JSON body', 400, 'INVALID_JSON') };
  }
}

export function handleApiError(err: unknown, contextEvent: string): NextResponse {
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return jsonError(
      first ? `${first.path.join('.') || 'input'}: ${first.message}` : 'Validation failed',
      400,
      'VALIDATION_ERROR'
    );
  }
  logger.error(contextEvent, 'Unhandled API error', {
    error: err instanceof Error ? err.message : String(err),
  });
  return jsonError('An internal server error occurred.', 500, 'INTERNAL_ERROR');
}
