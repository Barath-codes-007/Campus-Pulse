'use client';

import React from 'react';
import { Plus, Trash2, Wifi, ShieldCheck } from 'lucide-react';
import { apiFetch } from '@/lib/client-api';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';

interface NetworkItem {
  id: string;
  label: string;
  cidr: string;
  gateway_id: string | null;
  verification_mode: 'IP_CIDR' | 'GATEWAY_SIGNED_TOKEN' | 'HYBRID';
  is_active: boolean;
}

export function NetworksTab({ role }: { role: string }) {
  const { pushToast } = useToast();
  const [networks, setNetworks] = React.useState<NetworkItem[]>([]);
  const [callerIp, setCallerIp] = React.useState('');
  const [modalOpen, setModalOpen] = React.useState(false);
  const [label, setLabel] = React.useState('');
  const [cidr, setCidr] = React.useState('');
  const [gatewayId, setGatewayId] = React.useState('');
  const [mode, setMode] = React.useState<'IP_CIDR' | 'GATEWAY_SIGNED_TOKEN' | 'HYBRID'>('IP_CIDR');
  const [saving, setSaving] = React.useState(false);

  const isSuperAdmin = role === 'SUPER_ADMIN';

  const load = React.useCallback(async () => {
    const res = await apiFetch<{
      ok: boolean;
      networks: NetworkItem[];
      detectedCallerIp: string;
    }>('/api/admin/networks');
    if (res.ok) {
      setNetworks(res.data.networks);
      setCallerIp(res.data.detectedCallerIp);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ ok?: boolean; error?: string }>('/api/admin/networks', {
        method: 'POST',
        body: JSON.stringify({ label, cidr, gatewayId: gatewayId || undefined, verificationMode: mode }),
      });
      if (!res.ok) {
        pushToast({ title: 'Error', message: res.data.error, tone: 'error' });
        return;
      }
      pushToast({ title: 'Authorized network added', tone: 'success' });
      setModalOpen(false);
      setLabel('');
      setCidr('');
      setGatewayId('');
      load();
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (n: NetworkItem) => {
    const res = await apiFetch('/api/admin/networks', {
      method: 'PATCH',
      body: JSON.stringify({ id: n.id, isActive: !n.is_active }),
    });
    if (res.ok) load();
  };

  const handleDelete = async (n: NetworkItem) => {
    if (!confirm(`Remove authorized network "${n.label}" (${n.cidr})?`)) return;
    const res = await apiFetch(`/api/admin/networks?id=${encodeURIComponent(n.id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      pushToast({ title: 'Network removed', tone: 'info' });
      load();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-medium tracking-tight text-fg-primary">
            Campus Network &amp; Wi-Fi Verification
          </h2>
          <p className="text-sm text-fg-muted">
            Server-side IP/CIDR allowlist and optional cryptographic Wi-Fi gateway attestation
          </p>
        </div>
        {isSuperAdmin && (
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> Add Authorized Network
          </Button>
        )}
      </div>

      <Card className="border-status-success/25 bg-status-success/5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-status-success" />
            <span>
              Server-resolved IP for your current session:{' '}
              <span className="rounded-md border border-border-subtle bg-bg-surface px-2 py-0.5 font-mono text-xs font-semibold tabular-nums">
                {callerIp}
              </span>
            </span>
          </div>
          <span className="text-xs text-fg-secondary">
            Enable <strong className="font-mono">HYBRID</strong> or{' '}
            <strong className="font-mono">GATEWAY_SIGNED_TOKEN</strong> with a campus NAC for
            stronger physical-presence assurance.
          </span>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader
          title="Configured Campus Networks"
          description="Only Super Admins can modify network policies"
        />
        <div className="divide-y divide-border-subtle">
          {networks.map((n) => (
            <div
              key={n.id}
              className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 text-sm"
            >
              <div className="flex items-start gap-3">
                <Wifi
                  className={`mt-0.5 h-4 w-4 ${n.is_active ? 'text-status-success' : 'text-fg-muted'}`}
                />
                <div>
                  <p className="font-medium text-fg-primary">{n.label}</p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-fg-muted">
                    CIDR: {n.cidr} &middot; Mode: {n.verification_mode}
                    {n.gateway_id ? ` · Gateway: ${n.gateway_id}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge
                  status={n.is_active ? 'SUCCESS' : 'REJECTED'}
                  label={n.is_active ? 'Active' : 'Disabled'}
                />
                {isSuperAdmin && (
                  <>
                    <Button variant="secondary" size="sm" onClick={() => handleToggle(n)}>
                      {n.is_active ? 'Disable' : 'Enable'}
                    </Button>
                    <button
                      type="button"
                      onClick={() => handleDelete(n)}
                      aria-label="Delete network"
                      className="rounded-lg p-1.5 text-status-danger transition-colors hover:bg-status-danger/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Authorized School Network">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-fg-secondary">Network Label *</label>
            <input
              required
              placeholder="e.g. Science Wing Wi-Fi Gateway"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-fg-secondary">Public IP / CIDR *</label>
            <input
              required
              placeholder="e.g. 203.0.113.24/32 or 10.20.0.0/16"
              value={cidr}
              onChange={(e) => setCidr(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-fg-secondary">Verification Mode *</label>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as 'IP_CIDR' | 'GATEWAY_SIGNED_TOKEN' | 'HYBRID')}
              className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 text-sm"
            >
              <option value="IP_CIDR">IP / CIDR Match</option>
              <option value="HYBRID">Hybrid (IP CIDR + Gateway Signed Token)</option>
              <option value="GATEWAY_SIGNED_TOKEN">Gateway Signed Token</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-fg-secondary">Gateway ID (optional)</label>
            <input
              placeholder="e.g. GW-CAMPUS-CORE-01"
              value={gatewayId}
              onChange={(e) => setGatewayId(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 font-mono text-sm"
            />
          </div>
          <Button type="submit" loading={saving} className="w-full">
            Save Network Rule
          </Button>
        </form>
      </Modal>
    </div>
  );
}
