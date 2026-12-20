import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createCampusTextures, type ProceduralTextureSet } from './textures';
import {
  createAtmosphereMotesMaterial,
  createBlueprintGridMaterial,
  createLightShaftMaterial,
  createSkyDomeMaterial,
} from './shaders';

export interface BuiltCampusSet {
  textures: ProceduralTextureSet;
  skyMat: THREE.ShaderMaterial;
  skyMesh: THREE.Mesh;
  motesMat: THREE.ShaderMaterial;
  blueprintMat: THREE.ShaderMaterial;
  shaftMaterials: THREE.ShaderMaterial[];
  terrainMat: THREE.MeshStandardMaterial;
  plinthStoneMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  poolWaterMat: THREE.MeshPhysicalMaterial;
  beaconCoreMat: THREE.MeshStandardMaterial;
  beaconRingMat: THREE.MeshBasicMaterial;
  perimeterMat: THREE.MeshBasicMaterial;
  bollardGlowMat: THREE.MeshStandardMaterial;
  coveLightMat: THREE.MeshStandardMaterial;
  clockMat: THREE.MeshStandardMaterial;
  wireframeMat: THREE.LineBasicMaterial;
  beaconCore: THREE.Mesh;
  beaconRing: THREE.Mesh;
  beaconPointLight: THREE.PointLight;
  atriumGlowLight: THREE.PointLight;
  treeGroups: THREE.Group[];
  attendanceBars: { mesh: THREE.Mesh; baseH: number; phase: number; isLate: boolean }[];
  attendanceGroup: THREE.Group;
  attendanceRings: THREE.Mesh[];
  hashChainGroup: THREE.Group;
  hashBlocks: THREE.Mesh[];
  hashPacket: THREE.Mesh;
  hashCurve: THREE.CatmullRomCurve3;
  hashConduitMat: THREE.MeshStandardMaterial;
  kioskScreenMat: THREE.MeshStandardMaterial;
  interactiveMeshes: THREE.Mesh[];
  zoneHighlights: Map<string, THREE.MeshBasicMaterial>;
  dispose: () => void;
}

/**
 * Builds the photorealistic CampusPulse architectural set aligned 1:1 with
 * `scripts/blender/build_campus_architecture.py` (exported to
 * `/models/campus-hero-details.glb`):
 *
 *   - Main Academic Plinth:      x in [-15.5, +12.5], z in [-13.0, +9.0], top y = +0.44m
 *   - Landscaped Green Buffer:   x in [+12.5, +17.5], y = 0.00m (5.0m clear separation!)
 *   - Dedicated Outdoor Parking: x in [+17.5, +35.5], z in [-5.0, +15.0], top y = +0.03m
 *   - Campus Access Avenue:      x in [-28.0, +46.0], z in [+15.0, +21.5], top y = +0.02m
 *
 * All GLB materials named `CP_*` are automatically upgraded with crisp 1024px
 * sRGB albedo + linear normal & roughness PBR maps at runtime.
 */
export function buildCampusSet(
  scene: THREE.Scene,
  enableShadows: boolean,
  highQuality = true
): BuiltCampusSet {
  const textures = createCampusTextures(highQuality);
  const disposables: { dispose: () => void }[] = [textures];
  let disposed = false;

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // === ATMOSPHERIC SKY DOME ===
  const skyMat = trackMat(createSkyDomeMaterial());
  const skyMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(180, 40, 28)), skyMat);
  scene.add(skyMesh);

  // === PHYSICALLY BASED MATERIALS (sRGB albedo + linear normal/roughness) ===
  const travertineMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.travertineMap,
      normalMap: textures.travertineNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: textures.travertineRough,
      roughness: 0.82,
      metalness: 0.02,
    })
  );
  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.concreteMap,
      normalMap: textures.concreteNormal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.88,
      metalness: 0.03,
    })
  );
  const plinthStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.concreteMap,
      normalMap: textures.concreteNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      color: 0xd8d0c1,
      roughness: 0.86,
      metalness: 0.03,
    })
  );
  const paverMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.paverMap,
      normalMap: textures.paverNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: textures.paverRough,
      roughness: 0.80,
      metalness: 0.04,
    })
  );
  const terrazzoMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.terrazzoMap,
      roughnessMap: textures.terrazzoRough,
      roughness: 0.22,
      metalness: 0.08,
    })
  );
  const bronzeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9b703d,
      roughness: 0.26,
      metalness: 0.88,
    })
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x132625,
      roughness: 0.34,
      metalness: 0.72,
    })
  );
  const timberMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.timberMap,
      normalMap: textures.timberNormal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.60,
      metalness: 0.03,
    })
  );
  const asphaltMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.asphaltMap,
      normalMap: textures.asphaltNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.90,
      metalness: 0.02,
    })
  );
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1c4146,
      roughness: 0.05,
      metalness: 0.12,
      transparent: true,
      opacity: 0.38,
      reflectivity: 1.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      ior: 1.52,
      emissive: 0xffd7a0,
      emissiveIntensity: 0.12,
      side: THREE.DoubleSide,
    })
  );
  const poolWaterMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b282b,
      roughness: 0.05,
      metalness: 0.72,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      normalMap: textures.waterNormal,
      normalScale: new THREE.Vector2(0.28, 0.28),
    })
  );
  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x8ea07f, roughness: 0.96, metalness: 0.0 })
  );
  const grassMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x456043, roughness: 0.95, metalness: 0.0 })
  );
  const hedgeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2c4f3a, roughness: 0.90, metalness: 0.0 })
  );
  const roofMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.asphaltMap,
      normalMap: textures.asphaltNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      color: 0x9b978f,
      roughness: 0.96,
      metalness: 0.0,
    })
  );
  const roadPaintMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xece7dc, roughness: 0.74, metalness: 0.0 })
  );
  const adaBlueMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e60a8, roughness: 0.68, metalness: 0.0 })
  );
  const barkMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x4f3a2a, roughness: 0.92, metalness: 0.0 })
  );
  const leafDarkMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x254735, roughness: 0.84, metalness: 0.0 })
  );
  const leafLightMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x40684c, roughness: 0.80, metalness: 0.0 })
  );
  const soilMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x35281f, roughness: 0.96, metalness: 0.0 })
  );
  const clockMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.clockFaceMap,
      roughness: 0.4,
      metalness: 0.12,
      emissive: 0xfff3dc,
      emissiveIntensity: 0.14,
    })
  );
  const signageMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.signagePlaqueMap,
      roughness: 0.36,
      metalness: 0.12,
      emissive: 0xffe4b8,
      emissiveIntensity: 0.08,
    })
  );
  const beaconCoreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x10b981,
      emissiveIntensity: 1.35,
      roughness: 0.16,
      metalness: 0.14,
    })
  );
  const beaconRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    })
  );
  const perimeterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.24,
    })
  );
  const bollardGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffd799,
      emissive: 0xffb85c,
      emissiveIntensity: 0.45,
      roughness: 0.22,
    })
  );
  const coveLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffe8c2,
      emissive: 0xffc878,
      emissiveIntensity: 0.65,
      roughness: 0.25,
    })
  );
  const pendantMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff3d9,
      emissive: 0xffca7a,
      emissiveIntensity: 1.4,
      roughness: 0.18,
    })
  );
  const kioskScreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x10b981,
      emissiveIntensity: 1.0,
      roughness: 0.2,
    })
  );
  const wireframeMat = trackMat(
    new THREE.LineBasicMaterial({ color: 0xd6b07a, transparent: true, opacity: 0.0 })
  );
  const blueprintMat = trackMat(createBlueprintGridMaterial());

  // Map Blender material names -> upgraded Three.js PBR materials
  const materialUpgradeMap: Record<string, THREE.Material> = {
    CP_Travertine: travertineMat,
    CP_Concrete: concreteMat,
    CP_Paver: paverMat,
    CP_Terrazzo: terrazzoMat,
    CP_Timber: timberMat,
    CP_Bronze: bronzeMat,
    CP_DarkMetal: darkMetalMat,
    CP_Glass: glassMat,
    CP_Asphalt: asphaltMat,
    CP_RoadPaint: roadPaintMat,
    CP_AdaBlue: adaBlueMat,
    CP_Grass: grassMat,
    CP_Hedge: hedgeMat,
    CP_Soil: soilMat,
    CP_Bark: barkMat,
    CP_LeafDark: leafDarkMat,
    CP_LeafLight: leafLightMat,
    CP_WarmGlow: bollardGlowMat,
    CP_RoofGravel: roofMat,
  };

  // === SURROUNDING ROLLING ESTATE TERRAIN (kept strictly below grade inside campus/parking footprint!) ===
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(260, 260, 64, 64));
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position!;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    // Keep flat apron under campus plinth [-22..46, -18..26]
    const dx = Math.max(0, Math.abs(vx - 10) - 38);
    const dz = Math.max(0, Math.abs(vz - 4) - 24);
    const edgeDist = Math.hypot(dx, dz);
    if (edgeDist > 0) {
      const hill = Math.min(1, edgeDist / 48);
      const y =
        (Math.sin(vx * 0.045) * 3.0 +
          Math.cos(vz * 0.04 + vx * 0.02) * 3.6 +
          Math.sin(edgeDist * 0.07) * 1.4) *
          hill *
          hill +
        hill * 2.4;
      posAttr.setY(i, y - 0.14);
    } else {
      posAttr.setY(i, -0.14);
    }
  }
  terrainGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = enableShadows;
  scene.add(terrain);

  const campus = new THREE.Group();
  scene.add(campus);

  // Subtle architectural blueprint drafting grid plane hovering on the main courtyard plinth
  const blueprintPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(48, 38)), blueprintMat);
  blueprintPlane.rotation.x = -Math.PI / 2;
  blueprintPlane.position.set(-1.5, 0.455, -2.0);
  campus.add(blueprintPlane);

  // === DYNAMIC ARCHITECTURAL ELEMENTS MATCHED TO BLENDER COORDINATES ===
  // Thin crisp campus security perimeter glow edge around MAIN PLINTH (x: [-15.5, 12.5], z: [-13.0, 9.0])
  const pW = 26.8;
  const pD = 20.8;
  const pY = 0.452;
  const addStrip = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    campus.add(m);
    return m;
  };
  addStrip(pW, 0.018, 0.07, perimeterMat, -1.5, pY, -2.0 + pD / 2);
  addStrip(pW, 0.018, 0.07, perimeterMat, -1.5, pY, -2.0 - pD / 2);
  addStrip(0.07, 0.018, pD, perimeterMat, -1.5 - pW / 2, pY, -2.0);
  addStrip(0.07, 0.018, pD, perimeterMat, -1.5 + pW / 2, pY, -2.0);

  // Reflecting Pool animated water surface inside Blender basalt/travertine coping at (5.2, 4.4)
  const waterMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(5.22, 3.62)), poolWaterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(5.2, 0.71, 4.4);
  campus.add(waterMesh);

  // Atrium Kiosk illuminated display screen (aligned to Blender kiosk at (0.95, 1.72, -2.20))
  const kioskScreen = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.48, 0.28)), kioskScreenMat);
  kioskScreen.position.set(0.95, 1.72, -2.16);
  kioskScreen.rotation.x = -0.15;
  campus.add(kioskScreen);

  // Turned warm pendant luminaires hanging inside double-height atrium
  const shadePoints = [
    new THREE.Vector2(0.02, 0.34),
    new THREE.Vector2(0.08, 0.28),
    new THREE.Vector2(0.24, 0.08),
    new THREE.Vector2(0.32, 0.0),
    new THREE.Vector2(0.26, 0.0),
    new THREE.Vector2(0.05, 0.22),
  ];
  const shadeGeo = trackGeo(new THREE.LatheGeometry(shadePoints, 20));
  for (const [px, pz, py] of [
    [-2.8, -2.0, 2.95],
    [-0.1, -2.0, 2.95],
    [-1.6, -4.0, 2.75],
  ] as [number, number, number][]) {
    addStrip(0.024, 0.85, 0.024, bronzeMat, px, py + 0.52, pz);
    const shade = new THREE.Mesh(shadeGeo, darkMetalMat);
    shade.position.set(px, py, pz);
    campus.add(shade);
    const bulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 12, 12)), pendantMat);
    bulb.position.set(px, py + 0.05, pz);
    campus.add(bulb);
  }

  // Entrance Monument Signage Plaque (aligned to Blender monolith at (-7.4, 1.48, 12.11))
  const plaqueFace = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.78, 0.72)), signageMat);
  plaqueFace.position.set(-7.4, 1.48, 12.12);
  campus.add(plaqueFace);

  // Campanile Clock Dials (aligned to Blender tower at (6.3, 7.92, -2.8))
  const towerX = 6.3;
  const towerZ = -2.8;
  const frontDial = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.62, 36)), clockMat);
  frontDial.position.set(towerX, 7.92, towerZ + 1.30);
  campus.add(frontDial);
  const sideDial = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.62, 36)), clockMat);
  sideDial.rotation.y = Math.PI / 2;
  sideDial.position.set(towerX + 1.30, 7.92, towerZ);
  campus.add(sideDial);

  // Campanile Live Network Attestation Beacon Lantern (inside Blender astrolabe rings!)
  const beaconCore = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.62, 1)), beaconCoreMat);
  beaconCore.position.set(towerX, 9.84, towerZ);
  campus.add(beaconCore);
  const beaconRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.95, 1.14, 48)), beaconRingMat);
  beaconRing.rotation.x = -Math.PI / 2;
  beaconRing.position.set(towerX, 9.84, towerZ);
  campus.add(beaconRing);

  // Localized architectural lighting
  const beaconPointLight = new THREE.PointLight(0x10b981, 2.2, 22);
  beaconPointLight.position.set(towerX, 9.84, towerZ);
  scene.add(beaconPointLight);

  const atriumGlowLight = new THREE.PointLight(0xffd08f, 2.0, 18);
  atriumGlowLight.position.set(-1.6, 3.0, -2.2);
  scene.add(atriumGlowLight);

  // Restrained volumetric GLSL shafts (atrium daylight + tower halo)
  const shaftMaterials: THREE.ShaderMaterial[] = [];
  const makeShaft = (
    x: number,
    y: number,
    z: number,
    rTop: number,
    rBot: number,
    h: number,
    color = 0xffe4b8,
    rotZ = 0.24
  ) => {
    const mat = trackMat(createLightShaftMaterial(color));
    shaftMaterials.push(mat);
    const mesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(rTop, rBot, h, 20, 1, true)), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.z = rotZ;
    campus.add(mesh);
  };
  makeShaft(-1.9, 2.2, -3.0, 0.85, 2.2, 4.2, 0xffe4b8, 0.26);
  makeShaft(towerX, 8.6, towerZ, 0.72, 2.6, 4.6, 0x62e5b4, 0.0);

  // === SCENE 05: 3D ATTENDANCE PULSE SCULPTURE (over Reflecting Pool at 5.2, 4.4) ===
  const attendanceGroup = new THREE.Group();
  attendanceGroup.position.set(5.2, 0.76, 4.4);
  campus.add(attendanceGroup);

  const attendanceRings: THREE.Mesh[] = [];
  for (let r = 0; r < 3; r++) {
    const ring = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(0.7 + r * 0.52, 0.76 + r * 0.52, 56)),
      trackMat(
        new THREE.MeshBasicMaterial({
          color: r === 1 ? 0xd6b07a : 0x10b981,
          transparent: true,
          opacity: 0.38 - r * 0.08,
          side: THREE.DoubleSide,
        })
      )
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05 + r * 0.02;
    attendanceGroup.add(ring);
    attendanceRings.push(ring);
  }

  const attendanceBars: BuiltCampusSet['attendanceBars'] = [];
  const barGeo = trackGeo(new THREE.BoxGeometry(0.11, 1, 0.11));
  const barPresentMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x0d7a55, emissiveIntensity: 0.25, roughness: 0.3 })
  );
  const barLateMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd6b07a, emissive: 0x9e703a, emissiveIntensity: 0.25, roughness: 0.3 })
  );
  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * Math.PI * 2;
    const isLate = i % 7 === 0 || i === 18;
    const baseH = 0.55 + Math.abs(Math.sin(i * 0.65)) * 1.45;
    const m = new THREE.Mesh(barGeo, isLate ? barLateMat : barPresentMat);
    m.position.set(Math.cos(angle) * 1.45, 0.05, Math.sin(angle) * 1.45);
    attendanceGroup.add(m);
    attendanceBars.push({ mesh: m, baseH, phase: i * 0.35, isLate });
  }

  // === SCENE 06: 3D SHA-256 HASH-CHAIN LEDGER CONDUIT ===
  const hashChainGroup = new THREE.Group();
  campus.add(hashChainGroup);
  const hashCoords: [number, number, number][] = [
    [4.1, 3.3, 1.8],
    [6.1, 4.4, 1.2],
    [8.2, 5.6, 0.0],
    [8.5, 6.9, -2.0],
    [7.2, 8.2, -3.4],
  ];
  const hashCurve = new THREE.CatmullRomCurve3(hashCoords.map((p) => new THREE.Vector3(...p)));
  const hashConduitMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd6b07a,
      emissive: 0xd6b07a,
      emissiveIntensity: 0.65,
      roughness: 0.24,
      transparent: true,
      opacity: 0.0,
    })
  );
  hashChainGroup.add(
    new THREE.Mesh(trackGeo(new THREE.TubeGeometry(hashCurve, 48, 0.05, 10, false)), hashConduitMat)
  );
  const hashBlocks: THREE.Mesh[] = [];
  const blockGeo = trackGeo(new THREE.BoxGeometry(0.78, 0.38, 0.78));
  for (let i = 0; i < hashCoords.length; i++) {
    const [bx, by, bz] = hashCoords[i]!;
    const bMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: i === 4 ? 0x10b981 : 0x1a3e3c,
        emissive: i === 4 ? 0x10b981 : 0xd6b07a,
        emissiveIntensity: i === 4 ? 0.5 : 0.16,
        roughness: 0.16,
        metalness: 0.42,
        transparent: true,
        opacity: 0.0,
      })
    );
    const block = new THREE.Mesh(blockGeo, bMat);
    block.position.set(bx, by, bz);
    hashChainGroup.add(block);
    hashBlocks.push(block);
  }
  const hashPacket = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.13, 14, 14)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0x3ac492, transparent: true, opacity: 0 }))
  );
  hashChainGroup.add(hashPacket);

  // === LOAD BLENDER 5.3.1 MASTER ARCHITECTURAL GLB ===
  const treeGroups: THREE.Group[] = [];
  const glbLoader = new GLTFLoader();
  glbLoader.load(
    '/models/campus-hero-details.glb',
    (gltf) => {
      if (disposed) {
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry?.dispose();
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) m?.dispose();
          }
        });
        return;
      }
      const root = gltf.scene;
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = enableShadows && !obj.name.includes('Grass') && !obj.name.includes('Asphalt') && !obj.name.includes('Paint');
          obj.receiveShadow = enableShadows;
          if (obj.geometry) disposables.push(obj.geometry);
          const origMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
          if (origMat && origMat.name && materialUpgradeMap[origMat.name]) {
            obj.material = materialUpgradeMap[origMat.name]!;
            origMat.dispose();
          } else if (origMat) {
            // Preserve metallic studio car finishes with clearcoat shine
            if (origMat instanceof THREE.MeshStandardMaterial && origMat.name.startsWith('CP_Car')) {
              const carPhys = trackMat(
                new THREE.MeshPhysicalMaterial({
                  color: origMat.color.clone(),
                  roughness: 0.24,
                  metalness: 0.65,
                  clearcoat: 1.0,
                  clearcoatRoughness: 0.08,
                })
              );
              obj.material = carPhys;
              origMat.dispose();
            } else {
              disposables.push(origMat);
            }
          }
        }
      });
      campus.add(root);
    },
    undefined,
    () => {
      // Keep scene graceful if GLB fails to load
    }
  );

  // === RESTRAINED ATMOSPHERIC DUST / POLLEN MOTES ===
  const moteCount = highQuality ? 96 : 44;
  const motePos = new Float32Array(moteCount * 3);
  const moteScale = new Float32Array(moteCount);
  const motePhase = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 48 + 6;
    motePos[i * 3 + 1] = 1.0 + Math.random() * 12;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * 32 + 2;
    moteScale[i] = 0.35 + Math.random() * 0.8;
    motePhase[i] = Math.random() * Math.PI * 2;
  }
  const moteGeo = trackGeo(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute('aScale', new THREE.BufferAttribute(moteScale, 1));
  moteGeo.setAttribute('aPhase', new THREE.BufferAttribute(motePhase, 1));
  const motesMat = trackMat(createAtmosphereMotesMaterial(0xffe8c2));
  scene.add(new THREE.Points(moteGeo, motesMat));

  // === INTERACTIVE RAYCAST HOTSPOT PROXIES & ZONE HIGHLIGHTS ===
  // Aligned strictly to the separated Blender architecture & parking lot!
  const interactiveMeshes: THREE.Mesh[] = [];
  const zoneHighlights = new Map<string, THREE.MeshBasicMaterial>();
  const proxyMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));
  const addHotspot = (
    id: string,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    highlightY = 0.46
  ) => {
    const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), proxyMat);
    m.position.set(x, y, z);
    m.userData.hotspotId = id;
    campus.add(m);
    interactiveMeshes.push(m);

    const ringMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xd6b07a,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const pad = 0.55;
    const hw = w / 2 + pad;
    const hd = d / 2 + pad;
    const borderThick = 0.18;
    const frame = new THREE.Group();
    frame.position.set(x, highlightY, z);
    const north = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(hw * 2, borderThick)), ringMat);
    north.rotation.x = -Math.PI / 2;
    north.position.z = -hd;
    const south = north.clone();
    south.position.z = hd;
    const west = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(borderThick, hd * 2)), ringMat);
    west.rotation.x = -Math.PI / 2;
    west.position.x = -hw;
    const east = west.clone();
    east.position.x = hw;
    frame.add(north, south, west, east);
    campus.add(frame);
    zoneHighlights.set(id, ringMat);
  };

  addHotspot('portico', 6.4, 4.0, 4.2, -1.2, 2.2, 2.0, 0.46);
  addHotspot('colonnade', 5.0, 3.6, 8.8, -10.0, 2.0, 1.8, 0.46);
  addHotspot('atrium', 13.0, 7.2, 7.6, -1.9, 3.8, -3.2, 0.46);
  addHotspot('east_wing', 4.4, 3.8, 7.4, 9.4, 2.0, -2.8, 0.46);
  addHotspot('pool', 5.9, 2.2, 4.3, 5.2, 1.4, 4.4, 0.75);
  addHotspot('tower', 3.6, 13.0, 3.6, towerX, 6.5, towerZ, 0.46);
  // Dedicated separate outdoor Parking Lot — ZERO overlap with building!
  addHotspot('parking', 18.2, 2.2, 20.2, 26.5, 1.1, 5.0, 0.05);

  return {
    textures,
    skyMat,
    skyMesh,
    motesMat,
    blueprintMat,
    shaftMaterials,
    terrainMat,
    plinthStoneMat,
    glassMat,
    poolWaterMat,
    beaconCoreMat,
    beaconRingMat,
    perimeterMat,
    bollardGlowMat,
    coveLightMat,
    clockMat,
    wireframeMat,
    beaconCore,
    beaconRing,
    beaconPointLight,
    atriumGlowLight,
    treeGroups,
    attendanceBars,
    attendanceGroup,
    attendanceRings,
    hashChainGroup,
    hashBlocks,
    hashPacket,
    hashCurve,
    hashConduitMat,
    kioskScreenMat,
    interactiveMeshes,
    zoneHighlights,
    dispose: () => {
      disposed = true;
      for (const item of disposables) item.dispose();
    },
  };
}
