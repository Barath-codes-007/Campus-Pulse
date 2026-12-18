'use client';

import React from 'react';
import { Moon, Sun } from 'lucide-react';

export function ThemeToggle() {
  const [dark, setDark] = React.useState(false);

  React.useEffect(() => {
    const isDark = document.documentElement.classList.contains('dark');
    setDark(isDark);
  }, []);

  const toggle = () => {
    const next = !dark;
    document.documentElement.classList.toggle('dark', next);
    try {
      localStorage.setItem('cp_theme', next ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
    setDark(next);
    window.dispatchEvent(new CustomEvent('cp-theme-change', { detail: { dark: next } }));
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? 'Switch to daylight limestone mode' : 'Switch to twilight courtyard mode'}
      title={dark ? 'Daylight Limestone' : 'Twilight Courtyard'}
      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border-subtle bg-bg-surface text-fg-secondary transition-colors hover:border-border-strong hover:bg-bg-subtle hover:text-fg-primary"
    >
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}
