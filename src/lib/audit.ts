import crypto from 'node:crypto';
import { query, withTransaction, type DbClient } from './db';

export type AuditStatus = 'SUCCESS' | 'FAILURE' | 'BLOCKED';

export interface AuditInput {
  actorUserId?: string | null;
  actorRole?: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  status: AuditStatus;
  ipAddress?: string | null;
  metadata?: Record<string, unknown>;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = canonicalize((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

function computeAuditHash(
  prevHash: string,
  entry: AuditInput & { createdAtIso: string }
): string {
  const payload = JSON.stringify(
    canonicalize({
      prevHash,
      actorUserId: entry.actorUserId ?? null,
      actorRole: entry.actorRole ?? null,
      action: entry.action,
      targetType: entry.targetType ?? null,
      targetId: entry.targetId ?? null,
      status: entry.status,
      ipAddress: entry.ipAddress ?? null,
      metadata: entry.metadata ?? {},
      createdAtIso: entry.createdAtIso,
    })
  );
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export async function recordAuditInTx(client: DbClient, input: AuditInput): Promise<void> {
  const lastRes = await client.query<{ record_hash: string; created_at: string | Date }>(
    'SELECT record_hash, created_at FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT 1'
  );
  const lastRow = lastRes.rows[0];
  const prevHash = lastRow?.record_hash ?? 'GENESIS';
  const lastMs = lastRow
    ? (lastRow.created_at instanceof Date ? lastRow.created_at.getTime() : new Date(lastRow.created_at).getTime())
    : 0;
  // Guarantee strictly monotonic timestamp ordering so same-millisecond events never scramble hash-chain order
  const createdAtIso = new Date(Math.max(Date.now(), lastMs + 1)).toISOString();
  const recordHash = computeAuditHash(prevHash, { ...input, createdAtIso });

  await client.query(
    `INSERT INTO audit_logs
      (actor_user_id, actor_role, action, target_type, target_id, status, ip_address, metadata, prev_hash, record_hash, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11)`,
    [
      input.actorUserId ?? null,
      input.actorRole ?? null,
      input.action,
      input.targetType ?? null,
      input.targetId ?? null,
      input.status,
      input.ipAddress ?? null,
      JSON.stringify(input.metadata ?? {}),
      prevHash,
      recordHash,
      createdAtIso,
    ]
  );
}

export async function recordAudit(input: AuditInput): Promise<void> {
  try {
    await withTransaction(async (client) => {
      await recordAuditInTx(client, input);
    });
  } catch (err) {
    // Audit logging should never crash request flow if DB is momentarily unavailable,
    // though it is logged to stderr for SIEM capture.
    console.error('Failed to persist audit log:', err);
  }
}

export async function verifyAuditChain(limit = 500): Promise<{
  valid: boolean;
  checkedCount: number;
  brokenAtId?: string;
}> {
  const res = await query<{
    id: string;
    actor_user_id: string | null;
    actor_role: string | null;
    action: string;
    target_type: string | null;
    target_id: string | null;
    status: AuditStatus;
    ip_address: string | null;
    metadata: Record<string, unknown>;
    prev_hash: string;
    record_hash: string;
    created_at: string | Date;
  }>(
    `SELECT id, actor_user_id, actor_role, action, target_type, target_id, status, ip_address, metadata, prev_hash, record_hash, created_at
     FROM audit_logs
     ORDER BY created_at ASC, id ASC
     LIMIT $1`,
    [limit]
  );

  let expectedPrev = 'GENESIS';
  for (const row of res.rows) {
    if (row.prev_hash !== expectedPrev) {
      return { valid: false, checkedCount: res.rows.length, brokenAtId: row.id };
    }
    const createdAtIso =
      row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString();
    const expectedHash = computeAuditHash(row.prev_hash, {
      actorUserId: row.actor_user_id,
      actorRole: row.actor_role,
      action: row.action,
      targetType: row.target_type,
      targetId: row.target_id,
      status: row.status,
      ipAddress: row.ip_address,
      metadata: row.metadata ?? {},
      createdAtIso,
    });
    if (row.record_hash !== expectedHash) {
      return { valid: false, checkedCount: res.rows.length, brokenAtId: row.id };
    }
    expectedPrev = row.record_hash;
  }

  return { valid: true, checkedCount: res.rows.length };
}
