'use client';

import React from 'react';
import { Download, KeyRound, Plus, Search, Upload, UserX, Pencil } from 'lucide-react';
import { apiFetch } from '@/lib/client-api';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';

interface ClassItem {
  id: string;
  name: string;
  sections: { id: string; name: string }[];
}

interface StudentRow {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  is_active: boolean;
  admission_number: string;
  roll_number: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  class_id: string;
  class_name: string;
  section_id: string;
  section_name: string;
}

export function StudentsTab({ role }: { role: string }) {
  const { pushToast } = useToast();
  const [students, setStudents] = React.useState<StudentRow[]>([]);
  const [classes, setClasses] = React.useState<ClassItem[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [classId, setClassId] = React.useState('');
  const [loading, setLoading] = React.useState(true);

  const [addOpen, setAddOpen] = React.useState(false);
  const [importOpen, setImportOpen] = React.useState(false);
  const [editStudent, setEditStudent] = React.useState<StudentRow | null>(null);
  const [saving, setSaving] = React.useState(false);

  // Add Student state
  const [form, setForm] = React.useState({
    fullName: '',
    email: '',
    password: 'Student@2026',
    admissionNumber: '',
    classId: '',
    sectionId: '',
    rollNumber: '',
    guardianName: '',
    guardianPhone: '',
  });

  // Edit / Reset state
  const [editName, setEditName] = React.useState('');
  const [editClassId, setEditClassId] = React.useState('');
  const [editSectionId, setEditSectionId] = React.useState('');
  const [editResetPw, setEditResetPw] = React.useState('');

  // CSV import
  const [csvText, setCsvText] = React.useState(
    'full_name,email,admission_number,class_name,section_name,roll_number\n'
  );

  const canWrite = role === 'SUPER_ADMIN' || role === 'ADMIN';

  const loadClasses = React.useCallback(async () => {
    const res = await apiFetch<{ ok: boolean; classes: ClassItem[] }>('/api/admin/classes');
    if (res.ok) {
      setClasses(res.data.classes);
      if (res.data.classes[0] && !form.classId) {
        setForm((prev) => ({
          ...prev,
          classId: res.data.classes[0]!.id,
          sectionId: res.data.classes[0]!.sections[0]?.id ?? '',
        }));
      }
    }
  }, [form.classId]);

  const loadStudents = React.useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: '15',
        ...(search ? { search } : {}),
        ...(classId ? { classId } : {}),
      });
      const res = await apiFetch<{ ok: boolean; students: StudentRow[]; total: number }>(
        `/api/admin/students?${qs.toString()}`
      );
      if (res.ok) {
        setStudents(res.data.students);
        setTotal(res.data.total);
      }
    } finally {
      setLoading(false);
    }
  }, [page, search, classId]);

  React.useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  React.useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ ok?: boolean; error?: string }>('/api/admin/students', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      if (!res.ok) {
        pushToast({ title: 'Failed to create student', message: res.data.error, tone: 'error' });
        return;
      }
      pushToast({ title: 'Student added', message: `${form.fullName} registered.`, tone: 'success' });
      setAddOpen(false);
      setForm((prev) => ({ ...prev, fullName: '', email: '', admissionNumber: '', rollNumber: '' }));
      loadStudents();
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (s: StudentRow) => {
    setEditStudent(s);
    setEditName(s.full_name);
    setEditClassId(s.class_id);
    setEditSectionId(s.section_id);
    setEditResetPw('');
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editStudent) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ ok?: boolean; error?: string }>(
        `/api/admin/students/${editStudent.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            fullName: editName,
            classId: editClassId,
            sectionId: editSectionId,
            ...(editResetPw ? { newPassword: editResetPw } : {}),
          }),
        }
      );
      if (!res.ok) {
        pushToast({ title: 'Update failed', message: res.data.error, tone: 'error' });
        return;
      }
      pushToast({ title: 'Student updated', tone: 'success' });
      setEditStudent(null);
      loadStudents();
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async (s: StudentRow) => {
    if (!confirm(`Deactivate student ${s.full_name} (${s.admission_number})?`)) return;
    const res = await apiFetch<{ ok?: boolean; error?: string }>(`/api/admin/students/${s.id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      pushToast({ title: 'Student deactivated', tone: 'info' });
      loadStudents();
    } else {
      pushToast({ title: 'Error', message: res.data.error, tone: 'error' });
    }
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ ok: boolean; imported: number; errors: string[]; error?: string }>(
        '/api/admin/students/import',
        {
          method: 'POST',
          body: JSON.stringify({ csvText }),
        }
      );
      if (!res.ok) {
        pushToast({ title: 'Import failed', message: res.data.error, tone: 'error' });
        return;
      }
      pushToast({
        title: `Imported ${res.data.imported} students`,
        message: res.data.errors.length ? `${res.data.errors.length} rows skipped.` : undefined,
        tone: 'success',
      });
      setImportOpen(false);
      loadStudents();
    } finally {
      setSaving(false);
    }
  };

  const selectedAddClass = classes.find((c) => c.id === form.classId);
  const selectedEditClass = classes.find((c) => c.id === editClassId);
  const totalPages = Math.max(1, Math.ceil(total / 15));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-medium tracking-tight text-fg-primary">Student Directory</h2>
          <p className="text-sm text-fg-muted">{total} total students registered</p>
        </div>
        {canWrite && (
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/api/admin/students/export"
              className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border-strong bg-bg-surface px-3 text-sm font-medium hover:bg-bg-subtle"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </a>
            <Button variant="secondary" size="sm" onClick={() => setImportOpen(true)}>
              <Upload className="h-3.5 w-3.5" /> Import CSV
            </Button>
            <Button size="sm" onClick={() => setAddOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Add Student
            </Button>
          </div>
        )}
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-fg-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search by name, email, or admission number..."
              className="h-10 w-full rounded-lg border border-border-strong bg-bg-surface pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={classId}
            onChange={(e) => {
              setPage(1);
              setClassId(e.target.value);
            }}
            className="h-10 rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
          >
            <option value="">All Classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-border-subtle bg-bg-subtle/60 font-mono text-[11px] uppercase tracking-wider text-fg-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Admission No</th>
                <th className="px-4 py-3 font-medium">Student</th>
                <th className="px-4 py-3 font-medium">Class &amp; Section</th>
                <th className="px-4 py-3 font-medium">Status</th>
                {canWrite && <th className="px-4 py-3 text-right font-medium">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {!loading && students.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6">
                    <EmptyState
                      title="No students found"
                      description="Adjust your search filters or register a new student."
                    />
                  </td>
                </tr>
              ) : (
                students.map((s) => (
                  <tr key={s.id} className="hover:bg-bg-subtle/30">
                    <td className="px-4 py-3 font-mono text-[11px]">{s.admission_number}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-fg-primary">{s.full_name}</p>
                      <p className="text-[11px] text-fg-muted">{s.email}</p>
                    </td>
                    <td className="px-4 py-3 text-fg-secondary">
                      {s.class_name} — Sec {s.section_name}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={s.is_active ? 'SUCCESS' : 'REJECTED'} label={s.is_active ? 'Active' : 'Inactive'} />
                    </td>
                    {canWrite && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(s)}
                            title="Edit / Reset Password"
                            className="rounded-md p-1.5 text-fg-secondary hover:bg-bg-subtle hover:text-fg-primary"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {s.is_active && (
                            <button
                              type="button"
                              onClick={() => handleDeactivate(s)}
                              title="Deactivate Student"
                              className="rounded-md p-1.5 text-rose-500 hover:bg-rose-500/10"
                            >
                              <UserX className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-border-subtle px-4 py-3 text-sm text-fg-muted">
          <span>
            Page {page} of {totalPages}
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

      {/* Add Student Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Register New Student">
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
              <label className="block text-sm font-medium text-fg-secondary">Admission No *</label>
              <input
                required
                value={form.admissionNumber}
                onChange={(e) => setForm({ ...form, admissionNumber: e.target.value })}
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
              <label className="block text-sm font-medium text-fg-secondary">Class *</label>
              <select
                value={form.classId}
                onChange={(e) => {
                  const cls = classes.find((c) => c.id === e.target.value);
                  setForm({ ...form, classId: e.target.value, sectionId: cls?.sections[0]?.id ?? '' });
                }}
                className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-fg-secondary">Section *</label>
              <select
                value={form.sectionId}
                onChange={(e) => setForm({ ...form, sectionId: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
              >
                {(selectedAddClass?.sections ?? []).map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-fg-secondary">Initial Password *</label>
            <input
              type="password"
              required
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
            />
          </div>
          <Button type="submit" loading={saving} className="w-full">
            Create Student Account
          </Button>
        </form>
      </Modal>

      {/* Edit / Reset Credentials Modal */}
      <Modal
        open={Boolean(editStudent)}
        onClose={() => setEditStudent(null)}
        title={`Edit ${editStudent?.full_name ?? ''}`}
      >
        <form onSubmit={handleUpdate} className="space-y-3.5">
          <div>
            <label className="block text-sm font-medium text-fg-secondary">Full Name</label>
            <input
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-fg-secondary">Class</label>
              <select
                value={editClassId}
                onChange={(e) => {
                  const cls = classes.find((c) => c.id === e.target.value);
                  setEditClassId(e.target.value);
                  setEditSectionId(cls?.sections[0]?.id ?? '');
                }}
                className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-fg-secondary">Section</label>
              <select
                value={editSectionId}
                onChange={(e) => setEditSectionId(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
              >
                {(selectedEditClass?.sections ?? []).map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="flex items-center gap-1.5 text-sm font-medium text-fg-secondary">
              <KeyRound className="h-3.5 w-3.5" /> Reset Password (optional)
            </label>
            <input
              type="password"
              value={editResetPw}
              onChange={(e) => setEditResetPw(e.target.value)}
              placeholder="Leave blank to keep unchanged"
              className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
            />
          </div>
          <Button type="submit" loading={saving} className="w-full">
            Save Changes
          </Button>
        </form>
      </Modal>

      {/* CSV Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Bulk Import Students (CSV)"
        description="Required columns: full_name, email, admission_number, class_name, section_name"
      >
        <form onSubmit={handleImport} className="space-y-4">
          <textarea
            rows={7}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full rounded-lg border border-border-strong bg-bg-surface p-3 font-mono text-sm"
          />
          <Button type="submit" loading={saving} className="w-full">
            Import Students
          </Button>
        </form>
      </Modal>
    </div>
  );
}
