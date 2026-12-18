import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { verifyAuditChain } from '@/lib/audit';
import { query } from '@/lib/db';
import { handleApiError } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const guard = await requireApiAuth(req, ['SUPER_ADMIN', 'ADMIN']);
    if (!guard.ok) return guard.response;

    const sp = req.nextUrl.searchParams;
    const statusFilter = sp.get('status') ?? '';
    const actionFilter = sp.get('action') ?? '';
    const page = Math.max(1, Number(sp.get('page') ?? 1));
    const pageSize = Math.min(100, Math.max(10, Number(sp.get('pageSize') ?? 30)));
    const offset = (page - 1) * pageSize;

    const params: unknown[] = [];
    const conditions: string[] = [];

    if (statusFilter) {
      params.push(statusFilter);
      conditions.push(`al.status = $${params.length}`);
    }
    if (actionFilter) {
      params.push(`%${actionFilter}%`);
      conditions.push(`al.action ILIKE $${params.length}`);
    }
    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [logsRes, totalRes, failedLoginsRes, blockedNetsRes, jobsRes, chainStatus] = await Promise.all([
      query(
        `SELECT al.id, al.actor_role, al.action, al.target_type, al.target_id, al.status,
                al.ip_address, al.metadata, al.record_hash, al.created_at,
                u.email AS actor_email, u.full_name AS actor_name
         FROM audit_logs al
         LEFT JOIN users u ON u.id = al.actor_user_id
         ${whereSql}
         ORDER BY al.created_at DESC, al.id DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, pageSize, offset]
      ),
      query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM audit_logs al ${whereSql}`, params),
      query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM login_attempts WHERE success = FALSE AND created_at > NOW() - interval '24 hours'`
      ),
      query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM audit_logs WHERE action = 'ATTENDANCE_NETWORK_REJECTED' AND created_at > NOW() - interval '24 hours'`
      ),
      query(
        `SELECT id, job_name, to_char(run_date, 'YYYY-MM-DD') AS run_date, status, records_processed, error_message, started_at, finished_at
         FROM job_runs ORDER BY started_at DESC LIMIT 15`
      ),
      verifyAuditChain(500),
    ]);

    return NextResponse.json({
      ok: true,
      auditLogs: logsRes.rows,
      total: Number(totalRes.rows[0]?.cnt ?? 0),
      page,
      pageSize,
      securityMetrics: {
        failedLogins24h: Number(failedLoginsRes.rows[0]?.cnt ?? 0),
        blockedNetworks24h: Number(blockedNetsRes.rows[0]?.cnt ?? 0),
        auditChainIntegrity: chainStatus,
      },
      jobRuns: jobsRes.rows,
    });
  } catch (err) {
    return handleApiError(err, 'admin.security_get');
  }
}
