'use client';

import React from 'react';
import { CalendarPlus, Trash2, Save } from 'lucide-react';
import { apiFetch } from '@/lib/client-api';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { useToast } from '@/components/ui/Toast';

interface SettingsState {
  school_name: string;
  school_logo_url: string;
  timezone: string;
  academic_year: string;
  attendance_open_time: string;
  attendance_late_time: string;
  attendance_close_time: string;
  working_days: number[];
  auto_mark_absent_enabled: boolean;
  require_gateway_attestation: boolean;
}

interface HolidayItem {
  id: string;
  holiday_date: string;
  title: string;
  holiday_type: string;
}

export function SettingsTab({ role }: { role: string }) {
  const { pushToast } = useToast();
  const [settings, setSettings] = React.useState<SettingsState | null>(null);
  const [holidays, setHolidays] = React.useState<HolidayItem[]>([]);
  const [holDate, setHolDate] = React.useState('');
  const [holTitle, setHolTitle] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const load = React.useCallback(async () => {
    const res = await apiFetch<{
      ok: boolean;
      settings: SettingsState;
      holidays: HolidayItem[];
    }>('/api/admin/settings');
    if (res.ok) {
      setSettings(res.data.settings);
      setHolidays(res.data.holidays);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ ok?: boolean; error?: string }>('/api/admin/settings', {
        method: 'POST',
        body: JSON.stringify({
          action: 'update_settings',
          schoolName: settings.school_name,
          schoolLogoUrl: settings.school_logo_url,
          timezone: settings.timezone,
          academicYear: settings.academic_year,
          openTime: settings.attendance_open_time,
          lateTime: settings.attendance_late_time,
          closeTime: settings.attendance_close_time,
          workingDays: settings.working_days,
          autoMarkAbsentEnabled: settings.auto_mark_absent_enabled,
          requireGatewayAttestation: settings.require_gateway_attestation,
        }),
      });
      if (!res.ok) {
        pushToast({ title: 'Save failed', message: res.data.error, tone: 'error' });
        return;
      }
      pushToast({ title: 'Configuration saved', tone: 'success' });
    } finally {
      setSaving(false);
    }
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/admin/settings', {
      method: 'POST',
      body: JSON.stringify({
        action: 'add_holiday',
        holidayDate: holDate,
        title: holTitle,
        holidayType: 'SCHOOL',
      }),
    });
    if (res.ok) {
      pushToast({ title: 'Holiday added', tone: 'success' });
      setHolDate('');
      setHolTitle('');
      load();
    }
  };

  const handleDeleteHoliday = async (id: string) => {
    const res = await apiFetch(`/api/admin/settings?holidayId=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) load();
  };

  if (!settings) return null;

  const toggleDay = (d: number) => {
    const has = settings.working_days.includes(d);
    const next = has ? settings.working_days.filter((x) => x !== d) : [...settings.working_days, d].sort();
    if (next.length > 0) setSettings({ ...settings, working_days: next });
  };

  const dayNames = [
    [1, 'Mon'],
    [2, 'Tue'],
    [3, 'Wed'],
    [4, 'Thu'],
    [5, 'Fri'],
    [6, 'Sat'],
    [7, 'Sun'],
  ] as const;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-medium tracking-tight text-fg-primary">School &amp; Attendance Configuration</h2>
        <p className="text-sm text-fg-muted">
          Branding, timezone, daily attendance windows, working days, and holiday calendar
        </p>
      </div>

      <Card>
        <CardHeader title="General & Schedule Rules" description="Timestamps are stored in UTC and evaluated in the configured school timezone" />
        <form onSubmit={handleSave} className="space-y-4 p-5 text-sm">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block font-medium text-fg-secondary">School Name</label>
              <input
                required
                value={settings.school_name}
                onChange={(e) => setSettings({ ...settings, school_name: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
              />
            </div>
            <div>
              <label className="block font-medium text-fg-secondary">Timezone (IANA)</label>
              <input
                required
                value={settings.timezone}
                onChange={(e) => setSettings({ ...settings, timezone: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 font-mono text-sm"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label className="block font-medium text-fg-secondary">Open Time</label>
              <input
                type="time"
                required
                value={settings.attendance_open_time}
                onChange={(e) => setSettings({ ...settings, attendance_open_time: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block font-medium text-fg-secondary">Late Cutoff</label>
              <input
                type="time"
                required
                value={settings.attendance_late_time}
                onChange={(e) => setSettings({ ...settings, attendance_late_time: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block font-medium text-fg-secondary">Close Time</label>
              <input
                type="time"
                required
                value={settings.attendance_close_time}
                onChange={(e) => setSettings({ ...settings, attendance_close_time: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block font-medium text-fg-secondary">Academic Year</label>
              <input
                required
                value={settings.academic_year}
                onChange={(e) => setSettings({ ...settings, academic_year: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-surface px-3 font-mono text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-fg-secondary">School Working Days</label>
            <div className="mt-2 flex flex-wrap gap-2">
              {dayNames.map(([num, label]) => {
                const active = settings.working_days.includes(num);
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => toggleDay(num)}
                    className={`rounded-lg border px-3 py-1.5 font-medium transition-colors ${
                      active
                        ? 'border-fg-primary bg-brand-primary text-bg-canvas'
                        : 'border-border-strong bg-bg-surface text-fg-secondary hover:bg-bg-subtle'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap gap-6 pt-2">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={settings.auto_mark_absent_enabled}
                onChange={(e) =>
                  setSettings({ ...settings, auto_mark_absent_enabled: e.target.checked })
                }
              />
              <span>Enable automatic Absent close-out job</span>
            </label>
            {role === 'SUPER_ADMIN' && (
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settings.require_gateway_attestation}
                  onChange={(e) =>
                    setSettings({ ...settings, require_gateway_attestation: e.target.checked })
                  }
                />
                <span>Require cryptographic Wi-Fi gateway attestation globally</span>
              </label>
            )}
          </div>

          <Button type="submit" loading={saving}>
            <Save className="h-3.5 w-3.5" /> Save Settings
          </Button>
        </form>
      </Card>

      <Card>
        <CardHeader title="School Holidays" description="Holidays are automatically excluded from absent processing" />
        <div className="space-y-4 p-5">
          <form onSubmit={handleAddHoliday} className="flex flex-wrap gap-2">
            <input
              type="date"
              required
              value={holDate}
              onChange={(e) => setHolDate(e.target.value)}
              className="h-10 rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
            />
            <input
              required
              placeholder="Holiday title (e.g. Independence Day)"
              value={holTitle}
              onChange={(e) => setHolTitle(e.target.value)}
              className="h-10 min-w-[200px] flex-1 rounded-lg border border-border-strong bg-bg-surface px-3 text-sm"
            />
            <Button type="submit" size="sm">
              <CalendarPlus className="h-3.5 w-3.5" /> Add Holiday
            </Button>
          </form>

          <div className="divide-y divide-border-subtle rounded-lg border border-border-subtle">
            {holidays.length === 0 ? (
              <p className="p-4 text-center text-sm text-fg-muted">No holidays scheduled.</p>
            ) : (
              holidays.map((h) => (
                <div key={h.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <div>
                    <span className="font-mono font-medium">{h.holiday_date}</span>
                    <span className="ml-3 text-fg-primary">{h.title}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteHoliday(h.id)}
                    aria-label="Remove holiday"
                    className="rounded p-1 text-rose-500 hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
