import * as THREE from 'three';

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Synthesizes a smooth tangent-space Normal Map (DataTexture / CanvasTexture) from a grayscale height canvas.
 * Ensures proper bevel highlights & mortar-joint shadow depth under grazing sunlight.
 */
function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength = 2.0,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  const [outCanvas, outCtx] = makeCanvas(w, h);
  const outImg = outCtx.createImageData(w, h);
  const out = outImg.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return (srcData[(wy * w + wx) * 4] ?? 128) / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const nx = -dx;
      const ny = dy;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      const idx = (y * w + x) * 4;
      out[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);

  const tex = new THREE.CanvasTexture(outCanvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  // Normal maps are linear data, NEVER sRGB
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export interface ProceduralTextureSet {
  travertineMap: THREE.CanvasTexture;
  travertineNormal: THREE.CanvasTexture;
  travertineRough: THREE.CanvasTexture;
  concreteMap: THREE.CanvasTexture;
  concreteNormal: THREE.CanvasTexture;
  paverMap: THREE.CanvasTexture;
  paverNormal: THREE.CanvasTexture;
  paverRough: THREE.CanvasTexture;
  timberMap: THREE.CanvasTexture;
  timberNormal: THREE.CanvasTexture;
  terrazzoMap: THREE.CanvasTexture;
  terrazzoRough: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
  clockFaceMap: THREE.CanvasTexture;
  signagePlaqueMap: THREE.CanvasTexture;
  asphaltMap: THREE.CanvasTexture;
  asphaltNormal: THREE.CanvasTexture;
  dispose: () => void;
}

export function createCampusTextures(highRes = true): ProceduralTextureSet {
  const rand = mulberry32(4217);
  const sz = highRes ? 1024 : 512;
  const aniso = highRes ? 8 : 4;

  // === 1. Honed Roman Travertine Ashlar Masonry (Albedo + Normal + Roughness) ===
  const [trC, trCtx] = makeCanvas(sz, sz);
  const [trHC, trHCtx] = makeCanvas(sz, sz);
  const [trRC, trRCtx] = makeCanvas(sz, sz);
  trCtx.fillStyle = '#E8E0D1';
  trCtx.fillRect(0, 0, sz, sz);
  trHCtx.fillStyle = '#888888';
  trHCtx.fillRect(0, 0, sz, sz);
  trRCtx.fillStyle = '#C8C8C8';
  trRCtx.fillRect(0, 0, sz, sz);

  const rows = 8;
  const cols = 4;
  const rowH = sz / rows;
  const colW = sz / cols;
  const joint = highRes ? 3 : 2;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : colW * 0.5;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      const y = r * rowH;
      const shade = Math.floor((rand() - 0.5) * 18);
      const warm = Math.floor((rand() - 0.5) * 6);
      trCtx.fillStyle = `rgb(${233 + shade + warm},${225 + shade},${210 + shade - warm})`;
      trCtx.fillRect(x + joint, y + joint, colW - joint * 2, rowH - joint * 2);

      // Height variation per block for realistic raking sunlight
      const hv = 192 + Math.floor((rand() - 0.5) * 28);
      trHCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      trHCtx.fillRect(x + joint, y + joint, colW - joint * 2, rowH - joint * 2);

      const rv = 178 + Math.floor((rand() - 0.5) * 38);
      trRCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      trRCtx.fillRect(x + joint, y + joint, colW - joint * 2, rowH - joint * 2);

      // Subtle horizontal Roman travertine sedimentary veins
      for (let v = 0; v < 9; v++) {
        const vy = y + joint + rand() * (rowH - joint * 2);
        const vh = 1 + rand() * (highRes ? 3.5 : 2);
        trCtx.fillStyle = `rgba(164, 150, 128, ${0.06 + rand() * 0.11})`;
        trCtx.fillRect(x + joint, vy, colW - joint * 2, vh);
        trHCtx.fillStyle = `rgba(145, 145, 145, ${0.08 + rand() * 0.12})`;
        trHCtx.fillRect(x + joint, vy, colW - joint * 2, vh * 0.7);
      }

      // Crisp recessed mortar joints
      trCtx.fillStyle = 'rgba(128, 118, 102, 0.48)';
      trCtx.fillRect(x, y, colW, joint);
      trCtx.fillRect(x, y, joint, rowH);
      trHCtx.fillStyle = '#383838';
      trHCtx.fillRect(x, y, colW, joint);
      trHCtx.fillRect(x, y, joint, rowH);
      trRCtx.fillStyle = '#F0F0F0';
      trRCtx.fillRect(x, y, colW, joint);
      trRCtx.fillRect(x, y, joint, rowH);
    }
  }
  // Fine limestone mineral pitting
  for (let i = 0; i < (highRes ? 4200 : 1400); i++) {
    const px = rand() * sz;
    const py = rand() * sz;
    trCtx.fillStyle = rand() > 0.55 ? 'rgba(255,252,245,0.18)' : 'rgba(110,98,84,0.10)';
    trCtx.fillRect(px, py, highRes ? 2 : 1.5, 1.5);
  }

  const travertineMap = new THREE.CanvasTexture(trC);
  travertineMap.wrapS = travertineMap.wrapT = THREE.RepeatWrapping;
  travertineMap.repeat.set(1, 1);
  travertineMap.colorSpace = THREE.SRGBColorSpace;
  travertineMap.anisotropy = aniso;

  const travertineNormal = heightCanvasToNormalTexture(trHC, 2.2, 1, 1);
  const travertineRough = new THREE.CanvasTexture(trRC);
  travertineRough.wrapS = travertineRough.wrapT = THREE.RepeatWrapping;
  travertineRough.repeat.set(1, 1);
  travertineRough.colorSpace = THREE.NoColorSpace;
  travertineRough.anisotropy = aniso;

  // === 2. Architectural Board-Formed Concrete (Plinths & Shear Cores) ===
  const [cnC, cnCtx] = makeCanvas(512, 512);
  const [cnHC, cnHCtx] = makeCanvas(512, 512);
  cnCtx.fillStyle = '#BFC0BA';
  cnCtx.fillRect(0, 0, 512, 512);
  cnHCtx.fillStyle = '#8C8C8C';
  cnHCtx.fillRect(0, 0, 512, 512);
  for (let b = 0; b < 16; b++) {
    const by = b * 32;
    const shade = Math.floor((rand() - 0.5) * 18);
    cnCtx.fillStyle = `rgb(${188 + shade},${187 + shade},${179 + shade})`;
    cnCtx.fillRect(0, by + 1, 512, 30);
    cnCtx.fillStyle = 'rgba(92,90,84,0.3)';
    cnCtx.fillRect(0, by, 512, 1.5);
    const hv = 165 + shade;
    cnHCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    cnHCtx.fillRect(0, by + 1, 512, 30);
    cnHCtx.fillStyle = '#4A4A4A';
    cnHCtx.fillRect(0, by, 512, 1.5);
    // Form tie holes
    for (const tx of [64, 256, 448]) {
      cnCtx.fillStyle = 'rgba(72,70,66,0.52)';
      cnCtx.beginPath();
      cnCtx.arc(tx, by + 16, 3.2, 0, Math.PI * 2);
      cnCtx.fill();
      cnHCtx.fillStyle = '#2A2A2A';
      cnHCtx.beginPath();
      cnHCtx.arc(tx, by + 16, 3.5, 0, Math.PI * 2);
      cnHCtx.fill();
    }
  }
  const concreteMap = new THREE.CanvasTexture(cnC);
  concreteMap.wrapS = concreteMap.wrapT = THREE.RepeatWrapping;
  concreteMap.repeat.set(1, 1);
  concreteMap.colorSpace = THREE.SRGBColorSpace;
  concreteMap.anisotropy = aniso;
  const concreteNormal = heightCanvasToNormalTexture(cnHC, 1.8, 1, 1);

  // === 3. Courtyard Ashlar Basalt & Limestone Pavers (Albedo + Normal + Roughness) ===
  const [pvC, pvCtx] = makeCanvas(sz, sz);
  const [pvHC, pvHCtx] = makeCanvas(sz, sz);
  const [pvRC, pvRCtx] = makeCanvas(sz, sz);
  pvCtx.fillStyle = '#BEB7A7';
  pvCtx.fillRect(0, 0, sz, sz);
  pvHCtx.fillStyle = '#444444';
  pvHCtx.fillRect(0, 0, sz, sz);
  pvRCtx.fillStyle = '#EAEAEA';
  pvRCtx.fillRect(0, 0, sz, sz);

  const pGrid = 8;
  const pSize = sz / pGrid;
  const pGap = highRes ? 4 : 2;
  for (let r = 0; r < pGrid; r++) {
    const off = r % 2 === 0 ? 0 : pSize * 0.5;
    for (let c = -1; c <= pGrid; c++) {
      const px = c * pSize + off;
      const py = r * pSize;
      const shade = Math.floor((rand() - 0.5) * 24);
      pvCtx.fillStyle = `rgb(${210 + shade},${204 + shade},${191 + shade})`;
      pvCtx.fillRect(px + pGap, py + pGap, pSize - pGap * 2, pSize - pGap * 2);

      // Micro-wear & natural sheen variation
      const rv = 155 + Math.floor(rand() * 75);
      pvRCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      pvRCtx.fillRect(px + pGap, py + pGap, pSize - pGap * 2, pSize - pGap * 2);

      const hv = 205 + Math.floor((rand() - 0.5) * 30);
      pvHCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      pvHCtx.fillRect(px + pGap, py + pGap, pSize - pGap * 2, pSize - pGap * 2);
    }
  }
  const paverMap = new THREE.CanvasTexture(pvC);
  paverMap.wrapS = paverMap.wrapT = THREE.RepeatWrapping;
  paverMap.repeat.set(1, 1);
  paverMap.colorSpace = THREE.SRGBColorSpace;
  paverMap.anisotropy = aniso;
  const paverNormal = heightCanvasToNormalTexture(pvHC, 2.0, 1, 1);
  const paverRough = new THREE.CanvasTexture(pvRC);
  paverRough.wrapS = paverRough.wrapT = THREE.RepeatWrapping;
  paverRough.repeat.set(1, 1);
  paverRough.colorSpace = THREE.NoColorSpace;

  // === 4. Quarter-Sawn Warm Cedar / Oak Timber (Albedo + Normal) ===
  const [tmC, tmCtx] = makeCanvas(512, 512);
  const [tmHC, tmHCtx] = makeCanvas(512, 512);
  tmCtx.fillStyle = '#8A5F38';
  tmCtx.fillRect(0, 0, 512, 512);
  tmHCtx.fillStyle = '#808080';
  tmHCtx.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 2) {
    const ring = Math.sin(x * 0.14) * 14 + Math.cos(x * 0.047) * 9 + (rand() - 0.5) * 14;
    tmCtx.fillStyle = `rgba(${114 + ring}, ${74 + ring * 0.72}, ${42 + ring * 0.5}, 0.65)`;
    tmCtx.fillRect(x, 0, 2, 512);
    const hv = Math.max(0, Math.min(255, Math.round(128 + ring * 1.4)));
    tmHCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    tmHCtx.fillRect(x, 0, 2, 512);
  }
  const timberMap = new THREE.CanvasTexture(tmC);
  timberMap.wrapS = timberMap.wrapT = THREE.RepeatWrapping;
  timberMap.colorSpace = THREE.SRGBColorSpace;
  timberMap.anisotropy = aniso;
  const timberNormal = heightCanvasToNormalTexture(tmHC, 1.4, 1, 1);

  // === 5. Honed Venetian Terrazzo Floor w/ Brass Inlay Strips ===
  const [tzC, tzCtx] = makeCanvas(sz, sz);
  const [tzRC, tzRCtx] = makeCanvas(sz, sz);
  tzCtx.fillStyle = '#EAE3D6';
  tzCtx.fillRect(0, 0, sz, sz);
  tzRCtx.fillStyle = '#585858'; // Honed glossy base
  tzRCtx.fillRect(0, 0, sz, sz);
  const chipPalette = ['#C8BCA6', '#8F8270', '#163635', '#A87943', '#D9D2C4', '#5A5044'];
  const chipCount = highRes ? 2200 : 900;
  for (let i = 0; i < chipCount; i++) {
    const color = chipPalette[Math.floor(rand() * chipPalette.length)]!;
    tzCtx.fillStyle = color;
    const cx = rand() * sz;
    const cy = rand() * sz;
    const r = (highRes ? 2.4 : 1.4) + rand() * (highRes ? 6.5 : 4.2);
    tzCtx.beginPath();
    tzCtx.moveTo(cx, cy);
    tzCtx.lineTo(cx + r, cy + rand() * r);
    tzCtx.lineTo(cx + rand() * r * 0.5, cy + r * 1.15);
    tzCtx.closePath();
    tzCtx.fill();

    // Slightly glossier quartz/marble chips
    tzRCtx.fillStyle = rand() > 0.5 ? '#3E3E3E' : '#6A6A6A';
    tzRCtx.fillRect(cx, cy, r * 0.6, r * 0.6);
  }
  // Precision brass divider grid
  tzCtx.strokeStyle = 'rgba(158, 112, 58, 0.72)';
  tzCtx.lineWidth = highRes ? 4 : 2;
  tzCtx.strokeRect(2, 2, sz - 4, sz - 4);
  tzCtx.beginPath();
  tzCtx.moveTo(sz / 2, 0);
  tzCtx.lineTo(sz / 2, sz);
  tzCtx.moveTo(0, sz / 2);
  tzCtx.lineTo(sz, sz / 2);
  tzCtx.stroke();
  const terrazzoMap = new THREE.CanvasTexture(tzC);
  terrazzoMap.wrapS = terrazzoMap.wrapT = THREE.RepeatWrapping;
  terrazzoMap.repeat.set(1, 1);
  terrazzoMap.colorSpace = THREE.SRGBColorSpace;
  terrazzoMap.anisotropy = aniso;
  const terrazzoRough = new THREE.CanvasTexture(tzRC);
  terrazzoRough.wrapS = terrazzoRough.wrapT = THREE.RepeatWrapping;
  terrazzoRough.repeat.set(1, 1);
  terrazzoRough.colorSpace = THREE.NoColorSpace;

  // === 6. Smooth Dual-Wave Reflecting Pool Normal Map ===
  const [wtHC, wtHCtx] = makeCanvas(512, 512);
  const img = wtHCtx.createImageData(512, 512);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const u = (x / 512) * Math.PI * 2;
      const v = (y / 512) * Math.PI * 2;
      const h =
        Math.sin(u * 4 + v * 2) * 0.34 +
        Math.cos(v * 5 - u * 3) * 0.28 +
        Math.sin((u + v) * 7) * 0.16 +
        Math.cos((u * 2 - v * 6)) * 0.12;
      const val = Math.max(0, Math.min(255, Math.round(128 + h * 85)));
      const idx = (y * 512 + x) * 4;
      img.data[idx] = val;
      img.data[idx + 1] = val;
      img.data[idx + 2] = val;
      img.data[idx + 3] = 255;
    }
  }
  wtHCtx.putImageData(img, 0, 0);
  const waterNormal = heightCanvasToNormalTexture(wtHC, 0.85, 3, 2);

  // === 7. High-Resolution Campanile Brass & Enamel Clock Face ===
  const [ckC, ckCtx] = makeCanvas(512, 512);
  ckCtx.fillStyle = '#F5F0E6';
  ckCtx.beginPath();
  ckCtx.arc(256, 256, 248, 0, Math.PI * 2);
  ckCtx.fill();
  ckCtx.strokeStyle = '#9E703A';
  ckCtx.lineWidth = 18;
  ckCtx.stroke();
  ckCtx.strokeStyle = '#D6B07A';
  ckCtx.lineWidth = 4;
  ckCtx.beginPath();
  ckCtx.arc(256, 256, 224, 0, Math.PI * 2);
  ckCtx.stroke();
  // 60 minute ticks
  for (let i = 0; i < 60; i++) {
    const angle = (i / 60) * Math.PI * 2;
    const isHour = i % 5 === 0;
    const isQuarter = i % 15 === 0;
    const inner = isQuarter ? 168 : isHour ? 184 : 204;
    ckCtx.beginPath();
    ckCtx.moveTo(256 + Math.cos(angle) * inner, 256 + Math.sin(angle) * inner);
    ckCtx.lineTo(256 + Math.cos(angle) * 218, 256 + Math.sin(angle) * 218);
    ckCtx.strokeStyle = isQuarter ? '#133433' : isHour ? '#2B3A38' : '#8A8072';
    ckCtx.lineWidth = isQuarter ? 12 : isHour ? 7 : 2.5;
    ckCtx.stroke();
  }
  // Refined hands (set to 08:15 morning rush!)
  ckCtx.strokeStyle = '#133433';
  ckCtx.lineCap = 'round';
  ckCtx.lineWidth = 14;
  ckCtx.beginPath();
  ckCtx.moveTo(256, 256);
  ckCtx.lineTo(256 - 92, 256 - 48);
  ckCtx.stroke();
  ckCtx.lineWidth = 9;
  ckCtx.beginPath();
  ckCtx.moveTo(256, 256);
  ckCtx.lineTo(256 + 148, 256);
  ckCtx.stroke();
  ckCtx.fillStyle = '#9E703A';
  ckCtx.beginPath();
  ckCtx.arc(256, 256, 18, 0, Math.PI * 2);
  ckCtx.fill();
  const clockFaceMap = new THREE.CanvasTexture(ckC);
  clockFaceMap.colorSpace = THREE.SRGBColorSpace;
  clockFaceMap.anisotropy = aniso;

  // === 8. Campus Monument Signage Plaque (crisp architectural serif lettering) ===
  const [sgC, sgCtx] = makeCanvas(1024, 448);
  sgCtx.fillStyle = '#122626';
  sgCtx.fillRect(0, 0, 1024, 448);
  sgCtx.strokeStyle = '#C9A26B';
  sgCtx.lineWidth = 8;
  sgCtx.strokeRect(22, 22, 980, 404);
  sgCtx.strokeStyle = 'rgba(201,162,107,0.35)';
  sgCtx.lineWidth = 2;
  sgCtx.strokeRect(36, 36, 952, 376);
  sgCtx.fillStyle = '#D6B07A';
  sgCtx.font = '600 26px "IBM Plex Mono", ui-monospace, monospace';
  sgCtx.textAlign = 'center';
  sgCtx.fillText('CAMPUSPULSE · MAIN QUADRANGLE', 512, 132);
  sgCtx.fillStyle = '#F5F0E6';
  sgCtx.font = '500 58px Georgia, serif';
  sgCtx.fillText('Oakridge Academy', 512, 232);
  sgCtx.fillStyle = '#BFC9C8';
  sgCtx.font = '400 24px ui-sans-serif, system-ui, sans-serif';
  sgCtx.fillText('ACADEMIC PAVILION  ·  RECEPTION  ·  ADMINISTRATION', 512, 326);
  const signagePlaqueMap = new THREE.CanvasTexture(sgC);
  signagePlaqueMap.colorSpace = THREE.SRGBColorSpace;
  signagePlaqueMap.anisotropy = aniso;

  // === 9. Honed Architectural Asphalt & Parking Court Lines ===
  const [asC, asCtx] = makeCanvas(512, 512);
  const [asHC, asHCtx] = makeCanvas(512, 512);
  asCtx.fillStyle = '#383E42';
  asCtx.fillRect(0, 0, 512, 512);
  asHCtx.fillStyle = '#808080';
  asHCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6500; i++) {
    const px = rand() * 512;
    const py = rand() * 512;
    const v = 42 + Math.floor(rand() * 34);
    asCtx.fillStyle = `rgb(${v},${v + 3},${v + 6})`;
    asCtx.fillRect(px, py, 2, 2);
    const hv = 100 + Math.floor(rand() * 58);
    asHCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    asHCtx.fillRect(px, py, 2, 2);
  }
  const asphaltMap = new THREE.CanvasTexture(asC);
  asphaltMap.wrapS = asphaltMap.wrapT = THREE.RepeatWrapping;
  asphaltMap.repeat.set(1, 1);
  asphaltMap.colorSpace = THREE.SRGBColorSpace;
  asphaltMap.anisotropy = aniso;
  const asphaltNormal = heightCanvasToNormalTexture(asHC, 1.35, 1, 1);

  return {
    travertineMap,
    travertineNormal,
    travertineRough,
    concreteMap,
    concreteNormal,
    paverMap,
    paverNormal,
    paverRough,
    timberMap,
    timberNormal,
    terrazzoMap,
    terrazzoRough,
    waterNormal,
    clockFaceMap,
    signagePlaqueMap,
    asphaltMap,
    asphaltNormal,
    dispose: () => {
      travertineMap.dispose();
      travertineNormal.dispose();
      travertineRough.dispose();
      concreteMap.dispose();
      concreteNormal.dispose();
      paverMap.dispose();
      paverNormal.dispose();
      paverRough.dispose();
      timberMap.dispose();
      timberNormal.dispose();
      terrazzoMap.dispose();
      terrazzoRough.dispose();
      waterNormal.dispose();
      clockFaceMap.dispose();
      signagePlaqueMap.dispose();
      asphaltMap.dispose();
      asphaltNormal.dispose();
    },
  };
}
