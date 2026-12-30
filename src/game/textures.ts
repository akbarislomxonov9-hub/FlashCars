import * as THREE from 'three';

function hash2D(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, seed: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * valueNoise(x * freq, y * freq, seed + i * 19);
    freq *= 2;
    amp *= 0.5;
  }
  return value;
}

function heightToNormalData(height: Float32Array, size: number, strength: number): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;

      const hL = height[y * size + xm];
      const hR = height[y * size + xp];
      const hD = height[ym * size + x];
      const hU = height[yp * size + x];

      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const dz = 1.0;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  return data;
}

export interface PBRTextureSet {
  map: THREE.Texture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  aoMap: THREE.DataTexture;
}

function finalizeTexture(tex: THREE.Texture, isColor: boolean, maxAniso: number, repeatX = 1, repeatY = 1) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAniso);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
}

export function createAsphaltTextureSet(maxAniso: number, wetness = 0.2): PBRTextureSet {
  const size = 256;
  const colorData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const aoData = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const grain = hash2D(x, y, 7) * 0.5 + fbm(u * 14, v * 14, 12, 4) * 0.5;
      const macro = fbm(u * 4, v * 4, 33, 3);
      const puddleMask = THREE.MathUtils.smoothstep(macro, 0.52, 0.68) * wetness;
      height[y * size + x] = grain * (1 - puddleMask * 0.75);

      // Subtle tire wear tracks at u ~ 0.27 and u ~ 0.73
      const tireLeft = Math.exp(-Math.pow((u - 0.27) / 0.08, 2));
      const tireRight = Math.exp(-Math.pow((u - 0.73) / 0.08, 2));
      const tireWear = Math.max(tireLeft, tireRight) * 0.12;

      let base = 42 + grain * 24 - tireWear * 18 - puddleMask * 16;

      // Crisp road markings: white outer edges + dashed amber/white center line
      const edgeLine = (u > 0.035 && u < 0.062) || (u > 0.938 && u < 0.965);
      const centerDash = u > 0.487 && u < 0.513 && ((v * 4) % 1) < 0.52;

      let r = base;
      let g = base + 1;
      let b = base + 4;

      if (edgeLine) {
        r = 225;
        g = 228;
        b = 232;
      } else if (centerDash) {
        r = 235;
        g = 175;
        b = 45;
      }

      const idx = (y * size + x) * 4;
      colorData[idx] = Math.max(0, Math.min(255, Math.round(r)));
      colorData[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      colorData[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      colorData[idx + 3] = 255;

      // Roughness: wet puddles drop down to mirror-like 0.08
      let roughVal = 0.78 - tireWear * 0.25 + (grain - 0.5) * 0.14;
      roughVal = THREE.MathUtils.lerp(roughVal, 0.08, puddleMask);
      if (wetness > 0.5) roughVal *= 0.65;
      const rv = Math.max(12, Math.min(255, Math.round(roughVal * 255)));
      roughData[idx] = rv;
      roughData[idx + 1] = rv;
      roughData[idx + 2] = rv;
      roughData[idx + 3] = 255;

      // Ambient occlusion: darker crevices near edges & aggregate pits
      const edgeAo = Math.min(1, Math.min(u, 1 - u) * 14 + 0.55);
      const ao = Math.max(0.35, Math.min(1, (0.65 + grain * 0.35) * edgeAo));
      const av = Math.round(ao * 255);
      aoData[idx] = av;
      aoData[idx + 1] = av;
      aoData[idx + 2] = av;
      aoData[idx + 3] = 255;
    }
  }

  const map = new THREE.DataTexture(colorData, size, size);
  const normalMap = new THREE.DataTexture(heightToNormalData(height, size, 2.2), size, size);
  const roughnessMap = new THREE.DataTexture(roughData, size, size);
  const aoMap = new THREE.DataTexture(aoData, size, size);

  finalizeTexture(map, true, maxAniso, 1, 1);
  finalizeTexture(normalMap, false, maxAniso, 1, 1);
  finalizeTexture(roughnessMap, false, maxAniso, 1, 1);
  finalizeTexture(aoMap, false, maxAniso, 1, 1);

  return { map, normalMap, roughnessMap, aoMap };
}

export function createCarbonFiberTextures(maxAniso: number): PBRTextureSet {
  const size = 128;
  const colorData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const aoData = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cellX = Math.floor(x / 8);
      const cellY = Math.floor(y / 8);
      const localX = (x % 8) / 8;
      const localY = (y % 8) / 8;
      const warp = (cellX + cellY) % 2 === 0;
      const ridge = warp ? Math.sin(localX * Math.PI) : Math.sin(localY * Math.PI);
      const sheen = warp ? 0.14 : 0.08;
      height[y * size + x] = ridge;

      const c = Math.round((sheen + ridge * 0.16) * 255);
      const idx = (y * size + x) * 4;
      colorData[idx] = c;
      colorData[idx + 1] = c + 2;
      colorData[idx + 2] = c + 5;
      colorData[idx + 3] = 255;

      const rv = Math.round((warp ? 0.24 : 0.42) * 255);
      roughData[idx] = rv;
      roughData[idx + 1] = rv;
      roughData[idx + 2] = rv;
      roughData[idx + 3] = 255;

      const av = Math.round((0.6 + ridge * 0.4) * 255);
      aoData[idx] = av;
      aoData[idx + 1] = av;
      aoData[idx + 2] = av;
      aoData[idx + 3] = 255;
    }
  }

  const map = new THREE.DataTexture(colorData, size, size);
  const normalMap = new THREE.DataTexture(heightToNormalData(height, size, 1.8), size, size);
  const roughnessMap = new THREE.DataTexture(roughData, size, size);
  const aoMap = new THREE.DataTexture(aoData, size, size);

  finalizeTexture(map, true, maxAniso, 6, 6);
  finalizeTexture(normalMap, false, maxAniso, 6, 6);
  finalizeTexture(roughnessMap, false, maxAniso, 6, 6);
  finalizeTexture(aoMap, false, maxAniso, 6, 6);
  return { map, normalMap, roughnessMap, aoMap };
}

export function createTerrainTextureSet(
  theme: 'city' | 'desert' | 'mountain' | 'coast',
  maxAniso: number,
): PBRTextureSet {
  const size = 256;
  const colorData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const aoData = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 8, v * 8, theme === 'desert' ? 41 : theme === 'mountain' ? 83 : 19, 4);
      const detail = valueNoise(u * 32, v * 32, 99);
      const h = n * 0.78 + detail * 0.22;
      height[y * size + x] = h;

      let r = 80;
      let g = 86;
      let b = 96;
      let rough = 0.9;

      if (theme === 'city') {
        r = 46 + h * 26;
        g = 52 + h * 28;
        b = 60 + h * 30;
        rough = 0.85 - h * 0.18;
      } else if (theme === 'desert') {
        const dune = Math.sin(u * Math.PI * 6 + n * 3.5) * 0.5 + 0.5;
        height[y * size + x] = h * 0.5 + dune * 0.5;
        r = 166 + dune * 48 + detail * 14;
        g = 114 + dune * 42 + detail * 10;
        b = 68 + dune * 26 + detail * 8;
        rough = 0.92;
      } else if (theme === 'mountain') {
        const snow = THREE.MathUtils.smoothstep(h, 0.54, 0.72);
        r = THREE.MathUtils.lerp(72 + detail * 28, 224, snow);
        g = THREE.MathUtils.lerp(80 + detail * 28, 234, snow);
        b = THREE.MathUtils.lerp(82 + detail * 28, 245, snow);
        rough = THREE.MathUtils.lerp(0.88, 0.58, snow);
      } else {
        // Coastal salt flat & wet sand
        r = 148 + h * 64;
        g = 158 + h * 58;
        b = 156 + h * 58;
        rough = 0.62 - h * 0.15;
      }

      const idx = (y * size + x) * 4;
      colorData[idx] = Math.min(255, Math.round(r));
      colorData[idx + 1] = Math.min(255, Math.round(g));
      colorData[idx + 2] = Math.min(255, Math.round(b));
      colorData[idx + 3] = 255;

      const rv = Math.round(rough * 255);
      roughData[idx] = rv;
      roughData[idx + 1] = rv;
      roughData[idx + 2] = rv;
      roughData[idx + 3] = 255;

      const av = Math.round((0.62 + h * 0.38) * 255);
      aoData[idx] = av;
      aoData[idx + 1] = av;
      aoData[idx + 2] = av;
      aoData[idx + 3] = 255;
    }
  }

  const map = new THREE.DataTexture(colorData, size, size);
  const normalMap = new THREE.DataTexture(heightToNormalData(height, size, 2.8), size, size);
  const roughnessMap = new THREE.DataTexture(roughData, size, size);
  const aoMap = new THREE.DataTexture(aoData, size, size);

  finalizeTexture(map, true, maxAniso, 22, 22);
  finalizeTexture(normalMap, false, maxAniso, 22, 22);
  finalizeTexture(roughnessMap, false, maxAniso, 22, 22);
  finalizeTexture(aoMap, false, maxAniso, 22, 22);
  return { map, normalMap, roughnessMap, aoMap };
}

export function createCurbTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 64, 64, 64);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(0, 62, 64, 4);
  ctx.fillRect(0, 124, 64, 4);
  const tex = new THREE.CanvasTexture(canvas);
  finalizeTexture(tex, true, maxAniso, 1, 1);
  return tex;
}

export function createBuildingWindowTexture(maxAniso: number): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  // Glass curtain-wall base gradient
  const grad = ctx.createLinearGradient(0, 0, 256, 512);
  grad.addColorStop(0, '#1e324a');
  grad.addColorStop(0.5, '#16253a');
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);

  const eCanvas = document.createElement('canvas');
  eCanvas.width = 256;
  eCanvas.height = 512;
  const eCtx = eCanvas.getContext('2d')!;
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, 256, 512);

  const rows = 28;
  const cols = 10;
  const cellW = 256 / cols;
  const cellH = 472 / rows;

  for (let row = 0; row < rows; row++) {
    const floorY = row * cellH;
    // Concrete/aluminum floor slab
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, floorY, 256, 3);
    for (let col = 0; col < cols; col++) {
      const wx = col * cellW + 3;
      const wy = floorY + 4;
      const ww = cellW - 6;
      const wh = cellH - 5;
      const rVal = hash2D(col, row, 55);
      const lit = rVal > 0.44;
      const warm = hash2D(col, row, 91) > 0.36;
      const bright = hash2D(col, row, 123);

      if (lit) {
        const gCol = warm
          ? (bright > 0.5 ? '#fde68a' : '#f5b963')
          : (bright > 0.5 ? '#bae6fd' : '#7dd3fc');
        ctx.fillStyle = gCol;
        ctx.fillRect(wx, wy, ww, wh);
        // Subtle interior ceiling blind / desk silhouette
        ctx.fillStyle = 'rgba(15,23,42,0.28)';
        ctx.fillRect(wx, wy + wh * 0.68, ww, wh * 0.32);

        eCtx.fillStyle = warm ? '#fbbf24' : '#38bdf8';
        eCtx.globalAlpha = 0.55 + bright * 0.45;
        eCtx.fillRect(wx, wy, ww, wh);
        eCtx.globalAlpha = 1;
      } else {
        ctx.fillStyle = bright > 0.5 ? '#1c2c42' : '#0f1b2d';
        ctx.fillRect(wx, wy, ww, wh);
      }
      // Vertical mullion
      ctx.fillStyle = 'rgba(148,163,184,0.18)';
      ctx.fillRect(col * cellW, floorY, 1.5, cellH);
    }
  }

  // Ground-floor illuminated lobby/shopfronts
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 472, 256, 40);
  for (let col = 0; col < 6; col++) {
    const sx = col * 42 + 4;
    ctx.fillStyle = col % 2 === 0 ? '#fde68a' : '#bae6fd';
    ctx.fillRect(sx, 480, 34, 28);
    eCtx.fillStyle = col % 2 === 0 ? '#f59e0b' : '#38bdf8';
    eCtx.fillRect(sx, 480, 34, 28);
  }

  const map = new THREE.CanvasTexture(canvas);
  const emissiveMap = new THREE.CanvasTexture(eCanvas);
  finalizeTexture(map, true, maxAniso, 1, 1);
  finalizeTexture(emissiveMap, true, maxAniso, 1, 1);
  return { map, emissiveMap };
}

export function createApartmentFacadeTexture(maxAniso: number): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, 256, 256);

  const eCanvas = document.createElement('canvas');
  eCanvas.width = 256;
  eCanvas.height = 256;
  const eCtx = eCanvas.getContext('2d')!;
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, 256, 256);

  // Warm stucco plaster panels
  const rows = 9;
  const cols = 6;
  const cw = 256 / cols;
  const ch = 224 / rows;

  for (let r = 0; r < rows; r++) {
    const fy = r * ch;
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(0, fy, 256, 3);
    for (let c = 0; c < cols; c++) {
      const fx = c * cw;
      const lit = hash2D(c, r, 71) > 0.42;
      const warm = hash2D(c, r, 108) > 0.22;
      // Balcony niche every other column
      const hasBalcony = (c + r) % 2 === 0;
      if (hasBalcony) {
        ctx.fillStyle = '#475569';
        ctx.fillRect(fx + 3, fy + 4, cw - 6, ch - 5);
        // Window behind balcony
        ctx.fillStyle = lit ? (warm ? '#fcd34d' : '#e0f2fe') : '#1e293b';
        ctx.fillRect(fx + 7, fy + 6, cw - 14, ch * 0.56);
        if (lit) {
          eCtx.fillStyle = warm ? '#fbbf24' : '#7dd3fc';
          eCtx.fillRect(fx + 7, fy + 6, cw - 14, ch * 0.56);
        }
        // Balcony railing slab
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(fx + 2, fy + ch * 0.62, cw - 4, ch * 0.34);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(fx + 2, fy + ch * 0.62, cw - 4, 2);
      } else {
        ctx.fillStyle = lit ? (warm ? '#fde68a' : '#bae6fd') : '#1e293b';
        ctx.fillRect(fx + 10, fy + 6, cw - 20, ch - 11);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(fx + 10, fy + 6, cw - 20, ch - 11);
        if (lit) {
          eCtx.fillStyle = warm ? '#f59e0b' : '#38bdf8';
          eCtx.fillRect(fx + 10, fy + 6, cw - 20, ch - 11);
        }
      }
    }
  }
  // Ground floor stone base + lit cafe/market windows
  ctx.fillStyle = '#64748b';
  ctx.fillRect(0, 224, 256, 32);
  for (let c = 0; c < 4; c++) {
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(c * 64 + 8, 232, 48, 22);
    eCtx.fillStyle = '#f59e0b';
    eCtx.fillRect(c * 64 + 8, 232, 48, 22);
  }

  const map = new THREE.CanvasTexture(canvas);
  const emissiveMap = new THREE.CanvasTexture(eCanvas);
  finalizeTexture(map, true, maxAniso, 1, 1);
  finalizeTexture(emissiveMap, true, maxAniso, 1, 1);
  return { map, emissiveMap };
}

export function createRegistonFacadeTexture(maxAniso: number): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  // Warm Samarkand sandstone brick
  ctx.fillStyle = '#cfa775';
  ctx.fillRect(0, 0, 256, 256);

  const eCanvas = document.createElement('canvas');
  eCanvas.width = 256;
  eCanvas.height = 256;
  const eCtx = eCanvas.getContext('2d')!;
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, 256, 256);

  // Subtle brick lines
  ctx.fillStyle = 'rgba(120,76,34,0.16)';
  for (let y = 0; y < 256; y += 8) ctx.fillRect(0, y, 256, 1);

  // Turquoise & cobalt mosaic outer frame
  ctx.strokeStyle = '#0f766e';
  ctx.lineWidth = 18;
  ctx.strokeRect(10, 10, 236, 236);
  ctx.strokeStyle = '#1d4ed8';
  ctx.lineWidth = 6;
  ctx.strokeRect(20, 20, 216, 216);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 28, 200, 200);

  // Geometric star tiles along frame
  ctx.fillStyle = '#2dd4bf';
  for (let i = 36; i < 224; i += 24) {
    ctx.fillRect(i, 6, 8, 8);
    ctx.fillRect(6, i, 8, 8);
    ctx.fillRect(242, i, 8, 8);
  }

  // Grand pointed Islamic arch (iwan)
  ctx.fillStyle = '#1e3a5f';
  ctx.beginPath();
  ctx.moveTo(56, 256);
  ctx.lineTo(56, 125);
  ctx.quadraticCurveTo(56, 62, 128, 46);
  ctx.quadraticCurveTo(200, 62, 200, 125);
  ctx.lineTo(200, 256);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(78, 256);
  ctx.lineTo(78, 138);
  ctx.quadraticCurveTo(78, 88, 128, 72);
  ctx.quadraticCurveTo(178, 88, 178, 138);
  ctx.lineTo(178, 256);
  ctx.closePath();
  ctx.fill();

  // Warm lantern-lit recessed arches
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(114, 198, 28, 52);
  eCtx.fillStyle = '#fbbf24';
  eCtx.fillRect(114, 198, 28, 52);
  for (const ax of [34, 206]) {
    ctx.fillStyle = '#fcd34d';
    ctx.fillRect(ax, 148, 16, 28);
    ctx.fillRect(ax, 202, 16, 28);
    eCtx.fillStyle = '#f59e0b';
    eCtx.fillRect(ax, 148, 16, 28);
    eCtx.fillRect(ax, 202, 16, 28);
  }

  const map = new THREE.CanvasTexture(canvas);
  const emissiveMap = new THREE.CanvasTexture(eCanvas);
  finalizeTexture(map, true, maxAniso, 1, 1);
  finalizeTexture(emissiveMap, true, maxAniso, 1, 1);
  return { map, emissiveMap };
}

export function createChaletTexture(maxAniso: number): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  const eCanvas = document.createElement('canvas');
  eCanvas.width = 256;
  eCanvas.height = 192;
  const eCtx = eCanvas.getContext('2d')!;
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, 256, 192);

  // Stacked timber planks
  ctx.fillStyle = '#7c4a28';
  ctx.fillRect(0, 0, 256, 140);
  for (let y = 0; y < 140; y += 12) {
    ctx.fillStyle = y % 24 === 0 ? '#6e3f20' : '#8a542f';
    ctx.fillRect(0, y, 256, 10);
    ctx.fillStyle = '#472711';
    ctx.fillRect(0, y + 10, 256, 2);
  }
  // Stone plinth foundation
  ctx.fillStyle = '#64748b';
  ctx.fillRect(0, 140, 256, 52);
  for (let x = 0; x < 256; x += 24) {
    for (let y = 142; y < 192; y += 16) {
      ctx.fillStyle = ((x + y) % 32 === 0) ? '#738299' : '#556377';
      ctx.fillRect(x + 2, y + 1, 20, 13);
    }
  }
  // Cozy glowing chalet windows with wooden mullions
  for (const wx of [34, 106, 178]) {
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(wx, 48, 44, 52);
    eCtx.fillStyle = '#fbbf24';
    eCtx.fillRect(wx, 48, 44, 52);
    ctx.strokeStyle = '#3b200e';
    ctx.lineWidth = 4;
    ctx.strokeRect(wx, 48, 44, 52);
    ctx.beginPath();
    ctx.moveTo(wx + 22, 48);
    ctx.lineTo(wx + 22, 100);
    ctx.moveTo(wx, 74);
    ctx.lineTo(wx + 44, 74);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  const emissiveMap = new THREE.CanvasTexture(eCanvas);
  finalizeTexture(map, true, maxAniso, 1, 1);
  finalizeTexture(emissiveMap, true, maxAniso, 1, 1);
  return { map, emissiveMap };
}

export function createStripedLighthouseTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#f1f5f9';
    ctx.fillRect(0, i * 43, 64, 43);
  }
  const tex = new THREE.CanvasTexture(canvas);
  finalizeTexture(tex, true, maxAniso, 1, 1);
  return tex;
}

export function createLightPoolTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255, 224, 140, 0.72)');
  grad.addColorStop(0.38, 'rgba(251, 191, 36, 0.28)');
  grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLicensePlateTexture(plateText: string, maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  // White embossed aluminum background
  const bg = ctx.createLinearGradient(0, 0, 0, 128);
  bg.addColorStop(0, '#f8fafc');
  bg.addColorStop(1, '#e2e8f0');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);

  // Outer black border
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 120);

  // Parse Uzbek plate into optional 2-digit region code + main body
  const clean = (plateText || '01 A 777 AA').toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  const match = clean.match(/^(\d{2})\s+(.+)$/);
  const region = match ? match[1] : '01';
  const rest = match ? match[2] : clean;

  // Vertical divider line after region code
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(108, 4, 5, 120);

  // Region code
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 58px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(region, 58, 66);

  // Main license text (auto-fit font size for custom plates)
  const fontSize = rest.length <= 7 ? 64 : rest.length <= 9 ? 54 : 44;
  ctx.font = `bold ${fontSize}px monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(rest, 275, 67);

  // Right-side Uzbekistan flag + UZ code
  ctx.fillStyle = '#0099b5';
  ctx.fillRect(450, 20, 44, 16);
  ctx.fillStyle = '#ce1126';
  ctx.fillRect(450, 36, 44, 3);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(450, 39, 44, 15);
  ctx.fillStyle = '#ce1126';
  ctx.fillRect(450, 54, 44, 3);
  ctx.fillStyle = '#1eb53a';
  ctx.fillRect(450, 57, 44, 16);
  ctx.strokeStyle = 'rgba(15,23,42,0.28)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(450, 20, 44, 53);

  ctx.fillStyle = '#0284c7';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('UZ', 472, 98);

  // Tiny mounting rivets
  for (const [bx, by] of [[24, 18], [488, 18], [24, 110], [488, 110]]) {
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.arc(bx, by, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 128, 12, 64, 128, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.85)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.45)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.scale(1, 1.85);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 140);
  ctx.restore();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSoftParticleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createGarageFloorTextureSet(maxAniso: number): PBRTextureSet {
  const size = 256;
  const colorData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const aoData = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 10, v * 10, 17, 4);
      const tileEdge = (x % 64 < 2 || y % 64 < 2) ? 1 : 0;
      height[y * size + x] = n * 0.65 - tileEdge * 0.45;

      const base = tileEdge ? 20 : 32 + n * 18;
      const idx = (y * size + x) * 4;
      colorData[idx] = Math.round(base);
      colorData[idx + 1] = Math.round(base + 3);
      colorData[idx + 2] = Math.round(base + 8);
      colorData[idx + 3] = 255;

      const rough = tileEdge ? 0.72 : 0.16 + n * 0.18;
      const rv = Math.round(rough * 255);
      roughData[idx] = rv;
      roughData[idx + 1] = rv;
      roughData[idx + 2] = rv;
      roughData[idx + 3] = 255;

      const ao = tileEdge ? 0.45 : 0.8 + n * 0.2;
      const av = Math.round(ao * 255);
      aoData[idx] = av;
      aoData[idx + 1] = av;
      aoData[idx + 2] = av;
      aoData[idx + 3] = 255;
    }
  }

  const map = new THREE.DataTexture(colorData, size, size);
  const normalMap = new THREE.DataTexture(heightToNormalData(height, size, 1.4), size, size);
  const roughnessMap = new THREE.DataTexture(roughData, size, size);
  const aoMap = new THREE.DataTexture(aoData, size, size);
  finalizeTexture(map, true, maxAniso, 6, 6);
  finalizeTexture(normalMap, false, maxAniso, 6, 6);
  finalizeTexture(roughnessMap, false, maxAniso, 6, 6);
  finalizeTexture(aoMap, false, maxAniso, 6, 6);
  return { map, normalMap, roughnessMap, aoMap };
}
