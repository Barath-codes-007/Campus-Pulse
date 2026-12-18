import React from 'react';

const STYLES: Record<string, string> = {
  PRESENT: 'bg-status-success/10 text-status-success border-status-success/25',
  LATE: 'bg-status-warning/10 text-status-warning border-status-warning/25',
  ABSENT: 'bg-status-danger/10 text-status-danger border-status-danger/25',
  LEAVE: 'bg-status-info/10 text-status-info border-status-info/25',
  HOLIDAY: 'bg-bg-subtle text-fg-secondary border-border-strong',
  UNMARKED: 'bg-bg-subtle text-fg-muted border-border-subtle',
  APPROVED: 'bg-status-success/10 text-status-success border-status-success/25',
  PENDING: 'bg-status-warning/10 text-status-warning border-status-warning/25',
  REJECTED: 'bg-status-danger/10 text-status-danger border-status-danger/25',
  SUCCESS: 'bg-status-success/10 text-status-success border-status-success/25',
  FAILURE: 'bg-status-warning/10 text-status-warning border-status-warning/25',
  BLOCKED: 'bg-status-danger/10 text-status-danger border-status-danger/25',
  COMPLETED: 'bg-status-success/10 text-status-success border-status-success/25',
  FAILED: 'bg-status-danger/10 text-status-danger border-status-danger/25',
};

const DOT_STYLES: Record<string, string> = {
  PRESENT: 'bg-status-success',
  LATE: 'bg-status-warning',
  ABSENT: 'bg-status-danger',
  LEAVE: 'bg-status-info',
  APPROVED: 'bg-status-success',
  PENDING: 'bg-status-warning',
  REJECTED: 'bg-status-danger',
  SUCCESS: 'bg-status-success',
  FAILURE: 'bg-status-warning',
  BLOCKED: 'bg-status-danger',
  COMPLETED: 'bg-status-success',
  FAILED: 'bg-status-danger',
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const key = status.toUpperCase();
  const cls = STYLES[key] ?? 'bg-bg-subtle text-fg-secondary border-border-subtle';
  const dotCls = DOT_STYLES[key] ?? 'bg-fg-muted';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wider ${cls}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotCls}`} aria-hidden="true" />
      {label ?? key}
    </span>
  );
}
