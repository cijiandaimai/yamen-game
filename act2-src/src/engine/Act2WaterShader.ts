import * as THREE from 'three';
import type { SeasonPreset, TimeOfDayPreset } from '../types/act2';
import type { QualityTier } from '../utils/qualityPreset';
import { QUALITY_PRESETS } from '../utils/qualityPreset';
import {
  TERRAIN_CORE_HALF,
  TERRAIN_GRID_RES,
  WATER_LEVEL_Y,
  type TerrainHeightField,
} from './Act2DioramaData';

export interface WaterMoodPalette {
  shallowColor: string;
  deepColor: string;
  foamColor: string;
  bankReflectColor: string;
  sunSpecColor: string;
  flowSpeed: number;
  rippleStrength: number;
  reflectStrength: number;
  specIntensity: number;
  foamIntensity: number;
  winterIce: number;
  causticStrength: number;
}

/**
 * Pure day/night × 4-season water mood palette (16 combinations).
 * Tuned to harmonize with Act 2 ink-wash landscape, sky dome, and ACES Filmic tone mapping.
 */
export function getWaterMoodPalette(
  time: TimeOfDayPreset,
  season: SeasonPreset,
): WaterMoodPalette {
  // Base seasonal tint & dynamics
  let shallowColor = '#5ab4ad';
  let deepColor = '#1e5b6e';
  let foamColor = '#eff8f6';
  let bankReflectColor = '#3f634c';
  let flowSpeed = 1.05;
  let winterIce = 0.0;
  let causticStrength = 0.32;

  if (season === 'spring') {
    shallowColor = '#66bfb2';
    deepColor = '#215f6e';
    foamColor = '#f4fbf9';
    bankReflectColor = '#4a6e50';
    flowSpeed = 1.04;
    causticStrength = 0.42;
  } else if (season === 'summer') {
    shallowColor = '#3ea396';
    deepColor = '#144d5d';
    foamColor = '#f2faf8';
    bankReflectColor = '#2d533c';
    flowSpeed = 1.16;
    causticStrength = 0.48;
  } else if (season === 'autumn') {
    shallowColor = '#5a8f82';
    deepColor = '#1f4652';
    foamColor = '#f0ece2';
    bankReflectColor = '#625937';
    flowSpeed = 0.94;
    causticStrength = 0.34;
  } else {
    // Winter: crisp icy-jade center channel with frosty crystalline shore rim and calmer current
    shallowColor = '#84aebc';
    deepColor = '#284c60';
    foamColor = '#eaf4fb';
    bankReflectColor = '#748898';
    flowSpeed = 0.48;
    winterIce = 1.0;
    causticStrength = 0.18;
  }

  // Time-of-day atmospheric modulation (soft miniature reflections, glare-free across all 4 times)
  if (time === 'dawn') {
    return {
      shallowColor: season === 'winter' ? '#8eb2c4' : shallowColor,
      deepColor: season === 'winter' ? '#2e4f64' : '#225061',
      foamColor: '#f6eee6',
      bankReflectColor: season === 'winter' ? '#7c8ea0' : '#425855',
      sunSpecColor: '#ffe3c0',
      flowSpeed,
      rippleStrength: season === 'winter' ? 0.94 : 1.18,
      reflectStrength: 0.66,
      specIntensity: 0.98,
      foamIntensity: season === 'winter' ? 0.74 : 0.84,
      winterIce,
      causticStrength: causticStrength * 0.88,
    };
  }

  if (time === 'day') {
    return {
      shallowColor: season === 'spring' ? '#4ca399' : shallowColor,
      deepColor: season === 'spring' ? '#195261' : deepColor,
      foamColor,
      bankReflectColor,
      sunSpecColor: '#fff5df',
      flowSpeed: Math.max(flowSpeed, season === 'winter' ? 0.48 : 1.04),
      rippleStrength: season === 'winter' ? 0.98 : 1.24,
      reflectStrength: 0.64,
      specIntensity: 1.04,
      foamIntensity: season === 'winter' ? 0.82 : 0.88,
      winterIce,
      causticStrength,
    };
  }

  if (time === 'sunset') {
    return {
      shallowColor: season === 'winter' ? '#829db2' : '#588884',
      deepColor: season === 'winter' ? '#243a54' : '#1e354c',
      foamColor: '#fae4ca',
      bankReflectColor: season === 'winter' ? '#70646a' : '#53443a',
      sunSpecColor: '#ffa564',
      flowSpeed,
      rippleStrength: season === 'winter' ? 0.94 : 1.20,
      reflectStrength: 0.74,
      specIntensity: 1.18,
      foamIntensity: season === 'winter' ? 0.76 : 0.84,
      winterIce,
      causticStrength: causticStrength * 0.74,
    };
  }

  // Night: moonlit deep indigo-jade water with silvery moonlight shimmer & warm lantern reflection hint
  return {
    shallowColor: season === 'winter' ? '#3d5c73' : '#1b3f4e',
    deepColor: season === 'winter' ? '#132236' : '#0c1c2c',
    foamColor: '#82a0ba',
    bankReflectColor: '#162436',
    sunSpecColor: '#b7d4ff',
    flowSpeed: flowSpeed * 0.88,
    rippleStrength: season === 'winter' ? 0.92 : 1.14,
    reflectStrength: 0.72,
    specIntensity: 1.05,
    foamIntensity: season === 'winter' ? 0.65 : 0.64,
    winterIce,
    causticStrength: 0.10,
  };
}

export const WATER_DEPTH_MAX_METERS = 1.35;
/**
 * Signed water depth packing range in uDepthMap.r:
 * signedDepth = WATER_LEVEL_Y - terrainHeight, mapped linearly from
 * [WATER_SIGNED_DEPTH_MIN, WATER_SIGNED_DEPTH_MIN + WATER_SIGNED_DEPTH_SPAN] -> [0, 1].
 * Linear signed encoding preserves the exact waterline crossing under GPU bilinear filtering
 * with zero dry-bank clamping bias or sawtooth shoreline bleed.
 */
export const WATER_SIGNED_DEPTH_MIN = -0.8;
export const WATER_SIGNED_DEPTH_SPAN = 2.2;

/**
 * Packs exact per-cell signed water depth, shallow shelf mask, and smoothed bank-tangent flow direction
 * directly from TerrainHeightField into a 129×129 RGBA DataTexture (64KB, zero render passes).
 *
 * Channels:
 * - R: signed water depth mapped linearly from [-0.80m, +1.40m] -> [0, 255]
 * - G: shallow shore proximity mask (0 on dry land, smooth bell in shallow water)
 * - B: smoothed flowDir.x mapped from [-1, 1] -> [0, 255]
 * - A: smoothed flowDir.z mapped from [-1, 1] -> [0, 255]
 */
export function buildWaterDepthFlowTexture(
  terrain: TerrainHeightField,
  existing?: THREE.DataTexture | null,
): THREE.DataTexture {
  const size = terrain.res + 1;
  const data =
    existing && existing.image && existing.image.width === size && existing.image.height === size
      ? (existing.image.data as Uint8Array)
      : new Uint8Array(size * size * 4);

  const heights = terrain.heights;
  // Default downstream drift (North-East -> South-West curving smoothly past the County Yamen)
  const prefFx = -0.68;
  const prefFz = 0.73;

  const rawFx = new Float32Array(size * size);
  const rawFz = new Float32Array(size * size);

  for (let iz = 0; iz < size; iz++) {
    const izPrev = Math.max(0, iz - 1);
    const izNext = Math.min(size - 1, iz + 1);
    for (let ix = 0; ix < size; ix++) {
      const ixPrev = Math.max(0, ix - 1);
      const ixNext = Math.min(size - 1, ix + 1);

      const idx = iz * size + ix;
      const h = heights[idx];
      // Signed depth relative to exact WATER_LEVEL_Y (negative on dry bank, positive inside channel)
      const signedDepth = WATER_LEVEL_Y - h;
      const packedSigned = Math.max(
        0,
        Math.min(1, (signedDepth - WATER_SIGNED_DEPTH_MIN) / WATER_SIGNED_DEPTH_SPAN),
      );
      const positiveNormDepth = Math.max(0, Math.min(1, signedDepth / WATER_DEPTH_MAX_METERS));

      // Smooth shallow shelf mask (0 on dry land, peaks softly inside shallow shelf)
      const shoreBand =
        signedDepth > 0
          ? Math.max(0, Math.min(1, 1 - positiveNormDepth / 0.42))
          : 0;

      // Local bank-tangent flow direction derived from terrain height gradient rotated 90°
      const dhdx = heights[iz * size + ixNext] - heights[iz * size + ixPrev];
      const dhdz = heights[izNext * size + ix] - heights[izPrev * size + ix];
      const gradLen = Math.hypot(dhdx, dhdz);

      let fx = prefFx;
      let fz = prefFz;
      if (gradLen > 0.025) {
        let tx = -dhdz / gradLen;
        let tz = dhdx / gradLen;
        if (tx * prefFx + tz * prefFz < 0) {
          tx = -tx;
          tz = -tz;
        }
        const bx = tx * 0.64 + prefFx * 0.36;
        const bz = tz * 0.64 + prefFz * 0.36;
        const bLen = Math.hypot(bx, bz) || 1;
        fx = bx / bLen;
        fz = bz / bLen;
      }

      rawFx[idx] = fx;
      rawFz[idx] = fz;

      const o = idx * 4;
      data[o] = Math.round(packedSigned * 255);
      data[o + 1] = Math.round(shoreBand * 255);
    }
  }

  // Light 3×3 spatial smoothing on flow vectors so curved banks never create abrupt tangent seams
  for (let iz = 0; iz < size; iz++) {
    const z0 = Math.max(0, iz - 1);
    const z1 = Math.min(size - 1, iz + 1);
    for (let ix = 0; ix < size; ix++) {
      const x0 = Math.max(0, ix - 1);
      const x1 = Math.min(size - 1, ix + 1);
      let sx = 0;
      let sz = 0;
      let wSum = 0;
      for (let nz = z0; nz <= z1; nz++) {
        for (let nx = x0; nx <= x1; nx++) {
          const w = nx === ix && nz === iz ? 2 : 1;
          const nIdx = nz * size + nx;
          sx += rawFx[nIdx] * w;
          sz += rawFz[nIdx] * w;
          wSum += w;
        }
      }
      const len = Math.hypot(sx, sz) || wSum || 1;
      const fx = sx / len;
      const fz = sz / len;
      const o = (iz * size + ix) * 4;
      data[o + 2] = Math.round((fx * 0.5 + 0.5) * 255);
      data[o + 3] = Math.round((fz * 0.5 + 0.5) * 255);
    }
  }

  if (existing && existing.image && existing.image.width === size) {
    existing.needsUpdate = true;
    return existing;
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const WATER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uFlowSpeed;
  uniform float uQualityLevel;
  uniform float uCoreHalf;
  uniform sampler2D uDepthMap;

  varying vec3 vWorldPos;
  varying vec2 vMapUv;
  varying float vFogDepth;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    // Exact UV matching TerrainHeightField [-TERRAIN_CORE_HALF, +TERRAIN_CORE_HALF]
    vec2 mapUv = (worldPos.xz + vec2(uCoreHalf)) / (uCoreHalf * 2.0);
    vMapUv = mapUv;

    // Gentle real-time vertex wave undulation on High tier, strictly pinned to 0 across shoreline shelf
    // so water vertices never dip into or z-fight with sloped riverbanks.
    if (uQualityLevel >= 1.5) {
      float packedSigned = texture2D(uDepthMap, clamp(mapUv, 0.0, 1.0)).r;
      float signedDepth = packedSigned * 2.2 - 0.8;
      float depth = clamp(signedDepth / 1.35, 0.0, 1.0);
      float waveMask = smoothstep(0.20, 0.56, depth);
      float t = uTime * (1.10 * uFlowSpeed + 0.25);
      float swell =
        sin(worldPos.x * 0.65 - worldPos.z * 0.44 + t * 1.25) * 0.008 +
        cos(worldPos.x * 0.38 + worldPos.z * 0.78 - t * 0.98) * 0.006;
      worldPos.y += swell * waveMask;
    }

    vWorldPos = worldPos.xyz;
    vec4 mvPos = viewMatrix * worldPos;
    vFogDepth = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uQualityLevel; // 0.0 = low, 1.0 = mid, 2.0 = high
  uniform float uFlowSpeed;
  uniform float uRippleStrength;
  uniform float uReflectStrength;
  uniform float uSpecIntensity;
  uniform float uSparkleBoost;
  uniform float uFoamIntensity;
  uniform float uWinterIce;
  uniform float uCausticStrength;
  uniform float uNightWarmth;

  uniform sampler2D uNormalMap;
  uniform sampler2D uDepthMap;

  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform vec3 uFoamColor;
  uniform vec3 uBankReflectColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunSpecColor;
  uniform vec3 uZenithColor;
  uniform vec3 uMidSkyColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunGlowColor;

  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec3 vWorldPos;
  varying vec2 vMapUv;
  varying float vFogDepth;

  // Unpack tangent-space normal map on horizontal XZ water plane -> world-space perturbed normal
  vec3 unpackWaterNormal(vec2 uv, float strength) {
    vec3 raw = texture2D(uNormalMap, uv).xyz * 2.0 - 1.0;
    return normalize(vec3(raw.x * strength, 1.0, raw.y * strength));
  }

  void main() {
    if (vMapUv.x <= 0.002 || vMapUv.x >= 0.998 || vMapUv.y <= 0.002 || vMapUv.y >= 0.998) {
      discard;
    }

    vec4 depthFlow = texture2D(uDepthMap, vMapUv);
    // Decode linear signed water depth (exact bilinear waterline crossing, zero dry-bank bleed)
    float signedDepth = depthFlow.r * 2.2 - 0.8;
    if (signedDepth <= 0.002) {
      discard;
    }
    float depth = clamp(signedDepth / 1.35, 0.0, 1.0);

    vec2 flowRaw = depthFlow.ba * 2.0 - 1.0;
    float flowLen = length(flowRaw);
    vec2 flowDir = flowLen > 0.05 ? (flowRaw / flowLen) : vec2(-0.68, 0.73);
    vec2 flowPerp = vec2(-flowDir.y, flowDir.x);

    float t = uTime * max(0.25, uFlowSpeed);
    vec2 wp = vWorldPos.xz;

    // Distance-based anti-aliasing factor softens high-frequency normal/specular shimmer at overview range
    float camDist = length(cameraPosition - vWorldPos);
    float distAA = mix(1.0, 0.46, smoothstep(26.0, 105.0, camDist));

    // Progressive shoreline stability ramps:
    // - shoreFeather: smooth alpha ramp starting cleanly at 0 along waterline
    // - shoreCalm: damps wave normal perturbation & grazing reflection right at bank contact
    // - shoreSpecMask: eliminates harsh frame-to-frame specular glints along shallow edge
    float shoreFeather = smoothstep(0.0, 0.125, depth);
    float shoreCalm = smoothstep(0.015, 0.30, depth);
    float shoreSpecMask = smoothstep(0.035, 0.28, depth) * distAA;
    float normalAmp = mix(0.14, 1.0, shoreCalm) * mix(0.66, 1.0, distAA);

    // 1) Multi-layer visibly flowing ripple normals (damped smoothly toward shore on ALL tiers)
    vec2 uvA = wp * 0.145 - flowDir * (t * 0.175) + flowPerp * sin(t * 0.42 + wp.x * 0.08) * 0.016;
    vec3 nA = unpackWaterNormal(uvA, uRippleStrength);

    float flowCoord = dot(wp, flowDir);
    float perpCoord = dot(wp, flowPerp);
    float currWave1 = sin(flowCoord * 2.05 + sin(perpCoord * 0.68 + t * 0.50) * 1.05 - t * 2.25);
    float currWave2 = sin(flowCoord * 3.10 - perpCoord * 1.35 - t * 2.75 + nA.x * 1.35);
    float currBand = smoothstep(0.32, 0.94, 0.5 + 0.5 * (currWave1 * 0.64 + currWave2 * 0.36));

    vec3 N;
    float rippleCrest = 0.0;

    if (uQualityLevel < 0.5) {
      // LOW TIER: 1 texture fetch + lightweight analytic cross-ripple, calmed at shore
      float crossPhase1 = dot(wp, flowDir * 1.60 + flowPerp * 1.02) - t * 2.15;
      float crossPhase2 = dot(wp, -flowDir * 0.92 + flowPerp * 1.78) - t * 1.65;
      vec2 aSlope = vec2(cos(crossPhase1) * 0.22, sin(crossPhase2) * 0.19) * uRippleStrength;
      vec2 nxz = (nA.xz + aSlope) * normalAmp;
      N = normalize(vec3(nxz.x, 1.0, nxz.y));
      rippleCrest = clamp(0.45 + ((nA.x - nA.z + aSlope.x) * 0.85 + currBand * 0.30) * shoreCalm, 0.0, 1.0);
    } else {
      // MID & HIGH TIER: Dual counter-angled flowing normal maps
      vec2 rotWp = vec2(wp.x * 0.78 - wp.y * 0.62, wp.x * 0.62 + wp.y * 0.78);
      vec2 uvB = rotWp * 0.215 - (flowDir * 0.68 + flowPerp * 0.74) * (t * 0.13);
      vec3 nB = unpackWaterNormal(uvB, uRippleStrength * 0.90);

      vec2 nxz = nA.xz + nB.xz * 0.90;
      vec2 currSlope = (flowDir * cos(flowCoord * 2.05 - t * 2.25) * 0.15 + flowPerp * cos(perpCoord * 1.55 + t * 1.30) * 0.10) * uRippleStrength;
      nxz += currSlope;

      if (uQualityLevel >= 1.5) {
        // HIGH TIER: 3rd directional capillary wavelets strictly gated away from shoreline & distant views
        float microMask = smoothstep(0.14, 0.45, depth) * distAA;
        float c1 = dot(wp, flowDir * 2.65 + flowPerp * 1.35) - t * 2.85;
        float c2 = dot(wp, flowDir * 1.85 - flowPerp * 2.40) - t * 2.25;
        vec2 microSlope = vec2(
          cos(c1) * 0.14 + sin(c2) * 0.11,
          sin(c1) * 0.13 - cos(c2) * 0.11
        ) * uRippleStrength * microMask;
        nxz += microSlope;
      }

      nxz *= normalAmp;
      N = normalize(vec3(nxz.x, 1.0, nxz.y));
      rippleCrest = clamp(0.42 + ((nA.x + nB.z) * 0.78 + currBand * 0.34) * shoreCalm, 0.0, 1.0);
    }

    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);

    // 2) Crystal-clear shallow-to-deep water color absorption + sunlit ripple contrast
    float deepT = smoothstep(0.05, 0.64, depth);
    vec3 crystalShallow = mix(uShallowColor * 1.12, uShallowColor, smoothstep(0.02, 0.22, depth));
    vec3 waterBody = mix(crystalShallow, uDeepColor, deepT);

    float waveShade = clamp(dot(N, normalize(vec3(L.x * 0.78, 0.76, L.z * 0.78))), 0.0, 1.0);
    waterBody *= mix(mix(0.94, 0.76, shoreCalm), mix(1.05, 1.22, shoreCalm), waveShade);

    // Delicate traveling ripple crest highlights in open water (gently faded before bank)
    float crestRibbon = smoothstep(0.62, 0.94, rippleCrest) * smoothstep(0.06, 0.22, depth);
    vec3 crestColor = mix(uMidSkyColor, uSunSpecColor, 0.48);
    waterBody = mix(waterBody, crestColor, crestRibbon * 0.22);

    // Subtle sunlit underwater caustic dappling strictly inside clear shallow water (0 shore flicker)
    if (uQualityLevel >= 1.0 && uCausticStrength > 0.01) {
      float shallowZone = smoothstep(0.08, 0.22, depth) * (1.0 - smoothstep(0.34, 0.68, depth));
      float caustA = sin(dot(wp, vec2(1.95, 1.48)) - t * 1.45 + nA.x * 1.9);
      float caustB = cos(dot(wp, vec2(-1.38, 2.08)) - t * 1.20 + nA.z * 1.9);
      float caust = pow(clamp(0.5 + 0.5 * caustA * caustB, 0.0, 1.0), 2.4);
      waterBody += uSunSpecColor * (caust * shallowZone * uCausticStrength * 0.36 * distAA);
    }

    // 3) Procedural sky-dome & bank silhouette reflection feel (Fresnel calmed at wet shore)
    vec3 R = reflect(-V, N);
    float ry = clamp(R.y, 0.0, 1.0);
    vec3 skyRefl = mix(uHorizonColor, uMidSkyColor, smoothstep(0.0, 0.28, ry));
    skyRefl = mix(skyRefl, uZenithColor, smoothstep(0.24, 0.82, ry));

    float rSun = max(dot(normalize(R), L), 0.0);
    skyRefl += uSunGlowColor * pow(rSun, 14.0) * (0.24 * shoreCalm);

    if (uQualityLevel >= 0.5) {
      float bankNoise = 0.5 + 0.5 * sin(wp.x * 0.24 + wp.y * 0.20 + N.x * 2.2);
      float bankBand = (1.0 - smoothstep(0.04, 0.28, ry)) * mix(0.48, 0.82, bankNoise);
      float nearBank = 1.0 - smoothstep(0.18, 0.65, depth);
      skyRefl = mix(skyRefl, uBankReflectColor, clamp(bankBand * (0.44 + nearBank * 0.36), 0.0, 0.74));
    }

    if (uNightWarmth > 0.01) {
      float lanternShimmer = pow(clamp(0.5 + 0.5 * sin(wp.x * 0.52 - t * 1.25 + N.x * 3.0) * cos(wp.y * 0.46 + N.z * 2.8), 0.0, 1.0), 2.8);
      skyRefl += vec3(1.0, 0.68, 0.32) * (lanternShimmer * uNightWarmth * 0.20 * shoreCalm);
    }

    float NdotV = max(dot(N, V), 0.0);
    float fresnel = clamp(0.08 + 0.84 * pow(1.0 - NdotV, 3.1), 0.0, 0.84) * mix(0.35, 1.0, shoreCalm);
    vec3 col = mix(waterBody, skyRefl, fresnel * uReflectStrength);

    // 4) Dual-lobe specular highlights: vivid open-channel shimmer, smoothly calmed at shore to stop glare/flicker
    vec3 H = normalize(L + V);
    float NdotH = max(dot(N, H), 0.0);
    float broadSpec = pow(NdotH, 32.0) * 0.36;
    float glintExp = uQualityLevel < 0.5 ? 54.0 : (uQualityLevel < 1.5 ? 82.0 : 110.0);
    float sharpGlint = pow(NdotH, glintExp) * (0.94 * uSparkleBoost);

    vec3 altL = normalize(vec3(-L.x * 0.55 + 0.22, max(0.58, L.y * 0.92), -L.z * 0.55 + 0.32));
    vec3 altH = normalize(altL + V);
    float crestSparkle = pow(max(dot(N, altH), 0.0), 46.0) * (0.36 + 0.40 * rippleCrest) * uSparkleBoost;

    float waveGlint = pow(max(0.0, currBand * rippleCrest), 3.0) * (0.28 * uSparkleBoost) * smoothstep(0.08, 0.24, depth);

    vec3 specSum =
      uSunSpecColor * ((broadSpec + sharpGlint) * uSpecIntensity) +
      mix(uMidSkyColor, uSunSpecColor, 0.58) * ((crestSparkle + waveGlint) * uSpecIntensity * 0.66);
    specSum *= shoreSpecMask;
    // Soft knee compression prevents specular highlights from blowing out or strobing Bloom
    specSum = specSum / (vec3(1.0) + specSum * 0.85);
    col += specSum;

    // 5) Soft feathered shallow shoreline froth (bell-shaped fade to 0 at waterline — zero hard white border/strobe)
    float edgeDrift =
      sin(wp.x * 0.52 + wp.y * 0.44 - t * 0.48) * 0.34 +
      cos(wp.x * 0.31 - wp.y * 0.62 + t * 0.36) * 0.24 + 0.52;
    float foamBell = smoothstep(0.012, 0.062, depth) * (1.0 - smoothstep(0.085, 0.21, depth));
    float foamMask = foamBell * mix(0.56, 0.94, clamp(edgeDrift, 0.0, 1.0)) * 0.42;

    if (uQualityLevel >= 0.5) {
      float slowLap = 0.5 + 0.5 * sin(depth * 18.0 - t * 0.92 + edgeDrift * 2.0);
      float lapRibbon = smoothstep(0.58, 0.95, slowLap) *
        smoothstep(0.038, 0.105, depth) * (1.0 - smoothstep(0.16, 0.30, depth));
      foamMask = max(foamMask, lapRibbon * 0.26);
    }

    // Winter crystalline shore ice shelf along shallow edge (softly feathered at contact)
    if (uWinterIce > 0.01) {
      float iceBand = smoothstep(0.008, 0.045, depth) * (1.0 - smoothstep(0.09, 0.22, depth)) * mix(0.72, 1.0, clamp(edgeDrift, 0.0, 1.0)) * uWinterIce;
      vec3 iceTint = mix(uFoamColor, vec3(0.84, 0.93, 0.99), 0.45);
      col = mix(col, iceTint, iceBand * 0.52);
    }

    foamMask = clamp(foamMask * uFoamIntensity, 0.0, 0.46);
    col = mix(col, uFoamColor, foamMask);

    // 6) Crystal-clear shallow transparency so submerged pebbles & waterweeds gleam gently beneath water
    // Entire alpha remains strictly gated by shoreFeather -> zero sudden opacity jump or shoreline flicker
    float bodyAlpha = mix(0.36, 0.90, deepT);
    float alpha = clamp(shoreFeather * (bodyAlpha + foamMask * 0.14), 0.0, 0.94);

    // 7) Match scene linear horizon fog cleanly & keep shore luminance strictly below Bloom threshold (0.88)
    float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
    col = mix(col, uFogColor, fogFactor);
    float maxRadiance = mix(0.85, 1.02, shoreCalm);
    col = min(col, vec3(maxRadiance));

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createAct2WaterMaterial(
  normalMap: THREE.Texture,
  depthFlowMap: THREE.DataTexture,
  tier: QualityTier,
): THREE.ShaderMaterial {
  const mood = getWaterMoodPalette('day', 'spring');
  const qPreset = QUALITY_PRESETS[tier];
  const qNum = tier === 'low' ? 0.0 : tier === 'mid' ? 1.0 : 2.0;

  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uQualityLevel: { value: qNum },
      uCoreHalf: { value: TERRAIN_CORE_HALF },
      uFlowSpeed: { value: mood.flowSpeed },
      uRippleStrength: { value: mood.rippleStrength },
      uReflectStrength: { value: mood.reflectStrength },
      uSpecIntensity: { value: mood.specIntensity },
      uSparkleBoost: { value: qPreset.waterSparkleBoost },
      uFoamIntensity: { value: mood.foamIntensity },
      uWinterIce: { value: mood.winterIce },
      uCausticStrength: { value: mood.causticStrength },
      uNightWarmth: { value: 0.0 },

      uNormalMap: { value: normalMap },
      uDepthMap: { value: depthFlowMap },

      uShallowColor: { value: new THREE.Color(mood.shallowColor) },
      uDeepColor: { value: new THREE.Color(mood.deepColor) },
      uFoamColor: { value: new THREE.Color(mood.foamColor) },
      uBankReflectColor: { value: new THREE.Color(mood.bankReflectColor) },
      uSunDir: { value: new THREE.Vector3(28, 42, 22).normalize() },
      uSunSpecColor: { value: new THREE.Color(mood.sunSpecColor) },
      uZenithColor: { value: new THREE.Color('#6ea8cf') },
      uMidSkyColor: { value: new THREE.Color('#c0dfee') },
      uHorizonColor: { value: new THREE.Color('#e2ebe0') },
      uSunGlowColor: { value: new THREE.Color('#fff3d6') },

      uFogColor: { value: new THREE.Color('#e2ebe0') },
      uFogNear: { value: 110 },
      uFogFar: { value: 660 },
    },
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1.5,
    polygonOffsetUnits: -2.0,
    side: THREE.FrontSide,
    toneMapped: true,
  });
}

export function syncWaterMaterialQuality(
  mat: THREE.ShaderMaterial,
  tier: QualityTier,
  isSoftwareWebGL: boolean,
): void {
  const effectiveTier: QualityTier = isSoftwareWebGL ? 'low' : tier;
  const preset = QUALITY_PRESETS[effectiveTier];
  const qNum = effectiveTier === 'low' ? 0.0 : effectiveTier === 'mid' ? 1.0 : 2.0;
  mat.uniforms.uQualityLevel.value = qNum;
  mat.uniforms.uSparkleBoost.value = preset.waterSparkleBoost;
}

export function syncWaterMaterialAtmosphere(
  mat: THREE.ShaderMaterial,
  params: {
    time: TimeOfDayPreset;
    season: SeasonPreset;
    sunPos: [number, number, number];
    zenithHex: string;
    midSkyHex: string;
    horizonHex: string;
    sunGlowHex: string;
  },
): void {
  const mood = getWaterMoodPalette(params.time, params.season);
  const u = mat.uniforms;
  (u.uShallowColor.value as THREE.Color).set(mood.shallowColor);
  (u.uDeepColor.value as THREE.Color).set(mood.deepColor);
  (u.uFoamColor.value as THREE.Color).set(mood.foamColor);
  (u.uBankReflectColor.value as THREE.Color).set(mood.bankReflectColor);
  (u.uSunSpecColor.value as THREE.Color).set(mood.sunSpecColor);
  (u.uZenithColor.value as THREE.Color).set(params.zenithHex);
  (u.uMidSkyColor.value as THREE.Color).set(params.midSkyHex);
  (u.uHorizonColor.value as THREE.Color).set(params.horizonHex);
  (u.uSunGlowColor.value as THREE.Color).set(params.sunGlowHex);
  (u.uFogColor.value as THREE.Color).set(params.horizonHex);
  (u.uSunDir.value as THREE.Vector3)
    .set(params.sunPos[0], params.sunPos[1], params.sunPos[2])
    .normalize();

  u.uFlowSpeed.value = mood.flowSpeed;
  u.uRippleStrength.value = mood.rippleStrength;
  u.uReflectStrength.value = mood.reflectStrength;
  u.uSpecIntensity.value = mood.specIntensity;
  u.uFoamIntensity.value = mood.foamIntensity;
  u.uWinterIce.value = mood.winterIce;
  u.uCausticStrength.value = mood.causticStrength;
  u.uNightWarmth.value =
    params.time === 'night' ? 0.95 : params.time === 'sunset' ? 0.45 : 0.0;
}

export function syncWaterMaterialFog(
  mat: THREE.ShaderMaterial,
  fog: THREE.Fog,
): void {
  (mat.uniforms.uFogColor.value as THREE.Color).copy(fog.color);
  mat.uniforms.uFogNear.value = fog.near;
  mat.uniforms.uFogFar.value = fog.far;
}

/**
 * Helper used to create the subdivided water plane geometry matching the terrain core
 * 1:1 (TERRAIN_GRID_RES × TERRAIN_GRID_RES across ±TERRAIN_CORE_HALF) so shoreline triangles
 * align cleanly with the terrain mesh without cross-grid z-fighting.
 */
export function createAct2WaterGeometry(): THREE.PlaneGeometry {
  const segs = TERRAIN_GRID_RES;
  const geom = new THREE.PlaneGeometry(
    TERRAIN_CORE_HALF * 2,
    TERRAIN_CORE_HALF * 2,
    segs,
    segs,
  );
  geom.rotateX(-Math.PI / 2);
  return geom;
}
