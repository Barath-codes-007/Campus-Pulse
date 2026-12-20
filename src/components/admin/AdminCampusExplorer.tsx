'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import {
  ArrowRight,
  Building2,
  Compass,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Users,
  Wifi,
} from 'lucide-react';
import {
  ADMIN_ZONE_PRESETS,
  type AdminCampusZoneId,
} from '@/components/three/AdminCampusCanvas';
import type { MoodId } from '@/components/three/sceneLedger';
import type { OverviewPayload } from './OverviewTab';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/Badge';

const AdminCampusCanvas = dynamic(
  () => import('@/components/three/AdminCampusCanvas').then((m) => m.AdminCampusCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-[#101A1D] font-mono text-xs uppercase tracking-widest text-[#C9D2D1]">
        Loading 3D Architectural Campus…
      </div>
    ),
  }
);

const MOOD_CHOICES: { id: MoodId; label: string }[] = [
  { id: 'morning', label: 'Morning' },
  { id: 'noon', label: 'Midday' },
  { id: 'dawn', label: 'Dawn' },
  { id: 'twilight', label: 'Twilight' },
];

export interface AdminCampusExplorerProps {
  data: OverviewPayload;
  role: string;
  onNavigate: (tab: string) => void;
}

export function AdminCampusExplorer({ data, role, onNavigate }: AdminCampusExplorerProps) {
  const [selectedZone, setSelectedZone] = React.useState<AdminCampusZoneId>('overview');
  const [mood, setMood] = React.useState<MoodId>('morning');
  const [resetSignal, setResetSignal] = React.useState(0);

  const activePreset =
    ADMIN_ZONE_PRESETS.find((z) => z.id === selectedZone) ?? ADMIN_ZONE_PRESETS[0]!;

  // Split REAL classes from backend cleanly across West & East academic wings (zero fabricated numbers!)
  const splitIdx = Math.ceil(data.classStats.length / 2);
  const westClasses = data.classStats.slice(0, splitIdx);
  const eastClasses = data.classStats.slice(splitIdx);
  const alertCount = data.securityAlerts.length;
  const beaconState = alertCount > 0 ? 'warning' : 'verified';

  const renderZoneDetails = () => {
    if (selectedZone === 'colonnade' || selectedZone === 'east_wing') {
      const wingClasses = selectedZone === 'colonnade' ? westClasses : eastClasses;
      const wingStudents = wingClasses.reduce((sum, c) => sum + c.totalStudents, 0);
      const wingPresent = wingClasses.reduce((sum, c) => sum + c.presentCount + c.lateCount, 0);
      const wingRate = wingStudents > 0 ? ((wingPresent / wingStudents) * 100).toFixed(1) : '0.0';

      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-lg border border-border-subtle bg-bg-canvas p-3">
              <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                Enrolled
              </p>
              <p className="mt-1 font-display text-2xl font-medium tabular-nums text-fg-primary">
                {wingStudents}
              </p>
            </div>
            <div className="rounded-lg border border-border-subtle bg-bg-canvas p-3">
              <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                Wing Rate
              </p>
              <p className="mt-1 font-display text-2xl font-medium tabular-nums text-status-success">
                {wingRate}%
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
              Assigned Classes (Live DB)
            </p>
            {wingClasses.length === 0 ? (
              <p className="rounded-lg border border-border-subtle bg-bg-canvas p-3 text-xs text-fg-muted">
                No classes currently mapped to this wing.
              </p>
            ) : (
              wingClasses.map((cls) => (
                <div
                  key={cls.classId}
                  className="flex items-center justify-between rounded-lg border border-border-subtle bg-bg-canvas px-3 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-fg-primary">{cls.className}</p>
                    <p className="font-mono text-[11px] tabular-nums text-fg-muted">
                      {cls.presentCount}P · {cls.lateCount}L · {cls.absentCount}A of{' '}
                      {cls.totalStudents}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-fg-primary">
                    {cls.percentage.toFixed(1)}%
                  </span>
                </div>
              ))
            )}
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" variant="secondary" onClick={() => onNavigate('classes')}>
              Manage Classes
            </Button>
            <Button size="sm" onClick={() => onNavigate('students')}>
              View Students <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      );
    }

    if (selectedZone === 'tower') {
      return (
        <div className="space-y-4">
          <div className="flex items-center gap-2.5 rounded-lg border border-border-subtle bg-bg-canvas p-3">
            {alertCount > 0 ? (
              <ShieldAlert className="h-5 w-5 shrink-0 text-status-warning" />
            ) : (
              <ShieldCheck className="h-5 w-5 shrink-0 text-status-success" />
            )}
            <div className="text-xs">
              <p className="font-semibold text-fg-primary">
                {alertCount > 0
                  ? `${alertCount} Recent Security Alert${alertCount === 1 ? '' : 's'}`
                  : 'Perimeter & Audit Beacon Clear'}
              </p>
              <p className="text-fg-muted">
                Campanile lantern mirrors real-time audit &amp; network telemetry.
              </p>
            </div>
          </div>

          {data.securityAlerts.length > 0 && (
            <div className="max-h-40 space-y-1.5 overflow-y-auto">
              {data.securityAlerts.slice(0, 4).map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-canvas px-3 py-2 text-xs"
                >
                  <span className="truncate font-mono text-[11px] text-fg-primary">{a.action}</span>
                  <StatusBadge status={a.status} />
                </div>
              ))}
            </div>
          )}

          {role !== 'TEACHER' && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => onNavigate('networks')}>
                <Wifi className="h-3.5 w-3.5" /> Networks
              </Button>
              <Button size="sm" onClick={() => onNavigate('security')}>
                Security &amp; Audit <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        </div>
      );
    }

    if (selectedZone === 'portico' || selectedZone === 'parking') {
      return (
        <div className="space-y-4 text-xs">
          <div className="rounded-lg border border-border-subtle bg-bg-canvas p-3.5 space-y-1.5">
            <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
              Campus Arrival Context
            </p>
            <p className="text-sm font-semibold text-fg-primary">{data.school.name}</p>
            <p className="text-fg-secondary">
              School date <span className="font-mono tabular-nums">{data.today}</span> &middot;{' '}
              <span className="font-mono">{data.school.timezone}</span>
            </p>
            <p className="text-fg-muted">
              {selectedZone === 'portico'
                ? 'Primary arrival threshold with monument signage, bronze handrails, accessible ramp, crosswalk, and covered entry portico.'
                : 'Dedicated outdoor asphalt parking lot separated 5m east of the main building plinth by a landscaped green buffer, featuring entry/exit lane markings, ADA stall, wheel stops, perimeter lamp standards, and a paved pedestrian walkway.'}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-lg border border-border-subtle bg-bg-canvas p-3">
              <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                Pending Today
              </p>
              <p className="mt-1 font-display text-2xl font-medium tabular-nums text-fg-primary">
                {data.kpis.pendingVerification}
              </p>
            </div>
            <div className="rounded-lg border border-border-subtle bg-bg-canvas p-3">
              <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                Verified Rate
              </p>
              <p className="mt-1 font-display text-2xl font-medium tabular-nums text-status-success">
                {data.kpis.overallPercentage.toFixed(1)}%
              </p>
            </div>
          </div>
          <Button size="sm" variant="secondary" onClick={() => onNavigate('attendance')}>
            Open Attendance Ledger <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      );
    }

    // Default: overview or atrium (Main Academic Pavilion & Reception)
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-lg border border-border-subtle bg-bg-canvas p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
              Total Enrolled
            </p>
            <p className="mt-1 font-display text-2xl font-medium tabular-nums text-fg-primary">
              {data.kpis.totalStudents}
            </p>
          </div>
          <div className="rounded-lg border border-border-subtle bg-bg-canvas p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
              Daily Rate
            </p>
            <p className="mt-1 font-display text-2xl font-medium tabular-nums text-status-success">
              {data.kpis.overallPercentage.toFixed(1)}%
            </p>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center font-mono text-[11px] tabular-nums">
          <div className="rounded-md border border-border-subtle bg-bg-canvas py-2">
            <p className="font-semibold text-status-success">{data.kpis.presentToday}</p>
            <p className="text-[9px] uppercase text-fg-muted">Present</p>
          </div>
          <div className="rounded-md border border-border-subtle bg-bg-canvas py-2">
            <p className="font-semibold text-status-warning">{data.kpis.lateToday}</p>
            <p className="text-[9px] uppercase text-fg-muted">Late</p>
          </div>
          <div className="rounded-md border border-border-subtle bg-bg-canvas py-2">
            <p className="font-semibold text-status-danger">{data.kpis.absentToday}</p>
            <p className="text-[9px] uppercase text-fg-muted">Absent</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => onNavigate('students')}>
            <Users className="h-3.5 w-3.5" /> Students
          </Button>
          <Button size="sm" onClick={() => onNavigate('attendance')}>
            Attendance <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    );
  };

  return (
    <section
      aria-label="Interactive 3D Campus Explorer"
      className="overflow-hidden rounded-xl border border-border-strong/70 bg-bg-surface shadow-sm"
    >
      {/* Top Architectural Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle bg-bg-surface px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2.5">
          <Building2 className="h-4 w-4 text-accent-bronze" />
          <div>
            <h3 className="text-sm font-semibold text-fg-primary">
              Interactive 3D Campus Quadrangle
            </h3>
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-fg-muted">
              Click any building or use zone controls below &middot; Drag to orbit
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex items-center rounded-lg border border-border-subtle bg-bg-canvas p-0.5"
            role="group"
            aria-label="Lighting mood"
          >
            <Sun className="mx-1.5 h-3.5 w-3.5 text-accent-bronze" />
            {MOOD_CHOICES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMood(m.id)}
                className={`rounded-md px-2 py-1 font-mono text-[10px] uppercase tracking-wider transition-colors ${
                  mood === m.id
                    ? 'bg-bg-surface font-semibold text-fg-primary shadow-xs'
                    : 'text-fg-muted hover:text-fg-primary'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedZone('overview');
              setResetSignal((n) => n + 1);
            }}
            aria-label="Reset camera view"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-canvas px-2.5 font-mono text-[10px] uppercase tracking-wider text-fg-secondary transition-colors hover:border-border-strong hover:text-fg-primary"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        </div>
      </div>

      {/* Main Split: 3D Viewport + Live Contextual Inspector Panel */}
      <div className="grid lg:grid-cols-12">
        <div className="relative h-[340px] sm:h-[420px] lg:col-span-8 lg:h-[460px]">
          <AdminCampusCanvas
            selectedZone={selectedZone}
            onSelectZone={setSelectedZone}
            mood={mood}
            beaconState={beaconState}
            resetSignal={resetSignal}
          />
          <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 rounded-md border border-white/15 bg-[#0D1619]/85 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-[#F4F0E8] backdrop-blur-sm">
            <Compass className="h-3.5 w-3.5 text-[#D6B07A]" />
            <span>{activePreset.shortLabel}</span>
            <span className="text-white/30">&middot;</span>
            <span className="tabular-nums text-[#D6B07A]">{activePreset.focalMm}mm</span>
          </div>
        </div>

        <aside className="flex flex-col justify-between border-t border-border-subtle bg-bg-surface p-5 lg:col-span-4 lg:border-l lg:border-t-0">
          <div className="space-y-4">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-accent-bronze">
                {activePreset.category}
              </p>
              <h4 className="mt-1 font-display text-xl font-medium tracking-tight text-fg-primary">
                {activePreset.label}
              </h4>
            </div>
            {renderZoneDetails()}
          </div>

          <p className="mt-5 border-t border-border-subtle pt-3 font-mono text-[10px] text-fg-muted">
            Live backend data &middot; Accessible non-3D zone switcher below
          </p>
        </aside>
      </div>

      {/* Accessible Non-3D Zone Navigation Strip */}
      <nav
        aria-label="Campus zone quick navigation"
        className="flex flex-wrap gap-1.5 border-t border-border-subtle bg-bg-canvas/70 px-4 py-2.5 sm:px-5"
      >
        {ADMIN_ZONE_PRESETS.map((zone) => {
          const active = zone.id === selectedZone;
          return (
            <button
              key={zone.id}
              type="button"
              onClick={() => setSelectedZone(zone.id)}
              aria-pressed={active}
              className={`rounded-md border px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider transition-colors ${
                active
                  ? 'border-brand-primary bg-brand-primary text-bg-canvas'
                  : 'border-border-subtle bg-bg-surface text-fg-secondary hover:border-border-strong hover:text-fg-primary'
              }`}
            >
              {zone.shortLabel}
            </button>
          );
        })}
      </nav>
    </section>
  );
}
