'use client';

import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Fingerprint,
  ScanFace,
  ShieldCheck,
  FileCheck2,
  Info,
  Lock,
} from 'lucide-react';
import { apiFetch } from '@/lib/client-api';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import type {
  BiometricConsentRecord,
  BiometricExceptionRecord,
  BiometricMethod,
  BiometricPolicy,
  BiometricPolicyCase,
  BiometricProviderDescriptor,
} from '@/lib/biometrics/types';

interface BiometricStatusPayload {
  ok: boolean;
  policy: BiometricPolicy;
  policyCase?: BiometricPolicyCase;
  providers: BiometricProviderDescriptor[];
  consents: BiometricConsentRecord[];
  enrolments?: {
    face: string;
    fingerprint: string;
    faceEnrolled: boolean;
    fingerprintEnrolled: boolean;
  };
  alternativeExceptionApproved: boolean;
  activeException: BiometricExceptionRecord | null;
  exceptions: BiometricExceptionRecord[];
  requiredMethods?: BiometricMethod[];
  availableActiveMethods: BiometricMethod[];
  verificationRequiredForMark: boolean;
}

const CASE_DESC: Record<BiometricPolicyCase, string> = {
  BOTH_DISABLED: 'Standard school Wi-Fi / gateway verification is active (neither biometric is required).',
  FACE_ONLY: 'Face verification is required before attendance can be accepted.',
  FINGERPRINT_ONLY: 'Fingerprint verification is required before attendance can be accepted.',
  BOTH_REQUIRED: 'Both face and fingerprint verification are required before attendance can be accepted.',
};

export function BiometricVerificationModal({
  open,
  onClose,
  onUpdated,
  initialTab = 'methods',
}: {
  open: boolean;
  onClose: () => void;
  onUpdated: () => void;
  initialTab?: 'methods' | 'consent' | 'alternative';
}) {
  const { pushToast } = useToast();
  const [tab, setTab] = React.useState<'methods' | 'consent' | 'alternative'>(initialTab);
  const [status, setStatus] = React.useState<BiometricStatusPayload | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [reasonType, setReasonType] = React.useState<BiometricExceptionRecord['reasonType']>(
    'HARDWARE_UNAVAILABLE'
  );
  const [note, setNote] = React.useState('');

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<BiometricStatusPayload>('/api/student/biometrics');
      if (res.ok) setStatus(res.data);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (open) load();
  }, [open, load]);

  const handleToggleConsent = async (method: BiometricMethod, consented: boolean) => {
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; error?: string }>('/api/student/biometrics', {
        method: 'POST',
        body: JSON.stringify({ action: 'set_consent', method, consented }),
      });
      if (!res.ok) {
        pushToast({ title: 'Could not update consent', message: res.data.error, tone: 'error' });
        return;
      }
      pushToast({
        title: consented ? 'Consent recorded' : 'Consent withdrawn',
        message: `${method === 'FACE' ? 'Face' : 'Fingerprint'} verification preference saved.`,
        tone: 'success',
      });
      await load();
      onUpdated();
    } finally {
      setBusy(false);
    }
  };

  const handleStartVerification = async (method: BiometricMethod) => {
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; code?: string; message?: string }>(
        '/api/student/biometrics',
        {
          method: 'POST',
          body: JSON.stringify({ action: 'start_session', method }),
        }
      );
      if (!res.ok) {
        pushToast({
          title:
            res.data.code === 'PROVIDER_NOT_CONFIGURED'
              ? 'Verification unavailable'
              : 'Could not start verification',
          message: res.data.message ?? 'Could not initiate biometric session.',
          tone: 'error',
        });
        return;
      }
      pushToast({
        title: 'Verification session created',
        message: res.data.message,
        tone: 'success',
      });
      await load();
      onUpdated();
    } finally {
      setBusy(false);
    }
  };

  const handleRequestException = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; error?: string }>('/api/student/biometrics', {
        method: 'POST',
        body: JSON.stringify({
          action: 'request_exception',
          reasonType,
          note,
        }),
      });
      if (!res.ok) {
        pushToast({ title: 'Request failed', message: res.data.error, tone: 'error' });
        return;
      }
      pushToast({
        title: 'Exception requested',
        message: 'Submitted for administrator review.',
        tone: 'success',
      });
      setNote('');
      await load();
      onUpdated();
    } finally {
      setBusy(false);
    }
  };

  const policyCase: BiometricPolicyCase =
    status?.policyCase ??
    (status?.policy.faceVerificationEnabled && status?.policy.fingerprintVerificationEnabled
      ? 'BOTH_REQUIRED'
      : status?.policy.faceVerificationEnabled
        ? 'FACE_ONLY'
        : status?.policy.fingerprintVerificationEnabled
          ? 'FINGERPRINT_ONLY'
          : 'BOTH_DISABLED');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Identity Verification"
      description="School-managed biometric attendance policy, enrolment status, consent preferences, and exception requests."
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 rounded-lg border border-border-subtle bg-bg-subtle/60 p-1 text-xs">
          {[
            { id: 'methods', label: 'Policy & Status' },
            { id: 'consent', label: 'Consent & Privacy' },
            { id: 'alternative', label: 'Exception' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as 'methods' | 'consent' | 'alternative')}
              className={`rounded-md px-2.5 py-2 font-medium transition-colors ${
                tab === t.id
                  ? 'bg-bg-surface text-fg-primary shadow-xs'
                  : 'text-fg-muted hover:text-fg-primary'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading && !status ? (
          <p className="py-6 text-center text-sm text-fg-muted">Loading verification policy…</p>
        ) : !status ? (
          <p className="py-6 text-center text-sm text-status-danger">
            Could not retrieve verification settings.
          </p>
        ) : tab === 'methods' ? (
          <div className="space-y-3">
            <div className="flex items-start gap-2.5 rounded-lg border border-border-subtle bg-bg-surface p-3 text-xs leading-relaxed text-fg-secondary">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-accent-bronze" />
              <div>
                <p className="font-semibold text-fg-primary">
                  Admin-Managed Policy: {CASE_DESC[policyCase]}
                </p>
                <p className="mt-0.5 text-[11px] text-fg-muted">
                  Students cannot independently register or replace biometric identities or change
                  verification policy. Contact your school administrator for enrolment.
                </p>
              </div>
            </div>

            {status.providers.map((provider) => {
              const Icon = provider.method === 'FACE' ? ScanFace : Fingerprint;
              const consent = status.consents.find((c) => c.method === provider.method);
              const enabledByPolicy =
                provider.method === 'FACE'
                  ? status.policy.faceVerificationEnabled
                  : status.policy.fingerprintVerificationEnabled;
              const enrolled =
                provider.method === 'FACE'
                  ? status.enrolments?.faceEnrolled
                  : status.enrolments?.fingerprintEnrolled;
              const enrolmentLabel =
                provider.method === 'FACE'
                  ? (status.enrolments?.face ?? 'NOT_ENROLLED')
                  : (status.enrolments?.fingerprint ?? 'NOT_ENROLLED');
              const isAvailable = provider.availability === 'AVAILABLE';
              const canStart =
                isAvailable && enabledByPolicy && Boolean(consent?.consented) && Boolean(enrolled);

              return (
                <div
                  key={provider.method}
                  className="space-y-2.5 rounded-lg border border-border-subtle bg-bg-canvas p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-accent-bronze" />
                      <div>
                        <p className="text-sm font-semibold text-fg-primary">
                          {provider.method === 'FACE'
                            ? 'Face Verification'
                            : 'Fingerprint Verification'}
                        </p>
                        <p className="mt-0.5 text-[11px] text-fg-muted">
                          {provider.displayName}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                        isAvailable
                          ? 'border-status-success/40 bg-status-success/10 text-status-success'
                          : 'border-status-danger/35 bg-status-danger/5 text-status-danger'
                      }`}
                    >
                      {isAvailable ? 'AVAILABLE' : 'UNAVAILABLE'}
                    </span>
                  </div>
                  <p className="text-xs text-fg-secondary">
                    {provider.reason ?? provider.statusMessage}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-2.5 text-xs">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                      Policy: {enabledByPolicy ? 'REQUIRED' : 'OFF'} &middot; Enrolment:{' '}
                      {enrolmentLabel.replace(/_/g, ' ')} &middot; Consent:{' '}
                      {consent?.consented ? 'YES' : 'NO'}
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!canStart || busy}
                      onClick={() => handleStartVerification(provider.method)}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {!isAvailable
                        ? 'Unavailable'
                        : !enabledByPolicy
                          ? 'Disabled'
                          : !enrolled
                            ? 'Admin Enrolment Needed'
                            : 'Verify Identity'}
                    </Button>
                  </div>
                </div>
              );
            })}

            <div className="flex items-start gap-2.5 rounded-lg border border-status-info/30 bg-status-info/5 p-3 text-xs leading-relaxed text-fg-secondary">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-status-info" />
              <span>
                CampusPulse never simulates biometric scans or bypasses mandatory verification.
                If a required provider is unavailable, contact your administrator for an audited
                exception.
              </span>
            </div>

            {status.alternativeExceptionApproved && (
              <div className="flex items-center gap-2 rounded-lg border border-status-success/40 bg-status-success/10 px-3.5 py-2.5 text-xs font-medium text-fg-primary">
                <CheckCircle2 className="h-4 w-4 text-status-success" />
                An approved audited exception is active for your account.
              </div>
            )}
          </div>
        ) : tab === 'consent' ? (
          <div className="space-y-3">
            <div className="rounded-lg border border-border-subtle bg-bg-canvas p-3.5 text-xs leading-relaxed text-fg-secondary">
              <p className="font-semibold text-fg-primary">Strict Zero-Template Privacy Policy</p>
              <p className="mt-1">
                CampusPulse does <strong>not</strong> store raw face photos, fingerprint images, or
                biometric templates in PostgreSQL. Only encrypted opaque provider references, signed
                verification transaction IDs, consent records, and immutable audit logs are kept.
              </p>
            </div>
            {status.consents.map((c) => {
              const label = c.method === 'FACE' ? 'Face Verification' : 'Fingerprint Verification';
              return (
                <div
                  key={c.method}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-subtle bg-bg-surface p-3.5"
                >
                  <div>
                    <p className="text-sm font-medium text-fg-primary">{label}</p>
                    <p className="font-mono text-[11px] text-fg-muted">
                      Policy v{c.policyVersion} &middot;{' '}
                      {c.consented ? 'Granted' : 'Not granted / Withdrawn'}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant={c.consented ? 'secondary' : 'primary'}
                    loading={busy}
                    onClick={() => handleToggleConsent(c.method, !c.consented)}
                  >
                    {c.consented ? 'Withdraw Consent' : 'Grant Consent'}
                  </Button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-lg border border-border-subtle bg-bg-canvas p-3 text-xs text-fg-secondary">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-accent-bronze" />
              <span>
                Request an administrator-approved audited exception for technical outages, missing
                hardware, medical/accessibility needs, or declined consent.
              </span>
            </div>

            <form onSubmit={handleRequestException} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-fg-secondary">Reason</label>
                <select
                  value={reasonType}
                  onChange={(e) =>
                    setReasonType(e.target.value as BiometricExceptionRecord['reasonType'])
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 text-sm"
                >
                  <option value="HARDWARE_UNAVAILABLE">Biometric hardware unavailable</option>
                  <option value="ACCESSIBILITY_OR_MEDICAL">Accessibility or medical need</option>
                  <option value="CONSENT_DECLINED">Prefer non-biometric verification</option>
                  <option value="PROVIDER_OUTAGE">Provider outage</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-fg-secondary">
                  Details for administrator review
                </label>
                <textarea
                  required
                  minLength={8}
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Explain briefly why you need an audited exception."
                  className="mt-1 w-full rounded-lg border border-border-strong bg-bg-canvas p-3 text-sm"
                />
              </div>
              <Button type="submit" loading={busy} className="w-full">
                <FileCheck2 className="h-4 w-4" /> Submit Exception Request
              </Button>
            </form>

            {status.exceptions.length > 0 && (
              <div className="divide-y divide-border-subtle rounded-lg border border-border-subtle">
                {status.exceptions.map((ex) => (
                  <div key={ex.id} className="flex items-start justify-between gap-3 p-3 text-xs">
                    <div>
                      <p className="font-mono font-medium text-fg-primary">
                        {ex.reasonType.replace(/_/g, ' ')}
                      </p>
                      <p className="mt-0.5 text-fg-secondary">{ex.note}</p>
                      {ex.reviewNote && (
                        <p className="mt-0.5 text-fg-muted">Review: {ex.reviewNote}</p>
                      )}
                    </div>
                    <StatusBadge status={ex.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
