import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        bg: {
          canvas: 'rgb(var(--bg-canvas) / <alpha-value>)',
          surface: 'rgb(var(--bg-surface) / <alpha-value>)',
          elevated: 'rgb(var(--bg-elevated) / <alpha-value>)',
          subtle: 'rgb(var(--bg-subtle) / <alpha-value>)',
        },
        fg: {
          primary: 'rgb(var(--fg-primary) / <alpha-value>)',
          secondary: 'rgb(var(--fg-secondary) / <alpha-value>)',
          muted: 'rgb(var(--fg-muted) / <alpha-value>)',
        },
        border: {
          subtle: 'rgb(var(--border-subtle) / <alpha-value>)',
          strong: 'rgb(var(--border-strong) / <alpha-value>)',
        },
        brand: {
          primary: 'rgb(var(--brand-primary) / <alpha-value>)',
          hover: 'rgb(var(--brand-hover) / <alpha-value>)',
          soft: 'rgb(var(--brand-soft) / <alpha-value>)',
        },
        accent: {
          bronze: 'rgb(var(--accent-bronze) / <alpha-value>)',
          'bronze-soft': 'rgb(var(--accent-bronze-soft) / <alpha-value>)',
        },
        status: {
          success: 'rgb(var(--status-success) / <alpha-value>)',
          warning: 'rgb(var(--status-warning) / <alpha-value>)',
          danger: 'rgb(var(--status-danger) / <alpha-value>)',
          info: 'rgb(var(--status-info) / <alpha-value>)',
        },
      },
      fontFamily: {
        display: ['var(--font-display)', 'Georgia', 'serif'],
        sans: ['var(--font-sans)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        xs: '0 1px 2px 0 rgb(15 24 26 / 0.04)',
        sm: '0 2px 6px -1px rgb(15 24 26 / 0.06), 0 1px 2px -1px rgb(15 24 26 / 0.04)',
        md: '0 8px 20px -6px rgb(15 24 26 / 0.09), 0 3px 8px -3px rgb(15 24 26 / 0.05)',
        lg: '0 20px 44px -14px rgb(15 24 26 / 0.14), 0 6px 14px -6px rgb(15 24 26 / 0.07)',
      },
      keyframes: {
        'beacon-ring': {
          '0%': { transform: 'scale(0.85)', opacity: '0.65' },
          '70%, 100%': { transform: 'scale(1.85)', opacity: '0' },
        },
      },
      animation: {
        'beacon-ring': 'beacon-ring 2.6s cubic-bezier(0.22, 1, 0.36, 1) infinite',
      },
    },
  },
  plugins: [],
};

export default config;
