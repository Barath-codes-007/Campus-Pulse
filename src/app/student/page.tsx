'use client';

import React from 'react';
import {
  Bell,
  Calendar as CalendarIcon,
  CheckCircle2,
  Clock,
  Download,
  FilePlus2,
  KeyRound,
  LogOut,
  RefreshCw,
  ShieldAlert,
  Wifi,
  WifiOff,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Fingerprint,
} from 'lucide-react';
import { apiFetch } from '@/lib/client-api';
import {
  formatWebAuthnError,
  performPasskeyAuthentication,
} from '@/lib/webauthn/client';
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import { DeviceVerificationModal } from '@/components/student/DeviceVerificationModal';
import { LoginView } from '@/components/auth/LoginView';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { EmptyState, Skeleton } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useToast } from '@/components/ui/Toast';
import { CampusWorldLoader } from '@/components/three/CampusWorldLoader';
import type { CampusBeaconState } from '@/components/three/CampusWorld';

interface StudentDashboardData {
  school: { name: string; logoUrl: string; timezone: string; academicYear: string };
  student: {
    id: string;
    fullName: string;
    email: string;
    admissionNumber: string;
    rollNumber: string | null;
    avatarUrl: string | null;
    guardianName: string | null;
    className: string;
    sectionName: string;
  };
  today: {
    date: string;
    localTime: string;
    windowState: 'HOLIDAY' | 'NON_WORKING_DAY' | 'BEFORE_OPEN' | 'OPEN_ON_TIME' | 'OPEN_LATE' | 'CLOSED';
    windowMessage: string;
    schedule: { openTime: string; lateTime: string; closeTime: string };
    holiday: { title: string; holiday_type: string } | null;
    record: {
      id: string;
      status: string;
      marked_at: string | null;
      verification_method: string | null;
      source: string;
    } | null;
  };
  network: {
    authorized: boolean;
    networkLabel: string | null;
    verificationMethod: string;
    trustLevel: string;
    reason: string;
  };
  deviceVerification?: {
    policy: {
      enabled: boolean;
      requireUserVerification: boolean;
      enrollmentMode: 'OPTIONAL' | 'RECOMMENDED' | 'REQUIRED';
      allowRecovery: boolean;
      requireConsent: boolean;
    };
    activeCredentialCount: number;
    recoveryApproved: boolean;
    verificationRequiredForMark: boolean;
  };
  monthlySummary: {
    month: string;
    presentDays: number;
    lateDays: number;
    absentDays: number;
    leaveDays: number;
    holidayDays: number;
    attendancePercentage: number;
    calendarRecords: { attendance_date: string; status: string }[];
    holidays: { holiday_date: string; title: string }[];
  };
  recentHistory: {
    id: string;
    attendance_date: string;
    status: string;
    marked_at: string | null;
    source: string;
    correction_reason: string | null;
  }[];
  leaves: {
    id: string;
    start_date: string;
    end_date: string;
    leave_type: string;
    reason: string;
    status: string;
    review_note: string | null;
  }[];
  notifications: {
    id: string;
    title: string;
    message: string;
    type: string;
    is_read: boolean;
    created_at: string;
  }[];
}

export default function StudentPortalPage() {
  const { pushToast } = useToast();
  const [authState, setAuthState] = React.useState<'checking' | 'unauthenticated' | 'authenticated'>('checking');
  const [data, setData] = React.useState<StudentDashboardData | null>(null);
  const [month, setMonth] = React.useState(() => new Date().toISOString().slice(0, 7));
  const [loading, setLoading] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [pendingIdempotencyKey, setPendingIdempotencyKey] = React.useState<string | null>(null);
  const [justMarkedAnim, setJustMarkedAnim] = React.useState(false);

  // Modals / Popovers
  const [notifOpen, setNotifOpen] = React.useState(false);
  const [leaveModalOpen, setLeaveModalOpen] = React.useState(false);
  const [pwModalOpen, setPwModalOpen] = React.useState(false);
  const [deviceModalOpen, setDeviceModalOpen] = React.useState(false);
  const [deviceModalTab, setDeviceModalTab] = React.useState<'devices' | 'recovery'>('devices');
  const [verifyStep, setVerifyStep] = React.useState<string | null>(null);

  // Leave Form
  const [leaveStart, setLeaveStart] = React.useState('');
  const [leaveEnd, setLeaveEnd] = React.useState('');
  const [leaveType, setLeaveType] = React.useState<'MEDICAL' | 'PERSONAL' | 'ACADEMIC'>('MEDICAL');
  const [leaveReason, setLeaveReason] = React.useState('');
  const [leaveSubmitting, setLeaveSubmitting] = React.useState(false);

  // Password Change Form
  const [currPw, setCurrPw] = React.useState('');
  const [newPw, setNewPw] = React.useState('');
  const [pwSaving, setPwSaving] = React.useState(false);

  const loadDashboard = React.useCallback(async (targetMonth = month) => {
    setLoading(true);
    setServerError(null);
    try {
      const res = await apiFetch<StudentDashboardData & { ok?: boolean; error?: string }>(
        `/api/student/dashboard?month=${encodeURIComponent(targetMonth)}`
      );
      if (res.status === 401 || res.status === 403) {
        setAuthState('unauthenticated');
        setData(null);
        return;
      }
      if (!res.ok) {
        setServerError(res.data.error ?? 'Failed to load student dashboard.');
        return;
      }
      setData(res.data);
      setAuthState('authenticated');
    } catch {
      setServerError('Network error while connecting to server.');
      setAuthState((prev) => (prev === 'checking' ? 'unauthenticated' : prev));
    } finally {
      setLoading(false);
    }
  }, [month]);

  React.useEffect(() => {
    loadDashboard(month);
  }, [loadDashboard, month]);

  const handleMarkAttendance = async () => {
    if (submitting) return;
    setSubmitting(true);
    setServerError(null);
    setVerifyStep('Verifying school network...');
    const idempKey =
      pendingIdempotencyKey ??
      `att-${data?.today.date ?? 'today'}-${Math.random().toString(36).slice(2)}-${Date.now()}`;
    setPendingIdempotencyKey(idempKey);

    try {
      let webauthnAssertion: AuthenticationResponseJSON | undefined;

      if (data?.deviceVerification?.verificationRequiredForMark) {
        if (data.deviceVerification.activeCredentialCount === 0) {
          setServerError(
            'Your class requires device verification before check-in. Enroll a passkey or request an approved alternative below.'
          );
          setDeviceModalTab('devices');
          setDeviceModalOpen(true);
          return;
        }

        setVerifyStep('Preparing cryptographic challenge...');
        const chRes = await apiFetch<{
          ok: boolean;
          code?: string;
          message?: string;
          options?: PublicKeyCredentialRequestOptionsJSON;
        }>('/api/student/webauthn/authenticate', { method: 'POST' });

        if (!chRes.ok || !chRes.data.options) {
          setServerError(chRes.data.message ?? 'Could not initiate device verification.');
          pushToast({
            title: 'Verification required',
            message: chRes.data.message ?? 'Unable to start device verification.',
            tone: 'error',
          });
          return;
        }

        setVerifyStep('Confirm on your device...');
        try {
          webauthnAssertion = await performPasskeyAuthentication(chRes.data.options);
        } catch (err) {
          const msg = formatWebAuthnError(err);
          setServerError(msg);
          pushToast({ title: 'Device verification incomplete', message: msg, tone: 'error' });
          return;
        }
      }

      setVerifyStep('Recording attendance...');
      const res = await apiFetch<{
        ok: boolean;
        code: string;
        message: string;
      }>('/api/student/attendance', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempKey },
        body: JSON.stringify({
          idempotencyKey: idempKey,
          ...(webauthnAssertion ? { webauthnAssertion } : {}),
        }),
      });

      if (!res.ok) {
        pushToast({ title: 'Attendance not recorded', message: res.data.message, tone: 'error' });
        await loadDashboard(month);
        return;
      }

      setPendingIdempotencyKey(null);
      setJustMarkedAnim(true);
      setTimeout(() => setJustMarkedAnim(false), 3000);
      pushToast({ title: 'Attendance Confirmed', message: res.data.message, tone: 'success' });
      await loadDashboard(month);
    } catch {
      setServerError('Server unavailable during submission. Retry safely without duplicate entries.');
      pushToast({
        title: 'Server Unavailable',
        message: 'Tap Retry to safely resubmit using your idempotency token.',
        tone: 'error',
      });
    } finally {
      setVerifyStep(null);
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setAuthState('unauthenticated');
    setData(null);
  };

  const handleMarkNotificationsRead = async () => {
    setNotifOpen((prev) => !prev);
    if (data?.notifications.some((n) => !n.is_read)) {
      await apiFetch('/api/student/notifications', { method: 'PATCH' });
      loadDashboard(month);
    }
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLeaveSubmitting(true);
    try {
      const res = await apiFetch<{ ok?: boolean; error?: string }>('/api/student/leaves', {
        method: 'POST',
        body: JSON.stringify({
          startDate: leaveStart,
          endDate: leaveEnd,
          leaveType,
          reason: leaveReason,
        }),
      });
      if (!res.ok) {
        pushToast({ title: 'Request failed', message: res.data.error ?? 'Error', tone: 'error' });
        return;
      }
      pushToast({ title: 'Leave submitted', message: 'Pending faculty review.', tone: 'success' });
      setLeaveModalOpen(false);
      setLeaveReason('');
      loadDashboard(month);
    } finally {
      setLeaveSubmitting(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwSaving(true);
    try {
      const res = await apiFetch<{ ok?: boolean; error?: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: currPw, newPassword: newPw }),
      });
      if (!res.ok) {
        pushToast({ title: 'Update failed', message: res.data.error ?? 'Error', tone: 'error' });
        return;
      }
      pushToast({ title: 'Password changed', message: 'All other sessions signed out.', tone: 'success' });
      setPwModalOpen(false);
      setCurrPw('');
      setNewPw('');
    } finally {
      setPwSaving(false);
    }
  };

  const shiftMonth = (delta: number) => {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1 + delta, 1));
    setMonth(d.toISOString().slice(0, 7));
  };

  if (authState === 'checking') {
    return (
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-12">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (authState === 'unauthenticated') {
    return (
      <LoginView
        portal="student"
        title="Student Portal"
        subtitle="Sign in with your school student credentials"
        onSuccess={() => loadDashboard(month)}
      />
    );
  }

  const unreadCount = data?.notifications.filter((n) => !n.is_read).length ?? 0;
  const todayRecord = data?.today.record;
  const windowOpen =
    data?.today.windowState === 'OPEN_ON_TIME' || data?.today.windowState === 'OPEN_LATE';
  const canMark = Boolean(data && !todayRecord && data.network.authorized && windowOpen);

  // Derive 3D campanile beacon state strictly from authoritative server response
  const beaconState: CampusBeaconState = todayRecord
    ? todayRecord.status === 'LATE'
      ? 'warning'
      : 'verified'
    : data?.network.authorized
      ? windowOpen
        ? 'verified'
        : 'warning'
      : 'restricted';

  // Build calendar cells
  const [calYear, calMonth] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(calYear ?? 2026, calMonth ?? 1, 0)).getUTCDate();
  const firstDayWeekday = new Date(Date.UTC(calYear ?? 2026, (calMonth ?? 1) - 1, 1)).getUTCDay();
  const recordByDate = new Map(
    (data?.monthlySummary.calendarRecords ?? []).map((r) => [r.attendance_date, r.status])
  );
  const holidayByDate = new Map(
    (data?.monthlySummary.holidays ?? []).map((h) => [h.holiday_date, h.title])
  );

  return (
    <div className="min-h-screen bg-bg-canvas pb-16 text-fg-primary">
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src={data?.school.logoUrl ?? '/logo-mark.svg'}
              alt="School Logo"
              className="h-9 w-9 shrink-0"
            />
            <div className="min-w-0">
              <p className="truncate font-display text-base font-semibold leading-tight">
                {data?.school.name ?? 'Student Portal'}
              </p>
              <p className="font-mono text-[11px] uppercase tracking-wider text-fg-muted">
                Student Portal &middot; AY {data?.school.academicYear}
              </p>
            </div>
          </div>

          <div className="relative flex items-center gap-2">
            <button
              type="button"
              onClick={handleMarkNotificationsRead}
              aria-label="Notifications"
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border-subtle bg-bg-surface text-fg-secondary transition-colors hover:border-border-strong hover:bg-bg-subtle hover:text-fg-primary"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-status-danger font-mono text-[10px] font-semibold text-white">
                  {unreadCount}
                </span>
              )}
            </button>
            <ThemeToggle />
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign out"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-surface px-3 text-sm font-medium text-fg-secondary transition-colors hover:border-border-strong hover:bg-bg-subtle hover:text-fg-primary"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-12 z-40 w-80 rounded-xl border border-border-strong bg-bg-elevated p-4 shadow-lg">
                <p className="mb-2.5 font-display text-base font-medium">Notifications</p>
                {data?.notifications.length ? (
                  <div className="max-h-64 space-y-2 overflow-y-auto">
                    {data.notifications.map((n) => (
                      <div key={n.id} className="rounded-lg border border-border-subtle bg-bg-canvas p-3">
                        <p className="text-sm font-medium text-fg-primary">{n.title}</p>
                        <p className="mt-0.5 text-xs text-fg-secondary">{n.message}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="py-4 text-center text-sm text-fg-muted">No notifications yet.</p>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 pt-6 sm:px-6">
        {loading && !data ? (
          <div className="space-y-4">
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-56 w-full" />
          </div>
        ) : data ? (
          <>
            {/* Architectural Welcome Banner + Compact Live 3D Beacon Vignette */}
            <div className="grid gap-5 lg:grid-cols-12">
              <Card className="flex flex-col justify-between p-6 lg:col-span-7">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent-bronze">
                    {data.student.className} &mdash; Section {data.student.sectionName}
                  </p>
                  <h1 className="mt-2 font-display text-3xl font-medium tracking-tight text-fg-primary sm:text-4xl">
                    Welcome back, {data.student.fullName.split(' ')[0]}.
                  </h1>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg-secondary">
                    <span className="font-medium text-fg-primary">{data.student.fullName}</span>
                    <span className="text-border-strong">&bull;</span>
                    <span className="font-mono text-xs tabular-nums text-fg-muted">
                      {data.student.admissionNumber}
                    </span>
                    {data.student.rollNumber && (
                      <>
                        <span className="text-border-strong">&bull;</span>
                        <span className="font-mono text-xs tabular-nums text-fg-muted">
                          Roll #{data.student.rollNumber}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-border-subtle pt-4">
                  <Button variant="secondary" size="sm" onClick={() => setLeaveModalOpen(true)}>
                    <FilePlus2 className="h-4 w-4" /> Apply Leave
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => setPwModalOpen(true)}>
                    <KeyRound className="h-4 w-4" /> Change Password
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setDeviceModalTab('devices');
                      setDeviceModalOpen(true);
                    }}
                  >
                    <Fingerprint className="h-4 w-4" /> Device Verification
                    {data.deviceVerification && data.deviceVerification.activeCredentialCount > 0 && (
                      <span className="ml-1 rounded-full bg-status-success/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-status-success">
                        {data.deviceVerification.activeCredentialCount}
                      </span>
                    )}
                  </Button>
                </div>
              </Card>

              {/* Compact Interactive 3D Campus Beacon Vignette */}
              <div className="relative h-52 overflow-hidden rounded-xl border border-border-subtle bg-bg-surface shadow-xs lg:col-span-5 lg:h-auto lg:min-h-[210px]">
                <CampusWorldLoader variant="vignette" beaconState={beaconState} />
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 p-4"
                  style={{
                    background:
                      'linear-gradient(to top, rgb(var(--bg-surface) / 0.94) 0%, rgb(var(--bg-surface) / 0.55) 60%, transparent 100%)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          beaconState === 'verified'
                            ? 'bg-status-success'
                            : beaconState === 'warning'
                              ? 'bg-status-warning'
                              : 'bg-status-danger'
                        }`}
                      />
                      <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-fg-primary">
                        {todayRecord
                          ? `Verified ${todayRecord.status}`
                          : data.network.authorized
                            ? 'Campus Beacon Active'
                            : 'Off-Campus Network'}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                      3D Status
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Primary Authoritative Attendance Action Card */}
            <Card className="overflow-hidden border-border-strong/70">
              <div className="border-b border-border-subtle bg-bg-subtle/50 px-5 py-3.5 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs tabular-nums text-fg-secondary">
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarIcon className="h-3.5 w-3.5 text-accent-bronze" />
                      {data.today.date}
                    </span>
                    <span className="text-border-strong">&bull;</span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-accent-bronze" />
                      {data.today.localTime}
                    </span>
                    <span className="text-fg-muted">({data.school.timezone})</span>
                  </div>
                  <StatusBadge status={todayRecord?.status ?? 'UNMARKED'} />
                </div>
              </div>

              <div className="space-y-4 p-5 sm:p-6">
                {/* Server-Side Network Indicator */}
                <div
                  className={`flex items-start justify-between gap-3 rounded-xl border p-4 ${
                    data.network.authorized
                      ? 'border-status-success/30 bg-status-success/5'
                      : 'border-status-danger/30 bg-status-danger/5'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {data.network.authorized ? (
                      <div className="relative mt-0.5 shrink-0">
                        <span className="absolute inline-flex h-5 w-5 animate-beacon-ring rounded-full bg-status-success/40" />
                        <Wifi className="relative h-5 w-5 text-status-success" />
                      </div>
                    ) : (
                      <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-status-danger" />
                    )}
                    <div>
                      <p className="text-sm font-semibold text-fg-primary">
                        {data.network.authorized
                          ? `School Wi-Fi Verified${data.network.networkLabel ? ` — ${data.network.networkLabel}` : ''}`
                          : 'Authorized School Wi-Fi Required'}
                      </p>
                      <p className="mt-0.5 text-sm text-fg-secondary">{data.network.reason}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => loadDashboard(month)}
                    aria-label="Re-verify network status"
                    className="rounded-lg border border-border-subtle bg-bg-surface p-2 text-fg-secondary transition-colors hover:bg-bg-subtle hover:text-fg-primary"
                  >
                    <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {/* Attendance Window Info */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-fg-secondary">
                  <span>{data.today.windowMessage}</span>
                  <span className="rounded-md border border-border-subtle bg-bg-canvas px-2.5 py-0.5 font-mono text-xs tabular-nums text-fg-muted">
                    Window {data.today.schedule.openTime}&ndash;{data.today.schedule.closeTime}
                  </span>
                </div>

                {/* Device Verification (WebAuthn Passkey) Status */}
                {data.deviceVerification && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-bg-canvas px-4 py-3 text-xs">
                    <div className="flex items-center gap-2.5 text-fg-secondary">
                      <Fingerprint className="h-4 w-4 shrink-0 text-accent-bronze" />
                      <span>
                        {data.deviceVerification.recoveryApproved
                          ? 'Approved alternative verification exception active.'
                          : data.deviceVerification.verificationRequiredForMark
                            ? data.deviceVerification.activeCredentialCount > 0
                              ? 'Device authentication (WebAuthn) will confirm your check-in.'
                              : 'Enroll a platform passkey or request an approved alternative.'
                            : data.deviceVerification.activeCredentialCount > 0
                              ? `${data.deviceVerification.activeCredentialCount} device passkey enrolled.`
                              : 'Optional: enroll a device passkey for stronger verification.'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDeviceModalTab(
                          data.deviceVerification?.verificationRequiredForMark &&
                            data.deviceVerification.activeCredentialCount === 0
                            ? 'devices'
                            : 'recovery'
                        );
                        setDeviceModalOpen(true);
                      }}
                      className="font-mono text-[11px] font-medium uppercase tracking-wider text-accent-bronze hover:underline"
                    >
                      {data.deviceVerification.activeCredentialCount > 0
                        ? 'Manage / Recovery'
                        : 'Set up / Help'}
                    </button>
                  </div>
                )}

                {verifyStep && (
                  <div className="flex items-center gap-2 rounded-lg border border-accent-bronze/40 bg-accent-bronze-soft/50 px-3.5 py-2 font-mono text-xs text-fg-primary">
                    <RefreshCw className="h-3.5 w-3.5 animate-spin text-accent-bronze" />
                    {verifyStep}
                  </div>
                )}

                {/* Action State */}
                {todayRecord ? (
                  <div
                    className={`flex items-center gap-3.5 rounded-xl border border-status-success/40 bg-status-success/10 p-4 transition-all ${
                      justMarkedAnim ? 'ring-2 ring-status-success/50' : ''
                    }`}
                  >
                    <CheckCircle2 className="h-6 w-6 shrink-0 text-status-success" />
                    <div>
                      <p className="text-base font-semibold text-fg-primary">
                        Attendance Recorded ({todayRecord.status})
                      </p>
                      <p className="mt-0.5 text-sm text-fg-secondary">
                        Authoritative server timestamp:{' '}
                        <span className="font-mono tabular-nums text-fg-primary">
                          {todayRecord.marked_at
                            ? new Date(todayRecord.marked_at).toLocaleTimeString()
                            : 'Recorded'}
                        </span>
                      </p>
                    </div>
                  </div>
                ) : serverError ? (
                  <div className="space-y-3 rounded-xl border border-status-warning/40 bg-status-warning/10 p-4">
                    <div className="flex items-start gap-2.5 text-sm text-fg-primary">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-status-warning" />
                      <span>{serverError}</span>
                    </div>
                    <Button onClick={handleMarkAttendance} loading={submitting} className="w-full" size="lg">
                      <RefreshCw className="h-4 w-4" /> Retry Safely
                    </Button>
                  </div>
                ) : (
                  <Button
                    size="lg"
                    disabled={!canMark}
                    loading={submitting}
                    onClick={handleMarkAttendance}
                    className="min-h-[3.25rem] w-full py-3.5 text-base font-semibold"
                  >
                    <ShieldCheck className="h-5 w-5" />
                    {!data.network.authorized
                      ? 'Connect to School Wi-Fi to Mark Attendance'
                      : !windowOpen
                        ? `Attendance Closed (${data.today.windowState.replace(/_/g, ' ')})`
                        : 'Mark Today’s Attendance'}
                  </Button>
                )}
              </div>
            </Card>

            {/* Monthly Summary Metrics */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <Card className="col-span-2 p-4 sm:col-span-1">
                <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                  Attendance Rate
                </p>
                <p className="mt-1.5 font-display text-3xl font-medium tabular-nums text-fg-primary">
                  {data.monthlySummary.attendancePercentage.toFixed(1)}%
                </p>
              </Card>
              <Card className="p-4">
                <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">Present</p>
                <p className="mt-1.5 font-display text-3xl font-medium tabular-nums text-status-success">
                  {data.monthlySummary.presentDays}
                </p>
              </Card>
              <Card className="p-4">
                <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">Late</p>
                <p className="mt-1.5 font-display text-3xl font-medium tabular-nums text-status-warning">
                  {data.monthlySummary.lateDays}
                </p>
              </Card>
              <Card className="p-4">
                <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">Absent</p>
                <p className="mt-1.5 font-display text-3xl font-medium tabular-nums text-status-danger">
                  {data.monthlySummary.absentDays}
                </p>
              </Card>
              <Card className="p-4">
                <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                  Holiday / Leave
                </p>
                <p className="mt-1.5 font-display text-3xl font-medium tabular-nums text-status-info">
                  {data.monthlySummary.holidayDays + data.monthlySummary.leaveDays}
                </p>
              </Card>
            </div>

            {/* Calendar + History Grid */}
            <div className="grid gap-6 lg:grid-cols-12">
              <Card className="lg:col-span-7">
                <CardHeader
                  title="Attendance Calendar"
                  description={`Monthly view (${month})`}
                  action={
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => shiftMonth(-1)}
                        aria-label="Previous month"
                        className="rounded-lg border border-border-subtle bg-bg-canvas p-1.5 transition-colors hover:bg-bg-subtle"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <span className="min-w-[78px] text-center font-mono text-xs tabular-nums">
                        {month}
                      </span>
                      <button
                        type="button"
                        onClick={() => shiftMonth(1)}
                        aria-label="Next month"
                        className="rounded-lg border border-border-subtle bg-bg-canvas p-1.5 transition-colors hover:bg-bg-subtle"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  }
                />
                <div className="p-4 sm:p-5">
                  <div className="grid grid-cols-7 gap-1.5 text-center font-mono text-[11px] uppercase tracking-wider text-fg-muted">
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                      <div key={d} className="py-1.5">
                        {d}
                      </div>
                    ))}
                    {Array.from({ length: firstDayWeekday }).map((_, i) => (
                      <div key={`empty-${i}`} />
                    ))}
                    {Array.from({ length: daysInMonth }).map((_, idx) => {
                      const dayNum = idx + 1;
                      const dateKey = `${month}-${String(dayNum).padStart(2, '0')}`;
                      const st = recordByDate.get(dateKey);
                      const holidayTitle = holidayByDate.get(dateKey);
                      const toneClass =
                        st === 'PRESENT'
                          ? 'bg-status-success/15 text-status-success border-status-success/40 font-semibold'
                          : st === 'LATE'
                            ? 'bg-status-warning/15 text-status-warning border-status-warning/40 font-semibold'
                            : st === 'ABSENT'
                              ? 'bg-status-danger/15 text-status-danger border-status-danger/40 font-semibold'
                              : st === 'LEAVE'
                                ? 'bg-status-info/15 text-status-info border-status-info/40 font-semibold'
                                : holidayTitle || st === 'HOLIDAY'
                                  ? 'bg-bg-subtle text-fg-secondary border-border-strong'
                                  : 'bg-bg-canvas text-fg-secondary border-border-subtle';
                      return (
                        <div
                          key={dateKey}
                          title={holidayTitle ?? st ?? 'No record'}
                          className={`flex h-10 flex-col items-center justify-center rounded-lg border font-mono text-xs tabular-nums transition-colors ${toneClass}`}
                        >
                          {dayNum}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </Card>

              <Card className="lg:col-span-5">
                <CardHeader
                  title="Recent History"
                  description="Latest server-verified check-ins"
                  action={
                    <a
                      href="/api/student/attendance/export"
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong bg-bg-surface px-3 text-xs font-medium transition-colors hover:bg-bg-subtle"
                    >
                      <Download className="h-3.5 w-3.5" /> CSV
                    </a>
                  }
                />
                <div className="max-h-[340px] divide-y divide-border-subtle overflow-y-auto">
                  {data.recentHistory.length === 0 ? (
                    <div className="p-5">
                      <EmptyState
                        title="No attendance records yet"
                        description="Your daily check-ins will appear here once recorded."
                      />
                    </div>
                  ) : (
                    data.recentHistory.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 px-5 py-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-mono text-xs font-medium tabular-nums text-fg-primary">
                            {item.attendance_date}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-fg-muted">
                            {item.marked_at
                              ? new Date(item.marked_at).toLocaleTimeString()
                              : 'Auto close-out'}{' '}
                            &middot; {item.source.replace(/_/g, ' ')}
                          </p>
                        </div>
                        <StatusBadge status={item.status} />
                      </div>
                    ))
                  )}
                </div>
              </Card>
            </div>

            {data.leaves.length > 0 && (
              <Card>
                <CardHeader title="My Leave Requests" description="Approval status from faculty" />
                <div className="divide-y divide-border-subtle">
                  {data.leaves.map((lv) => (
                    <div
                      key={lv.id}
                      className="flex flex-wrap items-start justify-between gap-4 px-5 py-4 text-sm"
                    >
                      <div>
                        <p className="font-mono text-xs font-semibold tabular-nums text-fg-primary">
                          {lv.start_date} &rarr; {lv.end_date}{' '}
                          <span className="ml-1.5 font-sans font-normal text-fg-muted">
                            ({lv.leave_type})
                          </span>
                        </p>
                        <p className="mt-1 text-fg-secondary">{lv.reason}</p>
                        {lv.review_note && (
                          <p className="mt-0.5 text-xs text-fg-muted">Note: {lv.review_note}</p>
                        )}
                      </div>
                      <StatusBadge status={lv.status} />
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </>
        ) : (
          <Card className="p-8 text-center">
            <p className="text-sm text-fg-secondary">{serverError ?? 'Unable to load dashboard.'}</p>
            <Button className="mt-4" onClick={() => loadDashboard(month)}>
              Retry
            </Button>
          </Card>
        )}
      </main>

      {/* Leave Application Modal */}
      <Modal
        open={leaveModalOpen}
        onClose={() => setLeaveModalOpen(false)}
        title="Apply for Leave"
        description="Approved leave prevents automatic absence marking during the selected dates."
      >
        <form onSubmit={handleSubmitLeave} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-fg-secondary">Start Date *</label>
              <input
                type="date"
                required
                value={leaveStart}
                onChange={(e) => setLeaveStart(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-fg-secondary">End Date *</label>
              <input
                type="date"
                required
                value={leaveEnd}
                onChange={(e) => setLeaveEnd(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-fg-secondary">Leave Type *</label>
            <select
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value as 'MEDICAL' | 'PERSONAL' | 'ACADEMIC')}
              className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 text-sm"
            >
              <option value="MEDICAL">Medical</option>
              <option value="PERSONAL">Personal</option>
              <option value="ACADEMIC">Academic</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-fg-secondary">Reason *</label>
            <textarea
              required
              minLength={5}
              rows={3}
              value={leaveReason}
              onChange={(e) => setLeaveReason(e.target.value)}
              placeholder="Briefly describe the reason for leave"
              className="mt-1 w-full rounded-lg border border-border-strong bg-bg-canvas p-3 text-sm"
            />
          </div>
          <Button type="submit" loading={leaveSubmitting} className="w-full">
            Submit Leave Request
          </Button>
        </form>
      </Modal>

      {/* Device Verification (WebAuthn Passkeys & Recovery) Modal */}
      <DeviceVerificationModal
        open={deviceModalOpen}
        onClose={() => setDeviceModalOpen(false)}
        onUpdated={() => loadDashboard(month)}
        initialTab={deviceModalTab}
      />

      {/* Change Password Modal */}
      <Modal
        open={pwModalOpen}
        onClose={() => setPwModalOpen(false)}
        title="Change Password"
        description="Use at least 8 characters with uppercase, lowercase, and numbers."
      >
        <form onSubmit={handleChangePassword} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-fg-secondary">Current Password</label>
            <input
              type="password"
              required
              value={currPw}
              onChange={(e) => setCurrPw(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-fg-secondary">New Password</label>
            <input
              type="password"
              required
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 text-sm"
            />
          </div>
          <Button type="submit" loading={pwSaving} className="w-full">
            Update Password
          </Button>
        </form>
      </Modal>
    </div>
  );
}
