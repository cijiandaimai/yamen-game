/**
 * Pure 2D Blueprint Geometry, Picking, Placement Validation & Label Avoidance Helpers
 *
 * Keeps BlueprintCanvas2D deterministic, responsive, and cleanly verifiable:
 * - Full-category 2D picking (buildings w/ rotation+scale, trees, city walls, gates, towers, props/bridges, roads, terrain/water)
 * - Transformed 2D building polygon + bbox calculation for live rotate/scale graphic feedback
 * - Placement validation for mountains, rivers/lakes, stone bridges, and props in 2D
 * - Label truncation, canvas-edge clamping, and overlap avoidance for 2D plaques & badges
 */

import type {
  CityGate,
  CityTowerNode,
  CityWallSegment,
  DecorProp,
  DecorPropKind,
  Point2D,
  RenderBuildingModel,
  RoadPath,
  SelectedEntity,
  TerrainStamp,
  TreeItem,
  WallSegment,
} from '../types/act2';
import {
  PROP_SPECS,
  TERRAIN_CORE_HALF,
  WATER_LEVEL_Y,
  getTerrainStampRadii,
  hitTestDecorPropOBB,
  hitTestRoadPath,
  hitTestTerrainStamp,
  type TerrainHeightField,
} from '../engine/Act2DioramaData';
import { CITY_WALL_SPECS, hitTestCityGate, hitTestCityWall } from '../engine/Act2CityWalls';

function isPointInPolygon2D(pt: Point2D, poly: Point2D[]): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    const intersect =
      zi > pt.z !== zj > pt.z &&
      pt.x < ((xj - xi) * (pt.z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export interface TransformedPolygon2D {
  points: Point2D[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  centerX: number;
  centerZ: number;
}

/**
 * Applies a building's live 2D rotation (`rotRad`, matching 3D Y-axis rotation) and uniform `scale`
 * around its footprint center `(centerX, centerZ)`.
 * Note: In Three.js, rotating around +Y by `rot` transforms `(dx, dz)` to:
 *   x' = dx * cos(rot) + dz * sin(rot)
 *   z' = -dx * sin(rot) + dz * cos(rot)
 */
export function transformPolygon2D(
  polygon: Point2D[],
  centerX: number,
  centerZ: number,
  rotRad = 0,
  scale = 1,
): TransformedPolygon2D {
  const sc = Math.max(0.5, Math.min(2.0, Number.isFinite(scale) ? scale : 1));
  const rot = Number.isFinite(rotRad) ? rotRad : 0;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  const points = polygon.map((p) => {
    const dx = (p.x - centerX) * sc;
    const dz = (p.z - centerZ) * sc;
    const x = centerX + dx * cosR + dz * sinR;
    const z = centerZ - dx * sinR + dz * cosR;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    return { x, z };
  });

  if (points.length === 0) {
    minX = maxX = centerX;
    minZ = maxZ = centerZ;
  }

  return { points, minX, maxX, minZ, maxZ, centerX, centerZ };
}

/**
 * Computes the screen-friendly rotation & scale summary text for a transformed building.
 */
export function formatBuildingTransformBadge(rotRad = 0, scale = 1): string | null {
  const degRaw = Math.round(((rotRad * 180) / Math.PI) % 360);
  const deg = degRaw > 180 ? degRaw - 360 : degRaw < -180 ? degRaw + 360 : degRaw;
  const sc = Math.max(0.5, Math.min(2.0, Number.isFinite(scale) ? scale : 1));
  const hasRot = Math.abs(deg) >= 1;
  const hasScale = Math.abs(sc - 1) >= 0.01;
  if (!hasRot && !hasScale) return null;
  if (hasRot && hasScale) return `转 ${deg}° · 缩 ${sc.toFixed(2)}×`;
  if (hasRot) return `转 ${deg}°`;
  return `缩 ${sc.toFixed(2)}×`;
}

export interface Scene2DPickInput {
  models: RenderBuildingModel[];
  trees: TreeItem[];
  cityWalls: CityWallSegment[];
  cityTowers: CityTowerNode[];
  cityGates: CityGate[];
  props: DecorProp[];
  paths: RoadPath[];
  terrainStamps: TerrainStamp[];
}

function distToSegment2D(p: Point2D, a: Point2D, b: Point2D): number {
  const vx = b.x - a.x;
  const vz = b.z - a.z;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-8) return Math.hypot(p.x - a.x, p.z - a.z);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.z - a.z) * vz) / lenSq));
  return Math.hypot(p.x - (a.x + vx * t), p.z - (a.z + vz * t));
}

function isNearPolygonEdge2D(pt: Point2D, poly: Point2D[], tol: number): boolean {
  if (poly.length < 3 || tol <= 0) return false;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (distToSegment2D(pt, a, b) <= tol) return true;
  }
  return false;
}

/**
 * Unified, forgiving 2D entity picker with consistent occlusion priority:
 * 1) City Gates & Bastion/Corner Towers (capped pixel radius so zoomed-out taps on walls aren't stolen)
 * 2) Props & Stone Bridges (rotated/scaled OBB + capped pixel radius)
 * 3) Buildings (exact rotated & scaled polygon hit, never steals adjacent city walls via AABB corners)
 * 4) Trees (core) vs City Walls (scaled/rotated/legacy rampart body + capped touch tolerance)
 * 5) Roads (wins over outer wall halo when cursor is directly on an adjacent road)
 * 6) Terrain & Water Stamps (mountains, lakes/rivers, plateaus)
 */
export function pickEntityIn2D(
  pt: Point2D,
  ppm: number,
  scene: Scene2DPickInput,
  options?: { isTouch?: boolean },
): SelectedEntity | null {
  const safePpm = Math.max(0.25, ppm);
  const pxToWorld = (px: number) => px / safePpm;
  const isTouch = Boolean(options?.isTouch);

  // Pre-evaluate best city wall candidate (respecting scale, rotated endpoints, and legacy missing fields)
  const cwExtra = Math.min(isTouch ? 2.4 : 1.65, Math.max(0.65, pxToWorld(isTouch ? 18 : 13)));
  let bestCityWall: {
    id: string;
    dist: number;
    halfThick: number;
    margin: number;
    onBody: boolean;
  } | null = null;
  for (const cw of scene.cityWalls) {
    if (
      !cw ||
      !Number.isFinite(cw.x1) ||
      !Number.isFinite(cw.z1) ||
      !Number.isFinite(cw.x2) ||
      !Number.isFinite(cw.z2)
    ) {
      continue;
    }
    const spec = CITY_WALL_SPECS[cw.mat] ?? CITY_WALL_SPECS.brick;
    const sc = Math.max(
      0.5,
      Math.min(2.0, typeof cw.scale === 'number' && Number.isFinite(cw.scale) ? cw.scale : 1),
    );
    const halfThick = spec.thickness * sc * 0.5;
    const dist = distToSegment2D(pt, { x: cw.x1, z: cw.z1 }, { x: cw.x2, z: cw.z2 });
    const tol = halfThick + cwExtra;
    if (dist <= tol) {
      const margin = Math.max(0, dist - halfThick);
      if (
        !bestCityWall ||
        margin < bestCityWall.margin - 1e-4 ||
        (Math.abs(margin - bestCityWall.margin) <= 1e-4 && dist < bestCityWall.dist)
      ) {
        bestCityWall = {
          id: cw.id,
          dist,
          halfThick,
          margin,
          onBody: dist <= halfThick + 0.45,
        };
      }
    }
  }
  // Fallback through hitTestCityWall for strict parity if needed
  if (!bestCityWall && scene.cityWalls.length > 0) {
    const fallbackCw = hitTestCityWall(pt, scene.cityWalls, cwExtra);
    if (fallbackCw) {
      const spec = CITY_WALL_SPECS[fallbackCw.mat] ?? CITY_WALL_SPECS.brick;
      const sc = Math.max(0.5, Math.min(2.0, fallbackCw.scale ?? 1));
      const halfThick = spec.thickness * sc * 0.5;
      const dist = distToSegment2D(
        pt,
        { x: fallbackCw.x1, z: fallbackCw.z1 },
        { x: fallbackCw.x2, z: fallbackCw.z2 },
      );
      bestCityWall = {
        id: fallbackCw.id,
        dist,
        halfThick,
        margin: Math.max(0, dist - halfThick),
        onBody: dist <= halfThick + 0.45,
      };
    }
  }

  // 1) City gates (capped pixel radius so gates don't swallow adjacent wall spans when zoomed out)
  const gateTol = Math.min(isTouch ? 4.0 : 3.0, Math.max(2.2, pxToWorld(isTouch ? 20 : 15)));
  const gateHit = hitTestCityGate(pt, scene.cityGates, gateTol);
  if (gateHit) return { kind: 'city_gate', id: gateHit.id };

  // 2) City towers (corner & bastion towers — capped pixel radius so wall clicks aren't stolen)
  let bestTower: { id: string; dist: number } | null = null;
  for (const tw of scene.cityTowers) {
    const sc = Math.max(0.5, Math.min(2.0, tw.scale ?? 1));
    const tol = Math.min(3.0 * sc, Math.max(1.8 * sc, pxToWorld(isTouch ? 15 : 12)));
    const d = Math.hypot(pt.x - tw.x, pt.z - tw.z);
    if (d <= tol && (!bestTower || d < bestTower.dist)) {
      bestTower = { id: tw.id, dist: d };
    }
  }
  if (bestTower) return { kind: 'city_tower', id: bestTower.id };

  // 3) Props & Stone Bridges (rotated & scaled OBB + planar/pixel tolerance, higher priority than roads & water)
  // Capped pixel forgiveness prevents zoomed-out props from stealing neighboring buildings/river clicks.
  const propExtraPxWorld = Math.min(1.8, pxToWorld(isTouch ? 14 : 9));
  let bestProp: { id: string; score: number } | null = null;
  for (const pr of scene.props) {
    const obb = hitTestDecorPropOBB(pt, pr, propExtraPxWorld);
    if (!obb.hit) continue;
    const score = obb.normDist - (pr.kind === 'bridge' ? 0.15 : 0) - (obb.insideCore ? 0.25 : 0);
    if (!bestProp || score < bestProp.score) {
      bestProp = { id: pr.id, score };
    }
  }
  if (bestProp) return { kind: 'prop', id: bestProp.id };

  // 4) Buildings (exact rotated & scaled polygon hit so city walls never steal adjacent buildings,
  // and rotated building AABB empty corners never steal adjacent city walls)
  const bldEdgePad = Math.min(0.45, pxToWorld(isTouch ? 5 : 3));
  for (let i = scene.models.length - 1; i >= 0; i--) {
    const m = scene.models[i];
    const tp = transformPolygon2D(
      m.topology.polygon,
      m.topology.bbox.centerX,
      m.topology.bbox.centerZ,
      m.meta.rot ?? 0,
      m.meta.scale ?? 1,
    );
    if (
      pt.x >= tp.minX - bldEdgePad &&
      pt.x <= tp.maxX + bldEdgePad &&
      pt.z >= tp.minZ - bldEdgePad &&
      pt.z <= tp.maxZ + bldEdgePad
    ) {
      if (isPointInPolygon2D(pt, tp.points)) {
        return { kind: 'building', id: m.topology.roomId };
      }
      if (!bestCityWall?.onBody && isNearPolygonEdge2D(pt, tp.points, bldEdgePad)) {
        return { kind: 'building', id: m.topology.roomId };
      }
    }
  }

  // 5) Trees (capped tolerance) vs City Wall rampart body
  let bestTree: { id: string; dist: number; scale: number } | null = null;
  for (const t of scene.trees) {
    const sc = Math.max(0.5, Math.min(2.0, t.scale || 1));
    const tol = Math.min(2.2 * sc, Math.max(1.35 * sc, pxToWorld(isTouch ? 13 : 10)));
    const d = Math.hypot(pt.x - t.x, pt.z - t.z);
    if (d <= tol && (!bestTree || d < bestTree.dist)) {
      bestTree = { id: t.id, dist: d, scale: sc };
    }
  }
  if (bestTree && bestTree.dist <= 0.9 * bestTree.scale) {
    return { kind: 'tree', id: bestTree.id };
  }
  if (bestCityWall?.onBody) {
    return { kind: 'city_wall', id: bestCityWall.id };
  }
  if (bestTree) {
    return { kind: 'tree', id: bestTree.id };
  }

  // 6) City wall forgiveness halo vs direct hit on an adjacent road
  if (bestCityWall) {
    const directRoadHit = hitTestRoadPath(pt, scene.paths, 0.75);
    if (directRoadHit && bestCityWall.margin > 0.55) {
      return { kind: 'road_path', id: directRoadHit.id };
    }
    return { kind: 'city_wall', id: bestCityWall.id };
  }

  // 7) Roads
  const roadHit = hitTestRoadPath(
    pt,
    scene.paths,
    Math.min(2.2, Math.max(1.0, pxToWorld(isTouch ? 14 : 11))),
  );
  if (roadHit) return { kind: 'road_path', id: roadHit.id };

  // 8) Terrain stamps (mountains / lakes / rivers / flatten)
  const terrainHit = hitTestTerrainStamp(pt, scene.terrainStamps);
  if (terrainHit) return { kind: 'terrain_stamp', id: terrainHit.id };

  // Secondary generous check for tiny terrain stamps zoomed out
  let bestStamp: { id: string; dist: number } | null = null;
  for (const st of scene.terrainStamps) {
    const { rx, rz } = getTerrainStampRadii(st);
    const tol = Math.max(Math.min(rx, rz), pxToWorld(14));
    const d = Math.hypot(pt.x - st.x, pt.z - st.z);
    if (d <= tol && (!bestStamp || d < bestStamp.dist)) {
      bestStamp = { id: st.id, dist: d };
    }
  }
  if (bestStamp) return { kind: 'terrain_stamp', id: bestStamp.id };

  return null;
}

export interface PropPlacementCheck2D {
  valid: boolean;
  overWater: boolean;
  reason?: string;
  hint: string;
}

/**
 * Validates prop placement in 2D mode (especially stone bridges over/near water, and avoiding building footprints).
 */
export function validatePropPlacement2D(
  kind: DecorPropKind,
  pt: Point2D,
  terrainField: TerrainHeightField,
  models: RenderBuildingModel[],
  _walls?: WallSegment[],
): PropPlacementCheck2D {
  const spec = PROP_SPECS[kind];
  const overWater = terrainField.isWaterAt(pt.x, pt.z);

  // Check if directly overlapping an existing building interior
  for (const m of models) {
    const tp = transformPolygon2D(
      m.topology.polygon,
      m.topology.bbox.centerX,
      m.topology.bbox.centerZ,
      m.meta.rot ?? 0,
      m.meta.scale ?? 1,
    );
    if (isPointInPolygon2D(pt, tp.points)) {
      return {
        valid: false,
        overWater,
        reason: '与已有房屋重叠',
        hint: `不可放在房屋内部（${spec.label}需移至空地或水岸）`,
      };
    }
  }

  if (kind === 'bridge') {
    if (overWater) {
      return {
        valid: true,
        overWater: true,
        hint: `跨水安放「${spec.label}」（${spec.baseCost}🪙）· 点击落位`,
      };
    }
    return {
      valid: true,
      overWater: false,
      hint: `平地/岸边安放「${spec.label}」（${spec.baseCost}🪙）· 可先挖河再架桥`,
    };
  }

  if (overWater) {
    return {
      valid: false,
      overWater: true,
      reason: '水面不可放置此物件',
      hint: `「${spec.label}」不可直接置于深水中（跨水请选石桥）`,
    };
  }

  return {
    valid: true,
    overWater: false,
    hint: `点击安放「${spec.label}」（${spec.baseCost}🪙）`,
  };
}

export interface TerrainPlacementCheck2D {
  valid: boolean;
  currentHeight: number;
  projectedWater: boolean;
  statusLabel: string;
}

/**
 * Validates 2D terrain sculpting (raise mountain / flatten / dig river) against the active 320x320m core
 * and reports live elevation & river water status.
 */
export function validateTerrainStamp2D(
  kind: TerrainStamp['kind'],
  pt: Point2D,
  radius: number,
  terrainField: TerrainHeightField,
): TerrainPlacementCheck2D {
  const limit = TERRAIN_CORE_HALF - 2;
  const inCore = Math.abs(pt.x) <= limit && Math.abs(pt.z) <= limit;
  const currentHeight = terrainField.getHeight(pt.x, pt.z);
  const alreadyWater = terrainField.isWaterAt(pt.x, pt.z);

  if (!inCore) {
    return {
      valid: false,
      currentHeight,
      projectedWater: alreadyWater,
      statusLabel: `超出山水核心区（±${TERRAIN_CORE_HALF}m内可塑形）`,
    };
  }

  if (kind === 'river') {
    const estDepth = Math.abs(Math.min(currentHeight, WATER_LEVEL_Y - 0.55) - WATER_LEVEL_Y);
    return {
      valid: true,
      currentHeight,
      projectedWater: true,
      statusLabel: alreadyWater
        ? `挖河加深 · 已有水面 · 半径 ${radius}m · 深约 ${estDepth.toFixed(1)}m`
        : `挖河引水 · 半径 ${radius}m · 落笔即出水（深约 ${estDepth.toFixed(1)}m）`,
    };
  }

  if (kind === 'raise') {
    const nextElev = Math.min(10.5, Math.max(0, currentHeight) + 1.35);
    return {
      valid: true,
      currentHeight,
      projectedWater: false,
      statusLabel: `堆山造峰 · 半径 ${radius}m · 现高 ${currentHeight.toFixed(1)}m → 约 +${nextElev.toFixed(1)}m`,
    };
  }

  return {
    valid: true,
    currentHeight,
    projectedWater: false,
    statusLabel: `压平整地 · 半径 ${radius}m · 现高 ${currentHeight.toFixed(1)}m → 0.0m`,
  };
}

/**
 * Truncates text cleanly with ellipsis so long names never overflow canvas badges or narrow screens.
 */
export function truncateLabelText(text: string, maxChars: number): string {
  const clean = text.trim();
  if (clean.length <= maxChars) return clean;
  if (maxChars <= 1) return '…';
  return `${clean.slice(0, maxChars - 1)}…`;
}

export interface CanvasRect2D {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Clamps a badge rectangle `(x, y, w, h)` strictly inside `[pad, canvasW - pad] x [pad, canvasH - pad]`.
 */
export function clampRectToCanvas(
  x: number,
  y: number,
  w: number,
  h: number,
  canvasW: number,
  canvasH: number,
  pad = 8,
): CanvasRect2D {
  const safeW = Math.min(w, Math.max(16, canvasW - pad * 2));
  const safeH = Math.min(h, Math.max(12, canvasH - pad * 2));
  const cx = Math.max(pad, Math.min(Math.max(pad, canvasW - pad - safeW), x));
  const cy = Math.max(pad, Math.min(Math.max(pad, canvasH - pad - safeH), y));
  return { x: cx, y: cy, w: safeW, h: safeH };
}

function rectsOverlap(a: CanvasRect2D, b: CanvasRect2D, gap = 3): boolean {
  return !(
    a.x + a.w + gap <= b.x ||
    b.x + b.w + gap <= a.x ||
    a.y + a.h + gap <= b.y ||
    b.y + b.h + gap <= a.y
  );
}

/**
 * Places a label rectangle inside the canvas while avoiding previously placed label rectangles.
 * Tries anchor center first, then small vertical/horizontal nudges; returns null if crowded out
 * (unless `force` is true, e.g. for the currently selected entity).
 */
export function placeNonOverlappingLabel(
  desiredX: number,
  desiredY: number,
  w: number,
  h: number,
  placed: CanvasRect2D[],
  canvasW: number,
  canvasH: number,
  pad = 8,
  force = false,
): CanvasRect2D | null {
  const offsets: Array<[number, number]> = [
    [0, 0],
    [0, -(h + 4)],
    [0, h + 4],
    [w * 0.55, 0],
    [-w * 0.55, 0],
    [0, -(h * 2 + 8)],
    [0, h * 2 + 8],
  ];

  for (const [ox, oy] of offsets) {
    const cand = clampRectToCanvas(desiredX + ox, desiredY + oy, w, h, canvasW, canvasH, pad);
    if (!placed.some((p) => rectsOverlap(cand, p, 3))) {
      placed.push(cand);
      return cand;
    }
  }

  if (force) {
    const fallback = clampRectToCanvas(desiredX, desiredY, w, h, canvasW, canvasH, pad);
    placed.push(fallback);
    return fallback;
  }
  return null;
}
