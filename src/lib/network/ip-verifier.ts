import crypto from 'node:crypto';
import ipaddr from 'ipaddr.js';
import type { NextRequest } from 'next/server';
import { query } from '../db';
import { env } from '../env';
import { safeEqual } from '../security/crypto';

export interface NetworkVerificationResult {
  authorized: boolean;
  clientIp: string;
  matchedNetworkId: string | null;
  matchedNetworkLabel: string | null;
  verificationMethod: 'IP_CIDR' | 'GATEWAY_SIGNED_TOKEN' | 'HYBRID' | 'DEV_LOCALHOST' | 'REJECTED';
  trustLevel: 'GATEWAY_ATTESTED' | 'NETWORK_IP_ONLY' | 'UNTRUSTED';
  reason: string;
}

function normalizeIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let cleaned = raw.trim();
  // Strip IPv6 brackets and optional port (e.g. [::1]:3000 or 1.2.3.4:1234) without breaking ::ffff:10.20.8.9
  if (cleaned.startsWith('[')) {
    const endIdx = cleaned.indexOf(']');
    if (endIdx !== -1) cleaned = cleaned.slice(1, endIdx);
  } else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(cleaned)) {
    cleaned = cleaned.split(':')[0] ?? cleaned;
  }

  try {
    const parsed = ipaddr.parse(cleaned);
    if (parsed.kind() === 'ipv6') {
      const v6 = parsed as ipaddr.IPv6;
      if (v6.isIPv4MappedAddress()) {
        return v6.toIPv4Address().toString();
      }
    }
    return parsed.toNormalizedString();
  } catch {
    return null;
  }
}

function ipMatchesCidr(ipStr: string, cidrStr: string): boolean {
  try {
    const addr = ipaddr.parse(ipStr);
    const cidrNormalized = cidrStr.includes('/') ? cidrStr.trim() : `${cidrStr.trim()}/${addr.kind() === 'ipv4' ? 32 : 128}`;
    const [rangeAddr, prefixLen] = ipaddr.parseCIDR(cidrNormalized);
    if (addr.kind() !== rangeAddr.kind()) {
      return false;
    }
    return addr.match([rangeAddr, prefixLen]);
  } catch {
    return false;
  }
}

function isTrustedProxy(ipStr: string): boolean {
  return env.trustedProxyCidrs.some((cidr) => ipMatchesCidr(ipStr, cidr));
}

/**
 * Extracts the real client IP using trusted proxy rules.
 * Never trusts arbitrary X-Forwarded-For unless the immediate peer is in TRUSTED_PROXY_CIDRS.
 */
export function resolveTrustedClientIp(req: NextRequest, directPeerIp?: string | null): string {
  const peer =
    normalizeIp(directPeerIp) ??
    normalizeIp((req as unknown as { ip?: string }).ip) ??
    normalizeIp(req.headers.get('x-real-ip')) ??
    '127.0.0.1';

  const xff = req.headers.get('x-forwarded-for');
  if (xff && isTrustedProxy(peer)) {
    const hops = xff
      .split(',')
      .map((s) => normalizeIp(s))
      .filter((s): s is string => Boolean(s));

    // Walk right-to-left: skip trusted proxies, return first untrusted client hop
    for (let i = hops.length - 1; i >= 0; i--) {
      const hop = hops[i];
      if (hop && !isTrustedProxy(hop)) {
        return hop;
      }
    }
    if (hops[0]) return hops[0];
  }

  return peer;
}

export interface GatewayAttestationPayload {
  gatewayId: string;
  clientIp: string;
  jti: string;
  exp: number;
}

/**
 * Verifies an optional cryptographic attestation token issued by the school's Wi-Fi NAC/gateway.
 * Format: base64url(jsonPayload).hexHmacSha256
 */
export function verifyGatewayAttestationToken(
  token: string | null | undefined,
  expectedClientIp: string
): { valid: boolean; payload?: GatewayAttestationPayload; reason?: string } {
  if (!token) {
    return { valid: false, reason: 'Missing Wi-Fi gateway attestation token' };
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return { valid: false, reason: 'Malformed gateway attestation token' };
  }
  const [encodedPayload, signatureHex] = parts as [string, string];
  const expectedSig = crypto
    .createHmac('sha256', env.gatewayAttestationSecret)
    .update(encodedPayload)
    .digest('hex');

  if (!safeEqual(expectedSig, signatureHex)) {
    return { valid: false, reason: 'Invalid gateway attestation signature' };
  }

  try {
    const json = Buffer.from(encodedPayload, 'base64url').toString('utf8');
    const payload = JSON.parse(json) as GatewayAttestationPayload;
    if (!payload.gatewayId || !payload.clientIp || !payload.jti || !payload.exp) {
      return { valid: false, reason: 'Incomplete gateway attestation claims' };
    }
    if (Date.now() / 1000 > payload.exp) {
      return { valid: false, reason: 'Gateway attestation token expired' };
    }
    const normalizedTokenIp = normalizeIp(payload.clientIp);
    if (!normalizedTokenIp || normalizedTokenIp !== expectedClientIp) {
      return { valid: false, reason: 'Gateway attestation IP mismatch' };
    }
    return { valid: true, payload };
  } catch {
    return { valid: false, reason: 'Corrupted gateway attestation payload' };
  }
}

export function issueGatewayAttestationToken(payload: GatewayAttestationPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', env.gatewayAttestationSecret)
    .update(encoded)
    .digest('hex');
  return `${encoded}.${sig}`;
}

export async function verifyAuthorizedNetwork(params: {
  clientIp: string;
  gatewayToken?: string | null;
}): Promise<NetworkVerificationResult> {
  const normalizedIp = normalizeIp(params.clientIp);
  if (!normalizedIp) {
    return {
      authorized: false,
      clientIp: params.clientIp,
      matchedNetworkId: null,
      matchedNetworkLabel: null,
      verificationMethod: 'REJECTED',
      trustLevel: 'UNTRUSTED',
      reason: 'Unable to determine a valid client IP address.',
    };
  }

  const [networksRes, settingsRes] = await Promise.all([
    query<{
      id: string;
      label: string;
      cidr: string;
      gateway_id: string | null;
      verification_mode: 'IP_CIDR' | 'GATEWAY_SIGNED_TOKEN' | 'HYBRID';
    }>(
      'SELECT id, label, cidr, gateway_id, verification_mode FROM authorized_networks WHERE is_active = TRUE'
    ),
    query<{ require_gateway_attestation: boolean }>(
      'SELECT require_gateway_attestation FROM school_settings WHERE id = 1'
    ),
  ]);

  const requireGatewayGlobal = settingsRes.rows[0]?.require_gateway_attestation ?? false;

  for (const net of networksRes.rows) {
    if (!ipMatchesCidr(normalizedIp, net.cidr)) {
      continue;
    }

    const needsGateway =
      requireGatewayGlobal ||
      net.verification_mode === 'HYBRID' ||
      net.verification_mode === 'GATEWAY_SIGNED_TOKEN';

    if (needsGateway) {
      const att = verifyGatewayAttestationToken(params.gatewayToken, normalizedIp);
      if (!att.valid || (net.gateway_id && att.payload?.gatewayId !== net.gateway_id)) {
        return {
          authorized: false,
          clientIp: normalizedIp,
          matchedNetworkId: net.id,
          matchedNetworkLabel: net.label,
          verificationMethod: 'REJECTED',
          trustLevel: 'UNTRUSTED',
          reason: att.reason ?? 'School Wi-Fi gateway cryptographic attestation failed.',
        };
      }
      return {
        authorized: true,
        clientIp: normalizedIp,
        matchedNetworkId: net.id,
        matchedNetworkLabel: net.label,
        verificationMethod: net.verification_mode,
        trustLevel: 'GATEWAY_ATTESTED',
        reason: `Verified via ${net.label} with trusted Wi-Fi gateway attestation.`,
      };
    }

    return {
      authorized: true,
      clientIp: normalizedIp,
      matchedNetworkId: net.id,
      matchedNetworkLabel: net.label,
      verificationMethod: 'IP_CIDR',
      trustLevel: 'NETWORK_IP_ONLY',
      reason: `Connected to authorized school network (${net.label}).`,
    };
  }

  // Explicit opt-in dev helper only when ALLOW_LOCALHOST_SCHOOL_NET=true in non-production
  if (env.allowLocalhostSchoolNet && (normalizedIp === '127.0.0.1' || normalizedIp === '::1')) {
    return {
      authorized: true,
      clientIp: normalizedIp,
      matchedNetworkId: null,
      matchedNetworkLabel: 'Localhost Dev Override',
      verificationMethod: 'DEV_LOCALHOST',
      trustLevel: 'NETWORK_IP_ONLY',
      reason: 'Authorized via explicit non-production localhost override.',
    };
  }

  return {
    authorized: false,
    clientIp: normalizedIp,
    matchedNetworkId: null,
    matchedNetworkLabel: null,
    verificationMethod: 'REJECTED',
    trustLevel: 'UNTRUSTED',
    reason: `Your current network (${normalizedIp}) is not an authorized school Wi-Fi network.`,
  };
}
