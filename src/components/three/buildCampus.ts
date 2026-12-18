import * as THREE from 'three';
import { createCampusTextures, type ProceduralTextureSet } from './textures';
import {
  createAtmosphereMotesMaterial,
  createLightShaftMaterial,
  createSkyDomeMaterial,
} from './shaders';

export interface BuiltCampusSet {
  textures: ProceduralTextureSet;
  skyMat: THREE.ShaderMaterial;
  skyMesh: THREE.Mesh;
  motesMat: THREE.ShaderMaterial;
  shaftMaterials: THREE.ShaderMaterial[];
  terrainMat: THREE.MeshStandardMaterial;
  plinthStoneMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  beaconCoreMat: THREE.MeshStandardMaterial;
  beaconRingMat: THREE.MeshBasicMaterial;
  perimeterMat: THREE.MeshBasicMaterial;
  bollardGlowMat: THREE.MeshStandardMaterial;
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
  bevelSize = 0.08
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

export function buildCampusSet(scene: THREE.Scene, enableShadows: boolean): BuiltCampusSet {
  const textures = createCampusTextures();
  const disposables: { dispose: () => void }[] = [textures];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // === SKY DOME ===
  const skyMat = trackMat(createSkyDomeMaterial());
  const skyMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(120, 32, 20)), skyMat);
  scene.add(skyMesh);

  // === PBR MATERIALS ===
  const travertineMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.travertineMap,
      bumpMap: textures.travertineBump,
      bumpScale: 0.032,
      roughnessMap: textures.travertineRough,
      roughness: 0.85,
      metalness: 0.03,
    })
  );
  const plinthStoneMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd5cebf, roughness: 0.88, metalness: 0.02 })
  );
  const paverMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.paverMap,
      bumpMap: textures.paverBump,
      bumpScale: 0.026,
      roughness: 0.86,
      metalness: 0.04,
    })
  );
  const terrazzoMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.terrazzoMap,
      roughness: 0.28,
      metalness: 0.08,
    })
  );
  const bronzeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x9b703d, roughness: 0.34, metalness: 0.8 })
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x13302f, roughness: 0.38, metalness: 0.58 })
  );
  const timberMat = trackMat(
    new THREE.MeshStandardMaterial({ map: textures.timberMap, roughness: 0.68, metalness: 0.04 })
  );
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1d3f42,
      roughness: 0.12,
      metalness: 0.12,
      transparent: true,
      opacity: 0.42,
      reflectivity: 0.9,
      emissive: 0xffd7a0,
      emissiveIntensity: 0.16,
      side: THREE.DoubleSide,
    })
  );
  const poolWaterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0f2a2d,
      roughness: 0.09,
      metalness: 0.72,
      bumpMap: textures.waterBump,
      bumpScale: 0.032,
    })
  );
  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xdad2c0, roughness: 0.95, metalness: 0.0 })
  );
  const hedgeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x335948, roughness: 0.9 }));
  const foliageDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2b5041, roughness: 0.88 }));
  const foliageLightMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4b745f, roughness: 0.86 }));
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c4837, roughness: 0.92 }));
  const clockMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.clockFaceMap,
      roughness: 0.45,
      metalness: 0.1,
      emissive: 0xfff3dc,
      emissiveIntensity: 0.12,
    })
  );
  const beaconCoreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x10b981,
      emissiveIntensity: 1.5,
      roughness: 0.18,
      metalness: 0.12,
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
      opacity: 0.34,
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
  const pendantMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff1d6,
      emissive: 0xffc978,
      emissiveIntensity: 1.35,
      roughness: 0.25,
    })
  );
  const kioskScreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x10b981,
      emissiveIntensity: 1.1,
      roughness: 0.2,
    })
  );
  const wireframeMat = trackMat(
    new THREE.LineBasicMaterial({
      color: 0xd6b07a,
      transparent: true,
      opacity: 0.0,
    })
  );

  // Lights localized inside architecture
  const beaconPointLight = new THREE.PointLight(0x10b981, 2.4, 18);
  beaconPointLight.position.set(6.2, 8.8, -2.6);
  scene.add(beaconPointLight);

  const atriumGlowLight = new THREE.PointLight(0xffcb88, 1.4, 16);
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
      edges.scale.setScalar(1.006);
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
    const geo = trackGeo(createBeveledSlab(w, d, h, radius, 0.06));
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

  // === SURROUNDING PARKLAND TERRAIN (no floating void!) ===
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(180, 180, 48, 48));
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position!;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const dist = Math.hypot(vx, vz + 1);
    // Keep campus site completely flat within radius 19m, roll softly into parkland hills beyond
    if (dist > 19) {
      const hillFactor = Math.min(1, (dist - 19) / 36);
      const y =
        (Math.sin(vx * 0.065) * 2.1 +
          Math.cos(vz * 0.055 + vx * 0.03) * 2.6 +
          Math.sin(dist * 0.09) * 1.1) *
        hillFactor *
        hillFactor +
        hillFactor * 1.8;
      posAttr.setY(i, y - 0.5);
    } else {
      posAttr.setY(i, -0.5);
    }
  }
  terrainGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = enableShadows;
  scene.add(terrain);

  // === STEPPED CAMPUS PLINTH & PERIMETER ===
  addSlab(25.2, 20.2, 0.52, plinthStoneMat, 0, -0.25, -0.5, 0.6);
  addSlab(23.2, 18.2, 0.16, paverMat, 0, 0.06, -0.5, 0.4, true);

  const pW = 22.1;
  const pD = 17.1;
  const pY = 0.15;
  addBox(pW, 0.025, 0.1, perimeterMat, 0, pY, -0.5 + pD / 2, false, false);
  addBox(pW, 0.025, 0.1, perimeterMat, 0, pY, -0.5 - pD / 2, false, false);
  addBox(0.1, 0.025, pD, perimeterMat, -pW / 2, pY, -0.5, false, false);
  addBox(0.1, 0.025, pD, perimeterMat, pW / 2, pY, -0.5, false, false);

  // Stepped stone arrival causeway
  addSlab(4.8, 5.4, 0.14, travertineMat, -1.2, 0.17, 5.6, 0.18);
  addSlab(5.2, 1.8, 0.1, plinthStoneMat, -1.2, 0.11, 8.9, 0.16);
  addSlab(5.6, 1.4, 0.08, plinthStoneMat, -1.2, 0.05, 10.2, 0.14);

  // === BASALT REFLECTING POOL ===
  addSlab(7.2, 4.2, 0.24, darkMetalMat, 2.8, 0.2, 3.4, 0.28);
  const waterMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(6.6, 3.6)), poolWaterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(2.8, 0.33, 3.4);
  campus.add(waterMesh);

  // === MAIN ACADEMIC PAVILION (EXTERIOR + OPEN INTERIOR ATRIUM!) ===
  // Terrazzo lobby floor inside the atrium
  const lobbyFloor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(11.4, 6.2)), terrazzoMat);
  lobbyFloor.rotation.x = -Math.PI / 2;
  lobbyFloor.position.set(-1.4, 0.165, -2.9);
  lobbyFloor.receiveShadow = enableShadows;
  campus.add(lobbyFloor);

  // Structural rear & flank shear walls (solid travertine)
  addBox(12.2, 3.2, 0.78, travertineMat, -1.4, 1.72, -6.1, true, true, campus, true);
  addBox(0.82, 3.2, 6.8, travertineMat, -7.2, 1.72, -2.9, true, true, campus, true);
  addBox(0.82, 3.2, 4.8, travertineMat, 4.3, 1.72, -3.9, true, true, campus, true);

  // Side transparent curtain-wall bays leaving central doorway OPEN for Scene 04 fly-through!
  addBox(3.6, 3.05, 0.08, glassMat, -4.9, 1.66, 0.22, false, false);
  addBox(3.4, 3.05, 0.08, glassMat, 2.4, 1.66, 0.22, false, false);
  // Rhythmic bronze mullions (with open central threshold between x=-3.1 and x=+0.7)
  for (const mx of [-6.5, -5.3, -4.1, -3.1, 0.7, 1.9, 3.1, 4.1]) {
    addBox(0.11, 3.08, 0.18, bronzeMat, mx, 1.66, 0.22, true, false);
  }
  // Entrance lintel beam & bronze transom
  addBox(3.9, 0.16, 0.22, bronzeMat, -1.2, 2.66, 0.22, true, false);

  // === INTERIOR ATRIUM DETAILS (visible when Scene 04 glides inside!) ===
  // Warm oak acoustic wall slats behind reception
  for (let i = 0; i < 16; i++) {
    addBox(0.12, 2.85, 0.18, timberMat, -4.8 + i * 0.48, 1.6, -5.62, false, true);
  }
  // Curved oak & stone reception monolith (solid grounded form — no floating wedge!)
  const deskGroup = new THREE.Group();
  deskGroup.position.set(-1.3, 0.165, -2.9);
  const deskBody = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.18, 1.24, 0.92, 28)),
    timberMat
  );
  deskBody.scale.set(1.32, 1, 0.62);
  deskBody.position.y = 0.46;
  deskBody.castShadow = enableShadows;
  deskBody.receiveShadow = enableShadows;
  deskGroup.add(deskBody);
  const deskBaseTrim = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.22, 1.26, 0.1, 28)),
    bronzeMat
  );
  deskBaseTrim.scale.set(1.32, 1, 0.62);
  deskBaseTrim.position.y = 0.05;
  deskGroup.add(deskBaseTrim);
  const deskTop = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.24, 1.24, 0.09, 28)),
    travertineMat
  );
  deskTop.scale.set(1.34, 1, 0.64);
  deskTop.position.y = 0.96;
  deskTop.castShadow = enableShadows;
  deskGroup.add(deskTop);
  campus.add(deskGroup);

  // Floating cantilevered staircase on left interior ascending toward mezzanine
  for (let s = 0; s < 10; s++) {
    addBox(1.4, 0.1, 0.34, timberMat, -5.2, 0.38 + s * 0.28, -1.6 - s * 0.36, true, true);
  }
  addBox(0.05, 1.0, 3.8, glassMat, -4.45, 2.1, -3.2, false, false);

  // Student Check-In Kiosk Pedestal inside atrium (glowing emerald verified display!)
  addBox(0.42, 1.18, 0.36, darkMetalMat, 0.85, 0.74, -2.1, true, true);
  addBox(0.56, 0.36, 0.05, darkMetalMat, 0.85, 1.38, -2.02, true, false);
  const kioskScreen = addBox(0.48, 0.28, 0.06, kioskScreenMat, 0.85, 1.38, -2.0, false, false);
  kioskScreen.rotation.x = -0.35;

  // Turned LatheGeometry warm pendant luminaires hanging inside atrium
  const shadePoints = [
    new THREE.Vector2(0.02, 0.34),
    new THREE.Vector2(0.08, 0.28),
    new THREE.Vector2(0.24, 0.08),
    new THREE.Vector2(0.32, 0.0),
    new THREE.Vector2(0.26, 0.0),
    new THREE.Vector2(0.05, 0.22),
  ];
  const shadeGeo = trackGeo(new THREE.LatheGeometry(shadePoints, 18));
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

  // Volumetric GLSL sun-shaft cones pouring through atrium skylights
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

  // Floating entrance portico canopy & slender bronze columns
  addSlab(5.2, 3.2, 0.32, darkMetalMat, -1.2, 3.22, 1.55, 0.24, true);
  addSlab(5.32, 3.32, 0.09, bronzeMat, -1.2, 3.38, 1.55, 0.24);
  for (const cx of [-3.4, 1.0]) {
    const col = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 3.1, 16)), bronzeMat);
    col.position.set(cx, 1.65, 2.75);
    col.castShadow = enableShadows;
    campus.add(col);
  }

  // Beveled mid-level structural slab
  addSlab(13.9, 7.9, 0.46, travertineMat, -1.3, 3.44, -2.8, 0.3, true);

  // Upper gallery cantilevered level
  addBox(10.8, 2.45, 5.2, glassMat, -1.8, 4.86, -3.3, false, false);
  addBox(12.2, 2.55, 0.72, travertineMat, -1.8, 4.9, -5.85, true, true, campus, true);
  addBox(2.4, 2.55, 5.9, travertineMat, -7.2, 4.9, -3.3, true, true, campus, true);

  // Instanced vertical cedar brise-soleil louvers (single draw call!)
  const louverGeo = trackGeo(new THREE.BoxGeometry(0.13, 2.42, 0.44));
  const louverCount = 17;
  const louverInst = new THREE.InstancedMesh(louverGeo, timberMat, louverCount);
  louverInst.castShadow = enableShadows;
  louverInst.receiveShadow = enableShadows;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < louverCount; i++) {
    dummy.position.set(-5.7 + i * 0.59, 4.86, -0.45);
    dummy.rotation.set(0, Math.sin(i * 0.25) * 0.14, 0);
    dummy.updateMatrix();
    louverInst.setMatrixAt(i, dummy.matrix);
  }
  louverInst.instanceMatrix.needsUpdate = true;
  campus.add(louverInst);

  // Beveled cantilevered roof cornice + bronze fascia + skylight lantern
  addSlab(15.0, 8.6, 0.52, travertineMat, -1.5, 6.32, -2.9, 0.36, true);
  addSlab(15.1, 8.7, 0.14, darkMetalMat, -1.5, 6.62, -2.9, 0.36);
  addSlab(5.6, 3.0, 0.65, darkMetalMat, -2.0, 6.96, -3.2, 0.22);
  addBox(5.0, 0.45, 2.4, glassMat, -2.0, 6.98, -3.2, false, false);

  // === WEST COLONNADE WING WITH ARCHED OPENINGS ===
  addBox(4.3, 2.65, 7.8, travertineMat, -8.5, 1.44, 1.8, true, true, campus, true);
  addSlab(5.1, 8.4, 0.38, plinthStoneMat, -8.5, 2.94, 1.8, 0.25, true);
  // Rhythmic arched colonnade screen along east face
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
    new THREE.ExtrudeGeometry(archWallShape, { depth: 0.42, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 })
  );
  archGeo.rotateY(Math.PI / 2);
  const archScreen = new THREE.Mesh(archGeo, travertineMat);
  archScreen.position.set(-6.15, 0.14, 1.8);
  archScreen.castShadow = enableShadows;
  archScreen.receiveShadow = enableShadows;
  campus.add(archScreen);

  // === CAMPANILE CLOCK & NETWORK BEACON TOWER ===
  const towerX = 6.2;
  const towerZ = -2.6;
  addSlab(3.2, 3.2, 0.72, darkMetalMat, towerX, 0.46, towerZ, 0.26, true);
  addBox(2.2, 6.25, 2.2, travertineMat, towerX, 3.92, towerZ, true, true, campus, true);
  for (const dx of [-1.09, 1.09]) {
    for (const dz of [-1.09, 1.09]) {
      addBox(0.12, 6.28, 0.12, bronzeMat, towerX + dx, 3.92, towerZ + dz, true, false);
    }
  }
  addSlab(2.38, 2.38, 1.38, bronzeMat, towerX, 6.9, towerZ, 0.14);
  // Dual luminous clock dials
  const frontDial = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.58, 32)), clockMat);
  frontDial.position.set(towerX, 6.9, towerZ + 1.2);
  campus.add(frontDial);
  const sideDial = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.58, 32)), clockMat);
  sideDial.rotation.y = Math.PI / 2;
  sideDial.position.set(towerX + 1.2, 6.9, towerZ);
  campus.add(sideDial);

  addSlab(2.55, 2.55, 0.24, darkMetalMat, towerX, 7.72, towerZ, 0.2);
  for (const dx of [-0.96, 0.96]) {
    for (const dz of [-0.96, 0.96]) {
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

  addSlab(2.72, 2.72, 0.26, darkMetalMat, towerX, 9.68, towerZ, 0.22);
  // Turned LatheGeometry spire finial
  const spirePts = [
    new THREE.Vector2(0.0, 2.2),
    new THREE.Vector2(0.06, 1.4),
    new THREE.Vector2(0.14, 0.8),
    new THREE.Vector2(0.55, 0.25),
    new THREE.Vector2(0.95, 0.0),
  ];
  const spire = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(spirePts, 16)), bronzeMat);
  spire.position.set(towerX, 9.8, towerZ);
  spire.castShadow = enableShadows;
  campus.add(spire);

  // === SCENE 05: 3D ATTENDANCE PULSE SCULPTURE (over reflecting pool) ===
  const attendanceGroup = new THREE.Group();
  attendanceGroup.position.set(2.8, 0.36, 3.4);
  campus.add(attendanceGroup);

  const attendanceRings: THREE.Mesh[] = [];
  for (let r = 0; r < 3; r++) {
    const ring = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(0.7 + r * 0.52, 0.77 + r * 0.52, 48)),
      trackMat(
        new THREE.MeshBasicMaterial({
          color: r === 1 ? 0xd6b07a : 0x10b981,
          transparent: true,
          opacity: 0.42 - r * 0.08,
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
  const barGeo = trackGeo(new THREE.BoxGeometry(0.12, 1, 0.12));
  const barPresentMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x0d7a55, emissiveIntensity: 0.32, roughness: 0.35 })
  );
  const barLateMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd6b07a, emissive: 0x9e703a, emissiveIntensity: 0.32, roughness: 0.35 })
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
      emissiveIntensity: 0.85,
      roughness: 0.25,
      transparent: true,
      opacity: 0.0,
    })
  );
  const hashTube = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(hashCurve, 48, 0.055, 8, false)), hashConduitMat);
  hashChainGroup.add(hashTube);

  const hashBlocks: THREE.Mesh[] = [];
  const blockGeo = trackGeo(createBeveledSlab(0.86, 0.86, 0.42, 0.12, 0.05));
  for (let i = 0; i < hashCoords.length; i++) {
    const [bx, by, bz] = hashCoords[i]!;
    const bMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: i === 4 ? 0x10b981 : 0x1a3e3c,
        emissive: i === 4 ? 0x10b981 : 0xd6b07a,
        emissiveIntensity: i === 4 ? 0.65 : 0.22,
        roughness: 0.18,
        metalness: 0.35,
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
    trackGeo(new THREE.SphereGeometry(0.14, 14, 14)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0x3ac492, transparent: true, opacity: 0 }))
  );
  hashChainGroup.add(hashPacket);

  // === TREES, HEDGES, BENCHES & TURNED BOLLARDS ===
  const treeGroups: THREE.Group[] = [];
  const addTree = (x: number, z: number, scale = 1) => {
    const g = new THREE.Group();
    g.position.set(x, 0.14, z);
    const trunk = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.1 * scale, 0.17 * scale, 1.68 * scale, 9)),
      trunkMat
    );
    trunk.position.y = 0.84 * scale;
    trunk.castShadow = enableShadows;
    g.add(trunk);

    const canopy1 = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(1.15 * scale, 1)), foliageDarkMat);
    canopy1.scale.set(1.08, 0.7, 1.0);
    canopy1.position.set(0, 1.98 * scale, 0);
    canopy1.castShadow = enableShadows;
    g.add(canopy1);

    const canopy2 = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(0.76 * scale, 1)), foliageLightMat);
    canopy2.scale.set(1.0, 0.72, 1.0);
    canopy2.position.set(0.48 * scale, 2.42 * scale, 0.28 * scale);
    canopy2.castShadow = enableShadows;
    g.add(canopy2);

    campus.add(g);
    treeGroups.push(g);
  };
  addTree(-9.0, -6.2, 1.18);
  addTree(-5.2, 6.8, 0.96);
  addTree(9.2, 3.0, 1.12);
  addTree(9.0, -6.4, 1.24);
  addTree(-10.4, 6.4, 0.88);
  addTree(14.5, -10.0, 1.45);
  addTree(-15.5, -8.5, 1.35);

  addSlab(3.6, 0.9, 0.56, hedgeMat, -4.6, 0.42, 4.1, 0.2);
  addSlab(5.0, 0.82, 0.52, hedgeMat, 2.8, 0.4, 6.4, 0.2);

  // Turned architectural bollards flanking arrival causeway
  const bollardBaseGeo = trackGeo(new THREE.CylinderGeometry(0.085, 0.1, 0.68, 12));
  for (const [bx, bz] of [
    [-3.9, 7.6],
    [1.5, 7.6],
    [-3.9, 4.0],
    [1.5, 4.0],
    [7.2, 4.8],
  ] as [number, number][]) {
    const body = new THREE.Mesh(bollardBaseGeo, darkMetalMat);
    body.position.set(bx, 0.48, bz);
    body.castShadow = enableShadows;
    campus.add(body);
    const lens = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.072, 0.072, 0.13, 12)), bollardGlowMat);
    lens.position.set(bx, 0.84, bz);
    campus.add(lens);
  }

  // === ATMOSPHERIC BOKEH DUST / POLLEN MOTES ===
  const moteCount = 140;
  const motePos = new Float32Array(moteCount * 3);
  const moteScale = new Float32Array(moteCount);
  const motePhase = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 28;
    motePos[i * 3 + 1] = 0.8 + Math.random() * 11;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * 22;
    moteScale[i] = 0.4 + Math.random() * 1.1;
    motePhase[i] = Math.random() * Math.PI * 2;
  }
  const moteGeo = trackGeo(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute('aScale', new THREE.BufferAttribute(moteScale, 1));
  moteGeo.setAttribute('aPhase', new THREE.BufferAttribute(motePhase, 1));
  const motesMat = trackMat(createAtmosphereMotesMaterial(0xffe8c2));
  const motes = new THREE.Points(moteGeo, motesMat);
  scene.add(motes);

  // === INVISIBLE RAYCAST HOTSPOT PROXIES (for interactive hover/click focus) ===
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
  addHotspot('pool', 7.2, 2.4, 4.2, 2.8, 1.2, 3.4);
  addHotspot('tower', 3.4, 11.2, 3.4, towerX, 5.6, towerZ);

  return {
    textures,
    skyMat,
    skyMesh,
    motesMat,
    shaftMaterials,
    terrainMat,
    plinthStoneMat,
    glassMat,
    beaconCoreMat,
    beaconRingMat,
    perimeterMat,
    bollardGlowMat,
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
      for (const item of disposables) item.dispose();
    },
  };
}
