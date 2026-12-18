'use client';

import React from 'react';
import { Plus, Layers } from 'lucide-react';
import { apiFetch } from '@/lib/client-api';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';

interface ClassInfo {
  id: string;
  name: string;
  code: string;
  studentCount: number;
  sections: { id: string; name: string; room_number: string | null; capacity: number; studentCount: number }[];
}

export function ClassesTab({ role }: { role: string }) {
  const { pushToast } = useToast();
  const [classes, setClasses] = React.useState<ClassInfo[]>([]);
  const [classModal, setClassModal] = React.useState(false);
  const [secModal, setSecModal] = React.useState(false);
  const [className, setClassName] = React.useState('');
  const [classCode, setClassCode] = React.useState('');
  const [targetClassId, setTargetClassId] = React.useState('');
  const [secName, setSecName] = React.useState('');
  const [roomNo, setRoomNo] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const canWrite = role === 'SUPER_ADMIN' || role === 'ADMIN';

  const load = React.useCallback(async () => {
    const res = await apiFetch<{ ok: boolean; classes: ClassInfo[] }>('/api/admin/classes');
    if (res.ok) {
      setClasses(res.data.classes);
      if (res.data.classes[0] && !targetClassId) {
        setTargetClassId(res.data.classes[0].id);
      }
    }
  }, [targetClassId]);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ ok?: boolean; error?: string }>('/api/admin/classes', {
        method: 'POST',
        body: JSON.stringify({ action: 'create_class', name: className, code: classCode, displayOrder: classes.length + 1 }),
      });
      if (!res.ok) {
        pushToast({ title: 'Error', message: res.data.error, tone: 'error' });
        return;
      }
      pushToast({ title: 'Class created', tone: 'success' });
      setClassModal(false);
      setClassName('');
      setClassCode('');
      load();
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ ok?: boolean; error?: string }>('/api/admin/classes', {
        method: 'POST',
        body: JSON.stringify({ action: 'create_section', classId: targetClassId, name: secName, roomNumber: roomNo }),
      });
      if (!res.ok) {
        pushToast({ title: 'Error', message: res.data.error, tone: 'error' });
        return;
      }
      pushToast({ title: 'Section added', tone: 'success' });
      setSecModal(false);
      setSecName('');
      setRoomNo('');
      load();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-medium tracking-tight text-fg-primary">Classes &amp; Sections</h2>
          <p className="text-sm text-fg-muted">Manage academic grades, rooms, and section capacity</p>
        </div>
        {canWrite && (
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => setSecModal(true)}>
              <Layers className="h-3.5 w-3.5" /> Add Section
            </Button>
            <Button size="sm" onClick={() => setClassModal(true)}>
              <Plus className="h-3.5 w-3.5" /> Create Class
            </Button>
          </div>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {classes.map((c) => (
          <Card key={c.id}>
            <CardHeader
              title={`${c.name} (${c.code})`}
              description={`${c.studentCount} enrolled students`}
            />
            <div className="divide-y divide-border-subtle">
              {c.sections.length === 0 ? (
                <p className="p-4 text-sm text-fg-muted">No sections created yet.</p>
              ) : (
                c.sections.map((sec) => (
                  <div key={sec.id} className="flex items-center justify-between px-5 py-3 text-sm">
                    <div>
                      <span className="font-medium text-fg-primary">Section {sec.name}</span>
                      {sec.room_number && (
                        <span className="ml-2 font-mono text-[11px] text-fg-muted">
                          Room {sec.room_number}
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-fg-secondary">
                      {sec.studentCount}/{sec.capacity} students
                    </span>
                  </div>
                ))
              )}
            </div>
          </Card>
        ))}
      </div>

      <Modal open={classModal} onClose={() => setClassModal(false)} title="Create Class">
        <form onSubmit={handleCreateClass} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-fg-secondary">Class Name *</label>
            <input
              required
              placeholder="e.g. Grade 8"
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-fg-secondary">Class Code *</label>
            <input
              required
              placeholder="e.g. G08"
              value={classCode}
              onChange={(e) => setClassCode(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 font-mono text-sm"
            />
          </div>
          <Button type="submit" loading={saving} className="w-full">
            Create Class
          </Button>
        </form>
      </Modal>

      <Modal open={secModal} onClose={() => setSecModal(false)} title="Create Section">
        <form onSubmit={handleCreateSection} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-fg-secondary">Class *</label>
            <select
              value={targetClassId}
              onChange={(e) => setTargetClassId(e.target.value)}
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
            <label className="block text-sm font-medium text-fg-secondary">Section Name *</label>
            <input
              required
              placeholder="e.g. C"
              value={secName}
              onChange={(e) => setSecName(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-fg-secondary">Room Number</label>
            <input
              placeholder="e.g. B-204"
              value={roomNo}
              onChange={(e) => setRoomNo(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
            />
          </div>
          <Button type="submit" loading={saving} className="w-full">
            Add Section
          </Button>
        </form>
      </Modal>
    </div>
  );
}
