'use client';

import React from 'react';
import {
  Fingerprint,
  ShieldCheck,
  ShieldAlert,
  Save,
  Trash2,
  CheckCircle2,
  XCircle,
  Users,
  AlertTriangle,
} from 'lucide-react';
import { apiFetch } from '@/lib/client-api';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';

type EnrollmentMode = 'OPTIONAL' | 'RECOMMENDED' | 'REQUIRED';

interface GlobalPolicy {
  webauthnEnabled: boolean;
  requireUserVerification: boolean;
  enrollmentMode: EnrollmentMode;
  allowRecovery: boolean;
  requireConsent: boolean;
}

interface ClassPolicyRow {
  class_id: string;
  class_name: string;
  code: string;
  webauthn_enabled: boolean | null;
  require_uv: boolean | null;
  enrollment_mode: EnrollmentMode | null;
  allow_recovery: boolean | null;
  student_count: number;
  enrolled_count: number;
}

interface AdminCredentialRow {
  id: string;
  label: string;
  device_type: string;
  backed_up: boolean;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
  revocation_reason: string | null;
  student_name: string;
  student_email: string;
  admission_number: string | null;
  class_name: string | null;
  section_name: string | null;
}

interface RecoveryQueueRow {
  id: string;
  reason_type: string;
  note: string;
  status: string;
  review_note: string | null;
  expires_at: string | null;
  created_at: string;
  student_name: string;
  admission_number: string;
  class_name: string;
  section_name: string;
  reviewer_name: string | null;
}

interface VerificationEventRow {
  id: string;
  action: string;
  status: string;
  ip_address: string | null;
  created_at: string;
  actor_name: string | null;
  actor_role: string | null;
}

interface AdminVerificationPayload {
  ok: boolean;
  globalPolicy: GlobalPolicy;
  classPolicies: ClassPolicyRow[];
  stats: {
    totalStudents: number;
    enrolledStudents: number;
    activeCredentials: number;
    revokedCredentials: number;
    pendingRecoveries: number;
    approvedRecoveries: number;
    failures24h: number;
    uvVerifiedToday: number;
  };
  credentials: AdminCredentialRow[];
  recoveryRequests: RecoveryQueueRow[];
  events: VerificationEventRow[];
}

export function StudentVerificationSection() {
  const { pushToast } = useToast();
  const [data, setData] = React.useState<AdminVerificationPayload | null>(null);
  const [policyDraft, setPolicyDraft] = React.useState<GlobalPolicy | null>(null);
  const [saving, setSaving] = React.useState(false);

  // Confirm modal for security-sensitive global policy updates
  const [confirmPolicyOpen, setConfirmPolicyOpen] = React.useState(false);

  // Revoke modal
  const [revokeTarget, setRevokeTarget] = React.useState<AdminCredentialRow | null>(null);
  const [revokeReason, setRevokeReason] = React.useState('Lost or compromised device');

  // Recovery review modal
  const [reviewTarget, setReviewTarget] = React.useState<{
    row: RecoveryQueueRow;
    decision: 'APPROVED' | 'REJECTED' | 'REVOKED';
  } | null>(null);
  const [reviewNote, setReviewNote] = React.useState('');
  const [reviewDays, setReviewDays] = React.useState('30');

  const load = React.useCallback(async () => {
    const res = await apiFetch<AdminVerificationPayload>('/api/admin/student-verification');
    if (res.ok) {
      setData(res.data);
      setPolicyDraft(res.data.globalPolicy);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const commitGlobalPolicy = async () => {
    if (!policyDraft) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ ok: boolean; message?: string; error?: string }>(
        '/api/admin/student-verification',
        {
          method: 'POST',
          body: JSON.stringify({
            action: 'update_global_policy',
            ...policyDraft,
          }),
        }
      );
      if (!res.ok) {
        pushToast({ title: 'Update failed', message: res.data.error, tone: 'error' });
        return;
      }
      pushToast({ title: 'Policy Updated', message: res.data.message, tone: 'success' });
      setConfirmPolicyOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const updateClassPolicy = async (
    classId: string,
    patch: {
      webauthnEnabled: boolean | null;
      requireUv: boolean | null;
      enrollmentMode: EnrollmentMode | null;
      allowRecovery: boolean | null;
    }
  ) => {
    const res = await apiFetch<{ ok: boolean; message?: string; error?: string }>(
      '/api/admin/student-verification',
      {
        method: 'POST',
        body: JSON.stringify({ action: 'update_class_policy', classId, ...patch }),
      }
    );
    if (!res.ok) {
      pushToast({ title: 'Class update failed', message: res.data.error, tone: 'error' });
      return;
    }
    pushToast({ title: 'Class Policy Saved', message: res.data.message, tone: 'success' });
    await load();
  };

  const handleRevoke = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revokeTarget) return;
    const res = await apiFetch<{ ok: boolean; error?: string }>(
      '/api/admin/student-verification',
      {
        method: 'POST',
        body: JSON.stringify({
          action: 'revoke_credential',
          credentialId: revokeTarget.id,
          reason: revokeReason,
        }),
      }
    );
    if (!res.ok) {
      pushToast({ title: 'Revocation failed', message: res.data.error, tone: 'error' });
      return;
    }
    pushToast({ title: 'Credential Revoked', tone: 'info' });
    setRevokeTarget(null);
    await load();
  };

  const handleReviewRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    const parsedDays = reviewTarget.decision === 'APPROVED' && reviewDays ? Number(reviewDays) : null;
    const res = await apiFetch<{ ok: boolean; error?: string }>(
      '/api/admin/student-verification',
      {
        method: 'POST',
        body: JSON.stringify({
          action: 'review_recovery',
          requestId: reviewTarget.row.id,
          decision: reviewTarget.decision,
          reviewNote: reviewNote || undefined,
          expiresInDays: parsedDays && Number.isFinite(parsedDays) ? parsedDays : null,
        }),
      }
    );
    if (!res.ok) {
      pushToast({ title: 'Review failed', message: res.data.error, tone: 'error' });
      return;
    }
    pushToast({
      title: `Recovery ${reviewTarget.decision.toLowerCase()}`,
      tone: reviewTarget.decision === 'APPROVED' ? 'success' : 'info',
    });
    setReviewTarget(null);
    setReviewNote('');
    await load();
  };

  if (!data || !policyDraft) {
    return (
      <Card className="p-8 text-center text-sm text-fg-muted">
        Loading student verification policies&hellip;
      </Card>
    );
  }

  const enrollmentPct =
    data.stats.totalStudents > 0
      ? Math.round((data.stats.enrolledStudents / data.stats.totalStudents) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Privacy & Architecture Assurance */}
      <div className="flex items-start gap-3 rounded-xl border border-status-info/30 bg-status-info/5 p-4 text-xs leading-relaxed text-fg-secondary">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-status-info" />
        <p>
          <strong className="font-semibold text-fg-primary">FIDO2 / WebAuthn Architecture:</strong>{' '}
          All policies below are strictly enforced server-side on every attendance submission. No raw
          biometric templates, private keys, or facial/fingerprint images are collected or visible to
          administrators. Administrators cannot impersonate students through device verification.
        </p>
      </div>

      {/* Enrollment & Verification KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
            Students Enrolled
          </p>
          <p className="mt-2 font-display text-3xl font-medium tabular-nums">
            {data.stats.enrolledStudents}
            <span className="ml-1.5 font-mono text-sm text-fg-muted">
              / {data.stats.totalStudents} ({enrollmentPct}%)
            </span>
          </p>
        </Card>
        <Card className="p-5">
          <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
            UV Verified Today
          </p>
          <p className="mt-2 font-display text-3xl font-medium tabular-nums text-status-success">
            {data.stats.uvVerifiedToday}
          </p>
        </Card>
        <Card className="p-5">
          <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
            Pending Recoveries
          </p>
          <p className="mt-2 font-display text-3xl font-medium tabular-nums text-status-warning">
            {data.stats.pendingRecoveries}
          </p>
        </Card>
        <Card className="p-5">
          <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
            Failures / Blocks (24h)
          </p>
          <p className="mt-2 font-display text-3xl font-medium tabular-nums text-status-danger">
            {data.stats.failures24h}
          </p>
        </Card>
      </div>

      {/* Global Policy Controls */}
      <Card>
        <CardHeader
          title="Global Student Verification Policy"
          description="Applied server-side to all classes unless overridden below. All changes are hash-chain audited."
        />
        <div className="space-y-4 p-5 text-sm">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border-subtle bg-bg-canvas p-4">
              <input
                type="checkbox"
                checked={policyDraft.webauthnEnabled}
                onChange={(e) =>
                  setPolicyDraft({ ...policyDraft, webauthnEnabled: e.target.checked })
                }
                className="mt-1"
              />
              <div>
                <p className="font-medium text-fg-primary">Enable Passkey User Verification</p>
                <p className="mt-0.5 text-xs text-fg-muted">
                  Activate WebAuthn verification alongside school Wi-Fi checks for attendance.
                </p>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border-subtle bg-bg-canvas p-4">
              <input
                type="checkbox"
                checked={policyDraft.requireUserVerification}
                onChange={(e) =>
                  setPolicyDraft({ ...policyDraft, requireUserVerification: e.target.checked })
                }
                className="mt-1"
              />
              <div>
                <p className="font-medium text-fg-primary">Require Device User Verification (UV)</p>
                <p className="mt-0.5 text-xs text-fg-muted">
                  Enforce PIN, fingerprint, or face unlock via the authenticator&apos;s UV flag.
                </p>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border-subtle bg-bg-canvas p-4">
              <input
                type="checkbox"
                checked={policyDraft.allowRecovery}
                onChange={(e) =>
                  setPolicyDraft({ ...policyDraft, allowRecovery: e.target.checked })
                }
                className="mt-1"
              />
              <div>
                <p className="font-medium text-fg-primary">Allow Recovery &amp; Non-Biometric Exceptions</p>
                <p className="mt-0.5 text-xs text-fg-muted">
                  Support devices without biometric sensors, lost devices, and accessibility opt-outs.
                </p>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border-subtle bg-bg-canvas p-4">
              <input
                type="checkbox"
                checked={policyDraft.requireConsent}
                onChange={(e) =>
                  setPolicyDraft({ ...policyDraft, requireConsent: e.target.checked })
                }
                className="mt-1"
              />
              <div>
                <p className="font-medium text-fg-primary">Require Privacy Notice Consent</p>
                <p className="mt-0.5 text-xs text-fg-muted">
                  Students must confirm the privacy notice before enrolling a platform authenticator.
                </p>
              </div>
            </label>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4 border-t border-border-subtle pt-4">
            <div className="w-full sm:w-72">
              <label className="block text-xs font-medium text-fg-secondary">
                Student Enrollment Requirement
              </label>
              <select
                value={policyDraft.enrollmentMode}
                onChange={(e) =>
                  setPolicyDraft({
                    ...policyDraft,
                    enrollmentMode: e.target.value as EnrollmentMode,
                  })
                }
                className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 text-sm"
              >
                <option value="OPTIONAL">Optional — Verify if enrolled</option>
                <option value="RECOMMENDED">Recommended — Prompt enrollment</option>
                <option value="REQUIRED">Required — Require passkey or recovery</option>
              </select>
            </div>

            <Button onClick={() => setConfirmPolicyOpen(true)}>
              <Save className="h-4 w-4" /> Review &amp; Save Policy
            </Button>
          </div>
        </div>
      </Card>

      {/* Per-Class Policy Overrides */}
      <Card className="overflow-hidden">
        <CardHeader
          title="Per-Class Verification Policies"
          description="Roll out passkey enforcement gradually by class or grade group"
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border-subtle bg-bg-subtle/60 font-mono text-[11px] uppercase tracking-wider text-fg-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Class</th>
                <th className="px-4 py-3 font-medium">Enrolled</th>
                <th className="px-4 py-3 font-medium">Passkey State</th>
                <th className="px-4 py-3 font-medium">Enrollment Mode</th>
                <th className="px-4 py-3 font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {data.classPolicies.map((cls) => (
                <tr key={cls.class_id} className="hover:bg-bg-subtle/30">
                  <td className="px-4 py-3 font-medium text-fg-primary">
                    {cls.class_name}{' '}
                    <span className="ml-1 font-mono text-xs text-fg-muted">({cls.code})</span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs tabular-nums text-fg-secondary">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-fg-muted" />
                      {cls.enrolled_count}/{cls.student_count}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      aria-label={`${cls.class_name} passkey policy`}
                      value={
                        cls.webauthn_enabled === null
                          ? 'INHERIT'
                          : cls.webauthn_enabled
                            ? 'ON'
                            : 'OFF'
                      }
                      onChange={(e) => {
                        const v = e.target.value;
                        updateClassPolicy(cls.class_id, {
                          webauthnEnabled: v === 'INHERIT' ? null : v === 'ON',
                          requireUv: cls.require_uv,
                          enrollmentMode: cls.enrollment_mode,
                          allowRecovery: cls.allow_recovery,
                        });
                      }}
                      className="h-8 rounded-md border border-border-strong bg-bg-canvas px-2 text-xs"
                    >
                      <option value="INHERIT">Inherit Global</option>
                      <option value="ON">Enabled</option>
                      <option value="OFF">Disabled</option>
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      aria-label={`${cls.class_name} enrollment mode`}
                      value={cls.enrollment_mode ?? 'INHERIT'}
                      onChange={(e) => {
                        const v = e.target.value;
                        updateClassPolicy(cls.class_id, {
                          webauthnEnabled: cls.webauthn_enabled,
                          requireUv: cls.require_uv,
                          enrollmentMode: v === 'INHERIT' ? null : (v as EnrollmentMode),
                          allowRecovery: cls.allow_recovery,
                        });
                      }}
                      className="h-8 rounded-md border border-border-strong bg-bg-canvas px-2 text-xs"
                    >
                      <option value="INHERIT">Inherit Global</option>
                      <option value="OPTIONAL">Optional</option>
                      <option value="RECOMMENDED">Recommended</option>
                      <option value="REQUIRED">Required</option>
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    {(cls.webauthn_enabled !== null || cls.enrollment_mode !== null) && (
                      <button
                        type="button"
                        onClick={() =>
                          updateClassPolicy(cls.class_id, {
                            webauthnEnabled: null,
                            requireUv: null,
                            enrollmentMode: null,
                            allowRecovery: null,
                          })
                        }
                        className="font-mono text-[11px] uppercase tracking-wider text-accent-bronze hover:underline"
                      >
                        Reset
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Recovery & Non-Biometric Exception Queue */}
      <Card className="overflow-hidden">
        <CardHeader
          title="Approved Recovery & Alternative Verification Queue"
          description="Approve temporary or ongoing non-biometric exceptions for unsupported devices, accessibility, or parent opt-outs"
        />
        <div className="divide-y divide-border-subtle">
          {data.recoveryRequests.length === 0 ? (
            <p className="p-5 text-sm text-fg-muted">No recovery requests submitted.</p>
          ) : (
            data.recoveryRequests.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-start justify-between gap-4 px-5 py-4 text-sm"
              >
                <div className="min-w-0 max-w-xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-fg-primary">{r.student_name}</span>
                    <span className="font-mono text-xs text-fg-muted">
                      {r.admission_number} &middot; {r.class_name}-{r.section_name}
                    </span>
                    <StatusBadge status={r.status} />
                  </div>
                  <p className="mt-1 font-mono text-[11px] uppercase tracking-wider text-accent-bronze">
                    {r.reason_type.replace(/_/g, ' ')}
                  </p>
                  <p className="mt-1 text-fg-secondary">{r.note}</p>
                  {r.review_note && (
                    <p className="mt-1 text-xs text-fg-muted">
                      Reviewed by {r.reviewer_name ?? 'Admin'}: {r.review_note}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {r.status === 'PENDING' && (
                    <>
                      <Button
                        size="sm"
                        onClick={() => {
                          setReviewNote('');
                          setReviewDays('30');
                          setReviewTarget({ row: r, decision: 'APPROVED' });
                        }}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setReviewNote('');
                          setReviewTarget({ row: r, decision: 'REJECTED' });
                        }}
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </Button>
                    </>
                  )}
                  {r.status === 'APPROVED' && (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        setReviewNote('');
                        setReviewTarget({ row: r, decision: 'REVOKED' });
                      }}
                    >
                      Revoke
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </Card>

      {/* Enrolled Student Credentials Table (NO public keys or biometrics exposed) */}
      <Card className="overflow-hidden">
        <CardHeader
          title="Student Passkey Credentials"
          description="Metadata only — cryptographic keys and biometrics are never exposed"
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border-subtle bg-bg-subtle/60 font-mono text-[11px] uppercase tracking-wider text-fg-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Student</th>
                <th className="px-4 py-3 font-medium">Authenticator Label</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {data.credentials.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-sm text-fg-muted">
                    No student device authenticators enrolled yet.
                  </td>
                </tr>
              ) : (
                data.credentials.map((cred) => (
                  <tr key={cred.id} className="hover:bg-bg-subtle/30">
                    <td className="px-4 py-3">
                      <p className="font-medium text-fg-primary">{cred.student_name}</p>
                      <p className="font-mono text-[11px] text-fg-muted">
                        {cred.admission_number ?? cred.student_email}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5 text-fg-primary">
                        <Fingerprint className="h-3.5 w-3.5 text-accent-bronze" />
                        {cred.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-fg-secondary">
                      {cred.device_type === 'multiDevice' ? 'Synced' : 'Platform Bound'}
                    </td>
                    <td className="px-4 py-3">
                      {cred.revoked_at ? (
                        <StatusBadge status="REJECTED" />
                      ) : (
                        <StatusBadge status="SUCCESS" />
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {!cred.revoked_at && (
                        <button
                          type="button"
                          onClick={() => {
                            setRevokeReason('Lost or compromised device');
                            setRevokeTarget(cred);
                          }}
                          className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-wider text-status-danger hover:underline"
                        >
                          <Trash2 className="h-3 w-3" /> Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Verification Security Events */}
      <Card className="overflow-hidden">
        <CardHeader
          title="Verification Security Events"
          description="Immutable audit trail for enrollment, verification failures, replays, and policy updates"
        />
        <div className="divide-y divide-border-subtle">
          {data.events.length === 0 ? (
            <p className="p-5 text-sm text-fg-muted">No WebAuthn verification events logged yet.</p>
          ) : (
            data.events.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs"
              >
                <div>
                  <span className="font-mono font-semibold text-fg-primary">{ev.action}</span>
                  <span className="ml-2 text-fg-muted">
                    {ev.actor_name ?? 'System'} ({ev.actor_role ?? 'SYS'})
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono tabular-nums text-fg-muted">
                    {new Date(ev.created_at).toLocaleString()}
                  </span>
                  <StatusBadge status={ev.status} />
                </div>
              </div>
            ))
          )}
        </div>
      </Card>

      {/* Confirm Policy Change Modal */}
      <Modal
        open={confirmPolicyOpen}
        onClose={() => setConfirmPolicyOpen(false)}
        title="Confirm Verification Policy Change"
        description="This change takes effect immediately on the server for future attendance submissions."
      >
        <div className="space-y-4 text-sm">
          <div className="flex items-start gap-2.5 rounded-xl border border-status-warning/40 bg-status-warning/10 p-3.5 text-xs text-fg-primary">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-status-warning" />
            <p>
              Passkey verification:{' '}
              <strong>{policyDraft.webauthnEnabled ? 'ENABLED' : 'DISABLED'}</strong> · Enrollment:{' '}
              <strong>{policyDraft.enrollmentMode}</strong> · Require UV:{' '}
              <strong>{policyDraft.requireUserVerification ? 'YES' : 'NO'}</strong> · Recovery
              Allowed: <strong>{policyDraft.allowRecovery ? 'YES' : 'NO'}</strong>
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmPolicyOpen(false)}>
              Cancel
            </Button>
            <Button loading={saving} onClick={commitGlobalPolicy}>
              Confirm &amp; Enforce Policy
            </Button>
          </div>
        </div>
      </Modal>

      {/* Revoke Credential Modal */}
      <Modal
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        title="Revoke Student Credential"
        description={
          revokeTarget
            ? `Revoking "${revokeTarget.label}" for ${revokeTarget.student_name}.`
            : undefined
        }
      >
        <form onSubmit={handleRevoke} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-fg-secondary">Revocation Reason *</label>
            <input
              required
              minLength={4}
              maxLength={240}
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setRevokeTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" type="submit">
              <ShieldAlert className="h-4 w-4" /> Revoke Credential
            </Button>
          </div>
        </form>
      </Modal>

      {/* Review Recovery Modal */}
      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={
          reviewTarget
            ? `${reviewTarget.decision === 'APPROVED' ? 'Approve' : reviewTarget.decision === 'REJECTED' ? 'Reject' : 'Revoke'} Recovery Request`
            : ''
        }
      >
        <form onSubmit={handleReviewRecovery} className="space-y-4 text-sm">
          {reviewTarget?.decision === 'APPROVED' && (
            <div>
              <label className="block text-xs font-medium text-fg-secondary">
                Exception Duration (Days, leave empty for ongoing)
              </label>
              <input
                type="number"
                min={1}
                max={365}
                value={reviewDays}
                onChange={(e) => setReviewDays(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 font-mono text-sm"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-fg-secondary">Admin Note (Optional)</label>
            <textarea
              rows={3}
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              placeholder="Recorded in the immutable audit trail..."
              className="mt-1 w-full rounded-lg border border-border-strong bg-bg-canvas p-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setReviewTarget(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={reviewTarget?.decision === 'APPROVED' ? 'primary' : 'danger'}
            >
              Confirm {reviewTarget?.decision}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
