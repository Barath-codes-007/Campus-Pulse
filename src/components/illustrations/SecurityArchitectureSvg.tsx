import React from 'react';

export function SecurityArchitectureSvg({
  className = '',
  tone = 'auto',
}: {
  className?: string;
  tone?: 'auto' | 'dark';
}) {
  const isDark = tone === 'dark';
  const strokeMain = isDark ? 'rgba(244,240,232,0.22)' : 'rgb(var(--border-strong))';
  const shadowFill = isDark ? 'rgba(255,255,255,0.03)' : 'rgb(var(--bg-subtle))';
  const shadowStroke = isDark ? 'rgba(255,255,255,0.08)' : 'rgb(var(--border-subtle))';
  const cardFill = isDark ? '#0F1A1D' : 'rgb(var(--bg-surface))';
  const titleFill = isDark ? '#F4F0E8' : 'rgb(var(--fg-primary))';
  const subFill = isDark ? '#9BA8AB' : 'rgb(var(--fg-muted))';
  const arrowFill = isDark ? '#D6B07A' : 'rgb(var(--accent-bronze))';

  const nodes = [
    {
      x: 16,
      step: '01',
      title: 'Student Device',
      sub: 'HttpOnly + CSRF',
      accent: '#D6B07A',
    },
    {
      x: 196,
      step: '02',
      title: 'Campus Gateway',
      sub: 'CIDR + HMAC JTI',
      accent: '#3AC492',
    },
    {
      x: 376,
      step: '03',
      title: 'Trusted Proxy',
      sub: 'Right-to-Left XFF',
      accent: '#66ACE4',
    },
    {
      x: 556,
      step: '04',
      title: 'PostgreSQL Core',
      sub: 'UNIQUE + Idempotent',
      accent: '#3AC492',
    },
    {
      x: 736,
      step: '05',
      title: 'Audit Ledger',
      sub: 'SHA-256 Hash Chain',
      accent: '#D6B07A',
    },
  ];

  return (
    <svg
      viewBox="0 0 912 164"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label="CampusPulse server-side verification pipeline from student device through campus gateway, trusted proxy, PostgreSQL core, and hash-chained audit ledger"
    >
      {/* Connection hairlines */}
      <g stroke={strokeMain} strokeWidth="1.2">
        <line x1="176" y1="82" x2="196" y2="82" />
        <line x1="356" y1="82" x2="376" y2="82" />
        <line x1="536" y1="82" x2="556" y2="82" />
        <line x1="716" y1="82" x2="736" y2="82" />
      </g>
      <g fill={arrowFill}>
        <polygon points="196,82 189,78 189,86" />
        <polygon points="376,82 369,78 369,86" />
        <polygon points="556,82 549,78 549,86" />
        <polygon points="736,82 729,78 729,86" />
      </g>

      {nodes.map((node) => (
        <g key={node.step} transform={`translate(${node.x}, 24)`}>
          {/* Subtle architectural base shadow */}
          <rect
            x="4"
            y="6"
            width="160"
            height="112"
            rx="10"
            fill={shadowFill}
            stroke={shadowStroke}
            strokeWidth="1"
          />
          {/* Primary plate */}
          <rect
            x="0"
            y="0"
            width="160"
            height="112"
            rx="10"
            fill={cardFill}
            stroke={strokeMain}
            strokeWidth="1.2"
          />
          {/* Top hairline accent */}
          <path d="M12 0H148" stroke={node.accent} strokeWidth="2.5" strokeLinecap="round" />
          {/* Step tag */}
          <text
            x="16"
            y="28"
            fill={node.accent}
            fontFamily="var(--font-mono), monospace"
            fontSize="11"
            fontWeight="600"
            letterSpacing="0.08em"
          >
            {node.step}
          </text>
          {/* Node status dot */}
          <circle cx="140" cy="24" r="3.5" fill={node.accent} />
          {/* Node title */}
          <text
            x="16"
            y="66"
            fill={titleFill}
            fontFamily="var(--font-sans), sans-serif"
            fontSize="14"
            fontWeight="600"
          >
            {node.title}
          </text>
          {/* Sub label */}
          <text
            x="16"
            y="88"
            fill={subFill}
            fontFamily="var(--font-mono), monospace"
            fontSize="10.5"
          >
            {node.sub}
          </text>
        </g>
      ))}
    </svg>
  );
}
