import type {
  BuildingMaterial,
  BuildingMeta,
  CountySaveData,
  GladeLegacyItem,
  PlaqueType,
  RenderBuildingModel,
  RepairState,
  RoofType,
  RoomTopology,
  WallSegment,
} from '../types/act2';
import { getBuildProficiency } from './saveBridge';

export const MIN_FLOORS = 1;
export const MAX_FLOORS = 3;
export const FLOOR_DOWN_REFUND_RATE = 0.7;
export const DEMOLISH_REFUND_RATE = 0.5;

export interface PlaqueConfig {
  type: PlaqueType;
  label: string;
  roleDesc: string;
  badgeColor: string;
  plaqueBg: string;
  plaqueText: string;
  popDivisor: number;
  minPopPerFloor: number;
  taxPerFloor: number;
  moraleBonus: number;
}

export const PLAQUE_CONFIGS: Record<PlaqueType, PlaqueConfig> = {
  民房: {
    type: '民房',
    label: '民房',
    roleDesc: '聚拢百姓，按面积与层数大幅提升人口',
    badgeColor: '#5c7c4a',
    plaqueBg: '#4c3222',
    plaqueText: '#f5dfaa',
    popDivisor: 5,
    minPopPerFloor: 2,
    taxPerFloor: 6,
    moraleBonus: 0,
  },
  茶馆: {
    type: '茶馆',
    label: '茶馆',
    roleDesc: '市井雅聚，兼顾茶税与民心安定',
    badgeColor: '#9c6628',
    plaqueBg: '#2e4a38',
    plaqueText: '#f7e4b4',
    popDivisor: 12,
    minPopPerFloor: 1,
    taxPerFloor: 10,
    moraleBonus: 4,
  },
  医馆: {
    type: '医馆',
    label: '医馆',
    roleDesc: '悬壶济世，稳步提振城中民心',
    badgeColor: '#3c6e58',
    plaqueBg: '#25423a',
    plaqueText: '#f2e8cc',
    popDivisor: 12,
    minPopPerFloor: 1,
    taxPerFloor: 4,
    moraleBonus: 6,
  },
  学堂: {
    type: '学堂',
    label: '学堂',
    roleDesc: '弦歌教化，雅韵书香大幅滋养民心',
    badgeColor: '#3c5278',
    plaqueBg: '#243044',
    plaqueText: '#f5dfa8',
    popDivisor: 12,
    minPopPerFloor: 1,
    taxPerFloor: 5,
    moraleBonus: 8,
  },
  衙门: {
    type: '衙门',
    label: '衙门',
    roleDesc: '一县治所，彰显威仪并统摄税收民心',
    badgeColor: '#8a1f2d',
    plaqueBg: '#7a1925',
    plaqueText: '#f8df97',
    popDivisor: 10,
    minPopPerFloor: 2,
    taxPerFloor: 15,
    moraleBonus: 10,
  },
};

export const PLAQUE_LIST: PlaqueType[] = ['民房', '茶馆', '医馆', '学堂', '衙门'];

export interface MaterialConfig {
  key: BuildingMaterial;
  label: string;
  shortDesc: string;
  wallHex: string;
  roofHex: string;
  costFactor: number;
}

export const MATERIAL_CONFIGS: Record<BuildingMaterial, MaterialConfig> = {
  brick: {
    key: 'brick',
    label: '青砖灰瓦',
    shortDesc: '典雅徽派砖墙配青瓦飞檐',
    wallHex: '#9d7c66',
    roofHex: '#43505d',
    costFactor: 1.0,
  },
  wood: {
    key: 'wood',
    label: '原木夯土',
    shortDesc: '温润梁柱木构配暖赭瓦顶',
    wallHex: '#c89b62',
    roofHex: '#844830',
    costFactor: 0.9,
  },
  modern: {
    key: 'modern',
    label: '现代楼房',
    shortDesc: '玻璃幕墙配混凝土平顶女儿墙',
    wallHex: '#9ec4d6',
    roofHex: '#3f4f5e',
    costFactor: 1.25,
  },
};

export const ROOF_LABELS: Record<RoofType, { name: string; desc: string }> = {
  gable: { name: '双坡屋顶', desc: '悬山/硬山双坡正脊，标准长方主屋自动采用' },
  pyramidal: { name: '攒尖屋顶', desc: '四坡汇聚宝顶飞檐，近方亭阁自动采用' },
  l_intersect: { name: 'L 型交汇', desc: '正交双脊斜谷相接，六顶凹 L 形院落自动采用' },
  shed_lean_to: { name: '披屋单坡', desc: '高边倚主墙向外挑檐，狭长贴墙附房自动采用' },
  modern_flat: { name: '现代平顶', desc: '女儿墙退台玻璃幕墙，现代材质自动采用' },
  hip_double: { name: '重檐庑殿', desc: '上下双层四坡挑檐与正脊鸱吻，紫禁正殿最高形制' },
};

/**
 * Automatic 5-type roof classification shared by S01 inspector & S03 Three.js engine.
 */
export function classifyAutoRoofType(room: RoomTopology, mat: BuildingMaterial): RoofType {
  if (mat === 'modern') return 'modern_flat';
  if (room.isOrthogonalL) return 'l_intersect';

  const minDim = Math.min(room.bbox.width, room.bbox.depth);
  const maxDim = Math.max(room.bbox.width, room.bbox.depth);
  const aspect = minDim > 0.01 ? maxDim / minDim : 1;

  // Attached narrow annex sharing a wall -> 披屋
  if (room.sharedWallIds.length > 0 && (minDim <= 2.55 || aspect >= 2.35)) {
    return 'shed_lean_to';
  }

  // Compact near-square or non-4-vertex pavilion -> 攒尖
  if ((room.polygon.length === 4 && aspect <= 1.28 && room.area <= 25) || (room.polygon.length !== 4 && !room.isOrthogonalL)) {
    return 'pyramidal';
  }

  // Default classic rectangular main building -> 双坡
  return 'gable';
}

/**
 * Matches legacy index.html glade cost scale: (w + d) * 18 = (perimeter / 2) * 18 = perimeter * 9,
 * modulated by material factor and capped proficiency discount.
 */
export function computeRoomBaseCost(
  perimeter: number,
  mat: BuildingMaterial,
  proficiencyMult = getBuildProficiency().costMultiplier,
): number {
  const matFactor = MATERIAL_CONFIGS[mat].costFactor;
  return Math.max(30, Math.round(perimeter * 9 * matFactor * proficiencyMult));
}

export function computeFloorUpCost(
  perimeter: number,
  mat: BuildingMaterial,
  proficiencyMult = getBuildProficiency().costMultiplier,
): number {
  const matFactor = MATERIAL_CONFIGS[mat].costFactor;
  return Math.max(25, Math.round(perimeter * 6 * matFactor * proficiencyMult));
}

export function computeFloorDownRefund(
  perimeter: number,
  mat: BuildingMaterial,
  proficiencyMult = getBuildProficiency().costMultiplier,
): number {
  return Math.round(computeFloorUpCost(perimeter, mat, proficiencyMult) * FLOOR_DOWN_REFUND_RATE);
}

export function computeBuildingPopulation(area: number, floors: number, plaque: PlaqueType): number {
  const cfg = PLAQUE_CONFIGS[plaque];
  const basePerFloor = Math.max(cfg.minPopPerFloor, Math.round(area / cfg.popDivisor));
  return basePerFloor * floors;
}

/** Repair cost per stage (残破→修缮中, 修缮中→完好), scaled by room size and proficiency */
export function computeRepairStageCost(
  perimeter: number,
  floors: number,
  mat: BuildingMaterial,
  repairState: RepairState = 'intact',
  proficiencyMult = getBuildProficiency().costMultiplier,
): number {
  if (repairState === 'intact') return 0;
  const matFactor = MATERIAL_CONFIGS[mat].costFactor;
  const stageMult = repairState === 'ruined' ? 0.35 : 0.4;
  return Math.max(25, Math.round(perimeter * 9 * floors * matFactor * stageMult * proficiencyMult));
}

export function inferRoomMaterial(room: RoomTopology, walls: WallSegment[], fallback: BuildingMaterial): BuildingMaterial {
  const map = new Map(walls.map((w) => [w.id, w.mat]));
  const counts: Record<BuildingMaterial, number> = { brick: 0, wood: 0, modern: 0 };
  for (const wid of room.wallIds) {
    const m = map.get(wid);
    if (m) counts[m]++;
  }
  let best = fallback;
  let maxC = 0;
  (['brick', 'wood', 'modern'] as BuildingMaterial[]).forEach((k) => {
    if (counts[k] > maxC) {
      maxC = counts[k];
      best = k;
    }
  });
  return best;
}

export function buildRenderModels(
  rooms: RoomTopology[],
  buildings: Record<string, BuildingMeta>,
  walls: WallSegment[],
  fallbackMat: BuildingMaterial,
): RenderBuildingModel[] {
  const prof = getBuildProficiency();
  return rooms.map((topology) => {
    const existing = buildings[topology.roomId];
    const mat = existing?.mat ?? inferRoomMaterial(topology, walls, fallbackMat);
    const plaque: PlaqueType = existing?.plaque ?? '民房';
    const floors = Math.min(MAX_FLOORS, Math.max(MIN_FLOORS, existing?.floors ?? 1));
    const baseCost = computeRoomBaseCost(topology.perimeter, mat, prof.costMultiplier);
    const meta: BuildingMeta = existing ?? {
      roomId: topology.roomId,
      plaque,
      floors,
      mat,
      roofOverride: null,
      investedCoins: baseCost,
      createdAt: Date.now(),
      durability: 100 + prof.durabilityBonusPercent,
    };
    const autoRoofType = classifyAutoRoofType(topology, meta.mat);
    const roofType = meta.roofOverride ?? autoRoofType;
    const floorUpCost = computeFloorUpCost(topology.perimeter, meta.mat, prof.costMultiplier);
    const floorDownRefund = computeFloorDownRefund(topology.perimeter, meta.mat, prof.costMultiplier);
    const demolishRefund = Math.round(meta.investedCoins * DEMOLISH_REFUND_RATE);
    const population = computeBuildingPopulation(topology.area, meta.floors, meta.plaque);
    const repairState: RepairState = meta.repairState ?? 'intact';
    const repairStageCost = computeRepairStageCost(
      topology.perimeter,
      meta.floors,
      meta.mat,
      repairState,
      prof.costMultiplier,
    );

    return {
      topology,
      meta,
      roofType,
      autoRoofType,
      population,
      floorUpCost,
      floorDownRefund,
      demolishRefund,
      repairStageCost,
    };
  });
}

export function sumGladePopulation(models: RenderBuildingModel[]): number {
  return models.reduce((acc, m) => acc + m.population, 0);
}

/**
 * Applies population delta from free-build rooms to yamenAct2 cleanly without double-counting.
 */
export function syncGladePopulationIntoCounty(
  county: CountySaveData,
  nextGladePop: number,
): CountySaveData {
  const prevSynced = Math.max(0, Number(county.gladePopSynced || 0));
  if (prevSynced === nextGladePop) return county;
  const delta = nextGladePop - prevSynced;
  return {
    ...county,
    pop: Math.max(0, county.pop + delta),
    gladePopSynced: nextGladePop,
  };
}

export function toLegacyGladeMirror(models: RenderBuildingModel[]): GladeLegacyItem[] {
  return models.map((m) => ({
    x1: m.topology.bbox.minX,
    z1: m.topology.bbox.minZ,
    x2: m.topology.bbox.maxX,
    z2: m.topology.bbox.maxZ,
    mat: m.meta.mat,
    sign: m.meta.plaque,
    floors: m.meta.floors,
  }));
}
