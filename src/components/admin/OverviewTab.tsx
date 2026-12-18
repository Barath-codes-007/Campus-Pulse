'use client';

import React from 'react';
import { Play, ShieldAlert, Users, UserCheck, UserX, Clock, Percent } from 'lucide-react';
import { apiFetch } from '@/lib/client-api';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { ClassComparisonBars, DailyTrendChart, type DailyTrendPoint } from '@/components/ui/Charts';
import { Skeleton } from '@/components/ui/Feedback';
import { useToast } from '@/components/ui/Toast';
import { CampusIsometricSvg } from '@/components/illustrations/CampusIsometricSvg';

export interface OverviewPayload {
  school: { name: string; logoUrl: string; timezone: string; academicYear: string };
  today: string;
  kpis: {
    totalStudents: number;
    presentToday: number;
    lateToday: number;
    absentToday: number;
    leaveToday: number;
    pendingVerification: number;
    overallPercentage: number;
  };
  classStats: {
    classId: string;
    className: string;
    totalStudents: number;
    presentCount: number;
    lateCount: number;
    absentCount: number;
    percentage: number;
  }[];
  dailyTrend: DailyTrendPoint[];
  recentActivity: {
    id: string;
    student_name: string;
    admission_number: string;
    class_name: string;
    section_name: string;
    status: string;
    source: string;
    marked_at: string | null;
    attendance_date: string;
  }[];
  securityAlerts: {
    id: string;
    action: string;
    status: string;
    ip_address: string | null;
    created_at: string;
  }[];
}

export function OverviewTab({
  role,
  onNavigate,
}: {
  role: string;
  onNavigate: (tab: string) => void;
}) {
  const { pushToast } = useToast();
  const [data, setData] = React.useState<OverviewPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [runningJob, setRunningJob] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<OverviewPayload & { ok: boolean }>('/api/admin/overview');
      if (res.ok) setData(res.data);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleRunCloseout = async () => {
    setRunningJob(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        result?: { absentsMarked: number; leavesMarked: number; skippedReason?: string };
      }>('/api/jobs/process-attendance', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      if (res.ok && res.data.result) {
        const r = res.data.result;
        pushToast({
          title: 'Attendance Close-out Completed',
          message: r.skippedReason
            ? r.skippedReason
            : `Marked ${r.leavesMarked} leaves and ${r.absentsMarked} absent records.`,
          tone: 'success',
        });
        load();
      } else {
        pushToast({ title: 'Job failed', message: 'Could not run close-out job.', tone: 'error' });
      }
    } finally {
      setRunningJob(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* Subtle Architectural Operations Header Band */}
      <Card className="overflow-hidden border-border-strong/60">
        <div className="grid items-center md:grid-cols-12">
          <div className="space-y-2 p-6 md:col-span-8">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent-bronze">
              {data.school.name} &middot; AY {data.school.academicYear}
            </p>
            <h2 className="font-display text-2xl font-medium tracking-tight text-fg-primary sm:text-3xl">
              Daily Operations Overview
            </h2>
            <p className="text-sm text-fg-secondary">
              School date <span className="font-mono tabular-nums text-fg-primary">{data.today}</span>{' '}
              &middot; Timezone <span className="font-mono text-fg-primary">{data.school.timezone}</span>
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <Button variant="secondary" size="sm" onClick={() => onNavigate('attendance')}>
                Correct Attendance
              </Button>
              {(role === 'SUPER_ADMIN' || role === 'ADMIN') && (
                <Button size="sm" loading={runningJob} onClick={handleRunCloseout}>
                  <Play className="h-3.5 w-3.5" /> Run Close-out Job
                </Button>
              )}
            </div>
          </div>
          <div className="hidden h-full border-l border-border-subtle bg-bg-canvas md:col-span-4 md:block">
            <CampusIsometricSvg
              beaconState={data.securityAlerts.length > 0 ? 'warning' : 'verified'}
              className="h-full max-h-44 w-full object-cover"
            />
          </div>
        </div>
      </Card>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-5">
          <div className="flex items-center justify-between text-fg-muted">
            <span className="font-mono text-[10px] uppercase tracking-wider">Enrolled</span>
            <Users className="h-4 w-4 text-accent-bronze" />
          </div>
          <p className="mt-2 font-display text-3xl font-medium tabular-nums text-fg-primary">
            {data.kpis.totalStudents}
          </p>
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between text-fg-muted">
            <span className="font-mono text-[10px] uppercase tracking-wider">Present Today</span>
            <UserCheck className="h-4 w-4 text-status-success" />
          </div>
          <p className="mt-2 font-display text-3xl font-medium tabular-nums text-fg-primary">
            {data.kpis.presentToday}{' '}
            <span className="font-mono text-xs font-medium text-status-warning">
              +{data.kpis.lateToday} late
            </span>
          </p>
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between text-fg-muted">
            <span className="font-mono text-[10px] uppercase tracking-wider">Absent Today</span>
            <UserX className="h-4 w-4 text-status-danger" />
          </div>
          <p className="mt-2 font-display text-3xl font-medium tabular-nums text-status-danger">
            {data.kpis.absentToday}
          </p>
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between text-fg-muted">
            <span className="font-mono text-[10px] uppercase tracking-wider">Pending</span>
            <Clock className="h-4 w-4 text-status-warning" />
          </div>
          <p className="mt-2 font-display text-3xl font-medium tabular-nums text-fg-primary">
            {data.kpis.pendingVerification}
          </p>
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between text-fg-muted">
            <span className="font-mono text-[10px] uppercase tracking-wider">Daily Rate</span>
            <Percent className="h-4 w-4 text-status-info" />
          </div>
          <p className="mt-2 font-display text-3xl font-medium tabular-nums text-status-success">
            {data.kpis.overallPercentage.toFixed(1)}%
          </p>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader
            title="14-Day Attendance Trend"
            description="Present, Late, and Absent distribution across school days"
          />
          <div className="p-5">
            <DailyTrendChart data={data.dailyTrend} />
          </div>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader
            title="Class-wise Attendance"
            description="Today’s server-verified rate per class"
          />
          <div className="p-5">
            <ClassComparisonBars classes={data.classStats} />
          </div>
        </Card>
      </div>

      {/* Activity & Security Alerts */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Recent Attendance Activity"
            description="Latest verified student check-ins & updates"
          />
          <div className="divide-y divide-border-subtle">
            {data.recentActivity.length === 0 ? (
              <p className="p-6 text-center text-sm text-fg-muted">No recent activity.</p>
            ) : (
              data.recentActivity.map((act) => (
                <div key={act.id} className="flex items-center justify-between gap-3 px-5 py-3.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-fg-primary">
                      {act.student_name}{' '}
                      <span className="font-mono text-[11px] text-fg-muted">
                        ({act.admission_number})
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-fg-muted">
                      {act.class_name} {act.section_name} &middot;{' '}
                      <span className="font-mono tabular-nums">{act.attendance_date}</span>
                    </p>
                  </div>
                  <StatusBadge status={act.status} />
                </div>
              ))
            )}
          </div>
        </Card>

        {role !== 'TEACHER' && (
          <Card>
            <CardHeader
              title="Security Alerts"
              description="Recent blocked network attempts & auth failures"
              action={
                <Button variant="ghost" size="sm" onClick={() => onNavigate('security')}>
                  View All
                </Button>
              }
            />
            <div className="divide-y divide-border-subtle">
              {data.securityAlerts.length === 0 ? (
                <div className="flex items-center justify-center gap-2 p-8 text-sm text-fg-muted">
                  <ShieldAlert className="h-4 w-4 text-status-success" />
                  No recent security anomalies detected.
                </div>
              ) : (
                data.securityAlerts.map((alert) => (
                  <div key={alert.id} className="flex items-center justify-between gap-3 px-5 py-3.5 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-medium text-fg-primary">
                        {alert.action}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] tabular-nums text-fg-muted">
                        IP: {alert.ip_address ?? 'unknown'} &middot;{' '}
                        {new Date(alert.created_at).toLocaleString()}
                      </p>
                    </div>
                    <StatusBadge status={alert.status} />
                  </div>
                ))
              )}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
