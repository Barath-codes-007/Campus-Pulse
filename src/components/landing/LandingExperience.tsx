'use client';

import React from 'react';
import Link from 'next/link';
import gsap from 'gsap';
import {
  ArrowRight,
  ArrowDown,
  Compass,
  Play,
  Sun,
  X,
  Lock,
  ShieldCheck,
  Database,
  RotateCcw,
} from 'lucide-react';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { CampusWorldLoader } from '@/components/three/CampusWorldLoader';
import {
  CAMPUS_CHAPTERS,
  CAMPUS_HOTSPOTS,
  type MoodId,
} from '@/components/three/sceneLedger';
import type { CampusTelemetry } from '@/components/three/CampusWorld';
import { SecurityArchitectureSvg } from '@/components/illustrations/SecurityArchitectureSvg';

const MOOD_OPTIONS: { id: MoodId | null; label: string }[] = [
  { id: null, label: 'Auto' },
  { id: 'dawn', label: 'Dawn' },
  { id: 'morning', label: 'Morning' },
  { id: 'atrium', label: 'Atrium' },
  { id: 'twilight', label: 'Twilight' },
  { id: 'night', label: 'Night' },
];

export function LandingExperience() {
  const [scrollProgress, setScrollProgress] = React.useState(0);
  const [activeIdx, setActiveIdx] = React.useState(0);
  const [freeOrbit, setFreeOrbit] = React.useState(false);
  const [resetSignal, setResetSignal] = React.useState(0);
  const [moodOverride, setMoodOverride] = React.useState<MoodId | null>(null);
  const [moodMenuOpen, setMoodMenuOpen] = React.useState(false);
  const [selectedHotspotId, setSelectedHotspotId] = React.useState<string | null>(null);
  const [hoveredHotspotId, setHoveredHotspotId] = React.useState<string | null>(null);
  const [telemetry, setTelemetry] = React.useState<CampusTelemetry>({
    chapterIndex: 0,
    focalMm: CAMPUS_CHAPTERS[0]!.focalMm,
    moodLabel: 'Golden Dawn',
    rollDeg: 0,
    isDarkSurface: false,
  });

  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const sectionRefs = React.useRef<(HTMLElement | null)[]>([]);

  // Opening DRAFT / SETTLE entrance animation (reduced-motion safe)
  React.useEffect(() => {
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (prefersReduced || !rootRef.current) return;
    const ctx = gsap.context(() => {
      gsap.from('.cp-film-enter', {
        y: 16,
        duration: 0.72,
        ease: 'power3.out',
        clearProps: 'transform',
      });
    }, rootRef);
    return () => ctx.revert();
  }, []);

  // Deterministic native-scroll -> normalized progress [0..1] mapped across chapter centers
  React.useEffect(() => {
    let raf = 0;
    const compute = () => {
      raf = 0;
      const centers = sectionRefs.current
        .filter((el): el is HTMLElement => Boolean(el))
        .map((el) => el.offsetTop + el.offsetHeight * 0.5);
      if (centers.length < 2) return;

      const viewCenter = window.scrollY + window.innerHeight * 0.5;
      const first = centers[0]!;
      const last = centers[centers.length - 1]!;
      let norm = 0;
      if (viewCenter <= first) {
        norm = 0;
      } else if (viewCenter >= last) {
        norm = 1;
      } else {
        for (let i = 0; i < centers.length - 1; i++) {
          const c0 = centers[i]!;
          const c1 = centers[i + 1]!;
          if (viewCenter >= c0 && viewCenter <= c1) {
            const local = (viewCenter - c0) / Math.max(1, c1 - c0);
            norm = (i + local) / (centers.length - 1);
            break;
          }
        }
      }
      setScrollProgress(norm);
      const nearest = Math.round(norm * (CAMPUS_CHAPTERS.length - 1));
      setActiveIdx(nearest);
    };

    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(compute);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    compute();

    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  const jumpToChapter = React.useCallback((idx: number) => {
    setFreeOrbit(false);
    setSelectedHotspotId(null);
    const el = sectionRefs.current[idx];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, []);

  const selectedHotspot = CAMPUS_HOTSPOTS.find((h) => h.id === selectedHotspotId) ?? null;
  const hoveredHotspot = CAMPUS_HOTSPOTS.find((h) => h.id === hoveredHotspotId) ?? null;

  // Adaptive frosted card styling so contrast stays rock-solid across Dawn -> Nightfall!
  const darkSurface = telemetry.isDarkSurface;
  const cardTone = darkSurface
    ? 'border-white/15 bg-[#0D1619]/90 text-[#F4F0E8] shadow-lg'
    : 'border-[#151C20]/15 bg-[#FAF7F0]/90 text-[#151C20] shadow-md';
  const bodyTone = darkSurface ? 'text-[#CBD3D4]' : 'text-[#394349]';
  const mutedTone = darkSurface ? 'text-[#9BA8AB]' : 'text-[#5A646A]';
  const chipTone = darkSurface
    ? 'border-white/15 bg-[#0D1619]/80 text-[#F4F0E8] hover:bg-[#18262B]/90'
    : 'border-[#151C20]/15 bg-[#FAF7F0]/90 text-[#151C20] hover:bg-white';

  return (
    <div ref={rootRef} className="relative min-h-screen bg-[#0B1012]">
      {/* Fixed Full-Viewport Persistent 3D Architectural Film Canvas */}
      <div className={`fixed inset-0 z-0 ${freeOrbit ? 'pointer-events-auto' : 'pointer-events-none'}`}>
        <CampusWorldLoader
          variant="hero"
          scrollProgress={scrollProgress}
          chapter={activeIdx}
          moodOverride={moodOverride}
          freeOrbit={freeOrbit}
          resetSignal={resetSignal}
          onHotspotSelect={(id) => {
            if (id) setSelectedHotspotId(id);
          }}
          onHotspotHover={setHoveredHotspotId}
          onTelemetry={setTelemetry}
        />
      </div>

      {/* Subtle architectural edge vignette (never muddies the 3D centerpiece) */}
      {!freeOrbit && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[1]"
          style={{
            background:
              'radial-gradient(ellipse at center, transparent 48%, rgba(8, 12, 14, 0.28) 100%)',
          }}
        />
      )}

      {/* Fixed Minimal Studio Navbar */}
      <header className="fixed inset-x-0 top-0 z-40 border-b border-white/10 bg-[#0D1619]/80 text-[#F4F0E8] backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-2.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <img src="/logo-mark.svg" alt="CampusPulse emblem" className="h-8 w-8 shrink-0" />
            <div className="leading-tight">
              <span className="font-display text-base font-semibold tracking-tight text-[#F4F0E8]">
                CampusPulse
              </span>
              <span className="ml-2 hidden border-l border-white/20 pl-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#D6B07A] sm:inline-block">
                3D Architecture
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            {/* Free Orbit / Guided Film toggle */}
            <button
              type="button"
              onClick={() => {
                setFreeOrbit((prev) => !prev);
                setSelectedHotspotId(null);
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 font-mono text-[11px] uppercase tracking-wider transition-colors ${
                freeOrbit
                  ? 'border-[#D6B07A] bg-[#D6B07A] text-[#0D1619]'
                  : 'border-white/20 bg-white/5 text-[#F4F0E8] hover:bg-white/15'
              }`}
            >
              {freeOrbit ? <Play className="h-3.5 w-3.5" /> : <Compass className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">
                {freeOrbit ? 'Guided Tour' : 'Free Orbit'}
              </span>
            </button>

            {freeOrbit && (
              <button
                type="button"
                onClick={() => setResetSignal((n) => n + 1)}
                aria-label="Reset camera framing"
                title="Reset camera framing"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/20 bg-white/5 px-2 font-mono text-[11px] uppercase tracking-wider text-[#F4F0E8] transition-colors hover:bg-white/15"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#D6B07A]" />
                <span className="hidden md:inline">Reset</span>
              </button>
            )}

            {/* Atmosphere mood picker */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setMoodMenuOpen((v) => !v)}
                aria-label="Atmosphere lighting mood"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/20 bg-white/5 px-2.5 font-mono text-[11px] uppercase tracking-wider text-[#F4F0E8] transition-colors hover:bg-white/15"
              >
                <Sun className="h-3.5 w-3.5 text-[#D6B07A]" />
                <span className="hidden md:inline">
                  {moodOverride ? moodOverride : 'Auto Mood'}
                </span>
              </button>
              {moodMenuOpen && (
                <div className="absolute right-0 top-10 w-36 rounded-xl border border-white/15 bg-[#0D1619]/95 p-1.5 shadow-xl backdrop-blur-md">
                  {MOOD_OPTIONS.map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => {
                        setMoodOverride(opt.id);
                        setMoodMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left font-mono text-[11px] uppercase tracking-wider transition-colors ${
                        moodOverride === opt.id
                          ? 'bg-[#D6B07A]/20 text-[#D6B07A]'
                          : 'text-[#C9D2D1] hover:bg-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <ThemeToggle />

            <Link
              href="/student"
              className="hidden h-8 items-center rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-medium text-[#F4F0E8] transition-colors hover:bg-white/20 sm:inline-flex"
            >
              Student
            </Link>
            <Link
              href="/admin"
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#D6B07A] px-3 text-xs font-semibold text-[#0D1619] transition-colors hover:bg-[#E4C494]"
            >
              Admin <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
        {/* Razor-thin continuous film scroll progress hairline */}
        <div className="h-[2px] w-full bg-white/10">
          <div
            className="h-full bg-[#D6B07A] transition-[width] duration-75"
            style={{ width: `${Math.round(scrollProgress * 1000) / 10}%` }}
          />
        </div>
      </header>

      {/* Free Orbit Helper Banner + Interactive Hotspot Pills */}
      {freeOrbit && (
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-30 flex flex-col items-center gap-2.5 px-4">
          <div className="pointer-events-auto flex flex-wrap justify-center gap-1.5">
            {CAMPUS_HOTSPOTS.map((hs) => (
              <button
                key={hs.id}
                type="button"
                onClick={() => setSelectedHotspotId(hs.id)}
                className={`rounded-full border px-3 py-1 font-mono text-[10px] uppercase tracking-wider backdrop-blur-md transition-colors ${
                  selectedHotspotId === hs.id
                    ? 'border-[#D6B07A] bg-[#D6B07A] text-[#0D1619]'
                    : 'border-white/20 bg-[#0D1619]/85 text-[#F4F0E8] hover:border-[#D6B07A]/60'
                }`}
              >
                {hs.label}
              </button>
            ))}
          </div>
          <p className="rounded-full border border-white/15 bg-[#0D1619]/80 px-4 py-1.5 font-mono text-[11px] uppercase tracking-wider text-[#C9D2D1] backdrop-blur-md">
            Drag to orbit &middot; Scroll to zoom &middot; Click any landmark to inspect
          </p>
        </div>
      )}

      {/* Subtle Hover Tooltip for 3D Landmark Raycasting */}
      {hoveredHotspot && !selectedHotspot && freeOrbit && (
        <div className="pointer-events-none fixed left-1/2 top-20 z-30 -translate-x-1/2 rounded-full border border-[#D6B07A]/50 bg-[#0D1619]/90 px-3.5 py-1 font-mono text-[11px] uppercase tracking-wider text-[#D6B07A] backdrop-blur-md">
          {hoveredHotspot.label} &mdash; Click to inspect
        </div>
      )}

      {/* Selected Landmark Inspection Placard (top-right clear of bottom pills & HUD) */}
      {selectedHotspot && (
        <div className="fixed right-4 top-20 z-40 w-[min(350px,calc(100vw-2rem))] rounded-2xl border border-white/15 bg-[#0D1619]/95 p-5 text-[#F4F0E8] shadow-2xl backdrop-blur-md sm:right-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#D6B07A]">
                {selectedHotspot.category}
              </p>
              <h3 className="mt-1 font-display text-xl font-medium">{selectedHotspot.label}</h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedHotspotId(null)}
              aria-label="Close landmark details"
              className="rounded-lg p-1 text-[#9BA8AB] hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-[#CBD3D4]">{selectedHotspot.summary}</p>
          <button
            type="button"
            onClick={() => jumpToChapter(selectedHotspot.chapterIndex)}
            className="mt-4 inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-[#D6B07A] hover:underline"
          >
            Jump to Scene 0{selectedHotspot.chapterIndex + 1} <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Right-Edge Vertical Film Chapter Rail */}
      {!freeOrbit && (
        <aside
          aria-label="Film chapter navigation"
          className="fixed right-4 top-1/2 z-30 hidden -translate-y-1/2 flex-col gap-2.5 lg:flex xl:right-6"
        >
          {CAMPUS_CHAPTERS.map((ch, idx) => {
            const active = activeIdx === idx;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => jumpToChapter(idx)}
                aria-current={active ? 'step' : undefined}
                aria-label={`Scene ${ch.num}: ${ch.label}`}
                className="group flex items-center justify-end gap-2 focus:outline-none"
              >
                <span
                  className={`rounded-md border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider backdrop-blur-md transition-all ${
                    active
                      ? 'border-[#D6B07A]/70 bg-[#0D1619]/90 text-[#D6B07A] opacity-100'
                      : 'border-white/15 bg-[#0D1619]/75 text-[#E5E2D9] opacity-0 group-hover:opacity-100'
                  }`}
                >
                  {ch.num} {ch.label}
                </span>
                <span
                  className={`block rounded-full transition-all duration-300 ${
                    active
                      ? 'h-6 w-1.5 bg-[#D6B07A]'
                      : 'h-1.5 w-1.5 bg-white/50 group-hover:bg-white/85'
                  }`}
                />
              </button>
            );
          })}
        </aside>
      )}

      {/* Bottom-Center Live Film-Studio Lens & Mood HUD */}
      <div className="pointer-events-none fixed bottom-4 left-1/2 z-30 hidden -translate-x-1/2 items-center gap-3 rounded-full border border-white/15 bg-[#0D1619]/85 px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#E8E4DA] shadow-md backdrop-blur-md sm:flex">
        <span className="inline-flex items-center gap-1.5 text-[#D6B07A]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#3AC492]" />
          Scene {CAMPUS_CHAPTERS[telemetry.chapterIndex]?.num ?? '01'}/08
        </span>
        <span className="text-white/25">|</span>
        <span className="tabular-nums">{telemetry.focalMm}mm Lens</span>
        <span className="text-white/25">|</span>
        <span>{telemetry.moodLabel}</span>
        {freeOrbit && (
          <>
            <span className="text-white/25">|</span>
            <span className="text-[#D6B07A]">Free Orbit</span>
          </>
        )}
      </div>

      {/* Scrollable 8-Scene Editorial Narrative Layer */}
      <main
        className={`relative z-10 transition-opacity duration-500 ${
          freeOrbit ? 'pointer-events-none opacity-0' : 'pointer-events-none opacity-100'
        }`}
      >
        {CAMPUS_CHAPTERS.map((ch, idx) => {
          const isWide = ch.align === 'wide';
          const alignClass =
            ch.align === 'right'
              ? 'lg:justify-end'
              : ch.align === 'center'
                ? 'justify-center'
                : 'lg:justify-start';
          const isSecurityScene = ch.id === 'security';

          return (
            <section
              key={ch.id}
              id={`scene-${ch.id}`}
              ref={(el) => {
                sectionRefs.current[idx] = el;
              }}
              className={`mx-auto flex min-h-[108vh] max-w-7xl items-center px-4 py-24 sm:px-8 lg:pr-44 xl:pr-52 ${alignClass}`}
            >
              <div
                className={`pointer-events-auto rounded-2xl border p-6 backdrop-blur-md transition-colors duration-500 sm:p-8 ${
                  isSecurityScene
                    ? 'max-w-3xl border-white/15 bg-[#0D1619]/90 text-[#F4F0E8] shadow-xl'
                    : isWide
                      ? `max-w-2xl ${cardTone}`
                      : `max-w-md ${cardTone}`
                } ${idx === 0 ? 'cp-film-enter' : ''}`}
              >
                <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-[#B88446]">
                  {ch.eyebrow}
                </p>

                {idx === 0 ? (
                  <h1 className="mt-3 font-display text-4xl font-medium leading-[1.06] tracking-[-0.025em] sm:text-5xl">
                    {ch.title}
                  </h1>
                ) : (
                  <h2 className="mt-3 font-display text-3xl font-medium leading-[1.1] tracking-[-0.02em] sm:text-4xl">
                    {ch.title}
                  </h2>
                )}

                <p className={`mt-4 text-sm leading-relaxed sm:text-base ${isSecurityScene ? 'text-[#CBD3D4]' : bodyTone}`}>
                  {ch.body}
                </p>

                {/* Technical Trust-Chain Cutaway Diagram inside Scene 06 */}
                {isSecurityScene && (
                  <>
                    <div className="mt-6 overflow-x-auto rounded-xl border border-white/15 bg-[#081012]/90 p-3">
                      <SecurityArchitectureSvg tone="dark" className="min-w-[640px] w-full" />
                    </div>
                    <div className="mt-4 grid gap-3 text-xs sm:grid-cols-3">
                      <div className="flex items-start gap-2 text-[#CBD3D4]">
                        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#3AC492]" />
                        <span>Argon2id &amp; HttpOnly SameSite CSRF sessions</span>
                      </div>
                      <div className="flex items-start gap-2 text-[#CBD3D4]">
                        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#D6B07A]" />
                        <span>Gateway HMAC attestation &amp; single-use JTI replay guard</span>
                      </div>
                      <div className="flex items-start gap-2 text-[#CBD3D4]">
                        <Database className="mt-0.5 h-4 w-4 shrink-0 text-[#66ACE4]" />
                        <span>Append-only audit triggers &amp; SHA-256 hash chain</span>
                      </div>
                    </div>
                  </>
                )}

                {ch.metrics && (
                  <dl className="mt-6 grid grid-cols-3 gap-3 border-t border-current/10 pt-5">
                    {ch.metrics.map((m) => (
                      <div key={m.label}>
                        <dt className={`font-mono text-[10px] uppercase tracking-[0.12em] ${mutedTone}`}>
                          {m.label}
                        </dt>
                        <dd className="mt-1 font-mono text-xs font-semibold sm:text-sm">
                          {m.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}

                <div className="mt-6 flex flex-wrap items-center gap-2.5">
                  {ch.cta?.primary && (
                    <Link
                      href={ch.cta.primary.href}
                      className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#133433] px-5 text-sm font-medium text-[#F4F0E8] shadow-sm transition-colors hover:bg-[#1B4A48]"
                    >
                      {ch.cta.primary.label}
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  )}
                  {ch.cta?.secondary && (
                    <Link
                      href={ch.cta.secondary.href}
                      className={`inline-flex h-11 items-center gap-2 rounded-lg border px-5 text-sm font-medium transition-colors ${chipTone}`}
                    >
                      {ch.cta.secondary.label}
                    </Link>
                  )}
                  {ch.hotspotId && (
                    <button
                      type="button"
                      onClick={() => setSelectedHotspotId(ch.hotspotId!)}
                      className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 font-mono text-[11px] uppercase tracking-wider transition-colors ${
                        isSecurityScene
                          ? 'border-white/20 bg-white/10 text-[#F4F0E8] hover:bg-white/20'
                          : chipTone
                      }`}
                    >
                      <Compass className="h-3.5 w-3.5" /> Inspect Landmark
                    </button>
                  )}
                  {idx === 0 && (
                    <button
                      type="button"
                      onClick={() => jumpToChapter(1)}
                      className={`hidden h-9 items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em] transition-colors sm:inline-flex ${mutedTone} hover:text-[#B88446]`}
                    >
                      Begin Film Tour <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </section>
          );
        })}
      </main>

      {/* Architectural Colophon Footer */}
      <footer className="relative z-10 border-t border-white/10 bg-[#0A1115]/95 text-[#F4F0E8] backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-8 sm:flex-row sm:items-center sm:px-8">
          <div className="flex items-center gap-3">
            <img src="/logo-mark.svg" alt="" className="h-7 w-7" />
            <div>
              <p className="font-display text-sm font-semibold">CampusPulse</p>
              <p className="font-mono text-[11px] text-[#9BA8AB]">
                Interactive 3D Architectural Attendance Platform
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-sm text-[#CBD3D4]">
            <Link href="/student" className="hover:text-white">
              Student Portal
            </Link>
            <Link href="/admin" className="hover:text-white">
              Admin Console
            </Link>
            <span className="font-mono text-[11px] text-[#9BA8AB]">
              PostgreSQL &middot; Argon2id &middot; SHA-256 Audit
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
