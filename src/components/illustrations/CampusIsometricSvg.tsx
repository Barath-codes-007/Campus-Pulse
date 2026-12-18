import React from 'react';

interface CampusIsometricSvgProps {
  beaconState?: 'verified' | 'restricted' | 'warning' | 'neutral';
  className?: string;
}

export function CampusIsometricSvg({
  beaconState = 'verified',
  className = '',
}: CampusIsometricSvgProps) {
  const beaconColor =
    beaconState === 'verified'
      ? '#10B981'
      : beaconState === 'restricted'
        ? '#DC4A52'
        : beaconState === 'warning'
          ? '#D99326'
          : '#D6B07A';

  return (
    <svg
      viewBox="0 0 640 420"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label="Isometric architectural illustration of the CampusPulse academy quadrangle and verification beacon tower"
    >
      <defs>
        <linearGradient id="cp-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgb(var(--bg-subtle))" stopOpacity="0.95" />
          <stop offset="100%" stopColor="rgb(var(--bg-canvas))" stopOpacity="0.2" />
        </linearGradient>
        <linearGradient id="cp-pool" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#133433" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#1E5250" stopOpacity="0.7" />
        </linearGradient>
        <radialGradient id="cp-beacon-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={beaconColor} stopOpacity="0.55" />
          <stop offset="100%" stopColor={beaconColor} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Architectural horizon backdrop */}
      <rect width="640" height="420" fill="url(#cp-sky)" />

      {/* Subtle architectural drafting grid */}
      <g stroke="rgb(var(--border-subtle))" strokeOpacity="0.55" strokeWidth="0.8">
        <path d="M40 245L320 85L600 245L320 405L40 245Z" strokeDasharray="3 5" />
        <path d="M110 245L320 125L530 245L320 365L110 245Z" />
      </g>

      {/* Campus plinth ground diamond */}
      <polygon
        points="320,108 552,240 320,372 88,240"
        fill="rgb(var(--bg-surface))"
        stroke="rgb(var(--border-strong))"
        strokeWidth="1.2"
      />
      <polygon
        points="88,240 320,372 320,386 88,254"
        fill="rgb(var(--bg-subtle))"
        stroke="rgb(var(--border-strong))"
        strokeWidth="1"
      />
      <polygon
        points="320,372 552,240 552,254 320,386"
        fill="rgb(var(--border-subtle))"
        stroke="rgb(var(--border-strong))"
        strokeWidth="1"
      />

      {/* Network security perimeter hairline */}
      <polygon
        points="320,118 536,240 320,362 104,240"
        stroke={beaconColor}
        strokeOpacity="0.5"
        strokeWidth="1.1"
        strokeDasharray="6 4"
      />

      {/* Stepped stone causeway */}
      <polygon
        points="248,288 308,322 260,349 200,315"
        fill="rgb(var(--bg-subtle))"
        stroke="rgb(var(--border-strong))"
        strokeWidth="0.9"
      />
      <line x1="216" y1="306" x2="276" y2="340" stroke="rgb(var(--border-strong))" strokeWidth="0.8" />
      <line x1="232" y1="297" x2="292" y2="331" stroke="rgb(var(--border-strong))" strokeWidth="0.8" />

      {/* Courtyard reflecting pool */}
      <polygon
        points="286,258 378,206 432,237 340,289"
        fill="url(#cp-pool)"
        stroke="rgb(var(--border-strong))"
        strokeWidth="1"
      />
      <line x1="312" y1="262" x2="368" y2="230" stroke="#F4F0E8" strokeOpacity="0.25" strokeWidth="1" />
      <line x1="340" y1="274" x2="392" y2="244" stroke="#F4F0E8" strokeOpacity="0.18" strokeWidth="1" />

      {/* Left Colonnade Wing */}
      <g>
        <polygon
          points="132,226 218,176 248,193 162,243"
          fill="rgb(var(--bg-elevated))"
          stroke="rgb(var(--fg-primary))"
          strokeWidth="1.1"
        />
        <polygon
          points="132,226 162,243 162,262 132,245"
          fill="rgb(var(--bg-subtle))"
          stroke="rgb(var(--fg-primary))"
          strokeWidth="1.1"
        />
        <polygon
          points="162,243 248,193 248,212 162,262"
          fill="#133433"
          fillOpacity="0.82"
          stroke="rgb(var(--fg-primary))"
          strokeWidth="1.1"
        />
        {/* Vertical architectural louvers */}
        <g stroke="#D6B07A" strokeWidth="1" strokeOpacity="0.75">
          <line x1="178" y1="234" x2="178" y2="253" />
          <line x1="194" y1="225" x2="194" y2="244" />
          <line x1="210" y1="216" x2="210" y2="235" />
          <line x1="226" y1="207" x2="226" y2="226" />
        </g>
      </g>

      {/* Main Academic Pavilion */}
      <g>
        {/* Lower stone podium */}
        <polygon
          points="206,182 320,116 406,166 292,232"
          fill="rgb(var(--bg-elevated))"
          stroke="rgb(var(--fg-primary))"
          strokeWidth="1.2"
        />
        <polygon
          points="206,182 292,232 292,268 206,218"
          fill="rgb(var(--bg-subtle))"
          stroke="rgb(var(--fg-primary))"
          strokeWidth="1.2"
        />
        <polygon
          points="292,232 406,166 406,202 292,268"
          fill="#133433"
          fillOpacity="0.9"
          stroke="rgb(var(--fg-primary))"
          strokeWidth="1.2"
        />
        {/* Warm atrium glazing & bronze mullions */}
        <polygon
          points="306,232 392,182 392,202 306,252"
          fill="#D6B07A"
          fillOpacity="0.28"
        />
        <g stroke="#D6B07A" strokeWidth="1.1">
          <line x1="322" y1="215" x2="322" y2="250" />
          <line x1="340" y1="204" x2="340" y2="239" />
          <line x1="358" y1="194" x2="358" y2="229" />
          <line x1="376" y1="183" x2="376" y2="218" />
          <line x1="392" y1="174" x2="392" y2="209" />
        </g>

        {/* Cantilevered upper roof slab */}
        <polygon
          points="194,168 320,96 420,154 294,226"
          fill="rgb(var(--bg-surface))"
          stroke="rgb(var(--fg-primary))"
          strokeWidth="1.3"
        />
        <polygon
          points="194,168 294,226 294,238 194,180"
          fill="rgb(var(--border-subtle))"
          stroke="rgb(var(--fg-primary))"
          strokeWidth="1.1"
        />
        <polygon
          points="294,226 420,154 420,166 294,238"
          fill="rgb(var(--bg-subtle))"
          stroke="rgb(var(--fg-primary))"
          strokeWidth="1.1"
        />
        {/* Upper recessed clerestory */}
        <polygon
          points="250,148 320,108 378,142 308,182"
          fill="rgb(var(--bg-elevated))"
          stroke="rgb(var(--fg-primary))"
          strokeWidth="1"
        />
      </g>

      {/* Campanile Clock & Network Beacon Tower */}
      <g>
        <polygon
          points="414,196 446,178 478,196 446,214"
          fill="rgb(var(--bg-subtle))"
          stroke="rgb(var(--fg-primary))"
          strokeWidth="1"
        />
        {/* Tower shaft */}
        <polygon
          points="422,86 446,72 446,192 422,206"
          fill="rgb(var(--bg-elevated))"
          stroke="rgb(var(--fg-primary))"
          strokeWidth="1.2"
        />
        <polygon
          points="446,72 470,86 470,206 446,192"
          fill="rgb(var(--bg-subtle))"
          stroke="rgb(var(--fg-primary))"
          strokeWidth="1.2"
        />
        {/* Bronze clock band */}
        <polygon
          points="422,108 446,94 446,106 422,120"
          fill="#9E703A"
          fillOpacity="0.85"
        />
        <polygon
          points="446,94 470,108 470,120 446,106"
          fill="#7D562A"
          fillOpacity="0.9"
        />
        {/* Beacon lantern crown */}
        <polygon
          points="422,86 446,72 470,86 446,100"
          fill="#133433"
          stroke="rgb(var(--fg-primary))"
          strokeWidth="1.1"
        />
        <polygon
          points="428,64 446,54 446,78 428,88"
          fill={beaconColor}
          fillOpacity="0.72"
          stroke="rgb(var(--fg-primary))"
          strokeWidth="1"
        />
        <polygon
          points="446,54 464,64 464,88 446,78"
          fill={beaconColor}
          fillOpacity="0.92"
          stroke="rgb(var(--fg-primary))"
          strokeWidth="1"
        />
        {/* Lantern spire roof */}
        <polygon
          points="420,64 446,48 472,64 446,78"
          fill="#133433"
          stroke="#D6B07A"
          strokeWidth="1.1"
        />
        <line x1="446" y1="48" x2="446" y2="28" stroke="#D6B07A" strokeWidth="1.5" />
        {/* Beacon glow */}
        <circle cx="446" cy="70" r="34" fill="url(#cp-beacon-glow)" />
        <circle
          cx="446"
          cy="70"
          r="20"
          stroke={beaconColor}
          strokeOpacity="0.45"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
      </g>

      {/* Stylized Architectural Courtyard Trees */}
      <g>
        <line x1="146" y1="278" x2="146" y2="296" stroke="#5A4B3C" strokeWidth="2.5" strokeLinecap="round" />
        <ellipse cx="146" cy="268" rx="18" ry="12" fill="#2E594B" fillOpacity="0.88" stroke="#133433" strokeWidth="0.9" />
        <ellipse cx="146" cy="260" rx="12" ry="8" fill="#467663" fillOpacity="0.85" />

        <line x1="488" y1="262" x2="488" y2="282" stroke="#5A4B3C" strokeWidth="2.5" strokeLinecap="round" />
        <ellipse cx="488" cy="252" rx="17" ry="11" fill="#2E594B" fillOpacity="0.88" stroke="#133433" strokeWidth="0.9" />
        <ellipse cx="488" cy="245" rx="11" ry="7" fill="#467663" fillOpacity="0.85" />

        <line x1="252" y1="126" x2="252" y2="144" stroke="#5A4B3C" strokeWidth="2" strokeLinecap="round" />
        <ellipse cx="252" cy="118" rx="14" ry="9" fill="#3B6858" fillOpacity="0.8" />
      </g>
    </svg>
  );
}
