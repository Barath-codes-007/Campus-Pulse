'use client';

import React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildCampusSet } from './buildCampus';
import {
  MOOD_PRESETS,
  focalLengthToFov,
  type CampusBeaconState,
  type MoodId,
} from './sceneLedger';
import { CampusIsometricSvg } from '@/components/illustrations/CampusIsometricSvg';

export type AdminCampusZoneId =
  | 'overview'
  | 'atrium'
  | 'colonnade'
  | 'east_wing'
  | 'tower'
  | 'portico'
  | 'parking';

export interface AdminZoneCameraPreset {
  id: AdminCampusZoneId;
  label: string;
  shortLabel: string;
  category: string;
  pos: [number, number, number];
  target: [number, number, number];
  focalMm: number;
}

export const ADMIN_ZONE_PRESETS: AdminZoneCameraPreset[] = [
  {
    id: 'overview',
    label: 'Full Campus & Separate Parking Lot',
    shortLabel: 'Campus',
    category: 'Establishing View',
    pos: [35.0, 21.0, 36.0],
    target: [6.5, 2.0, 2.5],
    focalMm: 28,
  },
  {
    id: 'atrium',
    label: 'Main Academic Pavilion & Reception',
    shortLabel: 'Pavilion',
    category: 'Reception & Check-In',
    pos: [-1.4, 5.8, 15.0],
    target: [-1.8, 2.8, -2.5],
    focalMm: 34,
  },
  {
    id: 'colonnade',
    label: 'West Colonnade Wing',
    shortLabel: 'West Wing',
    category: 'Academic Classrooms',
    pos: [-21.5, 6.8, 13.5],
    target: [-9.2, 2.2, 1.8],
    focalMm: 34,
  },
  {
    id: 'east_wing',
    label: 'East Academic Annex & Green Buffer',
    shortLabel: 'East Annex',
    category: 'Academic Classrooms',
    pos: [19.5, 6.8, 12.2],
    target: [10.2, 2.0, -2.2],
    focalMm: 32,
  },
  {
    id: 'tower',
    label: 'Campanile Network & Audit Tower',
    shortLabel: 'Beacon Tower',
    category: 'Network & SHA-256 Core',
    pos: [21.5, 13.5, 18.0],
    target: [6.3, 6.8, -2.8],
    focalMm: 30,
  },
  {
    id: 'portico',
    label: 'Main Entrance & Crosswalk',
    shortLabel: 'Entrance',
    category: 'Arrival Threshold',
    pos: [-1.6, 4.6, 22.8],
    target: [-1.6, 2.4, 4.0],
    focalMm: 32,
  },
  {
    id: 'parking',
    label: 'Outdoor Parking Lot & Access Road',
    shortLabel: 'Parking',
    category: 'Separate Perimeter Lot',
    pos: [39.5, 14.5, 25.5],
    target: [26.5, 0.4, 5.0],
    focalMm: 28,
  },
];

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

function buildEnvMap(pmrem: THREE.PMREMGenerator, moodId: MoodId): THREE.WebGLRenderTarget {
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

export interface AdminCampusCanvasProps {
  selectedZone: AdminCampusZoneId;
  onSelectZone: (zone: AdminCampusZoneId) => void;
  mood: MoodId;
  beaconState?: CampusBeaconState;
  resetSignal?: number;
  className?: string;
}

export function AdminCampusCanvas({
  selectedZone,
  onSelectZone,
  mood,
  beaconState = 'verified',
  resetSignal = 0,
  className = '',
}: AdminCampusCanvasProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [fallback, setFallback] = React.useState(false);

  const zoneRef = React.useRef<AdminCampusZoneId>(selectedZone);
  const moodRef = React.useRef<MoodId>(mood);
  const beaconRef = React.useRef<CampusBeaconState>(beaconState);
  const onSelectRef = React.useRef(onSelectZone);
  const triggerTweenRef = React.useRef<((zone: AdminCampusZoneId) => void) | null>(null);

  zoneRef.current = selectedZone;
  moodRef.current = mood;
  beaconRef.current = beaconState;
  onSelectRef.current = onSelectZone;

  React.useEffect(() => {
    triggerTweenRef.current?.(selectedZone);
  }, [selectedZone]);

  React.useEffect(() => {
    if (resetSignal > 0) {
      triggerTweenRef.current?.(zoneRef.current);
    }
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
    const isNarrow = window.innerWidth < 900;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setFallback(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isNarrow ? 1.5 : 1.75));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;

    const scene = new THREE.Scene();
    const fog = new THREE.FogExp2(0xe6dfd0, 0.006);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(40, 1, 0.35, 220);
    const set = buildCampusSet(scene, true, !isNarrow);

    // Keep landing-only narrative sculptures hidden in the serious architectural Admin explorer
    set.attendanceGroup.visible = false;
    set.hashChainGroup.visible = false;
    set.wireframeMat.opacity = 0;
    set.blueprintMat.uniforms.uOpacity!.value = 0;

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envCache = new Map<MoodId, THREE.WebGLRenderTarget>();
    const getEnv = (id: MoodId) => {
      let rt = envCache.get(id);
      if (!rt) {
        rt = buildEnvMap(pmrem, id);
        envCache.set(id, rt);
      }
      return rt.texture;
    };
    let activeEnvMood: MoodId = moodRef.current;
    scene.environment = getEnv(activeEnvMood);

    const hemiLight = new THREE.HemisphereLight(0xebf4fd, 0xc2b7a2, 0.96);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.4);
    sunLight.position.set(24, 26, 18);
    sunLight.castShadow = true;
    const smSize = isNarrow ? 1024 : 2048;
    sunLight.shadow.mapSize.set(smSize, smSize);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 125;
    const d = 44;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.025;
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x9ec0db, 0.56);
    rimLight.position.set(-18, 12, -16);
    scene.add(rimLight);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.minDistance = 6.0;
    controls.maxDistance = 68.0;
    controls.maxPolarAngle = Math.PI * 0.475;

    // Tween state — smoothly glides camera on zone selection; yields instantly to user drag
    const initialPreset = ADMIN_ZONE_PRESETS.find((z) => z.id === zoneRef.current) ?? ADMIN_ZONE_PRESETS[0]!;
    camera.position.set(...initialPreset.pos);
    controls.target.set(...initialPreset.target);
    camera.fov = focalLengthToFov(initialPreset.focalMm);
    camera.updateProjectionMatrix();
    controls.update();

    let tweening = false;
    const tweenGoalPos = new THREE.Vector3(...initialPreset.pos);
    const tweenGoalTarget = new THREE.Vector3(...initialPreset.target);
    let tweenGoalFov = focalLengthToFov(initialPreset.focalMm);

    const onControlsStart = () => {
      tweening = false;
    };
    controls.addEventListener('start', onControlsStart);

    triggerTweenRef.current = (zoneId: AdminCampusZoneId) => {
      const preset = ADMIN_ZONE_PRESETS.find((z) => z.id === zoneId) ?? ADMIN_ZONE_PRESETS[0]!;
      tweenGoalPos.set(...preset.pos);
      tweenGoalTarget.set(...preset.target);
      tweenGoalFov = focalLengthToFov(preset.focalMm);
      if (reducedMotion) {
        camera.position.copy(tweenGoalPos);
        controls.target.copy(tweenGoalTarget);
        camera.fov = tweenGoalFov;
        camera.updateProjectionMatrix();
        controls.update();
        renderer.render(scene, camera);
        return;
      }
      tweening = true;
    };

    // Raycast hover/click mapped to AdminCampusZoneId
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let hoveredZone: AdminCampusZoneId | null = null;
    let pointerDownAt = { x: 0, y: 0 };

    const mapHit = (rawId: string | undefined): AdminCampusZoneId | null => {
      if (!rawId) return null;
      if (rawId === 'pool') return 'atrium';
      if (
        rawId === 'atrium' ||
        rawId === 'colonnade' ||
        rawId === 'east_wing' ||
        rawId === 'tower' ||
        rawId === 'portico' ||
        rawId === 'parking'
      ) {
        return rawId;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownAt = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      ndc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(set.interactiveMeshes, false);
      const zId = mapHit(hits[0]?.object.userData.hotspotId as string | undefined);
      if (zId !== hoveredZone) {
        hoveredZone = zId;
        canvas.style.cursor = zId ? 'pointer' : 'grab';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - pointerDownAt.x, e.clientY - pointerDownAt.y);
      if (moved > 6) return; // drag orbit, not click
      if (hoveredZone) {
        onSelectRef.current(hoveredZone);
      }
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove, { passive: true });
    canvas.addEventListener('pointerup', onPointerUp);

    const tmpBeacon = new THREE.Color();
    const tmpCol = new THREE.Color();
    const applyMoodInstant = (mId: MoodId, lerpRate = 1) => {
      const m = MOOD_PRESETS[mId];
      if (mId !== activeEnvMood) {
        activeEnvMood = mId;
        scene.environment = getEnv(mId);
      }
      tmpCol.setHex(m.skyTop);
      set.skyMat.uniforms.uTopColor!.value.lerp(tmpCol, lerpRate);
      tmpCol.setHex(m.skyHorizon);
      set.skyMat.uniforms.uHorizonColor!.value.lerp(tmpCol, lerpRate);
      tmpCol.setHex(m.sunGlow);
      set.skyMat.uniforms.uSunGlowColor!.value.lerp(tmpCol, lerpRate);
      set.skyMat.uniforms.uStarOpacity!.value = THREE.MathUtils.lerp(
        set.skyMat.uniforms.uStarOpacity!.value,
        m.starOpacity,
        lerpRate
      );
      set.skyMat.uniforms.uCloudOpacity!.value = THREE.MathUtils.lerp(
        set.skyMat.uniforms.uCloudOpacity!.value,
        m.cloudOpacity,
        lerpRate
      );
      sunLight.position.lerp(new THREE.Vector3(...m.sunPos), lerpRate);
      set.skyMat.uniforms.uSunDir!.value.copy(sunLight.position).normalize();
      tmpCol.setHex(m.sunColor);
      sunLight.color.lerp(tmpCol, lerpRate);
      sunLight.intensity = THREE.MathUtils.lerp(sunLight.intensity, m.sunIntensity, lerpRate);
      tmpCol.setHex(m.hemiSky);
      hemiLight.color.lerp(tmpCol, lerpRate);
      tmpCol.setHex(m.hemiGround);
      hemiLight.groundColor.lerp(tmpCol, lerpRate);
      hemiLight.intensity = THREE.MathUtils.lerp(hemiLight.intensity, m.hemiIntensity, lerpRate);
      tmpCol.setHex(m.rimColor);
      rimLight.color.lerp(tmpCol, lerpRate);
      rimLight.intensity = THREE.MathUtils.lerp(rimLight.intensity, m.rimIntensity, lerpRate);
      tmpCol.setHex(m.fogColor);
      fog.color.lerp(tmpCol, lerpRate);
      fog.density = THREE.MathUtils.lerp(fog.density, m.fogDensity, lerpRate);
      tmpCol.setHex(m.terrainTint);
      set.terrainMat.color.lerp(tmpCol, lerpRate);
      renderer.toneMappingExposure = THREE.MathUtils.lerp(
        renderer.toneMappingExposure,
        m.exposure,
        lerpRate
      );
      set.atriumGlowLight.intensity = THREE.MathUtils.lerp(
        set.atriumGlowLight.intensity,
        m.atriumGlow,
        lerpRate
      );
      set.bollardGlowMat.emissiveIntensity = THREE.MathUtils.lerp(
        set.bollardGlowMat.emissiveIntensity,
        m.bollardGlow,
        lerpRate
      );
      set.coveLightMat.emissiveIntensity = THREE.MathUtils.lerp(
        set.coveLightMat.emissiveIntensity,
        m.coveGlow,
        lerpRate
      );
      set.glassMat.emissiveIntensity = 0.06 + m.atriumGlow * 0.12;
      set.clockMat.emissiveIntensity = 0.08 + (m.atriumGlow > 1.8 ? 0.34 : 0);
      for (const sm of set.shaftMaterials) sm.uniforms.uOpacity!.value = m.shaftOpacity * 0.7;
      set.motesMat.uniforms.uOpacity!.value = 0.12 + m.shaftOpacity * 0.65;
    };

    applyMoodInstant(moodRef.current, 1);

    const resize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      set.motesMat.uniforms.uPixelRatio!.value = renderer.getPixelRatio();
      if (reducedMotion) renderer.render(scene, camera);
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
    const io = new IntersectionObserver((entries) => {
      isVisible = entries[0]?.isIntersecting ?? true;
    });
    io.observe(container);

    let isTabActive = !document.hidden;
    const onVis = () => {
      isTabActive = !document.hidden;
    };
    document.addEventListener('visibilitychange', onVis);

    renderer.render(scene, camera);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0.4;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      if (!isVisible || !isTabActive) {
        lastTime = now;
        return;
      }
      const dt = Math.max(0, Math.min((now - lastTime) / 1000, 0.04));
      lastTime = now;
      elapsed += dt;

      applyMoodInstant(moodRef.current, Math.min(1, dt * 4.0));

      // Smooth damped camera preset transitions
      if (tweening) {
        const k = 1 - Math.exp(-6.8 * dt);
        camera.position.lerp(tweenGoalPos, k);
        controls.target.lerp(tweenGoalTarget, k);
        camera.fov = THREE.MathUtils.lerp(camera.fov, tweenGoalFov, k);
        camera.updateProjectionMatrix();
        if (
          camera.position.distanceTo(tweenGoalPos) < 0.06 &&
          controls.target.distanceTo(tweenGoalTarget) < 0.06
        ) {
          tweening = false;
        }
      }
      controls.update();
      if (camera.position.y < 1.1) camera.position.y = 1.1;

      // Subtle architectural zone ground-frame highlighting
      const selected = zoneRef.current;
      for (const [id, mat] of set.zoneHighlights.entries()) {
        const isSelected = id === selected;
        const isHovered = id === hoveredZone;
        const targetOp = isSelected ? 0.88 : isHovered ? 0.48 : 0.0;
        mat.opacity = THREE.MathUtils.lerp(mat.opacity, targetOp, Math.min(1, dt * 8));
        mat.color.setHex(isSelected ? 0x10b981 : 0xd6b07a);
      }

      // Beacon synchronization with live admin security/network state
      tmpBeacon.setHex(getBeaconHex(beaconRef.current));
      set.beaconCoreMat.color.lerp(tmpBeacon, Math.min(1, dt * 4.5));
      set.beaconCoreMat.emissive.lerp(tmpBeacon, Math.min(1, dt * 4.5));
      set.beaconPointLight.color.lerp(tmpBeacon, Math.min(1, dt * 4.5));
      set.beaconRingMat.color.lerp(tmpBeacon, Math.min(1, dt * 4.5));
      set.perimeterMat.color.lerp(tmpBeacon, Math.min(1, dt * 4.5));
      set.beaconCore.rotation.y += dt * 0.4;
      const rp = (elapsed * 0.36) % 1;
      set.beaconRing.scale.setScalar(0.95 + rp * 2.0);
      set.beaconRingMat.opacity = (1 - rp) * 0.42;

      set.skyMat.uniforms.uTime!.value = elapsed;
      set.textures.waterNormal.offset.x = (elapsed * 0.015) % 1;
      set.motesMat.uniforms.uTime!.value = elapsed;
      for (const sm of set.shaftMaterials) sm.uniforms.uTime!.value = elapsed;
      for (let i = 0; i < set.treeGroups.length; i++) {
        set.treeGroups[i]!.rotation.z = Math.sin(elapsed * 0.65 + i * 1.1) * 0.01;
      }

      renderer.render(scene, camera);
    };

    if (!reducedMotion) {
      rafId = requestAnimationFrame(animate);
    }

    return () => {
      triggerTweenRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
      controls.removeEventListener('start', onControlsStart);
      controls.dispose();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      document.removeEventListener('visibilitychange', onVis);
      for (const rt of envCache.values()) rt.dispose();
      envCache.clear();
      pmrem.dispose();
      set.dispose();
      renderer.dispose();
    };
  }, []);

  if (fallback) {
    return (
      <div className={`relative h-full w-full overflow-hidden bg-bg-canvas ${className}`}>
        <CampusIsometricSvg beaconState={beaconState} className="h-full w-full object-cover" />
      </div>
    );
  }

  return (
    <div ref={containerRef} className={`relative h-full w-full overflow-hidden bg-[#0E1618] ${className}`}>
      <canvas
        ref={canvasRef}
        className="block h-full w-full"
        aria-label="Interactive 3D architectural view of the CampusPulse campus quadrangle"
      />
    </div>
  );
}
