'use client';

import React from 'react';

export interface DailyTrendPoint {
  date: string;
  present: number;
  late: number;
  absent: number;
}

export function DailyTrendChart({ data }: { data: DailyTrendPoint[] }) {
  const [hoveredIdx, setHoveredIdx] = React.useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-sm text-fg-muted">
        No attendance trend data recorded yet.
      </div>
    );
  }

  const maxTotal = Math.max(1, ...data.map((d) => d.present + d.late + d.absent));
  const activePoint = hoveredIdx !== null ? data[hoveredIdx] : data[data.length - 1];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-muted">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-medium text-fg-secondary">
            <span className="h-2.5 w-2.5 rounded-sm bg-status-success" /> Present
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-fg-secondary">
            <span className="h-2.5 w-2.5 rounded-sm bg-status-warning" /> Late
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-fg-secondary">
            <span className="h-2.5 w-2.5 rounded-sm bg-status-danger" /> Absent
          </span>
        </div>
        {activePoint && (
          <span className="rounded-md border border-border-subtle bg-bg-canvas px-2.5 py-1 font-mono text-[11px] tabular-nums text-fg-primary">
            {activePoint.date} &middot; {activePoint.present}P / {activePoint.late}L /{' '}
            {activePoint.absent}A
          </span>
        )}
      </div>

      <div className="relative flex h-48 items-end gap-1.5 border-b border-border-subtle pb-1 pt-4">
        {/* Subtle horizontal architectural reference rules */}
        <div className="pointer-events-none absolute inset-x-0 bottom-8 top-4 flex flex-col justify-between">
          <div className="border-t border-dashed border-border-subtle/70" />
          <div className="border-t border-dashed border-border-subtle/70" />
          <div className="border-t border-dashed border-border-subtle/70" />
        </div>

        {data.map((point, idx) => {
          const pH = Math.round((point.present / maxTotal) * 144);
          const lH = Math.round((point.late / maxTotal) * 144);
          const aH = Math.round((point.absent / maxTotal) * 144);
          const isHovered = hoveredIdx === idx;
          return (
            <button
              key={point.date}
              type="button"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onFocus={() => setHoveredIdx(idx)}
              onBlur={() => setHoveredIdx(null)}
              className="group relative z-10 flex flex-1 flex-col items-center gap-2 focus:outline-none"
              aria-label={`${point.date}: ${point.present} present, ${point.late} late, ${point.absent} absent`}
            >
              <div
                className={`flex w-full max-w-[26px] flex-col-reverse overflow-hidden rounded-t-[4px] bg-bg-subtle/80 transition-transform duration-200 ${
                  isHovered ? '-translate-y-0.5 ring-1 ring-accent-bronze/60' : ''
                }`}
              >
                {pH > 0 && (
                  <div
                    style={{ height: `${pH}px` }}
                    className="w-full bg-status-success transition-all duration-300"
                  />
                )}
                {lH > 0 && (
                  <div
                    style={{ height: `${lH}px` }}
                    className="w-full bg-status-warning transition-all duration-300"
                  />
                )}
                {aH > 0 && (
                  <div
                    style={{ height: `${aH}px` }}
                    className="w-full bg-status-danger transition-all duration-300"
                  />
                )}
              </div>
              <span
                className={`font-mono text-[10px] tabular-nums transition-colors ${
                  isHovered ? 'font-semibold text-fg-primary' : 'text-fg-muted'
                }`}
              >
                {point.date.slice(5)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ClassComparisonBars({
  classes,
}: {
  classes: {
    classId: string;
    className: string;
    percentage: number;
    totalStudents: number;
    presentCount: number;
    lateCount: number;
  }[];
}) {
  if (classes.length === 0) {
    return <p className="py-8 text-center text-sm text-fg-muted">No classes configured yet.</p>;
  }

  return (
    <div className="space-y-4">
      {classes.map((cls) => {
        const pct = Math.min(100, Math.max(0, cls.percentage));
        const barColor =
          pct >= 85
            ? 'bg-status-success'
            : pct >= 70
              ? 'bg-accent-bronze'
              : 'bg-status-warning';
        return (
          <div key={cls.classId} className="space-y-1.5">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-fg-primary">{cls.className}</span>
              <span className="font-mono text-xs tabular-nums text-fg-secondary">
                {cls.presentCount + cls.lateCount}/{cls.totalStudents}{' '}
                <strong className="ml-1 font-semibold text-fg-primary">{cls.percentage.toFixed(1)}%</strong>
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-bg-subtle">
              <div
                className={`h-full rounded-full transition-all duration-500 ease-out ${barColor}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
