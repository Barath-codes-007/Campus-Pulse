'use client';

import React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { buildCampusSet } from './buildCampus';
import {
  CAMPUS_CHAPTERS,
  MOOD_PRESETS,
  focalLengthToFov,
  type CampusBeaconState,
  type MoodId,
} from './sceneLedger';
import { CampusIsometricSvg } from '@/components/illustrations/CampusIsometricSvg';

export type { CampusBeaconState, MoodId };

export interface CampusTelemetry {
  chapterIndex: number;
  focalMm: number;
  moodLabel: string;
  rollDeg: number;
  isDarkSurface: boolean;
}

export interface CampusWorldProps {
  variant?: 'hero' | 'auth' | 'vignette';
  /** Normalized scroll progress [0..1] across CAMPUS_CHAPTERS (used when variant='hero') */
  scrollProgress?: number;
  chapter?: number;
  beaconState?: CampusBeaconState;
  moodOverride?: MoodId | null;
  freeOrbit?: boolean;
  resetSignal?: number;
  onHotspotSelect?: (hotspotId: string | null) => void;
  onHotspotHover?: (hotspotId: string | null) => void;
  onTelemetry?: (t: CampusTelemetry) => void;
  className?: string;
}

function isWebGLSupported(): boolean {
  try {
    const c = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch {
    return false;
  }
}

function getBeaconHex(state: CampusBeaconState): number {
  switch (state) {
    case 'verified':
      return 0x10b981;
    case 'restricted':
      return 0xdc4a52;
    case 'warning':
      return 0xd99326;
    default:
      return 0xd6b07a;
  }
}

function hermite(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * Generates a smooth equirectangular gradient sky + warm solar corona + horizon
 * haze + architectural limestone ground bounce PMREM environment map for crisp,
 * photographic reflections on glass, brushed bronze, terrazzo, and water.
 */
function buildMoodEnvMap(pmrem: THREE.PMREMGenerator, moodId: MoodId): THREE.WebGLRenderTarget {
  const m = MOOD_PRESETS[moodId];
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  const topHex = `#${m.skyTop.toString(16).padStart(6, '0')}`;
  const horHex = `#${m.skyHorizon.toString(16).padStart(6, '0')}`;
  const gndHex = `#${m.hemiGround.toString(16).padStart(6, '0')}`;
  grad.addColorStop(0.0, topHex);
  grad.addColorStop(0.38, horHex);
  grad.addColorStop(0.51, horHex);
  grad.addColorStop(0.58, gndHex);
  grad.addColorStop(1.0, gndHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Soft solar corona highlight for realistic grazing bronze & glass reflections
  const sunDir = new THREE.Vector3(...m.sunPos).normalize();
  const u = (Math.atan2(sunDir.z, sunDir.x) / (Math.PI * 2) + 0.5) * 512;
  const v = (0.5 - Math.asin(Math.max(-1, Math.min(1, sunDir.y))) / Math.PI) * 256;
  const sunGlowHex = `#${m.sunGlow.toString(16).padStart(6, '0')}`;
  const rg = ctx.createRadialGradient(u, v, 2, u, v, 68);
  rg.addColorStop(0.0, sunGlowHex);
  rg.addColorStop(0.28, `${sunGlowHex}88`);
  rg.addColorStop(1.0, `${sunGlowHex}00`);
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, 512, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const rt = pmrem.fromEquirectangular(tex);
  tex.dispose();
  return rt;
}

const AUTH_PRESET = {
  pos: [24.0, 12.8, 28.0] as [number, number, number],
  target: [3.2, 2.8, 0.5] as [number, number, number],
  focalMm: 32,
};
const VIGNETTE_PRESET = {
  pos: [20.0, 10.5, 22.5] as [number, number, number],
  target: [3.0, 3.0, 0.0] as [number, number, number],
  focalMm: 32,
};

export function CampusWorld({
  variant = 'hero',
  scrollProgress = 0,
  chapter = 0,
  beaconState = 'verified',
  moodOverride = null,
  freeOrbit = false,
  resetSignal = 0,
  onHotspotSelect,
  onHotspotHover,
  onTelemetry,
  className = '',
}: CampusWorldProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [fallback, setFallback] = React.useState(false);

  // Reactive props stored in refs so WebGL context never tears down on scroll/state updates
  const scrollRef = React.useRef(scrollProgress);
  const chapterRef = React.useRef(chapter);
  const beaconRef = React.useRef(beaconState);
  const moodRef = React.useRef(moodOverride);
  const orbitRef = React.useRef(freeOrbit);
  const onSelectRef = React.useRef(onHotspotSelect);
  const onHoverRef = React.useRef(onHotspotHover);
  const onTelemetryRef = React.useRef(onTelemetry);
  const renderOnceRef = React.useRef<(() => void) | null>(null);
  const resetActionRef = React.useRef<(() => void) | null>(null);

  scrollRef.current = scrollProgress;
  chapterRef.current = chapter;
  beaconRef.current = beaconState;
  moodRef.current = moodOverride;
  orbitRef.current = freeOrbit;
  onSelectRef.current = onHotspotSelect;
  onHoverRef.current = onHotspotHover;
  onTelemetryRef.current = onTelemetry;

  React.useEffect(() => {
    renderOnceRef.current?.();
  }, [scrollProgress, chapter, beaconState, moodOverride]);

  React.useEffect(() => {
    if (resetSignal > 0) resetActionRef.current?.();
  }, [resetSignal]);

  React.useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    if (!isWebGLSupported()) {
      setFallback(true);
      return;
    }

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const isHero = variant === 'hero';
    const isMobileViewport = window.innerWidth < 900;
    const enableShadows = variant !== 'vignette';
    const highQuality = isHero && !isMobileViewport;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: variant === 'vignette' ? 'low-power' : 'high-performance',
      });
    } catch {
      setFallback(true);
      return;
    }

    const dprCap = variant === 'vignette' ? 1.35 : isMobileViewport ? 1.5 : 1.75;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.shadowMap.enabled = enableShadows;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;

    const scene = new THREE.Scene();
    const fog = new THREE.FogExp2(0xe7e0d2, 0.013);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(40, 1, 0.35, 220);
    const set = buildCampusSet(scene, enableShadows, highQuality);

    // Pre-cache PMREM HDR-like environment reflections per mood (instant zero-stall switches!)
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envCache = new Map<MoodId, THREE.WebGLRenderTarget>();
    const getEnvForMood = (id: MoodId): THREE.Texture => {
      let rt = envCache.get(id);
      if (!rt) {
        rt = buildMoodEnvMap(pmrem, id);
        envCache.set(id, rt);
      }
      return rt.texture;
    };
    scene.environment = getEnvForMood(isHero ? 'dawn' : 'morning');
    let currentEnvMood: MoodId = isHero ? 'dawn' : 'morning';

    // Core lights
    const hemiLight = new THREE.HemisphereLight(0xeaf3fc, 0xc2b8a3, 0.94);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff0d4, 2.3);
    sunLight.position.set(22, 24, 18);
    if (enableShadows) {
      sunLight.castShadow = true;
      const smSize = highQuality ? 2048 : 1024;
      sunLight.shadow.mapSize.set(smSize, smSize);
      sunLight.shadow.camera.near = 2;
      sunLight.shadow.camera.far = 120;
      const d = 44;
      sunLight.shadow.camera.left = -d;
      sunLight.shadow.camera.right = d;
      sunLight.shadow.camera.top = d;
      sunLight.shadow.camera.bottom = -d;
      sunLight.shadow.bias = -0.0004;
      sunLight.shadow.normalBias = 0.025;
    }
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x9ec0db, 0.58);
    rimLight.position.set(-18, 12, -16);
    scene.add(rimLight);

    // Subtle filmic post-processing for hero desktop (restrained bloom strictly > 1.05 threshold!)
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (highQuality && !reducedMotion) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight)),
        0.09, // subtle filmic halation strength (no blown specular highlights!)
        0.32, // soft radius
        1.52  // strictly bright emissive lantern & pendant bulbs only
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    const renderFrame = () => {
      if (composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
    };

    // OrbitControls for hero Free Orbit exploration
    const controls = isHero ? new OrbitControls(camera, canvas) : null;
    if (controls) {
      controls.enableDamping = true;
      controls.dampingFactor = 0.07;
      controls.minDistance = 4.2;
      controls.maxDistance = 52;
      controls.maxPolarAngle = Math.PI * 0.485;
      controls.enabled = orbitRef.current;
    }

    // Centripetal Catmull-Rom curves for desktop & mobile hero choreography
    const desktopPosCurve = new THREE.CatmullRomCurve3(
      CAMPUS_CHAPTERS.map((c) => new THREE.Vector3(...c.pos)),
      false,
      'centripetal',
      0.5
    );
    const mobilePosCurve = new THREE.CatmullRomCurve3(
      CAMPUS_CHAPTERS.map((c) => new THREE.Vector3(...c.mobilePos)),
      false,
      'centripetal',
      0.5
    );
    const targetCurve = new THREE.CatmullRomCurve3(
      CAMPUS_CHAPTERS.map((c) => new THREE.Vector3(...c.target)),
      false,
      'centripetal',
      0.5
    );

    // Preallocated scratch vectors & colors (zero per-frame GC allocations!)
    const segPos = new THREE.Vector3();
    const splinePos = new THREE.Vector3();
    const desiredPos = new THREE.Vector3();
    const segTarget = new THREE.Vector3();
    const splineTarget = new THREE.Vector3();
    const desiredTarget = new THREE.Vector3();
    const currentLook = new THREE.Vector3(...CAMPUS_CHAPTERS[0]!.target);
    const tmpColorA = new THREE.Color();
    const tmpColorB = new THREE.Color();
    const tmpBeacon = new THREE.Color();
    const tmpSunPosA = new THREE.Vector3();
    const tmpSunPosB = new THREE.Vector3();
    const tmpForward = new THREE.Vector3();

    // Pointer parallax & raycasting
    let pointerX = 0;
    let pointerY = 0;
    let lastHovered: string | null = null;
    const raycaster = new THREE.Raycaster();
    const ndcPointer = new THREE.Vector2();

    const onPointerMove = (e: PointerEvent) => {
      if (variant === 'vignette') return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;

      if (isHero) {
        ndcPointer.set(pointerX, -pointerY);
        raycaster.setFromCamera(ndcPointer, camera);
        const hits = raycaster.intersectObjects(set.interactiveMeshes, false);
        const hitId = (hits[0]?.object.userData.hotspotId as string | undefined) ?? null;
        if (hitId !== lastHovered) {
          lastHovered = hitId;
          canvas.style.cursor = hitId ? 'pointer' : orbitRef.current ? 'grab' : 'default';
          onHoverRef.current?.(hitId);
        }
      }
    };

    const onPointerClick = () => {
      if (!isHero || !lastHovered) return;
      onSelectRef.current?.(lastHovered);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    canvas.addEventListener('click', onPointerClick);

    const applyMoodBlend = (idA: MoodId, idB: MoodId, u: number) => {
      const a = MOOD_PRESETS[idA];
      const b = MOOD_PRESETS[idB];
      const t = hermite(Math.max(0, Math.min(1, u)));

      const dominantMood = u < 0.5 ? idA : idB;
      if (dominantMood !== currentEnvMood) {
        currentEnvMood = dominantMood;
        scene.environment = getEnvForMood(dominantMood);
      }

      tmpColorA.setHex(a.skyTop);
      tmpColorB.setHex(b.skyTop);
      set.skyMat.uniforms.uTopColor!.value.copy(tmpColorA).lerp(tmpColorB, t);

      tmpColorA.setHex(a.skyHorizon);
      tmpColorB.setHex(b.skyHorizon);
      set.skyMat.uniforms.uHorizonColor!.value.copy(tmpColorA).lerp(tmpColorB, t);

      tmpColorA.setHex(a.sunGlow);
      tmpColorB.setHex(b.sunGlow);
      set.skyMat.uniforms.uSunGlowColor!.value.copy(tmpColorA).lerp(tmpColorB, t);

      set.skyMat.uniforms.uStarOpacity!.value = THREE.MathUtils.lerp(a.starOpacity, b.starOpacity, t);
      set.skyMat.uniforms.uCloudOpacity!.value = THREE.MathUtils.lerp(a.cloudOpacity, b.cloudOpacity, t);

      tmpSunPosA.set(...a.sunPos);
      tmpSunPosB.set(...b.sunPos);
      sunLight.position.copy(tmpSunPosA).lerp(tmpSunPosB, t);
      set.skyMat.uniforms.uSunDir!.value.copy(sunLight.position).normalize();

      tmpColorA.setHex(a.sunColor);
      tmpColorB.setHex(b.sunColor);
      sunLight.color.copy(tmpColorA).lerp(tmpColorB, t);
      sunLight.intensity = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, t);

      tmpColorA.setHex(a.hemiSky);
      tmpColorB.setHex(b.hemiSky);
      hemiLight.color.copy(tmpColorA).lerp(tmpColorB, t);
      tmpColorA.setHex(a.hemiGround);
      tmpColorB.setHex(b.hemiGround);
      hemiLight.groundColor.copy(tmpColorA).lerp(tmpColorB, t);
      hemiLight.intensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, t);

      tmpColorA.setHex(a.rimColor);
      tmpColorB.setHex(b.rimColor);
      rimLight.color.copy(tmpColorA).lerp(tmpColorB, t);
      rimLight.intensity = THREE.MathUtils.lerp(a.rimIntensity, b.rimIntensity, t);

      tmpColorA.setHex(a.fogColor);
      tmpColorB.setHex(b.fogColor);
      fog.color.copy(tmpColorA).lerp(tmpColorB, t);
      fog.density = THREE.MathUtils.lerp(a.fogDensity, b.fogDensity, t);

      tmpColorA.setHex(a.terrainTint);
      tmpColorB.setHex(b.terrainTint);
      set.terrainMat.color.copy(tmpColorA).lerp(tmpColorB, t);

      renderer.toneMappingExposure = THREE.MathUtils.lerp(a.exposure, b.exposure, t);
      const ag = THREE.MathUtils.lerp(a.atriumGlow, b.atriumGlow, t);
      set.atriumGlowLight.intensity = ag;
      set.glassMat.emissiveIntensity = 0.06 + ag * 0.13;
      set.bollardGlowMat.emissiveIntensity = THREE.MathUtils.lerp(a.bollardGlow, b.bollardGlow, t);
      set.coveLightMat.emissiveIntensity = THREE.MathUtils.lerp(a.coveGlow, b.coveGlow, t);
      set.clockMat.emissiveIntensity = 0.08 + (ag > 1.8 ? 0.34 : 0);

      const sOp = THREE.MathUtils.lerp(a.shaftOpacity, b.shaftOpacity, t);
      for (const sm of set.shaftMaterials) {
        sm.uniforms.uOpacity!.value = sOp;
      }
      set.motesMat.uniforms.uOpacity!.value = 0.18 + sOp * 1.15;
    };

    let isDarkTheme = document.documentElement.classList.contains('dark');
    const onThemeChange = (e: Event) => {
      const custom = e as CustomEvent<{ dark: boolean }>;
      isDarkTheme = Boolean(custom.detail?.dark);
      if (reducedMotion) renderStaticFrame();
    };
    window.addEventListener('cp-theme-change', onThemeChange);

    let isPortrait = false;
    const resize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      isPortrait = w / h < 0.85;
      renderer.setSize(w, h, false);
      if (composer) composer.setSize(w, h);
      if (bloomPass) bloomPass.resolution.set(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      set.motesMat.uniforms.uPixelRatio!.value = renderer.getPixelRatio();
      if (reducedMotion) renderStaticFrame();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(container);
    resize();

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setFallback(true);
    };
    canvas.addEventListener('webglcontextlost', onContextLost);

    let isVisible = true;
    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.02 }
    );
    io.observe(container);

    let isTabActive = !document.hidden;
    const onVisibility = () => {
      isTabActive = !document.hidden;
    };
    document.addEventListener('visibilitychange', onVisibility);

    const evaluateScene = (progress: number, dt: number, elapsed: number, snap: boolean) => {
      const clamped = Math.max(0, Math.min(1, progress));
      const count = CAMPUS_CHAPTERS.length;
      const scaled = clamped * (count - 1);
      const idxA = Math.min(count - 2, Math.floor(scaled));
      const idxB = idxA + 1;
      const lt = scaled - idxA;
      const h = hermite(lt);
      const chA = CAMPUS_CHAPTERS[idxA]!;
      const chB = CAMPUS_CHAPTERS[idxB]!;

      if (moodRef.current) {
        applyMoodBlend(moodRef.current, moodRef.current, 0);
      } else if (isHero) {
        applyMoodBlend(chA.mood, chB.mood, lt);
      } else {
        const m: MoodId = isDarkTheme ? 'twilight' : 'morning';
        applyMoodBlend(m, m, 0);
      }

      const wireAmt = THREE.MathUtils.lerp(chA.wireframe, chB.wireframe, h);
      const pulseAmt = THREE.MathUtils.lerp(chA.attendanceSculpture, chB.attendanceSculpture, h);
      const hashAmt = THREE.MathUtils.lerp(chA.hashChain, chB.hashChain, h);

      set.wireframeMat.opacity = isHero ? wireAmt * 0.48 : 0;
      set.blueprintMat.uniforms.uOpacity!.value = isHero ? wireAmt * 0.42 : 0;
      set.blueprintMat.uniforms.uTime!.value = elapsed;

      // Scene 05 Attendance Pulse Sculpture
      const attVis = isHero ? pulseAmt : 0.25;
      set.attendanceGroup.visible = attVis > 0.02;
      for (const bar of set.attendanceBars) {
        const wave = 0.8 + 0.22 * Math.sin(elapsed * 1.9 + bar.phase);
        const hVal = Math.max(0.06, bar.baseH * attVis * wave);
        bar.mesh.scale.y = hVal;
        bar.mesh.position.y = hVal * 0.5 + 0.05;
      }
      for (let r = 0; r < set.attendanceRings.length; r++) {
        const ring = set.attendanceRings[r]!;
        const rp = (elapsed * 0.35 + r * 0.33) % 1;
        ring.scale.setScalar(0.8 + rp * 1.15);
        (ring.material as THREE.MeshBasicMaterial).opacity = (1 - rp) * 0.44 * attVis;
      }

      // Scene 06 SHA-256 Hash-Chain Sculpture
      const hashVis = isHero ? hashAmt : 0;
      set.hashChainGroup.visible = hashVis > 0.02;
      set.hashConduitMat.opacity = hashVis * 0.85;
      for (let i = 0; i < set.hashBlocks.length; i++) {
        const block = set.hashBlocks[i]!;
        const mat = block.material as THREE.MeshPhysicalMaterial;
        mat.opacity = hashVis * 0.92;
        block.rotation.y = elapsed * 0.32 + i * 0.5;
        block.position.y = 3.0 + i * 1.15 + Math.sin(elapsed * 1.3 + i) * 0.1;
      }
      const pktMat = set.hashPacket.material as THREE.MeshBasicMaterial;
      pktMat.opacity = hashVis;
      const pktU = Math.max(0, Math.min(0.9999, ((elapsed * 0.26) % 1 + 1) % 1));
      set.hashCurve.getPointAt(pktU, set.hashPacket.position);

      // Beacon semantic state sync
      const activeZoneHighlight = orbitRef.current ? lastHovered : null;
      for (const [id, mat] of set.zoneHighlights.entries()) {
        const targetOp = id === activeZoneHighlight ? 0.55 : 0.0;
        mat.opacity = THREE.MathUtils.lerp(mat.opacity, targetOp, Math.min(1, dt * 7));
      }
      const targetBeacon = isHero
        ? getBeaconHex(lt < 0.5 ? chA.beacon : chB.beacon)
        : getBeaconHex(beaconRef.current);
      tmpBeacon.setHex(targetBeacon);
      const cLerp = snap ? 1 : Math.min(1, dt * 4.5);
      set.beaconCoreMat.color.lerp(tmpBeacon, cLerp);
      set.beaconCoreMat.emissive.lerp(tmpBeacon, cLerp);
      set.beaconPointLight.color.lerp(tmpBeacon, cLerp);
      set.beaconRingMat.color.lerp(tmpBeacon, cLerp);
      set.perimeterMat.color.lerp(tmpBeacon, cLerp);
      set.kioskScreenMat.color.lerp(tmpBeacon, cLerp);
      set.kioskScreenMat.emissive.lerp(tmpBeacon, cLerp);

      const pulse = (Math.sin(elapsed * 2.0) + 1) * 0.5;
      set.beaconCoreMat.emissiveIntensity = 1.1 + pulse * 0.6;
      set.beaconCore.rotation.y += dt * 0.42;
      const rp = (elapsed * 0.38) % 1;
      set.beaconRing.scale.setScalar(0.95 + rp * 2.15);
      set.beaconRingMat.opacity = (1 - rp) * 0.42;

      // Dual-layer sky, water normal ripple & gentle breeze
      set.skyMat.uniforms.uTime!.value = elapsed;
      set.textures.waterNormal.offset.x = (elapsed * 0.018) % 1;
      set.textures.waterNormal.offset.y = Math.sin(elapsed * 0.24) * 0.045;
      set.motesMat.uniforms.uTime!.value = elapsed;
      for (const sm of set.shaftMaterials) sm.uniforms.uTime!.value = elapsed;
      for (let i = 0; i < set.treeGroups.length; i++) {
        set.treeGroups[i]!.rotation.z = Math.sin(elapsed * 0.72 + i * 1.25) * 0.012;
      }

      if (isHero && controls) {
        controls.enabled = orbitRef.current;
        if (orbitRef.current) {
          controls.update();
          if (camera.position.y < 1.1) camera.position.y = 1.1;
          return {
            chapterIndex: Math.round(scaled),
            focalMm: chA.focalMm,
            moodLabel: MOOD_PRESETS[moodRef.current ?? chA.mood].label,
            rollDeg: 0,
            isDarkSurface: MOOD_PRESETS[moodRef.current ?? chA.mood].cardSurface === 'dark',
          };
        }

        const posA = isPortrait ? chA.mobilePos : chA.pos;
        const posB = isPortrait ? chB.mobilePos : chB.pos;
        segPos.set(
          THREE.MathUtils.lerp(posA[0], posB[0], h),
          THREE.MathUtils.lerp(posA[1], posB[1], h),
          THREE.MathUtils.lerp(posA[2], posB[2], h)
        );
        const curve = isPortrait ? mobilePosCurve : desktopPosCurve;
        curve.getPoint(clamped, splinePos);
        const arcWeight = Math.sin(lt * Math.PI) * 0.55;
        desiredPos.copy(segPos).lerp(splinePos, arcWeight);

        // Damp parallax inside atrium doorway so zero wall clipping ever happens
        const paraAmp = idxA === 3 || idxB === 3 ? 0.2 : 0.85;
        desiredPos.x += pointerX * paraAmp + Math.sin(elapsed * 0.14) * 0.22;
        desiredPos.y -= pointerY * (paraAmp * 0.42);
        // Ground safety clamp
        if (desiredPos.y < 1.05) desiredPos.y = 1.05;

        segTarget.set(
          THREE.MathUtils.lerp(chA.target[0], chB.target[0], h),
          THREE.MathUtils.lerp(chA.target[1], chB.target[1], h),
          THREE.MathUtils.lerp(chA.target[2], chB.target[2], h)
        );
        targetCurve.getPoint(clamped, splineTarget);
        desiredTarget.copy(segTarget).lerp(splineTarget, arcWeight * 0.65);

        const damp = snap ? 1 : 1 - Math.exp(-5.4 * dt);
        camera.position.lerp(desiredPos, damp);
        currentLook.lerp(desiredTarget, damp);
        camera.lookAt(currentLook);
        controls.target.copy(currentLook);

        const fmA = isPortrait ? chA.mobileFocalMm : chA.focalMm;
        const fmB = isPortrait ? chB.mobileFocalMm : chB.focalMm;
        const focalMm = THREE.MathUtils.lerp(fmA, fmB, h);
        const targetFov = focalLengthToFov(focalMm);
        if (Math.abs(camera.fov - targetFov) > 0.02) {
          camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, damp);
          camera.updateProjectionMatrix();
        }

        const rollDeg = THREE.MathUtils.lerp(chA.rollDeg, chB.rollDeg, h);
        if (Math.abs(rollDeg) > 0.01) {
          camera.getWorldDirection(tmpForward);
          camera.rotateOnWorldAxis(tmpForward, THREE.MathUtils.degToRad(rollDeg));
        }

        const activeMood = moodRef.current ?? (lt < 0.5 ? chA.mood : chB.mood);
        return {
          chapterIndex: Math.round(scaled),
          focalMm: Math.round(focalMm),
          moodLabel: MOOD_PRESETS[activeMood].label,
          rollDeg: Number(rollDeg.toFixed(1)),
          isDarkSurface: MOOD_PRESETS[activeMood].cardSurface === 'dark',
        };
      } else {
        const preset = variant === 'auth' ? AUTH_PRESET : VIGNETTE_PRESET;
        const driftX =
          variant === 'vignette'
            ? Math.sin(elapsed * 0.28) * 1.5
            : Math.sin(elapsed * 0.16) * 0.75 + pointerX * 0.85;
        const driftY = variant === 'vignette' ? 0 : -pointerY * 0.36;
        desiredPos.set(preset.pos[0] + driftX, preset.pos[1] + driftY, preset.pos[2]);
        desiredTarget.set(...preset.target);
        const damp = snap ? 1 : 1 - Math.exp(-3.4 * dt);
        camera.position.lerp(desiredPos, damp);
        currentLook.lerp(desiredTarget, damp);
        camera.lookAt(currentLook);
        camera.fov = focalLengthToFov(preset.focalMm);
        camera.updateProjectionMatrix();
        return null;
      }
    };

    let smoothProgress = isHero ? scrollRef.current : 0;
    const renderStaticFrame = () => {
      smoothProgress = isHero ? scrollRef.current : 0;
      const telemetry = evaluateScene(smoothProgress, 0.016, 0.5, true);
      if (telemetry) onTelemetryRef.current?.(telemetry);
      renderFrame();
    };
    renderOnceRef.current = reducedMotion ? renderStaticFrame : null;
    resetActionRef.current = () => {
      if (isHero && controls) {
        const ch = CAMPUS_CHAPTERS[Math.round(scrollRef.current * (CAMPUS_CHAPTERS.length - 1))] ?? CAMPUS_CHAPTERS[0]!;
        camera.position.set(...(isPortrait ? ch.mobilePos : ch.pos));
        currentLook.set(...ch.target);
        controls.target.copy(currentLook);
        camera.lookAt(currentLook);
        camera.fov = focalLengthToFov(isPortrait ? ch.mobileFocalMm : ch.focalMm);
        camera.updateProjectionMatrix();
        controls.update();
        renderFrame();
      }
    };

    evaluateScene(smoothProgress, 0.016, 0.5, true);
    renderFrame();

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0.5;
    let lastTelemetryPush = 0;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      if (!isVisible || !isTabActive) {
        lastTime = now;
        return;
      }
      const dt = Math.max(0, Math.min((now - lastTime) / 1000, 0.033));
      lastTime = now;
      elapsed += dt;

      if (isHero) {
        const dampP = 1 - Math.exp(-6.2 * dt);
        smoothProgress = THREE.MathUtils.lerp(smoothProgress, scrollRef.current, dampP);
      }

      const telemetry = evaluateScene(smoothProgress, dt, elapsed, false);
      if (telemetry && now - lastTelemetryPush > 95) {
        lastTelemetryPush = now;
        onTelemetryRef.current?.(telemetry);
      }
      renderFrame();
    };

    if (!reducedMotion) {
      rafId = requestAnimationFrame(animate);
    }

    return () => {
      renderOnceRef.current = null;
      resetActionRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
      controls?.dispose();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('cp-theme-change', onThemeChange);
      window.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('click', onPointerClick);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      for (const rt of envCache.values()) rt.dispose();
      envCache.clear();
      pmrem.dispose();
      composer?.dispose();
      set.dispose();
      renderer.dispose();
    };
  }, [variant]);

  if (fallback) {
    return (
      <div className={`relative h-full w-full overflow-hidden ${className}`}>
        <CampusIsometricSvg beaconState={beaconState} className="h-full w-full object-cover" />
      </div>
    );
  }

  return (
    <div ref={containerRef} className={`relative h-full w-full overflow-hidden ${className}`}>
      <canvas ref={canvasRef} className="block h-full w-full" aria-hidden="true" />
    </div>
  );
}
