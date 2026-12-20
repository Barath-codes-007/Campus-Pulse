'use client';

import React from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ExternalLink,
  Fingerprint,
  RefreshCw,
  ScanFace,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { apiFetch } from '@/lib/client-api';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import type {
  BiometricAdapterCatalogEntry,
  BiometricConfigAuditRecord,
  BiometricExceptionRecord,
  BiometricMethod,
  BiometricPolicy,
  BiometricPolicyCase,
  BiometricProviderDescriptor,
  StudentBiometricEnrollmentSummary,
} from '@/lib/biometrics/types';

interface AdminBiometricsOverview {
  ok: boolean;
  policy: BiometricPolicy;
  policyCase: BiometricPolicyCase;
  providers: BiometricProviderDescriptor[];
  adapterCatalog: BiometricAdapterCatalogEntry[];
  studentRecords: StudentBiometricEnrollmentSummary[];
  exceptions: BiometricExceptionRecord[];
  configAudit: BiometricConfigAuditRecord[];
}

interface BrowserCameraProbe {
  checked: boolean;
  status: 'AVAILABLE' | 'UNAVAILABLE';
  count: number;
  reason: string;
}

const ACTIVATION_ERR =
  'Cannot activate this verification method. Required API or hardware is unavailable.';

const POLICY_CASE_LABELS: Record<BiometricPolicyCase, { label: string; detail: string }> = {
  BOTH_DISABLED: {
    label: 'Case D · Standard Rules',
    detail: 'Both biometric methods disabled. Attendance uses school Wi-Fi / gateway attestation.',
  },
  FACE_ONLY: {
    label: 'Case A · Face Required',
    detail: 'Students must complete verified face recognition before attendance is accepted.',
  },
  FINGERPRINT_ONLY: {
    label: 'Case B · Fingerprint Required',
    detail: 'Students must complete verified fingerprint scanning before attendance is accepted.',
  },
  BOTH_REQUIRED: {
    label: 'Case C · Dual Biometric Required',
    detail: 'Students must complete BOTH face and fingerprint verification.',
  },
};

function AvailabilityPill({ available, label }: { available: boolean; label?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
        available
          ? 'border-status-success/40 bg-status-success/10 text-status-success'
          : 'border-status-danger/35 bg-status-danger/5 text-status-danger'
      }`}
    >
      {available ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
      {label ?? (available ? 'AVAILABLE' : 'UNAVAILABLE')}
    </span>
  );
}

export function BiometricManagementTab() {
  const { pushToast } = useToast();
  const [data, setData] = React.useState<AdminBiometricsOverview | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [probing, setProbing] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [search, setSearch] = React.useState('');
  const [activationError, setActivationError] = React.useState<string | null>(null);
  const [policyReason, setPolicyReason] = React.useState('');
  const [browserCam, setBrowserCam] = React.useState<BrowserCameraProbe>({
    checked: false,
    status: 'UNAVAILABLE',
    count: 0,
    reason: 'Run camera check to inspect this admin workstation.',
  });

  // Enrolment modal state
  const [enrolTarget, setEnrolTarget] = React.useState<{
    student: StudentBiometricEnrollmentSummary;
    method: BiometricMethod;
  } | null>(null);
  const [providerRef, setProviderRef] = React.useState('');
  const [identityMethod, setIdentityMethod] = React.useState('In-person school ID badge verified');
  const [consentConfirmed, setConsentConfirmed] = React.useState(false);
  const [enrolReason, setEnrolReason] = React.useState('Authorized admin biometric enrolment');

  // Revoke modal state
  const [revokeTarget, setRevokeTarget] = React.useState<{
    student: StudentBiometricEnrollmentSummary;
    method: BiometricMethod;
  } | null>(null);
  const [revokeReason, setRevokeReason] = React.useState('');

  const load = React.useCallback(async (queryText = search, liveProbe = true) => {
    if (liveProbe) setProbing(true);
    else setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (queryText.trim()) qs.set('search', queryText.trim());
      qs.set('probe', liveProbe ? '1' : '0');
      const res = await apiFetch<AdminBiometricsOverview>(
        `/api/admin/biometrics?${qs.toString()}`
      );
      if (res.ok) setData(res.data);
    } finally {
      setLoading(false);
      setProbing(false);
    }
  }, [search]);

  const checkBrowserCamera = React.useCallback(async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
        setBrowserCam({
          checked: true,
          status: 'UNAVAILABLE',
          count: 0,
          reason: 'Browser MediaDevices API is unavailable on this origin (HTTPS or localhost required).',
        });
        return;
      }
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === 'videoinput');
      if (videoInputs.length > 0) {
        setBrowserCam({
          checked: true,
          status: 'AVAILABLE',
          count: videoInputs.length,
          reason: `${videoInputs.length} video input camera(s) detected by browser.`,
        });
      } else {
        setBrowserCam({
          checked: true,
          status: 'UNAVAILABLE',
          count: 0,
          reason: 'No browser-accessible camera detected on this workstation.',
        });
      }
    } catch (err) {
      setBrowserCam({
        checked: true,
        status: 'UNAVAILABLE',
        count: 0,
        reason: err instanceof Error ? err.message : 'Camera detection failed.',
      });
    }
  }, []);

  React.useEffect(() => {
    load('', false);
    checkBrowserCamera();
  }, [load, checkBrowserCamera]);

  const handleToggleMethod = async (method: BiometricMethod, nextEnabled: boolean) => {
    if (!data) return;
    setActivationError(null);
    const provider = data.providers.find((p) => p.method === method);

    // Pre-validate locally for instant feedback AND enforce strictly on backend
    if (nextEnabled && (!provider || provider.availability !== 'AVAILABLE')) {
      setActivationError(ACTIVATION_ERR);
      pushToast({ title: 'Activation blocked', message: ACTIVATION_ERR, tone: 'error' });
    }

    setSaving(true);
    try {
      const patch =
        method === 'FACE'
          ? { faceVerificationEnabled: nextEnabled }
          : { fingerprintVerificationEnabled: nextEnabled };
      const res = await apiFetch<{ ok: boolean; error?: string; policy?: BiometricPolicy }>(
        '/api/admin/biometrics',
        {
          method: 'PATCH',
          body: JSON.stringify({
            ...patch,
            reason:
              policyReason.trim() ||
              `${nextEnabled ? 'Enabled' : 'Disabled'} ${method.toLowerCase()} verification via Biometric Management`,
          }),
        }
      );
      if (!res.ok) {
        const msg = res.data.error ?? ACTIVATION_ERR;
        setActivationError(msg);
        pushToast({ title: 'Activation blocked', message: msg, tone: 'error' });
        return;
      }
      setPolicyReason('');
      pushToast({
        title: `${method === 'FACE' ? 'Face' : 'Fingerprint'} verification ${nextEnabled ? 'enabled' : 'disabled'}`,
        tone: 'success',
      });
      await load(search, false);
    } finally {
      setSaving(false);
    }
  };

  const handlePolicyPatch = async (patch: Partial<BiometricPolicy>, label: string) => {
    setSaving(true);
    try {
      const res = await apiFetch<{ ok: boolean; error?: string }>('/api/admin/biometrics', {
        method: 'PATCH',
        body: JSON.stringify({
          ...patch,
          reason: policyReason.trim() || `Updated ${label} via Biometric Management`,
        }),
      });
      if (!res.ok) {
        pushToast({ title: 'Policy update blocked', message: res.data.error, tone: 'error' });
        return;
      }
      pushToast({ title: 'Policy updated', tone: 'success' });
      await load(search, false);
    } finally {
      setSaving(false);
    }
  };

  const handleEnrolSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrolTarget) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ ok: boolean; message?: string; error?: string }>(
        '/api/admin/biometrics/enrollments',
        {
          method: 'POST',
          body: JSON.stringify({
            studentId: enrolTarget.student.studentId,
            method: enrolTarget.method,
            providerReference: providerRef.trim(),
            identityVerifiedMethod: identityMethod.trim(),
            consentConfirmed,
            reason: enrolReason.trim(),
          }),
        }
      );
      if (!res.ok) {
        pushToast({
          title: 'Enrolment unavailable',
          message: res.data.message ?? res.data.error ?? 'Provider or hardware unavailable.',
          tone: 'error',
        });
        return;
      }
      pushToast({ title: 'Enrolment saved', message: res.data.message, tone: 'success' });
      setEnrolTarget(null);
      setProviderRef('');
      setConsentConfirmed(false);
      await load(search, false);
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revokeTarget) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ ok: boolean; message?: string; error?: string }>(
        '/api/admin/biometrics/enrollments',
        {
          method: 'DELETE',
          body: JSON.stringify({
            studentId: revokeTarget.student.studentId,
            method: revokeTarget.method,
            reason: revokeReason.trim(),
          }),
        }
      );
      if (!res.ok) {
        pushToast({
          title: 'Revocation failed',
          message: res.data.message ?? res.data.error,
          tone: 'error',
        });
        return;
      }
      pushToast({ title: 'Enrolment revoked', message: res.data.message, tone: 'success' });
      setRevokeTarget(null);
      setRevokeReason('');
      await load(search, false);
    } finally {
      setSaving(false);
    }
  };

  const decideException = async (
    exceptionId: string,
    decision: 'APPROVED' | 'REJECTED' | 'REVOKED'
  ) => {
    setSaving(true);
    try {
      const res = await apiFetch<{ ok: boolean; error?: string }>('/api/admin/biometrics', {
        method: 'POST',
        body: JSON.stringify({
          action: 'review_exception',
          exceptionId,
          decision,
          reviewNote:
            decision === 'APPROVED'
              ? 'Authorized technical/accessibility exception for 30 days.'
              : decision === 'REVOKED'
                ? 'Exception revoked by administrator.'
                : 'Exception declined after review.',
          validDays: decision === 'APPROVED' ? 30 : null,
        }),
      });
      if (!res.ok) {
        pushToast({ title: 'Update failed', message: res.data.error, tone: 'error' });
        return;
      }
      pushToast({ title: `Exception ${decision.toLowerCase()}`, tone: 'success' });
      await load(search, false);
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) {
    return (
      <Card className="p-8 text-sm text-fg-muted">
        Inspecting biometric API adapters, connectivity health, and hardware availability…
      </Card>
    );
  }
  if (!data) return null;

  const faceProvider = data.providers.find((p) => p.method === 'FACE')!;
  const fpProvider = data.providers.find((p) => p.method === 'FINGERPRINT')!;
  const caseMeta = POLICY_CASE_LABELS[data.policyCase];
  const camAvailable =
    browserCam.status === 'AVAILABLE' || faceProvider.hardware.availability === 'AVAILABLE';

  return (
    <div className="space-y-6">
      {/* Header Band */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border-subtle pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent-bronze">
            Admin-Controlled Identity Verification
          </p>
          <h2 className="mt-1 font-display text-2xl font-medium tracking-tight text-fg-primary sm:text-3xl">
            Biometric Management
          </h2>
          <p className="mt-0.5 text-sm text-fg-secondary">
            Real provider health checks, hardware scanner detection, student enrolment governance,
            and immutable audit logging. Students cannot independently register biometrics.
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          loading={probing}
          onClick={() => {
            load(search, true);
            checkBrowserCamera();
          }}
        >
          <RefreshCw className="h-3.5 w-3.5" /> Re-check API &amp; Hardware
        </Button>
      </div>

      {/* Active Policy Banner + Exact Activation Error */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border-subtle bg-bg-surface px-5 py-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-accent-bronze">
            Active Attendance Policy
          </p>
          <p className="mt-0.5 text-sm font-semibold text-fg-primary">{caseMeta.label}</p>
          <p className="text-xs text-fg-secondary">{caseMeta.detail}</p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <input
            type="text"
            value={policyReason}
            onChange={(e) => setPolicyReason(e.target.value)}
            placeholder="Audit reason for config change (optional)"
            className="h-9 w-64 rounded-lg border border-border-strong bg-bg-canvas px-3 text-xs text-fg-primary placeholder:text-fg-muted"
          />
        </div>
      </div>

      {activationError && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-status-danger/45 bg-status-danger/5 p-4 text-sm text-fg-primary"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-status-danger" />
          <div>
            <p className="font-semibold text-status-danger">{activationError}</p>
            <p className="mt-0.5 text-xs text-fg-secondary">
              The verification setting was NOT activated. Configure a verified provider and
              compatible hardware below, then re-run the live health check.
            </p>
          </div>
        </div>
      )}

      {/* A. Face Verification & B. Fingerprint Verification */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* A. FACE VERIFICATION */}
        <Card className="flex flex-col justify-between p-5">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-bg-canvas">
                  <ScanFace className="h-5 w-5 text-accent-bronze" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-medium text-fg-primary">
                    A. Face Verification
                  </h3>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                    Adapter: {faceProvider.adapterKind}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={saving}
                aria-label="Toggle Face Verification"
                aria-pressed={data.policy.faceVerificationEnabled}
                onClick={() => handleToggleMethod('FACE', !data.policy.faceVerificationEnabled)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors disabled:opacity-50 ${
                  data.policy.faceVerificationEnabled
                    ? 'border-status-success bg-status-success'
                    : 'border-border-strong bg-bg-subtle'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    data.policy.faceVerificationEnabled ? 'translate-x-5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="mt-4 space-y-2 rounded-lg border border-border-subtle bg-bg-canvas p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-medium text-fg-secondary">Face API</span>
                <AvailabilityPill available={faceProvider.availability === 'AVAILABLE'} />
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-medium text-fg-secondary">
                  <Camera className="h-3.5 w-3.5" /> Camera
                </span>
                <AvailabilityPill available={camAvailable} />
              </div>
              <div className="flex items-center justify-between">
                <span className="font-medium text-fg-secondary">Provider Connectivity</span>
                <span className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                  {faceProvider.connectivityVerified ? 'VERIFIED' : 'NOT CONNECTED'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-medium text-fg-secondary">Capabilities</span>
                <span className="font-mono text-[10px] text-fg-muted">
                  Enrol: {faceProvider.capabilities.enrollment ? 'YES' : 'NO'} &middot; Verify:{' '}
                  {faceProvider.capabilities.verification ? 'YES' : 'NO'} &middot; Liveness:{' '}
                  {faceProvider.capabilities.livenessDetection ? 'YES' : 'NO'}
                </span>
              </div>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-fg-secondary">
              <span className="font-semibold text-fg-primary">Reason: </span>
              {faceProvider.reason ?? faceProvider.statusMessage}
            </p>
            <p className="mt-1 text-[11px] text-fg-muted">
              Workstation camera check: {browserCam.reason}
            </p>

            {faceProvider.capabilities.missingRequirements.length > 0 && (
              <div className="mt-3 rounded-lg border border-status-warning/30 bg-status-warning/5 p-3">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-status-warning">
                  Missing Requirements
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-fg-secondary">
                  {faceProvider.capabilities.missingRequirements.map((req) => (
                    <li key={req}>{req}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-border-subtle pt-3 text-[11px] text-fg-muted">
            <a
              href={faceProvider.capabilities.officialDocsUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-brand-primary hover:underline"
            >
              Official Docs <ExternalLink className="h-3 w-3" />
            </a>
            <span className="font-mono uppercase tracking-wider">
              Setting: {data.policy.faceVerificationEnabled ? 'ENABLED' : 'DISABLED'}
            </span>
          </div>
        </Card>

        {/* B. FINGERPRINT VERIFICATION */}
        <Card className="flex flex-col justify-between p-5">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-bg-canvas">
                  <Fingerprint className="h-5 w-5 text-accent-bronze" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-medium text-fg-primary">
                    B. Fingerprint Verification
                  </h3>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                    Adapter: {fpProvider.adapterKind}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={saving}
                aria-label="Toggle Fingerprint Verification"
                aria-pressed={data.policy.fingerprintVerificationEnabled}
                onClick={() =>
                  handleToggleMethod('FINGERPRINT', !data.policy.fingerprintVerificationEnabled)
                }
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors disabled:opacity-50 ${
                  data.policy.fingerprintVerificationEnabled
                    ? 'border-status-success bg-status-success'
                    : 'border-border-strong bg-bg-subtle'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    data.policy.fingerprintVerificationEnabled ? 'translate-x-5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="mt-4 space-y-2 rounded-lg border border-border-subtle bg-bg-canvas p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-medium text-fg-secondary">Fingerprint API</span>
                <AvailabilityPill available={fpProvider.availability === 'AVAILABLE'} />
              </div>
              <div className="flex items-center justify-between">
                <span className="font-medium text-fg-secondary">Fingerprint Scanner</span>
                <AvailabilityPill available={fpProvider.hardware.availability === 'AVAILABLE'} />
              </div>
              <div className="flex items-center justify-between">
                <span className="font-medium text-fg-secondary">Windows Biometric Service</span>
                <span className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                  {fpProvider.hardware.serviceStatus ?? 'NOT DETECTED'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-medium text-fg-secondary">Connected Hardware</span>
                <span className="font-mono text-[10px] text-fg-muted">
                  {fpProvider.hardware.detectedDevices.length > 0
                    ? fpProvider.hardware.detectedDevices.join(', ')
                    : 'None detected'}
                </span>
              </div>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-fg-secondary">
              <span className="font-semibold text-fg-primary">Reason: </span>
              {fpProvider.reason ?? fpProvider.statusMessage}
            </p>
            <p className="mt-1 text-[11px] text-fg-muted">
              Note: Web browsers cannot directly access arbitrary laptop fingerprint templates;
              certified USB scanners require a local SDK/client bridge.
            </p>

            {fpProvider.capabilities.missingRequirements.length > 0 && (
              <div className="mt-3 rounded-lg border border-status-warning/30 bg-status-warning/5 p-3">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-status-warning">
                  Missing Requirements
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-fg-secondary">
                  {fpProvider.capabilities.missingRequirements.map((req) => (
                    <li key={req}>{req}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-border-subtle pt-3 text-[11px] text-fg-muted">
            <a
              href={fpProvider.capabilities.officialDocsUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-brand-primary hover:underline"
            >
              Official Docs <ExternalLink className="h-3 w-3" />
            </a>
            <span className="font-mono uppercase tracking-wider">
              Setting: {data.policy.fingerprintVerificationEnabled ? 'ENABLED' : 'DISABLED'}
            </span>
          </div>
        </Card>
      </div>

      {/* Privacy & Policy Switches */}
      <Card>
        <CardHeader
          title="Governance & Privacy Safeguards"
          description="No raw face photographs or fingerprint images are ever stored in PostgreSQL or exposed to frontend JavaScript."
        />
        <div className="divide-y divide-border-subtle">
          {[
            {
              key: 'requireExplicitConsent' as const,
              label: 'Require Explicit Consent Prior to Collection',
              desc: 'Blocks enrolment and verification unless student/guardian consent is recorded.',
              value: data.policy.requireExplicitConsent,
            },
            {
              key: 'allowAlternativeVerification' as const,
              label: 'Allow Audited Exception Workflow',
              desc: 'Permits authorized exceptions for accessibility, medical, or hardware outage cases.',
              value: data.policy.allowAlternativeVerification,
            },
          ].map((item) => (
            <div key={item.key} className="flex items-center justify-between gap-4 px-5 py-3.5">
              <div>
                <p className="text-sm font-medium text-fg-primary">{item.label}</p>
                <p className="text-xs text-fg-muted">{item.desc}</p>
              </div>
              <button
                type="button"
                disabled={saving}
                aria-pressed={item.value}
                onClick={() => handlePolicyPatch({ [item.key]: !item.value }, item.label)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                  item.value
                    ? 'border-status-success bg-status-success'
                    : 'border-border-strong bg-bg-subtle'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    item.value ? 'translate-x-5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          ))}
        </div>
      </Card>

      {/* C. Student Biometric Records */}
      <Card>
        <CardHeader
          title="C. Student Biometric Records"
          description="Admin-controlled enrolment statuses pulled live from the student database. Raw biometric images and templates are never displayed."
          action={
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-fg-muted" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  const v = e.target.value;
                  setSearch(v);
                  load(v, false);
                }}
                placeholder="Search student or ID…"
                className="h-8 w-52 rounded-lg border border-border-strong bg-bg-canvas pl-8 pr-2.5 text-xs text-fg-primary placeholder:text-fg-muted"
              />
            </div>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-y border-border-subtle bg-bg-subtle/50 font-mono text-[10px] uppercase tracking-wider text-fg-muted">
              <tr>
                <th className="px-4 py-3">Student ID</th>
                <th className="px-4 py-3">Student Name</th>
                <th className="px-4 py-3">Face Enrolment</th>
                <th className="px-4 py-3">Fingerprint Enrolment</th>
                <th className="px-4 py-3">Last Update</th>
                <th className="px-4 py-3">Verification</th>
                <th className="px-4 py-3 text-right">Admin Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {data.studentRecords.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-fg-muted">
                    No matching student records found.
                  </td>
                </tr>
              ) : (
                data.studentRecords.map((stu) => (
                  <tr key={stu.studentId} className="hover:bg-bg-subtle/30">
                    <td className="px-4 py-3 font-mono text-[11px] font-medium text-fg-primary">
                      {stu.admissionNumber}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-fg-primary">{stu.studentName}</p>
                      <p className="text-[11px] text-fg-muted">
                        {stu.className} &middot; Sec {stu.sectionName}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-fg-secondary">
                        {stu.faceStatus.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-fg-secondary">
                        {stu.fingerprintStatus.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] tabular-nums text-fg-muted">
                      {stu.lastEnrolmentUpdate
                        ? new Date(stu.lastEnrolmentUpdate).toLocaleDateString()
                        : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-fg-secondary">
                        {stu.overallVerificationStatus.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setEnrolTarget({ student: stu, method: 'FACE' });
                            setProviderRef('');
                            setConsentConfirmed(stu.faceConsentGranted);
                          }}
                        >
                          <UserPlus className="h-3 w-3" />{' '}
                          {stu.faceStatus === 'ACTIVE' ? 'Update Face' : 'Enrol Face'}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setEnrolTarget({ student: stu, method: 'FINGERPRINT' });
                            setProviderRef('');
                            setConsentConfirmed(stu.fingerprintConsentGranted);
                          }}
                        >
                          <Fingerprint className="h-3 w-3" />{' '}
                          {stu.fingerprintStatus === 'ACTIVE' ? 'Update FP' : 'Enrol FP'}
                        </Button>
                        {(stu.faceStatus === 'ACTIVE' || stu.fingerprintStatus === 'ACTIVE') && (
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() =>
                              setRevokeTarget({
                                student: stu,
                                method: stu.faceStatus === 'ACTIVE' ? 'FACE' : 'FINGERPRINT',
                              })
                            }
                          >
                            <Trash2 className="h-3 w-3" /> Revoke
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Supported Official Provider Adapter Catalog */}
      <Card>
        <CardHeader
          title="Registered Provider Adapters"
          description="Vendor-agnostic adapter architecture — configure official API credentials and hardware drivers via server environment variables."
        />
        <div className="grid gap-3 p-5 md:grid-cols-2 lg:grid-cols-3">
          {data.adapterCatalog.map((ad) => (
            <div
              key={ad.adapterId}
              className="rounded-lg border border-border-subtle bg-bg-canvas p-3.5 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold text-fg-primary">{ad.displayName}</p>
                <span className="shrink-0 font-mono text-[9px] uppercase tracking-wider text-fg-muted">
                  {ad.method}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-fg-secondary">
                {ad.hardwareRequirement}
              </p>
              <p className="mt-2 font-mono text-[10px] text-fg-muted">
                Env: {ad.requiredEnvVars.join(', ')}
              </p>
              {ad.sdkPackage && (
                <p className="mt-0.5 font-mono text-[10px] text-accent-bronze">
                  SDK: {ad.sdkPackage}
                </p>
              )}
              <a
                href={ad.officialDocsUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-brand-primary hover:underline"
              >
                Documentation <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          ))}
        </div>
      </Card>

      {/* Exceptions Queue */}
      <Card>
        <CardHeader
          title="Authorized Exception Workflow"
          description="Audited technical, medical, or accessibility exceptions — mandatory verification is never silently bypassed."
        />
        {data.exceptions.length === 0 ? (
          <div className="flex items-center justify-center gap-2 p-8 text-sm text-fg-muted">
            <ShieldCheck className="h-4 w-4 text-status-success" />
            No alternative verification requests pending.
          </div>
        ) : (
          <div className="divide-y divide-border-subtle">
            {data.exceptions.map((ex) => (
              <div
                key={ex.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-fg-primary">
                      {ex.studentName ?? 'Student'}
                    </span>
                    <span className="font-mono text-[11px] text-fg-muted">
                      {ex.admissionNumber} &middot; {ex.className}
                    </span>
                    <StatusBadge status={ex.status} />
                  </div>
                  <p className="mt-1 font-mono text-[11px] uppercase tracking-wider text-accent-bronze">
                    {ex.reasonType.replace(/_/g, ' ')}
                  </p>
                  <p className="mt-0.5 text-xs text-fg-secondary">{ex.note}</p>
                </div>
                <div className="flex items-center gap-2">
                  {ex.status === 'PENDING' && (
                    <>
                      <Button
                        size="sm"
                        disabled={saving}
                        onClick={() => decideException(ex.id, 'APPROVED')}
                      >
                        Approve (30d)
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={saving}
                        onClick={() => decideException(ex.id, 'REJECTED')}
                      >
                        Decline
                      </Button>
                    </>
                  )}
                  {ex.status === 'APPROVED' && (
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={saving}
                      onClick={() => decideException(ex.id, 'REVOKED')}
                    >
                      Revoke
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Configuration Audit History */}
      <Card>
        <CardHeader
          title="Biometric Configuration Audit Log"
          description="Immutable record of administrator ID, setting changed, previous value, new value, timestamp, and reason."
        />
        {data.configAudit.length === 0 ? (
          <p className="p-6 text-center text-xs text-fg-muted">
            No configuration changes recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-y border-border-subtle bg-bg-subtle/50 font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                <tr>
                  <th className="px-4 py-2.5">Timestamp</th>
                  <th className="px-4 py-2.5">Administrator</th>
                  <th className="px-4 py-2.5">Setting</th>
                  <th className="px-4 py-2.5">Change</th>
                  <th className="px-4 py-2.5">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {data.configAudit.map((entry) => (
                  <tr key={entry.id}>
                    <td className="px-4 py-2.5 font-mono text-[10px] tabular-nums text-fg-muted">
                      {new Date(entry.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="font-medium text-fg-primary">
                        {entry.adminName ?? entry.adminRole}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[10px] text-fg-secondary">
                      {entry.settingChanged}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[10px]">
                      <span className="text-fg-muted">{entry.previousValue}</span> →{' '}
                      <span className="font-semibold text-fg-primary">{entry.newValue}</span>
                    </td>
                    <td className="px-4 py-2.5 text-fg-secondary">{entry.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Admin Enrolment Modal */}
      <Modal
        open={Boolean(enrolTarget)}
        onClose={() => setEnrolTarget(null)}
        title={
          enrolTarget
            ? `Admin ${enrolTarget.method === 'FACE' ? 'Face' : 'Fingerprint'} Enrolment`
            : 'Biometric Enrolment'
        }
        description={
          enrolTarget
            ? `Student: ${enrolTarget.student.studentName} (${enrolTarget.student.admissionNumber})`
            : ''
        }
      >
        {enrolTarget &&
          (() => {
            const p = enrolTarget.method === 'FACE' ? faceProvider : fpProvider;
            const available = p.availability === 'AVAILABLE';
            return (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2 rounded-lg border border-border-subtle bg-bg-canvas p-3 text-xs">
                  <div>
                    <p className="font-semibold text-fg-primary">{p.displayName}</p>
                    <p className="mt-0.5 text-fg-secondary">
                      {p.reason ?? p.statusMessage}
                    </p>
                  </div>
                  <AvailabilityPill available={available} />
                </div>

                {!available ? (
                  <div className="rounded-lg border border-status-warning/40 bg-status-warning/5 p-3.5 text-xs text-fg-secondary">
                    <p className="font-semibold text-fg-primary">
                      Enrolment is UNAVAILABLE — no fake scans or mock enrolments permitted
                    </p>
                    <p className="mt-1">
                      Connect the approved provider/SDK and hardware below, then click{' '}
                      <strong>Re-check API &amp; Hardware</strong>.
                    </p>
                    <ul className="mt-2 list-disc space-y-1 pl-4">
                      {p.capabilities.missingRequirements.map((req) => (
                        <li key={req}>{req}</li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <form onSubmit={handleEnrolSubmit} className="space-y-3 text-xs">
                    <div>
                      <label className="block font-medium text-fg-secondary">
                        Provider-managed opaque enrolment reference ID
                      </label>
                      <input
                        required
                        minLength={6}
                        maxLength={256}
                        value={providerRef}
                        onChange={(e) => setProviderRef(e.target.value)}
                        placeholder="e.g. prov_ref_8a4f2c9b..."
                        className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 font-mono text-xs"
                      />
                      <p className="mt-1 text-[10px] text-fg-muted">
                        Stored AES-256-GCM encrypted. Never enter base64 photos or raw templates.
                      </p>
                    </div>
                    <div>
                      <label className="block font-medium text-fg-secondary">
                        Student identity validation method
                      </label>
                      <input
                        required
                        minLength={3}
                        value={identityMethod}
                        onChange={(e) => setIdentityMethod(e.target.value)}
                        className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-fg-secondary">Audit reason</label>
                      <input
                        required
                        minLength={3}
                        value={enrolReason}
                        onChange={(e) => setEnrolReason(e.target.value)}
                        className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 text-xs"
                      />
                    </div>
                    <label className="flex items-start gap-2 pt-1 text-fg-secondary">
                      <input
                        type="checkbox"
                        checked={consentConfirmed}
                        onChange={(e) => setConsentConfirmed(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        I confirm valid biometric consent has been collected and this student&apos;s
                        identity was verified prior to enrolment.
                      </span>
                    </label>
                    <div className="flex justify-end gap-2 pt-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setEnrolTarget(null)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        size="sm"
                        loading={saving}
                        disabled={!consentConfirmed || providerRef.trim().length < 6}
                      >
                        Save Enrolment Reference
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            );
          })()}
      </Modal>

      {/* Revoke Enrolment Modal */}
      <Modal
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        title="Revoke Biometric Enrolment"
        description={
          revokeTarget
            ? `Purge stored reference for ${revokeTarget.student.studentName} (${revokeTarget.student.admissionNumber}).`
            : ''
        }
      >
        {revokeTarget && (
          <form onSubmit={handleRevokeSubmit} className="space-y-3 text-xs">
            <div>
              <label className="block font-medium text-fg-secondary">Method to revoke</label>
              <select
                value={revokeTarget.method}
                onChange={(e) =>
                  setRevokeTarget({
                    ...revokeTarget,
                    method: e.target.value as BiometricMethod,
                  })
                }
                className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 text-xs"
              >
                <option value="FACE">Face Enrolment</option>
                <option value="FINGERPRINT">Fingerprint Enrolment</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-fg-secondary">Revocation reason</label>
              <input
                required
                minLength={3}
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                placeholder="e.g. Consent withdrawn / replacement enrolment requested"
                className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setRevokeTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="danger" size="sm" loading={saving}>
                Revoke &amp; Delete Reference
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
