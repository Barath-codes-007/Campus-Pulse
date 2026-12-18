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

export interface ProceduralTextureSet {
  travertineMap: THREE.CanvasTexture;
  travertineBump: THREE.CanvasTexture;
  travertineRough: THREE.CanvasTexture;
  paverMap: THREE.CanvasTexture;
  paverBump: THREE.CanvasTexture;
  timberMap: THREE.CanvasTexture;
  terrazzoMap: THREE.CanvasTexture;
  waterBump: THREE.CanvasTexture;
  clockFaceMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createCampusTextures(): ProceduralTextureSet {
  const rand = mulberry32(4217);

  // 1. Honed Travertine Limestone (albedo + bump + roughness)
  const [trC, trCtx] = makeCanvas(512, 512);
  const [trBC, trBCtx] = makeCanvas(512, 512);
  const [trRC, trRCtx] = makeCanvas(512, 512);
  trCtx.fillStyle = '#EAE3D5';
  trCtx.fillRect(0, 0, 512, 512);
  trBCtx.fillStyle = '#C8C8C8';
  trBCtx.fillRect(0, 0, 512, 512);
  trRCtx.fillStyle = '#CECECE';
  trRCtx.fillRect(0, 0, 512, 512);

  const rows = 8;
  const rowH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : 64;
    const cols = 4;
    const colW = 512 / cols;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      const y = r * rowH;
      const shade = Math.floor((rand() - 0.5) * 16);
      trCtx.fillStyle = `rgb(${235 + shade},${228 + shade},${214 + shade})`;
      trCtx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);

      const roughV = 190 + Math.floor((rand() - 0.5) * 35);
      trRCtx.fillStyle = `rgb(${roughV},${roughV},${roughV})`;
      trRCtx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);

      for (let v = 0; v < 6; v++) {
        trCtx.fillStyle = `rgba(176, 164, 144, ${0.06 + rand() * 0.09})`;
        trCtx.fillRect(x + 2, y + rand() * rowH, colW - 4, 1 + rand() * 2.5);
      }

      trCtx.fillStyle = 'rgba(138, 128, 112, 0.36)';
      trCtx.fillRect(x, y, colW, 2);
      trCtx.fillRect(x, y, 2, rowH);

      trBCtx.fillStyle = `rgb(${208 + shade},${208 + shade},${208 + shade})`;
      trBCtx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
      trBCtx.fillStyle = '#565656';
      trBCtx.fillRect(x, y, colW, 2);
      trBCtx.fillRect(x, y, 2, rowH);

      trRCtx.fillStyle = '#EAEAEA';
      trRCtx.fillRect(x, y, colW, 2);
      trRCtx.fillRect(x, y, 2, rowH);
    }
  }
  for (let i = 0; i < 1600; i++) {
    const px = rand() * 512;
    const py = rand() * 512;
    trCtx.fillStyle = rand() > 0.5 ? 'rgba(255,252,244,0.16)' : 'rgba(118,108,94,0.08)';
    trCtx.fillRect(px, py, 1.5, 1.5);
  }

  const travertineMap = new THREE.CanvasTexture(trC);
  travertineMap.wrapS = travertineMap.wrapT = THREE.RepeatWrapping;
  travertineMap.repeat.set(2, 1);
  travertineMap.colorSpace = THREE.SRGBColorSpace;
  travertineMap.anisotropy = 4;

  const travertineBump = new THREE.CanvasTexture(trBC);
  travertineBump.wrapS = travertineBump.wrapT = THREE.RepeatWrapping;
  travertineBump.repeat.set(2, 1);

  const travertineRough = new THREE.CanvasTexture(trRC);
  travertineRough.wrapS = travertineRough.wrapT = THREE.RepeatWrapping;
  travertineRough.repeat.set(2, 1);

  // 2. Courtyard Pavers
  const [pvC, pvCtx] = makeCanvas(512, 512);
  const [pvBC, pvBCtx] = makeCanvas(512, 512);
  pvCtx.fillStyle = '#C6BFAF';
  pvCtx.fillRect(0, 0, 512, 512);
  pvBCtx.fillStyle = '#707070';
  pvBCtx.fillRect(0, 0, 512, 512);

  const pGrid = 8;
  const pSize = 512 / pGrid;
  for (let r = 0; r < pGrid; r++) {
    for (let c = 0; c < pGrid; c++) {
      const shade = Math.floor((rand() - 0.5) * 22);
      pvCtx.fillStyle = `rgb(${215 + shade},${209 + shade},${196 + shade})`;
      pvCtx.fillRect(c * pSize + 2, r * pSize + 2, pSize - 4, pSize - 4);
      pvBCtx.fillStyle = `rgb(${212 + Math.floor(shade * 0.6)},${212 + Math.floor(shade * 0.6)},${212 + Math.floor(shade * 0.6)})`;
      pvBCtx.fillRect(c * pSize + 2, r * pSize + 2, pSize - 4, pSize - 4);
    }
  }
  const paverMap = new THREE.CanvasTexture(pvC);
  paverMap.wrapS = paverMap.wrapT = THREE.RepeatWrapping;
  paverMap.repeat.set(8, 7);
  paverMap.colorSpace = THREE.SRGBColorSpace;
  paverMap.anisotropy = 4;

  const paverBump = new THREE.CanvasTexture(pvBC);
  paverBump.wrapS = paverBump.wrapT = THREE.RepeatWrapping;
  paverBump.repeat.set(8, 7);

  // 3. Architectural Oak / Cedar Timber
  const [tmC, tmCtx] = makeCanvas(256, 256);
  tmCtx.fillStyle = '#8C623D';
  tmCtx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 2) {
    const tone = Math.sin(x * 0.16) * 12 + (rand() - 0.5) * 16;
    tmCtx.fillStyle = `rgba(${108 + tone}, ${72 + tone * 0.7}, ${42 + tone * 0.5}, 0.58)`;
    tmCtx.fillRect(x, 0, 2, 256);
  }
  const timberMap = new THREE.CanvasTexture(tmC);
  timberMap.wrapS = timberMap.wrapT = THREE.RepeatWrapping;
  timberMap.colorSpace = THREE.SRGBColorSpace;

  // 4. Atrium Honed Terrazzo Floor
  const [tzC, tzCtx] = makeCanvas(512, 512);
  tzCtx.fillStyle = '#EDE7DB';
  tzCtx.fillRect(0, 0, 512, 512);
  const chipPalette = ['#C8BCA6', '#8F8270', '#163635', '#A87943', '#D9D2C4'];
  for (let i = 0; i < 950; i++) {
    tzCtx.fillStyle = chipPalette[Math.floor(rand() * chipPalette.length)]!;
    const cx = rand() * 512;
    const cy = rand() * 512;
    const r = 1.4 + rand() * 4.2;
    tzCtx.beginPath();
    tzCtx.moveTo(cx, cy);
    tzCtx.lineTo(cx + r, cy + rand() * r);
    tzCtx.lineTo(cx + rand() * r * 0.5, cy + r * 1.1);
    tzCtx.closePath();
    tzCtx.fill();
  }
  // Brass divider inlay lines
  tzCtx.strokeStyle = 'rgba(158, 112, 58, 0.55)';
  tzCtx.lineWidth = 2;
  tzCtx.strokeRect(1, 1, 510, 510);
  tzCtx.beginPath();
  tzCtx.moveTo(256, 0);
  tzCtx.lineTo(256, 512);
  tzCtx.moveTo(0, 256);
  tzCtx.lineTo(512, 256);
  tzCtx.stroke();
  const terrazzoMap = new THREE.CanvasTexture(tzC);
  terrazzoMap.wrapS = terrazzoMap.wrapT = THREE.RepeatWrapping;
  terrazzoMap.repeat.set(3, 2);
  terrazzoMap.colorSpace = THREE.SRGBColorSpace;

  // 5. Water Ripple Bump Map
  const [wtC, wtCtx] = makeCanvas(256, 256);
  wtCtx.fillStyle = '#808080';
  wtCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    for (let x = 0; x < 256; x += 4) {
      const wave =
        Math.sin((x / 256) * Math.PI * 6) * 30 +
        Math.cos((y / 256) * Math.PI * 8 + x * 0.045) * 24;
      const v = Math.max(0, Math.min(255, Math.round(128 + wave)));
      wtCtx.fillStyle = `rgb(${v},${v},${v})`;
      wtCtx.fillRect(x, y, 4, 2);
    }
  }
  const waterBump = new THREE.CanvasTexture(wtC);
  waterBump.wrapS = waterBump.wrapT = THREE.RepeatWrapping;
  waterBump.repeat.set(3, 2);

  // 6. Campanile Clock Face
  const [ckC, ckCtx] = makeCanvas(256, 256);
  ckCtx.fillStyle = '#F4F0E8';
  ckCtx.beginPath();
  ckCtx.arc(128, 128, 124, 0, Math.PI * 2);
  ckCtx.fill();
  ckCtx.strokeStyle = '#9E703A';
  ckCtx.lineWidth = 10;
  ckCtx.stroke();
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    const inner = i % 3 === 0 ? 82 : 96;
    ckCtx.beginPath();
    ckCtx.moveTo(128 + Math.cos(angle) * inner, 128 + Math.sin(angle) * inner);
    ckCtx.lineTo(128 + Math.cos(angle) * 110, 128 + Math.sin(angle) * 110);
    ckCtx.strokeStyle = i % 3 === 0 ? '#133433' : '#6A6256';
    ckCtx.lineWidth = i % 3 === 0 ? 7 : 3.5;
    ckCtx.stroke();
  }
  ckCtx.strokeStyle = '#133433';
  ckCtx.lineCap = 'round';
  ckCtx.lineWidth = 8;
  ckCtx.beginPath();
  ckCtx.moveTo(128, 128);
  ckCtx.lineTo(128 - 44, 128 - 22);
  ckCtx.stroke();
  ckCtx.lineWidth = 5;
  ckCtx.beginPath();
  ckCtx.moveTo(128, 128);
  ckCtx.lineTo(128 + 68, 128);
  ckCtx.stroke();
  ckCtx.fillStyle = '#9E703A';
  ckCtx.beginPath();
  ckCtx.arc(128, 128, 9, 0, Math.PI * 2);
  ckCtx.fill();
  const clockFaceMap = new THREE.CanvasTexture(ckC);
  clockFaceMap.colorSpace = THREE.SRGBColorSpace;

  return {
    travertineMap,
    travertineBump,
    travertineRough,
    paverMap,
    paverBump,
    timberMap,
    terrazzoMap,
    waterBump,
    clockFaceMap,
    dispose: () => {
      travertineMap.dispose();
      travertineBump.dispose();
      travertineRough.dispose();
      paverMap.dispose();
      paverBump.dispose();
      timberMap.dispose();
      terrazzoMap.dispose();
      waterBump.dispose();
      clockFaceMap.dispose();
    },
  };
}
