export type BuildingMaterial = 'brick' | 'wood' | 'modern';

export type PlaqueType = '民房' | '茶馆' | '医馆' | '学堂' | '衙门';

export type RoofType =
  | 'gable'
  | 'pyramidal'
  | 'l_intersect'
  | 'shed_lean_to'
  | 'modern_flat'
  | 'hip_double';

export type TreeSpecies = 'pine' | 'willow' | 'peach' | 'ginkgo';

export type CityWallMaterial = 'rammed_earth' | 'brick' | 'stone';

/** Tiny Glade–style ancient Chinese wall paint swatches */
export type WallPaintStyle =
  | 'blue_brick'
  | 'rammed_earth'
  | 'white_plaster'
  | 'vermilion'
  | 'timber';

/** Tiny Glade–style ancient Chinese roof paint swatches */
export type RoofPaintStyle =
  | 'dark_tile'
  | 'glazed_ochre'
  | 'thatch'
  | 'moss_tile'
  | 'modern_slate';

export type PathStyle = 'flagstone' | 'dirt';

export type DecorPropKind =
  | 'fence'
  | 'arch'
  | 'bridge'
  | 'lantern'
  | 'lion'
  | 'screen_wall'
  | 'flagpole'
  | 'festoon_gate'
  | 'well'
  | 'palace_meridian_gate'
  | 'palace_terrace_3tier'
  | 'palace_huabiao'
  | 'palace_corner_tower';

export type RepairState = 'ruined' | 'repairing' | 'intact';

export type BuildingFacing = 'south' | 'north' | 'east' | 'west';

export type TerrainBrushKind = 'raise' | 'flatten' | 'river';

export type DrawTool =
  | 'box'
  | 'polyline'
  | 'select'
  | 'erase'
  | 'pan'
  | 'cw_polyline'
  | 'cw_rect'
  | 'cw_erase'
  | 'cw_gate'
  | 'tree_single'
  | 'tree_brush'
  | 'tree_avenue'
  | 'tree_erase'
  | 'path_flagstone'
  | 'path_dirt'
  | 'prop_fence'
  | 'prop_arch'
  | 'prop_bridge'
  | 'prop_lantern'
  | 'prop_lion'
  | 'prop_erase'
  | 'paint_wall'
  | 'paint_roof'
  | 'terrain_raise'
  | 'terrain_flatten'
  | 'terrain_river';

export type DockTab = 'house' | 'path_prop' | 'paint' | 'terrain' | 'citywall';

export type ToolCategory = 'build' | 'green';

export type BuildSubGroup = 'house' | 'citywall';

export type TimeOfDayPreset = 'dawn' | 'day' | 'sunset' | 'night';

export type SeasonPreset = 'spring' | 'summer' | 'autumn' | 'winter';

export type AppMode = 'workbench' | 'county_grid' | 'act1';

export type MobilePane = '2d' | '3d';

export type ViewportLayoutMode = '3d_full' | 'split' | '2d_survey';

export interface Point2D {
  x: number;
  z: number;
}

export interface WallSegment {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  mat: BuildingMaterial;
  /** Optional ruined/collapsed courtyard wall state (used in initial ruined yamen compound) */
  ruined?: boolean;
}

export interface CityWallSegment {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  mat: CityWallMaterial;
  /** Actual coins spent when built (used for proportional refund on demolition) */
  cost: number;
  /** Optional fine-tune height/thickness scale (0.5..2.0, default 1.0) */
  scale?: number;
  /** Optional vertical elevation offset in meters (-1.0..6.0, default 0) */
  elevation?: number;
}

export interface CityTowerNode {
  id: string;
  x: number;
  z: number;
  kind: 'corner' | 'bastion';
  mat: CityWallMaterial;
  /** Orientation angle in radians (along wall tangent for bastions, 0 for corner towers) */
  angle: number;
  /** Optional fine-tune scale (0.5..2.0, default 1.0) */
  scale?: number;
  /** Optional vertical elevation offset in meters (-1.0..6.0, default 0) */
  elevation?: number;
  /** Optional cost when duplicated as an independent tower */
  cost?: number;
}

export interface CityTowerOverride {
  dx?: number;
  dz?: number;
  rot?: number;
  scale?: number;
  elevation?: number;
  hidden?: boolean;
}

export interface CityGate {
  id: string;
  wallId: string;
  /** Normalized parameter along host CityWallSegment (0..1) */
  t: number;
  x: number;
  z: number;
  /** Wall tangent angle in radians (atan2(dz, dx)) */
  angle: number;
  /** Opening width in meters (default 5.0m) */
  width: number;
  name: string;
  isOpen: boolean;
  mat: CityWallMaterial;
  cost: number;
  /** Optional fine-tune scale (0.5..2.0, default 1.0) */
  scale?: number;
  /** Optional vertical elevation offset in meters (-1.0..6.0, default 0) */
  elevation?: number;
  /** Optional rotation offset in radians relative to wall tangent (default 0) */
  rotOffset?: number;
}

export interface TreeItem {
  id: string;
  x: number;
  z: number;
  species: TreeSpecies;
  /** Scale multiplier (0.5..2.0, default 1.0) */
  scale: number;
  /** Y-axis orientation in radians (0..2π) */
  rot: number;
  /** Actual coins spent when planted (used for accurate 70% refund) */
  cost: number;
  /** Optional vertical elevation offset in meters (-1.0..6.0, default 0) */
  elevation?: number;
}

export interface RoadPath {
  id: string;
  style: PathStyle;
  width: number;
  points: Point2D[];
  cost: number;
  /** Optional vertical elevation offset in meters (-1.0..6.0, default 0) */
  elevation?: number;
  /** Tracked cumulative rotation in radians for fine-tune panel display (default 0) */
  rot?: number;
  /** Tracked uniform scale multiplier for fine-tune panel display (default 1) */
  scale?: number;
  /** Optional length/X axis scale multiplier (default 1) */
  scaleX?: number;
  /** Optional width/Z axis scale multiplier (default 1) */
  scaleZ?: number;
}

export interface DecorProp {
  id: string;
  kind: DecorPropKind;
  x: number;
  z: number;
  rot: number;
  /** Uniform bottom-anchored scale (0.5..2.0, default 1.0) */
  scale: number;
  cost: number;
  /** Optional vertical elevation offset in meters (-1.0..6.0, default 0) */
  elevation?: number;
  /** Optional weathered/ruined visual state for initial yamen courtyard props */
  ruined?: boolean;
}

export type SelectedEntityKind =
  | 'building'
  | 'prop'
  | 'tree'
  | 'city_wall'
  | 'city_gate'
  | 'city_tower'
  | 'road_path'
  | 'terrain_stamp';

export interface SelectedEntity {
  kind: SelectedEntityKind;
  id: string;
}

export interface TerrainStamp {
  id: string;
  x: number;
  z: number;
  radius: number;
  strength: number;
  kind: TerrainBrushKind;
  targetY?: number;
  /** Optional Y-axis footprint rotation in radians (default 0) */
  rot?: number;
  /** Optional uniform footprint scale multiplier (0.5..2.5, default 1) */
  scale?: number;
  /** Optional local X-axis footprint stretch multiplier (0.4..2.5, default 1) */
  scaleX?: number;
  /** Optional local Z-axis footprint stretch multiplier (0.4..2.5, default 1) */
  scaleZ?: number;
}

export interface TerrainBrushConfig {
  radius: number;
  strength: number;
}

export interface TreeBrushConfig {
  species: TreeSpecies;
  /** Brush radius in meters (3..40m) */
  radius: number;
  /** Density level 1..5 */
  density: number;
  /** Avenue spacing in meters (3..16m) */
  avenueSpacing: number;
}

export interface BoundingBox2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  width: number;
  depth: number;
  centerX: number;
  centerZ: number;
}

export interface RoomTopology {
  roomId: string;
  /** Ordered polygon vertices (clockwise in x-z plane), with collinear straight points simplified */
  polygon: Point2D[];
  /** Full boundary vertex sequence including T-junction nodes */
  rawPolygon: Point2D[];
  wallIds: string[];
  sharedWallIds: string[];
  area: number;
  perimeter: number;
  bbox: BoundingBox2D;
  isOrthogonalL: boolean;
}

export interface BuildingMeta {
  roomId: string;
  plaque: PlaqueType;
  floors: number; // 1..3
  mat: BuildingMaterial;
  roofOverride?: RoofType | null;
  investedCoins: number;
  createdAt: number;
  /** Optional Tiny Glade–style procedural appearance overrides (100% backward compatible) */
  wallPaint?: WallPaintStyle;
  roofPaint?: RoofPaintStyle;
  /** Wall height scale factor (0.75..1.45, default 1.0) */
  wallHeightScale?: number;
  /** Window opening density (0..3, default 2) */
  windowDensity?: number;
  /** Procedural brick chimney toggle */
  hasChimney?: boolean;
  /** Optional custom functional name for compound halls (e.g. 大堂, 仪门, 牢房, 粮仓) */
  customName?: string;
  /** Optional inscription text shown on the 3D plaque (e.g. 明镜高悬) */
  plaqueText?: string;
  /** Optional forced entrance orientation for symmetrical axial compounds */
  facing?: BuildingFacing;
  /** Repair lifecycle state: ruined -> repairing -> intact (default intact for backward compat) */
  repairState?: RepairState;
  /** Repair progress 0..100 (0=ruined, 50=repairing, 100=intact) */
  repairProgress?: number;
  /** Optional fine-tune Y-axis rotation in radians around building center (default 0) */
  rot?: number;
  /** Optional fine-tune uniform bottom-anchored scale (0.5..2.0, default 1.0) */
  scale?: number;
  /** Optional fine-tune vertical elevation offset in meters (-1.0..6.0, default 0) */
  elevation?: number;
  /** Reserved extension slots for S04+ */
  openings?: unknown[];
  courtyardProps?: unknown[];
  durability?: number;
}

export interface RenderBuildingModel {
  topology: RoomTopology;
  meta: BuildingMeta;
  roofType: RoofType;
  autoRoofType: RoofType;
  population: number;
  floorUpCost: number;
  floorDownRefund: number;
  demolishRefund: number;
  /** Cost for the next repair stage (0 when intact) */
  repairStageCost: number;
}

export interface Act1SaveData {
  best?: number;
  careerExp?: number;
  ranks?: Record<string, number>;
  clears?: number;
  act2Coins?: number;
  buildXp?: number;
  lastGrade?: string;
  yanranUnlocked?: boolean;
  buildLv?: number;
}

/**
 * Strictly preserves yamenAct2 7-field sig() compatibility:
 * sig([coins, wood, stone, food, pop, day, grid.join(",")])
 */
export interface CountySaveData {
  coins: number;
  wood: number;
  stone: number;
  food: number;
  pop: number;
  morale: number;
  day: number;
  grid: Array<string | null>;
  _s?: string;
  // Extended fields appended safely without altering the 7-field sig() tuple
  introDone?: boolean;
  introChoice?: 'food' | 'build';
  townDone?: boolean;
  buildXp?: number;
  buildLv?: number;
  yanranLine?: boolean;
  /** Tracks population already contributed by free-build rooms so pop never double-counts */
  gladePopSynced?: number;
}

export interface GladeLegacyItem {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  mat: BuildingMaterial;
  sign?: PlaqueType;
  floors?: number;
}

export interface GladeWorkspaceSave {
  version: 2;
  walls: WallSegment[];
  buildings: Record<string, BuildingMeta>;
  trees?: TreeItem[];
  cityWalls?: CityWallSegment[];
  cityTowers?: CityTowerNode[];
  cityGates?: CityGate[];
  paths?: RoadPath[];
  props?: DecorProp[];
  terrainStamps?: TerrainStamp[];
  timeOfDay?: TimeOfDayPreset;
  season?: SeasonPreset;
  /** Infinite-coins test mode toggle (defaults to false; never writes Infinity into yamenAct2) */
  infiniteCoinsMode?: boolean;
  /** Preserved finite integer balance before entering infinite-coins test mode */
  preTestCoins?: number;
  /** Optional fine-tune overrides for auto-generated corner towers & bastions */
  cityTowerOverrides?: Record<string, CityTowerOverride>;
  /** Optional user-duplicated standalone watchtowers/bastions */
  extraCityTowers?: CityTowerNode[];
}

export interface DialogueChoice {
  label: string;
  sublabel?: string;
  value: string;
}

export interface DialogueLine {
  speakerKey: 'xianling' | 'qibao' | 'yanran' | 'zhuang';
  speakerName: string;
  text: string;
  choices?: DialogueChoice[];
}

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'warn';
}
