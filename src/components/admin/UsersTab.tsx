'use client';

import React from 'react';
import { UserPlus } from 'lucide-react';
import { apiFetch } from '@/lib/client-api';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';

interface StaffRow {
  id: string;
  email: string;
  full_name: string;
  role: 'SUPER_ADMIN' | 'ADMIN' | 'TEACHER';
  is_active: boolean;
  mfa_enabled: boolean;
  employee_id: string | null;
  department: string | null;
}

export function UsersTab({ role }: { role: string }) {
  const { pushToast } = useToast();
  const [users, setUsers] = React.useState<StaffRow[]>([]);
  const [classes, setClasses] = React.useState<{ id: string; name: string }[]>([]);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [form, setForm] = React.useState({
    fullName: '',
    email: '',
    password: '',
    role: 'TEACHER' as 'SUPER_ADMIN' | 'ADMIN' | 'TEACHER',
    employeeId: '',
    department: 'Academics',
    assignedClassId: '',
  });
  const [saving, setSaving] = React.useState(false);

  const isSuperAdmin = role === 'SUPER_ADMIN';

  const load = React.useCallback(async () => {
    const [uRes, cRes] = await Promise.all([
      apiFetch<{ ok: boolean; users: StaffRow[] }>('/api/admin/users'),
      apiFetch<{ ok: boolean; classes: { id: string; name: string }[] }>('/api/admin/classes'),
    ]);
    if (uRes.ok) setUsers(uRes.data.users);
    if (cRes.ok) setClasses(cRes.data.classes);
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ ok?: boolean; error?: string }>('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          assignedClassId: form.role === 'TEACHER' && form.assignedClassId ? form.assignedClassId : undefined,
        }),
      });
      if (!res.ok) {
        pushToast({ title: 'Error', message: res.data.error, tone: 'error' });
        return;
      }
      pushToast({ title: 'Staff user created', tone: 'success' });
      setModalOpen(false);
      load();
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (u: StaffRow) => {
    const res = await apiFetch<{ ok?: boolean; error?: string }>('/api/admin/users', {
      method: 'PATCH',
      body: JSON.stringify({ userId: u.id, isActive: !u.is_active }),
    });
    if (!res.ok) {
      pushToast({ title: 'Action denied', message: res.data.error, tone: 'error' });
      return;
    }
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-medium tracking-tight text-fg-primary">Users &amp; Role-Based Access</h2>
          <p className="text-sm text-fg-muted">
            Manage Super Admins, Admins, and Teacher class assignments
          </p>
        </div>
        {isSuperAdmin && (
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <UserPlus className="h-3.5 w-3.5" /> Add Staff Account
          </Button>
        )}
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border-subtle bg-bg-subtle/60 font-mono text-[11px] uppercase tracking-wider text-fg-muted">
              <tr>
                <th className="px-4 py-3">Staff Member</th>
                <th className="px-4 py-3">Employee ID</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">MFA</th>
                <th className="px-4 py-3">Status</th>
                {isSuperAdmin && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-fg-primary">{u.full_name}</p>
                    <p className="text-[11px] text-fg-muted">{u.email}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px]">{u.employee_id ?? '—'}</td>
                  <td className="px-4 py-3 font-mono text-[11px] font-medium">{u.role}</td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      status={u.mfa_enabled ? 'SUCCESS' : 'PENDING'}
                      label={u.mfa_enabled ? 'Enabled' : 'Optional'}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      status={u.is_active ? 'SUCCESS' : 'REJECTED'}
                      label={u.is_active ? 'Active' : 'Disabled'}
                    />
                  </td>
                  {isSuperAdmin && (
                    <td className="px-4 py-3 text-right">
                      <Button variant="secondary" size="sm" onClick={() => toggleActive(u)}>
                        {u.is_active ? 'Deactivate' : 'Activate'}
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Staff Account">
        <form onSubmit={handleCreate} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-fg-secondary">Full Name *</label>
              <input
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-fg-secondary">Employee ID *</label>
              <input
                required
                value={form.employeeId}
                onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 font-mono text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-fg-secondary">Email *</label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-fg-secondary">Role *</label>
              <select
                value={form.role}
                onChange={(e) =>
                  setForm({ ...form, role: e.target.value as 'SUPER_ADMIN' | 'ADMIN' | 'TEACHER' })
                }
                className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
              >
                <option value="TEACHER">Teacher</option>
                <option value="ADMIN">Admin</option>
                <option value="SUPER_ADMIN">Super Admin</option>
              </select>
            </div>
            {form.role === 'TEACHER' && (
              <div>
                <label className="block text-sm font-medium text-fg-secondary">Assigned Class</label>
                <select
                  value={form.assignedClassId}
                  onChange={(e) => setForm({ ...form, assignedClassId: e.target.value })}
                  className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
                >
                  <option value="">None</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <div>
            <label className="block text-sm font-medium text-fg-secondary">
              Password * (min 10 chars, upper, lower, number)
            </label>
            <input
              type="password"
              required
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
            />
          </div>
          <Button type="submit" loading={saving} className="w-full">
            Create Staff User
          </Button>
        </form>
      </Modal>
    </div>
  );
}
