'use client';

import React from 'react';
import { Lock, Shield, KeyRound, ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { apiFetch } from '@/lib/client-api';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useToast } from '@/components/ui/Toast';
import { CampusWorldLoader } from '@/components/three/CampusWorldLoader';
import { CampusIsometricSvg } from '@/components/illustrations/CampusIsometricSvg';

export function LoginView({
  portal,
  title,
  subtitle,
  onSuccess,
}: {
  portal: 'student' | 'admin';
  title: string;
  subtitle: string;
  onSuccess: () => void;
}) {
  const { pushToast } = useToast();
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [totpCode, setTotpCode] = React.useState('');
  const [mfaRequired, setMfaRequired] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');

  // Reset Password Modal
  const [resetOpen, setResetOpen] = React.useState(false);
  const [resetEmail, setResetEmail] = React.useState('');
  const [resetToken, setResetToken] = React.useState('');
  const [resetNewPw, setResetNewPw] = React.useState('');
  const [resetStep, setResetStep] = React.useState<'request' | 'confirm'>('request');
  const [resetLoading, setResetLoading] = React.useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{
        ok?: boolean;
        error?: string;
        mfaRequired?: boolean;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password,
          portal,
          ...(mfaRequired && totpCode ? { totpCode } : {}),
        }),
      });

      if (res.data.mfaRequired) {
        setMfaRequired(true);
        setError('Two-factor authentication is enabled. Enter your 6-digit code.');
        return;
      }

      if (!res.ok) {
        setError(res.data.error ?? 'Authentication failed');
        return;
      }

      pushToast({ title: 'Signed in', message: 'Session established securely.', tone: 'success' });
      onSuccess();
    } catch {
      setError('Unable to reach server. Please check your connection.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetLoading(true);
    try {
      const res = await apiFetch<{ ok?: boolean; message?: string; devResetToken?: string }>(
        '/api/auth/reset-password',
        {
          method: 'POST',
          body: JSON.stringify({ email: resetEmail }),
        }
      );
      if (res.data.devResetToken) {
        setResetToken(res.data.devResetToken);
        pushToast({
          title: 'Dev Reset Token Generated',
          message: 'Token prefilled for local verification.',
          tone: 'info',
        });
      } else {
        pushToast({
          title: 'Reset Requested',
          message: res.data.message ?? 'Check your school email for reset instructions.',
          tone: 'info',
        });
      }
      setResetStep('confirm');
    } finally {
      setResetLoading(false);
    }
  };

  const handleResetConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetLoading(true);
    try {
      const res = await apiFetch<{ ok?: boolean; error?: string; message?: string }>(
        '/api/auth/reset-password',
        {
          method: 'POST',
          body: JSON.stringify({ token: resetToken, newPassword: resetNewPw }),
        }
      );
      if (!res.ok) {
        pushToast({ title: 'Reset failed', message: res.data.error ?? 'Invalid token', tone: 'error' });
        return;
      }
      pushToast({ title: 'Password updated', message: 'Sign in with your new password.', tone: 'success' });
      setResetOpen(false);
      setResetStep('request');
      setResetToken('');
      setResetNewPw('');
    } finally {
      setResetLoading(false);
    }
  };

  const isAdmin = portal === 'admin';

  return (
    <div className="grid min-h-screen bg-bg-canvas lg:grid-cols-12">
      {/* Left Architectural 3D Campus Panel (Desktop) */}
      <div className="relative hidden overflow-hidden border-r border-border-subtle lg:col-span-7 lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0">
          <CampusWorldLoader
            variant="auth"
            beaconState={isAdmin ? 'neutral' : 'verified'}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(to top, rgb(var(--bg-canvas) / 0.88) 0%, rgb(var(--bg-canvas) / 0.14) 45%, rgb(var(--bg-canvas) / 0.35) 100%)',
            }}
          />
        </div>

        <div className="relative z-10 flex items-center justify-between p-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg border border-border-strong/70 bg-bg-surface/90 px-3.5 py-2 text-sm font-medium text-fg-primary shadow-xs backdrop-blur-sm transition-colors hover:bg-bg-subtle"
          >
            <ArrowLeft className="h-4 w-4" /> Portal Home
          </Link>
          <span className="rounded-full border border-border-strong/70 bg-bg-surface/90 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.12em] text-fg-secondary backdrop-blur-sm">
            {isAdmin ? 'Restricted Faculty Gate' : 'Campus Arrival Gate'}
          </span>
        </div>

        <div className="relative z-10 max-w-lg p-10">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bronze">
            CampusPulse &middot; {isAdmin ? 'Enterprise Console' : 'Student Check-In'}
          </p>
          <h2 className="mt-2 font-display text-3xl font-medium leading-tight tracking-tight text-fg-primary xl:text-4xl">
            {isAdmin
              ? 'Operational clarity across every classroom and ledger.'
              : 'Verified presence from the moment you reach campus.'}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-fg-secondary">
            {isAdmin
              ? 'Role-scoped administration with Argon2id authentication, optional TOTP MFA, and tamper-resistant SHA-256 audit verification.'
              : 'Sign in to check your live campus Wi-Fi verification status, mark attendance once per day, review history, and submit leave requests.'}
          </p>
        </div>
      </div>

      {/* Right Authentication Form Panel */}
      <div className="flex flex-col bg-bg-surface lg:col-span-5">
        <div className="flex items-center justify-between px-5 py-4 sm:px-8">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-fg-secondary transition-colors hover:text-fg-primary lg:invisible"
          >
            <ArrowLeft className="h-4 w-4" /> Portal Home
          </Link>
          <ThemeToggle />
        </div>

        {/* Mobile compact architectural header */}
        <div className="mx-5 overflow-hidden rounded-xl border border-border-subtle bg-bg-canvas sm:mx-8 lg:hidden">
          <CampusIsometricSvg
            beaconState={isAdmin ? 'neutral' : 'verified'}
            className="h-32 w-full object-cover"
          />
        </div>

        <div className="flex flex-1 items-center justify-center px-5 py-8 sm:px-10">
          <div className="w-full max-w-md">
            <div className="flex items-center gap-3.5">
              <img src="/logo-mark.svg" alt="CampusPulse" className="h-11 w-11 shrink-0" />
              <div>
                <h1 className="font-display text-2xl font-medium tracking-tight text-fg-primary">
                  {title}
                </h1>
                <p className="text-sm text-fg-muted">{subtitle}</p>
              </div>
            </div>

            <form onSubmit={handleLogin} className="mt-8 space-y-5">
              <div>
                <label htmlFor="email" className="block text-sm font-medium text-fg-secondary">
                  School Email <span className="text-status-danger">*</span>
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={portal === 'student' ? 'aarav.sharma@oakridge.edu' : 'admin@oakridge.edu'}
                  className="mt-1.5 h-11 w-full rounded-lg border border-border-strong bg-bg-canvas px-3.5 text-base text-fg-primary placeholder:text-fg-muted/80 transition-colors focus:border-accent-bronze focus:bg-bg-surface focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="password" className="block text-sm font-medium text-fg-secondary">
                    Password <span className="text-status-danger">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setResetOpen(true)}
                    className="text-xs font-medium text-accent-bronze hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <input
                  id="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="mt-1.5 h-11 w-full rounded-lg border border-border-strong bg-bg-canvas px-3.5 text-base text-fg-primary placeholder:text-fg-muted/80 transition-colors focus:border-accent-bronze focus:bg-bg-surface focus:outline-none"
                />
              </div>

              {mfaRequired && (
                <div>
                  <label htmlFor="totp" className="block text-sm font-medium text-fg-secondary">
                    Authenticator / Backup Code <span className="text-status-danger">*</span>
                  </label>
                  <input
                    id="totp"
                    type="text"
                    required
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="6-digit code or XXXX-XXXX"
                    className="mt-1.5 h-11 w-full rounded-lg border border-border-strong bg-bg-canvas px-3.5 font-mono text-base tabular-nums text-fg-primary focus:border-accent-bronze focus:bg-bg-surface focus:outline-none"
                  />
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-status-danger/30 bg-status-danger/10 px-4 py-3 text-sm text-status-danger"
                >
                  {error}
                </div>
              )}

              <Button type="submit" size="lg" loading={loading} className="w-full">
                <Lock className="h-4 w-4" />
                {mfaRequired ? 'Verify & Sign In' : 'Sign In Securely'}
              </Button>
            </form>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-5 text-xs text-fg-muted">
              <span className="inline-flex items-center gap-1.5 font-mono">
                <Shield className="h-3.5 w-3.5 text-status-success" />
                Argon2id + CSRF + HttpOnly
              </span>
              <Link
                href={portal === 'student' ? '/admin' : '/student'}
                className="font-medium text-fg-secondary transition-colors hover:text-fg-primary"
              >
                {portal === 'student' ? 'Staff? Go to /admin' : 'Student? Go to /student'}
              </Link>
            </div>
          </div>
        </div>
      </div>

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset Account Password"
        description="Single-use expiring tokens invalidate all prior sessions upon reset."
      >
        {resetStep === 'request' ? (
          <form onSubmit={handleResetRequest} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-fg-secondary">Account Email</label>
              <input
                type="email"
                required
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 text-sm"
                placeholder="you@oakridge.edu"
              />
            </div>
            <Button type="submit" loading={resetLoading} className="w-full">
              <KeyRound className="h-4 w-4" /> Request Reset Token
            </Button>
          </form>
        ) : (
          <form onSubmit={handleResetConfirm} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-fg-secondary">Reset Token</label>
              <input
                type="text"
                required
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-fg-secondary">New Password</label>
              <input
                type="password"
                required
                value={resetNewPw}
                onChange={(e) => setResetNewPw(e.target.value)}
                placeholder="Minimum 8+ chars (upper, lower, number)"
                className="mt-1.5 h-10 w-full rounded-lg border border-border-strong bg-bg-canvas px-3 text-sm"
              />
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" onClick={() => setResetStep('request')}>
                Back
              </Button>
              <Button type="submit" loading={resetLoading} className="flex-1">
                Confirm Password Reset
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
