import type {
  CityWallSegment,
  Point2D,
  RoomTopology,
  TreeItem,
  TreeSpecies,
  WallSegment,
} from '../types/act2';
import {
  clampWorld,
  pointInPolygon,
  projectPointOnSegment,
  WORLD_SIZE,
} from './Act2Step2';
import { isPointBlockedByCityWalls } from './Act2CityWalls';
import { getBuildProficiency } from './saveBridge';

export const TREE_REFUND_RATE = 0.7;
export const WALL_CLEARANCE = 0.75; // meters clearance from walls
export const ROOM_EAVE_CLEARANCE = 0.55; // meters clearance outside building perimeter

export interface TreeSpeciesConfig {
  key: TreeSpecies;
  label: string;
  shortDesc: string;
  baseCost: number;
  canopyRadius: number; // average canopy radius in meters
  minSpacing: number; // minimum spacing between tree trunks in meters
  color2D: string;
  stroke2D: string;
  canopyHex3D: string;
  canopyAccentHex3D: string;
  trunkHex3D: string;
}

export const TREE_SPECIES_CONFIGS: Record<TreeSpecies, TreeSpeciesConfig> = {
  pine: {
    key: 'pine',
    label: '青松',
    shortDesc: '苍翠常青，宜植于衙门庭院与山坡',
    baseCost: 10,
    canopyRadius: 1.55,
    minSpacing: 2.0,
    color2D: '#3f6e49',
    stroke2D: '#25452c',
    canopyHex3D: '#3b6b46',
    canopyAccentHex3D: '#4c8054',
    trunkHex3D: '#69442a',
  },
  willow: {
    key: 'willow',
    label: '垂柳',
    shortDesc: '绿丝垂荫，宜植于街巷水岸作行道树',
    baseCost: 8,
    canopyRadius: 1.85,
    minSpacing: 2.2,
    color2D: '#6ca358',
    stroke2D: '#3e6e30',
    canopyHex3D: '#6ea657',
    canopyAccentHex3D: '#84ba66',
    trunkHex3D: '#705032',
  },
  peach: {
    key: 'peach',
    label: '碧桃',
    shortDesc: '灼灼春华，点缀坊市茶馆与学堂院落',
    baseCost: 12,
    canopyRadius: 1.45,
    minSpacing: 1.9,
    color2D: '#df8594',
    stroke2D: '#a84c5e',
    canopyHex3D: '#e58fa0',
    canopyAccentHex3D: '#f2b0bd',
    trunkHex3D: '#613c2a',
  },
  ginkgo: {
    key: 'ginkgo',
    label: '银杏',
    shortDesc: '金叶满庭，名城古道尽显盛世气象',
    baseCost: 15,
    canopyRadius: 1.75,
    minSpacing: 2.2,
    color2D: '#dca93a',
    stroke2D: '#9c6e18',
    canopyHex3D: '#e2ae38',
    canopyAccentHex3D: '#f0c659',
    trunkHex3D: '#6e5236',
  },
};

export const TREE_SPECIES_LIST: TreeSpecies[] = ['pine', 'willow', 'peach', 'ginkgo'];

export function computeTreeCost(
  species: TreeSpecies,
  proficiencyMult = getBuildProficiency().costMultiplier,
): number {
  return Math.max(4, Math.round(TREE_SPECIES_CONFIGS[species].baseCost * proficiencyMult));
}

export function computeTreeRefund(cost: number): number {
  return Math.max(2, Math.round(cost * TREE_REFUND_RATE));
}

/**
 * Fast spatial hash grid (4m cells) so collision tests across 10,000+ trees stay O(1).
 */
export class TreeSpatialIndex {
  private cellSize: number;
  private buckets = new Map<string, TreeItem[]>();

  constructor(trees: TreeItem[], cellSize = 4) {
    this.cellSize = cellSize;
    for (const t of trees) {
      this.insert(t);
    }
  }

  private key(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  public insert(tree: TreeItem): void {
    const cx = Math.floor(tree.x / this.cellSize);
    const cz = Math.floor(tree.z / this.cellSize);
    const k = this.key(cx, cz);
    let arr = this.buckets.get(k);
    if (!arr) {
      arr = [];
      this.buckets.set(k, arr);
    }
    arr.push(tree);
  }

  public hasNearby(x: number, z: number, minDist: number): boolean {
    const range = Math.ceil(minDist / this.cellSize);
    const cx0 = Math.floor(x / this.cellSize);
    const cz0 = Math.floor(z / this.cellSize);
    const minDistSq = minDist * minDist;

    for (let dx = -range; dx <= range; dx++) {
      for (let dz = -range; dz <= range; dz++) {
        const list = this.buckets.get(this.key(cx0 + dx, cz0 + dz));
        if (!list) continue;
        for (const t of list) {
          const ddx = t.x - x;
          const ddz = t.z - z;
          if (ddx * ddx + ddz * ddz < minDistSq) return true;
        }
      }
    }
    return false;
  }
}

/**
 * Checks whether a candidate tree position collides with any closed building interior,
 * building eaves, wall segment, or city wall.
 */
export function isTreeBlockedByStructure(
  p: Point2D,
  walls: WallSegment[],
  rooms: RoomTopology[],
  cityWalls: CityWallSegment[] = [],
): boolean {
  // 1) Inside any closed room (or within outer eave margin)
  for (const r of rooms) {
    if (
      p.x >= r.bbox.minX - ROOM_EAVE_CLEARANCE &&
      p.x <= r.bbox.maxX + ROOM_EAVE_CLEARANCE &&
      p.z >= r.bbox.minZ - ROOM_EAVE_CLEARANCE &&
      p.z <= r.bbox.maxZ + ROOM_EAVE_CLEARANCE
    ) {
      if (pointInPolygon(p, r.polygon)) {
        return true;
      }
    }
  }

  // 2) Too close to any wall segment (covers both room perimeters and standalone walls)
  for (const w of walls) {
    const minX = Math.min(w.x1, w.x2) - WALL_CLEARANCE;
    const maxX = Math.max(w.x1, w.x2) + WALL_CLEARANCE;
    const minZ = Math.min(w.z1, w.z2) - WALL_CLEARANCE;
    const maxZ = Math.max(w.z1, w.z2) + WALL_CLEARANCE;
    if (p.x < minX || p.x > maxX || p.z < minZ || p.z > maxZ) continue;

    const proj = projectPointOnSegment(p, { x: w.x1, z: w.z1 }, { x: w.x2, z: w.z2 });
    if (proj.dist < WALL_CLEARANCE) {
      return true;
    }
  }

  // 3) Overlapping any city wall segment
  if (cityWalls.length > 0 && isPointBlockedByCityWalls(p, cityWalls, 0.85)) {
    return true;
  }

  return false;
}

let treeSeq = 1;
function clampScale(s: number): number {
  return Math.round(Math.min(2.0, Math.max(0.5, s)) * 100) / 100;
}

function makeTreeItem(
  x: number,
  z: number,
  species: TreeSpecies,
  cost: number,
  presetScale?: number,
  exactScale = false,
): TreeItem {
  const rx = Math.round(clampWorld(x) * 100) / 100;
  const rz = Math.round(clampWorld(z) * 100) / 100;
  const base =
    typeof presetScale === 'number' && Number.isFinite(presetScale) ? presetScale : 1.0;
  const scale = exactScale
    ? clampScale(base)
    : clampScale(base * (0.82 + Math.random() * 0.36));
  return {
    id: `t_${Date.now().toString(36)}_${(treeSeq++).toString(36)}`,
    x: rx,
    z: rz,
    species,
    scale,
    rot: Number((Math.random() * Math.PI * 2).toFixed(2)),
    cost,
    elevation: 0,
  };
}

export function nextTreeId(): string {
  return `t_${Date.now().toString(36)}_${(treeSeq++).toString(36)}`;
}

export interface PlantResult {
  added: TreeItem[];
  totalCost: number;
  blockedByStructure: number;
  blockedByTree: number;
  outOfCoins: boolean;
}

export function plantSingleTree(
  p: Point2D,
  species: TreeSpecies,
  existingTrees: TreeItem[],
  walls: WallSegment[],
  rooms: RoomTopology[],
  availableCoins: number,
  proficiencyMult = getBuildProficiency().costMultiplier,
  cityWalls: CityWallSegment[] = [],
  presetScale = 1.0,
): PlantResult {
  const cfg = TREE_SPECIES_CONFIGS[species];
  const unitCost = computeTreeCost(species, proficiencyMult);

  if (isTreeBlockedByStructure(p, walls, rooms, cityWalls)) {
    return { added: [], totalCost: 0, blockedByStructure: 1, blockedByTree: 0, outOfCoins: false };
  }

  const index = new TreeSpatialIndex(existingTrees);
  if (index.hasNearby(p.x, p.z, cfg.minSpacing * 0.85)) {
    return { added: [], totalCost: 0, blockedByStructure: 0, blockedByTree: 1, outOfCoins: false };
  }

  if (availableCoins < unitCost) {
    return { added: [], totalCost: 0, blockedByStructure: 0, blockedByTree: 0, outOfCoins: true };
  }

  const tree = makeTreeItem(p.x, p.z, species, unitCost, presetScale, true);
  return {
    added: [tree],
    totalCost: unitCost,
    blockedByStructure: 0,
    blockedByTree: 0,
    outOfCoins: false,
  };
}

/**
 * Generates candidate trees scattered inside a circular brush with adjustable radius & density (1..5).
 */
export function plantBrushTrees(
  center: Point2D,
  radius: number,
  density: number,
  species: TreeSpecies,
  existingTrees: TreeItem[],
  walls: WallSegment[],
  rooms: RoomTopology[],
  availableCoins: number,
  proficiencyMult = getBuildProficiency().costMultiplier,
  cityWalls: CityWallSegment[] = [],
  presetScale = 1.0,
): PlantResult {
  const cfg = TREE_SPECIES_CONFIGS[species];
  const unitCost = computeTreeCost(species, proficiencyMult);
  const index = new TreeSpatialIndex(existingTrees);

  // Target attempts proportional to brush area & density level (capped per stroke so single brush is snappy)
  const area = Math.PI * radius * radius;
  const densityFactor = 0.015 + density * 0.016; // density 1..5 -> ~0.031 .. ~0.095 trees/m²
  const maxAttempts = Math.min(260, Math.max(4, Math.round(area * densityFactor * 1.45)));
  const minSpacing = Math.max(1.5, cfg.minSpacing * (1.28 - density * 0.1));

  const added: TreeItem[] = [];
  let remainingCoins = availableCoins;
  let blockedByStructure = 0;
  let blockedByTree = 0;
  let outOfCoins = false;

  for (let i = 0; i < maxAttempts; i++) {
    if (remainingCoins < unitCost) {
      outOfCoins = true;
      break;
    }
    const r = Math.sqrt(Math.random()) * radius;
    const theta = Math.random() * Math.PI * 2;
    const x = clampWorld(center.x + Math.cos(theta) * r);
    const z = clampWorld(center.z + Math.sin(theta) * r);

    if (isTreeBlockedByStructure({ x, z }, walls, rooms, cityWalls)) {
      blockedByStructure++;
      continue;
    }
    if (index.hasNearby(x, z, minSpacing)) {
      blockedByTree++;
      continue;
    }

    const tree = makeTreeItem(x, z, species, unitCost, presetScale, false);
    index.insert(tree);
    added.push(tree);
    remainingCoins -= unitCost;
  }

  return {
    added,
    totalCost: added.length * unitCost,
    blockedByStructure,
    blockedByTree,
    outOfCoins,
  };
}

/**
 * Generates straight-line avenue tree positions from start to end with configurable spacing.
 */
export function computeAvenuePositions(
  start: Point2D,
  end: Point2D,
  spacing: number,
): Point2D[] {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const len = Math.hypot(dx, dz);
  const step = Math.max(2.5, spacing);
  if (len < 0.5) return [{ x: clampWorld(start.x), z: clampWorld(start.z) }];

  const count = Math.min(300, Math.floor(len / step) + 1);
  const pts: Point2D[] = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : (i * step) / len;
    pts.push({
      x: clampWorld(start.x + dx * Math.min(1, t)),
      z: clampWorld(start.z + dz * Math.min(1, t)),
    });
  }
  return pts;
}

export function plantAvenueTrees(
  start: Point2D,
  end: Point2D,
  spacing: number,
  species: TreeSpecies,
  existingTrees: TreeItem[],
  walls: WallSegment[],
  rooms: RoomTopology[],
  availableCoins: number,
  proficiencyMult = getBuildProficiency().costMultiplier,
  cityWalls: CityWallSegment[] = [],
  presetScale = 1.0,
): PlantResult {
  const cfg = TREE_SPECIES_CONFIGS[species];
  const unitCost = computeTreeCost(species, proficiencyMult);
  const index = new TreeSpatialIndex(existingTrees);
  const points = computeAvenuePositions(start, end, spacing);

  const added: TreeItem[] = [];
  let remainingCoins = availableCoins;
  let blockedByStructure = 0;
  let blockedByTree = 0;
  let outOfCoins = false;

  for (const pt of points) {
    if (remainingCoins < unitCost) {
      outOfCoins = true;
      break;
    }
    if (isTreeBlockedByStructure(pt, walls, rooms, cityWalls)) {
      blockedByStructure++;
      continue;
    }
    if (index.hasNearby(pt.x, pt.z, cfg.minSpacing * 0.78)) {
      blockedByTree++;
      continue;
    }
    const tree = makeTreeItem(pt.x, pt.z, species, unitCost, presetScale, false);
    index.insert(tree);
    added.push(tree);
    remainingCoins -= unitCost;
  }

  return {
    added,
    totalCost: added.length * unitCost,
    blockedByStructure,
    blockedByTree,
    outOfCoins,
  };
}

export function eraseTreesInRadius(
  center: Point2D,
  radius: number,
  existingTrees: TreeItem[],
): { remaining: TreeItem[]; removed: TreeItem[]; refundCoins: number } {
  const rSq = radius * radius;
  const remaining: TreeItem[] = [];
  const removed: TreeItem[] = [];
  let refundCoins = 0;

  for (const t of existingTrees) {
    const dx = t.x - center.x;
    const dz = t.z - center.z;
    if (dx * dx + dz * dz <= rSq) {
      removed.push(t);
      refundCoins += computeTreeRefund(t.cost);
    } else {
      remaining.push(t);
    }
  }

  return { remaining, removed, refundCoins };
}

export interface GreeningStats {
  totalTrees: number;
  canopyAreaSqm: number;
  /** Percentage of full 5000m x 5000m foundation (25,000,000 m²) */
  worldCoveragePct: number;
  /** Percentage of active county core (100m x 100m = 10,000 m²) for intuitive early-game feedback */
  coreCoveragePct: number;
  bySpecies: Record<TreeSpecies, number>;
}

const WORLD_AREA_SQM = WORLD_SIZE * WORLD_SIZE; // 25,000,000 m²
const CORE_DISTRICT_AREA_SQM = 100 * 100; // 10,000 m²

export function computeGreeningStats(trees: TreeItem[]): GreeningStats {
  const bySpecies: Record<TreeSpecies, number> = {
    pine: 0,
    willow: 0,
    peach: 0,
    ginkgo: 0,
  };
  let canopyAreaSqm = 0;

  for (const t of trees) {
    bySpecies[t.species]++;
    const r = TREE_SPECIES_CONFIGS[t.species].canopyRadius * t.scale;
    canopyAreaSqm += Math.PI * r * r;
  }

  const worldCoveragePct = Math.min(100, (canopyAreaSqm / WORLD_AREA_SQM) * 100);
  const coreCoveragePct = Math.min(100, (canopyAreaSqm / CORE_DISTRICT_AREA_SQM) * 100);

  return {
    totalTrees: trees.length,
    canopyAreaSqm: Math.round(canopyAreaSqm),
    worldCoveragePct,
    coreCoveragePct,
    bySpecies,
  };
}
