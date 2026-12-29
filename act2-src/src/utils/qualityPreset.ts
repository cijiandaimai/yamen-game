/**
 * Act 2 Visual Quality & Performance 3-Tier Preset System
 * Dedicated storage key: `yamenAct2QualityV1` (strictly isolated from county save / sig / BGM / UI layout keys).
 */

export type QualityTier = 'low' | 'mid' | 'high';

export const QUALITY_STORAGE_KEY = 'yamenAct2QualityV1';

export interface QualityPresetConfig {
  tier: QualityTier;
  label: string;
  shortDesc: string;
  dprCap: number;
  shadows: boolean;
  shadowMapSize: number;
  shadowRadius: number;
  shadowFrustum: number;
  textureSize: 128 | 256 | 512;
  bloom: boolean;
  bloomThreshold: number;
  bloomStrength: number;
  bloomRadius: number;
  glowSprites: boolean;
  maxParticles: number;
  glassMode: 'low' | 'mid' | 'high';
  waterQuality: 'low' | 'mid' | 'high';
  waterWaveOctaves: 1 | 2 | 3;
  waterVertexWaves: boolean;
  waterFoamDetail: 0 | 1 | 2;
  waterSparkleBoost: number;
}

export const QUALITY_PRESETS: Record<QualityTier, QualityPresetConfig> = {
  low: {
    tier: 'low',
    label: '流畅',
    shortDesc: '省电流畅 · 软渲染自动档',
    dprCap: 1.0,
    shadows: false,
    shadowMapSize: 0,
    shadowRadius: 0,
    shadowFrustum: 40,
    textureSize: 128,
    bloom: false,
    bloomThreshold: 0.88,
    bloomStrength: 0,
    bloomRadius: 0,
    glowSprites: false,
    maxParticles: 0,
    glassMode: 'low',
    waterQuality: 'low',
    waterWaveOctaves: 1,
    waterVertexWaves: false,
    waterFoamDetail: 0,
    waterSparkleBoost: 0.72,
  },
  mid: {
    tier: 'mid',
    label: '均衡',
    shortDesc: '手机推荐 · 柔和阴影+双层水波',
    dprCap: 1.5,
    shadows: true,
    shadowMapSize: 1024,
    shadowRadius: 2.8,
    shadowFrustum: 42,
    textureSize: 256,
    bloom: false,
    bloomThreshold: 0.88,
    bloomStrength: 0,
    bloomRadius: 0,
    glowSprites: true,
    maxParticles: 40,
    glassMode: 'mid',
    waterQuality: 'mid',
    waterWaveOctaves: 2,
    waterVertexWaves: false,
    waterFoamDetail: 1,
    waterSparkleBoost: 1.0,
  },
  high: {
    tier: 'high',
    label: '精致',
    shortDesc: '桌面/旗舰 · 512材质+精致水波+轻Bloom',
    dprCap: 2.0,
    shadows: true,
    shadowMapSize: 2048,
    shadowRadius: 3.4,
    shadowFrustum: 50,
    textureSize: 512,
    bloom: true,
    bloomThreshold: 0.88,
    bloomStrength: 0.22,
    bloomRadius: 0.45,
    glowSprites: true,
    maxParticles: 80,
    glassMode: 'high',
    waterQuality: 'high',
    waterWaveOctaves: 3,
    waterVertexWaves: true,
    waterFoamDetail: 2,
    waterSparkleBoost: 1.32,
  },
};

export interface QualityDetectHints {
  isSoftwareWebGL: boolean;
  isTouchOrMobile?: boolean;
  hardwareConcurrency?: number;
  deviceMemory?: number;
  viewportWidth?: number;
}

export function detectDefaultQualityTier(hints: QualityDetectHints): QualityTier {
  if (hints.isSoftwareWebGL) return 'low';
  const cores = hints.hardwareConcurrency ?? 8;
  const mem = hints.deviceMemory ?? 8;
  const width = hints.viewportWidth ?? 1280;
  const isMobile = Boolean(hints.isTouchOrMobile) || width < 820;
  if (cores <= 2 || mem <= 2) return 'low';
  if (isMobile || cores <= 4 || mem <= 4) return 'mid';
  return 'high';
}

export function detectBrowserQualityTier(isSoftwareWebGL: boolean): QualityTier {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return isSoftwareWebGL ? 'low' : 'high';
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  const isTouchOrMobile =
    /iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent || '') ||
    (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);
  return detectDefaultQualityTier({
    isSoftwareWebGL,
    isTouchOrMobile,
    hardwareConcurrency: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : undefined,
    deviceMemory: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : undefined,
    viewportWidth: window.innerWidth,
  });
}

export function isValidQualityTier(v: unknown): v is QualityTier {
  return v === 'low' || v === 'mid' || v === 'high';
}

export function readSavedQualityTier(): QualityTier | null {
  try {
    const raw = window.localStorage.getItem(QUALITY_STORAGE_KEY);
    if (!raw) return null;
    if (isValidQualityTier(raw)) return raw;
    const parsed = JSON.parse(raw) as { tier?: unknown };
    return isValidQualityTier(parsed?.tier) ? parsed.tier : null;
  } catch {
    return null;
  }
}

export function writeSavedQualityTier(tier: QualityTier): void {
  try {
    window.localStorage.setItem(QUALITY_STORAGE_KEY, JSON.stringify({ v: 1, tier }));
  } catch {
    // Ignore private-mode storage restrictions
  }
}

export function resolveInitialQualityTier(isSoftwareWebGL: boolean): QualityTier {
  const saved = readSavedQualityTier();
  if (saved) {
    // Force software WebGL into safe low tier unless user explicitly clicks a tier later?
    // Respect explicit user choice, except auto-detect defaults software WebGL to low.
    return saved;
  }
  return detectBrowserQualityTier(isSoftwareWebGL);
}

/**
 * Syncs root HTML glass blur classes with the active quality tier:
 * - low or software WebGL -> `low-fx-glass` (backdrop-filter: none)
 * - mid -> `mid-fx-glass` (backdrop-filter: blur(6px))
 * - high -> default `.xuan-glass` (backdrop-filter: blur(8px))
 */
export function applyQualityGlassClass(tier: QualityTier, isSoftwareWebGL: boolean): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const useLow = isSoftwareWebGL || tier === 'low';
  const useMid = !useLow && tier === 'mid';
  root.classList.toggle('low-fx-glass', useLow);
  root.classList.toggle('mid-fx-glass', useMid);
}
