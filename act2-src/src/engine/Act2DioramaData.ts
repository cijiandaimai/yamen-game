import type {
  BuildingMaterial,
  CityGate,
  CityTowerNode,
  CityWallSegment,
  DecorProp,
  DecorPropKind,
  PathStyle,
  Point2D,
  RenderBuildingModel,
  RoadPath,
  RoofPaintStyle,
  SelectedEntity,
  TerrainBrushKind,
  TerrainStamp,
  TreeItem,
  WallPaintStyle,
  WallSegment,
} from '../types/act2';
import { clampWorld, extractClosedRooms, snapCoord, WORLD_HALF } from './Act2Step2';
import { isBuildingWallBlockedByCityWalls } from './Act2CityWalls';

// ---------------------------------------------------------------------------
// 1. Ancient Chinese Material & Color Brush Palettes (Tiny Glade–style)
// ---------------------------------------------------------------------------

export interface WallPaintSpec {
  id: WallPaintStyle;
  label: string;
  swatchHex: string;
  roughness: number;
  desc: string;
}

export interface RoofPaintSpec {
  id: RoofPaintStyle;
  label: string;
  swatchHex: string;
  rgb: [number, number, number];
  roughness: number;
  desc: string;
}

export const WALL_PAINT_LIST: WallPaintStyle[] = [
  'blue_brick',
  'rammed_earth',
  'white_plaster',
  'vermilion',
  'timber',
];

export const WALL_PAINT_PALETTE: Record<WallPaintStyle, WallPaintSpec> = {
  blue_brick: {
    id: 'blue_brick',
    label: '青砖',
    swatchHex: '#7d7a74',
    roughness: 0.88,
    desc: '古朴青灰条砖',
  },
  rammed_earth: {
    id: 'rammed_earth',
    label: '夯土',
    swatchHex: '#c4a678',
    roughness: 0.94,
    desc: '暖黄乡土夯墙',
  },
  white_plaster: {
    id: 'white_plaster',
    label: '白墙',
    swatchHex: '#f1ebe0',
    roughness: 0.9,
    desc: '江南粉墙黛影',
  },
  vermilion: {
    id: 'vermilion',
    label: '朱漆',
    swatchHex: '#9d312e',
    roughness: 0.62,
    desc: '官署朱红宫墙',
  },
  timber: {
    id: 'timber',
    label: '原木',
    swatchHex: '#a37144',
    roughness: 0.78,
    desc: '温润杉木板壁',
  },
};

export const ROOF_PAINT_LIST: RoofPaintStyle[] = [
  'dark_tile',
  'glazed_ochre',
  'thatch',
  'moss_tile',
  'modern_slate',
];

export const ROOF_PAINT_PALETTE: Record<RoofPaintStyle, RoofPaintSpec> = {
  dark_tile: {
    id: 'dark_tile',
    label: '黛瓦',
    swatchHex: '#3c4552',
    rgb: [64, 73, 86],
    roughness: 0.76,
    desc: '传统烟青小青瓦',
  },
  glazed_ochre: {
    id: 'glazed_ochre',
    label: '琉璃黄',
    swatchHex: '#c68d32',
    rgb: [198, 141, 50],
    roughness: 0.42,
    desc: '官府琉璃筒瓦',
  },
  thatch: {
    id: 'thatch',
    label: '茅草',
    swatchHex: '#bfa062',
    rgb: [191, 160, 98],
    roughness: 0.95,
    desc: '田园暖黄茅顶',
  },
  moss_tile: {
    id: 'moss_tile',
    label: '青苔瓦',
    swatchHex: '#50675a',
    rgb: [78, 102, 88],
    roughness: 0.84,
    desc: '岁月生苔古青瓦',
  },
  modern_slate: {
    id: 'modern_slate',
    label: '灰岩',
    swatchHex: '#636d78',
    rgb: [99, 109, 120],
    roughness: 0.66,
    desc: '简洁平顶石板',
  },
};

export function resolveWallPaint(mat: BuildingMaterial, override?: WallPaintStyle): WallPaintStyle {
  if (override && WALL_PAINT_PALETTE[override]) return override;
  if (mat === 'wood') return 'white_plaster';
  if (mat === 'modern') return 'white_plaster';
  return 'blue_brick';
}

export function resolveRoofPaint(mat: BuildingMaterial, override?: RoofPaintStyle): RoofPaintStyle {
  if (override && ROOF_PAINT_PALETTE[override]) return override;
  if (mat === 'wood') return 'moss_tile';
  if (mat === 'modern') return 'modern_slate';
  return 'dark_tile';
}

// ---------------------------------------------------------------------------
// 2. Paths & Decorative Props Catalogs (Costs + 70% Refund)
// ---------------------------------------------------------------------------

export const PATH_SPECS: Record<
  PathStyle,
  {
    style: PathStyle;
    label: string;
    width: number;
    costPerMeter: number;
    colorHex: string;
    desc: string;
  }
> = {
  flagstone: {
    style: 'flagstone',
    label: '石板路',
    width: 2.3,
    costPerMeter: 3,
    colorHex: '#a9a292',
    desc: '青石条铺路，自动衔接门前石阶',
  },
  dirt: {
    style: 'dirt',
    label: '乡间土路',
    width: 2.0,
    costPerMeter: 1,
    colorHex: '#c3a77d',
    desc: '温润黄土小径，随地形贴合起伏',
  },
};

export const PROP_SPECS: Record<
  DecorPropKind,
  {
    kind: DecorPropKind;
    label: string;
    baseCost: number;
    radius: number;
    desc: string;
  }
> = {
  fence: {
    kind: 'fence',
    label: '木栅栏',
    baseCost: 8,
    radius: 1.4,
    desc: '乡间榫卯木栅，围合院落菜畦',
  },
  arch: {
    kind: 'arch',
    label: '牌坊拱门',
    baseCost: 42,
    radius: 2.4,
    desc: '飞檐双柱古牌坊，跨街成景',
  },
  bridge: {
    kind: 'bridge',
    label: '石拱桥',
    baseCost: 48,
    radius: 2.8,
    desc: '青石弯拱小桥，横跨溪河沟渠',
  },
  lantern: {
    kind: 'lantern',
    label: '宫灯柱',
    baseCost: 12,
    radius: 0.7,
    desc: '石座红纱宫灯，入夜暖光微明',
  },
  lion: {
    kind: 'lion',
    label: '石狮',
    baseCost: 26,
    radius: 0.9,
    desc: '镇宅青石瑞狮，守卫衙门宅第',
  },
  screen_wall: {
    kind: 'screen_wall',
    label: '照壁',
    baseCost: 36,
    radius: 2.8,
    desc: '衙前青砖影壁，庇荫中轴气象',
  },
  flagpole: {
    kind: 'flagpole',
    label: '旗杆',
    baseCost: 18,
    radius: 0.8,
    desc: '夹杆石座木旗杆，彰显县衙威仪',
  },
  festoon_gate: {
    kind: 'festoon_gate',
    label: '垂花门',
    baseCost: 40,
    radius: 2.2,
    desc: '悬垂莲柱朱漆门楼，界分内外院落',
  },
  well: {
    kind: 'well',
    label: '古水井',
    baseCost: 22,
    radius: 1.1,
    desc: '八角青石辘轳井，院落烟火汲水处',
  },
  palace_meridian_gate: {
    kind: 'palace_meridian_gate',
    label: '午门五凤楼',
    baseCost: 260,
    radius: 7.5,
    desc: 'U 形三门洞朱墙城台，中主楼与四翼方亭重檐耸立',
  },
  palace_terrace_3tier: {
    kind: 'palace_terrace_3tier',
    label: '三层汉白玉台基',
    baseCost: 220,
    radius: 12.5,
    desc: '三层须弥座汉白玉丹陛台基与四面御道石阶',
  },
  palace_huabiao: {
    kind: 'palace_huabiao',
    label: '汉白玉华表',
    baseCost: 56,
    radius: 1.1,
    desc: '须弥座八棱望柱，云板承露盘与望天吼顶饰',
  },
  palace_corner_tower: {
    kind: 'palace_corner_tower',
    label: '紫禁角楼',
    baseCost: 180,
    radius: 3.4,
    desc: '十字交错双层重檐歇山角楼与金色宝顶',
  },
};

export const PROP_KIND_LIST: DecorPropKind[] = [
  'fence',
  'arch',
  'bridge',
  'lantern',
  'lion',
  'screen_wall',
  'flagpole',
  'festoon_gate',
  'well',
];

/**
 * Local-space picking bounds for every decorative prop kind (matching Act2DioramaProps3D geometry).
 * Shared by 3D invisible raycast hitboxes, 3D fallback ground OBB picking, and 2D blueprint picking.
 * - halfX / halfZ: unscaled visual half-extents along local X / Z
 * - minY / maxY: unscaled local vertical coverage
 * - padPlanar: world-meter planar forgiveness margin added outside visual bounds (0.78m for bridges)
 */
export const PROP_PICK_EXTENTS: Record<
  DecorPropKind,
  { halfX: number; halfZ: number; minY: number; maxY: number; padPlanar: number }
> = {
  bridge: { halfX: 3.25, halfZ: 1.28, minY: -0.65, maxY: 2.35, padPlanar: 0.78 },
  fence: { halfX: 1.4, halfZ: 0.32, minY: 0, maxY: 1.45, padPlanar: 0.55 },
  arch: { halfX: 2.25, halfZ: 0.85, minY: 0, maxY: 4.85, padPlanar: 0.55 },
  lantern: { halfX: 0.82, halfZ: 0.55, minY: 0, maxY: 2.8, padPlanar: 0.5 },
  lion: { halfX: 0.58, halfZ: 0.72, minY: 0, maxY: 1.75, padPlanar: 0.5 },
  screen_wall: { halfX: 2.9, halfZ: 0.65, minY: 0, maxY: 3.25, padPlanar: 0.55 },
  flagpole: { halfX: 0.85, halfZ: 0.6, minY: 0, maxY: 6.6, padPlanar: 0.55 },
  festoon_gate: { halfX: 2.08, halfZ: 1.05, minY: 0, maxY: 4.0, padPlanar: 0.55 },
  well: { halfX: 1.25, halfZ: 1.25, minY: 0, maxY: 2.35, padPlanar: 0.45 },
  palace_meridian_gate: { halfX: 8.2, halfZ: 6.5, minY: 0, maxY: 8.8, padPlanar: 0.5 },
  palace_terrace_3tier: { halfX: 13.2, halfZ: 17.5, minY: 0, maxY: 3.2, padPlanar: 0.4 },
  palace_huabiao: { halfX: 0.7, halfZ: 0.7, minY: 0, maxY: 5.6, padPlanar: 0.5 },
  palace_corner_tower: { halfX: 2.8, halfZ: 2.8, minY: 0, maxY: 9.8, padPlanar: 0.5 },
};

/**
 * Oriented bounding-box (OBB) planar hit-test for decorative props (bridges, arches, screen walls, etc.).
 * Matches Three.js `rotation.y = rot` (local +X maps to (cos(rot), -sin(rot))).
 */
export function hitTestDecorPropOBB(
  pt: Point2D,
  prop: DecorProp,
  extraPadWorld = 0,
): { hit: boolean; insideCore: boolean; normDist: number; worldDist: number } {
  const ext = PROP_PICK_EXTENTS[prop.kind] ?? {
    halfX: PROP_SPECS[prop.kind]?.radius ?? 1.2,
    halfZ: PROP_SPECS[prop.kind]?.radius ?? 1.2,
    minY: 0,
    maxY: 2.4,
    padPlanar: 0.5,
  };
  const sc = Math.max(0.5, Math.min(2.0, prop.scale || 1));
  const rot = typeof prop.rot === 'number' && Number.isFinite(prop.rot) ? prop.rot : 0;
  const dx = pt.x - prop.x;
  const dz = pt.z - prop.z;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  // Inverse of Three.js Y-axis rotation: x' = lx*cos + lz*sin, z' = -lx*sin + lz*cos
  const lx = dx * cosR - dz * sinR;
  const lz = dx * sinR + dz * cosR;

  const coreHx = ext.halfX * sc;
  const coreHz = ext.halfZ * sc;
  const pad = ext.padPlanar + Math.max(0, extraPadWorld);
  const hx = coreHx + pad;
  const hz = coreHz + pad;

  const insideCore = Math.abs(lx) <= coreHx && Math.abs(lz) <= coreHz;
  const hit = Math.abs(lx) <= hx && Math.abs(lz) <= hz;
  const normDist = Math.hypot(lx / Math.max(0.1, hx), lz / Math.max(0.1, hz));
  return {
    hit,
    insideCore,
    normDist,
    worldDist: Math.hypot(dx, dz),
  };
}

export function computePathLength(points: Point2D[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  }
  return total;
}

export function computePathCost(points: Point2D[], style: PathStyle, costMultiplier = 1): number {
  const len = computePathLength(points);
  return Math.max(2, Math.round(len * PATH_SPECS[style].costPerMeter * costMultiplier));
}

export function computePropCost(kind: DecorPropKind, costMultiplier = 1): number {
  return Math.max(2, Math.round(PROP_SPECS[kind].baseCost * costMultiplier));
}

export function computeDecorRefund(cost: number): number {
  return Math.max(1, Math.round(cost * 0.7));
}

let pathSeq = 1;
export function nextRoadPathId(): string {
  return `rp_${Date.now().toString(36)}_${(pathSeq++).toString(36)}`;
}

let propSeq = 1;
export function nextDecorPropId(): string {
  return `dp_${Date.now().toString(36)}_${(propSeq++).toString(36)}`;
}

let stampSeq = 1;
export function nextTerrainStampId(): string {
  return `ts_${Date.now().toString(36)}_${(stampSeq++).toString(36)}`;
}

/** Smooth & simplify a raw freehand polyline into clean spaced path vertices */
export function simplifyPathPoints(raw: Point2D[], minStep = 1.25): Point2D[] {
  if (raw.length < 2) return raw;
  const out: Point2D[] = [{ x: clampWorld(raw[0].x), z: clampWorld(raw[0].z) }];
  for (let i = 1; i < raw.length; i++) {
    const prev = out[out.length - 1];
    const cur = { x: clampWorld(raw[i].x), z: clampWorld(raw[i].z) };
    if (Math.hypot(cur.x - prev.x, cur.z - prev.z) >= minStep) {
      out.push(cur);
    }
  }
  const last = raw[raw.length - 1];
  const tail = out[out.length - 1];
  if (Math.hypot(last.x - tail.x, last.z - tail.z) >= 0.45) {
    out.push({ x: clampWorld(last.x), z: clampWorld(last.z) });
  }
  // Chaikin light smoothing pass for Tiny Glade organic curve feel
  if (out.length >= 3) {
    const smooth: Point2D[] = [out[0]];
    for (let i = 0; i < out.length - 1; i++) {
      const a = out[i];
      const b = out[i + 1];
      smooth.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 });
      smooth.push({ x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 });
    }
    smooth.push(out[out.length - 1]);
    return smooth;
  }
  return out;
}

// ---------------------------------------------------------------------------
// 3. Cached Sculptable Terrain Heightfield (Core ±160m + 5000m Smooth Blend)
// ---------------------------------------------------------------------------

export const TERRAIN_CORE_HALF = 160;
export const TERRAIN_GRID_RES = 128; // 129x129 vertices (~2.5m spacing in 320x320m diorama core)
export const WATER_LEVEL_Y = -0.34;
export const TERRAIN_MIN_Y = -2.4;
export const TERRAIN_MAX_Y = 10.5;

export class TerrainHeightField {
  public readonly res = TERRAIN_GRID_RES;
  public readonly half = TERRAIN_CORE_HALF;
  public readonly heights: Float32Array;
  public hasWater = false;

  constructor() {
    this.heights = new Float32Array((this.res + 1) * (this.res + 1));
  }

  public rebuildFromStamps(stamps: TerrainStamp[]): void {
    this.heights.fill(0);
    this.hasWater = false;
    if (stamps.length === 0) return;

    const stride = this.res + 1;
    const step = (this.half * 2) / this.res;

    for (let s = 0; s < stamps.length; s++) {
      const st = stamps[s];
      const baseR = Math.max(1.5, Math.min(45, st.radius));
      const uniScale = Math.max(0.5, Math.min(2.5, st.scale ?? 1));
      const rx = Math.max(1.2, Math.min(60, baseR * uniScale * Math.max(0.4, Math.min(2.5, st.scaleX ?? 1))));
      const rz = Math.max(1.2, Math.min(60, baseR * uniScale * Math.max(0.4, Math.min(2.5, st.scaleZ ?? 1))));
      const boundR = Math.max(rx, rz);
      const rot = typeof st.rot === 'number' && Number.isFinite(st.rot) ? st.rot : 0;
      const cosR = rot !== 0 ? Math.cos(-rot) : 1;
      const sinR = rot !== 0 ? Math.sin(-rot) : 0;
      const invRxSq = 1 / (rx * rx);
      const invRzSq = 1 / (rz * rz);

      const minIx = Math.max(0, Math.floor((st.x - boundR + this.half) / step));
      const maxIx = Math.min(this.res, Math.ceil((st.x + boundR + this.half) / step));
      const minIz = Math.max(0, Math.floor((st.z - boundR + this.half) / step));
      const maxIz = Math.min(this.res, Math.ceil((st.z + boundR + this.half) / step));

      // For flatten, compute target height at center if not provided
      const flatTarget = st.targetY ?? this.getHeight(st.x, st.z);

      for (let iz = minIz; iz <= maxIz; iz++) {
        const wz = -this.half + iz * step;
        const dz = wz - st.z;
        const rowOff = iz * stride;
        for (let ix = minIx; ix <= maxIx; ix++) {
          const wx = -this.half + ix * step;
          const dx = wx - st.x;
          const lx = rot !== 0 ? dx * cosR - dz * sinR : dx;
          const lz = rot !== 0 ? dx * sinR + dz * cosR : dz;
          const normSq = lx * lx * invRxSq + lz * lz * invRzSq;
          if (normSq >= 1) continue;

          // Smoothstep bell falloff (exact match to original circular bell when scale=1, rot=0)
          const u = 1 - Math.sqrt(normSq);
          const falloff = u * u * (3 - 2 * u);

          // Soft edge fade near ±TERRAIN_CORE_HALF so core blends seamlessly into 5000m plain
          const edgeDist = Math.max(Math.abs(wx), Math.abs(wz));
          const edgeFade =
            edgeDist > this.half - 16 ? Math.max(0, (this.half - edgeDist) / 16) : 1;
          const w = falloff * edgeFade;
          if (w <= 0) continue;

          const idx = rowOff + ix;
          const cur = this.heights[idx];
          let next = cur;

          if (st.kind === 'raise') {
            next = Math.min(TERRAIN_MAX_Y, cur + st.strength * w);
          } else if (st.kind === 'river') {
            // Ensure even legacy/default brush strength (e.g. 0.45) carves a true water-bearing channel below WATER_LEVEL_Y
            const riverStrength = Math.max(st.strength, 1.18);
            const channelFalloff = Math.pow(falloff, 0.72) * edgeFade;
            next = Math.max(TERRAIN_MIN_Y, cur - riverStrength * channelFalloff);
          } else if (st.kind === 'flatten') {
            const blend = Math.min(1, w * Math.min(1, st.strength * 0.72));
            next = cur + (flatTarget - cur) * blend;
          }

          this.heights[idx] = next;
        }
      }
    }

    // Authoritative final-pass water detection so carved channels immediately reveal water
    // and later raise/flatten operations accurately reflect whether submerged cells remain
    for (let i = 0; i < this.heights.length; i++) {
      if (this.heights[i] < WATER_LEVEL_Y - 0.02) {
        this.hasWater = true;
        break;
      }
    }
  }

  /** Fast O(1) bilinear height sample anywhere on the 5000x5000m map */
  public getHeight(x: number, z: number): number {
    if (x <= -this.half || x >= this.half || z <= -this.half || z >= this.half) {
      return 0;
    }
    const stride = this.res + 1;
    const fx = ((x + this.half) / (this.half * 2)) * this.res;
    const fz = ((z + this.half) / (this.half * 2)) * this.res;
    const ix = Math.min(this.res - 1, Math.max(0, Math.floor(fx)));
    const iz = Math.min(this.res - 1, Math.max(0, Math.floor(fz)));
    const tx = fx - ix;
    const tz = fz - iz;

    const h00 = this.heights[iz * stride + ix];
    const h10 = this.heights[iz * stride + ix + 1];
    const h01 = this.heights[(iz + 1) * stride + ix];
    const h11 = this.heights[(iz + 1) * stride + ix + 1];

    const hx0 = h00 + (h10 - h00) * tx;
    const hx1 = h01 + (h11 - h01) * tx;
    return hx0 + (hx1 - hx0) * tz;
  }

  public isWaterAt(x: number, z: number): boolean {
    return this.getHeight(x, z) < WATER_LEVEL_Y - 0.02;
  }
}

// ---------------------------------------------------------------------------
// 4. Procedural Front Door, Alleyway & Courtyard Auto-Detection (Tiny Glade)
// ---------------------------------------------------------------------------

export interface BuildingEntranceInfo {
  roomId: string;
  doorX: number;
  doorZ: number;
  nx: number;
  nz: number;
  yaw: number;
  edgeLen: number;
}

export function computeBuildingEntrance(model: RenderBuildingModel): BuildingEntranceInfo | null {
  const { polygon, bbox, roomId } = model.topology;
  if (polygon.length < 3) return null;

  const forcedFacing = model.meta.facing;
  const targetDir =
    forcedFacing === 'south'
      ? { x: 0, z: 1 }
      : forcedFacing === 'north'
        ? { x: 0, z: -1 }
        : forcedFacing === 'east'
          ? { x: 1, z: 0 }
          : forcedFacing === 'west'
            ? { x: -1, z: 0 }
            : null;

  let bestEdgeIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const midX = (a.x + b.x) / 2;
    const midZ = (a.z + b.z) / 2;
    let score = len * 2 + midZ * 0.45;
    if (targetDir && len > 0.5) {
      const dx = (b.x - a.x) / len;
      const dz = (b.z - a.z) / len;
      let nx = dz;
      let nz = -dx;
      if ((bbox.centerX - midX) * nx + (bbox.centerZ - midZ) * nz > 0) {
        nx = -nx;
        nz = -nz;
      }
      const align = nx * targetDir.x + nz * targetDir.z;
      score = align * 100 + len;
    }
    if (score > bestScore) {
      bestScore = score;
      bestEdgeIdx = i;
    }
  }

  const a = polygon[bestEdgeIdx];
  const b = polygon[(bestEdgeIdx + 1) % polygon.length];
  const edgeLen = Math.hypot(b.x - a.x, b.z - a.z);
  if (edgeLen < 1.1) return null;

  const dx = (b.x - a.x) / edgeLen;
  const dz = (b.z - a.z) / edgeLen;
  let nx = dz;
  let nz = -dx;
  const midX = (a.x + b.x) / 2;
  const midZ = (a.z + b.z) / 2;
  const toCenterDot = (bbox.centerX - midX) * nx + (bbox.centerZ - midZ) * nz;
  if (toCenterDot > 0) {
    nx = -nx;
    nz = -nz;
  }

  return {
    roomId,
    doorX: midX,
    doorZ: midZ,
    nx,
    nz,
    yaw: Math.atan2(nx, nz),
    edgeLen,
  };
}

export interface AutoAlleyZone {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  /** Endpoints of a hanging festive lantern wire spanning across the alley */
  wireStart: Point2D;
  wireEnd: Point2D;
  wireY: number;
}

export interface AutoCourtyardConnector {
  from: Point2D;
  to: Point2D;
}

/**
 * Automatically detects cozy narrow alleys (0.6m..4.6m gap) between neighboring buildings
 * and door-to-road stepping-stone connectors.
 */
export function detectAlleysAndConnectors(
  models: RenderBuildingModel[],
  paths: RoadPath[],
): {
  alleys: AutoAlleyZone[];
  connectors: AutoCourtyardConnector[];
} {
  const alleys: AutoAlleyZone[] = [];

  for (let i = 0; i < models.length; i++) {
    const a = models[i].topology.bbox;
    const hA = 0.24 + models[i].meta.floors * 2.15 * (models[i].meta.wallHeightScale ?? 1);
    for (let j = i + 1; j < models.length; j++) {
      const b = models[j].topology.bbox;
      const hB = 0.24 + models[j].meta.floors * 2.15 * (models[j].meta.wallHeightScale ?? 1);

      // Horizontal gap (side-by-side alley along Z)
      const zOverlapMin = Math.max(a.minZ, b.minZ);
      const zOverlapMax = Math.min(a.maxZ, b.maxZ);
      const zOverlap = zOverlapMax - zOverlapMin;
      if (zOverlap >= 2.0) {
        const gapLeft = b.minX - a.maxX;
        const gapRight = a.minX - b.maxX;
        const gap = gapLeft > 0 ? gapLeft : gapRight;
        if (gap >= 0.7 && gap <= 4.8) {
          const x0 = gapLeft > 0 ? a.maxX : b.maxX;
          const x1 = gapLeft > 0 ? b.minX : a.minX;
          const midZ = (zOverlapMin + zOverlapMax) * 0.5;
          alleys.push({
            id: `alley_x_${i}_${j}`,
            x: (x0 + x1) * 0.5,
            z: midZ,
            width: gap + 0.3,
            depth: zOverlap + 0.4,
            wireStart: { x: x0, z: midZ },
            wireEnd: { x: x1, z: midZ },
            wireY: Math.min(hA, hB) - 0.15,
          });
        }
      }

      // Vertical gap (front-to-back alley along X)
      const xOverlapMin = Math.max(a.minX, b.minX);
      const xOverlapMax = Math.min(a.maxX, b.maxX);
      const xOverlap = xOverlapMax - xOverlapMin;
      if (xOverlap >= 2.0) {
        const gapTop = b.minZ - a.maxZ;
        const gapBot = a.minZ - b.maxZ;
        const gap = gapTop > 0 ? gapTop : gapBot;
        if (gap >= 0.7 && gap <= 4.8) {
          const z0 = gapTop > 0 ? a.maxZ : b.maxZ;
          const z1 = gapTop > 0 ? b.minZ : a.minZ;
          const midX = (xOverlapMin + xOverlapMax) * 0.5;
          alleys.push({
            id: `alley_z_${i}_${j}`,
            x: midX,
            z: (z0 + z1) * 0.5,
            width: xOverlap + 0.4,
            depth: gap + 0.3,
            wireStart: { x: midX, z: z0 },
            wireEnd: { x: midX, z: z1 },
            wireY: Math.min(hA, hB) - 0.15,
          });
        }
      }
    }
  }

  // Door-to-path stepping stone connectors (within 5.5m)
  const connectors: AutoCourtyardConnector[] = [];
  if (paths.length > 0) {
    for (const model of models) {
      const ent = computeBuildingEntrance(model);
      if (!ent) continue;
      const doorOut: Point2D = {
        x: ent.doorX + ent.nx * 0.65,
        z: ent.doorZ + ent.nz * 0.65,
      };
      let bestPt: Point2D | null = null;
      let bestDist = 5.5;

      for (const path of paths) {
        for (let k = 0; k < path.points.length - 1; k++) {
          const p1 = path.points[k];
          const p2 = path.points[k + 1];
          const dx = p2.x - p1.x;
          const dz = p2.z - p1.z;
          const lenSq = dx * dx + dz * dz;
          const t = lenSq > 1e-4 ? Math.max(0, Math.min(1, ((doorOut.x - p1.x) * dx + (doorOut.z - p1.z) * dz) / lenSq)) : 0;
          const px = p1.x + dx * t;
          const pz = p1.z + dz * t;
          const d = Math.hypot(px - doorOut.x, pz - doorOut.z);
          if (d < bestDist && d > 0.55) {
            // Prefer paths roughly in front of the door
            const dirDot = ((px - ent.doorX) * ent.nx + (pz - ent.doorZ) * ent.nz) / Math.max(0.1, d);
            if (dirDot > -0.15) {
              bestDist = d;
              bestPt = { x: px, z: pz };
            }
          }
        }
      }

      if (bestPt) {
        connectors.push({ from: doorOut, to: bestPt });
      }
    }
  }

  return { alleys, connectors };
}

// ---------------------------------------------------------------------------
// 5. Long-Press Building Drag Relocation Helper
// ---------------------------------------------------------------------------

/**
 * Pure segmented window-bay layout helper for front, side, and back facades.
 * Guarantees every placed window stays strictly inside [-(edgeLen/2 - cornerMargin), +(edgeLen/2 - cornerMargin)]
 * without clipping wall corners, overlapping adjacent windows, or encroaching on the front entrance door.
 */
export interface FacadeWindowLayoutOptions {
  edgeLen: number;
  winW: number;
  desiredCount: number;
  cornerMargin?: number;
  minGap?: number;
  /** Half-width of centered entrance door/frame exclusion zone (0 for upper floors & side/back walls). */
  centerExclusionHalf?: number;
}

export function computeFacadeWindowPositions({
  edgeLen,
  winW,
  desiredCount,
  cornerMargin = 0.28,
  minGap = 0.24,
  centerExclusionHalf = 0,
}: FacadeWindowLayoutOptions): number[] {
  if (desiredCount <= 0 || winW <= 0) return [];
  const halfEdge = edgeLen / 2;
  const outerCenterLimit = halfEdge - cornerMargin - winW / 2;
  if (outerCenterLimit < -1e-4) return [];

  // Ground-floor front facade: split into symmetric left & right bays flanking the entrance door
  if (centerExclusionHalf > 0) {
    const innerCenterLimit = centerExclusionHalf + minGap + winW / 2;
    if (outerCenterLimit < innerCenterLimit - 1e-4) return [];

    const baySpan = Math.max(0, outerCenterLimit - innerCenterLimit);
    const maxPerSide = 1 + Math.floor(baySpan / (winW + minGap));
    const perSide = Math.max(1, Math.min(Math.ceil(desiredCount / 2), maxPerSide));

    const positions: number[] = [];
    for (const side of [-1, 1]) {
      for (let k = 0; k < perSide; k++) {
        const centerDist =
          perSide === 1
            ? (innerCenterLimit + outerCenterLimit) * 0.5
            : innerCenterLimit + (k / (perSide - 1)) * baySpan;
        positions.push(Number((side * centerDist).toFixed(4)));
      }
    }
    return positions;
  }

  // Uninterrupted wall segment (upper floors & side/back facades)
  const usableSpan = Math.max(0, outerCenterLimit * 2);
  const maxFit = 1 + Math.floor(usableSpan / (winW + minGap));
  const count = Math.max(1, Math.min(desiredCount, maxFit));
  if (count === 1) return [0];

  const positions: number[] = [];
  for (let k = 0; k < count; k++) {
    const wx = -outerCenterLimit + (k / (count - 1)) * usableSpan;
    positions.push(Number(wx.toFixed(4)));
  }
  return positions;
}

/**
 * Translates a building's footprint by (dx, dz) snapped to 0.5m.
 * Clamps (dx, dz) uniformly against the room's full bounding box so every wall shifts
 * identically — guaranteeing footprint shape & area remain 100% invariant after move.
 * If the building shares walls with neighbors, it detaches cleanly into a copy at the new offset
 * without breaking the neighboring room!
 */
export function translateRoomWalls(
  model: RenderBuildingModel,
  allWalls: WallSegment[],
  rawDx: number,
  rawDz: number,
  cityWalls: CityWallSegment[],
  snapStep = 0.5,
): { ok: boolean; nextWalls: WallSegment[]; dx: number; dz: number; reason?: string } {
  const roomWallIds = new Set(model.topology.wallIds);
  // Only preserve an original wall in place if another DISTINCT closed room actually still uses it.
  // Prevents leaving behind orphaned wall remnants/ghosts at the old building footprint.
  const otherRoomWallIds = new Set<string>();
  const currentRooms = extractClosedRooms(allWalls);
  for (const r of currentRooms) {
    if (r.roomId === model.topology.roomId) continue;
    for (const wid of r.wallIds) otherRoomWallIds.add(wid);
  }
  const sharedWallIds = new Set<string>();
  for (const wid of model.topology.sharedWallIds) {
    if (otherRoomWallIds.has(wid)) sharedWallIds.add(wid);
  }

  // Compute exact wall-vertex bounding box so world-edge clamping shifts all walls uniformly
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const w of allWalls) {
    if (!roomWallIds.has(w.id)) continue;
    minX = Math.min(minX, w.x1, w.x2);
    maxX = Math.max(maxX, w.x1, w.x2);
    minZ = Math.min(minZ, w.z1, w.z2);
    maxZ = Math.max(maxZ, w.z1, w.z2);
  }
  if (!Number.isFinite(minX)) {
    return { ok: false, nextWalls: allWalls, dx: 0, dz: 0, reason: '未找到可移动墙体' };
  }

  let dx = snapStep > 0 ? Math.round(rawDx / snapStep) * snapStep : Math.round(rawDx * 100) / 100;
  let dz = snapStep > 0 ? Math.round(rawDz / snapStep) * snapStep : Math.round(rawDz * 100) / 100;

  // Uniform rigid clamp within [-WORLD_HALF, WORLD_HALF] — never distorts footprint area!
  const minAllowedDx = -WORLD_HALF - minX;
  const maxAllowedDx = WORLD_HALF - maxX;
  const minAllowedDz = -WORLD_HALF - minZ;
  const maxAllowedDz = WORLD_HALF - maxZ;
  dx = Math.max(minAllowedDx, Math.min(maxAllowedDx, dx));
  dz = Math.max(minAllowedDz, Math.min(maxAllowedDz, dz));
  if (snapStep > 0) {
    // Keep snapped inside allowed bounds without exceeding them
    const snappedDx = Math.round(dx / snapStep) * snapStep;
    const snappedDz = Math.round(dz / snapStep) * snapStep;
    if (snappedDx >= minAllowedDx - 1e-6 && snappedDx <= maxAllowedDx + 1e-6) dx = snappedDx;
    if (snappedDz >= minAllowedDz - 1e-6 && snappedDz <= maxAllowedDz + 1e-6) dz = snappedDz;
  }
  dx = Math.round(dx * 100) / 100;
  dz = Math.round(dz * 100) / 100;

  const minMove = snapStep > 0 ? snapStep * 0.5 : 0.01;
  if (Math.abs(dx) < minMove && Math.abs(dz) < minMove) {
    return { ok: false, nextWalls: allWalls, dx: 0, dz: 0, reason: '位置未变动' };
  }

  // Build candidate translated walls for collision check
  const movedWalls: WallSegment[] = [];
  for (const w of allWalls) {
    if (!roomWallIds.has(w.id)) continue;
    const candidate: WallSegment = {
      ...w,
      id: sharedWallIds.has(w.id) ? `${w.id}_mv_${Date.now().toString(36)}` : w.id,
      x1: Math.round((w.x1 + dx) * 100) / 100,
      z1: Math.round((w.z1 + dz) * 100) / 100,
      x2: Math.round((w.x2 + dx) * 100) / 100,
      z2: Math.round((w.z2 + dz) * 100) / 100,
    };
    if (isBuildingWallBlockedByCityWalls(candidate, cityWalls)) {
      return { ok: false, nextWalls: allWalls, dx, dz, reason: '目标位置与城墙重叠，已取消移动' };
    }
    movedWalls.push(candidate);
  }

  const nextWalls: WallSegment[] = [];
  for (const w of allWalls) {
    if (roomWallIds.has(w.id)) {
      if (sharedWallIds.has(w.id)) {
        // Keep original shared wall so neighbor stays intact
        nextWalls.push(w);
      }
      // Non-shared wall will be replaced by translated version below
    } else {
      nextWalls.push(w);
    }
  }
  nextWalls.push(...movedWalls);

  return { ok: true, nextWalls, dx, dz };
}

/**
 * Clones a building's footprint walls at an offset (dx, dz) without altering the original building.
 */
export function cloneRoomWalls(
  model: RenderBuildingModel,
  allWalls: WallSegment[],
  rawDx: number,
  rawDz: number,
  cityWalls: CityWallSegment[],
): { ok: boolean; nextWalls: WallSegment[]; dx: number; dz: number; reason?: string } {
  const dx = snapCoord(rawDx);
  const dz = snapCoord(rawDz);
  const roomWallIds = new Set(model.topology.wallIds);
  const stamp = Date.now().toString(36);
  const clonedWalls: WallSegment[] = [];
  let idx = 0;

  for (const w of allWalls) {
    if (!roomWallIds.has(w.id)) continue;
    const candidate: WallSegment = {
      ...w,
      id: `w_dup_${stamp}_${(idx++).toString(36)}`,
      x1: Math.round(clampWorld(w.x1 + dx) * 100) / 100,
      z1: Math.round(clampWorld(w.z1 + dz) * 100) / 100,
      x2: Math.round(clampWorld(w.x2 + dx) * 100) / 100,
      z2: Math.round(clampWorld(w.z2 + dz) * 100) / 100,
    };
    if (isBuildingWallBlockedByCityWalls(candidate, cityWalls)) {
      return { ok: false, nextWalls: allWalls, dx, dz, reason: '复制位置与城墙重叠，已取消' };
    }
    clonedWalls.push(candidate);
  }

  if (clonedWalls.length < 3) {
    return { ok: false, nextWalls: allWalls, dx, dz, reason: '建筑围合结构不完整，无法复制' };
  }

  return { ok: true, nextWalls: [...allWalls, ...clonedWalls], dx, dz };
}

/** Hit-test decorative props or road paths for 3D/2D erase */
export function findNearestPropOrPath(
  p: Point2D,
  props: DecorProp[],
  paths: RoadPath[],
  maxDist = 2.4,
): { kind: 'prop'; id: string } | { kind: 'path'; id: string } | null {
  let bestDist = maxDist;
  let best: { kind: 'prop'; id: string } | { kind: 'path'; id: string } | null = null;

  for (const pr of props) {
    const obb = hitTestDecorPropOBB(p, pr, 0.25);
    if (obb.hit && obb.worldDist < bestDist + 2.0) {
      const score = obb.insideCore ? obb.normDist * 0.5 : obb.normDist;
      if (!best || score < bestDist) {
        bestDist = score;
        best = { kind: 'prop', id: pr.id };
      }
    }
  }

  for (const path of paths) {
    for (let i = 0; i < path.points.length - 1; i++) {
      const a = path.points[i];
      const b = path.points[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const lenSq = dx * dx + dz * dz;
      const t = lenSq > 1e-4 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / lenSq)) : 0;
      const d = Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
      if (d < Math.max(path.width * 0.65, 1.4) && d < bestDist) {
        bestDist = d;
        best = { kind: 'path', id: path.id };
      }
    }
  }

  return best;
}

// ---------------------------------------------------------------------------
// 5. RoadPath & TerrainStamp Transform + Tolerant Multi-Entity Picking Helpers
// ---------------------------------------------------------------------------

export function getRoadPathCentroid(path: RoadPath): Point2D {
  if (!path.points.length) return { x: 0, z: 0 };
  let sx = 0;
  let sz = 0;
  for (const pt of path.points) {
    sx += pt.x;
    sz += pt.z;
  }
  return {
    x: Math.round((sx / path.points.length) * 100) / 100,
    z: Math.round((sz / path.points.length) * 100) / 100,
  };
}

export function translateRoadPath(path: RoadPath, dx: number, dz: number): RoadPath {
  return {
    ...path,
    points: path.points.map((pt) => ({
      x: Math.round(clampWorld(pt.x + dx) * 100) / 100,
      z: Math.round(clampWorld(pt.z + dz) * 100) / 100,
    })),
  };
}

export function rotateRoadPathToRad(path: RoadPath, nextRotRad: number): RoadPath {
  const prevRot = path.rot ?? 0;
  const delta = nextRotRad - prevRot;
  if (Math.abs(delta) < 1e-6) return { ...path, rot: nextRotRad };
  const c = getRoadPathCentroid(path);
  const cos = Math.cos(delta);
  const sin = Math.sin(delta);
  return {
    ...path,
    rot: nextRotRad,
    points: path.points.map((pt) => {
      const rx = pt.x - c.x;
      const rz = pt.z - c.z;
      return {
        x: Math.round(clampWorld(c.x + rx * cos - rz * sin) * 100) / 100,
        z: Math.round(clampWorld(c.z + rx * sin + rz * cos) * 100) / 100,
      };
    }),
  };
}

export function scaleRoadPath(
  path: RoadPath,
  opts: { scale?: number; scaleX?: number; scaleZ?: number },
): RoadPath {
  const prevScale = Math.max(0.5, Math.min(2.0, path.scale ?? 1));
  const prevSx = Math.max(0.5, Math.min(2.5, path.scaleX ?? 1));
  const prevSz = Math.max(0.5, Math.min(2.5, path.scaleZ ?? 1));

  const nextScale =
    opts.scale !== undefined ? Math.max(0.5, Math.min(2.0, opts.scale)) : prevScale;
  const nextSx =
    opts.scaleX !== undefined ? Math.max(0.5, Math.min(2.5, opts.scaleX)) : prevSx;
  const nextSz =
    opts.scaleZ !== undefined ? Math.max(0.5, Math.min(2.5, opts.scaleZ)) : prevSz;

  const factorLen = (nextScale * nextSx) / (prevScale * prevSx);
  const factorWid = (nextScale * nextSz) / (prevScale * prevSz);
  const c = getRoadPathCentroid(path);

  return {
    ...path,
    scale: Math.round(nextScale * 100) / 100,
    scaleX: Math.round(nextSx * 100) / 100,
    scaleZ: Math.round(nextSz * 100) / 100,
    width: Math.round(Math.max(0.9, Math.min(7.5, path.width * factorWid)) * 100) / 100,
    points: path.points.map((pt) => ({
      x: Math.round(clampWorld(c.x + (pt.x - c.x) * factorLen) * 100) / 100,
      z: Math.round(clampWorld(c.z + (pt.z - c.z) * factorLen) * 100) / 100,
    })),
  };
}

export function getTerrainStampRadii(st: TerrainStamp): {
  rx: number;
  rz: number;
  rot: number;
} {
  const baseR = Math.max(1.5, Math.min(45, st.radius));
  const uni = Math.max(0.5, Math.min(2.5, st.scale ?? 1));
  const sx = Math.max(0.4, Math.min(2.5, st.scaleX ?? 1));
  const sz = Math.max(0.4, Math.min(2.5, st.scaleZ ?? 1));
  return {
    rx: Math.max(1.2, Math.min(60, baseR * uni * sx)),
    rz: Math.max(1.2, Math.min(60, baseR * uni * sz)),
    rot: typeof st.rot === 'number' && Number.isFinite(st.rot) ? st.rot : 0,
  };
}

export function translateTerrainStamp(st: TerrainStamp, dx: number, dz: number): TerrainStamp {
  return {
    ...st,
    x: Math.round(clampWorld(st.x + dx) * 100) / 100,
    z: Math.round(clampWorld(st.z + dz) * 100) / 100,
  };
}

export function rotateTerrainStampToRad(st: TerrainStamp, nextRotRad: number): TerrainStamp {
  return {
    ...st,
    rot: nextRotRad,
  };
}

export function scaleTerrainStamp(
  st: TerrainStamp,
  opts: { scale?: number; scaleX?: number; scaleZ?: number },
): TerrainStamp {
  return {
    ...st,
    scale:
      opts.scale !== undefined
        ? Math.round(Math.max(0.5, Math.min(2.0, opts.scale)) * 100) / 100
        : (st.scale ?? 1),
    scaleX:
      opts.scaleX !== undefined
        ? Math.round(Math.max(0.4, Math.min(2.5, opts.scaleX)) * 100) / 100
        : (st.scaleX ?? 1),
    scaleZ:
      opts.scaleZ !== undefined
        ? Math.round(Math.max(0.4, Math.min(2.5, opts.scaleZ)) * 100) / 100
        : (st.scaleZ ?? 1),
  };
}

export function setTerrainStampStrengthFromElevation(st: TerrainStamp, elev: number): TerrainStamp {
  // Elevation slider maps directly to hill height / water depth adjustment while staying bounded
  const clamped = Math.max(0.35, Math.min(6.0, Math.round(Math.abs(elev) * 100) / 100));
  if (st.kind === 'flatten') {
    return { ...st, targetY: Math.round(Math.max(-1.0, Math.min(6.0, elev)) * 100) / 100 };
  }
  return { ...st, strength: clamped };
}

export function distancePointToRoadPath(pt: Point2D, path: RoadPath): number {
  let minDist = Infinity;
  for (let i = 0; i < path.points.length - 1; i++) {
    const a = path.points[i];
    const b = path.points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz;
    const t =
      lenSq > 1e-4 ? Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.z - a.z) * dz) / lenSq)) : 0;
    const d = Math.hypot(pt.x - (a.x + dx * t), pt.z - (a.z + dz * t));
    if (d < minDist) minDist = d;
  }
  return minDist;
}

export function hitTestRoadPath(pt: Point2D, paths: RoadPath[], extraTol = 0.85): RoadPath | null {
  let best: RoadPath | null = null;
  let bestDist = Infinity;
  for (const path of paths) {
    const d = distancePointToRoadPath(pt, path);
    const limit = Math.max(1.25, path.width * 0.55 + extraTol);
    if (d <= limit && d < bestDist) {
      bestDist = d;
      best = path;
    }
  }
  return best;
}

/**
 * Picks the most relevant TerrainStamp (mountain / river-lake / flatten) containing `pt`.
 * Prefers smaller, more localized stamps (e.g., a pond/creek inside a hillside) and higher closeness to center.
 */
export function hitTestTerrainStamp(pt: Point2D, stamps: TerrainStamp[]): TerrainStamp | null {
  let best: TerrainStamp | null = null;
  let bestScore = Infinity;

  for (const st of stamps) {
    const { rx, rz, rot } = getTerrainStampRadii(st);
    const dx = pt.x - st.x;
    const dz = pt.z - st.z;
    const cosR = rot !== 0 ? Math.cos(-rot) : 1;
    const sinR = rot !== 0 ? Math.sin(-rot) : 0;
    const lx = rot !== 0 ? dx * cosR - dz * sinR : dx;
    const lz = rot !== 0 ? dx * sinR + dz * cosR : dz;
    const normDist = Math.hypot(lx / rx, lz / rz);
    if (normDist > 1.06) continue;

    // Slight priority bonus for river/lake over broad surrounding raise hill when overlapping
    const kindBonus = st.kind === 'river' ? -0.18 : st.kind === 'raise' ? -0.04 : 0.1;
    const sizePenalty = Math.min(0.25, Math.max(rx, rz) / 120);
    const score = normDist + kindBonus + sizePenalty;
    if (score < bestScore) {
      bestScore = score;
      best = st;
    }
  }

  return best;
}

/**
 * Unified tolerant fallback picker used when exact 3D mesh raycasting misses thin/small
 * objects (lanterns, bridges, trees, narrow roads) or clicks directly on mountains/water bodies.
 * Priority: small props & bridges -> gates & towers -> trees -> buildings -> city walls -> roads -> terrain/water stamps.
 */
export function pickFallbackEntityAtGroundPt(
  pt: Point2D,
  scene: {
    models: RenderBuildingModel[];
    props: DecorProp[];
    trees: TreeItem[];
    cityWalls: CityWallSegment[];
    cityGates: CityGate[];
    cityTowers: CityTowerNode[];
    paths: RoadPath[];
    terrainStamps: TerrainStamp[];
  },
  options?: { isTouch?: boolean },
): SelectedEntity | null {
  const touchPad = options?.isTouch ? 0.35 : 0;

  // 1) Foreground props & stone bridges (oriented OBB matching rot + scale + planar margin)
  let bestProp: { id: string; score: number } | null = null;
  for (const pr of scene.props) {
    const obb = hitTestDecorPropOBB(pt, pr, touchPad);
    if (!obb.hit) continue;
    // Prefer bridges & direct core hits over peripheral margins
    const score = obb.normDist - (pr.kind === 'bridge' ? 0.12 : 0) - (obb.insideCore ? 0.2 : 0);
    if (!bestProp || score < bestProp.score) {
      bestProp = { id: pr.id, score };
    }
  }
  if (bestProp) return { kind: 'prop', id: bestProp.id };

  // 2) City gates & corner/bastion towers
  for (const g of scene.cityGates) {
    const tol = Math.max(2.6, g.width * 0.65 * (g.scale ?? 1));
    if (Math.hypot(pt.x - g.x, pt.z - g.z) <= tol) {
      return { kind: 'city_gate', id: g.id };
    }
  }
  for (const tw of scene.cityTowers) {
    const tol = Math.max(2.1, 2.2 * (tw.scale ?? 1));
    if (Math.hypot(pt.x - tw.x, pt.z - tw.z) <= tol) {
      return { kind: 'city_tower', id: tw.id };
    }
  }

  // 3) Trees (tolerant canopy/trunk radius)
  let bestTree: { id: string; dist: number } | null = null;
  for (const t of scene.trees) {
    const tol = Math.max(1.5, 1.55 * (t.scale || 1));
    const d = Math.hypot(pt.x - t.x, pt.z - t.z);
    if (d <= tol && (!bestTree || d < bestTree.dist)) {
      bestTree = { id: t.id, dist: d };
    }
  }
  if (bestTree) return { kind: 'tree', id: bestTree.id };

  // 4) Buildings (bounding box + small tolerance)
  for (const m of scene.models) {
    const { minX, maxX, minZ, maxZ, centerX, centerZ } = m.topology.bbox;
    const sc = Math.max(0.5, Math.min(2.0, m.meta.scale ?? 1));
    const hw = ((maxX - minX) * 0.5) * sc + 0.6;
    const hd = ((maxZ - minZ) * 0.5) * sc + 0.6;
    if (Math.abs(pt.x - centerX) <= hw && Math.abs(pt.z - centerZ) <= hd) {
      return { kind: 'building', id: m.topology.roomId };
    }
  }

  // 5) City walls
  let bestCw: { id: string; dist: number } | null = null;
  for (const w of scene.cityWalls) {
    const dx = w.x2 - w.x1;
    const dz = w.z2 - w.z1;
    const lenSq = dx * dx + dz * dz;
    const t =
      lenSq > 1e-4 ? Math.max(0, Math.min(1, ((pt.x - w.x1) * dx + (pt.z - w.z1) * dz) / lenSq)) : 0;
    const d = Math.hypot(pt.x - (w.x1 + dx * t), pt.z - (w.z1 + dz * t));
    const tol = Math.max(1.75, 1.45 * (w.scale ?? 1));
    if (d <= tol && (!bestCw || d < bestCw.dist)) {
      bestCw = { id: w.id, dist: d };
    }
  }
  if (bestCw) return { kind: 'city_wall', id: bestCw.id };

  // 6) Roads
  const hitRoad = hitTestRoadPath(pt, scene.paths, 0.9);
  if (hitRoad) return { kind: 'road_path', id: hitRoad.id };

  // 7) Mountains & Water bodies / Lakes (TerrainStamps)
  const hitTerrain = hitTestTerrainStamp(pt, scene.terrainStamps);
  if (hitTerrain) return { kind: 'terrain_stamp', id: hitTerrain.id };

  return null;
}

