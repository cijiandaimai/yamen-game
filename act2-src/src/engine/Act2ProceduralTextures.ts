import * as THREE from 'three';
import type { CityWallMaterial, RoofPaintStyle, WallPaintStyle } from '../types/act2';

/**
 * Synchronized Procedural PBR Texture Set:
 * - map (albedo/color): SRGBColorSpace
 * - normalMap (tangent-space Sobel normal derived from height): NoColorSpace (linear)
 * - bumpMap (height: bright = raised, dark = recessed groove): NoColorSpace (linear)
 * - roughnessMap (roughness: bright = rough/matte, dark = smooth/glossy): NoColorSpace (linear)
 */
export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface DetailPbrMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export type ProceduralTextureSize = 128 | 256 | 512;

// ---------------------------------------------------------------------------
// Deterministic Hash, Value Noise & Tileable FBM (Fractal Brownian Motion)
// ---------------------------------------------------------------------------

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function hash2(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Seamlessly tileable 2D value noise over integer period `period`. */
function tileValueNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = smooth(x - x0);
  const fy = smooth(y - y0);

  const ix0 = ((x0 % period) + period) % period;
  const iy0 = ((y0 % period) + period) % period;
  const ix1 = (ix0 + 1) % period;
  const iy1 = (iy0 + 1) % period;

  const n00 = hash2(ix0, iy0, seed);
  const n10 = hash2(ix1, iy0, seed);
  const n01 = hash2(ix0, iy1, seed);
  const n11 = hash2(ix1, iy1, seed);

  const nx0 = n00 + (n10 - n00) * fx;
  const nx1 = n01 + (n11 - n01) * fx;
  return nx0 + (nx1 - nx0) * fy;
}

/** Seamlessly tileable Fractal Brownian Motion returning [0, 1]. */
function tileFbm(u: number, v: number, basePeriod: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += tileValueNoise(u, v, period, seed + o * 97) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return norm > 0 ? sum / norm : 0.5;
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  maxAniso: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a tileable tangent-space Sobel normal map directly from a normalized height buffer [0..1].
 */
function buildSobelNormalCanvas(
  heightBuf: Float32Array,
  size: number,
  strength: number,
): HTMLCanvasElement {
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const nCtx = normalCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);
  const nd = nImg.data;

  // Scale Sobel derivative softly by size / 256 so perceived micro-relief matches across 128/256/512
  const s = strength * (size / 256);

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    const rowM = ym * size;
    const rowC = y * size;
    const rowP = yp * size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const h00 = heightBuf[rowM + xm];
      const h10 = heightBuf[rowM + x];
      const h20 = heightBuf[rowM + xp];
      const h01 = heightBuf[rowC + xm];
      const h21 = heightBuf[rowC + xp];
      const h02 = heightBuf[rowP + xm];
      const h12 = heightBuf[rowP + x];
      const h22 = heightBuf[rowP + xp];

      const dx = (h20 + 2 * h21 + h22) - (h00 + 2 * h01 + h02);
      const dy = (h02 + 2 * h12 + h22) - (h00 + 2 * h10 + h20);

      // OpenGL tangent-space convention (+X right, +Y up, +Z out)
      let nx = -dx * s;
      let ny = dy * s;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (rowC + x) * 4;
      nd[idx] = clampByte((nx * 0.5 + 0.5) * 255);
      nd[idx + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      nd[idx + 2] = clampByte((nz * 0.5 + 0.5) * 255);
      nd[idx + 3] = 255;
    }
  }

  nCtx.putImageData(nImg, 0, 0);
  return normalCanvas;
}

interface PixelSample {
  r: number;
  g: number;
  b: number;
  bump: number; // 0..255 (lower = recessed groove)
  rough: number; // 0..255 (higher = rougher/more matte)
}

/**
 * Generates synchronized color, Sobel normal, bump, and roughness textures from a single pixel evaluator
 * so every brick joint, roof tile groove, timber grain, and stone seam aligns identically across all channels.
 * Coordinates `sx`, `sy` passed to `evalPixel` are always normalized to the 256-pixel design grid so
 * brick/tile dimensions stay consistent across 128/256/512 quality tiers.
 */
function createSyncedPbrMaps(
  size: number,
  repeatX: number,
  repeatY: number,
  maxAniso: number,
  normalStrength: number,
  evalPixel: (sx: number, sy: number, u: number, v: number, out: PixelSample) => void,
): PbrTextureSet {
  const colorCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  colorCanvas.width = bumpCanvas.width = roughCanvas.width = size;
  colorCanvas.height = bumpCanvas.height = roughCanvas.height = size;

  const cCtx = colorCanvas.getContext('2d')!;
  const bCtx = bumpCanvas.getContext('2d')!;
  const rCtx = roughCanvas.getContext('2d')!;

  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const cd = cImg.data;
  const bd = bImg.data;
  const rd = rImg.data;

  const heightBuf = new Float32Array(size * size);
  const out: PixelSample = { r: 0, g: 0, b: 0, bump: 128, rough: 200 };
  const invSize = 1 / size;

  for (let y = 0; y < size; y++) {
    const v = y * invSize;
    const sy = v * 256;
    for (let x = 0; x < size; x++) {
      const u = x * invSize;
      const sx = u * 256;
      evalPixel(sx, sy, u, v, out);

      const pIdx = y * size + x;
      const idx = pIdx * 4;
      cd[idx] = clampByte(out.r);
      cd[idx + 1] = clampByte(out.g);
      cd[idx + 2] = clampByte(out.b);
      cd[idx + 3] = 255;

      const bv = clampByte(out.bump);
      heightBuf[pIdx] = bv / 255;
      bd[idx] = bv;
      bd[idx + 1] = bv;
      bd[idx + 2] = bv;
      bd[idx + 3] = 255;

      const rv = clampByte(out.rough);
      rd[idx] = rv;
      rd[idx + 1] = rv;
      rd[idx + 2] = rv;
      rd[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normalCanvas = buildSobelNormalCanvas(heightBuf, size, normalStrength);

  return {
    map: configureTexture(colorCanvas, true, repeatX, repeatY, maxAniso),
    normalMap: configureTexture(normalCanvas, false, repeatX, repeatY, maxAniso),
    bumpMap: configureTexture(bumpCanvas, false, repeatX, repeatY, maxAniso),
    roughnessMap: configureTexture(roughCanvas, false, repeatX, repeatY, maxAniso),
  };
}

/**
 * Applies subtle ground-level dampness & weathered moss gradient near UV bottom (v in [0.78, 1.0])
 * to give intact ancient walls realistic grounded patina without looking ruined.
 */
function applyBaseWallDampness(
  u: number,
  v: number,
  seed: number,
  maxAlpha: number,
  out: PixelSample,
): void {
  if (v < 0.78) return;
  const ramp = smoothstep(0.78, 1.0, v);
  const patch = tileFbm(u, v * 0.7, 6, 3, seed);
  const edgeDarken = 1 - ramp * (0.08 + patch * 0.08);
  const mossAlpha = ramp * maxAlpha * (0.55 + patch * 0.65);

  // Subtle cool gray-green damp moss tone (#586a52)
  const mossR = 88;
  const mossG = 106;
  const mossB = 82;
  out.r = out.r * edgeDarken * (1 - mossAlpha) + mossR * mossAlpha;
  out.g = out.g * edgeDarken * (1 - mossAlpha) + mossG * mossAlpha;
  out.b = out.b * edgeDarken * (1 - mossAlpha) + mossB * mossAlpha;
  out.rough = Math.min(252, out.rough + ramp * (14 + patch * 16));
}

// ---------------------------------------------------------------------------
// 1) Wall Paint PBR Generators (5 ancient styles)
// ---------------------------------------------------------------------------

function buildWallPaintPbr(
  style: WallPaintStyle,
  size: ProceduralTextureSize,
  maxAniso: number,
): PbrTextureSet {
  if (style === 'blue_brick') {
    return createSyncedPbrMaps(size, 1.6, 1.6, maxAniso, 1.32, (sx, sy, u, v, out) => {
      const rowH = 32;
      const colW = 64;
      const row = Math.floor(sy / rowH);
      const localY = sy - row * rowH;
      const offsetX = row % 2 === 0 ? 0 : colW * 0.5;
      const shiftedX = (sx + offsetX) % 256;
      const col = Math.floor(shiftedX / colW);
      const localX = shiftedX - col * colW;

      const fbmFine = tileFbm(u, v, 16, 4, 101);
      const fbmBroad = tileFbm(u, v, 4, 3, 211);
      const fbmPit = tileValueNoise(u, v, 44, 163);
      const mortarDist = Math.min(localY, rowH - localY, localX, colW - localX);

      if (mortarDist < 2.6) {
        const edgeBlend = mortarDist / 2.6;
        // Warm aged lime mortar between bluestone bricks
        const mTone = 150 + (fbmFine - 0.5) * 20;
        out.r = mTone + 6;
        out.g = mTone + 1;
        out.b = mTone - 9;
        out.bump = 12 + edgeBlend * 44 + (fbmFine - 0.5) * 16;
        out.rough = 252 - edgeBlend * 10 + (fbmFine - 0.5) * 8;
      } else {
        const brickHash = hash2(col, row, 17);
        const hueHash = hash2(col + 13, row + 7, 43);
        const shade = (brickHash - 0.5) * 30;
        const warmShift = (hueHash - 0.5) * 12;
        const pit = fbmPit < 0.14 ? (0.14 - fbmPit) * 140 : 0;
        const micro = (fbmFine - 0.5) * 19 + (fbmBroad - 0.5) * 13 - pit * 0.45;
        const bevel = Math.min(1, (mortarDist - 2.6) / 4.2);

        // Cohesive low-saturation warm-cool bluestone brick with per-brick kiln variation & fine mineral pitting
        out.r = 128 + shade + warmShift * 0.8 + micro;
        out.g = 126 + shade + warmShift * 0.25 + micro;
        out.b = 119 + shade - warmShift * 0.7 + micro * 0.85;
        out.bump = 146 + bevel * 72 + (brickHash - 0.5) * 34 + (fbmFine - 0.5) * 48 - pit;
        out.rough = 210 - bevel * 22 + (1 - fbmFine) * 30 + (fbmBroad - 0.5) * 16 + pit * 0.4;
      }
      applyBaseWallDampness(u, v, 503, 0.24, out);
    });
  }

  if (style === 'rammed_earth') {
    return createSyncedPbrMaps(size, 1.5, 1.5, maxAniso, 0.9, (_sx, sy, u, v, out) => {
      const bandH = 26;
      const band = Math.floor(sy / bandH);
      const localY = sy - band * bandH;
      const fbmStrata = tileFbm(u, v, 6, 4, 307);
      const fbmPebble = tileFbm(u, v, 24, 3, 409);
      const waveY = localY + (fbmStrata - 0.5) * 3.6;
      const seamDist = Math.min(Math.abs(waveY), Math.abs(bandH - waveY));
      const bandTone = (hash2(band, 3, 53) - 0.5) * 18;

      if (seamDist < 1.8) {
        const t = seamDist / 1.8;
        out.r = 162 + bandTone * 0.5;
        out.g = 136 + bandTone * 0.5;
        out.b = 102 + bandTone * 0.4;
        out.bump = 46 + t * 50 + (fbmPebble - 0.5) * 22;
        out.rough = 248;
      } else {
        const grain = (fbmPebble - 0.5) * 22 + (fbmStrata - 0.5) * 14;
        const grit = fbmPebble > 0.78 ? 14 : 0;
        out.r = 192 + bandTone + grain - grit * 0.6;
        out.g = 165 + bandTone * 0.9 + grain * 0.88 - grit * 0.6;
        out.b = 128 + bandTone * 0.75 + grain * 0.72 - grit * 0.5;
        out.bump = 138 + (fbmStrata - 0.5) * 48 + (fbmPebble - 0.5) * 58 + grit;
        out.rough = 224 + (1 - fbmStrata) * 24 + (fbmPebble - 0.5) * 18;
      }
      applyBaseWallDampness(u, v, 509, 0.16, out);
    });
  }

  if (style === 'white_plaster') {
    return createSyncedPbrMaps(size, 1.5, 1.5, maxAniso, 0.68, (_sx, _sy, u, v, out) => {
      const fbmTrowel = tileFbm(u, v, 6, 4, 521);
      const fbmGrain = tileFbm(u, v, 22, 3, 613);
      const fbmPatch = tileFbm(u, v, 3, 3, 719);
      const fbmWarm = tileFbm(u, v, 5, 2, 757);

      const wash = (fbmPatch - 0.5) * 15 + (fbmTrowel - 0.5) * 12 + (fbmGrain - 0.5) * 8;
      const warmTint = (fbmWarm - 0.5) * 9;
      // Soft Tiny Glade warm cream lime-plaster (#efe7d7 range) with subtle hand-troweled warmth
      out.r = 240 + wash + warmTint * 0.6;
      out.g = 232 + wash * 0.96 + warmTint * 0.2;
      out.b = 215 + wash * 0.9 - warmTint * 0.5;

      const crack = fbmTrowel < 0.23 ? (0.23 - fbmTrowel) * 185 : 0;
      const sandFleck = fbmGrain > 0.8 ? 8 : 0;
      out.bump = 160 + (fbmTrowel - 0.5) * 48 + (fbmGrain - 0.5) * 36 - crack + sandFleck;
      out.rough = 224 + (1 - fbmPatch) * 20 + (fbmGrain - 0.5) * 16 + crack * 0.35;
      applyBaseWallDampness(u, v, 523, 0.24, out);
    });
  }

  if (style === 'vermilion') {
    // Imperial palace cinnabar wall (#943531 range) with subtle lacquer plaster relief & base dampness
    return createSyncedPbrMaps(size, 1.5, 1.5, maxAniso, 0.72, (_sx, sy, u, v, out) => {
      const fbmCoat = tileFbm(u, v, 6, 4, 821);
      const fbmMicro = tileFbm(u, v, 20, 3, 911);
      const subtleCourse = Math.abs((sy % 32) - 16) > 14.8 ? 1 : 0;

      const tone = (fbmCoat - 0.5) * 14 + (fbmMicro - 0.5) * 9 - subtleCourse * 8;
      out.r = 148 + tone;
      out.g = 53 + tone * 0.45;
      out.b = 49 + tone * 0.42;

      out.bump = 168 - subtleCourse * 44 + (fbmCoat - 0.5) * 28 + (fbmMicro - 0.5) * 22;
      out.rough = 152 + subtleCourse * 36 + (1 - fbmCoat) * 34 + (fbmMicro - 0.5) * 18;
      applyBaseWallDampness(u, v, 541, 0.14, out);
    });
  }

  // timber: Vertical Chinese cedar/pine tongue-and-groove planks with wood grain FBM
  return createSyncedPbrMaps(size, 1.6, 1.4, maxAniso, 0.95, (sx, _sy, u, v, out) => {
    const plankW = 32;
    const plank = Math.floor(sx / plankW);
    const localX = sx - plank * plankW;
    const seamDist = Math.min(localX, plankW - localX);

    const fiber = tileFbm(u * 4, v * 0.5, 6, 4, 1021);
    const fineGrain = tileFbm(u * 6, v, 8, 3, 1109);
    const knotNoise = tileValueNoise(u * 3, v * 2, 6, 1153);
    const knotRing = Math.sin((knotNoise * 5.2 + fiber * 1.8) * Math.PI) * 0.5 + 0.5;
    const plankTone = (hash2(plank, 11, 79) - 0.5) * 22;

    if (seamDist < 1.9) {
      const t = seamDist / 1.9;
      out.r = 74 + plankTone * 0.4;
      out.g = 48 + plankTone * 0.3;
      out.b = 28 + plankTone * 0.2;
      out.bump = 26 + t * 56;
      out.rough = 246;
    } else {
      const bevel = Math.min(1, (seamDist - 1.9) / 2.8);
      const streak = (fiber - 0.5) * 24 + (fineGrain - 0.5) * 12 + (knotRing - 0.5) * 10;
      out.r = 144 + plankTone + streak;
      out.g = 99 + plankTone * 0.74 + streak * 0.72;
      out.b = 62 + plankTone * 0.52 + streak * 0.5;
      out.bump = 130 + bevel * 54 + (fiber - 0.5) * 46 + (fineGrain - 0.5) * 26;
      out.rough = 186 - bevel * 16 + (1 - fiber) * 40 + (fineGrain - 0.5) * 18;
    }
  });
}

// ---------------------------------------------------------------------------
// 2) Roof Paint PBR Generators (5 ancient styles)
// ---------------------------------------------------------------------------

function buildRoofPaintPbr(
  style: RoofPaintStyle,
  size: ProceduralTextureSize,
  maxAniso: number,
): PbrTextureSet {
  if (style === 'thatch') {
    return createSyncedPbrMaps(size, 2.2, 2.2, maxAniso, 1.05, (_sx, sy, u, v, out) => {
      const straw = tileFbm(u * 5, v * 1.2, 8, 4, 1217);
      const fine = tileFbm(u * 8, v * 2, 8, 3, 1301);
      const tierY = sy % 32;
      const tierShadow = tierY < 3.2 ? (3.2 - tierY) / 3.2 : 0;

      const delta = (straw - 0.5) * 34 + (fine - 0.5) * 20 - tierShadow * 32;
      out.r = 189 + delta;
      out.g = 158 + delta * 0.88;
      out.b = 104 + delta * 0.68;
      out.bump = 132 - tierShadow * 88 + (straw - 0.5) * 76 + (fine - 0.5) * 46;
      out.rough = 228 + tierShadow * 22 + (1 - straw) * 22;
    });
  }

  if (style === 'modern_slate') {
    return createSyncedPbrMaps(size, 2.0, 2.0, maxAniso, 0.78, (sx, sy, u, v, out) => {
      const rowH = 32;
      const colW = 64;
      const row = Math.floor(sy / rowH);
      const localY = sy - row * rowH;
      const shiftedX = (sx + (row % 2 === 0 ? 0 : 32)) % 256;
      const col = Math.floor(shiftedX / colW);
      const localX = shiftedX - col * colW;
      const seam = Math.min(localY, rowH - localY, localX, colW - localX);

      const fbm = tileFbm(u, v, 10, 4, 1409);
      const tileTint = (hash2(col, row, 149) - 0.5) * 14;

      if (seam < 1.8) {
        out.r = 56;
        out.g = 62;
        out.b = 70;
        out.bump = 36;
        out.rough = 240;
      } else {
        const slope = 1 - (localY / rowH) * 0.14;
        out.r = (79 + tileTint + (fbm - 0.5) * 12) * slope;
        out.g = (87 + tileTint + (fbm - 0.5) * 12) * slope;
        out.b = (97 + tileTint + (fbm - 0.5) * 13) * slope;
        out.bump = 148 + (1 - localY / rowH) * 46 + (fbm - 0.5) * 32;
        out.rough = 178 + (1 - fbm) * 38;
      }
    });
  }

  // Classic Chinese curved barrel-and-pan tiles (筒瓦与板瓦): dark_tile / moss_tile / glazed_ochre
  const isGlazed = style === 'glazed_ochre';
  const isMoss = style === 'moss_tile';
  // Calibrated glazed imperial tile (#c4913e) & refined dark blue-slate tile (#3d4755)
  const baseR = isGlazed ? 196 : isMoss ? 70 : 61;
  const baseG = isGlazed ? 145 : isMoss ? 90 : 71;
  const baseB = isGlazed ? 62 : isMoss ? 68 : 85;
  const seed = isGlazed ? 1511 : isMoss ? 1607 : 1709;

  return createSyncedPbrMaps(size, 2.4, 2.4, maxAniso, isGlazed ? 1.3 : 1.42, (sx, sy, u, v, out) => {
    const colW = 16;
    const rowH = 32;
    const col = Math.floor(sx / colW);
    const row = Math.floor(sy / rowH);
    const localX = sx - col * colW;
    const localY = sy - row * rowH;

    // Pronounced semicylindrical barrel-tile corrugation (瓦垄): raised arched crown + recessed pan trough
    const phase = (localX / colW) * Math.PI;
    const ridgeArch = Math.pow(Math.sin(phase), 0.88);
    const grooveMask = smooth(Math.min(1, Math.min(localX, colW - localX) / 3.6));
    const lapShadow = localY < 4.2 ? (4.2 - localY) / 4.2 : 0;

    // Large-scale low-frequency FBM patina patches + subtle per-tile warm/cool kiln shift
    const fbmPatina = tileFbm(u, v, 3, 3, seed + 17);
    const fbmDetail = tileFbm(u, v, 14, 4, seed + 53);
    const tileVar = (hash2(col, row, seed) - 0.5) * 20;
    const tileWarmth = (hash2(col + 19, row + 11, seed + 31) - 0.5) * 10;
    const patinaMul = 1 + (fbmPatina - 0.5) * 0.18;

    const archLight = 0.65 + ridgeArch * 0.44;
    const lapMul = 1 - lapShadow * 0.42;
    const grooveMul = 0.56 + grooveMask * 0.44;

    let r = (baseR + tileVar + tileWarmth * 0.7 + (fbmDetail - 0.5) * 12) * archLight * lapMul * grooveMul * patinaMul;
    let g = (baseG + tileVar * 0.92 + tileWarmth * 0.2 + (fbmDetail - 0.5) * 12) * archLight * lapMul * grooveMul * patinaMul;
    let b = (baseB + tileVar * 0.84 - tileWarmth * 0.65 + (fbmDetail - 0.5) * 12) * archLight * lapMul * grooveMul * patinaMul;

    let bump =
      16 +
      ridgeArch * 198 * grooveMask +
      (1 - localY / rowH) * 36 -
      lapShadow * 78 +
      (fbmDetail - 0.5) * 22;

    // Specular roughness contrast: satin-weathered crowns vs matte clay troughs
    let rough: number;
    if (isGlazed) {
      const crownRough = 88 + (1 - fbmPatina) * 48 + (1 - fbmDetail) * 24;
      rough = crownRough + (1 - grooveMask) * 86 + lapShadow * 54;
    } else {
      const crownRough = 148 + (1 - fbmPatina) * 38 + (1 - fbmDetail) * 26;
      rough = crownRough + (1 - grooveMask) * 62 + lapShadow * 44;
    }

    // Subtle rain-moss hints nestled in damp pan troughs even on classic dark_tile (stronger on moss_tile)
    if (isMoss || !isGlazed) {
      const mossThreshold = isMoss ? 0.62 : 0.78;
      const mossPatch = fbmPatina * 0.72 + (1 - grooveMask) * 0.46 + lapShadow * 0.36;
      if (mossPatch > mossThreshold) {
        const m = Math.min(isMoss ? 1 : 0.42, (mossPatch - mossThreshold) / (1 - mossThreshold));
        r = r * (1 - m) + (84 + (fbmDetail - 0.5) * 16) * m;
        g = g * (1 - m) + (116 + (fbmDetail - 0.5) * 20) * m;
        b = b * (1 - m) + (66 + (fbmDetail - 0.5) * 12) * m;
        bump += m * 12;
        rough = rough * (1 - m) + 244 * m;
      }
    }

    out.r = r;
    out.g = g;
    out.b = b;
    out.bump = bump;
    out.rough = rough;
  });
}

// ---------------------------------------------------------------------------
// 3) Stone Plinth, Flagstone Road, Dirt Road, City Wall & Ground PBR Maps
// ---------------------------------------------------------------------------

function buildBluestonePlinthPbr(size: ProceduralTextureSize, maxAniso: number): PbrTextureSet {
  return createSyncedPbrMaps(size, 1.5, 1.5, maxAniso, 0.9, (sx, sy, u, v, out) => {
    const rowH = 42;
    const colW = 84;
    const row = Math.floor(sy / rowH);
    const localY = sy - row * rowH;
    const shiftedX = (sx + (row % 2 === 0 ? 0 : 42)) % 256;
    const col = Math.floor(shiftedX / colW);
    const localX = shiftedX - col * colW;
    const seam = Math.min(localY, rowH - localY, localX, colW - localX);

    const fbmStone = tileFbm(u, v, 8, 4, 1811);
    const fbmPores = tileFbm(u, v, 24, 3, 1907);

    if (seam < 2.2) {
      out.r = 104 + (fbmPores - 0.5) * 14;
      out.g = 100 + (fbmPores - 0.5) * 14;
      out.b = 91 + (fbmPores - 0.5) * 12;
      out.bump = 32 + (seam / 2.2) * 46;
      out.rough = 246;
    } else {
      const blockTint = (hash2(col, row, 193) - 0.5) * 18;
      const micro = (fbmStone - 0.5) * 16 + (fbmPores - 0.5) * 12;
      const bevel = Math.min(1, (seam - 2.2) / 3.4);
      out.r = 148 + blockTint + micro;
      out.g = 143 + blockTint + micro;
      out.b = 132 + blockTint + micro * 0.9;
      out.bump = 136 + bevel * 52 + (fbmStone - 0.5) * 42 + (fbmPores - 0.5) * 32;
      out.rough = 204 - bevel * 14 + (1 - fbmStone) * 30 + (fbmPores - 0.5) * 16;
    }
  });
}

function buildFlagstonePbr(size: ProceduralTextureSize, maxAniso: number): PbrTextureSet {
  return createSyncedPbrMaps(size, 1, 1, maxAniso, 0.92, (sx, sy, u, v, out) => {
    const fbmWarp = tileFbm(u, v, 6, 3, 2011);
    const fbmGrain = tileFbm(u, v, 16, 4, 2111);
    const fbmMoss = tileFbm(u, v, 8, 3, 2207);

    const wy = (sy + (fbmWarp - 0.5) * 4.5 + 256) % 256;
    const rowH = 42.6667;
    const row = Math.floor(wy / rowH);
    const localY = wy - row * rowH;

    const colW = 64;
    const wx = (sx + (row % 2 === 0 ? 0 : 32) + (fbmWarp - 0.5) * 4.5 + 256) % 256;
    const col = Math.floor(wx / colW);
    const localX = wx - col * colW;
    const seam = Math.min(localY, rowH - localY, localX, colW - localX);

    if (seam < 2.8) {
      const mossHit = fbmMoss > 0.48 ? (fbmMoss - 0.48) / 0.52 : 0;
      out.r = 112 * (1 - mossHit * 0.42) + 84 * mossHit * 0.42;
      out.g = 108 * (1 - mossHit * 0.30) + 116 * mossHit * 0.30;
      out.b = 96 * (1 - mossHit * 0.42) + 68 * mossHit * 0.42;
      out.bump = 20 + (seam / 2.8) * 52 + (fbmGrain - 0.5) * 16;
      out.rough = 250;
    } else {
      const slabHash = hash2(col, row, 229);
      const slabWarm = (hash2(col + 17, row + 5, 257) - 0.5) * 14;
      const tone = (slabHash - 0.5) * 28;
      const bevel = Math.min(1, (seam - 2.8) / 4.6);
      const wear = (fbmGrain - 0.5) * 19;
      out.r = 186 + tone + slabWarm * 0.7 + wear;
      out.g = 181 + tone + slabWarm * 0.25 + wear;
      out.b = 169 + tone - slabWarm * 0.55 + wear * 0.9;
      out.bump = 132 + bevel * 62 + (slabHash - 0.5) * 24 + (fbmGrain - 0.5) * 36;
      out.rough = 188 - bevel * 20 + (1 - fbmGrain) * 36;
    }
  });
}

function buildDirtRoadPbr(size: ProceduralTextureSize, maxAniso: number): PbrTextureSet {
  return createSyncedPbrMaps(size, 1, 1, maxAniso, 0.88, (_sx, _sy, u, v, out) => {
    const fbmSoil = tileFbm(u, v, 6, 4, 2309);
    const fbmPebble = tileFbm(u, v, 26, 3, 2411);
    // Subtle worn cart tracks near u=0.32 & u=0.68 with grassy center hint
    const trackL = Math.exp(-Math.pow((u - 0.32) / 0.14, 2));
    const trackR = Math.exp(-Math.pow((u - 0.68) / 0.14, 2));
    const rut = Math.min(1, trackL + trackR);
    const pebble = fbmPebble > 0.74 ? (fbmPebble - 0.74) / 0.26 : 0;

    const tone = (fbmSoil - 0.5) * 24 - rut * 14 + pebble * 24;
    out.r = 186 + tone;
    out.g = 163 + tone * 0.88;
    out.b = 124 + tone * 0.74;
    out.bump = 114 + (fbmSoil - 0.5) * 52 + (fbmPebble - 0.5) * 46 + pebble * 62 - rut * 24;
    out.rough = 226 + (1 - fbmSoil) * 24 - pebble * 22;
  });
}

/**
 * Feathered organic edge alpha map for dirt roads:
 * U = 0 and U = 1 (left/right road edges) fade smoothly to 0 with organic noise warp
 * so earthen trails blend naturally into meadow grass like painted miniature diorama paths.
 */
function createDirtRoadAlphaTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const d = img.data;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const edgeNoise = (tileFbm(u * 0.5, v, 6, 3, 2473) - 0.5) * 0.14;
      const distFromEdge = Math.min(u, 1 - u) + edgeNoise;
      const a = smoothstep(0.02, 0.24, distFromEdge);
      const byte = clampByte(a * 255);
      const idx = (y * w + x) * 4;
      d[idx] = byte;
      d[idx + 1] = byte;
      d[idx + 2] = byte;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildCityWallPbr(
  mat: CityWallMaterial,
  size: ProceduralTextureSize,
  maxAniso: number,
): PbrTextureSet {
  if (mat === 'rammed_earth') {
    return createSyncedPbrMaps(size, 2, 1, maxAniso, 0.95, (_sx, sy, u, v, out) => {
      const fbmLayer = tileFbm(u, v, 5, 4, 2503);
      const fbmGrit = tileFbm(u, v, 22, 3, 2609);
      const bandH = 22;
      const band = Math.floor(sy / bandH);
      const localY = sy - band * bandH;
      const waveDist = Math.min(
        Math.abs(localY + (fbmLayer - 0.5) * 3.2),
        Math.abs(bandH - (localY + (fbmLayer - 0.5) * 3.2)),
      );
      const bandShade = (hash2(band, 5, 271) - 0.5) * 20;

      if (waveDist < 1.6) {
        out.r = 148 + bandShade * 0.4;
        out.g = 124 + bandShade * 0.4;
        out.b = 92 + bandShade * 0.3;
        out.bump = 40 + (waveDist / 1.6) * 48;
        out.rough = 248;
      } else {
        const g = (fbmGrit - 0.5) * 24 + (fbmLayer - 0.5) * 16;
        out.r = 184 + bandShade + g;
        out.g = 158 + bandShade * 0.88 + g * 0.88;
        out.b = 120 + bandShade * 0.72 + g * 0.72;
        out.bump = 136 + (fbmLayer - 0.5) * 52 + (fbmGrit - 0.5) * 56;
        out.rough = 226 + (1 - fbmLayer) * 24;
      }
      applyBaseWallDampness(u, v, 2617, 0.16, out);
    });
  }

  if (mat === 'brick') {
    return createSyncedPbrMaps(size, 2, 1, maxAniso, 0.98, (sx, sy, u, v, out) => {
      const rowH = 18;
      const colW = 36;
      const row = Math.floor(sy / rowH);
      const localY = sy - row * rowH;
      const shiftedX = (sx + (row % 2 === 0 ? 0 : 18)) % 256;
      const col = Math.floor(shiftedX / colW);
      const localX = shiftedX - col * colW;
      const seam = Math.min(localY, rowH - localY, localX, colW - localX);

      const fbm = tileFbm(u, v, 14, 4, 2713);
      if (seam < 1.6) {
        out.r = 86;
        out.g = 90;
        out.b = 96;
        out.bump = 30 + (seam / 1.6) * 42;
        out.rough = 244;
      } else {
        const bh = (hash2(col, row, 283) - 0.5) * 24;
        const bevel = Math.min(1, (seam - 1.6) / 2.6);
        const micro = (fbm - 0.5) * 16;
        out.r = 114 + bh + micro;
        out.g = 119 + bh + micro;
        out.b = 126 + bh + micro;
        out.bump = 134 + bevel * 56 + (fbm - 0.5) * 44;
        out.rough = 204 - bevel * 14 + (1 - fbm) * 32;
      }
      applyBaseWallDampness(u, v, 2719, 0.18, out);
    });
  }

  // stone: Massive ashlar fortress stone blocks
  return createSyncedPbrMaps(size, 2, 1, maxAniso, 1.08, (sx, sy, u, v, out) => {
    const rowH = 34;
    const colW = 54;
    const row = Math.floor(sy / rowH);
    const localY = sy - row * rowH;
    const shiftedX = (sx + (row % 2 === 0 ? 0 : 27)) % 256;
    const col = Math.floor(shiftedX / colW);
    const localX = shiftedX - col * colW;
    const seam = Math.min(localY, rowH - localY, localX, colW - localX);

    const fbm = tileFbm(u, v, 10, 4, 2803);
    const fbmFine = tileFbm(u, v, 24, 3, 2909);

    if (seam < 2.2) {
      out.r = 74;
      out.g = 77;
      out.b = 82;
      out.bump = 24 + (seam / 2.2) * 44;
      out.rough = 248;
    } else {
      const sh = (hash2(col, row, 293) - 0.5) * 28;
      const bevel = Math.min(1, (seam - 2.2) / 4.0);
      const micro = (fbm - 0.5) * 18 + (fbmFine - 0.5) * 12;
      out.r = 104 + sh + micro;
      out.g = 108 + sh + micro;
      out.b = 115 + sh + micro;
      out.bump = 132 + bevel * 62 + (fbm - 0.5) * 48 + (fbmFine - 0.5) * 30;
      out.rough = 194 - bevel * 14 + (1 - fbm) * 36;
    }
    applyBaseWallDampness(u, v, 2917, 0.16, out);
  });
}

function buildOuterFarmlandPbr(size: ProceduralTextureSize, maxAniso: number): PbrTextureSet {
  // Organic Chinese countryside terraced farmland plots (田块与田埂), soft-warped so zero harsh checkerboard
  return createSyncedPbrMaps(size, 26, 26, maxAniso, 0.82, (_sx, _sy, u, v, out) => {
    const fbmBroad = tileFbm(u, v, 3, 4, 3011);
    const fbmPatch = tileFbm(u, v, 7, 3, 3049);
    const fbmFine = tileFbm(u, v, 20, 3, 3109);

    // Gentle organic domain warp keeps field boundaries curving naturally like ancient river-basin plots
    const warpU = (u + (fbmBroad - 0.5) * 0.085 + 1) % 1;
    const warpV = (v + (fbmPatch - 0.5) * 0.085 + 1) % 1;

    // Varied rectangular field subdivision (4 columns x 3 rows per tile, with staggered half-offset rows)
    const rows = 3;
    const rowF = warpV * rows;
    const cellY = Math.floor(rowF) % rows;
    const localV = rowF - Math.floor(rowF);

    const cols = 4;
    const colShift = cellY % 2 === 1 ? 0.38 : 0.0;
    const colF = ((warpU + colShift) % 1) * cols;
    const cellX = Math.floor(colF) % cols;
    const localU = colF - Math.floor(colF);

    // Distance to nearest earthen ridge / field bund (田埂)
    const edgeDist = Math.min(localU, 1 - localU, localV, 1 - localV);
    const bundMask = 1 - smoothstep(0.025, 0.072, edgeDist);

    // Deterministic crop plot palette calibrated around core meadow green so seam remains natural
    const plotHash = hash2(cellX, cellY, 3191);
    const plotTone = hash2(cellX + 7, cellY + 13, 3251);
    let baseR: number;
    let baseG: number;
    let baseB: number;
    if (plotHash < 0.28) {
      // Young paddy shoot green (秧苗青绿 — richer mid-value, zero washed-out glare)
      baseR = 104;
      baseG = 144;
      baseB = 80;
    } else if (plotHash < 0.54) {
      // Warm sunlit wheat-meadow (麦浪浅黄绿)
      baseR = 144;
      baseG = 156;
      baseB = 88;
    } else if (plotHash < 0.78) {
      // Soft mulberry-clover field (桑田苍翠)
      baseR = 114;
      baseG = 148;
      baseB = 92;
    } else {
      // Tilled fallow ochre-loam (休耕熟土)
      baseR = 144;
      baseG = 132;
      baseB = 92;
    }

    // Fine directional plow furrows per plot (horizontal or vertical alternating by plot hash)
    const furrowCoord = plotTone > 0.5 ? localV : localU;
    const furrowWave = Math.sin(furrowCoord * Math.PI * 16 + fbmFine * 1.4) * 0.5 + 0.5;
    const furrowDelta = (furrowWave - 0.5) * 18 * (1 - bundMask);

    const microDelta =
      (fbmPatch - 0.5) * 22 +
      (fbmFine - 0.5) * 16 +
      (plotTone - 0.5) * 14 +
      furrowDelta;

    // Earthen bund color (田埂熟土青草边)
    const bundR = 106 + (fbmFine - 0.5) * 16;
    const bundG = 112 + (fbmFine - 0.5) * 16;
    const bundB = 76 + (fbmFine - 0.5) * 12;

    out.r = (baseR + microDelta) * (1 - bundMask * 0.68) + bundR * (bundMask * 0.68);
    out.g = (baseG + microDelta * 0.94) * (1 - bundMask * 0.68) + bundG * (bundMask * 0.68);
    out.b = (baseB + microDelta * 0.8) * (1 - bundMask * 0.68) + bundB * (bundMask * 0.68);
    out.bump =
      108 +
      furrowWave * 36 * (1 - bundMask) +
      bundMask * 62 +
      (fbmBroad - 0.5) * 42 +
      (fbmFine - 0.5) * 34;
    out.rough = 228 + bundMask * 18 + (1 - fbmBroad) * 18 + (fbmFine - 0.5) * 14;
  });
}

function buildCoreMeadowDetailMaps(size: ProceduralTextureSize, maxAniso: number): DetailPbrMaps {
  const colorCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  colorCanvas.width = bumpCanvas.width = roughCanvas.width = size;
  colorCanvas.height = bumpCanvas.height = roughCanvas.height = size;

  const cCtx = colorCanvas.getContext('2d')!;
  const bCtx = bumpCanvas.getContext('2d')!;
  const rCtx = roughCanvas.getContext('2d')!;
  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const cd = cImg.data;
  const bd = bImg.data;
  const rd = rImg.data;
  const heightBuf = new Float32Array(size * size);
  const invSize = 1 / size;

  for (let y = 0; y < size; y++) {
    const v = y * invSize;
    for (let x = 0; x < size; x++) {
      const u = x * invSize;
      const broad = tileFbm(u, v, 4, 4, 3307);
      const patch = tileFbm(u, v, 9, 3, 3361);
      const blades = tileFbm(u, v, 26, 3, 3407);
      const micro = tileValueNoise(u, v, 48, 3463);
      const clover = tileValueNoise(u, v, 40, 3499);
      const pIdx = y * size + x;
      const idx = pIdx * 4;

      // High-contrast multi-scale painterly grass/clover/loam modulator (prevents pale washed-out ground)
      const soilHint = smoothstep(0.60, 0.88, 1 - broad) * 0.34;
      const lushPatch = smoothstep(0.50, 0.82, patch) * 28;
      const tuftStreak = (tileValueNoise(u * 1.8, v * 0.85, 36, 3533) - 0.5) * 26;
      const bladeTone =
        (blades - 0.5) * 46 +
        (patch - 0.5) * 38 +
        (broad - 0.5) * 32 +
        (micro - 0.5) * 22 +
        tuftStreak;
      const fleck = clover > 0.86 ? 18 : clover < 0.14 ? -22 : 0;
      cd[idx] = clampByte(206 + bladeTone * 0.92 + soilHint * 30 - lushPatch * 0.55 + fleck * 0.85);
      cd[idx + 1] = clampByte(216 + bladeTone * 1.04 - soilHint * 18 + lushPatch * 0.52 + fleck);
      cd[idx + 2] = clampByte(192 + bladeTone * 0.72 - soilHint * 36 - lushPatch * 0.68 + fleck * 0.45);
      cd[idx + 3] = 255;

      const bv = clampByte(
        118 + (broad - 0.5) * 76 + (blades - 0.5) * 94 + (micro - 0.5) * 38 + tuftStreak * 0.9,
      );
      const rv = clampByte(224 + (1 - broad) * 24 + (blades - 0.5) * 24 + soilHint * 28);
      heightBuf[pIdx] = bv / 255;
      bd[idx] = bd[idx + 1] = bd[idx + 2] = bv;
      bd[idx + 3] = 255;
      rd[idx] = rd[idx + 1] = rd[idx + 2] = rv;
      rd[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normalCanvas = buildSobelNormalCanvas(heightBuf, size, 1.38);

  return {
    map: configureTexture(colorCanvas, true, 18, 18, maxAniso),
    normalMap: configureTexture(normalCanvas, false, 18, 18, maxAniso),
    bumpMap: configureTexture(bumpCanvas, false, 18, 18, maxAniso),
    roughnessMap: configureTexture(roughCanvas, false, 18, 18, maxAniso),
  };
}

/**
 * Aged architectural cedar/pine timber grain for columns, beams, lintels, brackets, and soffits.
 */
function buildWoodTimberPbr(size: ProceduralTextureSize, maxAniso: number): PbrTextureSet {
  return createSyncedPbrMaps(size, 1.4, 1.8, maxAniso, 0.96, (_sx, _sy, u, v, out) => {
    const warp = tileFbm(u * 2, v * 0.6, 5, 3, 3613);
    const fiber = tileFbm(u * 6, v * 0.5, 8, 4, 3671);
    const micro = tileFbm(u * 10, v * 1.4, 12, 3, 3727);
    const ringCoord = u * 11.0 + warp * 2.8 + fiber * 0.85;
    const rings = Math.pow(Math.sin(ringCoord * Math.PI) * 0.5 + 0.5, 1.35);
    const fineCrevice = fiber < 0.24 ? (0.24 - fiber) * 110 : 0;

    const tone = (rings - 0.5) * 28 + (fiber - 0.5) * 18 + (micro - 0.5) * 11 - fineCrevice * 0.25;
    out.r = 104 + tone;
    out.g = 66 + tone * 0.72;
    out.b = 39 + tone * 0.5;
    out.bump = 136 + (rings - 0.5) * 62 + (fiber - 0.5) * 44 + (micro - 0.5) * 24 - fineCrevice;
    out.rough = 198 + (1 - rings) * 26 + (1 - fiber) * 22 + fineCrevice * 0.35;
  });
}

/**
 * Traditional cinnabar lacquered architectural door & gate wood with vertical plank joinery and satin polish.
 */
function buildLacquerWoodPbr(size: ProceduralTextureSize, maxAniso: number): PbrTextureSet {
  return createSyncedPbrMaps(size, 1.2, 1.2, maxAniso, 0.88, (sx, _sy, u, v, out) => {
    const plankW = 42.6667;
    const plank = Math.floor(sx / plankW);
    const localX = sx - plank * plankW;
    const seamDist = Math.min(localX, plankW - localX);

    const fiber = tileFbm(u * 5, v * 0.6, 8, 4, 3821);
    const lacquerCoat = tileFbm(u, v, 5, 3, 3889);
    const plankShift = (hash2(plank, 9, 3917) - 0.5) * 12;

    if (seamDist < 1.8) {
      const t = seamDist / 1.8;
      out.r = 76 + plankShift * 0.4;
      out.g = 22 + plankShift * 0.2;
      out.b = 22 + plankShift * 0.2;
      out.bump = 24 + t * 52;
      out.rough = 242;
    } else {
      const bevel = Math.min(1, (seamDist - 1.8) / 2.6);
      const streak = (fiber - 0.5) * 16 + (lacquerCoat - 0.5) * 14 + plankShift;
      out.r = 144 + streak;
      out.g = 40 + streak * 0.36;
      out.b = 42 + streak * 0.38;
      out.bump = 138 + bevel * 52 + (fiber - 0.5) * 34 + (lacquerCoat - 0.5) * 16;
      // Satin brushed lacquer on plank faces, matte patina tucked into recessed seams
      out.rough = 128 - bevel * 14 + (1 - lacquerCoat) * 36 + (1 - fiber) * 20;
    }
  });
}

/**
 * Hanbaiyu (汉白玉) carved marble with soft cloudy mineral veins and subtle ashlar joints.
 */
function buildWhiteMarblePbr(size: ProceduralTextureSize, maxAniso: number): PbrTextureSet {
  return createSyncedPbrMaps(size, 1.4, 1.4, maxAniso, 0.56, (sx, sy, u, v, out) => {
    const rowH = 64;
    const colW = 128;
    const row = Math.floor(sy / rowH);
    const localY = sy - row * rowH;
    const shiftedX = (sx + (row % 2 === 0 ? 0 : 64)) % 256;
    const col = Math.floor(shiftedX / colW);
    const localX = shiftedX - col * colW;
    const seam = Math.min(localY, rowH - localY, localX, colW - localX);

    const cloud = tileFbm(u, v, 4, 4, 4007);
    const fine = tileFbm(u, v, 18, 3, 4057);
    const veinWave = Math.abs(Math.sin((u * 2.2 + v * 1.4 + cloud * 1.35) * Math.PI * 2));
    const vein = Math.pow(1 - veinWave, 4.5);
    const blockTint = (hash2(col, row, 4091) - 0.5) * 8;

    if (seam < 1.5) {
      const t = seam / 1.5;
      out.r = 188 + blockTint * 0.4;
      out.g = 182 + blockTint * 0.4;
      out.b = 171 + blockTint * 0.4;
      out.bump = 56 + t * 52;
      out.rough = 228;
    } else {
      const bevel = Math.min(1, (seam - 1.5) / 2.6);
      const wash = (cloud - 0.5) * 14 + (fine - 0.5) * 8 + blockTint - vein * 22;
      out.r = 230 + wash;
      out.g = 225 + wash * 0.96;
      out.b = 214 + wash * 0.9 + vein * 4;
      out.bump = 154 + bevel * 34 + (fine - 0.5) * 24 - vein * 18;
      out.rough = 156 - bevel * 14 + (1 - cloud) * 30 + vein * 24;
    }
  });
}

// ---------------------------------------------------------------------------
// 4) Procedural Seamless Water Wave Normal Map & Warm-Glow Sprite Texture
// ---------------------------------------------------------------------------

function buildWaterWaveNormalMap(
  size: ProceduralTextureSize,
  maxAniso: number,
): THREE.CanvasTexture {
  const heightBuf = new Float32Array(size * size);
  const tau = Math.PI * 2;

  // Periodic multi-directional capillary water waves + sharpened trochoid ridges + tileable FBM
  // High normal relief ensures ripples read unmistakably from default 35-45° view
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const s1 = Math.sin(tau * (2 * u + 3 * v));
      const s2 = Math.cos(tau * (4 * u - 2 * v + 0.19));
      const s3 = Math.sin(tau * (3 * u - 5 * v + 0.43));
      const s4 = Math.cos(tau * (7 * u + 6 * v + 0.67));
      const s5 = Math.sin(tau * (11 * u - 9 * v + 0.11));
      const ridge1 = (s1 + 0.42 * s1 * Math.abs(s1)) * 0.25;
      const ridge2 = (s2 + 0.34 * s2 * Math.abs(s2)) * 0.19;
      const ridge3 = s3 * 0.16 + s4 * 0.10 + s5 * 0.055;
      const f = (tileFbm(u, v, 6, 3, 4127) - 0.5) * 0.26;
      heightBuf[y * size + x] = clamp01(0.5 + ridge1 + ridge2 + ridge3 + f);
    }
  }

  const normalCanvas = buildSobelNormalCanvas(heightBuf, size, 2.75);
  return configureTexture(normalCanvas, false, 1, 1, maxAniso);
}

function buildWarmGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 232, 168, 0.95)');
  grad.addColorStop(0.24, 'rgba(255, 182, 94, 0.62)');
  grad.addColorStop(0.55, 'rgba(255, 148, 62, 0.22)');
  grad.addColorStop(1.0, 'rgba(255, 130, 44, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// 5) Grounded Wall-Root Contact AO Textures (Deepened Soft Contact Shadows)
// ---------------------------------------------------------------------------

/**
 * Single-sided wall-base contact AO gradient (gentle, smooth feathered falloff — zero hard rectangular border):
 * - v = 0 (inner edge tucked under plinth): soft warm-umber crevice AO (peak alpha ~ 0.42)
 * - v -> 1 (outer edge): smooth cubic-Gaussian fade cleanly to 0 before edge
 */
function createEdgeContactAoTexture(): THREE.CanvasTexture {
  const w = 16;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const d = img.data;

  for (let y = 0; y < h; y++) {
    const t = y / (h - 1);
    const clampedT = Math.min(1, t / 0.90);
    // Warm-umber soft crevice AO hugging wall base, feathers invisibly into meadow
    const smooth = Math.pow(1 - clampedT, 3.2) * Math.exp(-1.9 * clampedT * clampedT);
    const alpha = clampByte(smooth * 154);
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      d[idx] = 28;
      d[idx + 1] = 24;
      d[idx + 2] = 18;
      d[idx + 3] = alpha;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Bilateral wall-root contact AO texture with smooth 2D capsule end-cap feathering:
 * - v = 0.5 (wall base centerline): subtle soft ambient occlusion
 * - v = 0/1 & u = 0/1: all four edges feather cleanly to 0 (eliminates hard rectangular strips)
 */
function createBilateralContactAoTexture(): THREE.CanvasTexture {
  const w = 64;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const d = img.data;

  for (let y = 0; y < h; y++) {
    const distV = Math.abs(y / (h - 1) - 0.5) * 2;
    const edgeV = Math.min(1, Math.max(0, (distV - 0.14) / 0.8));
    const falloffV = Math.pow(1 - edgeV, 2.5) * Math.exp(-0.95 * edgeV * edgeV);
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      // Smooth longitudinal capsule taper on both ends (0..0.14 and 0.86..1.0)
      const endDist = Math.min(u, 1 - u);
      const endFade = smoothstep(0.0, 0.14, endDist);
      const alpha = clampByte(falloffV * endFade * 118);
      const idx = (y * w + x) * 4;
      d[idx] = 30;
      d[idx + 1] = 26;
      d[idx + 2] = 20;
      d[idx + 3] = alpha;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Soft Gaussian radial contact AO disc for trees, bridges, towers, terraces, arches, wells, lions. */
function createRadialContactAoTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const half = (size - 1) * 0.5;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const dist = Math.min(1, Math.hypot(dx, dy));
      const edgeFade = Math.pow(Math.max(0, 1 - dist), 1.85);
      const gauss = Math.exp(-2.4 * dist * dist);
      const idx = (y * size + x) * 4;
      d[idx] = 30;
      d[idx + 1] = 26;
      d[idx + 2] = 19;
      d[idx + 3] = clampByte(edgeFade * gauss * 128);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Shared Cached PBR Texture Library (Supports Live 128/256/512 Tier Switching)
// ---------------------------------------------------------------------------

export class PbrTextureLibrary {
  private readonly maxAniso: number;
  private textureSize: ProceduralTextureSize;
  private wallCache = new Map<WallPaintStyle, PbrTextureSet>();
  private roofCache = new Map<RoofPaintStyle, PbrTextureSet>();
  private cityWallCache = new Map<CityWallMaterial, PbrTextureSet>();
  private bluestonePlinth: PbrTextureSet | null = null;
  private flagstone: PbrTextureSet | null = null;
  private dirtRoad: PbrTextureSet | null = null;
  private outerFarmland: PbrTextureSet | null = null;
  private coreMeadowDetail: DetailPbrMaps | null = null;
  private woodTimber: PbrTextureSet | null = null;
  private lacquerWood: PbrTextureSet | null = null;
  private whiteMarble: PbrTextureSet | null = null;
  private waterWaveNormal: THREE.CanvasTexture | null = null;
  private warmGlowSprite: THREE.CanvasTexture | null = null;
  private edgeContactAo: THREE.CanvasTexture | null = null;
  private bilateralContactAo: THREE.CanvasTexture | null = null;
  private radialContactAo: THREE.CanvasTexture | null = null;
  private dirtRoadAlpha: THREE.CanvasTexture | null = null;

  constructor(maxAniso: number, textureSize: ProceduralTextureSize = 256) {
    this.maxAniso = maxAniso;
    this.textureSize = textureSize;
  }

  public getTextureSize(): ProceduralTextureSize {
    return this.textureSize;
  }

  /**
   * Rebuilds resolution-dependent procedural PBR caches cleanly when switching quality tiers.
   * Returns `true` if textures were regenerated and materials should re-bind their map references.
   */
  public setTextureSize(nextSize: ProceduralTextureSize): boolean {
    if (this.textureSize === nextSize) return false;
    this.disposeScalableCaches();
    this.textureSize = nextSize;
    return true;
  }

  public getWallPaintPbr(style: WallPaintStyle): PbrTextureSet {
    let set = this.wallCache.get(style);
    if (!set) {
      set = buildWallPaintPbr(style, this.textureSize, this.maxAniso);
      this.wallCache.set(style, set);
    }
    return set;
  }

  public getRoofPaintPbr(style: RoofPaintStyle): PbrTextureSet {
    let set = this.roofCache.get(style);
    if (!set) {
      set = buildRoofPaintPbr(style, this.textureSize, this.maxAniso);
      this.roofCache.set(style, set);
    }
    return set;
  }

  public getCityWallPbr(mat: CityWallMaterial): PbrTextureSet {
    let set = this.cityWallCache.get(mat);
    if (!set) {
      set = buildCityWallPbr(mat, this.textureSize, this.maxAniso);
      this.cityWallCache.set(mat, set);
    }
    return set;
  }

  public getBluestonePlinthPbr(): PbrTextureSet {
    if (!this.bluestonePlinth) {
      this.bluestonePlinth = buildBluestonePlinthPbr(this.textureSize, this.maxAniso);
    }
    return this.bluestonePlinth;
  }

  public getFlagstonePbr(): PbrTextureSet {
    if (!this.flagstone) {
      this.flagstone = buildFlagstonePbr(this.textureSize, this.maxAniso);
    }
    return this.flagstone;
  }

  public getDirtRoadPbr(): PbrTextureSet {
    if (!this.dirtRoad) {
      this.dirtRoad = buildDirtRoadPbr(this.textureSize, this.maxAniso);
    }
    return this.dirtRoad;
  }

  public getOuterFarmlandPbr(): PbrTextureSet {
    if (!this.outerFarmland) {
      this.outerFarmland = buildOuterFarmlandPbr(this.textureSize, this.maxAniso);
    }
    return this.outerFarmland;
  }

  public getCoreMeadowDetailMaps(): DetailPbrMaps {
    if (!this.coreMeadowDetail) {
      this.coreMeadowDetail = buildCoreMeadowDetailMaps(this.textureSize, this.maxAniso);
    }
    return this.coreMeadowDetail;
  }

  public getWoodTimberPbr(): PbrTextureSet {
    if (!this.woodTimber) {
      this.woodTimber = buildWoodTimberPbr(this.textureSize, this.maxAniso);
    }
    return this.woodTimber;
  }

  public getLacquerWoodPbr(): PbrTextureSet {
    if (!this.lacquerWood) {
      this.lacquerWood = buildLacquerWoodPbr(this.textureSize, this.maxAniso);
    }
    return this.lacquerWood;
  }

  public getWhiteMarblePbr(): PbrTextureSet {
    if (!this.whiteMarble) {
      this.whiteMarble = buildWhiteMarblePbr(this.textureSize, this.maxAniso);
    }
    return this.whiteMarble;
  }

  public getWaterWaveNormalMap(): THREE.CanvasTexture {
    if (!this.waterWaveNormal) {
      this.waterWaveNormal = buildWaterWaveNormalMap(this.textureSize, this.maxAniso);
    }
    return this.waterWaveNormal;
  }

  public getWarmGlowSpriteTexture(): THREE.CanvasTexture {
    if (!this.warmGlowSprite) {
      this.warmGlowSprite = buildWarmGlowSpriteTexture();
    }
    return this.warmGlowSprite;
  }

  public getEdgeContactAoTexture(): THREE.CanvasTexture {
    if (!this.edgeContactAo) {
      this.edgeContactAo = createEdgeContactAoTexture();
    }
    return this.edgeContactAo;
  }

  public getBilateralContactAoTexture(): THREE.CanvasTexture {
    if (!this.bilateralContactAo) {
      this.bilateralContactAo = createBilateralContactAoTexture();
    }
    return this.bilateralContactAo;
  }

  public getRadialContactAoTexture(): THREE.CanvasTexture {
    if (!this.radialContactAo) {
      this.radialContactAo = createRadialContactAoTexture();
    }
    return this.radialContactAo;
  }

  public getDirtRoadAlphaTexture(): THREE.CanvasTexture {
    if (!this.dirtRoadAlpha) {
      this.dirtRoadAlpha = createDirtRoadAlphaTexture();
    }
    return this.dirtRoadAlpha;
  }

  private disposeSet(set: PbrTextureSet | null): void {
    if (!set) return;
    set.map.dispose();
    set.normalMap.dispose();
    set.bumpMap.dispose();
    set.roughnessMap.dispose();
  }

  private disposeScalableCaches(): void {
    this.wallCache.forEach((s) => this.disposeSet(s));
    this.wallCache.clear();
    this.roofCache.forEach((s) => this.disposeSet(s));
    this.roofCache.clear();
    this.cityWallCache.forEach((s) => this.disposeSet(s));
    this.cityWallCache.clear();
    this.disposeSet(this.bluestonePlinth);
    this.bluestonePlinth = null;
    this.disposeSet(this.flagstone);
    this.flagstone = null;
    this.disposeSet(this.dirtRoad);
    this.dirtRoad = null;
    this.disposeSet(this.outerFarmland);
    this.outerFarmland = null;
    this.disposeSet(this.woodTimber);
    this.woodTimber = null;
    this.disposeSet(this.lacquerWood);
    this.lacquerWood = null;
    this.disposeSet(this.whiteMarble);
    this.whiteMarble = null;
    if (this.coreMeadowDetail) {
      this.coreMeadowDetail.map.dispose();
      this.coreMeadowDetail.normalMap.dispose();
      this.coreMeadowDetail.bumpMap.dispose();
      this.coreMeadowDetail.roughnessMap.dispose();
      this.coreMeadowDetail = null;
    }
    if (this.waterWaveNormal) {
      this.waterWaveNormal.dispose();
      this.waterWaveNormal = null;
    }
  }

  public dispose(): void {
    this.disposeScalableCaches();
    this.waterWaveNormal?.dispose();
    this.warmGlowSprite?.dispose();
    this.edgeContactAo?.dispose();
    this.bilateralContactAo?.dispose();
    this.radialContactAo?.dispose();
    this.dirtRoadAlpha?.dispose();
    this.waterWaveNormal = null;
    this.warmGlowSprite = null;
    this.edgeContactAo = null;
    this.bilateralContactAo = null;
    this.radialContactAo = null;
    this.dirtRoadAlpha = null;
  }
}
