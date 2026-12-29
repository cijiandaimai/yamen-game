import type {
  Act1SaveData,
  BuildingMaterial,
  BuildingMeta,
  CityGate,
  CityTowerNode,
  CityTowerOverride,
  CityWallMaterial,
  CityWallSegment,
  CountySaveData,
  DecorProp,
  DecorPropKind,
  GladeLegacyItem,
  GladeWorkspaceSave,
  PathStyle,
  PlaqueType,
  RoadPath,
  SeasonPreset,
  TerrainBrushKind,
  TerrainStamp,
  TimeOfDayPreset,
  TreeItem,
  WallSegment,
} from '../types/act2';

export const KEY_ACT1_SAVE = 'yamenSaveV1';
export const KEY_ACT2_SAVE = 'yamenAct2';
export const KEY_GLADE_LEGACY = 'yamenGlade';
export const KEY_GLADE_V2 = 'yamenGladeV2';
export const KEY_INFINITE_COINS_FIX_V1 = 'yamenAct2InfiniteFixV1';
export const KEY_PENDING_COINS = 'yamenAct2PendingCoinsV1';
export const STATE_SYNC_EVENT = 'yamen-act2-state-sync';

export function isTestQueryMode(search?: string): boolean {
  const raw =
    search !== undefined
      ? search
      : typeof window !== 'undefined' && window.location
        ? window.location.search
        : '';
  if (!raw) return false;
  try {
    return new URLSearchParams(raw).get('test') === '1';
  } catch {
    return false;
  }
}

/**
 * One-time migration for legacy saves polluted with infiniteCoinsMode=true by an older default.
 * On first load when localStorage lacks `yamenAct2InfiniteFixV1=1`:
 * - Forces infiniteCoinsMode to false unless `?test=1` is present in the URL
 * - Writes `yamenAct2InfiniteFixV1=1` so subsequent manual toggles persist normally
 */
export function resolveMigratedInfiniteCoinsMode(
  storedInfiniteCoinsMode: boolean | undefined,
  options?: {
    storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
    search?: string;
  },
): { infiniteCoinsMode: boolean; didMigrateToNormal: boolean } {
  const testQuery = isTestQueryMode(options?.search);
  const store =
    options?.storage !== undefined
      ? options.storage
      : typeof localStorage !== 'undefined'
        ? localStorage
        : null;

  let alreadyFixed = false;
  try {
    alreadyFixed = store?.getItem(KEY_INFINITE_COINS_FIX_V1) === '1';
  } catch {
    alreadyFixed = false;
  }

  if (!alreadyFixed) {
    try {
      store?.setItem(KEY_INFINITE_COINS_FIX_V1, '1');
    } catch {
      // Ignore storage write errors
    }
    if (testQuery) {
      return { infiniteCoinsMode: true, didMigrateToNormal: false };
    }
    return {
      infiniteCoinsMode: false,
      didMigrateToNormal: storedInfiniteCoinsMode === true,
    };
  }

  if (testQuery) {
    return { infiniteCoinsMode: true, didMigrateToNormal: false };
  }
  return {
    infiniteCoinsMode: typeof storedInfiniteCoinsMode === 'boolean' ? storedInfiniteCoinsMode : false,
    didMigrateToNormal: false,
  };
}

/**
 * Exact replica of legacy index.html sig(o):
 * function sig(o){var t=JSON.stringify(o),h=0;for(var i=0;i<t.length;i++)h=(h*31+t.charCodeAt(i))>>>0;return h.toString(36)}
 */
export function computeLegacySig(payload: unknown): string {
  const t = JSON.stringify(payload);
  let h = 0;
  for (let i = 0; i < t.length; i++) {
    h = (Math.imul(h, 31) + t.charCodeAt(i)) >>> 0;
  }
  return h.toString(36);
}

export function getAct2SigTuple(s: CountySaveData): [number, number, number, number, number, number, string] {
  return [
    s.coins,
    s.wood,
    s.stone,
    s.food,
    s.pop,
    s.day,
    (s.grid || []).join(','),
  ];
}

export function verifyCountySig(s: CountySaveData | null): boolean {
  if (!s || !Array.isArray(s.grid) || s.grid.length !== 36) return false;
  if (typeof s._s !== 'string') return false;
  return s._s === computeLegacySig(getAct2SigTuple(s));
}

export function loadAct1Save(): Act1SaveData {
  try {
    const raw = localStorage.getItem(KEY_ACT1_SAVE);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Proficiency level 1..10 derived from Act 1 buildXp.
 * Cost multiplier capped at 50% max discount (per Plan Section 10 anti-collapse rule).
 */
export function getBuildProficiency(act1?: Act1SaveData): {
  buildXp: number;
  buildLv: number;
  costMultiplier: number;
  discountPercent: number;
  durabilityBonusPercent: number;
} {
  const sv = act1 ?? loadAct1Save();
  const buildXp = Math.max(0, Number(sv.buildXp || 0));
  const buildLv = Math.min(10, Math.max(1, Number(sv.buildLv || 1 + Math.floor(Math.sqrt(buildXp / 50)))));
  const rawMult = Math.pow(0.94, buildLv - 1);
  const costMultiplier = Math.max(0.5, Number(rawMult.toFixed(3)));
  const discountPercent = Math.round((1 - costMultiplier) * 100);
  const durabilityBonusPercent = (buildLv - 1) * 10;
  return { buildXp, buildLv, costMultiplier, discountPercent, durabilityBonusPercent };
}

export function createDefaultCountyState(): CountySaveData {
  const sv = loadAct1Save();
  const prof = getBuildProficiency(sv);
  const base: CountySaveData = {
    coins: typeof sv.act2Coins === 'number' && sv.act2Coins > 0 ? sv.act2Coins : 800,
    wood: 40,
    stone: 20,
    food: 100,
    pop: 20,
    morale: 50,
    day: 1,
    grid: Array(36).fill(null),
    introDone: false,
    townDone: false,
    buildXp: prof.buildXp,
    buildLv: prof.buildLv,
    yanranLine: Boolean(sv.yanranUnlocked),
    gladePopSynced: 0,
  };
  base._s = computeLegacySig(getAct2SigTuple(base));
  return base;
}

export function loadCountyState(): { state: CountySaveData; recoveredFromCorruption: boolean } {
  let parsed: CountySaveData | null = null;
  let hadRaw = false;
  try {
    const raw = localStorage.getItem(KEY_ACT2_SAVE);
    if (raw) {
      hadRaw = true;
      parsed = JSON.parse(raw) as CountySaveData;
    }
  } catch {
    parsed = null;
  }

  if (parsed && verifyCountySig(parsed)) {
    const sv = loadAct1Save();
    const prof = getBuildProficiency(sv);
    const hydrated: CountySaveData = {
      ...parsed,
      coins: Math.max(0, Number(parsed.coins || 0)),
      wood: Math.max(0, Number(parsed.wood || 0)),
      stone: Math.max(0, Number(parsed.stone || 0)),
      food: Math.max(0, Number(parsed.food || 0)),
      pop: Math.max(0, Number(parsed.pop || 0)),
      morale: Math.min(100, Math.max(0, Number(parsed.morale ?? 50))),
      day: Math.max(1, Number(parsed.day || 1)),
      buildXp: prof.buildXp,
      buildLv: prof.buildLv,
      yanranLine: Boolean(parsed.yanranLine || sv.yanranUnlocked),
      gladePopSynced: Math.max(0, Number(parsed.gladePopSynced || 0)),
    };
    return { state: hydrated, recoveredFromCorruption: false };
  }

  const fresh = createDefaultCountyState();
  saveCountyState(fresh);
  return { state: fresh, recoveredFromCorruption: hadRaw };
}

export function saveCountyState(state: CountySaveData): CountySaveData {
  const safeInt = (val: number, fallback = 0, min = 0): number =>
    Number.isFinite(val) ? Math.max(min, Math.round(val)) : fallback;
  const next: CountySaveData = {
    ...state,
    coins: safeInt(state.coins, 0, 0),
    wood: safeInt(state.wood, 0, 0),
    stone: safeInt(state.stone, 0, 0),
    food: safeInt(state.food, 0, 0),
    pop: safeInt(state.pop, 0, 0),
    morale: Math.min(100, safeInt(state.morale, 50, 0)),
    day: safeInt(state.day, 1, 1),
  };
  next._s = computeLegacySig(getAct2SigTuple(next));
  try {
    localStorage.setItem(KEY_ACT2_SAVE, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(STATE_SYNC_EVENT, { detail: next }));
  } catch {
    // Ignore storage quota errors cleanly
  }
  return next;
}

/**
 * Safely parses `yamenAct2PendingCoinsV1` raw string value.
 * Returns a positive finite integer, or 0 for empty, non-numeric, negative, zero, NaN, or Infinity values.
 */
export function parsePendingAct2Coins(raw: string | null | undefined): number {
  if (typeof raw !== 'string') return 0;
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(trimmed)) return 0;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  const credited = Math.floor(parsed);
  return credited > 0 ? credited : 0;
}

/**
 * Reads `yamenAct2PendingCoinsV1` on startup, adds any valid positive coin balance to `county.coins`,
 * persists the updated save, and removes `yamenAct2PendingCoinsV1` immediately to prevent double-crediting.
 * Invalid values (non-numeric, negative, zero, empty) are safely ignored without throwing.
 */
export function claimPendingAct2Coins(
  county: CountySaveData,
  options?: {
    storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
    persist?: boolean;
  },
): { state: CountySaveData; creditedCoins: number } {
  const store =
    options?.storage !== undefined
      ? options.storage
      : typeof localStorage !== 'undefined'
        ? localStorage
        : null;

  let raw: string | null = null;
  try {
    raw = store?.getItem(KEY_PENDING_COINS) ?? null;
  } catch {
    return { state: county, creditedCoins: 0 };
  }

  const creditedCoins = parsePendingAct2Coins(raw);
  if (creditedCoins <= 0) {
    return { state: county, creditedCoins: 0 };
  }

  const baseCoins = Number.isFinite(county.coins) ? Math.max(0, Math.round(county.coins)) : 0;
  const updated: CountySaveData = {
    ...county,
    coins: baseCoins + creditedCoins,
  };

  let persisted: CountySaveData;
  if (options?.persist !== false) {
    if (typeof localStorage !== 'undefined' && store === localStorage) {
      persisted = saveCountyState(updated);
    } else {
      const next: CountySaveData = {
        ...updated,
        _s: computeLegacySig(getAct2SigTuple(updated)),
      };
      try {
        store?.setItem(KEY_ACT2_SAVE, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors cleanly
      }
      persisted = next;
    }
  } else {
    persisted = {
      ...updated,
      _s: computeLegacySig(getAct2SigTuple(updated)),
    };
  }

  try {
    store?.removeItem(KEY_PENDING_COINS);
  } catch {
    // Ignore storage removal errors cleanly
  }

  return { state: persisted, creditedCoins };
}

export function getCountyRating(totalBuildings: number): {
  title: string;
  nextThreshold: number | null;
  nextTitle: string | null;
} {
  if (totalBuildings >= 18) return { title: '名城', nextThreshold: null, nextTitle: null };
  if (totalBuildings >= 12) return { title: '繁华大县', nextThreshold: 18, nextTitle: '名城' };
  if (totalBuildings >= 7) return { title: '县城', nextThreshold: 12, nextTitle: '繁华大县' };
  if (totalBuildings >= 3) return { title: '小镇', nextThreshold: 7, nextTitle: '县城' };
  return { title: '荒村', nextThreshold: 3, nextTitle: '小镇' };
}

export function countGridBuildings(state: CountySaveData): number {
  return (state.grid || []).filter(Boolean).length;
}

const VALID_CITY_WALL_MATS: CityWallMaterial[] = ['rammed_earth', 'brick', 'stone'];
const VALID_PATH_STYLES: PathStyle[] = ['flagstone', 'dirt'];
const VALID_PROP_KINDS: DecorPropKind[] = [
  'fence',
  'arch',
  'bridge',
  'lantern',
  'lion',
  'screen_wall',
  'flagpole',
  'festoon_gate',
  'well',
  'palace_meridian_gate',
  'palace_terrace_3tier',
  'palace_huabiao',
  'palace_corner_tower',
];
const VALID_TERRAIN_KINDS: TerrainBrushKind[] = ['raise', 'flatten', 'river'];
const VALID_TIMES: TimeOfDayPreset[] = ['dawn', 'day', 'sunset', 'night'];
const VALID_SEASONS: SeasonPreset[] = ['spring', 'summer', 'autumn', 'winter'];

const LEGACY_PROP_KIND_ALIASES: Record<string, DecorPropKind> = {
  stone_bridge: 'bridge',
  arch_bridge: 'bridge',
  wood_bridge: 'bridge',
  stone_arch_bridge: 'bridge',
};

const DEFAULT_PROP_COSTS: Record<DecorPropKind, number> = {
  fence: 8,
  arch: 42,
  bridge: 48,
  lantern: 12,
  lion: 26,
  screen_wall: 36,
  flagpole: 18,
  festoon_gate: 40,
  well: 22,
  palace_meridian_gate: 260,
  palace_terrace_3tier: 220,
  palace_huabiao: 56,
  palace_corner_tower: 180,
};

function normalizeDecorPropKind(raw: unknown): DecorPropKind | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (VALID_PROP_KINDS.includes(trimmed as DecorPropKind)) {
    return trimmed as DecorPropKind;
  }
  return LEGACY_PROP_KIND_ALIASES[trimmed] ?? null;
}

export function sanitizeDecorProps(rawList: unknown): DecorProp[] {
  if (!Array.isArray(rawList)) return [];
  const usedIds = new Set<string>();
  const out: DecorProp[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i] as (Partial<DecorProp> & { type?: unknown; rotY?: unknown }) | null;
    if (!item || typeof item !== 'object') continue;
    const kind = normalizeDecorPropKind(item.kind ?? item.type);
    if (!kind) continue;
    if (
      typeof item.x !== 'number' ||
      !Number.isFinite(item.x) ||
      typeof item.z !== 'number' ||
      !Number.isFinite(item.z)
    ) {
      continue;
    }
    let id = typeof item.id === 'string' && item.id.trim().length > 0
      ? item.id.trim()
      : `dp_legacy_${kind}_${i}`;
    while (usedIds.has(id)) {
      id = `${id}_${i}`;
    }
    usedIds.add(id);

    const rawRot =
      typeof item.rot === 'number' && Number.isFinite(item.rot)
        ? item.rot
        : typeof item.rotY === 'number' && Number.isFinite(item.rotY)
          ? item.rotY
          : 0;
    const rawCost =
      typeof item.cost === 'number' && Number.isFinite(item.cost) && item.cost >= 0
        ? Math.round(item.cost)
        : DEFAULT_PROP_COSTS[kind];

    out.push({
      id,
      kind,
      x: item.x,
      z: item.z,
      rot: rawRot,
      scale: clampEntityScale(item.scale, 1),
      elevation: clampEntityElevation(item.elevation, 0),
      cost: rawCost,
      ...(typeof item.ruined === 'boolean' ? { ruined: item.ruined } : {}),
    });
  }
  return out;
}

export function clampEntityScale(val: unknown, fallback = 1): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.round(Math.min(2.0, Math.max(0.5, n)) * 100) / 100;
}

export function clampEntityElevation(val: unknown, fallback = 0): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.round(Math.min(6.0, Math.max(-1.0, n)) * 100) / 100;
}

export interface ParsedGladeWorkspace {
  walls: WallSegment[];
  buildings: Record<string, BuildingMeta>;
  trees: TreeItem[];
  cityWalls: CityWallSegment[];
  cityTowers: CityTowerNode[];
  cityGates: CityGate[];
  paths: RoadPath[];
  props: DecorProp[];
  terrainStamps: TerrainStamp[];
  timeOfDay: TimeOfDayPreset;
  season: SeasonPreset;
  infiniteCoinsMode: boolean;
  preTestCoins?: number;
  cityTowerOverrides: Record<string, CityTowerOverride>;
  extraCityTowers: CityTowerNode[];
  migratedLegacyItems: GladeLegacyItem[];
  /** True if yamenGladeV2 or legacy yamenGlade already existed in localStorage */
  hasExistingSave: boolean;
  /** True when one-time yamenAct2InfiniteFixV1 migration just reset a legacy infiniteCoinsMode=true save */
  didMigrateInfiniteCoins?: boolean;
}

export function sanitizeCountyPayload(raw: unknown): CountySaveData | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<CountySaveData>;
  const grid = Array.isArray(candidate.grid) && candidate.grid.length === 36
    ? candidate.grid.map((cell) => (typeof cell === 'string' && cell.length > 0 ? cell : null))
    : Array(36).fill(null);
  const safeInt = (val: unknown, fallback = 0, min = 0): number =>
    typeof val === 'number' && Number.isFinite(val) ? Math.max(min, Math.round(val)) : fallback;
  const sv = loadAct1Save();
  const prof = getBuildProficiency(sv);
  const next: CountySaveData = {
    coins: safeInt(candidate.coins, 800, 0),
    wood: safeInt(candidate.wood, 40, 0),
    stone: safeInt(candidate.stone, 20, 0),
    food: safeInt(candidate.food, 100, 0),
    pop: safeInt(candidate.pop, 20, 0),
    morale: Math.min(100, safeInt(candidate.morale, 50, 0)),
    day: safeInt(candidate.day, 1, 1),
    grid,
    introDone: Boolean(candidate.introDone),
    townDone: Boolean(candidate.townDone),
    buildXp: safeInt(candidate.buildXp, prof.buildXp, 0),
    buildLv: Math.min(10, Math.max(1, safeInt(candidate.buildLv, prof.buildLv, 1))),
    yanranLine: Boolean(candidate.yanranLine || sv.yanranUnlocked),
    gladePopSynced: safeInt(candidate.gladePopSynced, 0, 0),
  };
  next._s = computeLegacySig(getAct2SigTuple(next));
  return next;
}

export function sanitizeGladeWorkspacePayload(raw: unknown): GladeWorkspaceSave | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = raw as Partial<GladeWorkspaceSave>;
  if (!Array.isArray(parsed.walls)) return null;

  const validWalls: WallSegment[] = parsed.walls.filter(
    (w): w is WallSegment =>
      Boolean(w) &&
      typeof w.id === 'string' &&
      typeof w.x1 === 'number' &&
      Number.isFinite(w.x1) &&
      typeof w.z1 === 'number' &&
      Number.isFinite(w.z1) &&
      typeof w.x2 === 'number' &&
      Number.isFinite(w.x2) &&
      typeof w.z2 === 'number' &&
      Number.isFinite(w.z2),
  );
  const validTrees: TreeItem[] = Array.isArray(parsed.trees)
    ? parsed.trees
        .filter(
          (t) =>
            t &&
            typeof t.x === 'number' &&
            typeof t.z === 'number' &&
            ['pine', 'willow', 'peach', 'ginkgo'].includes(t.species),
        )
        .map((t) => ({
          ...t,
          scale: clampEntityScale(t.scale, 1),
          rot: typeof t.rot === 'number' && Number.isFinite(t.rot) ? t.rot : 0,
          elevation: clampEntityElevation(t.elevation, 0),
        }))
    : [];
  const validCityWalls: CityWallSegment[] = Array.isArray(parsed.cityWalls)
    ? parsed.cityWalls
        .filter(
          (w) =>
            w &&
            typeof w.x1 === 'number' &&
            Number.isFinite(w.x1) &&
            typeof w.z1 === 'number' &&
            Number.isFinite(w.z1) &&
            typeof w.x2 === 'number' &&
            Number.isFinite(w.x2) &&
            typeof w.z2 === 'number' &&
            Number.isFinite(w.z2),
        )
        .map((w, idx) => ({
          ...w,
          id: typeof w.id === 'string' && w.id.trim().length > 0 ? w.id : `cw_legacy_${idx}`,
          mat: VALID_CITY_WALL_MATS.includes(w.mat) ? w.mat : 'brick',
          cost: typeof w.cost === 'number' && Number.isFinite(w.cost) ? w.cost : 0,
          scale: clampEntityScale(w.scale, 1),
          elevation: clampEntityElevation(w.elevation, 0),
        }))
    : [];
  const validCityTowers: CityTowerNode[] = Array.isArray(parsed.cityTowers)
    ? parsed.cityTowers
        .filter(
          (t) =>
            t &&
            typeof t.id === 'string' &&
            typeof t.x === 'number' &&
            typeof t.z === 'number' &&
            (t.kind === 'corner' || t.kind === 'bastion') &&
            VALID_CITY_WALL_MATS.includes(t.mat),
        )
        .map((t) => ({
          ...t,
          scale: clampEntityScale(t.scale, 1),
          elevation: clampEntityElevation(t.elevation, 0),
        }))
    : [];
  const validExtraCityTowers: CityTowerNode[] = Array.isArray(parsed.extraCityTowers)
    ? parsed.extraCityTowers
        .filter(
          (t) =>
            t &&
            typeof t.id === 'string' &&
            typeof t.x === 'number' &&
            typeof t.z === 'number' &&
            (t.kind === 'corner' || t.kind === 'bastion') &&
            VALID_CITY_WALL_MATS.includes(t.mat),
        )
        .map((t) => ({
          ...t,
          scale: clampEntityScale(t.scale, 1),
          elevation: clampEntityElevation(t.elevation, 0),
        }))
    : [];
  const validTowerOverrides: Record<string, CityTowerOverride> = {};
  if (parsed.cityTowerOverrides && typeof parsed.cityTowerOverrides === 'object') {
    for (const [k, ov] of Object.entries(parsed.cityTowerOverrides)) {
      if (!ov || typeof ov !== 'object') continue;
      validTowerOverrides[k] = {
        dx: typeof ov.dx === 'number' && Number.isFinite(ov.dx) ? ov.dx : 0,
        dz: typeof ov.dz === 'number' && Number.isFinite(ov.dz) ? ov.dz : 0,
        rot: typeof ov.rot === 'number' && Number.isFinite(ov.rot) ? ov.rot : 0,
        scale: clampEntityScale(ov.scale, 1),
        elevation: clampEntityElevation(ov.elevation, 0),
        hidden: Boolean(ov.hidden),
      };
    }
  }
  const wallIdSet = new Set(validCityWalls.map((w) => w.id));
  const validCityGates: CityGate[] = Array.isArray(parsed.cityGates)
    ? parsed.cityGates
        .filter(
          (g) =>
            g &&
            typeof g.id === 'string' &&
            typeof g.wallId === 'string' &&
            wallIdSet.has(g.wallId) &&
            typeof g.x === 'number' &&
            typeof g.z === 'number' &&
            typeof g.name === 'string' &&
            VALID_CITY_WALL_MATS.includes(g.mat),
        )
        .map((g) => ({
          ...g,
          scale: clampEntityScale(g.scale, 1),
          elevation: clampEntityElevation(g.elevation, 0),
          rotOffset: typeof g.rotOffset === 'number' && Number.isFinite(g.rotOffset) ? g.rotOffset : 0,
        }))
    : [];
  const validPaths: RoadPath[] = Array.isArray(parsed.paths)
    ? parsed.paths
        .filter(
          (p) =>
            p &&
            typeof p.id === 'string' &&
            VALID_PATH_STYLES.includes(p.style) &&
            Array.isArray(p.points) &&
            p.points.length >= 2,
        )
        .map((p) => ({
          ...p,
          elevation: clampEntityElevation(p.elevation, 0),
          rot: typeof p.rot === 'number' && Number.isFinite(p.rot) ? p.rot : 0,
          scale: clampEntityScale(p.scale, 1),
          scaleX:
            typeof p.scaleX === 'number' && Number.isFinite(p.scaleX)
              ? Math.max(0.5, Math.min(2.5, p.scaleX))
              : undefined,
          scaleZ:
            typeof p.scaleZ === 'number' && Number.isFinite(p.scaleZ)
              ? Math.max(0.5, Math.min(2.5, p.scaleZ))
              : undefined,
        }))
    : [];
  const validProps: DecorProp[] = sanitizeDecorProps(parsed.props);
  const validStamps: TerrainStamp[] = Array.isArray(parsed.terrainStamps)
    ? parsed.terrainStamps
        .filter(
          (s) =>
            s &&
            typeof s.x === 'number' &&
            typeof s.z === 'number' &&
            typeof s.radius === 'number' &&
            VALID_TERRAIN_KINDS.includes(s.kind),
        )
        .map((s) => ({
          ...s,
          rot: typeof s.rot === 'number' && Number.isFinite(s.rot) ? s.rot : undefined,
          scale:
            typeof s.scale === 'number' && Number.isFinite(s.scale)
              ? clampEntityScale(s.scale, 1)
              : undefined,
          scaleX:
            typeof s.scaleX === 'number' && Number.isFinite(s.scaleX)
              ? Math.max(0.4, Math.min(2.5, s.scaleX))
              : undefined,
          scaleZ:
            typeof s.scaleZ === 'number' && Number.isFinite(s.scaleZ)
              ? Math.max(0.4, Math.min(2.5, s.scaleZ))
              : undefined,
        }))
    : [];
  const sanitizedBuildings: Record<string, BuildingMeta> = {};
  if (parsed.buildings && typeof parsed.buildings === 'object') {
    for (const [rid, meta] of Object.entries(parsed.buildings)) {
      if (!meta || typeof meta !== 'object') continue;
      sanitizedBuildings[rid] = {
        ...meta,
        rot: typeof meta.rot === 'number' && Number.isFinite(meta.rot) ? meta.rot : 0,
        scale: clampEntityScale(meta.scale, 1),
        elevation: clampEntityElevation(meta.elevation, 0),
      };
    }
  }

  return {
    version: 2,
    walls: validWalls,
    buildings: sanitizedBuildings,
    trees: validTrees,
    cityWalls: validCityWalls,
    cityTowers: validCityTowers,
    cityGates: validCityGates,
    paths: validPaths,
    props: validProps,
    terrainStamps: validStamps,
    timeOfDay: parsed.timeOfDay && VALID_TIMES.includes(parsed.timeOfDay) ? parsed.timeOfDay : 'day',
    season: parsed.season && VALID_SEASONS.includes(parsed.season) ? parsed.season : 'spring',
    infiniteCoinsMode:
      typeof parsed.infiniteCoinsMode === 'boolean' ? parsed.infiniteCoinsMode : false,
    preTestCoins:
      typeof parsed.preTestCoins === 'number' && Number.isFinite(parsed.preTestCoins)
        ? Math.max(0, Math.round(parsed.preTestCoins))
        : undefined,
    cityTowerOverrides:
      Object.keys(validTowerOverrides).length > 0 ? validTowerOverrides : undefined,
    extraCityTowers: validExtraCityTowers.length > 0 ? validExtraCityTowers : undefined,
  };
}

export function loadGladeWorkspace(): ParsedGladeWorkspace {
  try {
    const rawV2 = localStorage.getItem(KEY_GLADE_V2);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as GladeWorkspaceSave;
      if (parsed && parsed.version === 2 && Array.isArray(parsed.walls)) {
        const validTrees: TreeItem[] = Array.isArray(parsed.trees)
          ? parsed.trees
              .filter(
                (t) =>
                  t &&
                  typeof t.x === 'number' &&
                  typeof t.z === 'number' &&
                  ['pine', 'willow', 'peach', 'ginkgo'].includes(t.species),
              )
              .map((t) => ({
                ...t,
                scale: clampEntityScale(t.scale, 1),
                rot: typeof t.rot === 'number' && Number.isFinite(t.rot) ? t.rot : 0,
                elevation: clampEntityElevation(t.elevation, 0),
              }))
          : [];
        const validCityWalls: CityWallSegment[] = Array.isArray(parsed.cityWalls)
          ? parsed.cityWalls
              .filter(
                (w) =>
                  w &&
                  typeof w.x1 === 'number' &&
                  Number.isFinite(w.x1) &&
                  typeof w.z1 === 'number' &&
                  Number.isFinite(w.z1) &&
                  typeof w.x2 === 'number' &&
                  Number.isFinite(w.x2) &&
                  typeof w.z2 === 'number' &&
                  Number.isFinite(w.z2),
              )
              .map((w, idx) => ({
                ...w,
                id: typeof w.id === 'string' && w.id.trim().length > 0 ? w.id : `cw_legacy_${idx}`,
                mat: VALID_CITY_WALL_MATS.includes(w.mat) ? w.mat : 'brick',
                cost: typeof w.cost === 'number' && Number.isFinite(w.cost) ? w.cost : 0,
                scale: clampEntityScale(w.scale, 1),
                elevation: clampEntityElevation(w.elevation, 0),
              }))
          : [];
        const validCityTowers: CityTowerNode[] = Array.isArray(parsed.cityTowers)
          ? parsed.cityTowers
              .filter(
                (t) =>
                  t &&
                  typeof t.id === 'string' &&
                  typeof t.x === 'number' &&
                  typeof t.z === 'number' &&
                  (t.kind === 'corner' || t.kind === 'bastion') &&
                  VALID_CITY_WALL_MATS.includes(t.mat),
              )
              .map((t) => ({
                ...t,
                scale: clampEntityScale(t.scale, 1),
                elevation: clampEntityElevation(t.elevation, 0),
              }))
          : [];
        const validExtraCityTowers: CityTowerNode[] = Array.isArray(parsed.extraCityTowers)
          ? parsed.extraCityTowers
              .filter(
                (t) =>
                  t &&
                  typeof t.id === 'string' &&
                  typeof t.x === 'number' &&
                  typeof t.z === 'number' &&
                  (t.kind === 'corner' || t.kind === 'bastion') &&
                  VALID_CITY_WALL_MATS.includes(t.mat),
              )
              .map((t) => ({
                ...t,
                scale: clampEntityScale(t.scale, 1),
                elevation: clampEntityElevation(t.elevation, 0),
              }))
          : [];
        const validTowerOverrides: Record<string, CityTowerOverride> = {};
        if (parsed.cityTowerOverrides && typeof parsed.cityTowerOverrides === 'object') {
          for (const [k, ov] of Object.entries(parsed.cityTowerOverrides)) {
            if (!ov || typeof ov !== 'object') continue;
            validTowerOverrides[k] = {
              dx: typeof ov.dx === 'number' && Number.isFinite(ov.dx) ? ov.dx : 0,
              dz: typeof ov.dz === 'number' && Number.isFinite(ov.dz) ? ov.dz : 0,
              rot: typeof ov.rot === 'number' && Number.isFinite(ov.rot) ? ov.rot : 0,
              scale: clampEntityScale(ov.scale, 1),
              elevation: clampEntityElevation(ov.elevation, 0),
              hidden: Boolean(ov.hidden),
            };
          }
        }
        const wallIdSet = new Set(validCityWalls.map((w) => w.id));
        const validCityGates: CityGate[] = Array.isArray(parsed.cityGates)
          ? parsed.cityGates
              .filter(
                (g) =>
                  g &&
                  typeof g.id === 'string' &&
                  typeof g.wallId === 'string' &&
                  wallIdSet.has(g.wallId) &&
                  typeof g.x === 'number' &&
                  typeof g.z === 'number' &&
                  typeof g.name === 'string' &&
                  VALID_CITY_WALL_MATS.includes(g.mat),
              )
              .map((g) => ({
                ...g,
                scale: clampEntityScale(g.scale, 1),
                elevation: clampEntityElevation(g.elevation, 0),
                rotOffset: typeof g.rotOffset === 'number' && Number.isFinite(g.rotOffset) ? g.rotOffset : 0,
              }))
          : [];
        const validPaths: RoadPath[] = Array.isArray(parsed.paths)
          ? parsed.paths
              .filter(
                (p) =>
                  p &&
                  typeof p.id === 'string' &&
                  VALID_PATH_STYLES.includes(p.style) &&
                  Array.isArray(p.points) &&
                  p.points.length >= 2,
              )
              .map((p) => ({
                ...p,
                rot: typeof p.rot === 'number' && Number.isFinite(p.rot) ? p.rot : 0,
                scale: clampEntityScale(p.scale, 1),
                scaleX:
                  typeof p.scaleX === 'number' && Number.isFinite(p.scaleX)
                    ? Math.max(0.4, Math.min(2.5, Math.round(p.scaleX * 100) / 100))
                    : 1,
                scaleZ:
                  typeof p.scaleZ === 'number' && Number.isFinite(p.scaleZ)
                    ? Math.max(0.4, Math.min(2.5, Math.round(p.scaleZ * 100) / 100))
                    : 1,
                elevation: clampEntityElevation(p.elevation, 0),
              }))
          : [];
        const validProps: DecorProp[] = sanitizeDecorProps(parsed.props);
        const validStamps: TerrainStamp[] = Array.isArray(parsed.terrainStamps)
          ? parsed.terrainStamps
              .filter(
                (s) =>
                  s &&
                  typeof s.x === 'number' &&
                  typeof s.z === 'number' &&
                  typeof s.radius === 'number' &&
                  VALID_TERRAIN_KINDS.includes(s.kind),
              )
              .map((s, idx) => ({
                ...s,
                id: typeof s.id === 'string' && s.id.length > 0 ? s.id : `ts_load_${idx}`,
                rot: typeof s.rot === 'number' && Number.isFinite(s.rot) ? s.rot : 0,
                scale: clampEntityScale(s.scale, 1),
                scaleX:
                  typeof s.scaleX === 'number' && Number.isFinite(s.scaleX)
                    ? Math.max(0.4, Math.min(2.5, Math.round(s.scaleX * 100) / 100))
                    : 1,
                scaleZ:
                  typeof s.scaleZ === 'number' && Number.isFinite(s.scaleZ)
                    ? Math.max(0.4, Math.min(2.5, Math.round(s.scaleZ * 100) / 100))
                    : 1,
              }))
          : [];

        const sanitizedBuildings: Record<string, BuildingMeta> = {};
        if (parsed.buildings && typeof parsed.buildings === 'object') {
          for (const [rid, meta] of Object.entries(parsed.buildings)) {
            if (!meta || typeof meta !== 'object') continue;
            sanitizedBuildings[rid] = {
              ...meta,
              rot: typeof meta.rot === 'number' && Number.isFinite(meta.rot) ? meta.rot : 0,
              scale: clampEntityScale(meta.scale, 1),
              elevation: clampEntityElevation(meta.elevation, 0),
            };
          }
        }

        const mig = resolveMigratedInfiniteCoinsMode(parsed.infiniteCoinsMode);
        if (mig.didMigrateToNormal) {
          try {
            localStorage.setItem(
              KEY_GLADE_V2,
              JSON.stringify({ ...parsed, infiniteCoinsMode: false }),
            );
          } catch {
            // Ignore storage quota errors
          }
        }

        return {
          walls: parsed.walls,
          buildings: sanitizedBuildings,
          trees: validTrees,
          cityWalls: validCityWalls,
          cityTowers: validCityTowers,
          cityGates: validCityGates,
          paths: validPaths,
          props: validProps,
          terrainStamps: validStamps,
          timeOfDay: parsed.timeOfDay && VALID_TIMES.includes(parsed.timeOfDay) ? parsed.timeOfDay : 'day',
          season: parsed.season && VALID_SEASONS.includes(parsed.season) ? parsed.season : 'spring',
          infiniteCoinsMode: mig.infiniteCoinsMode,
          preTestCoins:
            typeof parsed.preTestCoins === 'number' && Number.isFinite(parsed.preTestCoins)
              ? Math.max(0, Math.round(parsed.preTestCoins))
              : undefined,
          cityTowerOverrides: validTowerOverrides,
          extraCityTowers: validExtraCityTowers,
          migratedLegacyItems: [],
          hasExistingSave: true,
          didMigrateInfiniteCoins: mig.didMigrateToNormal,
        };
      }
    }
  } catch {
    // Fallback to legacy
  }

  // Backward compatibility with legacy yamenGlade array [{x1,z1,x2,z2,mat,sign,floors}]
  try {
    const rawLegacy = localStorage.getItem(KEY_GLADE_LEGACY);
    if (rawLegacy) {
      const arr = JSON.parse(rawLegacy);
      if (Array.isArray(arr) && arr.length > 0) {
        const valid: GladeLegacyItem[] = arr
          .filter(
            (item) =>
              item &&
              typeof item.x1 === 'number' &&
              typeof item.z1 === 'number' &&
              typeof item.x2 === 'number' &&
              typeof item.z2 === 'number',
          )
          .map((item) => ({
            x1: item.x1,
            z1: item.z1,
            x2: item.x2,
            z2: item.z2,
            mat: (['brick', 'wood', 'modern'].includes(item.mat) ? item.mat : 'brick') as BuildingMaterial,
            sign: (['民房', '茶馆', '医馆', '学堂', '衙门'].includes(item.sign)
              ? item.sign
              : '民房') as PlaqueType,
            floors: Math.min(3, Math.max(1, Number(item.floors || 1))),
          }));
        const legacyMig = resolveMigratedInfiniteCoinsMode(false);
        return {
          walls: [],
          buildings: {},
          trees: [],
          cityWalls: [],
          cityTowers: [],
          cityGates: [],
          paths: [],
          props: [],
          terrainStamps: [],
          timeOfDay: 'day',
          season: 'spring',
          infiniteCoinsMode: legacyMig.infiniteCoinsMode,
          preTestCoins: undefined,
          cityTowerOverrides: {},
          extraCityTowers: [],
          migratedLegacyItems: valid,
          hasExistingSave: true,
          didMigrateInfiniteCoins: false,
        };
      }
    }
  } catch {
    // Ignore parse error
  }

  const freshMig = resolveMigratedInfiniteCoinsMode(false);
  return {
    walls: [],
    buildings: {},
    trees: [],
    cityWalls: [],
    cityTowers: [],
    cityGates: [],
    paths: [],
    props: [],
    terrainStamps: [],
    timeOfDay: 'day',
    season: 'spring',
    infiniteCoinsMode: freshMig.infiniteCoinsMode,
    preTestCoins: undefined,
    cityTowerOverrides: {},
    extraCityTowers: [],
    migratedLegacyItems: [],
    hasExistingSave: false,
    didMigrateInfiniteCoins: false,
  };
}

export function saveGladeWorkspace(
  walls: WallSegment[],
  buildings: Record<string, BuildingMeta>,
  legacyMirror: GladeLegacyItem[],
  trees: TreeItem[] = [],
  cityWalls: CityWallSegment[] = [],
  cityTowers: CityTowerNode[] = [],
  cityGates: CityGate[] = [],
  paths: RoadPath[] = [],
  props: DecorProp[] = [],
  terrainStamps: TerrainStamp[] = [],
  timeOfDay: TimeOfDayPreset = 'day',
  season: SeasonPreset = 'spring',
  infiniteCoinsMode = false,
  preTestCoins?: number,
  cityTowerOverrides?: Record<string, CityTowerOverride>,
  extraCityTowers?: CityTowerNode[],
): void {
  const payload: GladeWorkspaceSave = {
    version: 2,
    walls,
    buildings,
    trees,
    cityWalls,
    cityTowers,
    cityGates,
    paths,
    props,
    terrainStamps,
    timeOfDay,
    season,
    infiniteCoinsMode,
    preTestCoins:
      typeof preTestCoins === 'number' && Number.isFinite(preTestCoins)
        ? Math.max(0, Math.round(preTestCoins))
        : undefined,
    cityTowerOverrides:
      cityTowerOverrides && Object.keys(cityTowerOverrides).length > 0
        ? cityTowerOverrides
        : undefined,
    extraCityTowers:
      extraCityTowers && extraCityTowers.length > 0 ? extraCityTowers : undefined,
  };
  try {
    localStorage.setItem(KEY_GLADE_V2, JSON.stringify(payload));
    localStorage.setItem(KEY_GLADE_LEGACY, JSON.stringify(legacyMirror));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function resetAllAct2Data(): CountySaveData {
  try {
    localStorage.removeItem(KEY_ACT2_SAVE);
    localStorage.removeItem(KEY_GLADE_V2);
    localStorage.removeItem(KEY_GLADE_LEGACY);
  } catch {
    // ignore
  }
  const fresh = createDefaultCountyState();
  saveCountyState(fresh);
  return fresh;
}
