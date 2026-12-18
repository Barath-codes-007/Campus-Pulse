import { NextRequest, NextResponse } from 'next/server';
import ipaddr from 'ipaddr.js';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { query, withTransaction } from '@/lib/db';
import { recordAuditInTx } from '@/lib/audit';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/http';
import { resolveTrustedClientIp } from '@/lib/network/ip-verifier';

export const dynamic = 'force-dynamic';

const createNetworkSchema = z.object({
  label: z.string().trim().min(2).max(100),
  cidr: z.string().trim().min(3).max(64),
  gatewayId: z.string().trim().max(80).optional(),
  verificationMode: z.enum(['IP_CIDR', 'GATEWAY_SIGNED_TOKEN', 'HYBRID']).default('IP_CIDR'),
  isActive: z.boolean().default(true),
});

function isValidIpOrCidr(val: string): boolean {
  try {
    if (val.includes('/')) {
      ipaddr.parseCIDR(val);
    } else {
      ipaddr.parse(val);
    }
    return true;
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
    if (!guard.ok) return guard.response;

    const networksRes = await query(
      'SELECT id, label, cidr, gateway_id, verification_mode, is_active, created_at FROM authorized_networks ORDER BY created_at DESC'
    );
    return NextResponse.json({
      ok: true,
      networks: networksRes.rows,
      detectedCallerIp: resolveTrustedClientIp(req),
    });
  } catch (err) {
    return handleApiError(err, 'admin.networks_get');
  }
}

export async function POST(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN']);
    if (!guard.ok) return guard.response;

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const data = createNetworkSchema.parse(parsed.data);

    if (!isValidIpOrCidr(data.cidr)) {
      return jsonError('Invalid IP address or CIDR block (e.g. 203.0.113.10/32 or 10.20.0.0/16).', 400);
    }

    const ip = resolveTrustedClientIp(req);
    const id = await withTransaction(async (client) => {
      const ins = await client.query<{ id: string }>(
        `INSERT INTO authorized_networks (label, cidr, gateway_id, verification_mode, is_active, created_by)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [data.label, data.cidr, data.gatewayId ?? null, data.verificationMode, data.isActive, guard.user.id]
      );
      await recordAuditInTx(client, {
        actorUserId: guard.user.id,
        actorRole: guard.user.role,
        action: 'AUTHORIZED_NETWORK_CREATED',
        targetType: 'authorized_network',
        targetId: ins.rows[0]!.id,
        status: 'SUCCESS',
        ipAddress: ip,
        metadata: { label: data.label, cidr: data.cidr, mode: data.verificationMode },
      });
      return ins.rows[0]!.id;
    });

    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (err) {
    return handleApiError(err, 'admin.networks_post');
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN']);
    if (!guard.ok) return guard.response;

    const parsed = await parseJsonBody<{ id: string; isActive: boolean }>(req);
    if (!parsed.ok) return parsed.response;

    const ip = resolveTrustedClientIp(req);
    await withTransaction(async (client) => {
      await client.query(
        'UPDATE authorized_networks SET is_active = $1, updated_at = NOW() WHERE id = $2',
        [Boolean(parsed.data.isActive), parsed.data.id]
      );
      await recordAuditInTx(client, {
        actorUserId: guard.user.id,
        actorRole: guard.user.role,
        action: 'AUTHORIZED_NETWORK_TOGGLED',
        targetType: 'authorized_network',
        targetId: parsed.data.id,
        status: 'SUCCESS',
        ipAddress: ip,
        metadata: { isActive: Boolean(parsed.data.isActive) },
      });
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, 'admin.networks_patch');
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN']);
    if (!guard.ok) return guard.response;

    const id = req.nextUrl.searchParams.get('id');
    if (!id) return jsonError('Missing network id', 400);

    const ip = resolveTrustedClientIp(req);
    await withTransaction(async (client) => {
      await client.query('DELETE FROM authorized_networks WHERE id = $1', [id]);
      await recordAuditInTx(client, {
        actorUserId: guard.user.id,
        actorRole: guard.user.role,
        action: 'AUTHORIZED_NETWORK_DELETED',
        targetType: 'authorized_network',
        targetId: id,
        status: 'SUCCESS',
        ipAddress: ip,
      });
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, 'admin.networks_delete');
  }
}
