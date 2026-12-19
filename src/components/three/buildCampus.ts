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
  dispose: () => void;
}

function createBeveledSlab(
  width: number,
  depth: number,
  height: number,
  radius = 0.25,
  bevelSize = 0.06
): THREE.ExtrudeGeometry {
  const hw = width / 2;
  const hd = depth / 2;
  const r = Math.min(radius, hw * 0.4, hd * 0.4);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, height - bevelSize * 2),
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize,
    bevelThickness: bevelSize,
  });
  geo.rotateX(-Math.PI / 2);
  geo.center();
  return geo;
}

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
  const skyMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(135, 36, 24)), skyMat);
  scene.add(skyMesh);

  // === PHYSICALLY BASED MATERIALS (proper sRGB albedo + linear normal & roughness) ===
  const travertineMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.travertineMap,
      normalMap: textures.travertineNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: textures.travertineRough,
      roughness: 0.84,
      metalness: 0.03,
    })
  );
  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.concreteMap,
      normalMap: textures.concreteNormal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.9,
      metalness: 0.04,
    })
  );
  const plinthStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.concreteMap,
      normalMap: textures.concreteNormal,
      normalScale: new THREE.Vector2(0.5, 0.5),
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
      roughness: 0.82,
      metalness: 0.04,
    })
  );
  const terrazzoMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.terrazzoMap,
      roughnessMap: textures.terrazzoRough,
      roughness: 0.24,
      metalness: 0.09,
    })
  );
  const bronzeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9b703d,
      roughness: 0.28,
      metalness: 0.86,
    })
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x132c2b,
      roughness: 0.34,
      metalness: 0.68,
    })
  );
  const timberMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.timberMap,
      normalMap: textures.timberNormal,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.64,
      metalness: 0.04,
    })
  );
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1b3f44,
      roughness: 0.07,
      metalness: 0.14,
      transparent: true,
      opacity: 0.4,
      reflectivity: 1.0,
      clearcoat: 0.85,
      clearcoatRoughness: 0.08,
      emissive: 0xffd7a0,
      emissiveIntensity: 0.14,
      side: THREE.DoubleSide,
    })
  );
  const poolWaterMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b2528,
      roughness: 0.06,
      metalness: 0.78,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      normalMap: textures.waterNormal,
      normalScale: new THREE.Vector2(0.32, 0.32),
    })
  );
  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd2c8b2, roughness: 0.96, metalness: 0.0 })
  );
  const hedgeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2a4e3d, roughness: 0.9 }));
  const cypressMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x284738, roughness: 0.88 }));
  const foliageDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x264b3b, roughness: 0.86 }));
  const foliageLightMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x456e57, roughness: 0.84 }));
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x564232, roughness: 0.92 }));
  const clockMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.clockFaceMap,
      roughness: 0.42,
      metalness: 0.12,
      emissive: 0xfff3dc,
      emissiveIntensity: 0.12,
    })
  );
  const beaconCoreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x10b981,
      emissiveIntensity: 1.45,
      roughness: 0.16,
      metalness: 0.14,
    })
  );
  const beaconRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    })
  );
  const perimeterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.28,
    })
  );
  const bollardGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffd599,
      emissive: 0xffb85c,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    })
  );
  const coveLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffe8c2,
      emissive: 0xffc878,
      emissiveIntensity: 0.55,
      roughness: 0.3,
    })
  );
  const pendantMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff3d9,
      emissive: 0xffca7a,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    })
  );
  const kioskScreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x10b981,
      emissiveIntensity: 1.15,
      roughness: 0.18,
    })
  );
  const wireframeMat = trackMat(
    new THREE.LineBasicMaterial({
      color: 0xd6b07a,
      transparent: true,
      opacity: 0.0,
    })
  );
  const blueprintMat = trackMat(createBlueprintGridMaterial());

  // Localized architectural lighting
  const beaconPointLight = new THREE.PointLight(0x10b981, 2.6, 20);
  beaconPointLight.position.set(6.2, 8.8, -2.6);
  scene.add(beaconPointLight);

  const atriumGlowLight = new THREE.PointLight(0xffcf8f, 1.8, 18);
  atriumGlowLight.position.set(-1.2, 2.8, -2.2);
  scene.add(atriumGlowLight);

  const campus = new THREE.Group();
  scene.add(campus);

  const wireframeGroup = new THREE.Group();
  campus.add(wireframeGroup);

  const addBox = (
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    cast = true,
    receive = true,
    parent: THREE.Object3D = campus,
    wireframeOverlay = false
  ) => {
    const geo = trackGeo(new THREE.BoxGeometry(w, h, d));
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast && enableShadows;
    m.receiveShadow = receive && enableShadows;
    parent.add(m);
    if (wireframeOverlay) {
      const edges = new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(geo)), wireframeMat);
      edges.position.copy(m.position);
      edges.scale.setScalar(1.005);
      wireframeGroup.add(edges);
    }
    return m;
  };

  const addSlab = (
    w: number,
    d: number,
    h: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    radius = 0.25,
    wireframeOverlay = false
  ) => {
    const geo = trackGeo(createBeveledSlab(w, d, h, radius, 0.055));
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = enableShadows;
    m.receiveShadow = enableShadows;
    campus.add(m);
    if (wireframeOverlay) {
      const edges = new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(geo)), wireframeMat);
      edges.position.copy(m.position);
      edges.scale.setScalar(1.004);
      wireframeGroup.add(edges);
    }
    return m;
  };

  // === SURROUNDING PARKLAND TERRAIN & DISTANT CYPRESS GROVE ===
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(210, 210, 56, 56));
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position!;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const dist = Math.hypot(vx, vz + 1);
    if (dist > 22) {
      const hillFactor = Math.min(1, (dist - 22) / 38);
      const y =
        (Math.sin(vx * 0.062) * 2.4 +
          Math.cos(vz * 0.052 + vx * 0.028) * 2.9 +
          Math.sin(dist * 0.085) * 1.2) *
        hillFactor *
        hillFactor +
        hillFactor * 2.2;
      posAttr.setY(i, y - 0.52);
    } else {
      posAttr.setY(i, -0.52);
    }
  }
  terrainGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = enableShadows;
  scene.add(terrain);

  // Instanced distant organic olive/cypress trees ringing the estate hills (no pointy cones!)
  const cypressGeo = trackGeo(new THREE.IcosahedronGeometry(1.1, 1));
  cypressGeo.scale(0.85, 1.55, 0.85);
  cypressGeo.translate(0, 1.5, 0);
  const cypressCount = highQuality ? 42 : 20;
  const cypressInst = new THREE.InstancedMesh(cypressGeo, cypressMat, cypressCount);
  cypressInst.castShadow = false;
  cypressInst.receiveShadow = enableShadows;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < cypressCount; i++) {
    const angle = (i / cypressCount) * Math.PI * 2 + Math.sin(i * 3.1) * 0.14;
    const rad = 28 + (i % 5) * 5.2;
    const cx = Math.cos(angle) * rad;
    const cz = Math.sin(angle) * rad - 2;
    const hillFactor = Math.min(1, Math.max(0, (Math.hypot(cx, cz + 1) - 22) / 38));
    const groundY =
      (Math.sin(cx * 0.062) * 2.4 +
        Math.cos(cz * 0.052 + cx * 0.028) * 2.9 +
        Math.sin(Math.hypot(cx, cz + 1) * 0.085) * 1.2) *
        hillFactor *
        hillFactor +
      hillFactor * 2.2 -
      0.55;
    const sc = 0.85 + (i % 4) * 0.28;
    dummy.position.set(cx, groundY, cz);
    dummy.scale.set(sc * 0.95, sc, sc * 0.95);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.updateMatrix();
    cypressInst.setMatrixAt(i, dummy.matrix);
  }
  cypressInst.instanceMatrix.needsUpdate = true;
  scene.add(cypressInst);

  // Subtle architectural blueprint drafting grid plane hovering on the courtyard plinth
  const blueprintPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(46, 42)), blueprintMat);
  blueprintPlane.rotation.x = -Math.PI / 2;
  blueprintPlane.position.set(0, 0.175, -0.5);
  campus.add(blueprintPlane);

  // === STEPPED CAMPUS PLINTH & PERIMETER ===
  addSlab(27.6, 22.4, 0.56, plinthStoneMat, 0, -0.27, -0.8, 0.6);
  addSlab(25.2, 19.8, 0.16, paverMat, 0, 0.06, -0.6, 0.4, true);

  // Thin crisp perimeter beacon edge
  const pW = 23.8;
  const pD = 18.4;
  const pY = 0.15;
  addBox(pW, 0.022, 0.08, perimeterMat, 0, pY, -0.6 + pD / 2, false, false);
  addBox(pW, 0.022, 0.08, perimeterMat, 0, pY, -0.6 - pD / 2, false, false);
  addBox(0.08, 0.022, pD, perimeterMat, -pW / 2, pY, -0.6, false, false);
  addBox(0.08, 0.022, pD, perimeterMat, pW / 2, pY, -0.6, false, false);

  // Stepped travertine arrival causeway with dark riser shadow reveals
  addSlab(4.8, 5.4, 0.14, travertineMat, -1.2, 0.17, 5.6, 0.18);
  addSlab(5.2, 1.8, 0.11, travertineMat, -1.2, 0.11, 8.9, 0.16);
  addSlab(5.6, 1.4, 0.08, concreteMat, -1.2, 0.05, 10.2, 0.14);

  // === BASALT REFLECTING POOL (positioned cleanly EAST of portico columns, x in [2.2, 7.6]) ===
  addSlab(5.4, 3.8, 0.24, darkMetalMat, 4.9, 0.2, 3.4, 0.28);
  const waterMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.85, 3.25)), poolWaterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(4.9, 0.33, 3.4);
  campus.add(waterMesh);

  // === MAIN ACADEMIC PAVILION (EXTERIOR + OPEN INTERIOR ATRIUM) ===
  const lobbyFloor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(11.6, 6.4)), terrazzoMat);
  lobbyFloor.rotation.x = -Math.PI / 2;
  lobbyFloor.position.set(-1.4, 0.165, -2.9);
  lobbyFloor.receiveShadow = enableShadows;
  campus.add(lobbyFloor);

  // Structural rear & flank shear walls (Roman travertine + concrete base reveal)
  addBox(12.4, 3.25, 0.82, travertineMat, -1.4, 1.74, -6.12, true, true, campus, true);
  addBox(12.5, 0.24, 0.86, concreteMat, -1.4, 0.24, -6.12, true, true);
  addBox(0.84, 3.25, 6.8, travertineMat, -7.2, 1.74, -2.9, true, true, campus, true);
  addBox(0.84, 3.25, 4.9, travertineMat, 4.3, 1.74, -3.9, true, true, campus, true);

  // Curtain-wall glass bays (open central doorway between x=-3.1 and x=+0.7 for Scene 04 fly-through!)
  addBox(3.6, 3.05, 0.08, glassMat, -4.9, 1.66, 0.22, false, false);
  addBox(3.4, 3.05, 0.08, glassMat, 2.4, 1.66, 0.22, false, false);
  // Rhythmic bronze mullions + subtle deep glazing sills
  for (const mx of [-6.5, -5.3, -4.1, -3.1, 0.7, 1.9, 3.1, 4.1]) {
    addBox(0.11, 3.1, 0.22, bronzeMat, mx, 1.66, 0.22, true, false);
  }
  addBox(3.9, 0.16, 0.26, bronzeMat, -1.2, 2.66, 0.22, true, false);
  // Upper transom glass above doorway
  addBox(3.8, 0.48, 0.08, glassMat, -1.2, 2.95, 0.22, false, false);

  // === INTERIOR ATRIUM ARCHITECTURE & FURNISHING ===
  // Warm quarter-sawn oak acoustic slat feature wall behind reception
  for (let i = 0; i < 18; i++) {
    addBox(0.11, 2.92, 0.18, timberMat, -4.9 + i * 0.46, 1.64, -5.62, false, true);
  }
  // Sculpted curved oak & travertine reception desk w/ brass toe-kick
  const deskGroup = new THREE.Group();
  deskGroup.position.set(-1.3, 0.165, -2.9);
  const deskBody = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.18, 1.24, 0.92, 32)), timberMat);
  deskBody.scale.set(1.34, 1, 0.62);
  deskBody.position.y = 0.46;
  deskBody.castShadow = enableShadows;
  deskBody.receiveShadow = enableShadows;
  deskGroup.add(deskBody);
  const deskBaseTrim = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.22, 1.26, 0.1, 32)), bronzeMat);
  deskBaseTrim.scale.set(1.34, 1, 0.62);
  deskBaseTrim.position.y = 0.05;
  deskGroup.add(deskBaseTrim);
  const deskTop = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.24, 1.24, 0.09, 32)), travertineMat);
  deskTop.scale.set(1.36, 1, 0.64);
  deskTop.position.y = 0.96;
  deskTop.castShadow = enableShadows;
  deskGroup.add(deskTop);
  campus.add(deskGroup);

  // Floating cantilevered oak mezzanine staircase + glass balustrade & bronze handrail
  for (let s = 0; s < 10; s++) {
    addBox(1.42, 0.1, 0.34, timberMat, -5.2, 0.38 + s * 0.28, -1.6 - s * 0.36, true, true);
  }
  addBox(0.05, 1.0, 3.8, glassMat, -4.45, 2.1, -3.2, false, false);
  const stairRail = addBox(0.06, 0.05, 4.1, bronzeMat, -4.45, 2.6, -3.2, false, false);
  stairRail.rotation.x = 0.56;

  // Student check-in kiosk plinth inside atrium
  addBox(0.42, 1.18, 0.36, darkMetalMat, 0.85, 0.74, -2.1, true, true);
  addBox(0.56, 0.36, 0.05, darkMetalMat, 0.85, 1.38, -2.02, true, false);
  const kioskScreen = addBox(0.48, 0.28, 0.06, kioskScreenMat, 0.85, 1.38, -2.0, false, false);
  kioskScreen.rotation.x = -0.35;

  // Turned warm pendant luminaires inside atrium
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
    [-2.4, -1.8, 2.65],
    [0.1, -1.8, 2.65],
    [-1.2, -3.6, 2.48],
  ] as [number, number, number][]) {
    addBox(0.025, 0.72, 0.025, bronzeMat, px, py + 0.45, pz, false, false);
    const shade = new THREE.Mesh(shadeGeo, darkMetalMat);
    shade.position.set(px, py, pz);
    campus.add(shade);
    const bulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 12, 12)), pendantMat);
    bulb.position.set(px, py + 0.05, pz);
    campus.add(bulb);
  }

  // Soft volumetric GLSL skylight shafts
  const shaftMaterials: THREE.ShaderMaterial[] = [];
  const makeShaft = (x: number, y: number, z: number, rTop: number, rBot: number, h: number, color = 0xffe4b8, rotZ = 0.24) => {
    const mat = trackMat(createLightShaftMaterial(color));
    shaftMaterials.push(mat);
    const mesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(rTop, rBot, h, 20, 1, true)), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.z = rotZ;
    campus.add(mesh);
  };
  makeShaft(-1.8, 2.0, -2.8, 0.85, 2.2, 4.2, 0xffe4b8, 0.28);
  makeShaft(6.2, 7.6, -2.6, 0.75, 2.8, 4.6, 0x62e5b4, 0.0);

  // Entrance portico canopy + bronze fascia + warm linear soffit cove strip
  addSlab(5.3, 3.25, 0.34, darkMetalMat, -1.2, 3.22, 1.55, 0.24, true);
  addSlab(5.42, 3.37, 0.09, bronzeMat, -1.2, 3.39, 1.55, 0.24);
  addBox(4.3, 0.04, 0.14, coveLightMat, -1.2, 3.04, 2.7, false, false);

  // Placeholder portico columns (automatically replaced cleanly by Blender fluted GLB columns!)
  const fallbackPropsGroup = new THREE.Group();
  campus.add(fallbackPropsGroup);
  for (const cx of [-3.4, 1.0]) {
    const col = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 3.08, 16)), bronzeMat);
    col.position.set(cx, 1.65, 2.75);
    col.castShadow = enableShadows;
    fallbackPropsGroup.add(col);
  }

  // Beveled mid-level slab + warm linear underside soffit strip
  addSlab(14.0, 8.0, 0.46, travertineMat, -1.3, 3.44, -2.8, 0.3, true);
  addBox(12.6, 0.04, 0.12, coveLightMat, -1.3, 3.19, 0.96, false, false);

  // Upper gallery cantilevered level
  addBox(10.8, 2.48, 5.2, glassMat, -1.8, 4.86, -3.3, false, false);
  addBox(12.4, 2.58, 0.72, travertineMat, -1.8, 4.9, -5.85, true, true, campus, true);
  addBox(2.4, 2.58, 5.9, travertineMat, -7.2, 4.9, -3.3, true, true, campus, true);

  // Instanced vertical cedar brise-soleil louvers
  const louverGeo = trackGeo(new THREE.BoxGeometry(0.13, 2.44, 0.46));
  const louverCount = 17;
  const louverInst = new THREE.InstancedMesh(louverGeo, timberMat, louverCount);
  louverInst.castShadow = enableShadows;
  louverInst.receiveShadow = enableShadows;
  for (let i = 0; i < louverCount; i++) {
    dummy.position.set(-5.7 + i * 0.59, 4.86, -0.42);
    dummy.rotation.set(0, Math.sin(i * 0.25) * 0.14, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    louverInst.setMatrixAt(i, dummy.matrix);
  }
  louverInst.instanceMatrix.needsUpdate = true;
  campus.add(louverInst);

  // Beveled cantilevered roof cornice + dark bronze fascia + recessed cove strip + skylight lantern
  addSlab(15.2, 8.8, 0.54, travertineMat, -1.5, 6.32, -2.9, 0.36, true);
  addSlab(15.32, 8.92, 0.15, darkMetalMat, -1.5, 6.64, -2.9, 0.36);
  addBox(13.6, 0.04, 0.12, coveLightMat, -1.5, 6.04, 1.15, false, false);
  addSlab(5.8, 3.1, 0.66, darkMetalMat, -2.0, 6.96, -3.2, 0.22);
  addBox(5.2, 0.46, 2.5, glassMat, -2.0, 6.98, -3.2, false, false);

  // === WEST COLONNADE WING WITH ARCHED OPENINGS ===
  addBox(4.3, 2.68, 7.8, travertineMat, -8.5, 1.46, 1.8, true, true, campus, true);
  addSlab(5.2, 8.5, 0.4, plinthStoneMat, -8.5, 2.98, 1.8, 0.25, true);
  const archWallShape = new THREE.Shape();
  archWallShape.moveTo(-3.9, 0);
  archWallShape.lineTo(3.9, 0);
  archWallShape.lineTo(3.9, 2.75);
  archWallShape.lineTo(-3.9, 2.75);
  archWallShape.closePath();
  for (const ax of [-2.4, 0, 2.4]) {
    const hole = new THREE.Path();
    hole.moveTo(ax - 0.72, 0);
    hole.lineTo(ax - 0.72, 1.55);
    hole.absarc(ax, 1.55, 0.72, Math.PI, 0, true);
    hole.lineTo(ax + 0.72, 0);
    hole.closePath();
    archWallShape.holes.push(hole);
  }
  const archGeo = trackGeo(
    new THREE.ExtrudeGeometry(archWallShape, {
      depth: 0.44,
      bevelEnabled: true,
      bevelSize: 0.04,
      bevelThickness: 0.04,
      bevelSegments: 2,
    })
  );
  archGeo.rotateY(Math.PI / 2);
  const archScreen = new THREE.Mesh(archGeo, travertineMat);
  archScreen.position.set(-6.15, 0.14, 1.8);
  archScreen.castShadow = enableShadows;
  archScreen.receiveShadow = enableShadows;
  campus.add(archScreen);

  // === EAST ACADEMIC ANNEX WING & NORTH CLOISTER WALL (completes quadrangle!) ===
  addBox(3.4, 2.95, 6.2, travertineMat, 9.6, 1.62, -2.6, true, true, campus, true);
  addSlab(4.1, 6.9, 0.34, plinthStoneMat, 9.6, 3.22, -2.6, 0.22);
  addBox(0.1, 2.2, 4.6, glassMat, 7.9, 1.56, -2.6, false, false);
  for (const gz of [-4.2, -3.1, -2.0, -0.9]) {
    addBox(0.16, 2.25, 0.11, bronzeMat, 7.88, 1.56, gz, true, false);
  }
  // Low North cloister garden wall tying main pavilion to East wing
  addBox(16.0, 1.35, 0.48, concreteMat, 0.4, 0.82, -9.2, true, true);
  addBox(16.2, 0.1, 0.6, travertineMat, 0.4, 1.52, -9.2, true, true);

  // === CAMPANILE CLOCK & NETWORK BEACON TOWER ===
  const towerX = 6.2;
  const towerZ = -2.6;
  addSlab(3.3, 3.3, 0.74, darkMetalMat, towerX, 0.46, towerZ, 0.26, true);
  addBox(2.22, 6.28, 2.22, travertineMat, towerX, 3.92, towerZ, true, true, campus, true);
  for (const dx of [-1.1, 1.1]) {
    for (const dz of [-1.1, 1.1]) {
      addBox(0.13, 6.32, 0.13, bronzeMat, towerX + dx, 3.92, towerZ + dz, true, false);
    }
  }
  addSlab(2.42, 2.42, 1.4, bronzeMat, towerX, 6.9, towerZ, 0.14);
  const frontDial = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.6, 36)), clockMat);
  frontDial.position.set(towerX, 6.9, towerZ + 1.22);
  campus.add(frontDial);
  const sideDial = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.6, 36)), clockMat);
  sideDial.rotation.y = Math.PI / 2;
  sideDial.position.set(towerX + 1.22, 6.9, towerZ);
  campus.add(sideDial);

  addSlab(2.6, 2.6, 0.24, darkMetalMat, towerX, 7.72, towerZ, 0.2);
  for (const dx of [-0.98, 0.98]) {
    for (const dz of [-0.98, 0.98]) {
      addBox(0.17, 1.78, 0.17, bronzeMat, towerX + dx, 8.68, towerZ + dz, true, false);
    }
  }
  const beaconCore = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.64, 1)), beaconCoreMat);
  beaconCore.position.set(towerX, 8.68, towerZ);
  campus.add(beaconCore);
  const beaconRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.95, 1.14, 48)), beaconRingMat);
  beaconRing.rotation.x = -Math.PI / 2;
  beaconRing.position.set(towerX, 8.68, towerZ);
  campus.add(beaconRing);

  addSlab(2.76, 2.76, 0.26, darkMetalMat, towerX, 9.68, towerZ, 0.22);
  const spirePts = [
    new THREE.Vector2(0.0, 2.25),
    new THREE.Vector2(0.06, 1.4),
    new THREE.Vector2(0.14, 0.8),
    new THREE.Vector2(0.55, 0.25),
    new THREE.Vector2(0.96, 0.0),
  ];
  const spire = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(spirePts, 20)), bronzeMat);
  spire.position.set(towerX, 9.8, towerZ);
  spire.castShadow = enableShadows;
  campus.add(spire);

  // === SCENE 05: 3D ATTENDANCE PULSE SCULPTURE ===
  const attendanceGroup = new THREE.Group();
  attendanceGroup.position.set(4.9, 0.36, 3.4);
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
    new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x0d7a55, emissiveIntensity: 0.26, roughness: 0.3 })
  );
  const barLateMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd6b07a, emissive: 0x9e703a, emissiveIntensity: 0.26, roughness: 0.3 })
  );
  const barCount = 28;
  for (let i = 0; i < barCount; i++) {
    const angle = (i / barCount) * Math.PI * 2;
    const isLate = i % 7 === 0 || i === 18;
    const baseH = 0.55 + Math.abs(Math.sin(i * 0.65)) * 1.45;
    const m = new THREE.Mesh(barGeo, isLate ? barLateMat : barPresentMat);
    const radius = 1.45;
    m.position.set(Math.cos(angle) * radius, 0.05, Math.sin(angle) * radius);
    attendanceGroup.add(m);
    attendanceBars.push({ mesh: m, baseH, phase: i * 0.35, isLate });
  }

  // === SCENE 06: 3D SHA-256 HASH-CHAIN LEDGER SCULPTURE ===
  const hashChainGroup = new THREE.Group();
  campus.add(hashChainGroup);
  const hashCoords: [number, number, number][] = [
    [3.8, 3.0, 1.4],
    [5.8, 4.1, 1.1],
    [7.8, 5.2, 0.1],
    [8.2, 6.4, -1.8],
    [7.0, 7.6, -3.2],
  ];
  const hashCurve = new THREE.CatmullRomCurve3(hashCoords.map((p) => new THREE.Vector3(...p)));
  const hashConduitMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd6b07a,
      emissive: 0xd6b07a,
      emissiveIntensity: 0.72,
      roughness: 0.24,
      transparent: true,
      opacity: 0.0,
    })
  );
  const hashTube = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(hashCurve, 48, 0.05, 10, false)), hashConduitMat);
  hashChainGroup.add(hashTube);

  const hashBlocks: THREE.Mesh[] = [];
  const blockGeo = trackGeo(createBeveledSlab(0.86, 0.86, 0.42, 0.12, 0.05));
  for (let i = 0; i < hashCoords.length; i++) {
    const [bx, by, bz] = hashCoords[i]!;
    const bMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: i === 4 ? 0x10b981 : 0x1a3e3c,
        emissive: i === 4 ? 0x10b981 : 0xd6b07a,
        emissiveIntensity: i === 4 ? 0.55 : 0.18,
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

  // === FALLBACK PROCEDURAL TREES (swapped cleanly once Blender GLB finishes loading!) ===
  const treeGroups: THREE.Group[] = [];
  const addFallbackTree = (x: number, z: number, scale = 1) => {
    const g = new THREE.Group();
    g.position.set(x, 0.14, z);
    const trunk = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.1 * scale, 0.17 * scale, 1.68 * scale, 9)),
      trunkMat
    );
    trunk.position.y = 0.84 * scale;
    trunk.castShadow = enableShadows;
    g.add(trunk);

    const canopy1 = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(1.12 * scale, 1)), foliageDarkMat);
    canopy1.scale.set(1.08, 0.68, 1.0);
    canopy1.position.set(0, 1.98 * scale, 0);
    canopy1.castShadow = enableShadows;
    g.add(canopy1);

    const canopy2 = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(0.75 * scale, 1)), foliageLightMat);
    canopy2.scale.set(1.0, 0.72, 1.0);
    canopy2.position.set(0.45 * scale, 2.42 * scale, 0.28 * scale);
    canopy2.castShadow = enableShadows;
    g.add(canopy2);

    fallbackPropsGroup.add(g);
    treeGroups.push(g);
  };
  for (const [tx, tz, sc] of [
    [-9.4, -6.4, 1.22],
    [-5.5, 7.2, 0.96],
    [9.6, 3.2, 1.15],
    [9.4, -6.6, 1.28],
    [-10.8, 6.6, 0.9],
  ] as [number, number, number][]) {
    addFallbackTree(tx, tz, sc);
  }

  // Sculpted boxwood hedges & turned bollards (all on dry plaza)
  addSlab(3.6, 0.9, 0.56, hedgeMat, -4.6, 0.42, 4.1, 0.2);
  addSlab(4.6, 0.82, 0.52, hedgeMat, 4.9, 0.4, 6.1, 0.2);

  const bollardBaseGeo = trackGeo(new THREE.CylinderGeometry(0.085, 0.1, 0.68, 14));
  for (const [bx, bz] of [
    [-3.9, 7.6],
    [1.5, 7.6],
    [-3.9, 4.0],
    [1.5, 4.0],
    [8.2, 4.8],
    [-3.9, 10.0],
    [1.5, 10.0],
  ] as [number, number][]) {
    const body = new THREE.Mesh(bollardBaseGeo, darkMetalMat);
    body.position.set(bx, 0.48, bz);
    body.castShadow = enableShadows;
    campus.add(body);
    const lens = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.072, 0.072, 0.13, 14)), bollardGlowMat);
    lens.position.set(bx, 0.84, bz);
    campus.add(lens);
  }

  // === ASYNCHRONOUS BLENDER 5.3 GLB HERO DETAIL KIT ===
  // Loads fluted portico columns, slatted benches, turned limestone planters, bronze astrolabe rings & branching trees!
  const glbLoader = new GLTFLoader();
  let glbRoot: THREE.Object3D | null = null;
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
      glbRoot = gltf.scene;
      glbRoot.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = enableShadows;
          obj.receiveShadow = enableShadows;
          // Track GLB geometries/materials for clean GPU disposal
          if (obj.geometry) disposables.push(obj.geometry);
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (m) disposables.push(m);
          }
        }
      });
      campus.add(glbRoot);
      // Swap out basic fallback cylinders & trees smoothly
      fallbackPropsGroup.visible = false;
    },
    undefined,
    () => {
      // Keep procedural fallback gracefully if GLB is unavailable
    }
  );

  // === RESTRAINED ATMOSPHERIC DUST / POLLEN MOTES ===
  const moteCount = highQuality ? 110 : 50;
  const motePos = new Float32Array(moteCount * 3);
  const moteScale = new Float32Array(moteCount);
  const motePhase = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 28;
    motePos[i * 3 + 1] = 0.8 + Math.random() * 11;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * 22;
    moteScale[i] = 0.35 + Math.random() * 0.9;
    motePhase[i] = Math.random() * Math.PI * 2;
  }
  const moteGeo = trackGeo(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute('aScale', new THREE.BufferAttribute(moteScale, 1));
  moteGeo.setAttribute('aPhase', new THREE.BufferAttribute(motePhase, 1));
  const motesMat = trackMat(createAtmosphereMotesMaterial(0xffe8c2));
  const motes = new THREE.Points(moteGeo, motesMat);
  scene.add(motes);

  // === INVISIBLE RAYCAST HOTSPOT PROXIES ===
  const interactiveMeshes: THREE.Mesh[] = [];
  const proxyMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));
  const addHotspot = (id: string, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), proxyMat);
    m.position.set(x, y, z);
    m.userData.hotspotId = id;
    campus.add(m);
    interactiveMeshes.push(m);
  };
  addHotspot('portico', 5.4, 3.6, 3.4, -1.2, 1.8, 1.6);
  addHotspot('colonnade', 4.8, 3.2, 8.2, -7.8, 1.6, 1.8);
  addHotspot('atrium', 11.5, 3.2, 6.2, -1.4, 1.6, -2.9);
  addHotspot('pool', 5.4, 2.4, 3.8, 4.9, 1.2, 3.4);
  addHotspot('tower', 3.4, 11.2, 3.4, towerX, 5.6, towerZ);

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
    dispose: () => {
      disposed = true;
      for (const item of disposables) item.dispose();
    },
  };
}
