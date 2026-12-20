import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';
import { processBiometricProviderCallback } from '@/lib/biometrics/service';

export const dynamic = 'force-dynamic';

const callbackSchema = z.object({
  payload: z.object({
    transactionId: z.string().min(8).max(128),
    providerId: z.string().min(2).max(128),
    method: z.enum(['FACE', 'FINGERPRINT']),
    studentId: z.string().uuid(),
    nonce: z.string().min(12).max(128),
    verified: z.boolean(),
    providerResponseRef: z.string().min(2).max(160),
    confidenceBand: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
    livenessPassed: z.boolean().optional(),
    issuedAt: z.number().int().positive(),
    expiresAt: z.number().int().positive(),
    failureReason: z.string().max(300).optional(),
  }),
  signature: z.string().regex(/^[a-f0-9]{64}$/i),
});

/**
 * Signed callback endpoint strictly for approved external face verification
 * APIs or certified campus hardware fingerprint bridges.
 * Requires valid HMAC-SHA256 signature matching the provider secret.
 */
export async function POST(req: NextRequest) {
  try {
    const parsed = await parseJsonBody(req, 32 * 1024);
    if (!parsed.ok) return parsed.response;
    const body = callbackSchema.parse(parsed.data);
    const sourceIp = resolveTrustedClientIp(req);

    const result = await processBiometricProviderCallback({
      payload: body.payload,
      signatureHex: body.signature,
      sourceIp,
    });

    return NextResponse.json(result, { status: result.httpStatus });
  } catch (err) {
    return handleApiError(err, 'student.biometrics_callback');
  }
}
