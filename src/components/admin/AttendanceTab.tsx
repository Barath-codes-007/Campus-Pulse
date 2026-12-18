'use client';

import React from 'react';
import { CheckSquare, Search } from 'lucide-react';
import { apiFetch } from '@/lib/client-api';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';

interface AttendanceRow {
  student_id: string;
  student_name: string;
  admission_number: string;
  class_name: string;
  section_name: string;
  status: string;
  marked_at: string | null;
  source: string | null;
  client_ip: string | null;
  verification_method: string | null;
  correction_reason: string | null;
  corrected_by_name: string | null;
}

export function AttendanceTab() {
  const { pushToast } = useToast();
  const [date, setDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [statusFilter, setStatusFilter] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [records, setRecords] = React.useState<AttendanceRow[]>([]);
  const [loading, setLoading] = React.useState(true);

  const [selected, setSelected] = React.useState<AttendanceRow | null>(null);
  const [newStatus, setNewStatus] = React.useState<'PRESENT' | 'LATE' | 'ABSENT' | 'LEAVE' | 'HOLIDAY'>('PRESENT');
  const [reason, setReason] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        date,
        page: String(page),
        pageSize: '20',
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(search ? { search } : {}),
      });
      const res = await apiFetch<{ ok: boolean; date: string; records: AttendanceRow[]; total: number }>(
        `/api/admin/attendance?${qs.toString()}`
      );
      if (res.ok) {
        setRecords(res.data.records);
        setTotal(res.data.total);
      }
    } finally {
      setLoading(false);
    }
  }, [date, page, statusFilter, search]);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleCorrect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ ok?: boolean; error?: string }>('/api/admin/attendance/correct', {
        method: 'POST',
        body: JSON.stringify({
          studentId: selected.student_id,
          attendanceDate: date,
          status: newStatus,
          reason,
        }),
      });
      if (!res.ok) {
        pushToast({ title: 'Correction failed', message: res.data.error, tone: 'error' });
        return;
      }
      pushToast({ title: 'Attendance updated', message: 'Audit log recorded.', tone: 'success' });
      setSelected(null);
      setReason('');
      load();
    } finally {
      setSaving(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / 20));

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-2xl font-medium tracking-tight text-fg-primary">Attendance Ledger</h2>
        <p className="text-sm text-fg-muted">
          Inspect server timestamps, verification metadata, and submit audited corrections
        </p>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="date"
            value={date}
            onChange={(e) => {
              setPage(1);
              setDate(e.target.value);
            }}
            className="h-10 rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
          />
          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="h-10 rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="PRESENT">Present</option>
            <option value="LATE">Late</option>
            <option value="ABSENT">Absent</option>
            <option value="LEAVE">Leave</option>
            <option value="HOLIDAY">Holiday</option>
            <option value="UNMARKED">Unmarked</option>
          </select>
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-fg-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search student or admission no..."
              className="h-10 w-full rounded-lg border border-border-strong bg-bg-surface pl-9 pr-3 text-sm"
            />
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-border-subtle bg-bg-subtle/60 font-mono text-[11px] uppercase tracking-wider text-fg-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Student</th>
                <th className="px-4 py-3 font-medium">Class</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Timestamp / Source</th>
                <th className="px-4 py-3 text-right font-medium">Correction</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {records.map((r) => (
                <tr key={r.student_id} className="hover:bg-bg-subtle/30">
                  <td className="px-4 py-3">
                    <p className="font-medium text-fg-primary">{r.student_name}</p>
                    <p className="font-mono text-[11px] text-fg-muted">{r.admission_number}</p>
                  </td>
                  <td className="px-4 py-3 text-fg-secondary">
                    {r.class_name} {r.section_name}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="px-4 py-3 text-[11px] text-fg-secondary">
                    {r.marked_at ? new Date(r.marked_at).toLocaleTimeString() : '—'}
                    {r.source && <span className="ml-1.5 text-fg-muted">• {r.source}</span>}
                    {r.correction_reason && (
                      <p className="mt-0.5 text-amber-600 dark:text-amber-400">
                        Corrected: {r.correction_reason}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setSelected(r);
                        setNewStatus(
                          r.status === 'UNMARKED'
                            ? 'PRESENT'
                            : (r.status as 'PRESENT' | 'LATE' | 'ABSENT' | 'LEAVE' | 'HOLIDAY')
                        );
                      }}
                    >
                      <CheckSquare className="h-3.5 w-3.5" /> Update
                    </Button>
                  </td>
                </tr>
              ))}
              {!loading && records.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-fg-muted">
                    No matching records for {date}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-border-subtle px-4 py-3 text-sm text-fg-muted">
          <span>
            {total} students • Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      </Card>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`Update Attendance — ${selected?.student_name ?? ''}`}
        description={`Date: ${date}. Every manual change is logged with actor identity and reason.`}
      >
        <form onSubmit={handleCorrect} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-fg-secondary">New Status *</label>
            <select
              value={newStatus}
              onChange={(e) =>
                setNewStatus(e.target.value as 'PRESENT' | 'LATE' | 'ABSENT' | 'LEAVE' | 'HOLIDAY')
              }
              className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
            >
              <option value="PRESENT">PRESENT</option>
              <option value="LATE">LATE</option>
              <option value="ABSENT">ABSENT</option>
              <option value="LEAVE">LEAVE</option>
              <option value="HOLIDAY">HOLIDAY</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-fg-secondary">Mandatory Reason *</label>
            <textarea
              required
              minLength={5}
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this record is being manually marked or corrected..."
              className="mt-1 w-full rounded-lg border border-border-strong bg-bg-surface p-3 text-sm"
            />
          </div>
          <Button type="submit" loading={saving} className="w-full">
            Save Audited Correction
          </Button>
        </form>
      </Modal>
    </div>
  );
}
