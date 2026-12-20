'use client';

import React from 'react';
import { ShieldCheck, ShieldAlert, KeyRound, Fingerprint } from 'lucide-react';
import { apiFetch } from '@/lib/client-api';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { BiometricVerificationSection } from './BiometricVerificationSection';

interface SecurityPayload {
  auditLogs: {
    id: string;
    actor_email: string | null;
    actor_name: string | null;
    actor_role: string | null;
    action: string;
    status: string;
    ip_address: string | null;
    created_at: string;
  }[];
  total: number;
  securityMetrics: {
    failedLogins24h: number;
    blockedNetworks24h: number;
    auditChainIntegrity: { valid: boolean; checkedCount: number; brokenAtId?: string };
  };
  jobRuns: {
    id: string;
    job_name: string;
    run_date: string;
    status: string;
    records_processed: number;
    started_at: string;
  }[];
}

export function SecurityTab({ mfaEnabled, onRefreshAuth }: { mfaEnabled: boolean; onRefreshAuth: () => void }) {
  const { pushToast } = useToast();
  const [data, setData] = React.useState<SecurityPayload | null>(null);
  const [subTab, setSubTab] = React.useState<'audit' | 'student_verification'>('audit');
  const [statusFilter, setStatusFilter] = React.useState('');
  const [mfaModal, setMfaModal] = React.useState(false);
  const [totpSecret, setTotpSecret] = React.useState('');
  const [totpCode, setTotpCode] = React.useState('');
  const [backupCodes, setBackupCodes] = React.useState<string[]>([]);

  const load = React.useCallback(async () => {
    const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
    const res = await apiFetch<SecurityPayload & { ok: boolean }>(`/api/admin/security${qs}`);
    if (res.ok) setData(res.data);
  }, [statusFilter]);

  React.useEffect(() => {
    load();
  }, [load]);

  const startMfaSetup = async () => {
    const res = await apiFetch<{ ok: boolean; secret: string }>('/api/auth/mfa', {
      method: 'POST',
      body: JSON.stringify({ action: 'begin_setup' }),
    });
    if (res.ok) {
      setTotpSecret(res.data.secret);
      setBackupCodes([]);
      setMfaModal(true);
    }
  };

  const confirmMfaSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch<{ ok: boolean; backupCodes?: string[]; error?: string }>('/api/auth/mfa', {
      method: 'POST',
      body: JSON.stringify({ action: 'confirm_setup', code: totpCode }),
    });
    if (!res.ok) {
      pushToast({ title: 'Verification failed', message: res.data.error, tone: 'error' });
      return;
    }
    setBackupCodes(res.data.backupCodes ?? []);
    pushToast({ title: 'MFA Enabled', message: 'Save your backup codes safely.', tone: 'success' });
    onRefreshAuth();
    load();
  };

  const disableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch<{ ok: boolean; error?: string }>('/api/auth/mfa', {
      method: 'POST',
      body: JSON.stringify({ action: 'disable', code: totpCode }),
    });
    if (!res.ok) {
      pushToast({ title: 'Failed', message: res.data.error, tone: 'error' });
      return;
    }
    pushToast({ title: 'MFA Disabled', tone: 'info' });
    setMfaModal(false);
    onRefreshAuth();
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-medium tracking-tight text-fg-primary">
            Security &amp; Authentication
          </h2>
          <p className="text-sm text-fg-muted">
            Tamper-resistant SHA-256 hash-chained audit trail, staff TOTP MFA, and provider-backed biometric verification policies
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            if (mfaEnabled) {
              setTotpSecret('');
              setTotpCode('');
              setMfaModal(true);
            } else {
              startMfaSetup();
            }
          }}
        >
          <KeyRound className="h-3.5 w-3.5" /> {mfaEnabled ? 'Manage / Disable MFA' : 'Enable TOTP MFA'}
        </Button>
      </div>

      {/* Sub-navigation: Audit Log vs Student Verification */}
      <div className="inline-flex rounded-xl border border-border-subtle bg-bg-subtle/60 p-1">
        <button
          type="button"
          onClick={() => setSubTab('audit')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
            subTab === 'audit'
              ? 'bg-bg-surface text-fg-primary shadow-sm'
              : 'text-fg-muted hover:text-fg-primary'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" /> Telemetry &amp; Audit Log
        </button>
        <button
          type="button"
          onClick={() => setSubTab('student_verification')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
            subTab === 'student_verification'
              ? 'bg-bg-surface text-fg-primary shadow-sm'
              : 'text-fg-muted hover:text-fg-primary'
          }`}
        >
          <Fingerprint className="h-3.5 w-3.5" /> Biometric Verification
        </button>
      </div>

      {subTab === 'student_verification' ? (
        <BiometricVerificationSection />
      ) : (
        data && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card className="p-5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                Failed Logins (24h)
              </p>
              <p className="mt-2 font-display text-3xl font-medium tabular-nums">
                {data.securityMetrics.failedLogins24h}
              </p>
            </Card>
            <Card className="p-5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                Blocked Network Attempts (24h)
              </p>
              <p className="mt-2 font-display text-3xl font-medium tabular-nums">
                {data.securityMetrics.blockedNetworks24h}
              </p>
            </Card>
            <Card className="p-5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                Hash-Chain Integrity
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                {data.securityMetrics.auditChainIntegrity.valid ? (
                  <>
                    <ShieldCheck className="h-5 w-5 text-status-success" />
                    <span className="font-mono text-sm font-semibold tabular-nums text-status-success">
                      Verified ({data.securityMetrics.auditChainIntegrity.checkedCount})
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="h-5 w-5 text-status-danger" />
                    <span className="font-mono text-sm font-semibold text-status-danger">
                      Tamper Alert
                    </span>
                  </>
                )}
              </div>
            </Card>
          </div>

          <Card className="overflow-hidden">
            <CardHeader
              title="Immutable Audit Log"
              description="Append-only security & administrative record protected by DB triggers"
              action={
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-9 rounded-lg border border-border-strong bg-bg-canvas px-3 text-sm"
                >
                  <option value="">All Statuses</option>
                  <option value="SUCCESS">Success</option>
                  <option value="FAILURE">Failure</option>
                  <option value="BLOCKED">Blocked</option>
                </select>
              }
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border-subtle bg-bg-subtle/60 font-mono text-[11px] uppercase tracking-wider text-fg-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">Time</th>
                    <th className="px-4 py-3 font-medium">Actor</th>
                    <th className="px-4 py-3 font-medium">Action</th>
                    <th className="px-4 py-3 font-medium">IP</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {data.auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-bg-subtle/30">
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-fg-muted">
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-medium text-fg-primary">
                          {log.actor_name ?? 'System'}
                        </span>
                        <span className="ml-1.5 font-mono text-[11px] text-fg-muted">
                          ({log.actor_role ?? 'SYS'})
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-medium text-fg-primary">
                        {log.action}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-fg-secondary">
                        {log.ip_address ?? '—'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={log.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader
              title="Background Automation Job Runs"
              description="Idempotent close-out execution log"
            />
            <div className="divide-y divide-border-subtle">
              {data.jobRuns.length === 0 ? (
                <p className="p-5 text-sm text-fg-muted">No background job runs recorded yet.</p>
              ) : (
                data.jobRuns.map((j) => (
                  <div key={j.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-sm">
                    <div>
                      <span className="font-mono text-xs font-semibold">{j.job_name}</span>
                      <span className="ml-2.5 font-mono text-xs tabular-nums text-fg-muted">
                        Date: {j.run_date}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-xs tabular-nums text-fg-secondary">
                        {j.records_processed} records
                      </span>
                      <StatusBadge status={j.status} />
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </>
      ))}

      <Modal
        open={mfaModal}
        onClose={() => setMfaModal(false)}
        title={mfaEnabled ? 'Disable Two-Factor Authentication' : 'Enable Authenticator MFA (TOTP)'}
      >
        {backupCodes.length > 0 ? (
          <div className="space-y-4">
            <p className="text-sm text-fg-secondary">
              Store these single-use recovery backup codes securely. They will not be shown again:
            </p>
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-border-subtle bg-bg-canvas p-3 font-mono text-sm">
              {backupCodes.map((c) => (
                <div key={c}>{c}</div>
              ))}
            </div>
            <Button onClick={() => setMfaModal(false)} className="w-full">
              Done
            </Button>
          </div>
        ) : (
          <form onSubmit={mfaEnabled ? disableMfa : confirmMfaSetup} className="space-y-4">
            {!mfaEnabled && totpSecret && (
              <div className="rounded-lg border border-border-subtle bg-bg-canvas p-3 text-sm">
                <p className="text-fg-secondary">Add this secret key to Google Authenticator / 1Password:</p>
                <p className="mt-1.5 select-all font-mono text-sm font-semibold text-fg-primary">
                  {totpSecret}
                </p>
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-fg-secondary">6-Digit Authenticator Code</label>
              <input
                required
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="123456"
                className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 font-mono text-sm"
              />
            </div>
            <Button type="submit" variant={mfaEnabled ? 'danger' : 'primary'} className="w-full">
              {mfaEnabled ? 'Disable MFA' : 'Verify & Activate MFA'}
            </Button>
          </form>
        )}
      </Modal>
    </div>
  );
}
