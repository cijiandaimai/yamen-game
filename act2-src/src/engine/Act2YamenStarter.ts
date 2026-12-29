import type {
  BuildingFacing,
  BuildingMaterial,
  BuildingMeta,
  DecorProp,
  PlaqueType,
  RoadPath,
  RoofPaintStyle,
  RoofType,
  TerrainStamp,
  TreeItem,
  WallPaintStyle,
  WallSegment,
} from '../types/act2';
import { createBoxWalls, extractClosedRooms, insertWallsWithPlanarSplit } from './Act2Step2';
import { computeRoomBaseCost } from './Act2Step1';
import { getBuildProficiency } from './saveBridge';
import { nextDecorPropId, nextRoadPathId } from './Act2DioramaData';

export interface YamenHallBlueprint {
  key: string;
  customName: string;
  plaqueText: string;
  plaque: PlaqueType;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  floors: number;
  mat: BuildingMaterial;
  wallPaint: WallPaintStyle;
  roofPaint: RoofPaintStyle;
  facing: BuildingFacing;
  roofOverride?: RoofType | null;
  wallHeightScale?: number;
  windowDensity?: number;
  hasChimney?: boolean;
}

/**
 * Authentic North-facing-South symmetrical ancient Chinese County Yamen (坐北朝南、中轴对称).
 * North = -Z, South = +Z, West = -X, East = +X.
 * Centered at county origin (0, 0) within the 5000x5000m foundation.
 */
export const YAMEN_HALL_BLUEPRINTS: YamenHallBlueprint[] = [
  // ---- Central Axis (South -> North) ----
  {
    key: 'main_gate',
    customName: '县衙大门',
    plaqueText: '县衙',
    plaque: '衙门',
    x1: -4,
    z1: 18,
    x2: 4,
    z2: 22,
    floors: 1,
    mat: 'brick',
    wallPaint: 'blue_brick',
    roofPaint: 'dark_tile',
    facing: 'south',
    roofOverride: 'gable',
    wallHeightScale: 1.05,
    windowDensity: 1,
    hasChimney: false,
  },
  {
    key: 'ceremonial_gate',
    customName: '仪门',
    plaqueText: '仪门',
    plaque: '衙门',
    x1: -3.5,
    z1: 8,
    x2: 3.5,
    z2: 11.5,
    floors: 1,
    mat: 'brick',
    wallPaint: 'vermilion',
    roofPaint: 'dark_tile',
    facing: 'south',
    roofOverride: 'gable',
    wallHeightScale: 1.0,
    windowDensity: 1,
    hasChimney: false,
  },
  {
    key: 'main_hall',
    customName: '大堂',
    plaqueText: '明镜高悬',
    plaque: '衙门',
    x1: -6.5,
    z1: -4.5,
    x2: 6.5,
    z2: 1.5,
    floors: 2,
    mat: 'brick',
    wallPaint: 'vermilion',
    roofPaint: 'dark_tile',
    facing: 'south',
    roofOverride: 'gable',
    wallHeightScale: 1.15,
    windowDensity: 3,
    hasChimney: false,
  },
  {
    key: 'second_hall',
    customName: '二堂',
    plaqueText: '二堂',
    plaque: '衙门',
    x1: -5.5,
    z1: -14.5,
    x2: 5.5,
    z2: -9.5,
    floors: 1,
    mat: 'brick',
    wallPaint: 'white_plaster',
    roofPaint: 'dark_tile',
    facing: 'south',
    roofOverride: 'gable',
    wallHeightScale: 1.05,
    windowDensity: 2,
    hasChimney: false,
  },
  {
    key: 'inner_residence',
    customName: '内宅',
    plaqueText: '内宅',
    plaque: '民房',
    x1: -6,
    z1: -26,
    x2: 6,
    z2: -20.5,
    floors: 2,
    mat: 'brick',
    wallPaint: 'white_plaster',
    roofPaint: 'moss_tile',
    facing: 'south',
    roofOverride: 'gable',
    wallHeightScale: 1.0,
    windowDensity: 2,
    hasChimney: true,
  },

  // ---- East Wing (Facing West into Central Courtyard) ----
  {
    key: 'bailiff_quarters',
    customName: '衙役房',
    plaqueText: '衙役房',
    plaque: '民房',
    x1: 10,
    z1: 11.5,
    x2: 14,
    z2: 17.5,
    floors: 1,
    mat: 'brick',
    wallPaint: 'blue_brick',
    roofPaint: 'dark_tile',
    facing: 'west',
    roofOverride: 'gable',
    wallHeightScale: 0.92,
    windowDensity: 2,
    hasChimney: true,
  },
  {
    key: 'east_wing',
    customName: '东厢房',
    plaqueText: '东厢房',
    plaque: '学堂',
    x1: 10,
    z1: -2.5,
    x2: 14,
    z2: 5.5,
    floors: 1,
    mat: 'brick',
    wallPaint: 'white_plaster',
    roofPaint: 'dark_tile',
    facing: 'west',
    roofOverride: 'gable',
    wallHeightScale: 0.96,
    windowDensity: 2,
    hasChimney: false,
  },
  {
    key: 'granary',
    customName: '粮仓',
    plaqueText: '粮仓',
    plaque: '茶馆',
    x1: 10,
    z1: -15.5,
    x2: 14,
    z2: -9.5,
    floors: 1,
    mat: 'brick',
    wallPaint: 'rammed_earth',
    roofPaint: 'dark_tile',
    facing: 'west',
    roofOverride: 'gable',
    wallHeightScale: 1.05,
    windowDensity: 1,
    hasChimney: false,
  },
  {
    key: 'kitchen',
    customName: '厨房',
    plaqueText: '灶房',
    plaque: '茶馆',
    x1: 10,
    z1: -25,
    x2: 14,
    z2: -20,
    floors: 1,
    mat: 'wood',
    wallPaint: 'rammed_earth',
    roofPaint: 'moss_tile',
    facing: 'west',
    roofOverride: 'gable',
    wallHeightScale: 0.9,
    windowDensity: 1,
    hasChimney: true,
  },

  // ---- West Wing (Facing East into Central Courtyard) ----
  {
    key: 'prison',
    customName: '牢房',
    plaqueText: '县牢',
    plaque: '衙门',
    x1: -14,
    z1: 11.5,
    x2: -10,
    z2: 17.5,
    floors: 1,
    mat: 'brick',
    wallPaint: 'blue_brick',
    roofPaint: 'dark_tile',
    facing: 'east',
    roofOverride: 'gable',
    wallHeightScale: 0.95,
    windowDensity: 1,
    hasChimney: false,
  },
  {
    key: 'west_wing',
    customName: '西厢房',
    plaqueText: '西厢房',
    plaque: '学堂',
    x1: -14,
    z1: -2.5,
    x2: -10,
    z2: 5.5,
    floors: 1,
    mat: 'brick',
    wallPaint: 'white_plaster',
    roofPaint: 'dark_tile',
    facing: 'east',
    roofOverride: 'gable',
    wallHeightScale: 0.96,
    windowDensity: 2,
    hasChimney: false,
  },
  {
    key: 'stables',
    customName: '马厩',
    plaqueText: '马厩',
    plaque: '医馆',
    x1: -14,
    z1: -15.5,
    x2: -10,
    z2: -9.5,
    floors: 1,
    mat: 'wood',
    wallPaint: 'timber',
    roofPaint: 'thatch',
    facing: 'east',
    roofOverride: 'gable',
    wallHeightScale: 0.88,
    windowDensity: 1,
    hasChimney: false,
  },
];

export interface RuinedYamenPreset {
  walls: WallSegment[];
  buildings: Record<string, BuildingMeta>;
  trees: TreeItem[];
  paths: RoadPath[];
  props: DecorProp[];
  terrainStamps: TerrainStamp[];
}

/**
 * Generates the initial dilapidated ancient Chinese County Yamen compound
 * centered at (0, 0), ready for player restoration & free expansion.
 */
export function buildRuinedYamenCompound(): RuinedYamenPreset {
  const prof = getBuildProficiency();
  let walls: WallSegment[] = [];

  // 1) Insert all 12 enclosed compound hall boxes
  for (const bp of YAMEN_HALL_BLUEPRINTS) {
    walls = insertWallsWithPlanarSplit(
      walls,
      createBoxWalls({ x: bp.x1, z: bp.z1 }, { x: bp.x2, z: bp.z2 }, bp.mat),
    );
  }

  // 2) Add courtyard enclosing walls (院墙) with purposeful gaps & collapsed corners (ruined: true)
  // Carefully disconnected from forming an unintended closed outer cycle so extractClosedRooms yields exactly the 12 halls.
  const courtyardWalls: Array<{
    id: string;
    x1: number;
    z1: number;
    x2: number;
    z2: number;
    mat: BuildingMaterial;
    ruined?: boolean;
  }> = [
    // South front courtyard wall flanking 县衙大门 (z = 20)
    { id: 'ycw_s_w', x1: -16.5, z1: 20, x2: -4.5, z2: 20, mat: 'brick', ruined: true }, // Collapsed SW corner!
    { id: 'ycw_s_e', x1: 4.5, z1: 20, x2: 16.5, z2: 20, mat: 'brick', ruined: false },
    // West outer courtyard wall (x = -16.5) with collapsed southern section
    { id: 'ycw_w_s', x1: -16.5, z1: 12, x2: -16.5, z2: 19.5, mat: 'brick', ruined: true },
    { id: 'ycw_w_m', x1: -16.5, z1: -10, x2: -16.5, z2: 10.5, mat: 'brick', ruined: false },
    { id: 'ycw_w_n', x1: -16.5, z1: -28.5, x2: -16.5, z2: -11.5, mat: 'brick', ruined: false },
    // East outer courtyard wall (x = 16.5)
    { id: 'ycw_e_s', x1: 16.5, z1: 10.5, x2: 16.5, z2: 19.5, mat: 'brick', ruined: false },
    { id: 'ycw_e_m', x1: 16.5, z1: -10, x2: 16.5, z2: 9, mat: 'brick', ruined: false },
    { id: 'ycw_e_n', x1: 16.5, z1: -27.5, x2: 16.5, z2: -11.5, mat: 'brick', ruined: true }, // Collapsed NE corner!
    // North rear boundary wall (z = -28.5) with collapsed eastern corner breach
    { id: 'ycw_n_w', x1: -16, z1: -28.5, x2: 6, z2: -28.5, mat: 'brick', ruined: false },
    { id: 'ycw_n_e', x1: 7.5, z1: -28.5, x2: 16, z2: -28.5, mat: 'brick', ruined: true },
    // Inner dividing walls flanking 仪门 (z = 9.5)
    { id: 'ycw_ym_w', x1: -15.5, z1: 9.5, x2: -4, z2: 9.5, mat: 'brick', ruined: false },
    { id: 'ycw_ym_e', x1: 4, z1: 9.5, x2: 15.5, z2: 9.5, mat: 'brick', ruined: false },
    // Inner dividing walls flanking 垂花门 between 二堂 and 内宅 (z = -17.5)
    { id: 'ycw_ch_w', x1: -15.5, z1: -17.5, x2: -2.6, z2: -17.5, mat: 'brick', ruined: true },
    { id: 'ycw_ch_e', x1: 2.6, z1: -17.5, x2: 15.5, z2: -17.5, mat: 'brick', ruined: false },
  ];

  const allWalls: WallSegment[] = [...walls, ...courtyardWalls];
  const rooms = extractClosedRooms(allWalls);

  // 3) Match each extracted closed room to its YamenHallBlueprint and assign ruined initial state
  const buildings: Record<string, BuildingMeta> = {};
  const now = Date.now();
  for (const room of rooms) {
    const bp = YAMEN_HALL_BLUEPRINTS.find((h) => {
      const cx = (h.x1 + h.x2) * 0.5;
      const cz = (h.z1 + h.z2) * 0.5;
      return Math.abs(room.bbox.centerX - cx) < 0.8 && Math.abs(room.bbox.centerZ - cz) < 0.8;
    });
    if (!bp) continue;
    const baseCost = computeRoomBaseCost(room.perimeter, bp.mat, prof.costMultiplier);
    buildings[room.roomId] = {
      roomId: room.roomId,
      plaque: bp.plaque,
      customName: bp.customName,
      plaqueText: bp.plaqueText,
      facing: bp.facing,
      floors: bp.floors,
      mat: bp.mat,
      roofOverride: bp.roofOverride ?? null,
      wallPaint: bp.wallPaint,
      roofPaint: bp.roofPaint,
      wallHeightScale: bp.wallHeightScale ?? 1.0,
      windowDensity: bp.windowDensity ?? 2,
      hasChimney: bp.hasChimney ?? false,
      investedCoins: baseCost * bp.floors,
      createdAt: now,
      durability: 35,
      repairState: 'ruined',
      repairProgress: 0,
    };
  }

  // 4) Central Ceremonial Flagstone Causeway (石板甬道) & Courtyard Cross-Walks
  const paths: RoadPath[] = [
    // Main North-South Axis Causeway: 照壁 -> 大门 -> 仪门 -> 大堂 -> 二堂 -> 垂花门 -> 内宅
    {
      id: nextRoadPathId(),
      style: 'flagstone',
      width: 2.8,
      points: [
        { x: 0, z: 25.5 },
        { x: 0, z: 22 },
        { x: 0, z: 18 },
        { x: 0, z: 11.5 },
        { x: 0, z: 8 },
        { x: 0, z: 1.5 },
      ],
      cost: 72,
    },
    {
      id: nextRoadPathId(),
      style: 'flagstone',
      width: 2.4,
      points: [
        { x: 0, z: -4.5 },
        { x: 0, z: -9.5 },
      ],
      cost: 16,
    },
    {
      id: nextRoadPathId(),
      style: 'flagstone',
      width: 2.2,
      points: [
        { x: 0, z: -14.5 },
        { x: 0, z: -17.5 },
        { x: 0, z: -20.5 },
      ],
      cost: 18,
    },
    // Front Plaza Cross-Street in front of 县衙大门
    {
      id: nextRoadPathId(),
      style: 'flagstone',
      width: 2.6,
      points: [
        { x: -13, z: 24.4 },
        { x: 0, z: 24.4 },
        { x: 13, z: 24.4 },
      ],
      cost: 76,
    },
    // Outer Courtyard Cross-Path (牢房 <-> 衙役房)
    {
      id: nextRoadPathId(),
      style: 'dirt',
      width: 1.8,
      points: [
        { x: -9.6, z: 14.5 },
        { x: 0, z: 14.5 },
        { x: 9.6, z: 14.5 },
      ],
      cost: 20,
    },
    // Main Courtyard Cross-Path (西厢房 <-> 东厢房)
    {
      id: nextRoadPathId(),
      style: 'flagstone',
      width: 1.9,
      points: [
        { x: -9.6, z: 3.4 },
        { x: 0, z: 3.4 },
        { x: 9.6, z: 3.4 },
      ],
      cost: 54,
    },
    // Rear Court Path (马厩 <-> 二堂 <-> 粮仓)
    {
      id: nextRoadPathId(),
      style: 'dirt',
      width: 1.8,
      points: [
        { x: -9.6, z: -12.5 },
        { x: -5.6, z: -12.5 },
      ],
      cost: 6,
    },
    {
      id: nextRoadPathId(),
      style: 'dirt',
      width: 1.8,
      points: [
        { x: 5.6, z: -12.5 },
        { x: 9.6, z: -12.5 },
      ],
      cost: 6,
    },
    // Inner Yard Path (水井 <-> 内宅 <-> 厨房)
    {
      id: nextRoadPathId(),
      style: 'flagstone',
      width: 1.6,
      points: [
        { x: -7.2, z: -19.2 },
        { x: 0, z: -19.2 },
        { x: 9.6, z: -22.2 },
      ],
      cost: 42,
    },
  ];

  // 5) Yamen Courtyard Composite Props (照壁、石狮一对、旗杆一对、垂花门、水井、宫灯)
  const props: DecorProp[] = [
    // 照壁 / 影壁 centered South of the main gate
    {
      id: nextDecorPropId(),
      kind: 'screen_wall',
      x: 0,
      z: 28.2,
      rot: 0,
      scale: 1.15,
      cost: 36,
      ruined: true,
    },
    // 衙门大门石狮一对 (flanking the main gate facing South)
    {
      id: nextDecorPropId(),
      kind: 'lion',
      x: -3.4,
      z: 23.4,
      rot: 0,
      scale: 1.05,
      cost: 26,
      ruined: true,
    },
    {
      id: nextDecorPropId(),
      kind: 'lion',
      x: 3.4,
      z: 23.4,
      rot: 0,
      scale: 1.05,
      cost: 26,
      ruined: true,
    },
    // 衙门大门旗杆一对
    {
      id: nextDecorPropId(),
      kind: 'flagpole',
      x: -6.4,
      z: 23.8,
      rot: 0.08,
      scale: 1.05,
      cost: 18,
      ruined: true,
    },
    {
      id: nextDecorPropId(),
      kind: 'flagpole',
      x: 6.4,
      z: 23.8,
      rot: -0.06,
      scale: 1.05,
      cost: 18,
      ruined: true,
    },
    // 垂花门 connecting 二堂 courtyard and 内宅 garden
    {
      id: nextDecorPropId(),
      kind: 'festoon_gate',
      x: 0,
      z: -17.5,
      rot: 0,
      scale: 1.05,
      cost: 40,
      ruined: true,
    },
    // 古水井 in the inner residence courtyard & east service yard
    {
      id: nextDecorPropId(),
      kind: 'well',
      x: -7.5,
      z: -21.8,
      rot: 0.35,
      scale: 1.0,
      cost: 22,
      ruined: true,
    },
    {
      id: nextDecorPropId(),
      kind: 'well',
      x: 7.4,
      z: -19.6,
      rot: -0.4,
      scale: 0.92,
      cost: 22,
      ruined: true,
    },
    // Courtyard & Plaza Lantern Posts
    {
      id: nextDecorPropId(),
      kind: 'lantern',
      x: -2.4,
      z: 5.5,
      rot: 0,
      scale: 1.0,
      cost: 12,
      ruined: true,
    },
    {
      id: nextDecorPropId(),
      kind: 'lantern',
      x: 2.4,
      z: 5.5,
      rot: Math.PI,
      scale: 1.0,
      cost: 12,
      ruined: true,
    },
    // Wooden horse paddock fence beside 马厩
    {
      id: nextDecorPropId(),
      kind: 'fence',
      x: -8.2,
      z: -15.8,
      rot: Math.PI / 2,
      scale: 1.0,
      cost: 8,
      ruined: true,
    },
    // Arched stone bridge spanning the south County Creek (县衙前石拱桥)
    {
      id: nextDecorPropId(),
      kind: 'bridge',
      x: 0,
      z: 36.2,
      rot: Math.PI / 2,
      scale: 1.18,
      cost: 34,
      ruined: false,
    },
  ];

  // 6) Old Courtyard Scholar Trees (老槐树) & Surrounding Wild Groves
  const trees: TreeItem[] = [
    // Twin gnarled old scholar trees in outer yard (大门与仪门之间庭院老槐树)
    { id: 'ytr_1', x: -6.8, z: 14.5, species: 'willow', scale: 1.38, rot: 0.4, cost: 8 },
    { id: 'ytr_2', x: 6.8, z: 14.5, species: 'willow', scale: 1.34, rot: 2.1, cost: 8 },
    // Main courtyard ancient ginkgo & pine framing 大堂
    { id: 'ytr_3', x: -7.2, z: 5.6, species: 'ginkgo', scale: 1.32, rot: 1.2, cost: 15 },
    { id: 'ytr_4', x: 7.2, z: 5.6, species: 'ginkgo', scale: 1.28, rot: 4.0, cost: 15 },
    // Inner residence old courtyard tree (内宅庭院老槐/古桃)
    { id: 'ytr_5', x: -11.5, z: -22.2, species: 'willow', scale: 1.35, rot: 3.1, cost: 8 },
    { id: 'ytr_6', x: -11.8, z: -25.6, species: 'peach', scale: 1.05, rot: 0.8, cost: 12 },
    // Rear yard trees near 二堂
    { id: 'ytr_7', x: -7.6, z: -7.0, species: 'pine', scale: 1.15, rot: 1.7, cost: 10 },
    { id: 'ytr_8', x: 7.6, z: -7.0, species: 'pine', scale: 1.12, rot: 5.0, cost: 10 },
    // Wild outer backdrop pines north & west of the county yamen
    { id: 'ytr_9', x: -19.5, z: -31.5, species: 'pine', scale: 1.24, rot: 0.5, cost: 10 },
    { id: 'ytr_10', x: -12.0, z: -33.0, species: 'pine', scale: 1.3, rot: 2.3, cost: 10 },
    { id: 'ytr_11', x: 11.5, z: -33.2, species: 'pine', scale: 1.22, rot: 3.8, cost: 10 },
    { id: 'ytr_12', x: 19.5, z: -30.5, species: 'pine', scale: 1.18, rot: 1.1, cost: 10 },
    { id: 'ytr_13', x: -20.5, z: 22.0, species: 'willow', scale: 1.2, rot: 2.7, cost: 8 },
    { id: 'ytr_14', x: 20.5, z: 22.0, species: 'willow', scale: 1.18, rot: 4.4, cost: 8 },
  ];

  // Subtle backdrop hill ridge far north of the yamen + scenic curving County Creek (护城溪 / 玉带水)
  // Sweeps gracefully across the South & South-East foreground and East flank so flowing ripples,
  // glints, shallow banks, and shore foam are immediately visible in the default 40.8° camera view
  // while keeping every Yamen building, plaza, prop, and tree 100% dry and untouched.
  const terrainStamps: TerrainStamp[] = [
    { id: 'yts_1', x: -26, z: -48, radius: 22, strength: 0.72, kind: 'raise' },
    { id: 'yts_2', x: 4, z: -54, radius: 26, strength: 0.85, kind: 'raise' },
    { id: 'yts_3', x: 30, z: -46, radius: 22, strength: 0.68, kind: 'raise' },
    ...YAMEN_STARTER_CREEK_STAMPS.map((s) => ({ ...s })),
  ];

  return {
    walls: allWalls,
    buildings,
    trees,
    paths,
    props,
    terrainStamps,
  };
}

/**
 * Curving starter County Creek ("护城溪 / 玉带水") stamps framing the South & East of the County Yamen.
 * Exported so untouched legacy starter saves can seamlessly inherit the creek without overwriting user edits.
 */
export const YAMEN_STARTER_CREEK_STAMPS: TerrainStamp[] = [
  { id: 'yts_r01', x: -35, z: 38.0, radius: 7.4, strength: 1.05, kind: 'river' },
  { id: 'yts_r02', x: -29, z: 37.5, radius: 7.4, strength: 1.05, kind: 'river' },
  { id: 'yts_r03', x: -23, z: 37.0, radius: 7.3, strength: 1.05, kind: 'river' },
  { id: 'yts_r04', x: -17, z: 36.7, radius: 7.2, strength: 1.05, kind: 'river' },
  { id: 'yts_r05', x: -11, z: 36.4, radius: 7.1, strength: 1.06, kind: 'river' },
  { id: 'yts_r06', x: -5, z: 36.2, radius: 7.0, strength: 1.06, kind: 'river' },
  { id: 'yts_r07', x: 1, z: 36.1, radius: 7.0, strength: 1.06, kind: 'river' },
  { id: 'yts_r08', x: 7.5, z: 35.6, radius: 7.2, strength: 1.08, kind: 'river' },
  { id: 'yts_r09', x: 14.0, z: 34.4, radius: 7.5, strength: 1.1, kind: 'river' },
  { id: 'yts_r10', x: 20.2, z: 32.0, radius: 8.0, strength: 1.15, kind: 'river' },
  { id: 'yts_r11', x: 25.8, z: 28.0, radius: 8.2, strength: 1.18, kind: 'river' },
  { id: 'yts_r12', x: 29.8, z: 22.2, radius: 8.0, strength: 1.14, kind: 'river' },
  { id: 'yts_r13', x: 31.6, z: 15.8, radius: 7.8, strength: 1.08, kind: 'river' },
  { id: 'yts_r14', x: 32.0, z: 9.2, radius: 7.8, strength: 1.06, kind: 'river' },
  { id: 'yts_r15', x: 31.8, z: 2.6, radius: 7.8, strength: 1.06, kind: 'river' },
  { id: 'yts_r16', x: 31.2, z: -4.0, radius: 7.6, strength: 1.04, kind: 'river' },
  { id: 'yts_r17', x: 30.4, z: -10.5, radius: 7.6, strength: 1.04, kind: 'river' },
  { id: 'yts_r18', x: 30.0, z: -17.0, radius: 7.6, strength: 1.02, kind: 'river' },
  { id: 'yts_r19', x: 30.8, z: -23.5, radius: 7.6, strength: 1.0, kind: 'river' },
  { id: 'yts_r20', x: 33.2, z: -30.0, radius: 7.8, strength: 0.98, kind: 'river' },
];
