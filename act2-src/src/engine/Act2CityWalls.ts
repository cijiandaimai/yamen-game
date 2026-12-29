import type {
  CityGate,
  CityTowerNode,
  CityWallMaterial,
  CityWallSegment,
  Point2D,
  RoomTopology,
  TreeItem,
  WallSegment,
} from '../types/act2';
import {
  clampWorld,
  dist2D,
  pointInPolygon,
  projectPointOnSegment,
  snapToGrid,
} from './Act2Step2';
import { getBuildProficiency } from './saveBridge';

export const CITY_WALL_REFUND_RATE = 0.65;
export const CITY_GATE_REFUND_RATE = 0.7;
export const DEFAULT_GATE_WIDTH = 5.0; // meters
export const MIN_CITY_WALL_LENGTH = 2.0; // meters
export const BASTION_INTERVAL = 48.0; // auto-bastion spacing on long straight walls

export const DEFAULT_GATE_NAMES = [
  '安定门',
  '永宁门',
  '朝阳门',
  '德胜门',
  '宣武门',
  '崇文门',
  '正阳门',
  '阜成门',
];

export interface CityWallSpec {
  key: CityWallMaterial;
  label: string;
  shortDesc: string;
  thickness: number; // wall base thickness in meters
  height: number; // main parapet height in meters
  crenelHeight: number; // battlement height above walkway
  costPerMeter: number; // base coins per meter
  gateBaseCost: number; // base coins for building a gatehouse
  fill2D: string;
  stroke2D: string;
  towerFill2D: string;
  wallHex3D: string;
  walkwayHex3D: string;
  crenelHex3D: string;
  roofHex3D: string;
}

export const CITY_WALL_SPECS: Record<CityWallMaterial, CityWallSpec> = {
  rammed_earth: {
    key: 'rammed_earth',
    label: '夯土城墙',
    shortDesc: '版筑黄土，厚2.2m高4.2m，造价低廉适合初期围城',
    thickness: 2.2,
    height: 4.2,
    crenelHeight: 0.95,
    costPerMeter: 6,
    gateBaseCost: 80,
    fill2D: '#b9935d',
    stroke2D: '#6d4b24',
    towerFill2D: '#8f6432',
    wallHex3D: '#b48d5a',
    walkwayHex3D: '#9c7849',
    crenelHex3D: '#a6804f',
    roofHex3D: '#665b4d',
  },
  brick: {
    key: 'brick',
    label: '青砖城墙',
    shortDesc: '包砖固垒，厚2.8m高5.4m，兼顾坚固与古县气象',
    thickness: 2.8,
    height: 5.4,
    crenelHeight: 1.15,
    costPerMeter: 12,
    gateBaseCost: 140,
    fill2D: '#747a82',
    stroke2D: '#383e46',
    towerFill2D: '#555c66',
    wallHex3D: '#777e86',
    walkwayHex3D: '#616870',
    crenelHex3D: '#6b727a',
    roofHex3D: '#3f4954',
  },
  stone: {
    key: 'stone',
    label: '石砌城墙',
    shortDesc: '条石巨垒，厚3.4m高6.6m，雄关重镇固若金汤',
    thickness: 3.4,
    height: 6.6,
    crenelHeight: 1.3,
    costPerMeter: 20,
    gateBaseCost: 220,
    fill2D: '#98948a',
    stroke2D: '#494640',
    towerFill2D: '#6f6c64',
    wallHex3D: '#99958b',
    walkwayHex3D: '#807d75',
    crenelHex3D: '#8b877d',
    roofHex3D: '#2f3e4f',
  },
};

export const CITY_WALL_MAT_LIST: CityWallMaterial[] = ['rammed_earth', 'brick', 'stone'];

export function computeCityWallCost(
  lengthMeters: number,
  mat: CityWallMaterial,
  proficiencyMult = getBuildProficiency().costMultiplier,
): number {
  const unit = CITY_WALL_SPECS[mat].costPerMeter;
  return Math.max(8, Math.round(lengthMeters * unit * proficiencyMult));
}

export function computeCityWallUnitCost(
  mat: CityWallMaterial,
  proficiencyMult = getBuildProficiency().costMultiplier,
): number {
  return Math.max(3, Math.round(CITY_WALL_SPECS[mat].costPerMeter * proficiencyMult));
}

export function computeCityGateCost(
  mat: CityWallMaterial,
  proficiencyMult = getBuildProficiency().costMultiplier,
): number {
  return Math.max(40, Math.round(CITY_WALL_SPECS[mat].gateBaseCost * proficiencyMult));
}

export function computeCityWallRefund(cost: number): number {
  return Math.max(4, Math.round(cost * CITY_WALL_REFUND_RATE));
}

export function computeCityGateRefund(cost: number): number {
  return Math.max(20, Math.round(cost * CITY_GATE_REFUND_RATE));
}

export function cityWallLength(w: Pick<CityWallSegment, 'x1' | 'z1' | 'x2' | 'z2'>): number {
  return Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
}

let cwSeq = 1;
export function nextCityWallId(): string {
  return `cw_${Date.now().toString(36)}_${(cwSeq++).toString(36)}`;
}

let gateSeq = 1;
export function nextCityGateId(): string {
  return `cg_${Date.now().toString(36)}_${(gateSeq++).toString(36)}`;
}

export function pickNextGateName(existingGates: CityGate[]): string {
  const used = new Set(existingGates.map((g) => g.name));
  for (const name of DEFAULT_GATE_NAMES) {
    if (!used.has(name)) return name;
  }
  return `城门${existingGates.length + 1}`;
}

/**
 * Generates 4 perimeter city wall segments from two opposite corners (snapped to 0.5m).
 */
export function createRectCityWallSegments(
  p1: Point2D,
  p2: Point2D,
  mat: CityWallMaterial,
  proficiencyMult = getBuildProficiency().costMultiplier,
): CityWallSegment[] {
  const minX = snapToGrid(clampWorld(Math.min(p1.x, p2.x)));
  const maxX = snapToGrid(clampWorld(Math.max(p1.x, p2.x)));
  const minZ = snapToGrid(clampWorld(Math.min(p1.z, p2.z)));
  const maxZ = snapToGrid(clampWorld(Math.max(p1.z, p2.z)));
  if (maxX - minX < 6 || maxZ - minZ < 6) return [];

  const edges: Array<[number, number, number, number]> = [
    [minX, minZ, maxX, minZ],
    [maxX, minZ, maxX, maxZ],
    [maxX, maxZ, minX, maxZ],
    [minX, maxZ, minX, minZ],
  ];

  return edges.map(([x1, z1, x2, z2]) => ({
    id: nextCityWallId(),
    x1,
    z1,
    x2,
    z2,
    mat,
    cost: computeCityWallCost(Math.hypot(x2 - x1, z2 - z1), mat, proficiencyMult),
  }));
}

/**
 * Converts a polyline vertex list into snapped CityWallSegments.
 */
export function createPolylineCityWallSegments(
  points: Point2D[],
  mat: CityWallMaterial,
  proficiencyMult = getBuildProficiency().costMultiplier,
): CityWallSegment[] {
  const segs: CityWallSegment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const x1 = snapToGrid(clampWorld(points[i].x));
    const z1 = snapToGrid(clampWorld(points[i].z));
    const x2 = snapToGrid(clampWorld(points[i + 1].x));
    const z2 = snapToGrid(clampWorld(points[i + 1].z));
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len < MIN_CITY_WALL_LENGTH) continue;
    segs.push({
      id: nextCityWallId(),
      x1,
      z1,
      x2,
      z2,
      mat,
      cost: computeCityWallCost(len, mat, proficiencyMult),
    });
  }
  return segs;
}

/**
 * Distance between two 2D line segments AB and CD.
 */
function segmentToSegmentDist(a: Point2D, b: Point2D, c: Point2D, d: Point2D): number {
  // Check intersection via orientation
  const cross = (p: Point2D, q: Point2D, r: Point2D) =>
    (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return 0;
  }
  return Math.min(
    projectPointOnSegment(a, c, d).dist,
    projectPointOnSegment(b, c, d).dist,
    projectPointOnSegment(c, a, b).dist,
    projectPointOnSegment(d, a, b).dist,
  );
}

export interface CityWallCollisionResult {
  blocked: boolean;
  hitBuildingCount: number;
  hitTreeCount: number;
  reason: string | null;
}

/**
 * Checks whether a candidate city wall segment overlaps existing buildings, building walls, or trees.
 */
export function checkCityWallCollision(
  seg: Pick<CityWallSegment, 'x1' | 'z1' | 'x2' | 'z2' | 'mat'>,
  rooms: RoomTopology[],
  buildingWalls: WallSegment[],
  trees: TreeItem[],
): CityWallCollisionResult {
  const halfThick = CITY_WALL_SPECS[seg.mat].thickness * 0.5;
  const a: Point2D = { x: seg.x1, z: seg.z1 };
  const b: Point2D = { x: seg.x2, z: seg.z2 };
  const minX = Math.min(seg.x1, seg.x2) - halfThick - 1.5;
  const maxX = Math.max(seg.x1, seg.x2) + halfThick + 1.5;
  const minZ = Math.min(seg.z1, seg.z2) - halfThick - 1.5;
  const maxZ = Math.max(seg.z1, seg.z2) + halfThick + 1.5;

  let hitBuildingCount = 0;
  const buildingClearance = halfThick + 0.55;

  // 1) Check closed rooms (bbox + polygon edges + endpoints/midpoint inside)
  for (const r of rooms) {
    if (
      r.bbox.maxX < minX ||
      r.bbox.minX > maxX ||
      r.bbox.maxZ < minZ ||
      r.bbox.minZ > maxZ
    ) {
      continue;
    }
    const mid: Point2D = { x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5 };
    let hitsRoom = pointInPolygon(a, r.polygon) || pointInPolygon(b, r.polygon) || pointInPolygon(mid, r.polygon);
    if (!hitsRoom) {
      for (let i = 0; i < r.polygon.length; i++) {
        const p1 = r.polygon[i];
        const p2 = r.polygon[(i + 1) % r.polygon.length];
        if (segmentToSegmentDist(a, b, p1, p2) < buildingClearance) {
          hitsRoom = true;
          break;
        }
      }
    }
    if (hitsRoom) hitBuildingCount++;
  }

  // 2) Check standalone building walls if no room hit yet
  if (hitBuildingCount === 0) {
    for (const w of buildingWalls) {
      const wMinX = Math.min(w.x1, w.x2);
      const wMaxX = Math.max(w.x1, w.x2);
      const wMinZ = Math.min(w.z1, w.z2);
      const wMaxZ = Math.max(w.z1, w.z2);
      if (wMaxX < minX || wMinX > maxX || wMaxZ < minZ || wMinZ > maxZ) continue;
      if (
        segmentToSegmentDist(a, b, { x: w.x1, z: w.z1 }, { x: w.x2, z: w.z2 }) < buildingClearance
      ) {
        hitBuildingCount++;
        break;
      }
    }
  }

  // 3) Check trees along the city wall footprint
  let hitTreeCount = 0;
  const treeClearance = halfThick + 0.9;
  for (const t of trees) {
    if (t.x < minX || t.x > maxX || t.z < minZ || t.z > maxZ) continue;
    const proj = projectPointOnSegment({ x: t.x, z: t.z }, a, b);
    if (proj.dist < treeClearance) {
      hitTreeCount++;
    }
  }

  if (hitBuildingCount > 0 && hitTreeCount > 0) {
    return {
      blocked: true,
      hitBuildingCount,
      hitTreeCount,
      reason: `城墙与既有建筑（${hitBuildingCount}处）及树木（${hitTreeCount}棵）重叠`,
    };
  }
  if (hitBuildingCount > 0) {
    return {
      blocked: true,
      hitBuildingCount,
      hitTreeCount: 0,
      reason: `城墙压到既有建筑或屋墙（${hitBuildingCount}处），请绕开建造`,
    };
  }
  if (hitTreeCount > 0) {
    return {
      blocked: true,
      hitBuildingCount: 0,
      hitTreeCount,
      reason: `城墙压到既有树木（${hitTreeCount}棵），请先铲除树木或绕开`,
    };
  }
  return { blocked: false, hitBuildingCount: 0, hitTreeCount: 0, reason: null };
}

/**
 * Checks whether a single point (e.g. tree or new building corner) collides with any existing city wall.
 */
export function isPointBlockedByCityWalls(
  p: Point2D,
  cityWalls: CityWallSegment[],
  extraMargin = 0.75,
): boolean {
  for (const w of cityWalls) {
    const clearance = CITY_WALL_SPECS[w.mat].thickness * 0.5 + extraMargin;
    const minX = Math.min(w.x1, w.x2) - clearance;
    const maxX = Math.max(w.x1, w.x2) + clearance;
    const minZ = Math.min(w.z1, w.z2) - clearance;
    const maxZ = Math.max(w.z1, w.z2) + clearance;
    if (p.x < minX || p.x > maxX || p.z < minZ || p.z > maxZ) continue;
    const proj = projectPointOnSegment(p, { x: w.x1, z: w.z1 }, { x: w.x2, z: w.z2 });
    if (proj.dist < clearance) return true;
  }
  return false;
}

/**
 * Checks whether any new building wall segment overlaps existing city walls.
 */
export function isBuildingWallBlockedByCityWalls(
  seg: { x1: number; z1: number; x2: number; z2: number },
  cityWalls: CityWallSegment[],
): boolean {
  const a: Point2D = { x: seg.x1, z: seg.z1 };
  const b: Point2D = { x: seg.x2, z: seg.z2 };
  for (const cw of cityWalls) {
    const clearance = CITY_WALL_SPECS[cw.mat].thickness * 0.5 + 0.55;
    if (
      segmentToSegmentDist(a, b, { x: cw.x1, z: cw.z1 }, { x: cw.x2, z: cw.z2 }) < clearance
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Splits a CityWallSegment into solid [startT, endT] spans by carving out attached CityGates.
 * Removing a gate restores the full [0, 1] solid wall automatically.
 */
export function computeCityWallSpanSplits(
  wall: CityWallSegment,
  gates: CityGate[],
): Array<{ startT: number; endT: number }> {
  const len = cityWallLength(wall);
  if (len < 0.01) return [];

  const wallGates = gates
    .filter((g) => g.wallId === wall.id)
    .map((g) => {
      const halfT = (g.width * 0.5) / len;
      return {
        start: Math.max(0, g.t - halfT),
        end: Math.min(1, g.t + halfT),
      };
    })
    .sort((a, b) => a.start - b.start);

  if (wallGates.length === 0) return [{ startT: 0, endT: 1 }];

  const spans: Array<{ startT: number; endT: number }> = [];
  let cursor = 0;
  for (const gap of wallGates) {
    if (gap.start - cursor > 0.005) {
      spans.push({ startT: cursor, endT: gap.start });
    }
    cursor = Math.max(cursor, gap.end);
  }
  if (1 - cursor > 0.005) {
    spans.push({ startT: cursor, endT: 1 });
  }
  return spans;
}

const MAT_RANK: Record<CityWallMaterial, number> = {
  rammed_earth: 1,
  brick: 2,
  stone: 3,
};

/**
 * Automatically derives Corner Towers (角楼) at wall corners/endpoints and
 * Bastions (敌台) at regular intervals along long straight stretches (clear of gates).
 */
export function computeCityTowers(
  cityWalls: CityWallSegment[],
  gates: CityGate[],
): CityTowerNode[] {
  if (cityWalls.length === 0) return [];

  const nodeMap = new Map<
    string,
    { x: number; z: number; dirs: Point2D[]; mat: CityWallMaterial }
  >();

  const vKey = (x: number, z: number) => `${Math.round(x * 2)},${Math.round(z * 2)}`;

  const addVertex = (x: number, z: number, dx: number, dz: number, mat: CityWallMaterial) => {
    const len = Math.hypot(dx, dz) || 1;
    const k = vKey(x, z);
    const existing = nodeMap.get(k);
    if (!existing) {
      nodeMap.set(k, { x, z, dirs: [{ x: dx / len, z: dz / len }], mat });
    } else {
      existing.dirs.push({ x: dx / len, z: dz / len });
      if (MAT_RANK[mat] > MAT_RANK[existing.mat]) {
        existing.mat = mat;
      }
    }
  };

  for (const w of cityWalls) {
    addVertex(w.x1, w.z1, w.x2 - w.x1, w.z2 - w.z1, w.mat);
    addVertex(w.x2, w.z2, w.x1 - w.x2, w.z1 - w.z2, w.mat);
  }

  const towers: CityTowerNode[] = [];
  let idx = 1;

  for (const [k, v] of nodeMap.entries()) {
    let needsCornerTower = false;
    if (v.dirs.length === 1 || v.dirs.length >= 3) {
      needsCornerTower = true;
    } else if (v.dirs.length === 2) {
      // Check if segments meet at a corner (not nearly 180° straight)
      const dot = v.dirs[0].x * v.dirs[1].x + v.dirs[0].z * v.dirs[1].z;
      if (dot > -0.94) {
        needsCornerTower = true;
      }
    }

    if (needsCornerTower) {
      towers.push({
        id: `ct_c_${k}`,
        x: v.x,
        z: v.z,
        kind: 'corner',
        mat: v.mat,
        angle: Math.atan2(v.dirs[0].z, v.dirs[0].x),
      });
    }
  }

  // Add intermediate bastions (敌台) on long wall segments (> 45m) away from gates
  for (const w of cityWalls) {
    const len = cityWallLength(w);
    if (len < BASTION_INTERVAL * 1.15) continue;
    const count = Math.floor(len / BASTION_INTERVAL);
    const angle = Math.atan2(w.z2 - w.z1, w.x2 - w.x1);
    const wallGates = gates.filter((g) => g.wallId === w.id);

    for (let i = 1; i < count; i++) {
      const t = i / count;
      const distFromEnds = Math.min(t * len, (1 - t) * len);
      if (distFromEnds < 14) continue;
      const bx = w.x1 + (w.x2 - w.x1) * t;
      const bz = w.z1 + (w.z2 - w.z1) * t;

      // Skip if near any gate
      const nearGate = wallGates.some((g) => Math.hypot(g.x - bx, g.z - bz) < g.width + 6);
      if (nearGate) continue;

      towers.push({
        id: `ct_b_${w.id}_${idx++}`,
        x: Math.round(bx * 100) / 100,
        z: Math.round(bz * 100) / 100,
        kind: 'bastion',
        mat: w.mat,
        angle,
      });
    }
  }

  return towers;
}

export interface GateSnapCandidate {
  wallId: string;
  t: number;
  x: number;
  z: number;
  angle: number;
  mat: CityWallMaterial;
  valid: boolean;
  reason?: string;
}

/**
 * Projects a 2D point onto the closest CityWallSegment to place or move a CityGate.
 */
export function projectGateOntoCityWalls(
  p: Point2D,
  cityWalls: CityWallSegment[],
  existingGates: CityGate[],
  snapTolerance: number,
  gateWidth = DEFAULT_GATE_WIDTH,
  ignoreGateId?: string,
): GateSnapCandidate | null {
  let bestWall: CityWallSegment | null = null;
  let bestDist = snapTolerance;
  let bestT = 0.5;
  let bestPt: Point2D = p;

  for (const w of cityWalls) {
    const proj = projectPointOnSegment(p, { x: w.x1, z: w.z1 }, { x: w.x2, z: w.z2 });
    const effectiveTol = Math.max(snapTolerance, CITY_WALL_SPECS[w.mat].thickness * 0.9);
    if (proj.dist <= effectiveTol && proj.dist < bestDist) {
      bestDist = proj.dist;
      bestWall = w;
      bestT = proj.t;
      bestPt = proj.point;
    }
  }

  if (!bestWall) return null;

  const len = cityWallLength(bestWall);
  const angle = Math.atan2(bestWall.z2 - bestWall.z1, bestWall.x2 - bestWall.x1);
  const minMargin = gateWidth * 0.5 + 2.2;

  if (len < gateWidth + 4.4) {
    return {
      wallId: bestWall.id,
      t: 0.5,
      x: (bestWall.x1 + bestWall.x2) * 0.5,
      z: (bestWall.z1 + bestWall.z2) * 0.5,
      angle,
      mat: bestWall.mat,
      valid: false,
      reason: `城墙段过短（需至少 ${(gateWidth + 4.5).toFixed(0)}m 才能开设城门）`,
    };
  }

  const minT = minMargin / len;
  const maxT = 1 - minMargin / len;
  const clampedT = Math.max(minT, Math.min(maxT, bestT));
  const gx = Math.round((bestWall.x1 + (bestWall.x2 - bestWall.x1) * clampedT) * 100) / 100;
  const gz = Math.round((bestWall.z1 + (bestWall.z2 - bestWall.z1) * clampedT) * 100) / 100;

  // Check spacing against other gates on same wall
  const tooClose = existingGates.some(
    (g) => g.id !== ignoreGateId && g.wallId === bestWall!.id && dist2D({ x: gx, z: gz }, g) < gateWidth + 3.0,
  );
  if (tooClose) {
    return {
      wallId: bestWall.id,
      t: clampedT,
      x: gx,
      z: gz,
      angle,
      mat: bestWall.mat,
      valid: false,
      reason: '距相邻城门过近，请错开位置',
    };
  }

  // Also ensure snap point didn't jump far away
  void bestPt;
  return {
    wallId: bestWall.id,
    t: clampedT,
    x: gx,
    z: gz,
    angle,
    mat: bestWall.mat,
    valid: true,
  };
}

export function hitTestCityWall(
  p: Point2D,
  cityWalls: CityWallSegment[],
  tolerance: number,
): CityWallSegment | null {
  let best: CityWallSegment | null = null;
  let bestMargin = Infinity;
  let bestDist = Infinity;
  for (const w of cityWalls) {
    if (
      !w ||
      !Number.isFinite(w.x1) ||
      !Number.isFinite(w.z1) ||
      !Number.isFinite(w.x2) ||
      !Number.isFinite(w.z2)
    ) {
      continue;
    }
    const spec = CITY_WALL_SPECS[w.mat] ?? CITY_WALL_SPECS.brick;
    const sc = Math.max(0.5, Math.min(2.0, typeof w.scale === 'number' && Number.isFinite(w.scale) ? w.scale : 1));
    const halfThick = spec.thickness * sc * 0.5;
    const tol = Math.max(tolerance, halfThick + 0.65) + Math.max(0, halfThick - spec.thickness * 0.5);
    const proj = projectPointOnSegment(p, { x: w.x1, z: w.z1 }, { x: w.x2, z: w.z2 });
    if (proj.dist <= tol) {
      const margin = Math.max(0, proj.dist - halfThick);
      if (margin < bestMargin - 1e-4 || (Math.abs(margin - bestMargin) <= 1e-4 && proj.dist < bestDist)) {
        bestMargin = margin;
        bestDist = proj.dist;
        best = w;
      }
    }
  }
  return best;
}

export function hitTestCityGate(
  p: Point2D,
  gates: CityGate[],
  tolerance: number,
): CityGate | null {
  let best: CityGate | null = null;
  let bestDist = Infinity;
  for (const g of gates) {
    const r = Math.max(tolerance, g.width * 0.65);
    const d = dist2D(p, g);
    if (d <= r && d < bestDist) {
      bestDist = d;
      best = g;
    }
  }
  return best;
}

export interface CityWallStats {
  segmentCount: number;
  totalLengthM: number;
  towerCount: number;
  cornerTowerCount: number;
  bastionCount: number;
  gateCount: number;
  openGateCount: number;
  enclosedAreaSqm: number;
  enclosedLoopCount: number;
  enclosedPolygons: Point2D[][];
}

function signedArea2D(poly: Point2D[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.z - b.x * a.z;
  }
  return sum * 0.5;
}

/**
 * Extracts minimal enclosed polygons from the CityWallSegment planar graph and computes
 * total wall length, gate counts, tower counts, and enclosed area in square meters.
 */
export function computeCityWallStats(
  cityWalls: CityWallSegment[],
  gates: CityGate[],
  towers: CityTowerNode[],
): CityWallStats {
  let totalLengthM = 0;
  for (const w of cityWalls) {
    totalLengthM += cityWallLength(w);
  }

  // Planar minimal-face extraction on city wall graph
  const vKey = (x: number, z: number) => `${Math.round(x * 2)},${Math.round(z * 2)}`;
  const vertices = new Map<string, Point2D>();
  interface HalfEdge {
    id: string;
    from: string;
    to: string;
    angle: number;
    twinId: string;
  }
  const outgoing = new Map<string, HalfEdge[]>();
  const allHalfEdges: HalfEdge[] = [];
  const edgePairSeen = new Set<string>();

  for (const w of cityWalls) {
    const k1 = vKey(w.x1, w.z1);
    const k2 = vKey(w.x2, w.z2);
    if (k1 === k2) continue;
    const pairKey = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
    if (edgePairSeen.has(pairKey)) continue;
    edgePairSeen.add(pairKey);

    if (!vertices.has(k1)) vertices.set(k1, { x: w.x1, z: w.z1 });
    if (!vertices.has(k2)) vertices.set(k2, { x: w.x2, z: w.z2 });

    const he1: HalfEdge = {
      id: `${w.id}_f`,
      from: k1,
      to: k2,
      angle: Math.atan2(w.z2 - w.z1, w.x2 - w.x1),
      twinId: `${w.id}_r`,
    };
    const he2: HalfEdge = {
      id: `${w.id}_r`,
      from: k2,
      to: k1,
      angle: Math.atan2(w.z1 - w.z2, w.x1 - w.x2),
      twinId: `${w.id}_f`,
    };
    allHalfEdges.push(he1, he2);
    if (!outgoing.has(k1)) outgoing.set(k1, []);
    if (!outgoing.has(k2)) outgoing.set(k2, []);
    outgoing.get(k1)!.push(he1);
    outgoing.get(k2)!.push(he2);
  }

  for (const list of outgoing.values()) {
    list.sort((a, b) => a.angle - b.angle);
  }

  const visited = new Set<string>();
  const enclosedPolygons: Point2D[][] = [];
  let enclosedAreaSqm = 0;

  for (const startEdge of allHalfEdges) {
    if (visited.has(startEdge.id)) continue;

    const cycleEdges: HalfEdge[] = [];
    let curr: HalfEdge | undefined = startEdge;
    let guard = 0;
    let closed = false;

    while (curr && guard < 400) {
      guard++;
      if (visited.has(curr.id)) break;
      visited.add(curr.id);
      cycleEdges.push(curr);

      const outs = outgoing.get(curr.to);
      if (!outs || outs.length === 0) break;
      const twinIdx = outs.findIndex((e) => e.id === curr!.twinId);
      if (twinIdx === -1) break;
      const nextIdx = (twinIdx - 1 + outs.length) % outs.length;
      const next = outs[nextIdx];
      if (next.id === startEdge.id) {
        closed = true;
        break;
      }
      curr = next;
    }

    if (!closed || cycleEdges.length < 3) continue;

    // Ignore degenerate slit cycles that traverse both sides of a hanging wall
    const usedPairs = new Set<string>();
    let hasTwinInCycle = false;
    for (const e of cycleEdges) {
      const pk = e.from < e.to ? `${e.from}|${e.to}` : `${e.to}|${e.from}`;
      if (usedPairs.has(pk)) {
        hasTwinInCycle = true;
        break;
      }
      usedPairs.add(pk);
    }
    if (hasTwinInCycle) continue;

    const poly = cycleEdges.map((e) => vertices.get(e.from)!);
    const area = signedArea2D(poly);
    // Positive signed area in x-z clockwise minimal cycles represents bounded interior faces
    if (area > 4) {
      enclosedPolygons.push(poly);
      enclosedAreaSqm += area;
    }
  }

  const cornerTowerCount = towers.filter((t) => t.kind === 'corner').length;
  const bastionCount = towers.length - cornerTowerCount;
  const openGateCount = gates.filter((g) => g.isOpen).length;

  return {
    segmentCount: cityWalls.length,
    totalLengthM: Math.round(totalLengthM * 10) / 10,
    towerCount: towers.length,
    cornerTowerCount,
    bastionCount,
    gateCount: gates.length,
    openGateCount,
    enclosedAreaSqm: Math.round(enclosedAreaSqm),
    enclosedLoopCount: enclosedPolygons.length,
    enclosedPolygons,
  };
}
