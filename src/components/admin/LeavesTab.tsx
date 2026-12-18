'use client';

import React from 'react';
import { Check, X } from 'lucide-react';
import { apiFetch } from '@/lib/client-api';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/Feedback';
import { useToast } from '@/components/ui/Toast';

interface LeaveItem {
  id: string;
  student_name: string;
  admission_number: string;
  class_name: string;
  section_name: string;
  start_date: string;
  end_date: string;
  leave_type: string;
  reason: string;
  status: string;
  review_note: string | null;
}

export function LeavesTab() {
  const { pushToast } = useToast();
  const [leaves, setLeaves] = React.useState<LeaveItem[]>([]);
  const [statusFilter, setStatusFilter] = React.useState('');

  const load = React.useCallback(async () => {
    const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
    const res = await apiFetch<{ ok: boolean; leaves: LeaveItem[] }>(`/api/admin/leaves${qs}`);
    if (res.ok) setLeaves(res.data.leaves);
  }, [statusFilter]);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleDecision = async (leaveId: string, decision: 'APPROVED' | 'REJECTED') => {
    const reviewNote =
      decision === 'REJECTED' ? prompt('Optional rejection note for student:') ?? '' : 'Approved';
    const res = await apiFetch<{ ok?: boolean; error?: string }>('/api/admin/leaves', {
      method: 'PATCH',
      body: JSON.stringify({ leaveId, decision, reviewNote }),
    });
    if (!res.ok) {
      pushToast({ title: 'Error', message: res.data.error, tone: 'error' });
      return;
    }
    pushToast({
      title: `Leave ${decision === 'APPROVED' ? 'Approved' : 'Rejected'}`,
      message:
        decision === 'APPROVED' ? 'Leave attendance records updated automatically.' : undefined,
      tone: 'success',
    });
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-medium tracking-tight text-fg-primary">Leave Management</h2>
          <p className="text-sm text-fg-muted">
            Approving leave automatically exempts those dates from absence close-out
          </p>
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
        >
          <option value="">All Requests</option>
          <option value="PENDING">Pending</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </div>

      {leaves.length === 0 ? (
        <EmptyState title="No leave requests" description="No student leave requests match this filter." />
      ) : (
        <div className="space-y-3">
          {leaves.map((lv) => (
            <Card key={lv.id} className="p-4">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">{lv.student_name}</span>
                    <span className="font-mono text-[11px] text-fg-muted">({lv.admission_number})</span>
                    <StatusBadge status={lv.status} />
                  </div>
                  <p className="mt-1 text-sm text-fg-secondary">
                    {lv.class_name} {lv.section_name} •{' '}
                    <span className="font-mono">
                      {lv.start_date} → {lv.end_date}
                    </span>{' '}
                    • {lv.leave_type}
                  </p>
                  <p className="mt-1 text-sm text-fg-primary">{lv.reason}</p>
                </div>

                {lv.status === 'PENDING' && (
                  <div className="flex shrink-0 gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleDecision(lv.id, 'REJECTED')}
                    >
                      <X className="h-3.5 w-3.5" /> Reject
                    </Button>
                    <Button size="sm" onClick={() => handleDecision(lv.id, 'APPROVED')}>
                      <Check className="h-3.5 w-3.5" /> Approve
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
