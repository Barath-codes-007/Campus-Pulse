import crypto from 'node:crypto';
import type {
  BiometricMethod,
  BiometricProviderCallbackPayload,
  BiometricProviderDescriptor,
} from './types';

function readEnvTrimmed(key: string): string | null {
  const val = process.env[key]?.trim();
  return val && val.length > 0 ? val : null;
}

export interface ResolvedBiometricProvider extends BiometricProviderDescriptor {
  endpointUrl: string | null;
  signingSecret: string | null;
}

/**
 * Synchronous config-only resolver retained for HMAC callback verification
 * and fast unit-test compatibility. For actual admin UI availability, ALWAYS
 * use `inspectBiometricProvidersHealth()` which performs real connectivity
 * and hardware checks instead of trusting env var presence alone.
 */
export function resolveBiometricProvider(method: BiometricMethod): ResolvedBiometricProvider {
  const nowIso = new Date().toISOString();
  if (method === 'FACE') {
    const endpointUrl = readEnvTrimmed('BIOMETRIC_FACE_PROVIDER_URL');
    const signingSecret = readEnvTrimmed('BIOMETRIC_FACE_PROVIDER_SECRET');
    const providerId = readEnvTrimmed('BIOMETRIC_FACE_PROVIDER_ID') ?? 'external-face-provider';
    const configured = Boolean(endpointUrl && signingSecret && signingSecret.length >= 24);
    const missing: string[] = [];
    if (!endpointUrl) missing.push('BIOMETRIC_FACE_PROVIDER_URL');
    if (!signingSecret || signingSecret.length < 24) missing.push('BIOMETRIC_FACE_PROVIDER_SECRET (min 24 chars)');
    return {
      method: 'FACE',
      providerId,
      displayName: 'Signed External Face Verification Provider',
      adapterKind: providerId,
      availability: configured ? 'AVAILABLE' : 'UNAVAILABLE',
      state: configured ? 'READY' : 'NOT_CONFIGURED',
      connectivityVerified: false,
      hardwareRequirement: 'Approved external liveness & face-matching API (no raw images stored by CampusPulse)',
      endpointConfigured: Boolean(endpointUrl),
      signingSecretConfigured: Boolean(signingSecret && signingSecret.length >= 24),
      credentialsConfigured: configured,
      endpointUrl,
      signingSecret,
      statusMessage: configured
        ? 'External face verification provider credentials detected (verify live connectivity via health check).'
        : 'Face API: UNAVAILABLE — No configured face verification provider.',
      reason: configured ? null : 'No configured face verification provider.',
      checkedAt: nowIso,
      capabilities: {
        enrollment: configured,
        verification: configured,
        livenessDetection: configured,
        requiresHardware: true,
        sdkPackage: null,
        officialDocsUrl:
          'https://learn.microsoft.com/en-us/azure/ai-services/computer-vision/concept-face-liveness-detection',
        pricingSummary: 'Azure Face Liveness: $15 / 1,000; AWS Rekognition Liveness: ~$0.015 / check.',
        missingRequirements: missing,
      },
      hardware: {
        deviceType: 'CAMERA',
        availability: 'UNAVAILABLE',
        detectedDevices: [],
        reason: 'Use live health check or browser camera check to verify webcam availability.',
        checkedAt: nowIso,
        browserCheckRecommended: true,
      },
    };
  }

  const endpointUrl = readEnvTrimmed('BIOMETRIC_FINGERPRINT_PROVIDER_URL');
  const signingSecret = readEnvTrimmed('BIOMETRIC_FINGERPRINT_PROVIDER_SECRET');
  const providerId =
    readEnvTrimmed('BIOMETRIC_FINGERPRINT_PROVIDER_ID') ?? 'campus-fingerprint-terminal';
  const configured = Boolean(endpointUrl && signingSecret && signingSecret.length >= 24);
  const missing: string[] = [];
  if (!endpointUrl) missing.push('BIOMETRIC_FINGERPRINT_PROVIDER_URL');
  if (!signingSecret || signingSecret.length < 24)
    missing.push('BIOMETRIC_FINGERPRINT_PROVIDER_SECRET (min 24 chars)');

  return {
    method: 'FINGERPRINT',
    providerId,
    displayName: 'Authorized Campus Fingerprint Terminal Bridge',
    adapterKind: providerId,
    availability: configured ? 'AVAILABLE' : 'UNAVAILABLE',
    state: configured ? 'READY' : 'NOT_CONFIGURED',
    connectivityVerified: false,
    hardwareRequirement:
      'Certified hardware fingerprint kiosk/USB bridge emitting HMAC-signed attestations (browsers cannot access raw fingerprint templates)',
    endpointConfigured: Boolean(endpointUrl),
    signingSecretConfigured: Boolean(signingSecret && signingSecret.length >= 24),
    credentialsConfigured: configured,
    endpointUrl,
    signingSecret,
    statusMessage: configured
      ? 'Authorized fingerprint terminal bridge configured (verify live connectivity via health check).'
      : 'Fingerprint API: UNAVAILABLE — No compatible fingerprint scanner or provider integration detected.',
    reason: configured
      ? null
      : 'No compatible fingerprint scanner or provider integration detected.',
    checkedAt: nowIso,
    capabilities: {
      enrollment: configured,
      verification: configured,
      livenessDetection: false,
      requiresHardware: true,
      sdkPackage: '@digitalpersona/fingerprint',
      officialDocsUrl: 'https://hidglobal.github.io/digitalpersona-access-management-api/',
      pricingSummary: 'HID U.are.U 4500 (~$75–$130) or ZKTeco SLK20R (~$65–$140) + free local client.',
      missingRequirements: missing,
    },
    hardware: {
      deviceType: 'FINGERPRINT_SCANNER',
      availability: 'UNAVAILABLE',
      detectedDevices: [],
      reason: 'Use live health check to query connected USB biometric hardware.',
      checkedAt: nowIso,
      browserCheckRecommended: false,
    },
  };
}

export function listBiometricProviders(): BiometricProviderDescriptor[] {
  return [resolveBiometricProvider('FACE'), resolveBiometricProvider('FINGERPRINT')].map(
    ({ endpointUrl: _e, signingSecret: _s, ...descriptor }) => descriptor
  );
}

/**
 * Generates a canonical HMAC-SHA256 signature for provider attestation payloads.
 */
export function signProviderAttestation(
  payload: BiometricProviderCallbackPayload,
  secret: string
): string {
  const canonical = canonicalizeAttestationPayload(payload);
  return crypto.createHmac('sha256', secret).update(canonical).digest('hex');
}

function canonicalizeAttestationPayload(payload: BiometricProviderCallbackPayload): string {
  return JSON.stringify({
    transactionId: payload.transactionId,
    providerId: payload.providerId,
    method: payload.method,
    studentId: payload.studentId,
    nonce: payload.nonce,
    verified: payload.verified,
    providerResponseRef: payload.providerResponseRef,
    confidenceBand: payload.confidenceBand ?? null,
    livenessPassed: payload.livenessPassed ?? null,
    issuedAt: payload.issuedAt,
    expiresAt: payload.expiresAt,
    failureReason: payload.failureReason ?? null,
  });
}

/**
 * Constant-time HMAC-SHA256 verification of an external biometric provider
 * attestation response. Rejects missing secrets, bad signatures, expired
 * assertions, and future-dated payloads.
 */
export function verifyProviderAttestationSignature(params: {
  payload: BiometricProviderCallbackPayload;
  signatureHex: string;
  secret: string;
  nowMs?: number;
}): { ok: boolean; code?: string; message?: string } {
  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  if (!params.secret || params.secret.length < 24) {
    return {
      ok: false,
      code: 'PROVIDER_SECRET_INVALID',
      message: 'Biometric provider signing secret is not configured securely.',
    };
  }
  if (!/^[a-f0-9]{64}$/i.test(params.signatureHex)) {
    return {
      ok: false,
      code: 'INVALID_SIGNATURE_FORMAT',
      message: 'Malformed provider attestation signature.',
    };
  }
  const expectedHex = signProviderAttestation(params.payload, params.secret);
  const actual = Buffer.from(params.signatureHex, 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
    return {
      ok: false,
      code: 'INVALID_PROVIDER_SIGNATURE',
      message: 'Provider attestation signature verification failed.',
    };
  }
  if (params.payload.expiresAt < nowSec) {
    return {
      ok: false,
      code: 'ATTESTATION_EXPIRED',
      message: 'Biometric provider attestation has expired.',
    };
  }
  if (params.payload.issuedAt > nowSec + 30) {
    return {
      ok: false,
      code: 'ATTESTATION_FUTURE_TIMESTAMP',
      message: 'Biometric provider attestation timestamp is invalid.',
    };
  }
  return { ok: true };
}

export function hashBiometricNonce(nonce: string): string {
  return crypto.createHash('sha256').update(nonce).digest('hex');
}

export function generateBiometricTransaction(): {
  transactionId: string;
  nonce: string;
  nonceHash: string;
} {
  const transactionId = `bio_${crypto.randomBytes(16).toString('hex')}`;
  const nonce = crypto.randomBytes(24).toString('base64url');
  return {
    transactionId,
    nonce,
    nonceHash: hashBiometricNonce(nonce),
  };
}
