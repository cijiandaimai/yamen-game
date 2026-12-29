import type {
  BoundingBox2D,
  BuildingMaterial,
  GladeLegacyItem,
  Point2D,
  RoomTopology,
  WallSegment,
} from '../types/act2';

export const GRID_STEP = 0.5;
export const WORLD_HALF = 2500; // -2500m .. +2500m (5000m x 5000m county foundation)
export const WORLD_SIZE = WORLD_HALF * 2;
const EPS = 1e-4;
const SNAP_ENDPOINT_RADIUS = 0.65;
const SNAP_WALL_RADIUS = 0.5;
const MIN_WALL_LEN = 0.45;
const MIN_ROOM_AREA = 0.75;

export interface SnapResult {
  point: Point2D;
  kind: 'endpoint' | 'wall_t' | 'grid';
  targetWallId?: string;
}

export function clampWorld(v: number): number {
  return Math.max(-WORLD_HALF, Math.min(WORLD_HALF, v));
}

export function snapCoord(v: number): number {
  return clampWorld(Math.round(v / GRID_STEP) * GRID_STEP);
}

export const snapToGrid = snapCoord;

export function snapPointToGrid(x: number, z: number): Point2D {
  return { x: snapCoord(x), z: snapCoord(z) };
}

export function dist2D(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function pointKey(p: Point2D): string {
  const rx = Math.round(p.x * 1000);
  const rz = Math.round(p.z * 1000);
  return `${rx},${rz}`;
}

export function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function projectPointOnSegment(
  p: Point2D,
  a: Point2D,
  b: Point2D,
): { point: Point2D; t: number; dist: number } {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < EPS) {
    return { point: { x: a.x, z: a.z }, t: 0, dist: dist2D(p, a) };
  }
  const tRaw = ((p.x - a.x) * dx + (p.z - a.z) * dz) / lenSq;
  const t = Math.max(0, Math.min(1, tRaw));
  const proj = { x: a.x + dx * t, z: a.z + dz * t };
  return { point: proj, t, dist: dist2D(p, proj) };
}

/**
 * Magnetic snap:
 * 1) Existing wall endpoints or active polyline vertices (<= 0.65m)
 * 2) Perpendicular projection onto existing wall interior for T-junction (<= 0.5m)
 * 3) Standard 0.5m grid point
 */
export function findMagneticSnap(
  raw: Point2D,
  walls: WallSegment[],
  extraEndpoints: Point2D[] = [],
): SnapResult {
  let bestEndpoint: Point2D | null = null;
  let bestEndpointDist = SNAP_ENDPOINT_RADIUS;

  const checkCandidate = (pt: Point2D) => {
    const d = dist2D(raw, pt);
    if (d <= bestEndpointDist) {
      bestEndpointDist = d;
      bestEndpoint = { x: pt.x, z: pt.z };
    }
  };

  for (const pt of extraEndpoints) checkCandidate(pt);
  for (const w of walls) {
    checkCandidate({ x: w.x1, z: w.z1 });
    checkCandidate({ x: w.x2, z: w.z2 });
  }

  if (bestEndpoint) {
    return { point: bestEndpoint, kind: 'endpoint' };
  }

  // Check T-junction wall projection
  let bestProj: SnapResult | null = null;
  let bestProjDist = SNAP_WALL_RADIUS;

  for (const w of walls) {
    const a = { x: w.x1, z: w.z1 };
    const b = { x: w.x2, z: w.z2 };
    const proj = projectPointOnSegment(raw, a, b);
    if (proj.t > 0.04 && proj.t < 0.96 && proj.dist <= bestProjDist) {
      // Snap along axis-aligned wall to 0.5m grid cleanly
      let snapped = proj.point;
      if (Math.abs(a.x - b.x) < EPS) {
        const sz = snapCoord(proj.point.z);
        const minZ = Math.min(a.z, b.z);
        const maxZ = Math.max(a.z, b.z);
        if (sz > minZ + 0.2 && sz < maxZ - 0.2) {
          snapped = { x: a.x, z: sz };
        }
      } else if (Math.abs(a.z - b.z) < EPS) {
        const sx = snapCoord(proj.point.x);
        const minX = Math.min(a.x, b.x);
        const maxX = Math.max(a.x, b.x);
        if (sx > minX + 0.2 && sx < maxX - 0.2) {
          snapped = { x: sx, z: a.z };
        }
      }
      bestProjDist = proj.dist;
      bestProj = {
        point: {
          x: Math.round(snapped.x * 1000) / 1000,
          z: Math.round(snapped.z * 1000) / 1000,
        },
        kind: 'wall_t',
        targetWallId: w.id,
      };
    }
  }

  if (bestProj) {
    return bestProj;
  }

  return {
    point: snapPointToGrid(raw.x, raw.z),
    kind: 'grid',
  };
}

function segmentIntersectionParams(
  a1: Point2D,
  a2: Point2D,
  b1: Point2D,
  b2: Point2D,
): { ta: number; tb: number; point: Point2D } | null {
  const dax = a2.x - a1.x;
  const daz = a2.z - a1.z;
  const dbx = b2.x - b1.x;
  const dbz = b2.z - b1.z;
  const denom = dax * dbz - daz * dbx;
  if (Math.abs(denom) < 1e-7) return null; // parallel or collinear

  const rx = b1.x - a1.x;
  const rz = b1.z - a1.z;
  const ta = (rx * dbz - rz * dbx) / denom;
  const tb = (rx * daz - rz * dax) / denom;

  if (ta >= -EPS && ta <= 1 + EPS && tb >= -EPS && tb <= 1 + EPS) {
    const cta = Math.max(0, Math.min(1, ta));
    const ctb = Math.max(0, Math.min(1, tb));
    return {
      ta: cta,
      tb: ctb,
      point: {
        x: Math.round((a1.x + dax * cta) * 1000) / 1000,
        z: Math.round((a1.z + daz * cta) * 1000) / 1000,
      },
    };
  }
  return null;
}

function makeWallId(a: Point2D, b: Point2D): string {
  const ka = pointKey(a);
  const kb = pointKey(b);
  return `w_${edgeKey(ka, kb)}`;
}

/**
 * Inserts new wall segments into an existing planar wall network with automatic:
 * - T-junction splitting (endpoint touching interior of another wall)
 * - Crossing X-intersection splitting
 * - Collinear overlap splitting and deduplication
 */
export function insertWallsWithPlanarSplit(
  existingWalls: WallSegment[],
  newSegments: Array<{ x1: number; z1: number; x2: number; z2: number; mat: BuildingMaterial }>,
): WallSegment[] {
  const all: Array<{ a: Point2D; b: Point2D; mat: BuildingMaterial; priority: number }> = [];

  for (const w of existingWalls) {
    const a = { x: clampWorld(w.x1), z: clampWorld(w.z1) };
    const b = { x: clampWorld(w.x2), z: clampWorld(w.z2) };
    if (dist2D(a, b) >= MIN_WALL_LEN * 0.5) {
      all.push({ a, b, mat: w.mat, priority: 0 });
    }
  }

  for (const w of newSegments) {
    const a = { x: clampWorld(w.x1), z: clampWorld(w.z1) };
    const b = { x: clampWorld(w.x2), z: clampWorld(w.z2) };
    if (dist2D(a, b) >= MIN_WALL_LEN) {
      all.push({ a, b, mat: w.mat, priority: 1 });
    }
  }

  const splitTs: number[][] = all.map(() => [0, 1]);

  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const si = all[i];
      const sj = all[j];

      // 1) Proper crossing or T-junction intersection
      const inter = segmentIntersectionParams(si.a, si.b, sj.a, sj.b);
      if (inter) {
        if (inter.ta > EPS && inter.ta < 1 - EPS) splitTs[i].push(inter.ta);
        if (inter.tb > EPS && inter.tb < 1 - EPS) splitTs[j].push(inter.tb);
      }

      // 2) Endpoint of sj lying on interior of si (handles collinear overlap & near-touch T-junctions)
      const p1 = projectPointOnSegment(sj.a, si.a, si.b);
      if (p1.dist < 0.025 && p1.t > EPS && p1.t < 1 - EPS) splitTs[i].push(p1.t);
      const p2 = projectPointOnSegment(sj.b, si.a, si.b);
      if (p2.dist < 0.025 && p2.t > EPS && p2.t < 1 - EPS) splitTs[i].push(p2.t);

      // 3) Endpoint of si lying on interior of sj
      const q1 = projectPointOnSegment(si.a, sj.a, sj.b);
      if (q1.dist < 0.025 && q1.t > EPS && q1.t < 1 - EPS) splitTs[j].push(q1.t);
      const q2 = projectPointOnSegment(si.b, sj.a, sj.b);
      if (q2.dist < 0.025 && q2.t > EPS && q2.t < 1 - EPS) splitTs[j].push(q2.t);
    }
  }

  const dedup = new Map<string, { wall: WallSegment; priority: number }>();

  for (let i = 0; i < all.length; i++) {
    const seg = all[i];
    const ts = splitTs[i].sort((u, v) => u - v);
    const uniqueTs: number[] = [];
    for (const t of ts) {
      if (uniqueTs.length === 0 || t - uniqueTs[uniqueTs.length - 1] > 1e-3) {
        uniqueTs.push(t);
      }
    }

    const dx = seg.b.x - seg.a.x;
    const dz = seg.b.z - seg.a.z;

    for (let k = 0; k < uniqueTs.length - 1; k++) {
      const t0 = uniqueTs[k];
      const t1 = uniqueTs[k + 1];
      const pa: Point2D = {
        x: Math.round((seg.a.x + dx * t0) * 1000) / 1000,
        z: Math.round((seg.a.z + dz * t0) * 1000) / 1000,
      };
      const pb: Point2D = {
        x: Math.round((seg.a.x + dx * t1) * 1000) / 1000,
        z: Math.round((seg.a.z + dz * t1) * 1000) / 1000,
      };
      if (dist2D(pa, pb) < 0.15) continue;

      const id = makeWallId(pa, pb);
      const prev = dedup.get(id);
      if (!prev || seg.priority >= prev.priority) {
        // Canonical ordering of endpoints
        const ka = pointKey(pa);
        const kb = pointKey(pb);
        const [pStart, pEnd] = ka < kb ? [pa, pb] : [pb, pa];
        dedup.set(id, {
          priority: seg.priority,
          wall: {
            id,
            x1: pStart.x,
            z1: pStart.z,
            x2: pEnd.x,
            z2: pEnd.z,
            mat: seg.mat,
          },
        });
      }
    }
  }

  return Array.from(dedup.values()).map((entry) => entry.wall);
}

export const MIN_BOX_WIDTH = 2.5;
export const MIN_BOX_DEPTH = 2.5;
export const MAX_BOX_ASPECT_RATIO = 3.0;

export interface BoxFootprintConstraint {
  valid: boolean;
  clampedMin: boolean;
  clampedAspect: boolean;
  p1: Point2D;
  p2: Point2D;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  width: number;
  depth: number;
}

/**
 * Enforces user box-drag building constraints (min width/depth & max aspect ratio)
 * so drag preview and committed walls stay 100% identical and prevent ultra-thin
 * strip buildings that clip doors or facades.
 */
export function constrainBoxFootprint(rawP1: Point2D, rawP2: Point2D): BoxFootprintConstraint {
  const p1 = snapPointToGrid(rawP1.x, rawP1.z);
  const snappedP2 = snapPointToGrid(rawP2.x, rawP2.z);
  const dx = snappedP2.x - p1.x;
  const dz = snappedP2.z - p1.z;
  const rawW = Math.abs(dx);
  const rawD = Math.abs(dz);

  // Barely moved: leave invalid so 3D tap-to-drop or 2D drag-cancel handles it cleanly
  if (rawW < GRID_STEP && rawD < GRID_STEP) {
    return {
      valid: false,
      clampedMin: false,
      clampedAspect: false,
      p1,
      p2: snappedP2,
      minX: Math.min(p1.x, snappedP2.x),
      maxX: Math.max(p1.x, snappedP2.x),
      minZ: Math.min(p1.z, snappedP2.z),
      maxZ: Math.max(p1.z, snappedP2.z),
      width: rawW,
      depth: rawD,
    };
  }

  const sx = dx < 0 ? -1 : 1;
  const sz = dz < 0 ? -1 : 1;

  let w = Math.max(MIN_BOX_WIDTH, rawW);
  let d = Math.max(MIN_BOX_DEPTH, rawD);
  const clampedMin = w > rawW + 1e-6 || d > rawD + 1e-6;

  let clampedAspect = false;
  if (w > d * MAX_BOX_ASPECT_RATIO + 1e-6) {
    const maxW = Math.floor((d * MAX_BOX_ASPECT_RATIO) / GRID_STEP) * GRID_STEP;
    w = Math.max(MIN_BOX_WIDTH, maxW);
    clampedAspect = true;
  } else if (d > w * MAX_BOX_ASPECT_RATIO + 1e-6) {
    const maxD = Math.floor((w * MAX_BOX_ASPECT_RATIO) / GRID_STEP) * GRID_STEP;
    d = Math.max(MIN_BOX_DEPTH, maxD);
    clampedAspect = true;
  }

  // Clamp to world bounds while preserving snapped grid coordinates
  let endX = snapCoord(p1.x + sx * w);
  let endZ = snapCoord(p1.z + sz * d);
  if (Math.abs(endX - p1.x) < MIN_BOX_WIDTH) {
    endX = snapCoord(p1.x - sx * MIN_BOX_WIDTH);
  }
  if (Math.abs(endZ - p1.z) < MIN_BOX_DEPTH) {
    endZ = snapCoord(p1.z - sz * MIN_BOX_DEPTH);
  }

  const minX = Math.min(p1.x, endX);
  const maxX = Math.max(p1.x, endX);
  const minZ = Math.min(p1.z, endZ);
  const maxZ = Math.max(p1.z, endZ);
  const finalW = Math.round((maxX - minX) * 1000) / 1000;
  const finalD = Math.round((maxZ - minZ) * 1000) / 1000;

  return {
    valid: finalW >= MIN_BOX_WIDTH - 1e-6 && finalD >= MIN_BOX_DEPTH - 1e-6,
    clampedMin,
    clampedAspect,
    p1,
    p2: { x: endX, z: endZ },
    minX,
    maxX,
    minZ,
    maxZ,
    width: finalW,
    depth: finalD,
  };
}

/**
 * Creates 4 closed perimeter walls for a rectangular box drag (拉框建屋).
 */
export function createBoxWalls(
  p1: Point2D,
  p2: Point2D,
  mat: BuildingMaterial,
): Array<{ x1: number; z1: number; x2: number; z2: number; mat: BuildingMaterial }> {
  const minX = Math.min(p1.x, p2.x);
  const maxX = Math.max(p1.x, p2.x);
  const minZ = Math.min(p1.z, p2.z);
  const maxZ = Math.max(p1.z, p2.z);
  if (maxX - minX < 1.0 || maxZ - minZ < 1.0) return [];
  return [
    { x1: minX, z1: minZ, x2: maxX, z2: minZ, mat },
    { x1: maxX, z1: minZ, x2: maxX, z2: maxZ, mat },
    { x1: maxX, z1: maxZ, x2: minX, z2: maxZ, mat },
    { x1: minX, z1: maxZ, x2: minX, z2: minZ, mat },
  ];
}

export function signedPolygonArea(pts: Point2D[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.z - b.x * a.z;
  }
  return sum * 0.5;
}

export function polygonPerimeter(pts: Point2D[]): number {
  let total = 0;
  for (let i = 0; i < pts.length; i++) {
    total += dist2D(pts[i], pts[(i + 1) % pts.length]);
  }
  return total;
}

export function simplifyCollinearPolygon(pts: Point2D[]): Point2D[] {
  if (pts.length <= 3) return pts;
  const out: Point2D[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const v1x = curr.x - prev.x;
    const v1z = curr.z - prev.z;
    const v2x = next.x - curr.x;
    const v2z = next.z - curr.z;
    const cross = Math.abs(v1x * v2z - v1z * v2x);
    const lenProd = Math.hypot(v1x, v1z) * Math.hypot(v2x, v2z);
    if (lenProd < EPS || cross / lenProd > 0.015) {
      out.push(curr);
    }
  }
  return out.length >= 3 ? out : pts;
}

export function computeBBox(pts: Point2D[]): BoundingBox2D {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    width: Math.round((maxX - minX) * 100) / 100,
    depth: Math.round((maxZ - minZ) * 100) / 100,
    centerX: (minX + maxX) / 2,
    centerZ: (minZ + maxZ) / 2,
  };
}

/**
 * Checks whether a simplified clockwise (x-z) polygon is a 6-vertex orthogonal concave L-shape.
 */
export function detectOrthogonalLShape(poly: Point2D[]): boolean {
  if (poly.length !== 6) return false;
  let reflexCount = 0;
  for (let i = 0; i < 6; i++) {
    const prev = poly[(i + 5) % 6];
    const curr = poly[i];
    const next = poly[(i + 1) % 6];
    const dx1 = curr.x - prev.x;
    const dz1 = curr.z - prev.z;
    const dx2 = next.x - curr.x;
    const dz2 = next.z - curr.z;

    // Must be axis-aligned orthogonal edges
    const e1Ortho = Math.abs(dx1) < 0.05 || Math.abs(dz1) < 0.05;
    const e2Ortho = Math.abs(dx2) < 0.05 || Math.abs(dz2) < 0.05;
    if (!e1Ortho || !e2Ortho) return false;

    const cross = dx1 * dz2 - dz1 * dx2;
    if (cross < -0.01) reflexCount++;
  }
  return reflexCount === 1;
}

function buildStableRoomId(simplified: Point2D[]): string {
  const sorted = [...simplified]
    .map((p) => `${(Math.round(p.x * 2) / 2).toFixed(1)}_${(Math.round(p.z * 2) / 2).toFixed(1)}`)
    .sort();
  return `room_${sorted.join('|')}`;
}

/**
 * Extracts all minimal closed interior rooms from a planar wall graph
 * via iterative degree-1 spur pruning + half-edge cyclic face traversal.
 */
export function extractClosedRooms(walls: WallSegment[]): RoomTopology[] {
  if (walls.length < 3) return [];

  // Build vertex map and undirected adjacency
  const vertices = new Map<string, Point2D>();
  const wallByEdge = new Map<string, WallSegment>();
  const adj = new Map<string, Set<string>>();

  const addEdge = (u: string, v: string) => {
    if (!adj.has(u)) adj.set(u, new Set());
    if (!adj.has(v)) adj.set(v, new Set());
    adj.get(u)!.add(v);
    adj.get(v)!.add(u);
  };

  for (const w of walls) {
    const pa = { x: w.x1, z: w.z1 };
    const pb = { x: w.x2, z: w.z2 };
    const ka = pointKey(pa);
    const kb = pointKey(pb);
    if (ka === kb) continue;
    vertices.set(ka, pa);
    vertices.set(kb, pb);
    wallByEdge.set(edgeKey(ka, kb), w);
    addEdge(ka, kb);
  }

  // Iteratively prune degree <= 1 dangling spurs on working copy
  let pruned = true;
  while (pruned) {
    pruned = false;
    for (const [k, neighbors] of adj.entries()) {
      if (neighbors.size <= 1) {
        for (const nb of neighbors) {
          adj.get(nb)?.delete(k);
        }
        adj.delete(k);
        pruned = true;
      }
    }
  }

  // Sort outgoing neighbors at each vertex by angle atan2(dz, dx)
  const sortedNeighbors = new Map<string, string[]>();
  for (const [u, neighbors] of adj.entries()) {
    const pu = vertices.get(u)!;
    const list = Array.from(neighbors).sort((a, b) => {
      const pa = vertices.get(a)!;
      const pb = vertices.get(b)!;
      return Math.atan2(pa.z - pu.z, pa.x - pu.x) - Math.atan2(pb.z - pu.z, pb.x - pu.x);
    });
    sortedNeighbors.set(u, list);
  }

  // Walk minimal cycles using directed half-edges (u -> v)
  const visitedHalfEdges = new Set<string>();
  const rawFaces: Array<{
    vertexKeys: string[];
    points: Point2D[];
    wallIds: string[];
    area: number;
  }> = [];

  for (const [startU, nbs] of sortedNeighbors.entries()) {
    for (const startV of nbs) {
      const startHe = `${startU}->${startV}`;
      if (visitedHalfEdges.has(startHe)) continue;

      const cycleKeys: string[] = [];
      const cycleWalls: string[] = [];
      const usedUndirected = new Set<string>();
      let currU = startU;
      let currV = startV;
      let valid = true;
      let steps = 0;

      while (steps < 256) {
        steps++;
        const he = `${currU}->${currV}`;
        if (visitedHalfEdges.has(he)) {
          if (currU === startU && currV === startV) break;
          valid = false;
          break;
        }
        visitedHalfEdges.add(he);
        cycleKeys.push(currU);

        const ek = edgeKey(currU, currV);
        if (usedUndirected.has(ek)) {
          // Bridge edge traversed twice in same face -> not a simple interior room
          valid = false;
        }
        usedUndirected.add(ek);
        const wallObj = wallByEdge.get(ek);
        if (wallObj) cycleWalls.push(wallObj.id);

        const vList = sortedNeighbors.get(currV);
        if (!vList || vList.length < 2) {
          valid = false;
          break;
        }
        const backIdx = vList.indexOf(currU);
        if (backIdx === -1) {
          valid = false;
          break;
        }
        const nextV = vList[(backIdx - 1 + vList.length) % vList.length];
        currU = currV;
        currV = nextV;

        if (currU === startU && currV === startV) {
          break;
        }
      }

      if (!valid || cycleKeys.length < 3 || steps >= 256) continue;
      // Ensure simple polygon (no repeated vertex)
      if (new Set(cycleKeys).size !== cycleKeys.length) continue;

      const pts = cycleKeys.map((k) => vertices.get(k)!);
      const area = signedPolygonArea(pts);
      // Positive signed area = minimal interior room face in screen (x, z) space
      if (area >= MIN_ROOM_AREA && area <= 320) {
        rawFaces.push({
          vertexKeys: cycleKeys,
          points: pts,
          wallIds: cycleWalls,
          area,
        });
      }
    }
  }

  // Count wall usage across interior rooms to identify shared interior walls
  const wallRoomCount = new Map<string, number>();
  for (const f of rawFaces) {
    for (const wid of f.wallIds) {
      wallRoomCount.set(wid, (wallRoomCount.get(wid) || 0) + 1);
    }
  }

  const seenRoomIds = new Set<string>();
  const rooms: RoomTopology[] = [];

  for (const f of rawFaces) {
    const simplified = simplifyCollinearPolygon(f.points);
    const roomId = buildStableRoomId(simplified);
    if (seenRoomIds.has(roomId)) continue;
    seenRoomIds.add(roomId);

    const bbox = computeBBox(simplified);
    const perim = Math.round(polygonPerimeter(simplified) * 10) / 10;
    const area = Math.round(f.area * 10) / 10;
    const sharedWallIds = f.wallIds.filter((wid) => (wallRoomCount.get(wid) || 0) >= 2);

    rooms.push({
      roomId,
      polygon: simplified,
      rawPolygon: f.points,
      wallIds: f.wallIds,
      sharedWallIds,
      area,
      perimeter: perim,
      bbox,
      isOrthogonalL: detectOrthogonalLShape(simplified),
    });
  }

  return rooms;
}

export function pointInPolygon(p: Point2D, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    const intersect =
      zi > p.z !== zj > p.z && p.x < ((xj - xi) * (p.z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function hitTestRoom(p: Point2D, rooms: RoomTopology[]): RoomTopology | null {
  for (const r of rooms) {
    if (
      p.x >= r.bbox.minX &&
      p.x <= r.bbox.maxX &&
      p.z >= r.bbox.minZ &&
      p.z <= r.bbox.maxZ &&
      pointInPolygon(p, r.polygon)
    ) {
      return r;
    }
  }
  return null;
}

export function hitTestWall(p: Point2D, walls: WallSegment[], threshold = 0.4): WallSegment | null {
  let best: WallSegment | null = null;
  let bestDist = threshold;
  for (const w of walls) {
    const res = projectPointOnSegment(p, { x: w.x1, z: w.z1 }, { x: w.x2, z: w.z2 });
    if (res.dist <= bestDist) {
      bestDist = res.dist;
      best = w;
    }
  }
  return best;
}

export function migrateLegacyGladeItems(items: GladeLegacyItem[]): {
  walls: WallSegment[];
  rooms: RoomTopology[];
} {
  let walls: WallSegment[] = [];
  for (const item of items) {
    const p1 = snapPointToGrid(item.x1, item.z1);
    const p2 = snapPointToGrid(item.x2, item.z2);
    const box = createBoxWalls(p1, p2, item.mat);
    if (box.length > 0) {
      walls = insertWallsWithPlanarSplit(walls, box);
    }
  }
  const rooms = extractClosedRooms(walls);
  return { walls, rooms };
}

/**
 * Generates a curated 3-building ancient Chinese starter street (双坡主屋 + 披屋茶肆 + L型学堂院落)
 * so players can immediately test all roof types and interactions if they click the empty-state preset.
 */
export function buildDemoCourtyardWalls(): WallSegment[] {
  let walls: WallSegment[] = [];
  // 1) Main Qing-brick Gable hall (5m x 3m)
  walls = insertWallsWithPlanarSplit(walls, createBoxWalls({ x: -5.5, z: -3.5 }, { x: -0.5, z: -0.5 }, 'brick'));
  // 2) Attached Wood Lean-to Annex (披屋) sharing right wall of main hall (2m x 3m)
  walls = insertWallsWithPlanarSplit(walls, createBoxWalls({ x: -0.5, z: -3.5 }, { x: 1.5, z: -0.5 }, 'wood'));
  // 3) Compact Square Wood Pavilion (攒尖) 3m x 3m
  walls = insertWallsWithPlanarSplit(walls, createBoxWalls({ x: 3.0, z: -3.5 }, { x: 6.0, z: -0.5 }, 'wood'));
  // 4) Concave Orthogonal L-Shaped Academy (L型交汇)
  const lSegs: Array<{ x1: number; z1: number; x2: number; z2: number; mat: BuildingMaterial }> = [
    { x1: -5.0, z1: 1.5, x2: 1.0, z2: 1.5, mat: 'brick' },
    { x1: 1.0, z1: 1.5, x2: 1.0, z2: 3.5, mat: 'brick' },
    { x1: 1.0, z1: 3.5, x2: -2.0, z2: 3.5, mat: 'brick' },
    { x1: -2.0, z1: 3.5, x2: -2.0, z2: 6.0, mat: 'brick' },
    { x1: -2.0, z1: 6.0, x2: -5.0, z2: 6.0, mat: 'brick' },
    { x1: -5.0, z1: 6.0, x2: -5.0, z2: 1.5, mat: 'brick' },
  ];
  walls = insertWallsWithPlanarSplit(walls, lSegs);
  return walls;
}
