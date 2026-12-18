import { describe, it, expect, beforeEach } from 'vitest';
import {
  issueGatewayAttestationToken,
  resolveTrustedClientIp,
  verifyAuthorizedNetwork,
} from '@/lib/network/ip-verifier';
import { query } from '@/lib/db';
import { makeRequest, setupFreshTestDb } from './test-helpers';

describe('Server-Side Network & Gateway Verification', () => {
  beforeEach(async () => {
    await setupFreshTestDb();
  });

  it('accepts authorized school CIDR and IPv4-mapped IPv6 addresses', async () => {
    const okV4 = await verifyAuthorizedNetwork({ clientIp: '10.20.15.42' });
    expect(okV4.authorized).toBe(true);
    expect(okV4.matchedNetworkLabel).toContain('Main Campus');

    const okMapped = await verifyAuthorizedNetwork({ clientIp: '::ffff:10.20.8.9' });
    expect(okMapped.authorized).toBe(true);
    expect(okMapped.clientIp).toBe('10.20.8.9');
  });

  it('rejects unauthorized external IP addresses', async () => {
    const bad = await verifyAuthorizedNetwork({ clientIp: '198.51.100.77' });
    expect(bad.authorized).toBe(false);
    expect(bad.verificationMethod).toBe('REJECTED');
  });

  it('prevents X-Forwarded-For spoofing from untrusted peers', () => {
    // Direct peer is untrusted public IP trying to spoof campus IP in XFF
    const spoofedReq = makeRequest('http://localhost:3000/api/student/attendance', {
      headers: { 'x-forwarded-for': '10.20.0.5' },
    });
    const resolvedFromUntrusted = resolveTrustedClientIp(spoofedReq, '203.0.113.99');
    expect(resolvedFromUntrusted).toBe('203.0.113.99');

    // Direct peer IS trusted proxy (127.0.0.1) forwarding real client hop
    const proxiedReq = makeRequest('http://localhost:3000/api/student/attendance', {
      headers: { 'x-forwarded-for': '198.51.100.12, 10.20.5.5' },
    });
    const resolvedFromTrusted = resolveTrustedClientIp(proxiedReq, '127.0.0.1');
    expect(resolvedFromTrusted).toBe('10.20.5.5');
  });

  it('verifies cryptographic gateway attestation tokens in HYBRID mode', async () => {
    await query(
      `INSERT INTO authorized_networks (label, cidr, gateway_id, verification_mode, is_active)
       VALUES ('Library NAC Wi-Fi', '172.16.50.0/24', 'GW-LIB-01', 'HYBRID', TRUE)`
    );

    const missingToken = await verifyAuthorizedNetwork({ clientIp: '172.16.50.10' });
    expect(missingToken.authorized).toBe(false);

    const validToken = issueGatewayAttestationToken({
      gatewayId: 'GW-LIB-01',
      clientIp: '172.16.50.10',
      jti: 'att-jti-001',
      exp: Math.floor(Date.now() / 1000) + 120,
    });

    const verified = await verifyAuthorizedNetwork({
      clientIp: '172.16.50.10',
      gatewayToken: validToken,
    });
    expect(verified.authorized).toBe(true);
    expect(verified.trustLevel).toBe('GATEWAY_ATTESTED');

    // Token bound to another IP must fail
    const ipMismatch = await verifyAuthorizedNetwork({
      clientIp: '172.16.50.99',
      gatewayToken: validToken,
    });
    expect(ipMismatch.authorized).toBe(false);
  });
});
