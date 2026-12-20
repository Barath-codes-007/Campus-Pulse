'use client';

import React from 'react';
import {
  LayoutDashboard,
  Users,
  BookOpen,
  ClipboardCheck,
  BarChart3,
  CalendarClock,
  Wifi,
  ShieldCheck,
  ScanFace,
  Settings,
  UserCog,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/client-api';
import { LoginView } from '@/components/auth/LoginView';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Skeleton } from '@/components/ui/Feedback';
import { OverviewTab } from '@/components/admin/OverviewTab';
import { StudentsTab } from '@/components/admin/StudentsTab';
import { ClassesTab } from '@/components/admin/ClassesTab';
import { AttendanceTab } from '@/components/admin/AttendanceTab';
import { ReportsTab } from '@/components/admin/ReportsTab';
import { LeavesTab } from '@/components/admin/LeavesTab';
import { NetworksTab } from '@/components/admin/NetworksTab';
import { SecurityTab } from '@/components/admin/SecurityTab';
import { BiometricManagementTab } from '@/components/admin/BiometricManagementTab';
import { SettingsTab } from '@/components/admin/SettingsTab';
import { UsersTab } from '@/components/admin/UsersTab';

interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: 'SUPER_ADMIN' | 'ADMIN' | 'TEACHER' | 'STUDENT';
  mfaEnabled: boolean;
}

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', group: 'Operations', icon: LayoutDashboard, roles: ['SUPER_ADMIN', 'ADMIN', 'TEACHER'] },
  { id: 'students', label: 'Students', group: 'Operations', icon: Users, roles: ['SUPER_ADMIN', 'ADMIN', 'TEACHER'] },
  { id: 'classes', label: 'Classes', group: 'Operations', icon: BookOpen, roles: ['SUPER_ADMIN', 'ADMIN', 'TEACHER'] },
  { id: 'attendance', label: 'Attendance', group: 'Operations', icon: ClipboardCheck, roles: ['SUPER_ADMIN', 'ADMIN', 'TEACHER'] },
  { id: 'reports', label: 'Reports', group: 'Operations', icon: BarChart3, roles: ['SUPER_ADMIN', 'ADMIN', 'TEACHER'] },
  { id: 'leaves', label: 'Leave Requests', group: 'Operations', icon: CalendarClock, roles: ['SUPER_ADMIN', 'ADMIN', 'TEACHER'] },
  { id: 'networks', label: 'Campus Networks', group: 'Governance', icon: Wifi, roles: ['SUPER_ADMIN', 'ADMIN'] },
  { id: 'biometrics', label: 'Biometric Management', group: 'Governance', icon: ScanFace, roles: ['SUPER_ADMIN', 'ADMIN'] },
  { id: 'security', label: 'Security & Auth', group: 'Governance', icon: ShieldCheck, roles: ['SUPER_ADMIN', 'ADMIN'] },
  { id: 'settings', label: 'System Settings', group: 'Governance', icon: Settings, roles: ['SUPER_ADMIN', 'ADMIN'] },
  { id: 'users', label: 'Users & Roles', group: 'Governance', icon: UserCog, roles: ['SUPER_ADMIN', 'ADMIN'] },
] as const;

export default function AdminPortalPage() {
  const [authState, setAuthState] = React.useState<'checking' | 'unauthenticated' | 'authenticated'>('checking');
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [activeTab, setActiveTab] = React.useState('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const checkAuth = React.useCallback(async () => {
    try {
      const res = await apiFetch<{ ok?: boolean; user?: AuthUser }>('/api/auth/me');
      if (!res.ok || !res.data.user || res.data.user.role === 'STUDENT') {
        setAuthState('unauthenticated');
        setUser(null);
        return;
      }
      setUser(res.data.user);
      setAuthState('authenticated');
    } catch {
      setAuthState('unauthenticated');
      setUser(null);
    }
  }, []);

  React.useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setAuthState('unauthenticated');
    setUser(null);
  };

  if (authState === 'checking') {
    return (
      <div className="flex min-h-screen bg-bg-canvas p-6">
        <Skeleton className="h-[85vh] w-full" />
      </div>
    );
  }

  if (authState === 'unauthenticated' || !user) {
    return (
      <LoginView
        portal="admin"
        title="Admin & Faculty Portal"
        subtitle="Sign in with your Administrator or Teacher account"
        onSuccess={checkAuth}
      />
    );
  }

  const allowedNav = NAV_ITEMS.filter((item) => (item.roles as readonly string[]).includes(user.role));
  const opsNav = allowedNav.filter((n) => n.group === 'Operations');
  const govNav = allowedNav.filter((n) => n.group === 'Governance');
  const currentNav = allowedNav.find((n) => n.id === activeTab);

  const renderNavSection = (
    title: string,
    items: typeof allowedNav,
    onSelect?: () => void
  ) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-1">
        <p className="px-3.5 pb-1.5 pt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[#BFC6C7]/70">
          {title}
        </p>
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                onSelect?.();
              }}
              className={`relative flex w-full items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors ${
                active
                  ? 'bg-[#1D4846] text-[#F4F0E8]'
                  : 'text-[#C9D2D1] hover:bg-white/5 hover:text-[#F4F0E8]'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-y-2 left-0 w-[3px] rounded-r bg-[#D6B07A]"
                />
              )}
              <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#D6B07A]' : 'opacity-80'}`} />
              {item.label}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="flex min-h-screen bg-bg-canvas text-fg-primary">
      {/* Desktop Evergreen Architectural Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#1F3F3D] bg-[#0F2625] text-[#F4F0E8] lg:flex">
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
          <img src="/logo-mark.svg" alt="CampusPulse" className="h-9 w-9 shrink-0" />
          <div className="min-w-0">
            <p className="truncate font-display text-base font-semibold tracking-tight text-[#F4F0E8]">
              CampusPulse
            </p>
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#D6B07A]">
              {user.role.replace('_', ' ')}
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto p-3" aria-label="Admin Navigation">
          {renderNavSection('Operations', opsNav)}
          {renderNavSection('Governance', govNav)}
        </nav>

        <div className="border-t border-white/10 p-4">
          <div className="mb-3 rounded-lg bg-white/5 px-3 py-2.5">
            <p className="truncate text-sm font-medium text-[#F4F0E8]">{user.fullName}</p>
            <p className="truncate font-mono text-[11px] text-[#BFC6C7]/75">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-[#C9D2D1] transition-colors hover:bg-white/10 hover:text-[#F4F0E8]"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-72 flex-col bg-[#0F2625] text-[#F4F0E8] shadow-xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
              <div className="flex items-center gap-2.5">
                <img src="/logo-mark.svg" alt="" className="h-8 w-8" />
                <span className="font-display text-base font-semibold">CampusPulse</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-[#C9D2D1] hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-4 overflow-y-auto p-3">
              {renderNavSection('Operations', opsNav, () => setMobileMenuOpen(false))}
              {renderNavSection('Governance', govNav, () => setMobileMenuOpen(false))}
            </nav>
            <div className="border-t border-white/10 p-3">
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-[#C9D2D1] hover:bg-white/10"
              >
                <LogOut className="h-4 w-4" /> Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-border-subtle bg-bg-surface/95 px-4 py-3 backdrop-blur-sm sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg border border-border-subtle p-1.5 text-fg-secondary hover:bg-bg-subtle lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <h1 className="font-display text-lg font-medium leading-tight tracking-tight text-fg-primary">
                {currentNav?.label ?? 'Dashboard'}
              </h1>
              <p className="hidden font-mono text-[10px] uppercase tracking-[0.12em] text-fg-muted sm:block">
                {currentNav?.group ?? 'Operations'} &middot; Administration Console
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden rounded-md border border-border-strong/70 bg-bg-canvas px-2.5 py-1 font-mono text-[11px] font-medium uppercase tracking-wider text-fg-secondary sm:inline-block">
              {user.role.replace('_', ' ')}
            </span>
            <ThemeToggle />
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign out"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-subtle px-2.5 text-sm font-medium text-fg-secondary hover:bg-bg-subtle lg:hidden"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1380px] flex-1 p-4 sm:p-6 lg:p-8">
          {activeTab === 'overview' && <OverviewTab role={user.role} onNavigate={setActiveTab} />}
          {activeTab === 'students' && <StudentsTab role={user.role} />}
          {activeTab === 'classes' && <ClassesTab role={user.role} />}
          {activeTab === 'attendance' && <AttendanceTab />}
          {activeTab === 'reports' && <ReportsTab />}
          {activeTab === 'leaves' && <LeavesTab />}
          {activeTab === 'networks' && <NetworksTab role={user.role} />}
          {activeTab === 'biometrics' && <BiometricManagementTab />}
          {activeTab === 'security' && (
            <SecurityTab mfaEnabled={user.mfaEnabled} onRefreshAuth={checkAuth} />
          )}
          {activeTab === 'settings' && <SettingsTab role={user.role} />}
          {activeTab === 'users' && <UsersTab role={user.role} />}
        </main>
      </div>
    </div>
  );
}
