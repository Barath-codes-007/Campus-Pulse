'use client';

import React from 'react';
import {
  Fingerprint,
  Laptop,
  ShieldCheck,
  ShieldAlert,
  Trash2,
  LifeBuoy,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { apiFetch } from '@/lib/client-api';
import {
  detectWebAuthnCapability,
  formatWebAuthnError,
  performPasskeyRegistration,
  type DeviceCapability,
} from '@/lib/webauthn/client';
import type { PublicKeyCredentialCreationOptionsJSON } from '@simplewebauthn/browser';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';

interface CredentialItem {
  id: string;
  label: string;
  deviceType: string;
  backedUp: boolean;
  transports: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
}

interface RecoveryItem {
  id: string;
  reason_type: string;
  note: string;
  status: string;
  review_note: string | null;
  expires_at: string | null;
  created_at: string;
}

interface WebAuthnStatusPayload {
  ok: boolean;
  policy: {
    enabled: boolean;
    requireUserVerification: boolean;
    enrollmentMode: 'OPTIONAL' | 'RECOMMENDED' | 'REQUIRED';
    allowRecovery: boolean;
    requireConsent: boolean;
    source: 'GLOBAL' | 'CLASS_OVERRIDE';
  };
  credentials: CredentialItem[];
  activeCredentialCount: number;
  recoveryApproved: boolean;
  recoveryRequests: RecoveryItem[];
}

export function DeviceVerificationModal({
  open,
  onClose,
  onUpdated,
  initialTab = 'devices',
}: {
  open: boolean;
  onClose: () => void;
  onUpdated: () => void;
  initialTab?: 'devices' | 'recovery';
}) {
  const { pushToast } = useToast();
  const [tab, setTab] = React.useState<'devices' | 'recovery'>(initialTab);
  const [loading, setLoading] = React.useState(false);
  const [status, setStatus] = React.useState<WebAuthnStatusPayload | null>(null);
  const [capability, setCapability] = React.useState<DeviceCapability | null>(null);

  // Enrollment state
  const [label, setLabel] = React.useState('My Device');
  const [consentChecked, setConsentChecked] = React.useState(false);
  const [enrolling, setEnrolling] = React.useState(false);
  const [enrollError, setEnrollError] = React.useState<string | null>(null);

  // Recovery form state
  const [reasonType, setReasonType] = React.useState<
    'UNSUPPORTED_DEVICE' | 'LOST_DEVICE' | 'ACCESSIBILITY_OPT_OUT' | 'PARENT_CONSENT_OPT_OUT'
  >('UNSUPPORTED_DEVICE');
  const [recoveryNote, setRecoveryNote] = React.useState('');
  const [submittingRecovery, setSubmittingRecovery] = React.useState(false);

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [cap, res] = await Promise.all([
        detectWebAuthnCapability(),
        apiFetch<WebAuthnStatusPayload>('/api/student/webauthn'),
      ]);
      setCapability(cap);
      if (res.ok) setStatus(res.data);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (open) {
      setEnrollError(null);
      load();
    }
  }, [open, load]);

  const handleEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnrollError(null);
    if (status?.policy.requireConsent && !consentChecked) {
      setEnrollError('Please confirm the privacy & consent notice before enrolling.');
      return;
    }

    setEnrolling(true);
    try {
      const optRes = await apiFetch<{
        ok: boolean;
        options?: PublicKeyCredentialCreationOptionsJSON;
        message?: string;
      }>('/api/student/webauthn/register', {
        method: 'POST',
        body: JSON.stringify({ action: 'options' }),
      });

      if (!optRes.ok || !optRes.data.options) {
        setEnrollError(optRes.data.message ?? 'Could not start device enrollment.');
        return;
      }

      const attestation = await performPasskeyRegistration(optRes.data.options);

      const verifyRes = await apiFetch<{
        ok: boolean;
        message?: string;
      }>('/api/student/webauthn/register', {
        method: 'POST',
        body: JSON.stringify({
          action: 'verify',
          label: label.trim() || 'Platform Authenticator',
          consentAccepted: consentChecked,
          response: attestation,
        }),
      });

      if (!verifyRes.ok) {
        setEnrollError(verifyRes.data.message ?? 'Device enrollment verification failed.');
        return;
      }

      pushToast({
        title: 'Device Enrolled',
        message: 'Platform passkey saved. No raw biometric data was collected.',
        tone: 'success',
      });
      setLabel('My Device');
      setConsentChecked(false);
      await load();
      onUpdated();
    } catch (err) {
      setEnrollError(formatWebAuthnError(err));
    } finally {
      setEnrolling(false);
    }
  };

  const handleRevoke = async (credId: string, credLabel: string) => {
    const res = await apiFetch<{ ok: boolean; error?: string }>(
      `/api/student/webauthn?id=${encodeURIComponent(credId)}`,
      { method: 'DELETE' }
    );
    if (!res.ok) {
      pushToast({ title: 'Could not remove device', message: res.data.error, tone: 'error' });
      return;
    }
    pushToast({ title: 'Device Removed', message: `${credLabel} has been revoked.`, tone: 'info' });
    await load();
    onUpdated();
  };

  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingRecovery(true);
    try {
      const res = await apiFetch<{ ok: boolean; message?: string; error?: string }>(
        '/api/student/webauthn/recovery',
        {
          method: 'POST',
          body: JSON.stringify({ reasonType, note: recoveryNote }),
        }
      );
      if (!res.ok) {
        pushToast({ title: 'Request not submitted', message: res.data.error, tone: 'error' });
        return;
      }
      pushToast({
        title: 'Recovery Request Sent',
        message: 'Administration will review your non-biometric alternative request.',
        tone: 'success',
      });
      setRecoveryNote('');
      await load();
      onUpdated();
    } finally {
      setSubmittingRecovery(false);
    }
  };

  const activeCreds = status?.credentials.filter((c) => !c.revokedAt) ?? [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Device Verification (Passkeys)"
      description="Use your device's built-in screen lock, fingerprint, or face unlock via W3C WebAuthn."
    >
      <div className="space-y-4">
        {/* Segmented tabs */}
        <div className="flex rounded-lg border border-border-subtle bg-bg-subtle/60 p-1">
          <button
            type="button"
            onClick={() => setTab('devices')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors ${
              tab === 'devices'
                ? 'bg-bg-surface text-fg-primary shadow-sm'
                : 'text-fg-muted hover:text-fg-primary'
            }`}
          >
            <Fingerprint className="h-3.5 w-3.5" /> Enrolled Devices ({activeCreds.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('recovery')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors ${
              tab === 'recovery'
                ? 'bg-bg-surface text-fg-primary shadow-sm'
                : 'text-fg-muted hover:text-fg-primary'
            }`}
          >
            <LifeBuoy className="h-3.5 w-3.5" /> Recovery &amp; Alternatives
          </button>
        </div>

        {/* Privacy transparency banner */}
        <div className="flex items-start gap-2.5 rounded-xl border border-status-info/30 bg-status-info/5 p-3 text-xs leading-relaxed text-fg-secondary">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-status-info" />
          <p>
            <strong className="font-semibold text-fg-primary">Privacy-first WebAuthn:</strong>{' '}
            CampusPulse never scans, uploads, or stores fingerprints, face images, or private keys.
            Your device confirms your identity locally and sends only a cryptographic signature.
          </p>
        </div>

        {loading && !status ? (
          <p className="py-6 text-center text-sm text-fg-muted">Checking device capability&hellip;</p>
        ) : tab === 'devices' ? (
          <div className="space-y-4">
            {/* Policy Summary */}
            {status && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-canvas px-3.5 py-2.5 text-xs">
                <span className="text-fg-secondary">
                  Class Policy:{' '}
                  <strong className="font-mono uppercase text-fg-primary">
                    {status.policy.enabled ? status.policy.enrollmentMode : 'OPTIONAL (Disabled)'}
                  </strong>
                </span>
                <span className="font-mono text-[11px] text-fg-muted">
                  {status.policy.requireUserVerification
                    ? 'User Verification Required'
                    : 'User Presence Preferred'}
                </span>
              </div>
            )}

            {/* Compatibility Notice */}
            {capability && (!capability.supported || !capability.platformAuthenticator) && (
              <div className="flex items-start gap-2.5 rounded-xl border border-status-warning/40 bg-status-warning/10 p-3.5 text-xs text-fg-primary">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-status-warning" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    {!capability.supported
                      ? 'WebAuthn is not supported in this browser.'
                      : 'No built-in platform authenticator was detected on this device.'}
                  </p>
                  <p className="text-fg-secondary">
                    Not all devices include biometric sensors. Switch to{' '}
                    <button
                      type="button"
                      onClick={() => setTab('recovery')}
                      className="font-semibold text-accent-bronze underline"
                    >
                      Recovery &amp; Alternatives
                    </button>{' '}
                    to request an approved non-biometric exception.
                  </p>
                </div>
              </div>
            )}

            {/* Enrollment Form */}
            {capability?.supported && (
              <form
                onSubmit={handleEnroll}
                className="space-y-3 rounded-xl border border-border-subtle bg-bg-canvas p-4"
              >
                <div>
                  <label
                    htmlFor="cp-passkey-label"
                    className="block text-xs font-medium text-fg-secondary"
                  >
                    Device Name
                  </label>
                  <input
                    id="cp-passkey-label"
                    required
                    maxLength={64}
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="e.g. School Laptop (Windows Hello)"
                    className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
                  />
                </div>

                {status?.policy.requireConsent && (
                  <label className="flex cursor-pointer items-start gap-2 text-xs text-fg-secondary">
                    <input
                      type="checkbox"
                      checked={consentChecked}
                      onChange={(e) => setConsentChecked(e.target.checked)}
                      className="mt-0.5 rounded border-border-strong"
                    />
                    <span>
                      I understand that enrollment stores a public key linked to my account for
                      attendance verification, and no raw biometric data leaves my device. (Minors
                      may request a parent-approved alternative under Recovery.)
                    </span>
                  </label>
                )}

                {enrollError && (
                  <div className="flex items-start gap-2 rounded-lg border border-status-danger/30 bg-status-danger/10 p-2.5 text-xs text-status-danger">
                    <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{enrollError}</span>
                  </div>
                )}

                <Button type="submit" loading={enrolling} className="w-full">
                  <Fingerprint className="h-4 w-4" /> Enroll Platform Authenticator
                </Button>
              </form>
            )}

            {/* Active Enrolled Credentials */}
            <div className="space-y-2">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-fg-muted">
                Active Authenticators
              </p>
              {activeCreds.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border-strong p-4 text-center text-xs text-fg-muted">
                  No device passkeys enrolled yet.
                </p>
              ) : (
                <div className="divide-y divide-border-subtle rounded-xl border border-border-subtle">
                  {activeCreds.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <Laptop className="h-4 w-4 shrink-0 text-accent-bronze" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-fg-primary">{c.label}</p>
                          <p className="font-mono text-[11px] text-fg-muted">
                            {c.deviceType === 'multiDevice' ? 'Synced Passkey' : 'Bound Device'}
                            {c.lastUsedAt
                              ? ` · Used ${new Date(c.lastUsedAt).toLocaleDateString()}`
                              : ` · Added ${new Date(c.createdAt).toLocaleDateString()}`}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRevoke(c.id, c.label)}
                        aria-label={`Remove ${c.label}`}
                        className="rounded-lg p-1.5 text-status-danger transition-colors hover:bg-status-danger/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {status?.recoveryApproved && (
              <div className="flex items-center gap-2.5 rounded-xl border border-status-success/40 bg-status-success/10 p-3.5 text-xs font-medium text-fg-primary">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-status-success" />
                <span>
                  You have an active approved alternative verification exception. You can mark
                  attendance on authorized school Wi-Fi without a passkey prompt.
                </span>
              </div>
            )}

            <form
              onSubmit={handleRecoverySubmit}
              className="space-y-3 rounded-xl border border-border-subtle bg-bg-canvas p-4"
            >
              <div>
                <label className="block text-xs font-medium text-fg-secondary">Reason</label>
                <select
                  value={reasonType}
                  onChange={(e) => setReasonType(e.target.value as typeof reasonType)}
                  className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
                >
                  <option value="UNSUPPORTED_DEVICE">Device lacks supported authenticator</option>
                  <option value="LOST_DEVICE">Lost or replaced device</option>
                  <option value="ACCESSIBILITY_OPT_OUT">Accessibility accommodation</option>
                  <option value="PARENT_CONSENT_OPT_OUT">Parent / guardian opt-out</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-fg-secondary">Details</label>
                <textarea
                  required
                  minLength={8}
                  maxLength={500}
                  rows={3}
                  value={recoveryNote}
                  onChange={(e) => setRecoveryNote(e.target.value)}
                  placeholder="Briefly explain why you need an administrator-approved alternative..."
                  className="mt-1 w-full rounded-lg border border-border-strong bg-bg-surface p-3 text-sm"
                />
              </div>
              <Button type="submit" loading={submittingRecovery} className="w-full">
                Submit Recovery Request
              </Button>
            </form>

            {status && status.recoveryRequests.length > 0 && (
              <div className="space-y-2">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-fg-muted">
                  Recent Requests
                </p>
                <div className="divide-y divide-border-subtle rounded-xl border border-border-subtle">
                  {status.recoveryRequests.map((r) => (
                    <div key={r.id} className="flex items-start justify-between gap-3 px-4 py-3 text-xs">
                      <div>
                        <p className="font-mono font-medium text-fg-primary">
                          {r.reason_type.replace(/_/g, ' ')}
                        </p>
                        <p className="mt-0.5 text-fg-secondary">{r.note}</p>
                        {r.review_note && (
                          <p className="mt-1 text-fg-muted">Admin note: {r.review_note}</p>
                        )}
                      </div>
                      <StatusBadge status={r.status} />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
