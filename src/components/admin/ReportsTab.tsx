'use client';

import React from 'react';
import { Download, FileText } from 'lucide-react';
import { apiFetch } from '@/lib/client-api';
import { Card, CardHeader } from '@/components/ui/Card';

interface ReportPayload {
  startDate: string;
  endDate: string;
  classSummary: {
    classId: string;
    className: string;
    present: number;
    late: number;
    absent: number;
    leave: number;
    percentage: number;
  }[];
  studentSummary: {
    studentId: string;
    admissionNumber: string;
    fullName: string;
    className: string;
    sectionName: string;
    present: number;
    late: number;
    absent: number;
    leave: number;
    percentage: number;
  }[];
}

export function ReportsTab() {
  const [period, setPeriod] = React.useState<'daily' | 'weekly' | 'monthly'>('monthly');
  const [startDate, setStartDate] = React.useState(() => `${new Date().toISOString().slice(0, 7)}-01`);
  const [endDate, setEndDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [data, setData] = React.useState<ReportPayload | null>(null);

  const load = React.useCallback(async () => {
    const qs = new URLSearchParams({ period, startDate, endDate });
    const res = await apiFetch<ReportPayload & { ok: boolean }>(`/api/admin/reports?${qs.toString()}`);
    if (res.ok) setData(res.data);
  }, [period, startDate, endDate]);

  React.useEffect(() => {
    load();
  }, [load]);

  const exportUrl = (format: 'csv' | 'pdf') =>
    `/api/admin/reports/export?format=${format}&startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-medium tracking-tight text-fg-primary">Reports &amp; Analytics</h2>
          <p className="text-sm text-fg-muted">Class-wise and student-wise summaries with CSV &amp; PDF exports</p>
        </div>
        <div className="flex gap-2">
          <a
            href={exportUrl('csv')}
            className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border-strong bg-bg-surface px-3 text-sm font-medium hover:bg-bg-subtle"
          >
            <Download className="h-3.5 w-3.5" /> Download CSV
          </a>
          <a
            href={exportUrl('pdf')}
            className="inline-flex h-10 items-center gap-1.5 rounded-md bg-brand-primary px-3 text-sm font-medium text-bg-canvas hover:bg-brand-hover"
          >
            <FileText className="h-3.5 w-3.5" /> Download PDF
          </a>
        </div>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <select
            value={period}
            onChange={(e) => {
              const p = e.target.value as 'daily' | 'weekly' | 'monthly';
              setPeriod(p);
              const today = new Date().toISOString().slice(0, 10);
              setEndDate(today);
              if (p === 'daily') setStartDate(today);
              else if (p === 'weekly')
                setStartDate(new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10));
              else setStartDate(`${today.slice(0, 7)}-01`);
            }}
            className="h-10 rounded-lg border border-border-strong bg-bg-surface px-3"
          >
            <option value="daily">Daily</option>
            <option value="weekly">Last 7 Days (Weekly)</option>
            <option value="monthly">Month to Date (Monthly)</option>
          </select>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="h-10 rounded-lg border border-border-strong bg-bg-surface px-3"
          />
          <span className="text-fg-muted">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="h-10 rounded-lg border border-border-strong bg-bg-surface px-3"
          />
        </div>
      </Card>

      {data && (
        <>
          <Card className="overflow-hidden">
            <CardHeader title="Class-wise Report" description={`${data.startDate} to ${data.endDate}`} />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border-subtle bg-bg-subtle/60 font-mono text-[11px] uppercase tracking-wider text-fg-muted">
                  <tr>
                    <th className="px-4 py-3">Class</th>
                    <th className="px-4 py-3">Present</th>
                    <th className="px-4 py-3">Late</th>
                    <th className="px-4 py-3">Absent</th>
                    <th className="px-4 py-3">Leave</th>
                    <th className="px-4 py-3 text-right">Rate %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {data.classSummary.map((c) => (
                    <tr key={c.classId}>
                      <td className="px-4 py-3 font-medium">{c.className}</td>
                      <td className="px-4 py-3 text-emerald-600 dark:text-emerald-400">{c.present}</td>
                      <td className="px-4 py-3 text-amber-600 dark:text-amber-400">{c.late}</td>
                      <td className="px-4 py-3 text-rose-600 dark:text-rose-400">{c.absent}</td>
                      <td className="px-4 py-3 text-blue-600 dark:text-blue-400">{c.leave}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">
                        {c.percentage.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader title="Student-wise Breakdown" description="Individual attendance ratios" />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border-subtle bg-bg-subtle/60 font-mono text-[11px] uppercase tracking-wider text-fg-muted">
                  <tr>
                    <th className="px-4 py-3">Admission No</th>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Class</th>
                    <th className="px-4 py-3">P / L / A / Lv</th>
                    <th className="px-4 py-3 text-right">Rate %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {data.studentSummary.map((st) => (
                    <tr key={st.studentId}>
                      <td className="px-4 py-3 font-mono text-[11px]">{st.admissionNumber}</td>
                      <td className="px-4 py-3 font-medium">{st.fullName}</td>
                      <td className="px-4 py-3 text-fg-secondary">
                        {st.className} {st.sectionName}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">
                        {st.present} / {st.late} / {st.absent} / {st.leave}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">
                        {st.percentage.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
