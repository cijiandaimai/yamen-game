import type {
  BuildingFacing,
  BuildingMaterial,
  BuildingMeta,
  CityGate,
  CityTowerOverride,
  CityWallMaterial,
  CityWallSegment,
  DecorProp,
  DecorPropKind,
  PathStyle,
  PlaqueType,
  Point2D,
  RoadPath,
  RoofPaintStyle,
  RoofType,
  TerrainBrushKind,
  TerrainStamp,
  TreeItem,
  TreeSpecies,
  WallPaintStyle,
  WallSegment,
} from '../../types/act2';
import { createBoxWalls, extractClosedRooms, insertWallsWithPlanarSplit } from '../../engine/Act2Step2';
import { computeRoomBaseCost } from '../../engine/Act2Step1';
import { computeCityGateCost, computeCityWallCost, cityWallLength } from '../../engine/Act2CityWalls';
import { computePathCost, computePropCost } from '../../engine/Act2DioramaData';
import { computeTreeCost } from '../../engine/Act2Trees';
import { getBuildProficiency, loadAct1Save } from '../../engine/saveBridge';

export const KEY_ACT2_BLUEPRINTS = 'yamenAct2BlueprintsV1';

export interface BlueprintProgress {
  unlocked: string[];
  trialUsed: Record<string, boolean>;
}

export interface BlueprintUnlockPolicy {
  trialByAct1Clear: boolean;
  trialNote: string;
  unlockCostCoins: number;
  rebuildCostCoins: number;
  rebuildRule: string;
  materialDeltaNotice: string;
}

export interface BlueprintBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  width: number;
  depth: number;
  gridStep: number;
  shadowFrustumRef: [number, number];
  facing: string;
}

export interface BlueprintBuildingItem {
  id: string;
  kind: 'building';
  isNewType: boolean;
  type: PlaqueType;
  name: string;
  plaqueText: string;
  x: number;
  z: number;
  w: number;
  d: number;
  rotY: number;
  scale: number;
  floors: number;
  mat: BuildingMaterial;
  wallPaint: WallPaintStyle;
  roofPaint: RoofPaintStyle;
  roofOverride: RoofType;
  facing: BuildingFacing;
  wallHeightScale: number;
  windowDensity: number;
  hasChimney: boolean;
  note?: string;
}

export interface BlueprintPropItem {
  id: string;
  kind: 'prop';
  isNewType: boolean;
  type: DecorPropKind;
  name: string;
  x: number;
  z: number;
  rotY: number;
  scale: number;
  colorWall?: string;
  colorRoof?: string;
  colorStone?: string;
}

export type BlueprintItem = BlueprintBuildingItem | BlueprintPropItem;

export interface BlueprintDefinition {
  schemaVersion: string;
  id: string;
  name: string;
  subtitle: string;
  description: string;
  unlockPolicy: BlueprintUnlockPolicy;
  bounds: BlueprintBounds;
  palette: Record<string, string>;
  terrainStamps: Array<{
    id: string;
    x: number;
    z: number;
    radius: number;
    strength: number;
    kind: TerrainBrushKind;
  }>;
  paths: Array<{
    id: string;
    style: PathStyle;
    width: number;
    points: Point2D[];
  }>;
  cityWalls: Array<{
    id: string;
    x1: number;
    z1: number;
    x2: number;
    z2: number;
    mat: CityWallMaterial;
  }>;
  cityGates: Array<{
    id: string;
    wallId: string;
    t: number;
    x: number;
    z: number;
    angle: number;
    width: number;
    name: string;
    isOpen: boolean;
    mat: CityWallMaterial;
  }>;
  items: BlueprintItem[];
  trees: Array<{
    id: string;
    x: number;
    z: number;
    species: TreeSpecies;
    scale: number;
    rot: number;
  }>;
}

/**
 * Full, verbatim "梦境沙盘·微型故宫" (dream_forbidden_city_v1) blueprint specification.
 * Bounds: x ∈ [-32, +32], z ∈ [-36, +36] (64m × 72m), strictly inside ±52m shadow frustum.
 * Facing: south (+Z), North (-Z), East (+X), West (-X).
 */
export const FORBIDDEN_CITY_BLUEPRINT: BlueprintDefinition = {
  schemaVersion: '1.0.0',
  id: 'dream_forbidden_city_v1',
  name: '梦境沙盘·微型故宫',
  subtitle: '中轴对称紫禁微缩格局 · 一键铺设',
  description:
    '以北京故宫外朝中轴为核心浓缩为 64m×72m 微型沙盘：涵盖午门、金水河石桥、太和门、三层汉白玉台基与重檐庑殿太和殿、中和殿、保和殿、东西配殿回廊、宫城红墙、四角重楼、华表、石狮与宫灯。铺设后仍可逐栋选中、换色、升降层、拆除或一键撤销。',
  unlockPolicy: {
    trialByAct1Clear: true,
    trialNote:
      '通关第一幕（yamenSaveV1 含通关记录或 act2Coins > 0）赠送 1 次免费体验布置权；后续或直接购买需解锁图纸',
    unlockCostCoins: 1200,
    rebuildCostCoins: 0,
    rebuildRule: 'unlocked_free_rebuild',
    materialDeltaNotice:
      '免费重建仅还原图纸默认结构；如需替换为更高等级城墙，可在铺设后手动改建',
  },
  bounds: {
    minX: -32,
    maxX: 32,
    minZ: -36,
    maxZ: 36,
    width: 64,
    depth: 72,
    gridStep: 0.5,
    shadowFrustumRef: [-52, 52],
    facing: 'south_plus_z',
  },
  palette: {
    palaceWall: '#9d312e',
    glazedRoof: '#c68d32',
    glazedRoofHighlight: '#e0a93e',
    whiteMarble: '#e8e3d9',
    marbleShadow: '#cfc8ba',
    timberDark: '#613c21',
    ridgeBeige: '#d7cdb8',
    goldAccent: '#d4a64a',
    moatTint: '#4d7882',
  },
  terrainStamps: [
    { id: 'fc_moat_w', x: -18, z: 18, radius: 5.5, strength: 1.1, kind: 'river' },
    { id: 'fc_moat_m1', x: -9, z: 18, radius: 5.5, strength: 1.1, kind: 'river' },
    { id: 'fc_moat_m2', x: 0, z: 18, radius: 5.5, strength: 1.1, kind: 'river' },
    { id: 'fc_moat_m3', x: 9, z: 18, radius: 5.5, strength: 1.1, kind: 'river' },
    { id: 'fc_moat_e', x: 18, z: 18, radius: 5.5, strength: 1.1, kind: 'river' },
  ],
  paths: [
    {
      id: 'fc_axis_south',
      style: 'flagstone',
      width: 4.2,
      points: [
        { x: 0, z: 35.5 },
        { x: 0, z: 26 },
        { x: 0, z: 18 },
        { x: 0, z: 12 },
      ],
    },
    {
      id: 'fc_axis_court',
      style: 'flagstone',
      width: 3.8,
      points: [
        { x: 0, z: 8 },
        { x: 0, z: 2 },
        { x: 0, z: -6 },
        { x: 0, z: -14 },
        { x: 0, z: -23 },
      ],
    },
    {
      id: 'fc_cross_front',
      style: 'flagstone',
      width: 2.4,
      points: [
        { x: -20, z: 4 },
        { x: 0, z: 4 },
        { x: 20, z: 4 },
      ],
    },
    {
      id: 'fc_cross_rear',
      style: 'flagstone',
      width: 2.2,
      points: [
        { x: -19, z: -18 },
        { x: 0, z: -18 },
        { x: 19, z: -18 },
      ],
    },
  ],
  cityWalls: [
    { id: 'fc_cw_n', x1: -30, z1: -34, x2: 30, z2: -34, mat: 'brick' },
    { id: 'fc_cw_e', x1: 30, z1: -34, x2: 30, z2: 26, mat: 'brick' },
    { id: 'fc_cw_w', x1: -30, z1: -34, x2: -30, z2: 26, mat: 'brick' },
    { id: 'fc_cw_s_w', x1: -30, z1: 26, x2: -8, z2: 26, mat: 'brick' },
    { id: 'fc_cw_s_e', x1: 8, z1: 26, x2: 30, z2: 26, mat: 'brick' },
  ],
  cityGates: [
    {
      id: 'fc_gate_n',
      wallId: 'fc_cw_n',
      t: 0.5,
      x: 0,
      z: -34,
      angle: 0,
      width: 5,
      name: '神武门',
      isOpen: true,
      mat: 'brick',
    },
  ],
  items: [
    {
      id: 'fc_taihe_gate',
      kind: 'building',
      isNewType: false,
      type: '衙门',
      name: '太和门',
      plaqueText: '太和门',
      x: 0,
      z: 10,
      w: 11,
      d: 4,
      rotY: 0,
      scale: 1,
      floors: 1,
      mat: 'brick',
      wallPaint: 'vermilion',
      roofPaint: 'glazed_ochre',
      roofOverride: 'gable',
      facing: 'south',
      wallHeightScale: 1.1,
      windowDensity: 2,
      hasChimney: false,
    },
    {
      id: 'fc_taihe_hall',
      kind: 'building',
      isNewType: false,
      type: '衙门',
      name: '太和殿',
      plaqueText: '太和殿',
      x: 0,
      z: -2.5,
      w: 16,
      d: 8,
      rotY: 0,
      scale: 1,
      floors: 2,
      mat: 'brick',
      wallPaint: 'vermilion',
      roofPaint: 'glazed_ochre',
      roofOverride: 'hip_double',
      facing: 'south',
      wallHeightScale: 1.25,
      windowDensity: 3,
      hasChimney: false,
      note: "roofOverride='hip_double' 为本方案新增屋顶类型，需在 buildRoofForModel 中新增分支；未接入时自动回退 'gable'",
    },
    {
      id: 'fc_zhonghe_hall',
      kind: 'building',
      isNewType: false,
      type: '衙门',
      name: '中和殿',
      plaqueText: '中和殿',
      x: 0,
      z: -12.5,
      w: 6,
      d: 6,
      rotY: 0,
      scale: 1,
      floors: 1,
      mat: 'brick',
      wallPaint: 'vermilion',
      roofPaint: 'glazed_ochre',
      roofOverride: 'pyramidal',
      facing: 'south',
      wallHeightScale: 1.15,
      windowDensity: 2,
      hasChimney: false,
    },
    {
      id: 'fc_baohe_hall',
      kind: 'building',
      isNewType: false,
      type: '衙门',
      name: '保和殿',
      plaqueText: '保和殿',
      x: 0,
      z: -21.5,
      w: 13,
      d: 6,
      rotY: 0,
      scale: 1,
      floors: 2,
      mat: 'brick',
      wallPaint: 'vermilion',
      roofPaint: 'glazed_ochre',
      roofOverride: 'gable',
      facing: 'south',
      wallHeightScale: 1.05,
      windowDensity: 3,
      hasChimney: false,
    },
    {
      id: 'fc_east_wing_front',
      kind: 'building',
      isNewType: false,
      type: '学堂',
      name: '体仁阁（东配殿）',
      plaqueText: '体仁阁',
      x: 18,
      z: -2.5,
      w: 4,
      d: 11,
      rotY: 0,
      scale: 1,
      floors: 1,
      mat: 'brick',
      wallPaint: 'vermilion',
      roofPaint: 'glazed_ochre',
      roofOverride: 'gable',
      facing: 'west',
      wallHeightScale: 1.0,
      windowDensity: 2,
      hasChimney: false,
    },
    {
      id: 'fc_west_wing_front',
      kind: 'building',
      isNewType: false,
      type: '学堂',
      name: '弘义阁（西配殿）',
      plaqueText: '弘义阁',
      x: -18,
      z: -2.5,
      w: 4,
      d: 11,
      rotY: 0,
      scale: 1,
      floors: 1,
      mat: 'brick',
      wallPaint: 'vermilion',
      roofPaint: 'glazed_ochre',
      roofOverride: 'gable',
      facing: 'east',
      wallHeightScale: 1.0,
      windowDensity: 2,
      hasChimney: false,
    },
    {
      id: 'fc_corridor_east',
      kind: 'building',
      isNewType: false,
      type: '茶馆',
      name: '东回廊',
      plaqueText: '东廊',
      x: 21,
      z: -16,
      w: 3,
      d: 10,
      rotY: 0,
      scale: 1,
      floors: 1,
      mat: 'brick',
      wallPaint: 'vermilion',
      roofPaint: 'glazed_ochre',
      roofOverride: 'shed_lean_to',
      facing: 'west',
      wallHeightScale: 0.9,
      windowDensity: 1,
      hasChimney: false,
    },
    {
      id: 'fc_corridor_west',
      kind: 'building',
      isNewType: false,
      type: '茶馆',
      name: '西回廊',
      plaqueText: '西廊',
      x: -21,
      z: -16,
      w: 3,
      d: 10,
      rotY: 0,
      scale: 1,
      floors: 1,
      mat: 'brick',
      wallPaint: 'vermilion',
      roofPaint: 'glazed_ochre',
      roofOverride: 'shed_lean_to',
      facing: 'east',
      wallHeightScale: 0.9,
      windowDensity: 1,
      hasChimney: false,
    },
    {
      id: 'fc_bridge_mid',
      kind: 'prop',
      isNewType: false,
      type: 'bridge',
      name: '中路金水桥',
      x: 0,
      z: 18,
      rotY: 1.5708,
      scale: 1.15,
    },
    {
      id: 'fc_bridge_e',
      kind: 'prop',
      isNewType: false,
      type: 'bridge',
      name: '东路金水桥',
      x: -7,
      z: 18,
      rotY: 1.5708,
      scale: 1.0,
    },
    {
      id: 'fc_bridge_w',
      kind: 'prop',
      isNewType: false,
      type: 'bridge',
      name: '西路金水桥',
      x: 7,
      z: 18,
      rotY: 1.5708,
      scale: 1.0,
    },
    {
      id: 'fc_lion_gate_w',
      kind: 'prop',
      isNewType: false,
      type: 'lion',
      name: '太和门西石狮',
      x: -4.2,
      z: 13.2,
      rotY: 0,
      scale: 1.15,
    },
    {
      id: 'fc_lion_gate_e',
      kind: 'prop',
      isNewType: false,
      type: 'lion',
      name: '太和门东石狮',
      x: 4.2,
      z: 13.2,
      rotY: 0,
      scale: 1.15,
    },
    {
      id: 'fc_lion_meridian_w',
      kind: 'prop',
      isNewType: false,
      type: 'lion',
      name: '午门西石狮',
      x: -5.5,
      z: 29.5,
      rotY: 0,
      scale: 1.25,
    },
    {
      id: 'fc_lion_meridian_e',
      kind: 'prop',
      isNewType: false,
      type: 'lion',
      name: '午门东石狮',
      x: 5.5,
      z: 29.5,
      rotY: 0,
      scale: 1.25,
    },
    {
      id: 'fc_lantern_1',
      kind: 'prop',
      isNewType: false,
      type: 'lantern',
      name: '丹陛宫灯（西南）',
      x: -6.5,
      z: 4.5,
      rotY: 0,
      scale: 1.05,
    },
    {
      id: 'fc_lantern_2',
      kind: 'prop',
      isNewType: false,
      type: 'lantern',
      name: '丹陛宫灯（东南）',
      x: 6.5,
      z: 4.5,
      rotY: 3.1416,
      scale: 1.05,
    },
    {
      id: 'fc_lantern_3',
      kind: 'prop',
      isNewType: false,
      type: 'lantern',
      name: '御道宫灯（西北）',
      x: -6.5,
      z: -16.5,
      rotY: 0,
      scale: 1.0,
    },
    {
      id: 'fc_lantern_4',
      kind: 'prop',
      isNewType: false,
      type: 'lantern',
      name: '御道宫灯（东北）',
      x: 6.5,
      z: -16.5,
      rotY: 3.1416,
      scale: 1.0,
    },
    {
      id: 'fc_flagpole_w',
      kind: 'prop',
      isNewType: false,
      type: 'flagpole',
      name: '午门西旗杆',
      x: -11.5,
      z: 31.5,
      rotY: 0,
      scale: 1.1,
    },
    {
      id: 'fc_flagpole_e',
      kind: 'prop',
      isNewType: false,
      type: 'flagpole',
      name: '午门东旗杆',
      x: 11.5,
      z: 31.5,
      rotY: 0,
      scale: 1.1,
    },
    {
      id: 'fc_screen_wall_s',
      kind: 'prop',
      isNewType: false,
      type: 'screen_wall',
      name: '外朝照壁（南）',
      x: 0,
      z: 35.0,
      rotY: 0,
      scale: 1.35,
    },
    {
      id: 'fc_meridian_gate',
      kind: 'prop',
      isNewType: true,
      type: 'palace_meridian_gate',
      name: '午门（U形五凤楼）',
      x: 0,
      z: 26.0,
      rotY: 0,
      scale: 1.0,
      colorWall: '#9d312e',
      colorRoof: '#c68d32',
    },
    {
      id: 'fc_terrace_three_tier',
      kind: 'prop',
      isNewType: true,
      type: 'palace_terrace_3tier',
      name: '三层汉白玉须弥座台基+丹陛石阶',
      x: 0,
      z: -11.0,
      rotY: 0,
      scale: 1.0,
      colorStone: '#e8e3d9',
    },
    {
      id: 'fc_huabiao_s_w',
      kind: 'prop',
      isNewType: true,
      type: 'palace_huabiao',
      name: '华表（南西）',
      x: -6.0,
      z: 22.5,
      rotY: 0,
      scale: 1.0,
      colorStone: '#e8e3d9',
    },
    {
      id: 'fc_huabiao_s_e',
      kind: 'prop',
      isNewType: true,
      type: 'palace_huabiao',
      name: '华表（南东）',
      x: 6.0,
      z: 22.5,
      rotY: 0,
      scale: 1.0,
      colorStone: '#e8e3d9',
    },
    {
      id: 'fc_corner_tower_nw',
      kind: 'prop',
      isNewType: true,
      type: 'palace_corner_tower',
      name: '西北角楼',
      x: -30.0,
      z: -34.0,
      rotY: 0,
      scale: 1.0,
      colorWall: '#9d312e',
      colorRoof: '#c68d32',
    },
    {
      id: 'fc_corner_tower_ne',
      kind: 'prop',
      isNewType: true,
      type: 'palace_corner_tower',
      name: '东北角楼',
      x: 30.0,
      z: -34.0,
      rotY: 1.5708,
      scale: 1.0,
      colorWall: '#9d312e',
      colorRoof: '#c68d32',
    },
    {
      id: 'fc_corner_tower_sw',
      kind: 'prop',
      isNewType: true,
      type: 'palace_corner_tower',
      name: '西南角楼',
      x: -30.0,
      z: 26.0,
      rotY: -1.5708,
      scale: 1.0,
      colorWall: '#9d312e',
      colorRoof: '#c68d32',
    },
    {
      id: 'fc_corner_tower_se',
      kind: 'prop',
      isNewType: true,
      type: 'palace_corner_tower',
      name: '东南角楼',
      x: 30.0,
      z: 26.0,
      rotY: 3.1416,
      scale: 1.0,
      colorWall: '#9d312e',
      colorRoof: '#c68d32',
    },
  ],
  trees: [
    { id: 'fc_t1', x: -25, z: 10, species: 'pine', scale: 1.25, rot: 0.4 },
    { id: 'fc_t2', x: 25, z: 10, species: 'pine', scale: 1.2, rot: 2.1 },
    { id: 'fc_t3', x: -25, z: -24, species: 'ginkgo', scale: 1.3, rot: 1.1 },
    { id: 'fc_t4', x: 25, z: -24, species: 'ginkgo', scale: 1.28, rot: 4.2 },
    { id: 'fc_t5', x: -18, z: -29, species: 'pine', scale: 1.15, rot: 0.9 },
    { id: 'fc_t6', x: 18, z: -29, species: 'pine', scale: 1.18, rot: 3.6 },
  ],
};

// ---------------------------------------------------------------------------
// Independent Blueprint Unlock & Trial Persistence (yamenAct2BlueprintsV1)
// ---------------------------------------------------------------------------

export function loadBlueprintProgress(): BlueprintProgress {
  try {
    const raw = localStorage.getItem(KEY_ACT2_BLUEPRINTS);
    if (!raw) return { unlocked: [], trialUsed: {} };
    const parsed = JSON.parse(raw) as Partial<BlueprintProgress>;
    const unlocked = Array.isArray(parsed.unlocked)
      ? parsed.unlocked.filter((s): s is string => typeof s === 'string')
      : [];
    const trialUsed: Record<string, boolean> = {};
    if (parsed.trialUsed && typeof parsed.trialUsed === 'object') {
      for (const [k, v] of Object.entries(parsed.trialUsed)) {
        if (typeof v === 'boolean') trialUsed[k] = v;
      }
    }
    return { unlocked, trialUsed };
  } catch {
    return { unlocked: [], trialUsed: {} };
  }
}

export function saveBlueprintProgress(progress: BlueprintProgress): void {
  try {
    localStorage.setItem(KEY_ACT2_BLUEPRINTS, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Act 1 clear / coin carry-over check for 1 free trial placement.
 */
export function isAct1TrialEligible(): boolean {
  const sv = loadAct1Save() as Record<string, unknown>;
  const act2Coins = typeof sv.act2Coins === 'number' ? sv.act2Coins : 0;
  const clears = typeof sv.clears === 'number' ? sv.clears : 0;
  const best = typeof sv.best === 'number' ? sv.best : 0;
  const passed = Boolean(sv.passed || sv.cleared || sv.act1Cleared || sv.yanranUnlocked);
  return act2Coins > 0 || clears > 0 || best > 0 || passed;
}

export type BlueprintAccessMode = 'unlocked_free' | 'trial_free' | 'unlock_paid' | 'insufficient';

export interface BlueprintAccessInfo {
  mode: BlueprintAccessMode;
  isUnlocked: boolean;
  canUseTrial: boolean;
  trialAlreadyUsed: boolean;
  baseCostCoins: number;
  effectiveCostCoins: number;
  canApplyNow: boolean;
}

export function evaluateBlueprintAccess(
  bp: BlueprintDefinition,
  progress: BlueprintProgress,
  coins: number,
  infiniteCoinsMode: boolean,
): BlueprintAccessInfo {
  const isUnlocked = progress.unlocked.includes(bp.id);
  const trialAlreadyUsed = Boolean(progress.trialUsed[bp.id]);
  const canUseTrial =
    !isUnlocked && bp.unlockPolicy.trialByAct1Clear && !trialAlreadyUsed && isAct1TrialEligible();

  if (isUnlocked) {
    return {
      mode: 'unlocked_free',
      isUnlocked: true,
      canUseTrial: false,
      trialAlreadyUsed,
      baseCostCoins: bp.unlockPolicy.rebuildCostCoins,
      effectiveCostCoins: 0,
      canApplyNow: true,
    };
  }

  if (canUseTrial) {
    return {
      mode: 'trial_free',
      isUnlocked: false,
      canUseTrial: true,
      trialAlreadyUsed: false,
      baseCostCoins: 0,
      effectiveCostCoins: 0,
      canApplyNow: true,
    };
  }

  const unlockCost = bp.unlockPolicy.unlockCostCoins;
  if (infiniteCoinsMode) {
    return {
      mode: 'unlock_paid',
      isUnlocked: false,
      canUseTrial: false,
      trialAlreadyUsed,
      baseCostCoins: unlockCost,
      effectiveCostCoins: 0,
      canApplyNow: true,
    };
  }

  if (coins >= unlockCost) {
    return {
      mode: 'unlock_paid',
      isUnlocked: false,
      canUseTrial: false,
      trialAlreadyUsed,
      baseCostCoins: unlockCost,
      effectiveCostCoins: unlockCost,
      canApplyNow: true,
    };
  }

  return {
    mode: 'insufficient',
    isUnlocked: false,
    canUseTrial: false,
    trialAlreadyUsed,
    baseCostCoins: unlockCost,
    effectiveCostCoins: unlockCost,
    canApplyNow: false,
  };
}

// ---------------------------------------------------------------------------
// Native Workspace Compiler (Zero Parallel Data Structures!)
// ---------------------------------------------------------------------------

/** Three Great Halls sit atop the 3-tier white marble terrace (3 × 0.85m = 2.55m) */
const TERRACE_TOP_HALL_IDS = new Set(['fc_taihe_hall', 'fc_zhonghe_hall', 'fc_baohe_hall']);
const TERRACE_TIER1_PROP_IDS = new Set(['fc_lantern_1', 'fc_lantern_2']);
const TERRACE_TIER3_PROP_IDS = new Set(['fc_lantern_3', 'fc_lantern_4']);

export interface CompiledBlueprintWorkspace {
  walls: WallSegment[];
  buildings: Record<string, BuildingMeta>;
  trees: TreeItem[];
  cityWalls: CityWallSegment[];
  cityGates: CityGate[];
  cityTowerOverrides: Record<string, CityTowerOverride>;
  paths: RoadPath[];
  props: DecorProp[];
  terrainStamps: TerrainStamp[];
}

export function compileBlueprintToWorkspace(
  bp: BlueprintDefinition = FORBIDDEN_CITY_BLUEPRINT,
  proficiencyMult = getBuildProficiency().costMultiplier,
): CompiledBlueprintWorkspace {
  const prof = getBuildProficiency();
  const now = Date.now();

  // 1) Compile all building items via native createBoxWalls + insertWallsWithPlanarSplit + extractClosedRooms
  const buildingItems = bp.items.filter(
    (it): it is BlueprintBuildingItem => it.kind === 'building',
  );
  let walls: WallSegment[] = [];
  for (const item of buildingItems) {
    const p1: Point2D = { x: item.x - item.w / 2, z: item.z - item.d / 2 };
    const p2: Point2D = { x: item.x + item.w / 2, z: item.z + item.d / 2 };
    const box = createBoxWalls(p1, p2, item.mat);
    walls = insertWallsWithPlanarSplit(walls, box);
  }

  const rooms = extractClosedRooms(walls);
  const buildings: Record<string, BuildingMeta> = {};

  for (const r of rooms) {
    // Match extracted closed room to its source blueprint building by centroid proximity
    let matched: BlueprintBuildingItem | null = null;
    let bestDist = Infinity;
    for (const item of buildingItems) {
      const d = Math.hypot(r.bbox.centerX - item.x, r.bbox.centerZ - item.z);
      if (d < bestDist && d < 2.0) {
        bestDist = d;
        matched = item;
      }
    }
    if (!matched) continue;

    buildings[r.roomId] = {
      roomId: r.roomId,
      plaque: matched.type,
      customName: matched.name,
      plaqueText: matched.plaqueText,
      floors: matched.floors,
      mat: matched.mat,
      roofOverride: matched.roofOverride,
      wallPaint: matched.wallPaint,
      roofPaint: matched.roofPaint,
      facing: matched.facing,
      wallHeightScale: matched.wallHeightScale,
      windowDensity: matched.windowDensity,
      hasChimney: matched.hasChimney,
      repairState: 'intact',
      repairProgress: 100,
      rot: matched.rotY || 0,
      scale: matched.scale || 1,
      elevation: TERRACE_TOP_HALL_IDS.has(matched.id) ? 2.55 : 0,
      investedCoins: computeRoomBaseCost(r.perimeter, matched.mat, proficiencyMult),
      createdAt: now,
      durability: 100 + prof.durabilityBonusPercent,
    };
  }

  // 2) City walls (5 segments, total 224m) & City gates (神武门)
  const cityWalls: CityWallSegment[] = bp.cityWalls.map((cw) => {
    const len = cityWallLength(cw);
    return {
      id: cw.id,
      x1: cw.x1,
      z1: cw.z1,
      x2: cw.x2,
      z2: cw.z2,
      mat: cw.mat,
      cost: computeCityWallCost(len, cw.mat, proficiencyMult),
      scale: 1,
      elevation: 0,
    };
  });

  const cityGates: CityGate[] = bp.cityGates.map((cg) => ({
    id: cg.id,
    wallId: cg.wallId,
    t: cg.t,
    x: cg.x,
    z: cg.z,
    angle: cg.angle,
    width: cg.width,
    name: cg.name,
    isOpen: cg.isOpen,
    mat: cg.mat,
    cost: computeCityGateCost(cg.mat, proficiencyMult),
    scale: 1,
    elevation: 0,
    rotOffset: 0,
  }));

  // Suppress generic auto corner/endpoint towers exactly where our 4 Palace Corner Towers & Meridian Gate sit
  const cityTowerOverrides: Record<string, CityTowerOverride> = {};
  const suppressCoords: Array<[number, number]> = [
    [-30, -34],
    [30, -34],
    [-30, 26],
    [30, 26],
    [-8, 26],
    [8, 26],
  ];
  for (const [tx, tz] of suppressCoords) {
    const id = `ct_c_${Math.round(tx * 2)},${Math.round(tz * 2)}`;
    cityTowerOverrides[id] = {
      dx: 0,
      dz: 0,
      rot: 0,
      scale: 1,
      elevation: 0,
      hidden: true,
    };
  }

  // 3) Decorative props (14 reused + 8 palace pieces = 22 props)
  const propItems = bp.items.filter((it): it is BlueprintPropItem => it.kind === 'prop');
  const props: DecorProp[] = propItems.map((pr) => ({
    id: pr.id,
    kind: pr.type,
    x: pr.x,
    z: pr.z,
    rot: pr.rotY,
    scale: pr.scale,
    elevation: TERRACE_TIER3_PROP_IDS.has(pr.id)
      ? 2.55
      : TERRACE_TIER1_PROP_IDS.has(pr.id)
        ? 0.85
        : 0,
    cost: computePropCost(pr.type, proficiencyMult),
    ruined: false,
  }));

  // 4) Flagstone paths (4 paths)
  const paths: RoadPath[] = bp.paths.map((p) => ({
    id: p.id,
    style: p.style,
    width: p.width,
    points: p.points.map((pt) => ({ x: pt.x, z: pt.z })),
    cost: computePathCost(p.points, p.style, proficiencyMult),
  }));

  // 5) River terrain stamps (Golden Water River along z = 18)
  const terrainStamps: TerrainStamp[] = bp.terrainStamps.map((s) => ({
    id: s.id,
    x: s.x,
    z: s.z,
    radius: s.radius,
    strength: s.strength,
    kind: s.kind,
  }));

  // 6) Ancient trees (4 pines + 2 ginkgos)
  const trees: TreeItem[] = bp.trees.map((t) => ({
    id: t.id,
    x: t.x,
    z: t.z,
    species: t.species,
    scale: t.scale,
    rot: t.rot,
    elevation: 0,
    cost: computeTreeCost(t.species, proficiencyMult),
  }));

  return {
    walls,
    buildings,
    trees,
    cityWalls,
    cityGates,
    cityTowerOverrides,
    paths,
    props,
    terrainStamps,
  };
}
