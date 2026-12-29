import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Axe,
  Box,
  Castle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CloudOff,
  Compass,
  Crown,
  DoorOpen,
  Download,
  Eraser,
  Fence,
  Flower2,
  Hammer,
  HardDrive,
  Info,
  Lamp,
  Landmark,
  Layers,
  Map as MapIcon,
  Maximize2,
  Moon,
  Mountain,
  MousePointerClick,
  Move,
  Paintbrush,
  Palette,
  PenTool,
  Redo2,
  RotateCcw,
  Route,
  Save,
  ScrollText,
  Snowflake,
  SquareDashed,
  Sun,
  Sunrise,
  Sunset,
  TreePine,
  Undo2,
  Upload,
  Volume1,
  Volume2,
  VolumeX,
  Waves,
  Waypoints,
  Wind,
} from 'lucide-react';
import { getAct2BgmController, type BgmSnapshot } from './utils/bgm';
import {
  UI_LAYOUT_RESET_EVENT,
  UI_PANEL_MOVED_EVENT,
  useDraggablePanel,
  type PanelOffset,
  type UiLayoutStorageData,
  type UiPanelId,
} from './utils/draggablePanel';
import {
  ALL_UI_PANEL_IDS,
  readUiVisibility,
  resetAllPanelLayoutsWithSnapshot,
  restoreAllPanelLayouts,
  summonSinglePanel,
  writeUiVisibility,
  type UiVisibilityStorageData,
} from './utils/uiLayoutRegistry';
import { MasterUiMenu, type UndoResetToastState } from './components/MasterUiMenu';
import {
  computeBestAvoidOffset,
  computeOverlapRatio,
  type AvoidSlotId,
  type ScreenRect,
} from './utils/autoAvoid';
import { DragGripHandle, PanelEdgeHotzones } from './components/DraggableEdgeChrome';
import {
  detectBrowserQualityTier,
  QUALITY_PRESETS,
  readSavedQualityTier,
  writeSavedQualityTier,
  type QualityTier,
} from './utils/qualityPreset';
import type {
  AppMode,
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
  DialogueLine,
  DockTab,
  DrawTool,
  PathStyle,
  PlaqueType,
  Point2D,
  RoadPath,
  RoofPaintStyle,
  RoofType,
  SeasonPreset,
  SelectedEntity,
  TerrainBrushConfig,
  TerrainStamp,
  TimeOfDayPreset,
  ToastMessage,
  TreeBrushConfig,
  TreeItem,
  TreeSpecies,
  ViewportLayoutMode,
  WallPaintStyle,
  WallSegment,
} from './types/act2';
import {
  claimPendingAct2Coins,
  clampEntityElevation,
  clampEntityScale,
  countGridBuildings,
  getBuildProficiency,
  getCountyRating,
  isTestQueryMode,
  loadCountyState,
  loadGladeWorkspace,
  resolveMigratedInfiniteCoinsMode,
  saveCountyState,
  saveGladeWorkspace,
} from './engine/saveBridge';
import {
  getAct2SaveStore,
  type Act2UnifiedSaveEnvelope,
  type SaveStatusSnapshot,
} from './engine/saveSyncStore';
import {
  buildDemoCourtyardWalls,
  clampWorld,
  constrainBoxFootprint,
  createBoxWalls,
  extractClosedRooms,
  insertWallsWithPlanarSplit,
  migrateLegacyGladeItems,
  MIN_BOX_DEPTH,
  MIN_BOX_WIDTH,
} from './engine/Act2Step2';
import {
  buildRenderModels,
  computeRepairStageCost,
  computeRoomBaseCost,
  inferRoomMaterial,
  MATERIAL_CONFIGS,
  MAX_FLOORS,
  MIN_FLOORS,
  PLAQUE_CONFIGS,
  ROOF_LABELS,
  sumGladePopulation,
  syncGladePopulationIntoCounty,
  toLegacyGladeMirror,
} from './engine/Act2Step1';
import { buildRuinedYamenCompound, YAMEN_STARTER_CREEK_STAMPS } from './engine/Act2YamenStarter';
import {
  computeGreeningStats,
  computeTreeCost,
  computeTreeRefund,
  eraseTreesInRadius,
  nextTreeId,
  plantAvenueTrees,
  plantBrushTrees,
  plantSingleTree,
  TREE_SPECIES_CONFIGS,
  TREE_SPECIES_LIST,
} from './engine/Act2Trees';
import {
  checkCityWallCollision,
  CITY_WALL_MAT_LIST,
  CITY_WALL_SPECS,
  cityWallLength,
  computeCityGateCost,
  computeCityGateRefund,
  computeCityTowers,
  computeCityWallRefund,
  computeCityWallStats,
  computeCityWallUnitCost,
  createPolylineCityWallSegments,
  createRectCityWallSegments,
  DEFAULT_GATE_WIDTH,
  type GateSnapCandidate,
  isBuildingWallBlockedByCityWalls,
  nextCityGateId,
  nextCityWallId,
  pickNextGateName,
} from './engine/Act2CityWalls';
import {
  cloneRoomWalls,
  computeDecorRefund,
  computePathCost,
  computePropCost,
  findNearestPropOrPath,
  getRoadPathCentroid,
  getTerrainStampRadii,
  nextDecorPropId,
  nextRoadPathId,
  nextTerrainStampId,
  PATH_SPECS,
  PROP_SPECS,
  ROOF_PAINT_LIST,
  ROOF_PAINT_PALETTE,
  rotateRoadPathToRad,
  rotateTerrainStampToRad,
  scaleRoadPath,
  scaleTerrainStamp,
  setTerrainStampStrengthFromElevation,
  translateRoadPath,
  translateRoomWalls,
  translateTerrainStamp,
  WALL_PAINT_LIST,
  WALL_PAINT_PALETTE,
} from './engine/Act2DioramaData';
import { BlueprintCanvas2D } from './components/BlueprintCanvas2D';
import { Viewport3D, type Viewport3DHandle } from './components/Viewport3D';
import { BuildingInspectorCard } from './components/BuildingInspectorCard';
import { CityGateInspectorCard } from './components/CityGateInspectorCard';
import {
  DraggableFloatingShell,
  EntityTransformPanel,
  type EntityTransformValues,
} from './components/EntityTransformPanel';
import { HorizontalMaterialStrip } from './components/HorizontalMaterialStrip';
import {
  readToolRailCollapsed,
  resolveToolRailModeMeta,
  TOOL_RAIL_NARROW_QUERY,
  writeToolRailCollapsed,
} from './utils/toolRailPrefs';
import { GovernmentDrawer } from './components/GovernmentDrawer';
import { BlueprintModal } from './components/BlueprintModal';
import { Act2DialogueModal } from './components/Act2DialogueModal';
import {
  compileBlueprintToWorkspace,
  evaluateBlueprintAccess,
  FORBIDDEN_CITY_BLUEPRINT,
  loadBlueprintProgress,
  saveBlueprintProgress,
  type BlueprintProgress,
} from './data/blueprints/forbiddenCity';
import { LegacyGameFrame } from './components/LegacyGameFrame';
import {
  GestureTutorialOverlay,
  PreActionHintBubble,
  type TutorialPhase,
} from './components/GestureTutorialOverlay';
import {
  createDefaultTutorialState,
  getFirstIncompleteStep,
  getNextPendingStep,
  isTutorialAllCompleted,
  loadTutorialState,
  markTutorialHintSeen,
  markTutorialStepCompleted,
  markTutorialStepSkipped,
  saveTutorialState,
  shouldShowPreActionHint,
  TUTORIAL_STEP_ORDER,
  type TutorialPersistState,
  type TutorialStepId,
} from './engine/Act2TutorialState';

interface HistorySnapshot {
  walls: WallSegment[];
  buildings: Record<string, BuildingMeta>;
  trees: TreeItem[];
  cityWalls: CityWallSegment[];
  cityGates: CityGate[];
  cityTowerOverrides: Record<string, CityTowerOverride>;
  extraCityTowers: CityTowerNode[];
  paths: RoadPath[];
  props: DecorProp[];
  terrainStamps: TerrainStamp[];
  coins: number;
}

interface MoveHistoryEntry {
  id: number;
  label: string;
  prevRoomId: string;
  nextRoomId: string;
  dx: number;
  dz: number;
  beforeArea: number;
}

const INTRO_DIALOGUE: DialogueLine[] = [
  {
    speakerKey: 'xianling',
    speakerName: '本县县令',
    text: '善哉！衙门一战守住了城池与家底，如今本官委你全权督造县城。百废待兴，你在沙盘起屋筑城之前，欲先从何处着手？',
    choices: [
      { label: '先稳粮仓', sublabel: '+20 粮食', value: 'food' },
      { label: '先聚人烟', sublabel: '+10 木材 · +80 金币', value: 'build' },
    ],
  },
];

const TOWN_UPGRADE_DIALOGUE: DialogueLine[] = [
  {
    speakerKey: 'xianling',
    speakerName: '本县县令',
    text: '好个营造奇才！三栋新屋拔地而起，巷陌已有炊烟气象。昔日荒村正式晋升「小镇」，官府特赏银一百五十两，民心大振！',
  },
  {
    speakerKey: 'qibao',
    speakerName: '我（小吏）',
    text: '多谢大人嘉奖！下官定继续绘墙加层、悬匾安民，早日将此地筑成繁华名城！',
  },
];

const TIME_OPTIONS: Array<{ id: TimeOfDayPreset; label: string; icon: typeof Sun }> = [
  { id: 'dawn', label: '清晨', icon: Sunrise },
  { id: 'day', label: '晴昼', icon: Sun },
  { id: 'sunset', label: '暮霞', icon: Sunset },
  { id: 'night', label: '灯夕', icon: Moon },
];

const SEASON_OPTIONS: Array<{ id: SeasonPreset; label: string; icon: typeof Flower2 }> = [
  { id: 'spring', label: '春华', icon: Flower2 },
  { id: 'summer', label: '夏荫', icon: Sun },
  { id: 'autumn', label: '秋枫', icon: Wind },
  { id: 'winter', label: '冬雪', icon: Snowflake },
];

export default function App() {
  const [mode, setMode] = useState<AppMode>('workbench');
  // Touch-first Tiny Glade default: Fullscreen 3D Diorama primary view (2D blueprint as survey mode)
  const [layoutMode, setLayoutMode] = useState<ViewportLayoutMode>('3d_full');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [atmosphereOpen, setAtmosphereOpen] = useState(false);
  const [savePopoverOpen, setSavePopoverOpen] = useState(false);
  const saveQuickImportRef = useRef<HTMLInputElement | null>(null);
  const [dioramaVignette, setDioramaVignette] = useState(true);
  const [qualityTier, setQualityTier] = useState<QualityTier>(
    () => readSavedQualityTier() ?? detectBrowserQualityTier(false),
  );
  const [isSoftwareWebGL, setIsSoftwareWebGL] = useState(false);

  const [county, setCounty] = useState<CountySaveData>(() => loadCountyState().state);
  const [walls, setWalls] = useState<WallSegment[]>([]);
  const [buildings, setBuildings] = useState<Record<string, BuildingMeta>>({});
  const [trees, setTrees] = useState<TreeItem[]>([]);
  const [cityWalls, setCityWalls] = useState<CityWallSegment[]>([]);
  const [cityGates, setCityGates] = useState<CityGate[]>([]);
  const [paths, setPaths] = useState<RoadPath[]>([]);
  const [props, setProps] = useState<DecorProp[]>([]);
  const [terrainStamps, setTerrainStamps] = useState<TerrainStamp[]>([]);
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDayPreset>('day');
  const [season, setSeason] = useState<SeasonPreset>('spring');
  // Default OFF (normal economy); only enabled via manual Test Mode toggle or ?test=1 query param
  const [infiniteCoinsMode, setInfiniteCoinsMode] = useState<boolean>(() => isTestQueryMode());
  const [preTestCoins, setPreTestCoins] = useState<number>(() => loadCountyState().state.coins);
  const infiniteFixMigratedThisBootRef = useRef(false);
  const userToggledInfiniteThisSessionRef = useRef(false);
  const pendingCoinsCreditedThisBootRef = useRef(0);

  // Full Undo + Redo Stacks + Dedicated Independent Building-Move Undo Stack
  const [history, setHistory] = useState<HistorySnapshot[]>([]);
  const [future, setFuture] = useState<HistorySnapshot[]>([]);
  const [moveHistory, setMoveHistory] = useState<MoveHistoryEntry[]>([]);
  const moveEntryIdRef = useRef(1);

  // Cozy Bottom Dock State
  const [dockTab, setDockTab] = useState<DockTab>('house');
  const [tool, setTool] = useState<DrawTool>('box');
  // Collapsible Left Tool Layer Rail (desktop defaults expanded, narrow <640px defaults collapsed; persisted separately per bucket)
  const [isNarrowToolViewport, setIsNarrowToolViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(TOOL_RAIL_NARROW_QUERY).matches
      : false,
  );
  const [toolRailCollapsed, setToolRailCollapsed] = useState<boolean>(() =>
    readToolRailCollapsed(
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia(TOOL_RAIL_NARROW_QUERY).matches
        : false,
    ),
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(TOOL_RAIL_NARROW_QUERY);
    const syncViewportBucket = (matches: boolean) => {
      setIsNarrowToolViewport(matches);
      setToolRailCollapsed(readToolRailCollapsed(matches));
    };
    const onChange = (e: MediaQueryListEvent) => syncViewportBucket(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const toggleToolRailCollapsed = useCallback(() => {
    setToolRailCollapsed((prev) => {
      const next = !prev;
      writeToolRailCollapsed(isNarrowToolViewport, next);
      return next;
    });
  }, [isNarrowToolViewport]);
  const [material, setMaterial] = useState<BuildingMaterial>('brick');
  const [cityWallMaterial, setCityWallMaterial] = useState<CityWallMaterial>('brick');
  const [wallPaint, setWallPaint] = useState<WallPaintStyle>('white_plaster');
  const [roofPaint, setRoofPaint] = useState<RoofPaintStyle>('dark_tile');
  const [brushConfig, setBrushConfig] = useState<TreeBrushConfig>({
    species: 'peach',
    radius: 10,
    density: 3,
    avenueSpacing: 6,
  });
  const [terrainBrush, setTerrainBrush] = useState<TerrainBrushConfig>({
    radius: 9,
    strength: 0.45,
  });

  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [selectedGateId, setSelectedGateId] = useState<string | null>(null);
  const [selectedEntity, setSelectedEntity] = useState<SelectedEntity | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'primary' | 'transform'>('primary');
  const selectionBaselineRef = useRef<{ entity: SelectedEntity; snapshot: HistorySnapshot } | null>(
    null,
  );
  const [hasSelectionEdits, setHasSelectionEdits] = useState(false);
  const lastBuildToolRef = useRef<DrawTool>('box');
  const [cityTowerOverrides, setCityTowerOverrides] = useState<Record<string, CityTowerOverride>>(
    {},
  );
  const [extraCityTowers, setExtraCityTowers] = useState<CityTowerNode[]>([]);
  // Pre-placement scale presets (remembered per prop kind and per tree species, 0.5x–2.0x)
  const [propPresetScales, setPropPresetScales] = useState<Record<DecorPropKind, number>>({
    fence: 1,
    arch: 1,
    bridge: 1,
    lantern: 1,
    lion: 1,
    screen_wall: 1,
    flagpole: 1,
    festoon_gate: 1,
    well: 1,
    palace_meridian_gate: 1,
    palace_terrace_3tier: 1,
    palace_huabiao: 1,
    palace_corner_tower: 1,
  });
  const [blueprintModalOpen, setBlueprintModalOpen] = useState(false);
  const [blueprintProgress, setBlueprintProgress] = useState<BlueprintProgress>(() =>
    loadBlueprintProgress(),
  );
  const [isApplyingBlueprint, setIsApplyingBlueprint] = useState(false);
  const isApplyingBlueprintRef = useRef(false);
  const blueprintLockTimerRef = useRef<number | null>(null);
  const [treePresetScales, setTreePresetScales] = useState<Record<TreeSpecies, number>>({
    pine: 1,
    willow: 1,
    peach: 1,
    ginkgo: 1,
  });
  const [movingGateId, setMovingGateId] = useState<string | null>(null);
  const [syncToken, setSyncToken] = useState(0);

  const [activeDialogue, setActiveDialogue] = useState<{
    kind: 'intro' | 'town';
    lines: DialogueLine[];
  } | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [confirmResetYamen, setConfirmResetYamen] = useState(false);

  const viewportRef = useRef<Viewport3DHandle>(null);
  const toastIdRef = useRef(1);
  const toastQueueRef = useRef<ToastMessage[]>([]);
  const activeToastRef = useRef<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const lastBrushToastAtRef = useRef(0);

  // Act 2 Shared BGM (reuses ../bgm.mp3, preload=none, fade-in 0.45, shared mute key yamen_bgm_muted)
  const [bgmSnap, setBgmSnap] = useState<BgmSnapshot>(() => getAct2BgmController().getSnapshot());
  useEffect(() => {
    const ctrl = getAct2BgmController();
    const unsub = ctrl.subscribe(setBgmSnap);
    ctrl.init();
    return () => {
      unsub();
    };
  }, []);

  // Client-side SaveStore (IndexedDB primary + localStorage fallback, debounced save + visibilitychange flush, offline op_queue)
  const saveStoreRef = useRef(getAct2SaveStore());
  const [saveSyncStatus, setSaveSyncStatus] = useState<SaveStatusSnapshot>(() =>
    getAct2SaveStore().getStatus(),
  );
  const [restorableBackupCount, setRestorableBackupCount] = useState(0);

  // Draggable translucent floating panels (#1 top_left_status, #2 top_right_toolbar, #3 atmosphere_popover, #5 bottom_dock)
  const topLeftStatusRef = useRef<HTMLDivElement>(null);
  const topRightToolbarRef = useRef<HTMLDivElement>(null);
  const atmospherePopoverRef = useRef<HTMLDivElement>(null);
  const bottomDockRef = useRef<HTMLDivElement>(null);

  const topLeftDrag = useDraggablePanel('top_left_status', {
    panelRef: topLeftStatusRef,
    defaultZIndex: 31,
  });
  const topRightDrag = useDraggablePanel('top_right_toolbar', {
    panelRef: topRightToolbarRef,
    defaultZIndex: 32,
  });
  const atmosphereDrag = useDraggablePanel('atmosphere_popover', {
    panelRef: atmospherePopoverRef,
    defaultZIndex: 34,
  });
  const bottomDockDrag = useDraggablePanel('bottom_dock', {
    panelRef: bottomDockRef,
    defaultZIndex: 31,
  });

  // Inspector (#4) Auto-Avoidance state & pinned-overlap fallback live status capsule
  const inspectorElRef = useRef<HTMLDivElement | null>(null);
  const [autoAvoidEnabled, setAutoAvoidEnabled] = useState(true);
  const [autoAvoidOffset, setAutoAvoidOffset] = useState<PanelOffset>({ x: 0, y: 0 });
  const [isInspectorAvoided, setIsInspectorAvoided] = useState(false);
  const [isTransformEditing, setIsTransformEditing] = useState(false);
  const [showPinnedOverlapCapsule, setShowPinnedOverlapCapsule] = useState(false);
  const autoAvoidSlotRef = useRef<AvoidSlotId>('right_top');
  const autoAvoidOffsetRef = useRef<PanelOffset>({ x: 0, y: 0 });
  autoAvoidOffsetRef.current = autoAvoidOffset;
  const autoAvoidEnabledRef = useRef(autoAvoidEnabled);
  autoAvoidEnabledRef.current = autoAvoidEnabled;
  const inspectorLayoutStateRef = useRef<{
    userPinned: boolean;
    isDragging: boolean;
    offset: PanelOffset;
  }>({ userPinned: false, isDragging: false, offset: { x: 0, y: 0 } });

  // Fixed Top-Left Master Control: independent panel visibility persistence (yamenAct2UiVisibilityV1) + 5s Undo Reset state
  const [uiVisibility, setUiVisibility] = useState<UiVisibilityStorageData>(() => readUiVisibility());
  const uiVisibilityRef = useRef(uiVisibility);
  uiVisibilityRef.current = uiVisibility;
  const undoResetSnapshotRef = useRef<UiLayoutStorageData | null>(null);
  const undoResetTimerRef = useRef<number | null>(null);
  const [undoResetRemainingSec, setUndoResetRemainingSec] = useState<number>(0);
  const openTutorialStepRef = useRef<(stepId: TutorialStepId, sequentialReplay?: boolean) => void>(() => {});

  useEffect(() => {
    return () => {
      if (undoResetTimerRef.current !== null) {
        window.clearInterval(undoResetTimerRef.current);
      }
    };
  }, []);

  // 新手手势教学状态（独立存储在 yamenAct2TutorialV1，绝不污染 yamenAct2 / sig()）
  const [tutorialState, setTutorialState] = useState<TutorialPersistState>(() =>
    createDefaultTutorialState(false),
  );
  const [tutorialPhase, setTutorialPhase] = useState<TutorialPhase>('closed');
  const [tutorialStepId, setTutorialStepId] = useState<TutorialStepId>('drag_panels');
  const [tutorialReplaySequential, setTutorialReplaySequential] = useState(false);
  const [recentlyCompletedStep, setRecentlyCompletedStep] = useState<TutorialStepId | null>(null);
  const [pendingAutoWelcome, setPendingAutoWelcome] = useState(false);
  const [activePreActionHint, setActivePreActionHint] = useState<TutorialStepId | null>(null);
  const [panelDraggedDone, setPanelDraggedDone] = useState(false);
  const [anchorOrbitDone, setAnchorOrbitDone] = useState(false);
  const [anchorOrbitUsedTouch, setAnchorOrbitUsedTouch] = useState(false);
  const [pinchZoomDone, setPinchZoomDone] = useState(false);
  const [pinchRotateDone, setPinchRotateDone] = useState(false);

  const tutorialStateRef = useRef(tutorialState);
  tutorialStateRef.current = tutorialState;
  const tutorialPhaseRef = useRef(tutorialPhase);
  tutorialPhaseRef.current = tutorialPhase;
  const tutorialStepIdRef = useRef(tutorialStepId);
  tutorialStepIdRef.current = tutorialStepId;
  const tutorialReplaySeqRef = useRef(tutorialReplaySequential);
  tutorialReplaySeqRef.current = tutorialReplaySequential;
  const tutorialAdvanceTimerRef = useRef<number | null>(null);
  const camGestureAccRef = useRef({ zoom: 0, rotate: 0, anchorRotate: 0 });
  const prevHistoryLenRef = useRef(0);

  // Synced refs so continuous touch brush strokes never hit stale closures
  const wallsRef = useRef(walls);
  wallsRef.current = walls;
  const buildingsRef = useRef(buildings);
  buildingsRef.current = buildings;
  const treesRef = useRef(trees);
  treesRef.current = trees;
  const cityWallsRef = useRef(cityWalls);
  cityWallsRef.current = cityWalls;
  const cityGatesRef = useRef(cityGates);
  cityGatesRef.current = cityGates;
  const pathsRef = useRef(paths);
  pathsRef.current = paths;
  const propsRef = useRef(props);
  propsRef.current = props;
  const terrainStampsRef = useRef(terrainStamps);
  terrainStampsRef.current = terrainStamps;
  const countyRef = useRef(county);
  countyRef.current = county;
  const timeRef = useRef(timeOfDay);
  timeRef.current = timeOfDay;
  const seasonRef = useRef(season);
  seasonRef.current = season;
  const infiniteCoinsRef = useRef(infiniteCoinsMode);
  infiniteCoinsRef.current = infiniteCoinsMode;
  const preTestCoinsRef = useRef(preTestCoins);
  preTestCoinsRef.current = preTestCoins;
  const cityTowerOverridesRef = useRef(cityTowerOverrides);
  cityTowerOverridesRef.current = cityTowerOverrides;
  const extraCityTowersRef = useRef(extraCityTowers);
  extraCityTowersRef.current = extraCityTowers;
  const selectedEntityRef = useRef(selectedEntity);
  selectedEntityRef.current = selectedEntity;
  const propPresetScalesRef = useRef(propPresetScales);
  propPresetScalesRef.current = propPresetScales;
  const treePresetScalesRef = useRef(treePresetScales);
  treePresetScalesRef.current = treePresetScales;
  const transformEditArmedRef = useRef(false);
  const directDragEntityRef = useRef<SelectedEntity | null>(null);

  const advanceToastQueue = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    const next = toastQueueRef.current.shift() ?? null;
    activeToastRef.current = next;
    setToasts(next ? [next] : []);
    if (next) {
      const durationMs = toastQueueRef.current.length > 0 ? 1800 : 2600;
      toastTimerRef.current = window.setTimeout(() => {
        toastTimerRef.current = null;
        advanceToastQueue();
      }, durationMs);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, []);

  const pushToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'info') => {
      const current = activeToastRef.current;
      const tail = toastQueueRef.current[toastQueueRef.current.length - 1];
      if ((current && current.text === text && current.tone === tone) || (tail && tail.text === text && tail.tone === tone)) {
        return;
      }
      const item: ToastMessage = { id: toastIdRef.current++, text, tone };
      if (!activeToastRef.current) {
        activeToastRef.current = item;
        setToasts([item]);
        toastTimerRef.current = window.setTimeout(() => {
          toastTimerRef.current = null;
          advanceToastQueue();
        }, 2600);
        return;
      }
      if (toastQueueRef.current.length >= 6) {
        toastQueueRef.current.shift();
      }
      toastQueueRef.current.push(item);
    },
    [advanceToastQueue],
  );

  // Hydrate county save + workspace (backward compatible with legacy yamenGlade & prior yamenGladeV2 saves)
  useEffect(() => {
    const { state: loadedCounty, recoveredFromCorruption } = loadCountyState();
    const loadedGlade = loadGladeWorkspace();
    const pendingClaim = claimPendingAct2Coins(loadedCounty);
    const creditedPendingCoins = pendingClaim.creditedCoins;
    if (creditedPendingCoins > 0) {
      pendingCoinsCreditedThisBootRef.current += creditedPendingCoins;
    }

    let initCounty = pendingClaim.state;
    let initWalls = loadedGlade.walls;
    let initBuildings = loadedGlade.buildings;
    let initTrees = loadedGlade.trees ?? [];
    const initCityWalls = loadedGlade.cityWalls ?? [];
    const initCityGates = loadedGlade.cityGates ?? [];
    const initTowerOverrides = loadedGlade.cityTowerOverrides ?? {};
    const initExtraTowers = loadedGlade.extraCityTowers ?? [];
    let initPaths = loadedGlade.paths ?? [];
    let initProps = loadedGlade.props ?? [];
    let initTerrainStamps = loadedGlade.terrainStamps ?? [];
    const initTime = loadedGlade.timeOfDay ?? 'day';
    const initSeason = loadedGlade.season ?? 'spring';
    if (loadedGlade.didMigrateInfiniteCoins) {
      infiniteFixMigratedThisBootRef.current = true;
    }
    const initInfiniteMode = isTestQueryMode() ? true : loadedGlade.infiniteCoinsMode;
    const basePreTestCoins =
      typeof loadedGlade.preTestCoins === 'number' && Number.isFinite(loadedGlade.preTestCoins)
        ? Math.max(0, Math.round(loadedGlade.preTestCoins))
        : loadedCounty.coins;
    const initPreTestCoins = basePreTestCoins + creditedPendingCoins;

    if (loadedGlade.migratedLegacyItems.length > 0) {
      const migrated = migrateLegacyGladeItems(loadedGlade.migratedLegacyItems);
      initWalls = migrated.walls;
      const metaMap: Record<string, BuildingMeta> = {};
      const prof = getBuildProficiency();
      for (const room of migrated.rooms) {
        const matched = loadedGlade.migratedLegacyItems.find((item) => {
          const cx = (item.x1 + item.x2) / 2;
          const cz = (item.z1 + item.z2) / 2;
          return Math.abs(cx - room.bbox.centerX) < 1.2 && Math.abs(cz - room.bbox.centerZ) < 1.2;
        });
        const mat = matched?.mat ?? 'brick';
        const floors = matched?.floors ?? 1;
        metaMap[room.roomId] = {
          roomId: room.roomId,
          plaque: matched?.sign ?? '民房',
          floors,
          mat,
          roofOverride: null,
          investedCoins: computeRoomBaseCost(room.perimeter, mat, prof.costMultiplier) * floors,
          createdAt: Date.now(),
          durability: 100 + prof.durabilityBonusPercent,
        };
      }
      initBuildings = metaMap;
      const models = buildRenderModels(migrated.rooms, initBuildings, initWalls, 'brick');
      const initTowers = computeCityTowers(initCityWalls, initCityGates);
      saveGladeWorkspace(
        initWalls,
        initBuildings,
        toLegacyGladeMirror(models),
        initTrees,
        initCityWalls,
        initTowers,
        initCityGates,
        initPaths,
        initProps,
        initTerrainStamps,
        initTime,
        initSeason,
        initInfiniteMode,
        initPreTestCoins,
        initTowerOverrides,
        initExtraTowers,
      );
      pushToast(`已无缝承接旧存档 ${migrated.rooms.length} 栋建筑`, 'success');
    } else if (
      !loadedGlade.hasExistingSave &&
      initWalls.length === 0 &&
      initTrees.length === 0 &&
      initCityWalls.length === 0
    ) {
      // Brand-new save ONLY: spawn symmetrical ruined ancient County Yamen compound (never overwrites existing saves)
      const starter = buildRuinedYamenCompound();
      initWalls = starter.walls;
      initBuildings = starter.buildings;
      initTrees = starter.trees;
      initPaths = starter.paths;
      initProps = starter.props;
      initTerrainStamps = starter.terrainStamps;
      const starterRooms = extractClosedRooms(initWalls);
      const starterModels = buildRenderModels(starterRooms, initBuildings, initWalls, 'brick');
      const gladePop = sumGladePopulation(starterModels);
      initCounty = syncGladePopulationIntoCounty(initCounty, gladePop);
      saveCountyState(initCounty);
      saveGladeWorkspace(
        initWalls,
        initBuildings,
        toLegacyGladeMirror(starterModels),
        initTrees,
        initCityWalls,
        [],
        initCityGates,
        initPaths,
        initProps,
        initTerrainStamps,
        initTime,
        initSeason,
        initInfiniteMode,
        initPreTestCoins,
        {},
        [],
      );
    } else {
      if (
        initTerrainStamps.length === 3 &&
        initTerrainStamps.every((s) => s.id === 'yts_1' || s.id === 'yts_2' || s.id === 'yts_3')
      ) {
        // Untouched legacy starter terrain (only the 3 north hills, zero river/user stamps):
        // seamlessly inherit the starter County Creek so default preview displays flowing water ripples.
        initTerrainStamps = [...initTerrainStamps, ...YAMEN_STARTER_CREEK_STAMPS.map((s) => ({ ...s }))];
      }
      if (creditedPendingCoins > 0 && loadedGlade.hasExistingSave) {
        const syncedRooms = extractClosedRooms(initWalls);
        const syncedModels = buildRenderModels(syncedRooms, initBuildings, initWalls, 'brick');
        const syncedTowers = computeCityTowers(initCityWalls, initCityGates);
        saveGladeWorkspace(
          initWalls,
          initBuildings,
          toLegacyGladeMirror(syncedModels),
          initTrees,
          initCityWalls,
          syncedTowers,
          initCityGates,
          initPaths,
          initProps,
          initTerrainStamps,
          initTime,
          initSeason,
          initInfiniteMode,
          initPreTestCoins,
          initTowerOverrides,
          initExtraTowers,
        );
      }
    }

    wallsRef.current = initWalls;
    buildingsRef.current = initBuildings;
    treesRef.current = initTrees;
    cityWallsRef.current = initCityWalls;
    cityGatesRef.current = initCityGates;
    cityTowerOverridesRef.current = initTowerOverrides;
    extraCityTowersRef.current = initExtraTowers;
    pathsRef.current = initPaths;
    propsRef.current = initProps;
    terrainStampsRef.current = initTerrainStamps;
    timeRef.current = initTime;
    seasonRef.current = initSeason;
    infiniteCoinsRef.current = initInfiniteMode;
    preTestCoinsRef.current = initPreTestCoins;
    countyRef.current = initCounty;

    setWalls(initWalls);
    setBuildings(initBuildings);
    setTrees(initTrees);
    setCityWalls(initCityWalls);
    setCityGates(initCityGates);
    setCityTowerOverrides(initTowerOverrides);
    setExtraCityTowers(initExtraTowers);
    setPaths(initPaths);
    setProps(initProps);
    setTerrainStamps(initTerrainStamps);
    setTimeOfDay(initTime);
    setSeason(initSeason);
    setInfiniteCoinsMode(initInfiniteMode);
    setPreTestCoins(initPreTestCoins);
    setCounty(initCounty);

    if (creditedPendingCoins > 0) {
      pushToast(`已入账待领取金币 +${creditedPendingCoins.toLocaleString()}🪙`, 'success');
    }

    if (recoveredFromCorruption) {
      pushToast('检测到旧存档校验异常，已按原版规则重建初始县城存档', 'warn');
    }

    if (!initCounty.introDone) {
      setActiveDialogue({ kind: 'intro', lines: INTRO_DIALOGUE });
    }

    // 初始化独立新手教学持久化：老玩家（已有沙盘存档或已过开篇）绝不自动弹窗打断
    const isReturningPlayer = loadedGlade.hasExistingSave || Boolean(loadedCounty.introDone);
    const { state: loadedTut, hadRecord: hadTutorialRecord } = loadTutorialState(isReturningPlayer);
    tutorialStateRef.current = loadedTut;
    setTutorialState(loadedTut);
    if (
      !isReturningPlayer &&
      !hadTutorialRecord &&
      !loadedTut.dismissedAll &&
      !isTutorialAllCompleted(loadedTut)
    ) {
      // 等开篇县令对话结束后自动弹出欢迎屏，避免双弹窗重叠
      setPendingAutoWelcome(true);
    }
  }, [pushToast]);

  const applyEnvelopeToAppState = useCallback((env: Act2UnifiedSaveEnvelope) => {
    const { county: nextCounty, workspace: ws } = env.payload;
    const nextTowerOverrides = ws.cityTowerOverrides ?? {};
    const nextExtraTowers = ws.extraCityTowers ?? [];
    let nextInfinite: boolean;
    if (isTestQueryMode()) {
      nextInfinite = true;
    } else if (infiniteFixMigratedThisBootRef.current && !userToggledInfiniteThisSessionRef.current) {
      nextInfinite = false;
    } else {
      const envMig = resolveMigratedInfiniteCoinsMode(ws.infiniteCoinsMode);
      if (envMig.didMigrateToNormal) {
        infiniteFixMigratedThisBootRef.current = true;
      }
      nextInfinite = envMig.infiniteCoinsMode;
    }
    const nextPreTest =
      typeof ws.preTestCoins === 'number' && Number.isFinite(ws.preTestCoins)
        ? Math.max(0, Math.round(ws.preTestCoins))
        : nextCounty.coins;

    wallsRef.current = ws.walls;
    buildingsRef.current = ws.buildings;
    treesRef.current = ws.trees ?? [];
    cityWallsRef.current = ws.cityWalls ?? [];
    cityGatesRef.current = ws.cityGates ?? [];
    cityTowerOverridesRef.current = nextTowerOverrides;
    extraCityTowersRef.current = nextExtraTowers;
    pathsRef.current = ws.paths ?? [];
    propsRef.current = ws.props ?? [];
    terrainStampsRef.current = ws.terrainStamps ?? [];
    timeRef.current = ws.timeOfDay ?? 'day';
    seasonRef.current = ws.season ?? 'spring';
    infiniteCoinsRef.current = nextInfinite;
    preTestCoinsRef.current = nextPreTest;
    countyRef.current = nextCounty;

    setWalls(ws.walls);
    setBuildings(ws.buildings);
    setTrees(ws.trees ?? []);
    setCityWalls(ws.cityWalls ?? []);
    setCityGates(ws.cityGates ?? []);
    setCityTowerOverrides(nextTowerOverrides);
    setExtraCityTowers(nextExtraTowers);
    setPaths(ws.paths ?? []);
    setProps(ws.props ?? []);
    setTerrainStamps(ws.terrainStamps ?? []);
    setTimeOfDay(ws.timeOfDay ?? 'day');
    setSeason(ws.season ?? 'spring');
    setInfiniteCoinsMode(nextInfinite);
    setPreTestCoins(nextPreTest);
    setCounty(nextCounty);
    setSelectedRoomId(null);
    setSelectedGateId(null);
    setSelectedEntity(null);
    setHistory([]);
    setFuture([]);
    setMoveHistory([]);
    setSyncToken((t) => t + 1);
  }, []);

  const refreshRestorableBackupCount = useCallback(async () => {
    try {
      const backups = await saveStoreRef.current.listBackups();
      setRestorableBackupCount(backups.filter((b) => !b.readOnly && Boolean(b.envelope)).length);
    } catch {
      // ignore
    }
  }, []);

  // Initialize SaveStore (IndexedDB primary + localStorage fallback) & one-time idempotent legacy migration
  useEffect(() => {
    const store = saveStoreRef.current;
    const unsub = store.subscribe(setSaveSyncStatus);
    let cancelled = false;
    void store.init().then((res) => {
      if (cancelled) return;
      const pendingDelta = pendingCoinsCreditedThisBootRef.current;
      if (res.hasNewerIdbState && res.envelope) {
        const hadContaminatedIdb =
          infiniteFixMigratedThisBootRef.current &&
          !userToggledInfiniteThisSessionRef.current &&
          !isTestQueryMode() &&
          res.envelope.payload.workspace.infiniteCoinsMode === true;

        let targetEnvelope = res.envelope;
        if (pendingDelta > 0) {
          pendingCoinsCreditedThisBootRef.current = 0;
          const idbCounty = res.envelope.payload.county;
          const idbWs = res.envelope.payload.workspace;
          const baseCoins = Number.isFinite(idbCounty.coins) ? Math.max(0, Math.round(idbCounty.coins)) : 0;
          const basePreTest =
            typeof idbWs.preTestCoins === 'number' && Number.isFinite(idbWs.preTestCoins)
              ? Math.max(0, Math.round(idbWs.preTestCoins))
              : baseCoins;
          const creditedCounty = saveCountyState({
            ...idbCounty,
            coins: baseCoins + pendingDelta,
          });
          targetEnvelope = {
            ...res.envelope,
            payload: {
              ...res.envelope.payload,
              county: creditedCounty,
              workspace: {
                ...idbWs,
                infiniteCoinsMode: hadContaminatedIdb ? false : idbWs.infiniteCoinsMode,
                preTestCoins: basePreTest + pendingDelta,
              },
            },
          };
        }

        applyEnvelopeToAppState(targetEnvelope);
        if (pendingDelta > 0) {
          void store.save(targetEnvelope.payload);
        } else if (hadContaminatedIdb) {
          const cleanedPayload = {
            ...res.envelope.payload,
            workspace: {
              ...res.envelope.payload.workspace,
              infiniteCoinsMode: false,
            },
          };
          void store.save(cleanedPayload);
        }
      } else if (pendingDelta > 0) {
        pendingCoinsCreditedThisBootRef.current = 0;
        const liveRooms = extractClosedRooms(wallsRef.current);
        const liveModels = buildRenderModels(liveRooms, buildingsRef.current, wallsRef.current, 'brick');
        const liveTowers = computeCityTowers(cityWallsRef.current, cityGatesRef.current);
        void store.save({
          county: countyRef.current,
          workspace: {
            version: 2,
            walls: wallsRef.current,
            buildings: buildingsRef.current,
            trees: treesRef.current,
            cityWalls: cityWallsRef.current,
            cityTowers: liveTowers,
            cityGates: cityGatesRef.current,
            paths: pathsRef.current,
            props: propsRef.current,
            terrainStamps: terrainStampsRef.current,
            timeOfDay: timeRef.current,
            season: seasonRef.current,
            infiniteCoinsMode: infiniteCoinsRef.current,
            preTestCoins: preTestCoinsRef.current,
            cityTowerOverrides:
              Object.keys(cityTowerOverridesRef.current).length > 0
                ? cityTowerOverridesRef.current
                : undefined,
            extraCityTowers:
              extraCityTowersRef.current.length > 0 ? extraCityTowersRef.current : undefined,
          },
          legacyGladeMirror: toLegacyGladeMirror(liveModels),
        });
      }
      void refreshRestorableBackupCount();
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [applyEnvelopeToAppState, refreshRestorableBackupCount]);

  // 首次玩家：开篇对话关闭后自动弹出新手手势教学欢迎屏
  useEffect(() => {
    if (!pendingAutoWelcome) return;
    if (activeDialogue || mode !== 'workbench') return;
    setPendingAutoWelcome(false);
    setTutorialStepId(getFirstIncompleteStep(tutorialStateRef.current));
    setTutorialPhase('welcome');
  }, [activeDialogue, mode, pendingAutoWelcome]);

  // 清理教学步进定时器
  useEffect(() => {
    return () => {
      if (tutorialAdvanceTimerRef.current !== null) {
        window.clearTimeout(tutorialAdvanceTimerRef.current);
      }
    };
  }, []);

  const updateTutorialState = useCallback(
    (updater: (prev: TutorialPersistState) => TutorialPersistState): TutorialPersistState => {
      const next = updater(tutorialStateRef.current);
      tutorialStateRef.current = next;
      setTutorialState(next);
      saveTutorialState(next);
      return next;
    },
    [],
  );

  // 关键操作前一次性防错提醒（每种操作最多弹一次，不阻断当前交互；全部完成后永不打扰）
  const maybeTriggerPreActionHint = useCallback(
    (stepId: TutorialStepId) => {
      if (mode !== 'workbench' || activeDialogue) return;
      const overlayOpen = tutorialPhaseRef.current !== 'closed';
      if (!shouldShowPreActionHint(tutorialStateRef.current, stepId, overlayOpen)) return;
      updateTutorialState((prev) => markTutorialHintSeen(prev, stepId));
      setActivePreActionHint(stepId);
    },
    [activeDialogue, mode, updateTutorialState],
  );

  // 真实事件完成判定入口（仅在玩家真正完成对应操作后调用）
  const notifyTutorialActionCompleted = useCallback(
    (stepId: TutorialStepId) => {
      const nextState = updateTutorialState((prev) => markTutorialStepCompleted(prev, stepId));
      setActivePreActionHint((curr) => (curr === stepId ? null : curr));

      if (tutorialPhaseRef.current === 'active' && tutorialStepIdRef.current === stepId) {
        setRecentlyCompletedStep(stepId);
        if (tutorialAdvanceTimerRef.current !== null) {
          window.clearTimeout(tutorialAdvanceTimerRef.current);
        }
        tutorialAdvanceTimerRef.current = window.setTimeout(() => {
          setRecentlyCompletedStep(null);
          if (tutorialPhaseRef.current !== 'active') return;

          if (tutorialReplaySeqRef.current) {
            const curIdx = TUTORIAL_STEP_ORDER.indexOf(stepId);
            if (curIdx >= 0 && curIdx + 1 < TUTORIAL_STEP_ORDER.length) {
              const nextId = TUTORIAL_STEP_ORDER[curIdx + 1];
              setTutorialStepId(nextId);
              if (nextId === 'drag_panels') {
                setPanelDraggedDone(false);
              } else if (nextId === 'anchor_orbit') {
                camGestureAccRef.current = { zoom: 0, rotate: 0, anchorRotate: 0 };
                setAnchorOrbitDone(false);
                setAnchorOrbitUsedTouch(false);
              } else if (nextId === 'pinch_orbit') {
                camGestureAccRef.current = { zoom: 0, rotate: 0, anchorRotate: 0 };
                setPinchZoomDone(false);
                setPinchRotateDone(false);
              }
            } else {
              setTutorialReplaySequential(false);
              setTutorialPhase('celebrate');
            }
            return;
          }

          if (isTutorialAllCompleted(nextState)) {
            setTutorialPhase('celebrate');
            return;
          }

          const nextPending = getNextPendingStep(nextState, stepId);
          if (nextPending) {
            setTutorialStepId(nextPending);
            if (nextPending === 'drag_panels') {
              setPanelDraggedDone(false);
            } else if (nextPending === 'anchor_orbit') {
              camGestureAccRef.current = { zoom: 0, rotate: 0, anchorRotate: 0 };
              setAnchorOrbitDone(false);
              setAnchorOrbitUsedTouch(false);
            } else if (nextPending === 'pinch_orbit') {
              camGestureAccRef.current = { zoom: 0, rotate: 0, anchorRotate: 0 };
              setPinchZoomDone(false);
              setPinchRotateDone(false);
            }
          } else {
            setTutorialPhase('closed');
            pushToast('当前教学已完成，可随时在「政务」抽屉重看跳过步骤', 'success');
          }
        }, 680);
      }
    },
    [pushToast, updateTutorialState],
  );

  // 第 1 步：真实检测用户拖动任意半透明浮层、双击复位或通过左上角总控重置布局
  useEffect(() => {
    const onPanelLayoutGesture = () => {
      setPanelDraggedDone(true);
      if (
        !tutorialStateRef.current.completedSteps.includes('drag_panels') ||
        (tutorialPhaseRef.current === 'active' && tutorialStepIdRef.current === 'drag_panels')
      ) {
        notifyTutorialActionCompleted('drag_panels');
      }
    };
    window.addEventListener(UI_PANEL_MOVED_EVENT, onPanelLayoutGesture);
    window.addEventListener(UI_LAYOUT_RESET_EVENT, onPanelLayoutGesture);
    return () => {
      window.removeEventListener(UI_PANEL_MOVED_EVENT, onPanelLayoutGesture);
      window.removeEventListener(UI_LAYOUT_RESET_EVENT, onPanelLayoutGesture);
    };
  }, [notifyTutorialActionCompleted]);

  // 第 2 / 3 步：真实检测双指锚点旋转 + 单指旋转 / 捏合缩放 / 滚轮缩放
  const handleCameraGesture = useCallback(
    ({
      zoomDelta,
      rotateDelta,
      source,
    }: {
      zoomDelta: number;
      rotateDelta: number;
      panDelta?: number;
      source?: 'anchor_orbit' | 'two_finger_pan' | 'pinch_zoom' | 'pinch_pan' | 'orbit_controls';
    }) => {
      camGestureAccRef.current.zoom += zoomDelta;
      camGestureAccRef.current.rotate += rotateDelta;
      if (source === 'anchor_orbit') {
        camGestureAccRef.current.anchorRotate += rotateDelta;
      }

      const usedAnchorTouch = camGestureAccRef.current.anchorRotate >= 0.08;
      if (usedAnchorTouch) setAnchorOrbitUsedTouch(true);

      // Step 2: 双指锚点旋转（触屏锚点滑转 或 桌面端视角旋转达标）
      if (camGestureAccRef.current.anchorRotate >= 0.12 || camGestureAccRef.current.rotate >= 0.16) {
        setAnchorOrbitDone(true);
        if (
          !tutorialStateRef.current.completedSteps.includes('anchor_orbit') ||
          (tutorialPhaseRef.current === 'active' && tutorialStepIdRef.current === 'anchor_orbit')
        ) {
          notifyTutorialActionCompleted('anchor_orbit');
        }
      }

      // Step 3: 单指旋转与双指捏合缩放
      const zoomed = camGestureAccRef.current.zoom >= 1.5;
      const rotated = camGestureAccRef.current.rotate >= 0.12;
      if (zoomed) setPinchZoomDone(true);
      if (rotated) setPinchRotateDone(true);
      if (zoomed && rotated) {
        if (
          !tutorialStateRef.current.completedSteps.includes('pinch_orbit') ||
          (tutorialPhaseRef.current === 'active' && tutorialStepIdRef.current === 'pinch_orbit')
        ) {
          notifyTutorialActionCompleted('pinch_orbit');
        }
      }
    },
    [notifyTutorialActionCompleted],
  );

  // 首次产生可撤销历史记录时触发「撤销」一次性防错提示
  useEffect(() => {
    const prevLen = prevHistoryLenRef.current;
    prevHistoryLenRef.current = history.length;
    if (prevLen === 0 && history.length > 0) {
      maybeTriggerPreActionHint('undo_action');
    }
  }, [history.length, maybeTriggerPreActionHint]);

  // Derived topology, S01 models, city towers, stats & greening
  const rooms = useMemo(() => extractClosedRooms(walls), [walls]);
  const roomsRef = useRef(rooms);
  roomsRef.current = rooms;

  const models = useMemo(
    () => buildRenderModels(rooms, buildings, walls, material),
    [rooms, buildings, walls, material],
  );
  const modelsRef = useRef(models);
  modelsRef.current = models;

  const mergeCityTowers = useCallback(
    (
      cWalls: CityWallSegment[],
      cGates: CityGate[],
      overrides: Record<string, CityTowerOverride>,
      extras: CityTowerNode[],
    ): CityTowerNode[] => {
      const auto = computeCityTowers(cWalls, cGates);
      const merged: CityTowerNode[] = [];
      for (const t of auto) {
        const ov = overrides[t.id];
        if (ov?.hidden) continue;
        merged.push({
          ...t,
          x: Math.round((t.x + (ov?.dx ?? 0)) * 100) / 100,
          z: Math.round((t.z + (ov?.dz ?? 0)) * 100) / 100,
          angle: ov?.rot !== undefined ? ov.rot : t.angle,
          scale: ov?.scale !== undefined ? clampEntityScale(ov.scale) : t.scale ?? 1,
          elevation: ov?.elevation !== undefined ? clampEntityElevation(ov.elevation) : t.elevation ?? 0,
        });
      }
      for (const ex of extras) {
        merged.push({
          ...ex,
          scale: clampEntityScale(ex.scale ?? 1),
          elevation: clampEntityElevation(ex.elevation ?? 0),
        });
      }
      return merged;
    },
    [],
  );

  const cityTowers = useMemo(
    () => mergeCityTowers(cityWalls, cityGates, cityTowerOverrides, extraCityTowers),
    [cityWalls, cityGates, cityTowerOverrides, extraCityTowers, mergeCityTowers],
  );
  const cityTowersRef = useRef(cityTowers);
  cityTowersRef.current = cityTowers;

  const cityWallStats = useMemo(
    () => computeCityWallStats(cityWalls, cityGates, cityTowers),
    [cityWalls, cityGates, cityTowers],
  );
  const greeningStats = useMemo(() => computeGreeningStats(trees), [trees]);

  const selectedModel = useMemo(
    () => models.find((m) => m.topology.roomId === selectedRoomId) ?? null,
    [models, selectedRoomId],
  );
  const selectedGate = useMemo(
    () => cityGates.find((g) => g.id === selectedGateId) ?? null,
    [cityGates, selectedGateId],
  );
  const selectedProp = useMemo(
    () =>
      selectedEntity?.kind === 'prop'
        ? props.find((p) => p.id === selectedEntity.id) ?? null
        : null,
    [props, selectedEntity],
  );
  const selectedTree = useMemo(
    () =>
      selectedEntity?.kind === 'tree'
        ? trees.find((t) => t.id === selectedEntity.id) ?? null
        : null,
    [trees, selectedEntity],
  );
  const selectedCityWall = useMemo(
    () =>
      selectedEntity?.kind === 'city_wall'
        ? cityWalls.find((w) => w.id === selectedEntity.id) ?? null
        : null,
    [cityWalls, selectedEntity],
  );
  const selectedCityTower = useMemo(
    () =>
      selectedEntity?.kind === 'city_tower'
        ? cityTowers.find((t) => t.id === selectedEntity.id) ?? null
        : null,
    [cityTowers, selectedEntity],
  );
  const selectedRoadPath = useMemo(
    () =>
      selectedEntity?.kind === 'road_path'
        ? paths.find((p) => p.id === selectedEntity.id) ?? null
        : null,
    [paths, selectedEntity],
  );
  const selectedTerrainStamp = useMemo(
    () =>
      selectedEntity?.kind === 'terrain_stamp'
        ? terrainStamps.find((s) => s.id === selectedEntity.id) ?? null
        : null,
    [terrainStamps, selectedEntity],
  );

  const ruinedBuildingCount = useMemo(
    () => models.filter((m) => (m.meta.repairState ?? 'intact') === 'ruined').length,
    [models],
  );
  const repairingBuildingCount = useMemo(
    () => models.filter((m) => (m.meta.repairState ?? 'intact') === 'repairing').length,
    [models],
  );

  const proficiency = useMemo(() => getBuildProficiency(), [county.coins, county.day]);
  const totalBuildings = models.length + countGridBuildings(county);
  const ratingInfo = useMemo(() => getCountyRating(totalBuildings), [totalBuildings]);

  const makeCurrentSnapshot = useCallback(
    (): HistorySnapshot => ({
      walls: wallsRef.current.map((w) => ({ ...w })),
      buildings: Object.fromEntries(
        Object.entries(buildingsRef.current).map(([k, v]) => [k, { ...v }]),
      ),
      trees: treesRef.current.map((t) => ({ ...t })),
      cityWalls: cityWallsRef.current.map((w) => ({ ...w })),
      cityGates: cityGatesRef.current.map((g) => ({ ...g })),
      cityTowerOverrides: Object.fromEntries(
        Object.entries(cityTowerOverridesRef.current).map(([k, v]) => [k, { ...v }]),
      ),
      extraCityTowers: extraCityTowersRef.current.map((t) => ({ ...t })),
      paths: pathsRef.current.map((p) => ({ ...p, points: p.points.map((pt) => ({ ...pt })) })),
      props: propsRef.current.map((p) => ({ ...p })),
      terrainStamps: terrainStampsRef.current.map((s) => ({ ...s })),
      coins: countyRef.current.coins,
    }),
    [],
  );

  const pushHistory = useCallback(() => {
    const snap = makeCurrentSnapshot();
    setHistory((prev) => [...prev.slice(-29), snap]);
    setFuture([]);
  }, [makeCurrentSnapshot]);

  // Unified state commit & persistence (preserves yamenAct2 7-field sig() + yamenGladeV2)
  const commitAllState = useCallback(
    (
      nextWalls: WallSegment[],
      nextBuildings: Record<string, BuildingMeta>,
      countyUpdater: (prev: CountySaveData) => CountySaveData,
      nextTrees?: TreeItem[],
      nextCityWalls?: CityWallSegment[],
      nextCityGates?: CityGate[],
      nextPaths?: RoadPath[],
      nextProps?: DecorProp[],
      nextTerrainStamps?: TerrainStamp[],
      nextTime?: TimeOfDayPreset,
      nextSeason?: SeasonPreset,
      nextInfiniteMode?: boolean,
      nextPreTestCoins?: number,
      nextCityTowerOverrides?: Record<string, CityTowerOverride>,
      nextExtraCityTowers?: CityTowerNode[],
    ) => {
      const resolvedTrees = nextTrees ?? treesRef.current;
      const resolvedCityWalls = nextCityWalls ?? cityWallsRef.current;
      const resolvedCityGates = nextCityGates ?? cityGatesRef.current;
      const resolvedTowerOverrides = nextCityTowerOverrides ?? cityTowerOverridesRef.current;
      const resolvedExtraTowers = nextExtraCityTowers ?? extraCityTowersRef.current;
      const resolvedPaths = nextPaths ?? pathsRef.current;
      const resolvedProps = nextProps ?? propsRef.current;
      const resolvedStamps = nextTerrainStamps ?? terrainStampsRef.current;
      const resolvedTime = nextTime ?? timeRef.current;
      const resolvedSeason = nextSeason ?? seasonRef.current;
      const resolvedInfiniteMode = nextInfiniteMode ?? infiniteCoinsRef.current;
      const resolvedPreTestCoins = nextPreTestCoins ?? preTestCoinsRef.current;

      const nextRooms = extractClosedRooms(nextWalls);
      const nextModels = buildRenderModels(nextRooms, nextBuildings, nextWalls, material);
      const nextTowers = mergeCityTowers(
        resolvedCityWalls,
        resolvedCityGates,
        resolvedTowerOverrides,
        resolvedExtraTowers,
      );
      const gladePop = sumGladePopulation(nextModels);

      const cleanedMeta: Record<string, BuildingMeta> = {};
      for (const m of nextModels) {
        cleanedMeta[m.topology.roomId] = m.meta;
      }

      wallsRef.current = nextWalls;
      buildingsRef.current = cleanedMeta;
      modelsRef.current = nextModels;
      treesRef.current = resolvedTrees;
      cityWallsRef.current = resolvedCityWalls;
      cityGatesRef.current = resolvedCityGates;
      cityTowerOverridesRef.current = resolvedTowerOverrides;
      extraCityTowersRef.current = resolvedExtraTowers;
      pathsRef.current = resolvedPaths;
      propsRef.current = resolvedProps;
      terrainStampsRef.current = resolvedStamps;

      setWalls(nextWalls);
      setBuildings(cleanedMeta);
      if (nextTrees !== undefined) setTrees(resolvedTrees);
      if (nextCityWalls !== undefined) setCityWalls(resolvedCityWalls);
      if (nextCityGates !== undefined) setCityGates(resolvedCityGates);
      if (nextCityTowerOverrides !== undefined) setCityTowerOverrides(resolvedTowerOverrides);
      if (nextExtraCityTowers !== undefined) setExtraCityTowers(resolvedExtraTowers);
      if (nextPaths !== undefined) setPaths(resolvedPaths);
      if (nextProps !== undefined) setProps(resolvedProps);
      if (nextTerrainStamps !== undefined) setTerrainStamps(resolvedStamps);
      if (nextTime !== undefined) setTimeOfDay(resolvedTime);
      if (nextSeason !== undefined) setSeason(resolvedSeason);

      saveGladeWorkspace(
        nextWalls,
        cleanedMeta,
        toLegacyGladeMirror(nextModels),
        resolvedTrees,
        resolvedCityWalls,
        nextTowers,
        resolvedCityGates,
        resolvedPaths,
        resolvedProps,
        resolvedStamps,
        resolvedTime,
        resolvedSeason,
        resolvedInfiniteMode,
        resolvedPreTestCoins,
        resolvedTowerOverrides,
        resolvedExtraTowers,
      );

      setCounty((prev) => {
        let updated = countyUpdater(prev);
        updated = syncGladePopulationIntoCounty(updated, gladePop);

        const totalBld = nextModels.length + countGridBuildings(updated);
        if (!updated.townDone && totalBld >= 3) {
          updated = {
            ...updated,
            townDone: true,
            // In infinite-coins test mode keep yamenAct2.coins pinned to pre-test balance
            coins: resolvedInfiniteMode ? updated.coins : updated.coins + 150,
            morale: Math.min(100, updated.morale + 10),
          };
          setActiveDialogue({ kind: 'town', lines: TOWN_UPGRADE_DIALOGUE });
        }

        const saved = saveCountyState(updated);
        countyRef.current = saved;
        setSyncToken((t) => t + 1);
        return saved;
      });

      // Debounced unified save to SaveStore (6s coalescing + immediate visibilitychange/pagehide flush)
      saveStoreRef.current.scheduleDebouncedSave(() => {
        const liveRooms = extractClosedRooms(wallsRef.current);
        const liveModels = buildRenderModels(liveRooms, buildingsRef.current, wallsRef.current, material);
        const liveTowers = mergeCityTowers(
          cityWallsRef.current,
          cityGatesRef.current,
          cityTowerOverridesRef.current,
          extraCityTowersRef.current,
        );
        return {
          county: countyRef.current,
          workspace: {
            version: 2,
            walls: wallsRef.current,
            buildings: buildingsRef.current,
            trees: treesRef.current,
            cityWalls: cityWallsRef.current,
            cityTowers: liveTowers,
            cityGates: cityGatesRef.current,
            paths: pathsRef.current,
            props: propsRef.current,
            terrainStamps: terrainStampsRef.current,
            timeOfDay: timeRef.current,
            season: seasonRef.current,
            infiniteCoinsMode: infiniteCoinsRef.current,
            preTestCoins: preTestCoinsRef.current,
            cityTowerOverrides:
              Object.keys(cityTowerOverridesRef.current).length > 0
                ? cityTowerOverridesRef.current
                : undefined,
            extraCityTowers:
              extraCityTowersRef.current.length > 0 ? extraCityTowersRef.current : undefined,
          },
          legacyGladeMirror: toLegacyGladeMirror(liveModels),
        };
      });
    },
    [material, mergeCityTowers],
  );

  const handleFlushSaveNow = useCallback(() => {
    void saveStoreRef.current.flush().then((env) => {
      pushToast(
        env ? `本地存档已立即落盘（rev ${env.revision}）` : '本地存档已是最新状态',
        'success',
      );
    });
  }, [pushToast]);

  const handleExportSaveJson = useCallback(() => {
    void saveStoreRef.current
      .exportJson()
      .then((jsonText) => {
        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, '0');
        const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
        const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `yamen-act2-save-${stamp}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        pushToast('已导出本地存档 JSON（含城池、资源与进度）', 'success');
      })
      .catch(() => {
        pushToast('导出存档失败，请稍后重试', 'warn');
      });
  }, [pushToast]);

  const handleImportSaveJson = useCallback(
    (jsonText: string) => {
      void saveStoreRef.current.importJson(jsonText).then((res) => {
        if (!res.ok || !res.envelope) {
          pushToast(res.error ?? '存档格式无效，导入已取消', 'warn');
          return;
        }
        applyEnvelopeToAppState(res.envelope);
        void refreshRestorableBackupCount();
        setDrawerOpen(false);
        pushToast(
          res.migratedFromLegacy
            ? '已兼容导入旧版 yamenAct2 存档（原城池已自动备份）'
            : `已导入城池存档（rev ${res.envelope.revision}，原城池已自动备份）`,
          'success',
        );
      });
    },
    [applyEnvelopeToAppState, pushToast, refreshRestorableBackupCount],
  );

  const handleRestoreLatestBackup = useCallback(() => {
    void saveStoreRef.current.listBackups().then((backups) => {
      const latest = backups.find((b) => !b.readOnly && Boolean(b.envelope));
      if (!latest) {
        pushToast('当前暂无可恢复的城池备份', 'warn');
        return;
      }
      return saveStoreRef.current.restoreBackup(latest.backupId).then((restored) => {
        if (!restored) {
          pushToast('备份恢复失败', 'warn');
          return;
        }
        applyEnvelopeToAppState(restored);
        setDrawerOpen(false);
        pushToast(`已恢复备份快照（${latest.note}）`, 'success');
      });
    });
  }, [applyEnvelopeToAppState, pushToast]);

  // Toggle Infinite-Coins Test Mode <-> Normal Economy Mode (persisted in yamenGladeV2)
  const handleToggleInfiniteCoinsMode = useCallback(() => {
    userToggledInfiniteThisSessionRef.current = true;
    if (infiniteCoinsRef.current) {
      // Turning OFF: restore exact pre-test finite integer balance into yamenAct2
      const restoredCoins = Math.max(0, Math.round(preTestCoinsRef.current));
      infiniteCoinsRef.current = false;
      setInfiniteCoinsMode(false);
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => ({ ...prev, coins: restoredCoins }),
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        false,
        restoredCoins,
      );
      void saveStoreRef.current.flush();
      pushToast(`已切回正常经济模式，余额已恢复为 ${restoredCoins}🪙`, 'info');
    } else {
      // Turning ON: snapshot current finite balance without writing ∞ into yamenAct2
      const snapshotCoins = Math.max(0, Math.round(countyRef.current.coins));
      preTestCoinsRef.current = snapshotCoins;
      setPreTestCoins(snapshotCoins);
      infiniteCoinsRef.current = true;
      setInfiniteCoinsMode(true);
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => prev,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        true,
        snapshotCoins,
      );
      void saveStoreRef.current.flush();
      pushToast(`已开启「测试模式·无限金币」· 原余额 ${snapshotCoins}🪙 已封存`, 'success');
    }
  }, [commitAllState, pushToast]);

  // -------------------------------------------------------------------------
  // Building Handlers (Box, Polyline, Long-Press Move, Paint, Style Sliders, S01)
  // -------------------------------------------------------------------------

  const commitNewWalls = useCallback(
    (incomingWalls: Array<Omit<WallSegment, 'id'>>): boolean => {
      if (incomingWalls.length === 0) return false;
      for (const seg of incomingWalls) {
        if (isBuildingWallBlockedByCityWalls(seg, cityWallsRef.current)) {
          pushToast('屋墙位置与既有城墙重叠，请避开城墙修建', 'warn');
          return false;
        }
      }

      const prevRoomIds = new Set(roomsRef.current.map((r) => r.roomId));
      const mergedWalls = insertWallsWithPlanarSplit(wallsRef.current, incomingWalls);
      const nextRooms = extractClosedRooms(mergedWalls);
      const newlyClosed = nextRooms.filter((r) => !prevRoomIds.has(r.roomId));

      const prof = getBuildProficiency();
      let newRoomsCost = 0;
      const newMetaEntries: Record<string, BuildingMeta> = { ...buildingsRef.current };

      for (const r of newlyClosed) {
        const inferredMat = inferRoomMaterial(r, mergedWalls, material);
        const roomCost = computeRoomBaseCost(r.perimeter, inferredMat, prof.costMultiplier);
        newRoomsCost += roomCost;
        newMetaEntries[r.roomId] = {
          roomId: r.roomId,
          plaque: '民房',
          floors: 1,
          mat: inferredMat,
          roofOverride: null,
          investedCoins: roomCost,
          createdAt: Date.now(),
          durability: 100 + prof.durabilityBonusPercent,
          wallHeightScale: 1.0,
          windowDensity: 2,
          hasChimney: true,
        };
      }

      const isFree = infiniteCoinsRef.current;
      if (!isFree && newRoomsCost > countyRef.current.coins) {
        pushToast(
          `金币不足！闭合新屋需 ${newRoomsCost}🪙，当前余 ${countyRef.current.coins}🪙`,
          'warn',
        );
        return false;
      }

      pushHistory();
      commitAllState(mergedWalls, newMetaEntries, (prev) =>
        isFree ? prev : { ...prev, coins: Math.max(0, prev.coins - newRoomsCost) },
      );

      if (newlyClosed.length > 0) {
        const lastNew = newlyClosed[newlyClosed.length - 1];
        setSelectedGateId(null);
        setSelectedRoomId(lastNew.roomId);
        setSelectedEntity({ kind: 'building', id: lastNew.roomId });
        setInspectorTab('primary');
        const builtModels = buildRenderModels(nextRooms, newMetaEntries, mergedWalls, material);
        const newestModel = builtModels.find((m) => m.topology.roomId === lastNew.roomId);
        const roofLabel = newestModel ? ROOF_LABELS[newestModel.roofType].name : '双坡';
        pushToast(
          isFree
            ? `起屋落成！自动成「${roofLabel}」· 原价 ${newRoomsCost}🪙（测试模式免扣）`
            : `起屋落成！自动成「${roofLabel}」· 耗费 ${newRoomsCost}🪙`,
          'success',
        );
        notifyTutorialActionCompleted('drag_build');
      }
      return true;
    },
    [commitAllState, material, notifyTutorialActionCompleted, pushHistory, pushToast],
  );

  const handleCommitBox = useCallback(
    (p1: Point2D, p2: Point2D) => {
      const constrained = constrainBoxFootprint(p1, p2);
      if (!constrained.valid) {
        pushToast(`拖动范围过小，请拉出至少 ${MIN_BOX_WIDTH}m × ${MIN_BOX_DEPTH}m`, 'info');
        return;
      }
      const boxWalls = createBoxWalls(constrained.p1, constrained.p2, material);
      if (boxWalls.length === 0) {
        pushToast(`拖动范围过小，请拉出至少 ${MIN_BOX_WIDTH}m × ${MIN_BOX_DEPTH}m`, 'info');
        return;
      }
      commitNewWalls(boxWalls);
    },
    [commitNewWalls, material, pushToast],
  );

  const handleCommitPolylineSegment = useCallback(
    (p1: Point2D, p2: Point2D): boolean => {
      return commitNewWalls([
        {
          x1: p1.x,
          z1: p1.z,
          x2: p2.x,
          z2: p2.z,
          mat: material,
        },
      ]);
    },
    [commitNewWalls, material],
  );

  // Tiny Glade Long-Press Building Drag Relocation (rigid area-preserving move + dedicated move undo stack)
  const handleMoveRoom = useCallback(
    (roomId: string, dx: number, dz: number) => {
      const target = modelsRef.current.find((m) => m.topology.roomId === roomId);
      if (!target) return;
      const beforeArea = target.topology.area;
      const res = translateRoomWalls(target, wallsRef.current, dx, dz, cityWallsRef.current);
      if (!res.ok) {
        if (res.reason) pushToast(res.reason, 'warn');
        return;
      }
      const nextRooms = extractClosedRooms(res.nextWalls);
      // Match moved room near shifted center to preserve its plaque, floors, paint & sliders!
      const expectedCx = target.topology.bbox.centerX + res.dx;
      const expectedCz = target.topology.bbox.centerZ + res.dz;
      const movedRoom = nextRooms.find(
        (r) =>
          Math.hypot(r.bbox.centerX - expectedCx, r.bbox.centerZ - expectedCz) < 0.75,
      );
      if (!movedRoom || Math.abs(movedRoom.area - beforeArea) > 0.05) {
        pushToast('目标位置与其他墙体交叉，已取消移动以保持房屋面积不变', 'warn');
        return;
      }
      const nextBuildings: Record<string, BuildingMeta> = { ...buildingsRef.current };
      if (movedRoom.roomId !== roomId) {
        delete nextBuildings[roomId];
      }
      nextBuildings[movedRoom.roomId] = {
        ...target.meta,
        roomId: movedRoom.roomId,
      };
      const movedSel: SelectedEntity = { kind: 'building', id: movedRoom.roomId };
      selectedEntityRef.current = movedSel;
      setSelectedRoomId(movedRoom.roomId);
      setSelectedEntity(movedSel);
      // Record on independent move undo stack (does not overwrite unrelated build/paint undo history)
      const label = target.meta.customName || target.meta.plaque;
      setMoveHistory((prev) => [
        ...prev.slice(-19),
        {
          id: moveEntryIdRef.current++,
          label,
          prevRoomId: roomId,
          nextRoomId: movedRoom.roomId,
          dx: res.dx,
          dz: res.dz,
          beforeArea,
        },
      ]);
      commitAllState(res.nextWalls, nextBuildings, (prev) => prev);
      pushToast(`已将「${label}」移至新址（占地 ${beforeArea.toFixed(1)}㎡ 不变）`, 'success');
      notifyTutorialActionCompleted('long_press_move');
    },
    [commitAllState, notifyTutorialActionCompleted, pushToast],
  );

  // Dedicated Move Undo: reverts only the most recent building move back by (-dx, -dz) while keeping area & other edits intact
  const handleUndoMove = useCallback(() => {
    if (moveHistory.length === 0) return;
    const entry = moveHistory[moveHistory.length - 1];
    const currentModel = modelsRef.current.find((m) => m.topology.roomId === entry.nextRoomId);
    if (!currentModel) {
      setMoveHistory((prev) => prev.slice(0, -1));
      pushToast(`「${entry.label}」已被改动，已清理该条移屋记录`, 'info');
      return;
    }
    const res = translateRoomWalls(
      currentModel,
      wallsRef.current,
      -entry.dx,
      -entry.dz,
      cityWallsRef.current,
    );
    if (!res.ok) {
      pushToast(res.reason ?? '原址已被占用，无法撤回该次移屋', 'warn');
      return;
    }
    const restoredRooms = extractClosedRooms(res.nextWalls);
    const expectedCx = currentModel.topology.bbox.centerX + res.dx;
    const expectedCz = currentModel.topology.bbox.centerZ + res.dz;
    const restoredRoom = restoredRooms.find(
      (r) => Math.hypot(r.bbox.centerX - expectedCx, r.bbox.centerZ - expectedCz) < 0.75,
    );
    const nextBuildings: Record<string, BuildingMeta> = { ...buildingsRef.current };
    if (restoredRoom) {
      if (restoredRoom.roomId !== currentModel.topology.roomId) {
        delete nextBuildings[currentModel.topology.roomId];
      }
      nextBuildings[restoredRoom.roomId] = {
        ...currentModel.meta,
        roomId: restoredRoom.roomId,
      };
      const restoredSel: SelectedEntity = { kind: 'building', id: restoredRoom.roomId };
      selectedEntityRef.current = restoredSel;
      setSelectedRoomId(restoredRoom.roomId);
      setSelectedEntity(restoredSel);
    }
    setMoveHistory((prev) => prev.slice(0, -1));
    commitAllState(res.nextWalls, nextBuildings, (prev) => prev);
    pushToast(`已撤回「${entry.label}」的移屋（占地 ${entry.beforeArea.toFixed(1)}㎡ 不变）`, 'info');
  }, [commitAllState, moveHistory, pushToast]);

  // Tiny Glade Color & Material Brush (gated until building is repaired to intact)
  const handlePaintRoom = useCallback(
    (roomId: string, target: 'wall' | 'roof') => {
      const current = modelsRef.current.find((m) => m.topology.roomId === roomId);
      if (!current) return;
      if ((current.meta.repairState ?? 'intact') !== 'intact') {
        pushToast('该建筑尚在失修，请先修缮至「完好」再粉刷换色', 'warn');
        return;
      }
      if (target === 'wall' && current.meta.wallPaint === wallPaint) return;
      if (target === 'roof' && current.meta.roofPaint === roofPaint) return;

      pushHistory();
      const nextBuildings: Record<string, BuildingMeta> = {
        ...buildingsRef.current,
        [roomId]: {
          ...current.meta,
          ...(target === 'wall' ? { wallPaint } : { roofPaint }),
        },
      };
      commitAllState(wallsRef.current, nextBuildings, (prev) => prev);
      const now = Date.now();
      if (now - lastBrushToastAtRef.current > 650) {
        lastBrushToastAtRef.current = now;
        const label =
          target === 'wall'
            ? WALL_PAINT_PALETTE[wallPaint].label
            : ROOF_PAINT_PALETTE[roofPaint].label;
        const name = current.meta.customName || current.meta.plaque;
        pushToast(`已将「${name}」${target === 'wall' ? '墙面' : '屋瓦'}刷为「${label}」`, 'success');
      }
    },
    [commitAllState, pushHistory, pushToast, roofPaint, wallPaint],
  );

  const handleChangeWallPaintDirect = useCallback(
    (roomId: string, paint: WallPaintStyle) => {
      const current = modelsRef.current.find((m) => m.topology.roomId === roomId);
      if (!current) return;
      if ((current.meta.repairState ?? 'intact') !== 'intact') {
        pushToast('请先修缮至「完好」再更换墙面材质', 'warn');
        return;
      }
      pushHistory();
      const nextBuildings: Record<string, BuildingMeta> = {
        ...buildingsRef.current,
        [roomId]: { ...current.meta, wallPaint: paint },
      };
      commitAllState(wallsRef.current, nextBuildings, (prev) => prev);
    },
    [commitAllState, pushHistory, pushToast],
  );

  const handleChangeRoofPaintDirect = useCallback(
    (roomId: string, paint: RoofPaintStyle) => {
      const current = modelsRef.current.find((m) => m.topology.roomId === roomId);
      if (!current) return;
      if ((current.meta.repairState ?? 'intact') !== 'intact') {
        pushToast('请先修缮至「完好」再更换屋瓦材质', 'warn');
        return;
      }
      pushHistory();
      const nextBuildings: Record<string, BuildingMeta> = {
        ...buildingsRef.current,
        [roomId]: { ...current.meta, roofPaint: paint },
      };
      commitAllState(wallsRef.current, nextBuildings, (prev) => prev);
    },
    [commitAllState, pushHistory, pushToast],
  );

  const handleChangeStyleParams = useCallback(
    (
      roomId: string,
      patch: { wallHeightScale?: number; windowDensity?: number; hasChimney?: boolean },
    ) => {
      const current = modelsRef.current.find((m) => m.topology.roomId === roomId);
      if (!current) return;
      const nextBuildings: Record<string, BuildingMeta> = {
        ...buildingsRef.current,
        [roomId]: { ...current.meta, ...patch },
      };
      commitAllState(wallsRef.current, nextBuildings, (prev) => prev);
    },
    [commitAllState],
  );

  // Staged Building Repair: ruined (0%) -> repairing (50%) -> intact (100%)
  const handleRepairBuilding = useCallback(
    (roomId: string) => {
      const current = modelsRef.current.find((m) => m.topology.roomId === roomId);
      if (!current) return;
      const state = current.meta.repairState ?? 'intact';
      if (state === 'intact') return;

      const cost = current.repairStageCost;
      const isFree = infiniteCoinsRef.current;
      if (!isFree && countyRef.current.coins < cost) {
        pushToast(`金币不足！本阶段修缮需 ${cost}🪙`, 'warn');
        return;
      }

      pushHistory();
      const prof = getBuildProficiency();
      const nextState = state === 'ruined' ? 'repairing' : 'intact';
      const nextProgress = nextState === 'repairing' ? 50 : 100;

      const nextBuildings: Record<string, BuildingMeta> = {
        ...buildingsRef.current,
        [roomId]: {
          ...current.meta,
          repairState: nextState,
          repairProgress: nextProgress,
          durability: nextState === 'intact' ? 100 + prof.durabilityBonusPercent : 65,
          investedCoins: current.meta.investedCoins + cost,
        },
      };

      // When all buildings in the county reach intact, also restore collapsed courtyard walls & ruined props!
      let nextWalls = wallsRef.current;
      let nextProps = propsRef.current;
      let restoredCourtyard = false;
      if (nextState === 'intact') {
        const stillUnrepaired = modelsRef.current.some(
          (m) => m.topology.roomId !== roomId && (m.meta.repairState ?? 'intact') !== 'intact',
        );
        if (!stillUnrepaired) {
          const hasRuinedWall = nextWalls.some((w) => w.ruined);
          const hasRuinedProp = nextProps.some((p) => p.ruined);
          if (hasRuinedWall) {
            nextWalls = nextWalls.map((w) => (w.ruined ? { ...w, ruined: false } : w));
            restoredCourtyard = true;
          }
          if (hasRuinedProp) {
            nextProps = nextProps.map((p) => (p.ruined ? { ...p, ruined: false } : p));
            restoredCourtyard = true;
          }
        }
      }

      commitAllState(
        nextWalls,
        nextBuildings,
        (prev) => (isFree ? prev : { ...prev, coins: Math.max(0, prev.coins - cost) }),
        undefined,
        undefined,
        undefined,
        undefined,
        restoredCourtyard ? nextProps : undefined,
      );

      const label = current.meta.customName || current.meta.plaque;
      if (restoredCourtyard) {
        pushToast(
          isFree
            ? `「${label}」竣工完好！整座县衙院墙与庭院已焕然一新（原价 ${cost}🪙 · 测试模式免扣）`
            : `「${label}」竣工完好 (-${cost}🪙)！整座县衙院墙与庭院已焕然一新`,
          'success',
        );
      } else if (nextState === 'repairing') {
        pushToast(
          isFree
            ? `「${label}」已搭起脚手架进入修缮中（50%）· 原价 ${cost}🪙（测试模式免扣）`
            : `「${label}」已搭起脚手架进入修缮中（50%）(-${cost}🪙)`,
          'success',
        );
      } else {
        pushToast(
          isFree
            ? `「${label}」修缮竣工！破损尽去，已解锁加层与换色（原价 ${cost}🪙 · 测试模式免扣）`
            : `「${label}」修缮竣工 (-${cost}🪙)！破损尽去，已解锁加层与换色`,
          'success',
        );
      }
      notifyTutorialActionCompleted('repair_wall');
    },
    [commitAllState, notifyTutorialActionCompleted, pushHistory, pushToast],
  );

  const handleRepairAllBuildings = useCallback(() => {
    const prof = getBuildProficiency();
    const targets = modelsRef.current.filter((m) => (m.meta.repairState ?? 'intact') !== 'intact');
    if (targets.length === 0) return;

    let totalCost = 0;
    for (const m of targets) {
      const st = m.meta.repairState ?? 'intact';
      if (st === 'ruined') {
        totalCost +=
          computeRepairStageCost(m.topology.perimeter, m.meta.floors, m.meta.mat, 'ruined', prof.costMultiplier) +
          computeRepairStageCost(m.topology.perimeter, m.meta.floors, m.meta.mat, 'repairing', prof.costMultiplier);
      } else if (st === 'repairing') {
        totalCost += computeRepairStageCost(
          m.topology.perimeter,
          m.meta.floors,
          m.meta.mat,
          'repairing',
          prof.costMultiplier,
        );
      }
    }

    const isFree = infiniteCoinsRef.current;
    if (!isFree && countyRef.current.coins < totalCost) {
      pushToast(`金币不足！全部修缮共需 ${totalCost}🪙，可逐栋点选分批修缮`, 'warn');
      return;
    }

    pushHistory();
    const nextBuildings: Record<string, BuildingMeta> = { ...buildingsRef.current };
    for (const m of targets) {
      nextBuildings[m.topology.roomId] = {
        ...m.meta,
        repairState: 'intact',
        repairProgress: 100,
        durability: 100 + prof.durabilityBonusPercent,
      };
    }
    const nextWalls = wallsRef.current.map((w) => (w.ruined ? { ...w, ruined: false } : w));
    const nextProps = propsRef.current.map((p) => (p.ruined ? { ...p, ruined: false } : p));

    commitAllState(
      nextWalls,
      nextBuildings,
      (prev) => (isFree ? prev : { ...prev, coins: Math.max(0, prev.coins - totalCost) }),
      undefined,
      undefined,
      undefined,
      undefined,
      nextProps,
    );
    pushToast(
      isFree
        ? `已修缮全部 ${targets.length} 栋建筑与破损院墙！原总价 ${totalCost}🪙（测试模式免扣）`
        : `已修缮全部 ${targets.length} 栋建筑与破损院墙 (-${totalCost}🪙)`,
      'success',
    );
    notifyTutorialActionCompleted('repair_wall');
  }, [commitAllState, notifyTutorialActionCompleted, pushHistory, pushToast]);

  // S01 Plaque, Floors, Roof Override & Demolish
  const handleChangePlaque = useCallback(
    (roomId: string, plaque: PlaqueType) => {
      const current = modelsRef.current.find((m) => m.topology.roomId === roomId);
      if (!current || (current.meta.plaque === plaque && !current.meta.customName)) return;
      pushHistory();
      const nextBuildings: Record<string, BuildingMeta> = {
        ...buildingsRef.current,
        [roomId]: { ...current.meta, plaque, customName: undefined, plaqueText: undefined },
      };
      commitAllState(wallsRef.current, nextBuildings, (prev) => prev);
      pushToast(`已悬匾挂牌「${plaque}」`, 'success');
    },
    [commitAllState, pushHistory, pushToast],
  );

  const handleChangeFloors = useCallback(
    (roomId: string, delta: 1 | -1) => {
      const current = modelsRef.current.find((m) => m.topology.roomId === roomId);
      if (!current) return;
      if (delta === 1 && (current.meta.repairState ?? 'intact') !== 'intact') {
        pushToast('请先修缮至「完好」再进行加层扩建', 'warn');
        return;
      }
      const nextFloor = current.meta.floors + delta;
      if (nextFloor < MIN_FLOORS || nextFloor > MAX_FLOORS) return;

      const isFree = infiniteCoinsRef.current;
      const name = current.meta.customName || current.meta.plaque;
      if (delta === 1) {
        if (!isFree && countyRef.current.coins < current.floorUpCost) {
          pushToast(`金币不足！加层需 ${current.floorUpCost}🪙`, 'warn');
          return;
        }
        pushHistory();
        const nextBuildings: Record<string, BuildingMeta> = {
          ...buildingsRef.current,
          [roomId]: {
            ...current.meta,
            floors: nextFloor,
            investedCoins: current.meta.investedCoins + current.floorUpCost,
          },
        };
        commitAllState(wallsRef.current, nextBuildings, (prev) =>
          isFree ? prev : { ...prev, coins: Math.max(0, prev.coins - current.floorUpCost) },
        );
        pushToast(
          isFree
            ? `${name}加建至 ${nextFloor} 层 · 原价 ${current.floorUpCost}🪙（测试模式免扣）`
            : `${name}加建至 ${nextFloor} 层 (-${current.floorUpCost}🪙)`,
          'success',
        );
      } else {
        pushHistory();
        const refund = current.floorDownRefund;
        const nextBuildings: Record<string, BuildingMeta> = {
          ...buildingsRef.current,
          [roomId]: {
            ...current.meta,
            floors: nextFloor,
            investedCoins: Math.max(30, current.meta.investedCoins - refund),
          },
        };
        commitAllState(wallsRef.current, nextBuildings, (prev) =>
          isFree ? prev : { ...prev, coins: prev.coins + refund },
        );
        pushToast(
          isFree
            ? `${name}降至 ${nextFloor} 层（原可退 ${refund}🪙 · 测试模式不变动余额）`
            : `${name}降至 ${nextFloor} 层 (+${refund}🪙)`,
          'info',
        );
      }
    },
    [commitAllState, pushHistory, pushToast],
  );

  const handleChangeRoofOverride = useCallback(
    (roomId: string, roof: RoofType | null) => {
      const current = modelsRef.current.find((m) => m.topology.roomId === roomId);
      if (!current) return;
      pushHistory();
      const nextBuildings: Record<string, BuildingMeta> = {
        ...buildingsRef.current,
        [roomId]: { ...current.meta, roofOverride: roof },
      };
      commitAllState(wallsRef.current, nextBuildings, (prev) => prev);
    },
    [commitAllState, pushHistory],
  );

  const handleDemolishRoom = useCallback(
    (roomId: string) => {
      const target = modelsRef.current.find((m) => m.topology.roomId === roomId);
      if (!target) return;
      pushHistory();

      const sharedSet = new Set(target.topology.sharedWallIds);
      const removableIds = new Set(target.topology.wallIds.filter((wid) => !sharedSet.has(wid)));
      const nextWalls = wallsRef.current.filter((w) => !removableIds.has(w.id));
      const remainingRooms = extractClosedRooms(nextWalls);
      const remainingIds = new Set(remainingRooms.map((r) => r.roomId));

      let refund = 0;
      const nextBuildings: Record<string, BuildingMeta> = {};
      for (const m of modelsRef.current) {
        if (remainingIds.has(m.topology.roomId)) {
          nextBuildings[m.topology.roomId] = m.meta;
        } else {
          refund += m.demolishRefund;
        }
      }

      const isFree = infiniteCoinsRef.current;
      setSelectedRoomId(null);
      setSelectedEntity((curr) => (curr?.kind === 'building' && curr.id === roomId ? null : curr));
      commitAllState(nextWalls, nextBuildings, (prev) =>
        isFree ? prev : { ...prev, coins: prev.coins + refund },
      );
      pushToast(
        isFree
          ? `已拆除「${target.meta.plaque}」（原可退 ${refund}🪙 · 测试模式不变动余额）`
          : `已拆除「${target.meta.plaque}」，退还 ${refund}🪙`,
        'info',
      );
    },
    [commitAllState, pushHistory, pushToast],
  );

  const handleEraseWall = useCallback(
    (wallId: string) => {
      pushHistory();
      const nextWalls = wallsRef.current.filter((w) => w.id !== wallId);
      const remainingRooms = extractClosedRooms(nextWalls);
      const remainingIds = new Set(remainingRooms.map((r) => r.roomId));

      let refund = 0;
      const nextBuildings: Record<string, BuildingMeta> = {};
      for (const m of modelsRef.current) {
        if (remainingIds.has(m.topology.roomId)) {
          nextBuildings[m.topology.roomId] = m.meta;
        } else {
          refund += m.demolishRefund;
        }
      }
      if (selectedRoomId && !remainingIds.has(selectedRoomId)) {
        setSelectedRoomId(null);
        setSelectedEntity((curr) => (curr?.kind === 'building' ? null : curr));
      }
      const isFree = infiniteCoinsRef.current;
      commitAllState(nextWalls, nextBuildings, (prev) =>
        isFree ? prev : { ...prev, coins: prev.coins + refund },
      );
      pushToast(
        refund > 0
          ? isFree
            ? `墙段已拆（原可退 ${refund}🪙 · 测试模式不变动余额）`
            : `墙段已拆，退还 ${refund}🪙`
          : '已拆除墙段',
        'info',
      );
    },
    [commitAllState, pushHistory, pushToast, selectedRoomId],
  );

  // -------------------------------------------------------------------------
  // Paths, Decorative Props & Terrain Sculpting Handlers
  // -------------------------------------------------------------------------

  const handleCommitPath = useCallback(
    (points: Point2D[], style: PathStyle) => {
      if (points.length < 2) return;
      const prof = getBuildProficiency();
      const cost = computePathCost(points, style, prof.costMultiplier);
      const isFree = infiniteCoinsRef.current;
      if (!isFree && cost > countyRef.current.coins) {
        pushToast(`金币不足！铺设「${PATH_SPECS[style].label}」需 ${cost}🪙`, 'warn');
        return;
      }
      pushHistory();
      const newPath: RoadPath = {
        id: nextRoadPathId(),
        style,
        width: PATH_SPECS[style].width,
        points,
        cost,
      };
      const nextPaths = [...pathsRef.current, newPath];
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => (isFree ? prev : { ...prev, coins: Math.max(0, prev.coins - cost) }),
        undefined,
        undefined,
        undefined,
        nextPaths,
      );
      pushToast(
        isFree
          ? `已铺设「${PATH_SPECS[style].label}」· 原价 ${cost}🪙（测试模式免扣）`
          : `已铺设「${PATH_SPECS[style].label}」(-${cost}🪙)，已自动衔接邻近门阶`,
        'success',
      );
    },
    [commitAllState, pushHistory, pushToast],
  );

  const handlePlaceProp = useCallback(
    (kind: DecorPropKind, pos: Point2D, rot: number) => {
      const prof = getBuildProficiency();
      const cost = computePropCost(kind, prof.costMultiplier);
      const isFree = infiniteCoinsRef.current;
      if (!isFree && cost > countyRef.current.coins) {
        pushToast(`金币不足！放置「${PROP_SPECS[kind].label}」需 ${cost}🪙`, 'warn');
        return;
      }
      pushHistory();
      const presetScale = clampEntityScale(propPresetScalesRef.current[kind] ?? 1);
      const newProp: DecorProp = {
        id: nextDecorPropId(),
        kind,
        x: Math.round(pos.x * 100) / 100,
        z: Math.round(pos.z * 100) / 100,
        rot,
        scale: presetScale,
        elevation: 0,
        cost,
      };
      const nextProps = [...propsRef.current, newProp];
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => (isFree ? prev : { ...prev, coins: Math.max(0, prev.coins - cost) }),
        undefined,
        undefined,
        undefined,
        undefined,
        nextProps,
      );
      const scaleTag = Math.abs(presetScale - 1) > 0.01 ? `（${presetScale.toFixed(2)}×）` : '';
      pushToast(
        isFree
          ? `已安放「${PROP_SPECS[kind].label}」${scaleTag} · 原价 ${cost}🪙（测试模式免扣）`
          : `已安放「${PROP_SPECS[kind].label}」${scaleTag} (-${cost}🪙)`,
        'success',
      );
    },
    [commitAllState, pushHistory, pushToast],
  );

  const handleErasePropOrPath = useCallback(
    (pos: Point2D, propId?: string, pathId?: string) => {
      let targetPropId = propId;
      let targetPathId = pathId;
      if (!targetPropId && !targetPathId) {
        const hit = findNearestPropOrPath(pos, propsRef.current, pathsRef.current);
        if (!hit) return;
        if (hit.kind === 'prop') targetPropId = hit.id;
        else targetPathId = hit.id;
      }

      const isFree = infiniteCoinsRef.current;

      if (targetPropId) {
        const target = propsRef.current.find((p) => p.id === targetPropId);
        if (!target) return;
        const refund = computeDecorRefund(target.cost);
        pushHistory();
        const nextProps = propsRef.current.filter((p) => p.id !== targetPropId);
        setSelectedEntity((curr) =>
          curr?.kind === 'prop' && curr.id === targetPropId ? null : curr,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => (isFree ? prev : { ...prev, coins: prev.coins + refund }),
          undefined,
          undefined,
          undefined,
          undefined,
          nextProps,
        );
        pushToast(
          isFree
            ? `已移除「${PROP_SPECS[target.kind].label}」（原可退 ${refund}🪙 · 测试模式不变动余额）`
            : `已移除「${PROP_SPECS[target.kind].label}」，退还 ${refund}🪙`,
          'info',
        );
        return;
      }

      if (targetPathId) {
        const target = pathsRef.current.find((p) => p.id === targetPathId);
        if (!target) return;
        const refund = computeDecorRefund(target.cost);
        pushHistory();
        const nextPaths = pathsRef.current.filter((p) => p.id !== targetPathId);
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => (isFree ? prev : { ...prev, coins: prev.coins + refund }),
          undefined,
          undefined,
          undefined,
          nextPaths,
        );
        pushToast(
          isFree
            ? `已拆除「${PATH_SPECS[target.style].label}」（原可退 ${refund}🪙 · 测试模式不变动余额）`
            : `已拆除「${PATH_SPECS[target.style].label}」，退还 ${refund}🪙`,
          'info',
        );
      }
    },
    [commitAllState, pushHistory, pushToast],
  );

  const handleTerrainStamp = useCallback(
    (stamp: TerrainStamp, shouldPushUndo: boolean) => {
      if (shouldPushUndo) pushHistory();
      const nextStamps = [...terrainStampsRef.current.slice(-260), stamp];
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => prev,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        nextStamps,
      );
    },
    [commitAllState, pushHistory],
  );

  const handleResetTerrain = useCallback(() => {
    if (terrainStampsRef.current.length === 0) return;
    pushHistory();
    commitAllState(
      wallsRef.current,
      buildingsRef.current,
      (prev) => prev,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      [],
    );
    pushToast('已将县城山水地形恢复平整', 'info');
  }, [commitAllState, pushHistory, pushToast]);

  // -------------------------------------------------------------------------
  // City Walls & Gates Handlers (Preserved 100%)
  // -------------------------------------------------------------------------

  const handleCommitCityWallPolyline = useCallback(
    (points: Point2D[]) => {
      if (points.length < 2) return;
      const prof = getBuildProficiency();
      const segs = createPolylineCityWallSegments(points, cityWallMaterial, prof.costMultiplier);
      if (segs.length === 0) {
        pushToast('城墙段长度过短（至少 2m），已取消', 'info');
        return;
      }

      const validSegs: CityWallSegment[] = [];
      let blockedCount = 0;
      let lastReason = '';
      for (const seg of segs) {
        const col = checkCityWallCollision(seg, roomsRef.current, wallsRef.current, treesRef.current);
        if (col.blocked) {
          blockedCount++;
          if (col.reason) lastReason = col.reason;
        } else {
          validSegs.push(seg);
        }
      }

      if (validSegs.length === 0) {
        pushToast(lastReason || '城墙与既有建筑或树木重叠，已阻止修建', 'warn');
        return;
      }

      const totalCost = validSegs.reduce((s, w) => s + w.cost, 0);
      const isFree = infiniteCoinsRef.current;
      if (!isFree && totalCost > countyRef.current.coins) {
        pushToast(
          `金币不足！修建城墙需 ${totalCost}🪙，当前余 ${countyRef.current.coins}🪙`,
          'warn',
        );
        return;
      }

      pushHistory();
      const nextCityWalls = [...cityWallsRef.current, ...validSegs];
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => (isFree ? prev : { ...prev, coins: Math.max(0, prev.coins - totalCost) }),
        undefined,
        nextCityWalls,
      );
      const totalLen = validSegs.reduce((s, w) => s + cityWallLength(w), 0);
      const skipNote = blockedCount > 0 ? `（跳过重叠 ${blockedCount} 段）` : '';
      pushToast(
        isFree
          ? `筑成「${CITY_WALL_SPECS[cityWallMaterial].label}」${totalLen.toFixed(1)}m · 原价 ${totalCost}🪙（测试模式免扣）${skipNote}`
          : `筑成「${CITY_WALL_SPECS[cityWallMaterial].label}」${totalLen.toFixed(1)}m · 耗费 ${totalCost}🪙${skipNote}`,
        'success',
      );
      notifyTutorialActionCompleted('repair_wall');
    },
    [cityWallMaterial, commitAllState, notifyTutorialActionCompleted, pushHistory, pushToast],
  );

  const handleCommitCityWallRect = useCallback(
    (p1: Point2D, p2: Point2D) => {
      const prof = getBuildProficiency();
      const segs = createRectCityWallSegments(p1, p2, cityWallMaterial, prof.costMultiplier);
      if (segs.length === 0) {
        pushToast('矩形围城范围过小（需至少 6m × 6m）', 'info');
        return;
      }

      const validSegs: CityWallSegment[] = [];
      let blockedCount = 0;
      let lastReason = '';
      for (const seg of segs) {
        const col = checkCityWallCollision(seg, roomsRef.current, wallsRef.current, treesRef.current);
        if (col.blocked) {
          blockedCount++;
          if (col.reason) lastReason = col.reason;
        } else {
          validSegs.push(seg);
        }
      }

      if (validSegs.length === 0) {
        pushToast(lastReason || '围城四边均压到建筑或树木，请绕开拉框', 'warn');
        return;
      }

      const totalCost = validSegs.reduce((s, w) => s + w.cost, 0);
      const isFree = infiniteCoinsRef.current;
      if (!isFree && totalCost > countyRef.current.coins) {
        pushToast(
          `金币不足！矩形围城需 ${totalCost}🪙，当前余 ${countyRef.current.coins}🪙`,
          'warn',
        );
        return;
      }

      pushHistory();
      const nextCityWalls = [...cityWallsRef.current, ...validSegs];
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => (isFree ? prev : { ...prev, coins: Math.max(0, prev.coins - totalCost) }),
        undefined,
        nextCityWalls,
      );
      const perim = validSegs.reduce((s, w) => s + cityWallLength(w), 0);
      pushToast(
        isFree
          ? `矩形围城落成！总长 ${perim.toFixed(1)}m · 原价 ${totalCost}🪙（测试模式免扣）${blockedCount > 0 ? `（跳过 ${blockedCount} 边）` : ''}`
          : `矩形围城落成！总长 ${perim.toFixed(1)}m · 耗费 ${totalCost}🪙${blockedCount > 0 ? `（跳过 ${blockedCount} 边）` : ''}`,
        'success',
      );
      notifyTutorialActionCompleted('repair_wall');
    },
    [cityWallMaterial, commitAllState, notifyTutorialActionCompleted, pushHistory, pushToast],
  );

  const handleEraseCityWall = useCallback(
    (wallId: string) => {
      const target = cityWallsRef.current.find((w) => w.id === wallId);
      if (!target) return;
      const attachedGates = cityGatesRef.current.filter((g) => g.wallId === wallId);
      const totalRefund =
        computeCityWallRefund(target.cost) +
        attachedGates.reduce((s, g) => s + computeCityGateRefund(g.cost), 0);

      pushHistory();
      const nextCityWalls = cityWallsRef.current.filter((w) => w.id !== wallId);
      const nextCityGates = cityGatesRef.current.filter((g) => g.wallId !== wallId);
      if (selectedGateId && attachedGates.some((g) => g.id === selectedGateId)) setSelectedGateId(null);
      if (movingGateId && attachedGates.some((g) => g.id === movingGateId)) setMovingGateId(null);
      setSelectedEntity((curr) => {
        if (!curr) return null;
        if (curr.kind === 'city_wall' && curr.id === wallId) return null;
        if (curr.kind === 'city_gate' && attachedGates.some((g) => g.id === curr.id)) return null;
        return curr;
      });
      const isFree = infiniteCoinsRef.current;
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => (isFree ? prev : { ...prev, coins: prev.coins + totalRefund }),
        undefined,
        nextCityWalls,
        nextCityGates,
      );
      pushToast(
        isFree
          ? `已拆除城墙段（原可退 ${totalRefund}🪙 · 测试模式不变动余额）`
          : `已拆除城墙段，退还 ${totalRefund}🪙`,
        'info',
      );
    },
    [commitAllState, movingGateId, pushHistory, pushToast, selectedGateId],
  );

  const handlePlaceOrMoveGate = useCallback(
    (cand: GateSnapCandidate) => {
      if (!cand.valid) {
        pushToast(cand.reason ?? '此处无法开设城门', 'warn');
        return;
      }

      if (movingGateId) {
        const targetGate = cityGatesRef.current.find((g) => g.id === movingGateId);
        if (!targetGate) {
          setMovingGateId(null);
          return;
        }
        pushHistory();
        const nextCityGates = cityGatesRef.current.map((g) =>
          g.id === movingGateId
            ? { ...g, wallId: cand.wallId, t: cand.t, x: cand.x, z: cand.z, angle: cand.angle, mat: cand.mat }
            : g,
        );
        setMovingGateId(null);
        setSelectedGateId(targetGate.id);
        setSelectedEntity({ kind: 'city_gate', id: targetGate.id });
        commitAllState(wallsRef.current, buildingsRef.current, (prev) => prev, undefined, undefined, nextCityGates);
        pushToast(`已将「${targetGate.name}」迁至新位，原墙已复原`, 'success');
        return;
      }

      const prof = getBuildProficiency();
      const cost = computeCityGateCost(cand.mat, prof.costMultiplier);
      const isFree = infiniteCoinsRef.current;
      if (!isFree && cost > countyRef.current.coins) {
        pushToast(`金币不足！开设城门需 ${cost}🪙`, 'warn');
        return;
      }

      pushHistory();
      const newName = pickNextGateName(cityGatesRef.current);
      const newGate: CityGate = {
        id: nextCityGateId(),
        wallId: cand.wallId,
        t: cand.t,
        x: cand.x,
        z: cand.z,
        angle: cand.angle,
        width: DEFAULT_GATE_WIDTH,
        name: newName,
        isOpen: true,
        mat: cand.mat,
        cost,
      };
      const nextCityGates = [...cityGatesRef.current, newGate];
      setSelectedRoomId(null);
      setSelectedGateId(newGate.id);
      setSelectedEntity({ kind: 'city_gate', id: newGate.id });
      setInspectorTab('primary');
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => (isFree ? prev : { ...prev, coins: Math.max(0, prev.coins - cost) }),
        undefined,
        undefined,
        nextCityGates,
      );
      pushToast(
        isFree
          ? `「${newName}」城门楼落成 · 原价 ${cost}🪙（测试模式免扣）`
          : `「${newName}」城门楼落成 (-${cost}🪙)`,
        'success',
      );
    },
    [commitAllState, movingGateId, pushHistory, pushToast],
  );

  const handleRenameGate = useCallback(
    (gateId: string, name: string) => {
      const cleaned = name.trim().slice(0, 6);
      if (!cleaned) return;
      const nextCityGates = cityGatesRef.current.map((g) =>
        g.id === gateId ? { ...g, name: cleaned } : g,
      );
      commitAllState(wallsRef.current, buildingsRef.current, (prev) => prev, undefined, undefined, nextCityGates);
      pushToast(`城门匾额已题名「${cleaned}」`, 'success');
    },
    [commitAllState, pushToast],
  );

  const handleToggleGateOpen = useCallback(
    (gateId: string) => {
      const target = cityGatesRef.current.find((g) => g.id === gateId);
      if (!target) return;
      const nextOpen = !target.isOpen;
      const nextCityGates = cityGatesRef.current.map((g) =>
        g.id === gateId ? { ...g, isOpen: nextOpen } : g,
      );
      commitAllState(wallsRef.current, buildingsRef.current, (prev) => prev, undefined, undefined, nextCityGates);
      pushToast(`「${target.name}」双扇木门已${nextOpen ? '开启' : '关闭'}`, 'info');
    },
    [commitAllState, pushToast],
  );

  const handleDemolishGate = useCallback(
    (gateId: string) => {
      const target = cityGatesRef.current.find((g) => g.id === gateId);
      if (!target) return;
      const refund = computeCityGateRefund(target.cost);
      pushHistory();
      const nextCityGates = cityGatesRef.current.filter((g) => g.id !== gateId);
      setSelectedGateId(null);
      setSelectedEntity((curr) => (curr?.kind === 'city_gate' && curr.id === gateId ? null : curr));
      if (movingGateId === gateId) setMovingGateId(null);
      const isFree = infiniteCoinsRef.current;
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => (isFree ? prev : { ...prev, coins: prev.coins + refund }),
        undefined,
        undefined,
        nextCityGates,
      );
      pushToast(
        isFree
          ? `已拆除「${target.name}」，墙段已复原（原可退 ${refund}🪙 · 测试模式不变动余额）`
          : `已拆除「${target.name}」，墙段已复原 (+${refund}🪙)`,
        'info',
      );
    },
    [commitAllState, movingGateId, pushHistory, pushToast],
  );

  // -------------------------------------------------------------------------
  // Greening / Trees Handlers (Preserved 100%)
  // -------------------------------------------------------------------------

  const handlePlantSingleTree = useCallback(
    (p: Point2D) => {
      const prof = getBuildProficiency();
      const species = brushConfig.species;
      const cfg = TREE_SPECIES_CONFIGS[species];
      const isFree = infiniteCoinsRef.current;
      const presetScale = clampEntityScale(treePresetScalesRef.current[species] ?? 1);
      const res = plantSingleTree(
        p,
        species,
        treesRef.current,
        wallsRef.current,
        roomsRef.current,
        isFree ? Number.MAX_SAFE_INTEGER : countyRef.current.coins,
        prof.costMultiplier,
        cityWallsRef.current,
        presetScale,
      );
      if (res.blockedByStructure > 0) {
        pushToast('此处压在建筑或城墙上，已跳过种植', 'warn');
        return;
      }
      if (res.blockedByTree > 0) return;
      if (!isFree && res.outOfCoins) {
        pushToast(`金币不足！植「${cfg.label}」需 ${computeTreeCost(species, prof.costMultiplier)}🪙`, 'warn');
        return;
      }
      if (res.added.length > 0) {
        pushHistory();
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => (isFree ? prev : { ...prev, coins: Math.max(0, prev.coins - res.totalCost) }),
          [...treesRef.current, ...res.added],
        );
        notifyTutorialActionCompleted('plant_tree');
      }
    },
    [brushConfig.species, commitAllState, notifyTutorialActionCompleted, pushHistory, pushToast],
  );

  const handlePlantBrushStroke = useCallback(
    (center: Point2D) => {
      const prof = getBuildProficiency();
      const species = brushConfig.species;
      const cfg = TREE_SPECIES_CONFIGS[species];
      const isFree = infiniteCoinsRef.current;
      const presetScale = clampEntityScale(treePresetScalesRef.current[species] ?? 1);
      const res = plantBrushTrees(
        center,
        brushConfig.radius,
        brushConfig.density,
        species,
        treesRef.current,
        wallsRef.current,
        roomsRef.current,
        isFree ? Number.MAX_SAFE_INTEGER : countyRef.current.coins,
        prof.costMultiplier,
        cityWallsRef.current,
        presetScale,
      );
      const now = Date.now();
      const canToast = now - lastBrushToastAtRef.current > 1000;
      if (res.added.length > 0) {
        pushHistory();
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => (isFree ? prev : { ...prev, coins: Math.max(0, prev.coins - res.totalCost) }),
          [...treesRef.current, ...res.added],
        );
        if (canToast) {
          lastBrushToastAtRef.current = now;
          pushToast(
            isFree
              ? `植「${cfg.label}」+${res.added.length} 棵 · 原价 ${res.totalCost}🪙（测试模式免扣）`
              : `植「${cfg.label}」+${res.added.length} 棵 (-${res.totalCost}🪙)`,
            'success',
          );
        }
        notifyTutorialActionCompleted('plant_tree');
      } else if (!isFree && res.outOfCoins && canToast) {
        lastBrushToastAtRef.current = now;
        pushToast(`金币不足！无法继续植树`, 'warn');
      }
    },
    [
      brushConfig.density,
      brushConfig.radius,
      brushConfig.species,
      commitAllState,
      notifyTutorialActionCompleted,
      pushHistory,
      pushToast,
    ],
  );

  const handlePlantAvenue = useCallback(
    (start: Point2D, end: Point2D) => {
      const prof = getBuildProficiency();
      const species = brushConfig.species;
      const cfg = TREE_SPECIES_CONFIGS[species];
      const isFree = infiniteCoinsRef.current;
      const presetScale = clampEntityScale(treePresetScalesRef.current[species] ?? 1);
      const res = plantAvenueTrees(
        start,
        end,
        brushConfig.avenueSpacing,
        species,
        treesRef.current,
        wallsRef.current,
        roomsRef.current,
        isFree ? Number.MAX_SAFE_INTEGER : countyRef.current.coins,
        prof.costMultiplier,
        cityWallsRef.current,
        presetScale,
      );
      if (res.added.length > 0) {
        pushHistory();
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => (isFree ? prev : { ...prev, coins: Math.max(0, prev.coins - res.totalCost) }),
          [...treesRef.current, ...res.added],
        );
        pushToast(
          isFree
            ? `沿线栽植「${cfg.label}」${res.added.length} 棵 · 原价 ${res.totalCost}🪙（测试模式免扣）`
            : `沿线栽植「${cfg.label}」${res.added.length} 棵 (-${res.totalCost}🪙)`,
          'success',
        );
        notifyTutorialActionCompleted('plant_tree');
      } else if (!isFree && res.outOfCoins) {
        pushToast(`金币不足！行道树需 ${computeTreeCost(species, prof.costMultiplier)}🪙/棵`, 'warn');
      }
    },
    [
      brushConfig.avenueSpacing,
      brushConfig.species,
      commitAllState,
      notifyTutorialActionCompleted,
      pushHistory,
      pushToast,
    ],
  );

  const handleEraseTrees = useCallback(
    (center: Point2D, radius: number) => {
      const res = eraseTreesInRadius(center, radius, treesRef.current);
      if (res.removed.length === 0) return;
      const removedIds = new Set(res.removed.map((t) => t.id));
      setSelectedEntity((curr) => (curr?.kind === 'tree' && removedIds.has(curr.id) ? null : curr));
      const isFree = infiniteCoinsRef.current;
      pushHistory();
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => (isFree ? prev : { ...prev, coins: prev.coins + res.refundCoins }),
        res.remaining,
      );
      const now = Date.now();
      if (now - lastBrushToastAtRef.current > 900) {
        lastBrushToastAtRef.current = now;
        pushToast(
          isFree
            ? `已铲除 ${res.removed.length} 棵树（原可退 ${res.refundCoins}🪙 · 测试模式不变动余额）`
            : `已铲除 ${res.removed.length} 棵树 (+${res.refundCoins}🪙)`,
          'info',
        );
      }
    },
    [commitAllState, pushHistory, pushToast],
  );

  // -------------------------------------------------------------------------
  // Full Undo & Redo
  // -------------------------------------------------------------------------

  const handleUndo = useCallback(() => {
    if (history.length === 0) return;
    const snap = history[history.length - 1];
    const currentSnap = makeCurrentSnapshot();
    const isFree = infiniteCoinsRef.current;
    setHistory((prev) => prev.slice(0, -1));
    setFuture((prev) => [...prev.slice(-29), currentSnap]);
    setSelectedRoomId(null);
    setSelectedGateId(null);
    setSelectedEntity(null);
    setMovingGateId(null);
    commitAllState(
      snap.walls,
      snap.buildings,
      (prev) => (isFree ? prev : { ...prev, coins: snap.coins }),
      snap.trees,
      snap.cityWalls,
      snap.cityGates,
      snap.paths,
      snap.props,
      snap.terrainStamps,
      undefined,
      undefined,
      undefined,
      undefined,
      snap.cityTowerOverrides,
      snap.extraCityTowers,
    );
    pushToast('已撤销上一步', 'info');
    notifyTutorialActionCompleted('undo_action');
  }, [commitAllState, history, makeCurrentSnapshot, notifyTutorialActionCompleted, pushToast]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const snap = future[future.length - 1];
    const currentSnap = makeCurrentSnapshot();
    const isFree = infiniteCoinsRef.current;
    setFuture((prev) => prev.slice(0, -1));
    setHistory((prev) => [...prev.slice(-29), currentSnap]);
    setSelectedRoomId(null);
    setSelectedGateId(null);
    setSelectedEntity(null);
    setMovingGateId(null);
    commitAllState(
      snap.walls,
      snap.buildings,
      (prev) => (isFree ? prev : { ...prev, coins: snap.coins }),
      snap.trees,
      snap.cityWalls,
      snap.cityGates,
      snap.paths,
      snap.props,
      snap.terrainStamps,
      undefined,
      undefined,
      undefined,
      undefined,
      snap.cityTowerOverrides,
      snap.extraCityTowers,
    );
    pushToast('已重做上一步', 'info');
  }, [commitAllState, future, makeCurrentSnapshot, pushToast]);

  // Resolve owning dock tab for any DrawTool so programmatic/keyboard switches stay synced
  const resolveDockTabForTool = useCallback((nextTool: DrawTool): DockTab => {
    if (
      nextTool === 'box' ||
      nextTool === 'polyline' ||
      nextTool === 'select' ||
      nextTool === 'erase' ||
      nextTool === 'pan'
    ) {
      return 'house';
    }
    if (nextTool.startsWith('path_') || nextTool.startsWith('prop_')) {
      return 'path_prop';
    }
    if (nextTool === 'paint_wall' || nextTool === 'paint_roof') {
      return 'paint';
    }
    if (nextTool.startsWith('terrain_') || nextTool.startsWith('tree_')) {
      return 'terrain';
    }
    return 'citywall';
  }, []);

  // Single authoritative mode switcher used by buttons, dock tabs, tutorials, and keyboard shortcuts
  const activateTool = useCallback(
    (
      nextTool: DrawTool,
      opts?: { keepSelection?: boolean; openDock?: boolean; keepMovingGate?: boolean },
    ) => {
      if (nextTool !== 'select' && nextTool !== 'pan') {
        lastBuildToolRef.current = nextTool;
        const owningTab = resolveDockTabForTool(nextTool);
        setDockTab(owningTab);
      }
      setTool(nextTool);
      if (opts?.openDock) {
        setDockCollapsed(false);
      }
      if (!opts?.keepMovingGate && nextTool !== 'cw_gate') {
        setMovingGateId(null);
      }
      if (!opts?.keepSelection && nextTool !== 'select' && nextTool !== 'cw_gate') {
        setSelectedRoomId(null);
        setSelectedGateId(null);
        setSelectedEntity(null);
        selectionBaselineRef.current = null;
        setHasSelectionEdits(false);
      }
      viewportRef.current?.cancelActiveDraft();
    },
    [resolveDockTabForTool],
  );

  // Keyboard shortcuts: Ctrl/Cmd+Z undo, Ctrl/Cmd+Y or Shift+Z redo, H hide dock, Esc deselect, 1-4 / B P V C E quick tool switch
  // Note: Arrow keys & WASD are dedicated to smooth 2D/3D panning (zero conflict with B/P/V/C/E/H)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable)
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'escape') {
          if (selectedEntityRef.current) {
            setSelectedRoomId(null);
            setSelectedGateId(null);
            setSelectedEntity(null);
            selectionBaselineRef.current = null;
            setHasSelectionEdits(false);
          } else if (savePopoverOpen) {
            setSavePopoverOpen(false);
          } else if (atmosphereOpen) {
            setAtmosphereOpen(false);
          }
        } else if (key === 'h') {
          setDockCollapsed((c) => !c);
        } else if (key === 'b' || key === '1') {
          activateTool('box');
        } else if (key === 'p' || key === '2') {
          activateTool('polyline');
        } else if (key === 'v' || key === '3') {
          activateTool('select', { keepSelection: true });
        } else if (key === 'c') {
          activateTool('paint_wall', { openDock: true });
        } else if (key === 'e' || key === '4') {
          activateTool('erase', { openDock: true });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activateTool, atmosphereOpen, handleRedo, handleUndo, savePopoverOpen]);

  const handleClearWorkbench = useCallback(() => {
    if (!confirmClearAll) {
      setConfirmClearAll(true);
      window.setTimeout(() => setConfirmClearAll(false), 3500);
      return;
    }
    setConfirmClearAll(false);
    const totalRefund =
      models.reduce((s, m) => s + m.demolishRefund, 0) +
      trees.reduce((s, t) => s + computeTreeRefund(t.cost), 0) +
      cityWalls.reduce((s, w) => s + computeCityWallRefund(w.cost), 0) +
      cityGates.reduce((s, g) => s + computeCityGateRefund(g.cost), 0) +
      paths.reduce((s, p) => s + computeDecorRefund(p.cost), 0) +
      props.reduce((s, p) => s + computeDecorRefund(p.cost), 0);

    const isFree = infiniteCoinsRef.current;
    pushHistory();
    setMoveHistory([]);
    setSelectedRoomId(null);
    setSelectedGateId(null);
    setSelectedEntity(null);
    setMovingGateId(null);
    commitAllState(
      [],
      {},
      (prev) => (isFree ? prev : { ...prev, coins: prev.coins + totalRefund }),
      [],
      [],
      [],
      [],
      [],
      [],
      undefined,
      undefined,
      undefined,
      undefined,
      {},
      [],
    );
    setDrawerOpen(false);
    pushToast(
      totalRefund > 0
        ? isFree
          ? `已清空全城（原可退 ${totalRefund}🪙 · 测试模式不变动余额）`
          : `已清空全城，退还 ${totalRefund}🪙`
        : '已清空地基',
      'info',
    );
  }, [cityGates, cityWalls, commitAllState, confirmClearAll, models, paths, props, pushHistory, pushToast, trees]);

  const handleResetRuinedYamen = useCallback(() => {
    if (!confirmResetYamen) {
      setConfirmResetYamen(true);
      window.setTimeout(() => setConfirmResetYamen(false), 3500);
      return;
    }
    setConfirmResetYamen(false);
    pushHistory();
    setMoveHistory([]);
    const starter = buildRuinedYamenCompound();
    setSelectedRoomId(null);
    setSelectedGateId(null);
    setSelectedEntity(null);
    setMovingGateId(null);
    commitAllState(
      starter.walls,
      starter.buildings,
      (prev) => prev,
      starter.trees,
      [],
      [],
      starter.paths,
      starter.props,
      starter.terrainStamps,
      undefined,
      undefined,
      undefined,
      undefined,
      {},
      [],
    );
    setDrawerOpen(false);
    viewportRef.current?.resetCamera();
    pushToast('已重置为残破县衙开局（12 栋坐北朝南古衙建筑待修缮）', 'success');
  }, [commitAllState, confirmResetYamen, pushHistory, pushToast]);

  // Enhanced Cozy Tiny Glade Demo County (houses + paint + river + bridge + flagstone road + props + trees + city walls & gates!)
  const handleLoadDemoCourtyard = useCallback(() => {
    const demoWalls = buildDemoCourtyardWalls();
    const demoRooms = extractClosedRooms(demoWalls);
    const prof = getBuildProficiency();
    const demoMeta: Record<string, BuildingMeta> = {};

    demoRooms.forEach((r) => {
      const inferredMat = inferRoomMaterial(r, demoWalls, 'brick');
      let plaque: PlaqueType = '民房';
      let floors = 1;
      let wallP: WallPaintStyle = 'white_plaster';
      let roofP: RoofPaintStyle = 'dark_tile';
      let hasChimney = true;
      if (r.isOrthogonalL) {
        plaque = '学堂';
        floors = 2;
        wallP = 'white_plaster';
        roofP = 'moss_tile';
        hasChimney = false;
      } else if (r.sharedWallIds.length > 0 && Math.min(r.bbox.width, r.bbox.depth) <= 2.5) {
        plaque = '茶馆';
        floors = 1;
        wallP = 'timber';
        roofP = 'thatch';
      } else if (Math.abs(r.bbox.width - r.bbox.depth) < 0.5) {
        plaque = '医馆';
        floors = 1;
        wallP = 'vermilion';
        roofP = 'glazed_ochre';
        hasChimney = false;
      } else {
        plaque = '民房';
        floors = 2;
        wallP = 'blue_brick';
        roofP = 'dark_tile';
      }
      demoMeta[r.roomId] = {
        roomId: r.roomId,
        plaque,
        floors,
        mat: inferredMat,
        roofOverride: null,
        wallPaint: wallP,
        roofPaint: roofP,
        wallHeightScale: 1.0,
        windowDensity: 2,
        hasChimney,
        investedCoins: computeRoomBaseCost(r.perimeter, inferredMat, prof.costMultiplier),
        createdAt: Date.now(),
        durability: 100 + prof.durabilityBonusPercent,
      };
    });

    const demoTreeSpots: Array<{ x: number; z: number; species: TreeSpecies; scale: number; rot: number }> = [
      { x: -13.5, z: -7.5, species: 'pine', scale: 1.15, rot: 0.4 },
      { x: -12.0, z: 5.5, species: 'willow', scale: 1.08, rot: 1.2 },
      { x: -7.5, z: 10.5, species: 'willow', scale: 1.12, rot: 2.1 },
      { x: 6.5, z: 10.5, species: 'willow', scale: 1.1, rot: 3.1 },
      { x: 13.0, z: 6.0, species: 'ginkgo', scale: 1.24, rot: 1.9 },
      { x: 13.5, z: -4.5, species: 'ginkgo', scale: 1.14, rot: 4.2 },
      { x: 7.5, z: -9.5, species: 'peach', scale: 1.04, rot: 2.7 },
      { x: -3.5, z: -9.5, species: 'pine', scale: 1.18, rot: 5.1 },
      { x: -13.5, z: 0.5, species: 'peach', scale: 0.96, rot: 1.5 },
      { x: -10.5, z: 24.5, species: 'willow', scale: 1.16, rot: 0.9 },
      { x: 11.5, z: 25.0, species: 'peach', scale: 1.06, rot: 2.4 },
    ];
    const demoTrees: TreeItem[] = demoTreeSpots.map((t, idx) => ({
      id: `demo_t_${idx}_${Date.now().toString(36)}`,
      x: t.x,
      z: t.z,
      species: t.species,
      scale: t.scale,
      rot: t.rot,
      cost: computeTreeCost(t.species, prof.costMultiplier),
    }));

    const demoCityWalls = createRectCityWallSegments(
      { x: -22, z: -18 },
      { x: 22, z: 18 },
      'brick',
      prof.costMultiplier,
    );
    const gateCost = computeCityGateCost('brick', prof.costMultiplier);
    const southWall = demoCityWalls[2];
    const eastWall = demoCityWalls[1];
    const demoCityGates: CityGate[] = [
      {
        id: nextCityGateId(),
        wallId: southWall.id,
        t: 0.5,
        x: 0,
        z: 18,
        angle: Math.atan2(southWall.z2 - southWall.z1, southWall.x2 - southWall.x1),
        width: DEFAULT_GATE_WIDTH,
        name: '安定门',
        isOpen: true,
        mat: 'brick',
        cost: gateCost,
      },
      {
        id: nextCityGateId(),
        wallId: eastWall.id,
        t: 0.5,
        x: 22,
        z: 0,
        angle: Math.atan2(eastWall.z2 - eastWall.z1, eastWall.x2 - eastWall.x1),
        width: DEFAULT_GATE_WIDTH,
        name: '永宁门',
        isOpen: false,
        mat: 'brick',
        cost: gateCost,
      },
    ];

    // Scenic flagstone main avenue + gentle moat creek outside South Gate + arched stone bridge + archway + lanterns & lions
    const demoPaths: RoadPath[] = [
      {
        id: nextRoadPathId(),
        style: 'flagstone',
        width: 2.6,
        points: [
          { x: 0, z: 33 },
          { x: 0, z: 18 },
          { x: 0, z: 6 },
          { x: 0, z: -6 },
        ],
        cost: 60,
      },
      {
        id: nextRoadPathId(),
        style: 'dirt',
        width: 2.0,
        points: [
          { x: 0, z: 2.5 },
          { x: 9.5, z: 1.5 },
          { x: 22, z: 0 },
        ],
        cost: 24,
      },
    ];

    const demoTerrainStamps: TerrainStamp[] = [
      // Gentle moat stream flowing east-west outside the South Gate
      { id: nextTerrainStampId(), x: -24, z: 26, radius: 6.5, strength: 1.25, kind: 'river' },
      { id: nextTerrainStampId(), x: -16, z: 25.5, radius: 6.0, strength: 1.25, kind: 'river' },
      { id: nextTerrainStampId(), x: -8, z: 25.2, radius: 5.8, strength: 1.25, kind: 'river' },
      { id: nextTerrainStampId(), x: 0, z: 25.5, radius: 5.8, strength: 1.25, kind: 'river' },
      { id: nextTerrainStampId(), x: 8, z: 25.8, radius: 6.0, strength: 1.25, kind: 'river' },
      { id: nextTerrainStampId(), x: 16, z: 26.2, radius: 6.2, strength: 1.25, kind: 'river' },
      { id: nextTerrainStampId(), x: 24, z: 27, radius: 6.5, strength: 1.25, kind: 'river' },
      // Soft scenic hill behind north wall
      { id: nextTerrainStampId(), x: -18, z: -32, radius: 14, strength: 3.4, kind: 'raise' },
      { id: nextTerrainStampId(), x: 14, z: -34, radius: 16, strength: 4.1, kind: 'raise' },
    ];

    const demoProps: DecorProp[] = [
      { id: nextDecorPropId(), kind: 'bridge', x: 0, z: 25.5, rot: Math.PI / 2, scale: 1.15, cost: 48 },
      { id: nextDecorPropId(), kind: 'arch', x: 0, z: 11.5, rot: 0, scale: 1, cost: 42 },
      { id: nextDecorPropId(), kind: 'lion', x: -3.2, z: 21.2, rot: 0, scale: 1, cost: 26 },
      { id: nextDecorPropId(), kind: 'lion', x: 3.2, z: 21.2, rot: 0, scale: 1, cost: 26 },
      { id: nextDecorPropId(), kind: 'lantern', x: -2.6, z: 7.5, rot: 0, scale: 1, cost: 12 },
      { id: nextDecorPropId(), kind: 'lantern', x: 2.6, z: 7.5, rot: Math.PI, scale: 1, cost: 12 },
      { id: nextDecorPropId(), kind: 'fence', x: -10.5, z: 7.8, rot: 0.15, scale: 1, cost: 8 },
    ];

    pushHistory();
    setSelectedRoomId(null);
    setSelectedGateId(null);
    setSelectedEntity(null);
    setMovingGateId(null);
    commitAllState(
      demoWalls,
      demoMeta,
      (prev) => prev,
      demoTrees,
      demoCityWalls,
      demoCityGates,
      demoPaths,
      demoProps,
      demoTerrainStamps,
      undefined,
      undefined,
      undefined,
      undefined,
      {},
      [],
    );
    viewportRef.current?.resetCamera();
    pushToast('示范古风县城落成！含四顶粉墙黛瓦、护城溪与石拱桥、牌坊灯笼与青砖城垣', 'success');
  }, [commitAllState, pushHistory, pushToast]);

  const forbiddenCityAccess = useMemo(
    () =>
      evaluateBlueprintAccess(
        FORBIDDEN_CITY_BLUEPRINT,
        blueprintProgress,
        county.coins,
        infiniteCoinsMode,
      ),
    [blueprintProgress, county.coins, infiniteCoinsMode],
  );

  const forbiddenCityStatusText = useMemo(() => {
    if (forbiddenCityAccess.mode === 'unlocked_free') return '已解锁 · 免费重建';
    if (forbiddenCityAccess.mode === 'trial_free') return '第一幕赠礼 · 免费体验';
    if (infiniteCoinsMode) return '原价 1,200🪙 · 免扣';
    return '1,200🪙 解锁';
  }, [forbiddenCityAccess.mode, infiniteCoinsMode]);

  useEffect(() => {
    return () => {
      if (blueprintLockTimerRef.current !== null) {
        window.clearTimeout(blueprintLockTimerRef.current);
      }
    };
  }, []);

  const handleApplyForbiddenCityBlueprint = useCallback(() => {
    if (isApplyingBlueprintRef.current) return;

    const latestProgress = loadBlueprintProgress();
    const access = evaluateBlueprintAccess(
      FORBIDDEN_CITY_BLUEPRINT,
      latestProgress,
      countyRef.current.coins,
      infiniteCoinsRef.current,
    );

    if (!access.canApplyNow) {
      pushToast(
        `金币不足（需 ${FORBIDDEN_CITY_BLUEPRINT.unlockPolicy.unlockCostCoins.toLocaleString()}🪙）`,
        'warn',
      );
      return;
    }

    isApplyingBlueprintRef.current = true;
    setIsApplyingBlueprint(true);
    if (blueprintLockTimerRef.current !== null) {
      window.clearTimeout(blueprintLockTimerRef.current);
    }
    blueprintLockTimerRef.current = window.setTimeout(() => {
      isApplyingBlueprintRef.current = false;
      setIsApplyingBlueprint(false);
      blueprintLockTimerRef.current = null;
    }, 600);

    const prof = getBuildProficiency();
    const compiled = compileBlueprintToWorkspace(FORBIDDEN_CITY_BLUEPRINT, prof.costMultiplier);
    const deductCoins = infiniteCoinsRef.current ? 0 : access.effectiveCostCoins;

    // Atomic single-step Undo snapshot before replacing the scene
    pushHistory();
    setSelectedRoomId(null);
    setSelectedGateId(null);
    setSelectedEntity(null);
    setMovingGateId(null);
    setConfirmClearAll(false);
    setConfirmResetYamen(false);

    commitAllState(
      compiled.walls,
      compiled.buildings,
      (prev) => ({
        ...prev,
        coins: Math.max(0, prev.coins - deductCoins),
      }),
      compiled.trees,
      compiled.cityWalls,
      compiled.cityGates,
      compiled.paths,
      compiled.props,
      compiled.terrainStamps,
      undefined,
      undefined,
      undefined,
      undefined,
      compiled.cityTowerOverrides,
      [],
    );

    // Persist trial / unlock status independently in yamenAct2BlueprintsV1
    const nextProgress: BlueprintProgress = {
      unlocked: [...latestProgress.unlocked],
      trialUsed: { ...latestProgress.trialUsed },
    };
    if (access.mode === 'trial_free') {
      nextProgress.trialUsed[FORBIDDEN_CITY_BLUEPRINT.id] = true;
      saveBlueprintProgress(nextProgress);
      setBlueprintProgress(nextProgress);
    } else if (access.mode === 'unlock_paid' && !infiniteCoinsRef.current) {
      if (!nextProgress.unlocked.includes(FORBIDDEN_CITY_BLUEPRINT.id)) {
        nextProgress.unlocked.push(FORBIDDEN_CITY_BLUEPRINT.id);
      }
      saveBlueprintProgress(nextProgress);
      setBlueprintProgress(nextProgress);
    }

    setBlueprintModalOpen(false);
    setDrawerOpen(false);
    viewportRef.current?.focusCameraPose({ x: 0, y: 44, z: 62 }, { x: 0, y: 0, z: -4 });

    if (access.mode === 'unlocked_free') {
      pushToast('已免费重建《梦境沙盘·微型故宫》！点选任意殿宇或饰品均可微调，Ctrl+Z 可一键撤销', 'success');
    } else if (access.mode === 'trial_free') {
      pushToast('已使用第一幕免费体验权铺设《梦境沙盘·微型故宫》！右上角「撤销」可一键还原', 'success');
    } else if (infiniteCoinsRef.current) {
      pushToast(
        '《梦境沙盘·微型故宫》铺设完成！（原价 1,200🪙 · 测试模式免扣，可随时 Ctrl+Z 撤销）',
        'success',
      );
    } else {
      pushToast(
        `已永久解锁并铺设《梦境沙盘·微型故宫》(-${deductCoins.toLocaleString()}🪙)，日后可免费重建`,
        'success',
      );
    }
  }, [commitAllState, pushHistory, pushToast]);

  // -------------------------------------------------------------------------
  // Unified Entity Selection & 6-Action Transform Fine-Tune Handlers (Features A + B)
  // -------------------------------------------------------------------------

  const handleSelectEntity = useCallback(
    (entity: SelectedEntity | null) => {
      setSelectedEntity(entity);
      if (!entity) {
        setSelectedRoomId(null);
        setSelectedGateId(null);
        setMovingGateId(null);
        selectionBaselineRef.current = null;
        setHasSelectionEdits(false);
        return;
      }
      const prevBase = selectionBaselineRef.current?.entity;
      if (!prevBase || prevBase.kind !== entity.kind || prevBase.id !== entity.id) {
        selectionBaselineRef.current = {
          entity,
          snapshot: makeCurrentSnapshot(),
        };
        setHasSelectionEdits(false);
      }
      if (entity.kind === 'building') {
        setSelectedRoomId(entity.id);
        setSelectedGateId(null);
        setInspectorTab('primary');
        const picked = modelsRef.current.find((m) => m.topology.roomId === entity.id);
        if (picked && (picked.meta.repairState ?? 'intact') !== 'intact') {
          maybeTriggerPreActionHint('repair_wall');
        }
      } else if (entity.kind === 'city_gate') {
        setSelectedGateId(entity.id);
        setSelectedRoomId(null);
        setInspectorTab('primary');
      } else {
        setSelectedRoomId(null);
        setSelectedGateId(null);
      }
    },
    [makeCurrentSnapshot, maybeTriggerPreActionHint],
  );

  const handleRevertSelectedTransform = useCallback(() => {
    const baseline = selectionBaselineRef.current;
    if (!baseline) return;
    const snap = baseline.snapshot;
    commitAllState(
      snap.walls,
      snap.buildings,
      (prev) => ({ ...prev, coins: snap.coins }),
      snap.trees,
      snap.cityWalls,
      snap.cityGates,
      snap.paths,
      snap.props,
      snap.terrainStamps,
      undefined,
      undefined,
      undefined,
      undefined,
      snap.cityTowerOverrides,
      snap.extraCityTowers,
    );
    setSelectedEntity(baseline.entity);
    if (baseline.entity.kind === 'building') {
      setSelectedRoomId(baseline.entity.id);
      setSelectedGateId(null);
    } else if (baseline.entity.kind === 'city_gate') {
      setSelectedGateId(baseline.entity.id);
      setSelectedRoomId(null);
    } else {
      setSelectedRoomId(null);
      setSelectedGateId(null);
    }
    selectionBaselineRef.current = {
      entity: baseline.entity,
      snapshot: snap,
    };
    setHasSelectionEdits(false);
    pushToast('已取消本次微调并还原至选中前状态', 'info');
  }, [commitAllState, pushToast]);

  const handleConfirmSelectedTransform = useCallback(() => {
    selectionBaselineRef.current = null;
    setHasSelectionEdits(false);
    setSelectedRoomId(null);
    setSelectedGateId(null);
    setSelectedEntity(null);
    setMovingGateId(null);
    void saveStoreRef.current.flush();
    pushToast('微调已确认落盘', 'success');
  }, [pushToast]);

  const recomputeInspectorAvoid = useCallback(() => {
    const entity = selectedEntityRef.current;
    const panelEl = inspectorElRef.current;
    if (!entity || !panelEl) {
      if (autoAvoidOffsetRef.current.x !== 0 || autoAvoidOffsetRef.current.y !== 0) {
        setAutoAvoidOffset({ x: 0, y: 0 });
      }
      autoAvoidSlotRef.current = 'right_top';
      setIsInspectorAvoided(false);
      setShowPinnedOverlapCapsule(false);
      return;
    }

    const layoutState = inspectorLayoutStateRef.current;
    if (layoutState.isDragging) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const projected = viewportRef.current?.getSelectedScreenRect() ?? null;
    const targetRect: ScreenRect = projected ?? {
      left: vw * 0.32,
      top: vh * 0.28,
      right: vw * 0.68,
      bottom: vh * 0.72,
    };

    const currentRect = panelEl.getBoundingClientRect();
    if (currentRect.width <= 0 || currentRect.height <= 0) return;

    // When user manually dragged the inspector (userPinned=true), never force auto-avoidance;
    // instead show a compact top live-status capsule if overlap exceeds 12%.
    if (layoutState.userPinned) {
      if (autoAvoidOffsetRef.current.x !== 0 || autoAvoidOffsetRef.current.y !== 0) {
        setAutoAvoidOffset({ x: 0, y: 0 });
      }
      autoAvoidSlotRef.current = 'right_top';
      setIsInspectorAvoided(false);
      const pinnedOverlap = computeOverlapRatio(
        {
          left: currentRect.left,
          top: currentRect.top,
          right: currentRect.right,
          bottom: currentRect.bottom,
        },
        targetRect,
        16,
      );
      setShowPinnedOverlapCapsule(pinnedOverlap > 0.12);
      return;
    }

    setShowPinnedOverlapCapsule(false);

    if (!autoAvoidEnabledRef.current) {
      if (autoAvoidOffsetRef.current.x !== 0 || autoAvoidOffsetRef.current.y !== 0) {
        setAutoAvoidOffset({ x: 0, y: 0 });
      }
      autoAvoidSlotRef.current = 'right_top';
      setIsInspectorAvoided(false);
      return;
    }

    const curTotalX = layoutState.offset.x + autoAvoidOffsetRef.current.x;
    const curTotalY = layoutState.offset.y + autoAvoidOffsetRef.current.y;
    const basePanelRect: ScreenRect = {
      left: currentRect.left - curTotalX,
      top: currentRect.top - curTotalY,
      right: currentRect.right - curTotalX,
      bottom: currentRect.bottom - curTotalY,
    };

    const forbiddenRects: ScreenRect[] = [];
    for (const ref of [topLeftStatusRef, topRightToolbarRef, bottomDockRef]) {
      const el = ref.current;
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        forbiddenRects.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      }
    }
    const zoomControlsEl = document.querySelector<HTMLElement>(
      '[data-panel-id="blueprint_2d_controls"]',
    );
    if (zoomControlsEl) {
      const zr = zoomControlsEl.getBoundingClientRect();
      if (zr.width > 0 && zr.height > 0) {
        forbiddenRects.push({ left: zr.left, top: zr.top, right: zr.right, bottom: zr.bottom });
      }
    }
    const dockRect = bottomDockRef.current?.getBoundingClientRect();
    const bottomDockHeight = dockRect && dockRect.height > 0 ? Math.ceil(dockRect.height + 16) : 148;

    const result = computeBestAvoidOffset({
      basePanelRect,
      targetRect,
      viewport: { width: vw, height: vh },
      forbiddenRects,
      currentSlot: autoAvoidSlotRef.current,
      bottomDockHeight,
      topSafeClearance: layoutMode === '2d_survey' ? 124 : 68,
      safetyMargin: 16,
      overlapThreshold: 0.12,
      hysteresisPx: 24,
    });

    autoAvoidSlotRef.current = result.slot;
    setIsInspectorAvoided(result.avoided);
    if (
      result.offset.x !== autoAvoidOffsetRef.current.x ||
      result.offset.y !== autoAvoidOffsetRef.current.y
    ) {
      setAutoAvoidOffset(result.offset);
    }
  }, [layoutMode]);

  const handleInspectorLayoutStateChange = useCallback(
    (state: { userPinned: boolean; isDragging: boolean; offset: PanelOffset }) => {
      const prev = inspectorLayoutStateRef.current;
      inspectorLayoutStateRef.current = state;
      if (state.userPinned && (autoAvoidOffsetRef.current.x !== 0 || autoAvoidOffsetRef.current.y !== 0)) {
        setAutoAvoidOffset({ x: 0, y: 0 });
        setIsInspectorAvoided(false);
        autoAvoidSlotRef.current = 'right_top';
      }
      if (!state.isDragging && (prev.isDragging || prev.userPinned !== state.userPinned)) {
        window.requestAnimationFrame(() => recomputeInspectorAvoid());
      }
    },
    [recomputeInspectorAvoid],
  );

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => recomputeInspectorAvoid());
    return () => window.cancelAnimationFrame(rafId);
  }, [selectedEntity, inspectorTab, autoAvoidEnabled, layoutMode, recomputeInspectorAvoid]);

  useEffect(() => {
    const onResize = () => recomputeInspectorAvoid();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [recomputeInspectorAvoid]);

  const handleToggleBgmMute = useCallback(() => {
    const ctrl = getAct2BgmController();
    const before = ctrl.getSnapshot();
    const wasBlockedPending =
      !before.muted && !before.playing && (before.autoplayBlocked || !before.unlocked || before.loadError);
    const nextMuted = ctrl.toggleMute();
    if (wasBlockedPending && !nextMuted) {
      pushToast('已唤醒背景音乐播放（与第一幕同曲 · 音量 45%）', 'success');
      return;
    }
    pushToast(nextMuted ? '背景音乐已静音（与第一幕同步）' : '背景音乐已开启', 'info');
  }, [pushToast]);

  const updateUiHiddenPanels = useCallback(
    (updater: (prev: Record<UiPanelId, boolean>) => Record<UiPanelId, boolean>) => {
      setUiVisibility((prev) => {
        const next: UiVisibilityStorageData = {
          version: 1,
          hiddenPanels: updater(prev.hiddenPanels),
        };
        writeUiVisibility(next);
        return next;
      });
    },
    [],
  );

  const clearUndoResetToast = useCallback(() => {
    if (undoResetTimerRef.current !== null) {
      window.clearInterval(undoResetTimerRef.current);
      undoResetTimerRef.current = null;
    }
    undoResetSnapshotRef.current = null;
    setUndoResetRemainingSec(0);
  }, []);

  const handleResetUiLayout = useCallback(() => {
    const prevSnapshot = resetAllPanelLayoutsWithSnapshot();
    autoAvoidSlotRef.current = 'right_top';
    setAutoAvoidEnabled(true);
    setAutoAvoidOffset({ x: 0, y: 0 });
    setIsInspectorAvoided(false);
    setShowPinnedOverlapCapsule(false);
    window.requestAnimationFrame(() => recomputeInspectorAvoid());

    if (undoResetTimerRef.current !== null) {
      window.clearInterval(undoResetTimerRef.current);
      undoResetTimerRef.current = null;
    }
    undoResetSnapshotRef.current = prevSnapshot;
    const deadline = Date.now() + 5000;
    setUndoResetRemainingSec(5);
    undoResetTimerRef.current = window.setInterval(() => {
      const remMs = deadline - Date.now();
      if (remMs <= 0) {
        clearUndoResetToast();
      } else {
        setUndoResetRemainingSec(Math.ceil(remMs / 1000));
      }
    }, 200);
  }, [clearUndoResetToast, recomputeInspectorAvoid]);

  const handleUndoResetUiLayout = useCallback(() => {
    const snap = undoResetSnapshotRef.current;
    clearUndoResetToast();
    if (!snap) return;
    restoreAllPanelLayouts(snap);
    window.requestAnimationFrame(() => recomputeInspectorAvoid());
    pushToast('已撤销重置，恢复原有工具框位置', 'info');
  }, [clearUndoResetToast, pushToast, recomputeInspectorAvoid]);

  const handleShowAllPanels = useCallback(() => {
    updateUiHiddenPanels(() => {
      const next = {} as Record<UiPanelId, boolean>;
      for (const id of ALL_UI_PANEL_IDS) {
        next[id] = false;
      }
      return next;
    });
    setDockCollapsed(false);
    pushToast('已显示全部工具浮层（原有位置保留）', 'info');
  }, [pushToast, updateUiHiddenPanels]);

  const handleHideAllPanels = useCallback(() => {
    updateUiHiddenPanels(() => {
      const next = {} as Record<UiPanelId, boolean>;
      for (const id of ALL_UI_PANEL_IDS) {
        next[id] = true;
      }
      return next;
    });
    setAtmosphereOpen(false);
    pushToast('已隐藏全部工具浮层，点左上总控或按 M 可随时恢复', 'info');
  }, [pushToast, updateUiHiddenPanels]);

  const handleToggleSinglePanel = useCallback(
    (panelId: UiPanelId) => {
      const currentlyHidden = Boolean(uiVisibilityRef.current.hiddenPanels[panelId]);

      if (currentlyHidden) {
        updateUiHiddenPanels((prev) => ({ ...prev, [panelId]: false }));
        if (panelId === 'atmosphere_popover') {
          setAtmosphereOpen(true);
        } else if (panelId === 'bottom_dock') {
          setDockCollapsed(false);
        } else if (panelId === 'tutorial_card' || panelId === 'tutorial_progress') {
          if (tutorialPhaseRef.current !== 'active') {
            openTutorialStepRef.current(tutorialStepIdRef.current, false);
          }
        } else if (panelId === 'inspector') {
          if (!selectedEntityRef.current) {
            pushToast('微调面板已开启，请先点选建筑、城门、饰品或树木', 'info');
          } else {
            window.requestAnimationFrame(() => recomputeInspectorAvoid());
          }
        }
        return;
      }

      // Currently not marked hidden: handle contextual collapsed/closed sub-states cleanly
      if (panelId === 'atmosphere_popover' && !atmosphereOpen) {
        setAtmosphereOpen(true);
        return;
      }
      if (panelId === 'bottom_dock' && dockCollapsed) {
        setDockCollapsed(false);
        return;
      }
      if (
        (panelId === 'tutorial_card' || panelId === 'tutorial_progress') &&
        tutorialPhaseRef.current !== 'active'
      ) {
        openTutorialStepRef.current(tutorialStepIdRef.current, false);
        return;
      }

      updateUiHiddenPanels((prev) => ({ ...prev, [panelId]: true }));
      if (panelId === 'atmosphere_popover') {
        setAtmosphereOpen(false);
      }
      if (
        tutorialPhaseRef.current === 'active' &&
        tutorialStepIdRef.current === 'drag_panels'
      ) {
        setPanelDraggedDone(true);
        notifyTutorialActionCompleted('drag_panels');
      }
    },
    [
      atmosphereOpen,
      dockCollapsed,
      notifyTutorialActionCompleted,
      pushToast,
      recomputeInspectorAvoid,
      updateUiHiddenPanels,
    ],
  );

  const handleLocateSinglePanel = useCallback(
    (panelId: UiPanelId) => {
      updateUiHiddenPanels((prev) => ({ ...prev, [panelId]: false }));
      summonSinglePanel(panelId);

      if (panelId === 'atmosphere_popover') {
        setAtmosphereOpen(true);
      } else if (panelId === 'bottom_dock') {
        setDockCollapsed(false);
      } else if (panelId === 'tutorial_card' || panelId === 'tutorial_progress') {
        if (tutorialPhaseRef.current !== 'active') {
          openTutorialStepRef.current(tutorialStepIdRef.current, false);
        }
      } else if (panelId === 'inspector') {
        autoAvoidSlotRef.current = 'right_top';
        setAutoAvoidEnabled(true);
        setAutoAvoidOffset({ x: 0, y: 0 });
        setIsInspectorAvoided(false);
        setShowPinnedOverlapCapsule(false);
        if (!selectedEntityRef.current) {
          pushToast('已复位微调面板位置，点选建筑或饰品即可调参', 'info');
        } else {
          window.requestAnimationFrame(() => recomputeInspectorAvoid());
        }
      }
    },
    [pushToast, recomputeInspectorAvoid, updateUiHiddenPanels],
  );

  const handleSummonFineTuneTab = useCallback(() => {
    updateUiHiddenPanels((prev) => ({ ...prev, inspector: false }));
    setInspectorTab('transform');
    if (!selectedEntityRef.current) {
      pushToast('已切至姿态微调，请先点选建筑、城门、饰品或树木', 'info');
    } else {
      window.requestAnimationFrame(() => recomputeInspectorAvoid());
    }
  }, [pushToast, recomputeInspectorAvoid, updateUiHiddenPanels]);

  const undoResetToastState: UndoResetToastState | null =
    undoResetRemainingSec > 0 && undoResetSnapshotRef.current
      ? {
          remainingSec: undoResetRemainingSec,
          onUndo: handleUndoResetUiLayout,
          onDismiss: clearUndoResetToast,
        }
      : null;

  const handleBeginTransformEdit = useCallback(() => {
    setIsTransformEditing(true);
    if (!transformEditArmedRef.current) {
      transformEditArmedRef.current = true;
      pushHistory();
    }
  }, [pushHistory]);

  const handleEndTransformEdit = useCallback(() => {
    setIsTransformEditing(false);
    transformEditArmedRef.current = false;
    window.requestAnimationFrame(() => recomputeInspectorAvoid());
  }, [recomputeInspectorAvoid]);

  const moveEntityByDelta = useCallback(
    (entity: SelectedEntity, dx: number, dz: number, recordUndo: boolean, snapStep = 0.05): SelectedEntity => {
      if (Math.abs(dx) < 1e-4 && Math.abs(dz) < 1e-4) return entity;

      if (entity.kind === 'building') {
        const target = modelsRef.current.find((m) => m.topology.roomId === entity.id);
        if (!target) return entity;
        const res = translateRoomWalls(target, wallsRef.current, dx, dz, cityWallsRef.current, snapStep);
        if (!res.ok) {
          if (recordUndo && res.reason && res.reason !== '位置未变动') {
            pushToast(res.reason, 'warn');
          }
          return entity;
        }
        if (recordUndo) pushHistory();
        const nextRooms = extractClosedRooms(res.nextWalls);
        const expectedCx = target.topology.bbox.centerX + res.dx;
        const expectedCz = target.topology.bbox.centerZ + res.dz;
        const movedRoom = nextRooms.find(
          (r) => Math.hypot(r.bbox.centerX - expectedCx, r.bbox.centerZ - expectedCz) < 0.75,
        );
        if (!movedRoom || Math.abs(movedRoom.area - target.topology.area) > 0.05) {
          if (recordUndo) {
            pushToast('目标位置与其他墙体交叉，已取消移动以保持房屋完整', 'warn');
          }
          return entity;
        }
        const nextBuildings: Record<string, BuildingMeta> = { ...buildingsRef.current };
        if (movedRoom.roomId !== entity.id) {
          delete nextBuildings[entity.id];
        }
        nextBuildings[movedRoom.roomId] = {
          ...target.meta,
          roomId: movedRoom.roomId,
        };
        const nextSel: SelectedEntity = { kind: 'building', id: movedRoom.roomId };
        selectedEntityRef.current = nextSel;
        setSelectedRoomId(movedRoom.roomId);
        setSelectedEntity(nextSel);
        commitAllState(res.nextWalls, nextBuildings, (prev) => prev);
        setHasSelectionEdits(true);
        return nextSel;
      }

      if (entity.kind === 'prop') {
        const idx = propsRef.current.findIndex((p) => p.id === entity.id);
        if (idx < 0) return entity;
        if (recordUndo) pushHistory();
        const nextProps = propsRef.current.map((p) =>
          p.id === entity.id
            ? {
                ...p,
                x: Math.round(clampWorld(p.x + dx) * 100) / 100,
                z: Math.round(clampWorld(p.z + dz) * 100) / 100,
              }
            : p,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          undefined,
          undefined,
          undefined,
          nextProps,
        );
        setHasSelectionEdits(true);
        return entity;
      }

      if (entity.kind === 'tree') {
        const idx = treesRef.current.findIndex((t) => t.id === entity.id);
        if (idx < 0) return entity;
        if (recordUndo) pushHistory();
        const nextTrees = treesRef.current.map((t) =>
          t.id === entity.id
            ? {
                ...t,
                x: Math.round(clampWorld(t.x + dx) * 100) / 100,
                z: Math.round(clampWorld(t.z + dz) * 100) / 100,
              }
            : t,
        );
        commitAllState(wallsRef.current, buildingsRef.current, (prev) => prev, nextTrees);
        setHasSelectionEdits(true);
        return entity;
      }

      if (entity.kind === 'city_wall') {
        const target = cityWallsRef.current.find((w) => w.id === entity.id);
        if (!target) return entity;
        if (recordUndo) pushHistory();
        const nextCityWalls = cityWallsRef.current.map((w) =>
          w.id === entity.id
            ? {
                ...w,
                x1: Math.round(clampWorld(w.x1 + dx) * 100) / 100,
                z1: Math.round(clampWorld(w.z1 + dz) * 100) / 100,
                x2: Math.round(clampWorld(w.x2 + dx) * 100) / 100,
                z2: Math.round(clampWorld(w.z2 + dz) * 100) / 100,
              }
            : w,
        );
        const nextCityGates = cityGatesRef.current.map((g) =>
          g.wallId === entity.id
            ? {
                ...g,
                x: Math.round(clampWorld(g.x + dx) * 100) / 100,
                z: Math.round(clampWorld(g.z + dz) * 100) / 100,
              }
            : g,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          nextCityWalls,
          nextCityGates,
        );
        setHasSelectionEdits(true);
        return entity;
      }

      if (entity.kind === 'city_gate') {
        const gate = cityGatesRef.current.find((g) => g.id === entity.id);
        if (!gate) return entity;
        const hostWall = cityWallsRef.current.find((w) => w.id === gate.wallId);
        if (!hostWall) return entity;
        const wx = hostWall.x2 - hostWall.x1;
        const wz = hostWall.z2 - hostWall.z1;
        const lenSq = wx * wx + wz * wz;
        if (lenSq < 1e-4) return entity;
        const targetX = gate.x + dx;
        const targetZ = gate.z + dz;
        const rawT = ((targetX - hostWall.x1) * wx + (targetZ - hostWall.z1) * wz) / lenSq;
        const clampedT = Math.max(0.06, Math.min(0.94, rawT));
        const nx = Math.round((hostWall.x1 + wx * clampedT) * 100) / 100;
        const nz = Math.round((hostWall.z1 + wz * clampedT) * 100) / 100;
        if (recordUndo) pushHistory();
        const nextCityGates = cityGatesRef.current.map((g) =>
          g.id === entity.id ? { ...g, t: clampedT, x: nx, z: nz } : g,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          undefined,
          nextCityGates,
        );
        setHasSelectionEdits(true);
        return entity;
      }

      if (entity.kind === 'city_tower') {
        const extraIdx = extraCityTowersRef.current.findIndex((t) => t.id === entity.id);
        if (extraIdx >= 0) {
          if (recordUndo) pushHistory();
          const nextExtras = extraCityTowersRef.current.map((t) =>
            t.id === entity.id
              ? {
                  ...t,
                  x: Math.round(clampWorld(t.x + dx) * 100) / 100,
                  z: Math.round(clampWorld(t.z + dz) * 100) / 100,
                }
              : t,
          );
          commitAllState(
            wallsRef.current,
            buildingsRef.current,
            (prev) => prev,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            nextExtras,
          );
          setHasSelectionEdits(true);
          return entity;
        }
        const autoTower = computeCityTowers(cityWallsRef.current, cityGatesRef.current).find(
          (t) => t.id === entity.id,
        );
        if (!autoTower) return entity;
        if (recordUndo) pushHistory();
        const prevOv = cityTowerOverridesRef.current[entity.id] ?? {};
        const nextOv: Record<string, CityTowerOverride> = {
          ...cityTowerOverridesRef.current,
          [entity.id]: {
            ...prevOv,
            dx: Math.round(((prevOv.dx ?? 0) + dx) * 100) / 100,
            dz: Math.round(((prevOv.dz ?? 0) + dz) * 100) / 100,
          },
        };
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          nextOv,
        );
        setHasSelectionEdits(true);
        return entity;
      }

      if (entity.kind === 'road_path') {
        const target = pathsRef.current.find((p) => p.id === entity.id);
        if (!target) return entity;
        if (recordUndo) pushHistory();
        const nextPaths = pathsRef.current.map((p) =>
          p.id === entity.id ? translateRoadPath(p, dx, dz) : p,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          undefined,
          undefined,
          nextPaths,
        );
        setHasSelectionEdits(true);
        return entity;
      }

      if (entity.kind === 'terrain_stamp') {
        const target = terrainStampsRef.current.find((s) => s.id === entity.id);
        if (!target) return entity;
        if (recordUndo) pushHistory();
        const nextStamps = terrainStampsRef.current.map((s) =>
          s.id === entity.id ? translateTerrainStamp(s, dx, dz) : s,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          nextStamps,
        );
        setHasSelectionEdits(true);
        return entity;
      }

      return entity;
    },
    [commitAllState, pushHistory, pushToast],
  );

  const handleDragNudgeEntity = useCallback(
    (entity: SelectedEntity, dx: number, dz: number, phase: 'start' | 'move' | 'end') => {
      if (phase === 'start') {
        directDragEntityRef.current = entity;
        pushHistory();
        return;
      }
      if (phase === 'move') {
        const active = directDragEntityRef.current ?? entity;
        const updated = moveEntityByDelta(active, dx, dz, false, 0.05);
        directDragEntityRef.current = updated;
        return;
      }
      directDragEntityRef.current = null;
    },
    [moveEntityByDelta, pushHistory],
  );

  const handleNudgeSelected = useCallback(
    (dx: number, dz: number) => {
      const entity = selectedEntityRef.current;
      if (!entity) return;
      moveEntityByDelta(entity, dx, dz, true, 0.05);
    },
    [moveEntityByDelta],
  );

  const handleSetSelectedPosition = useCallback(
    (nextX: number, nextZ: number) => {
      const entity = selectedEntityRef.current;
      if (!entity) return;
      let curX = 0;
      let curZ = 0;
      if (entity.kind === 'building') {
        const m = modelsRef.current.find((it) => it.topology.roomId === entity.id);
        if (!m) return;
        curX = m.topology.bbox.centerX;
        curZ = m.topology.bbox.centerZ;
      } else if (entity.kind === 'prop') {
        const p = propsRef.current.find((it) => it.id === entity.id);
        if (!p) return;
        curX = p.x;
        curZ = p.z;
      } else if (entity.kind === 'tree') {
        const t = treesRef.current.find((it) => it.id === entity.id);
        if (!t) return;
        curX = t.x;
        curZ = t.z;
      } else if (entity.kind === 'city_wall') {
        const w = cityWallsRef.current.find((it) => it.id === entity.id);
        if (!w) return;
        curX = (w.x1 + w.x2) * 0.5;
        curZ = (w.z1 + w.z2) * 0.5;
      } else if (entity.kind === 'city_gate') {
        const g = cityGatesRef.current.find((it) => it.id === entity.id);
        if (!g) return;
        curX = g.x;
        curZ = g.z;
      } else if (entity.kind === 'city_tower') {
        const t = cityTowersRef.current.find((it) => it.id === entity.id);
        if (!t) return;
        curX = t.x;
        curZ = t.z;
      } else if (entity.kind === 'road_path') {
        const rp = pathsRef.current.find((it) => it.id === entity.id);
        if (!rp) return;
        const c = getRoadPathCentroid(rp);
        curX = c.x;
        curZ = c.z;
      } else if (entity.kind === 'terrain_stamp') {
        const st = terrainStampsRef.current.find((it) => it.id === entity.id);
        if (!st) return;
        curX = st.x;
        curZ = st.z;
      }
      moveEntityByDelta(entity, nextX - curX, nextZ - curZ, false, 0.05);
    },
    [moveEntityByDelta],
  );

  const handleSetSelectedRotationDeg = useCallback(
    (deg: number) => {
      const entity = selectedEntityRef.current;
      if (!entity) return;
      const rotRad = (deg * Math.PI) / 180;

      if (entity.kind === 'building') {
        const target = modelsRef.current.find((m) => m.topology.roomId === entity.id);
        if (!target) return;
        const nextBuildings: Record<string, BuildingMeta> = {
          ...buildingsRef.current,
          [entity.id]: { ...target.meta, rot: rotRad },
        };
        commitAllState(wallsRef.current, nextBuildings, (prev) => prev);
      } else if (entity.kind === 'prop') {
        const nextProps = propsRef.current.map((p) =>
          p.id === entity.id ? { ...p, rot: rotRad } : p,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          undefined,
          undefined,
          undefined,
          nextProps,
        );
      } else if (entity.kind === 'tree') {
        const nextTrees = treesRef.current.map((t) =>
          t.id === entity.id ? { ...t, rot: rotRad } : t,
        );
        commitAllState(wallsRef.current, buildingsRef.current, (prev) => prev, nextTrees);
      } else if (entity.kind === 'city_wall') {
        const target = cityWallsRef.current.find((w) => w.id === entity.id);
        if (!target) return;
        const mx = (target.x1 + target.x2) * 0.5;
        const mz = (target.z1 + target.z2) * 0.5;
        const halfLen = Math.hypot(target.x2 - target.x1, target.z2 - target.z1) * 0.5;
        const nx1 = Math.round(clampWorld(mx - Math.cos(rotRad) * halfLen) * 100) / 100;
        const nz1 = Math.round(clampWorld(mz - Math.sin(rotRad) * halfLen) * 100) / 100;
        const nx2 = Math.round(clampWorld(mx + Math.cos(rotRad) * halfLen) * 100) / 100;
        const nz2 = Math.round(clampWorld(mz + Math.sin(rotRad) * halfLen) * 100) / 100;
        const nextCityWalls = cityWallsRef.current.map((w) =>
          w.id === entity.id ? { ...w, x1: nx1, z1: nz1, x2: nx2, z2: nz2 } : w,
        );
        const nextCityGates = cityGatesRef.current.map((g) => {
          if (g.wallId !== entity.id) return g;
          return {
            ...g,
            x: Math.round((nx1 + (nx2 - nx1) * g.t) * 100) / 100,
            z: Math.round((nz1 + (nz2 - nz1) * g.t) * 100) / 100,
            angle: rotRad,
          };
        });
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          nextCityWalls,
          nextCityGates,
        );
      } else if (entity.kind === 'city_gate') {
        const nextCityGates = cityGatesRef.current.map((g) =>
          g.id === entity.id ? { ...g, rotOffset: rotRad } : g,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          undefined,
          nextCityGates,
        );
      } else if (entity.kind === 'city_tower') {
        const isExtra = extraCityTowersRef.current.some((t) => t.id === entity.id);
        if (isExtra) {
          const nextExtras = extraCityTowersRef.current.map((t) =>
            t.id === entity.id ? { ...t, angle: rotRad } : t,
          );
          commitAllState(
            wallsRef.current,
            buildingsRef.current,
            (prev) => prev,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            nextExtras,
          );
        } else {
          const prevOv = cityTowerOverridesRef.current[entity.id] ?? {};
          const nextOv: Record<string, CityTowerOverride> = {
            ...cityTowerOverridesRef.current,
            [entity.id]: { ...prevOv, rot: rotRad },
          };
          commitAllState(
            wallsRef.current,
            buildingsRef.current,
            (prev) => prev,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            nextOv,
          );
        }
      } else if (entity.kind === 'road_path') {
        const nextPaths = pathsRef.current.map((p) =>
          p.id === entity.id ? rotateRoadPathToRad(p, rotRad) : p,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          undefined,
          undefined,
          nextPaths,
        );
      } else if (entity.kind === 'terrain_stamp') {
        const nextStamps = terrainStampsRef.current.map((s) =>
          s.id === entity.id ? rotateTerrainStampToRad(s, rotRad) : s,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          nextStamps,
        );
      }
      setHasSelectionEdits(true);
    },
    [commitAllState],
  );

  const handleSetSelectedScale = useCallback(
    (rawScale: number) => {
      const entity = selectedEntityRef.current;
      if (!entity) return;
      const scale = clampEntityScale(rawScale);

      if (entity.kind === 'building') {
        const target = modelsRef.current.find((m) => m.topology.roomId === entity.id);
        if (!target) return;
        const nextBuildings: Record<string, BuildingMeta> = {
          ...buildingsRef.current,
          [entity.id]: { ...target.meta, scale },
        };
        commitAllState(wallsRef.current, nextBuildings, (prev) => prev);
      } else if (entity.kind === 'prop') {
        const nextProps = propsRef.current.map((p) =>
          p.id === entity.id ? { ...p, scale } : p,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          undefined,
          undefined,
          undefined,
          nextProps,
        );
      } else if (entity.kind === 'tree') {
        const nextTrees = treesRef.current.map((t) =>
          t.id === entity.id ? { ...t, scale } : t,
        );
        commitAllState(wallsRef.current, buildingsRef.current, (prev) => prev, nextTrees);
      } else if (entity.kind === 'city_wall') {
        const nextCityWalls = cityWallsRef.current.map((w) =>
          w.id === entity.id ? { ...w, scale } : w,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          nextCityWalls,
        );
      } else if (entity.kind === 'city_gate') {
        const nextCityGates = cityGatesRef.current.map((g) =>
          g.id === entity.id ? { ...g, scale } : g,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          undefined,
          nextCityGates,
        );
      } else if (entity.kind === 'city_tower') {
        const isExtra = extraCityTowersRef.current.some((t) => t.id === entity.id);
        if (isExtra) {
          const nextExtras = extraCityTowersRef.current.map((t) =>
            t.id === entity.id ? { ...t, scale } : t,
          );
          commitAllState(
            wallsRef.current,
            buildingsRef.current,
            (prev) => prev,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            nextExtras,
          );
        } else {
          const prevOv = cityTowerOverridesRef.current[entity.id] ?? {};
          const nextOv: Record<string, CityTowerOverride> = {
            ...cityTowerOverridesRef.current,
            [entity.id]: { ...prevOv, scale },
          };
          commitAllState(
            wallsRef.current,
            buildingsRef.current,
            (prev) => prev,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            nextOv,
          );
        }
      } else if (entity.kind === 'road_path') {
        const nextPaths = pathsRef.current.map((p) =>
          p.id === entity.id ? scaleRoadPath(p, { scale }) : p,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          undefined,
          undefined,
          nextPaths,
        );
      } else if (entity.kind === 'terrain_stamp') {
        const nextStamps = terrainStampsRef.current.map((s) =>
          s.id === entity.id ? scaleTerrainStamp(s, { scale }) : s,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          nextStamps,
        );
      }
      setHasSelectionEdits(true);
    },
    [commitAllState],
  );

  const handleSetSelectedAxisScale = useCallback(
    (rawScaleX: number, rawScaleZ: number) => {
      const entity = selectedEntityRef.current;
      if (!entity) return;
      const sx = Math.max(0.4, Math.min(2.5, Math.round(rawScaleX * 100) / 100));
      const sz = Math.max(0.4, Math.min(2.5, Math.round(rawScaleZ * 100) / 100));

      if (entity.kind === 'road_path') {
        const nextPaths = pathsRef.current.map((p) =>
          p.id === entity.id ? scaleRoadPath(p, { scaleX: sx, scaleZ: sz }) : p,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          undefined,
          undefined,
          nextPaths,
        );
        setHasSelectionEdits(true);
      } else if (entity.kind === 'terrain_stamp') {
        const nextStamps = terrainStampsRef.current.map((s) =>
          s.id === entity.id ? scaleTerrainStamp(s, { scaleX: sx, scaleZ: sz }) : s,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          nextStamps,
        );
        setHasSelectionEdits(true);
      }
    },
    [commitAllState],
  );

  const handleSetSelectedElevation = useCallback(
    (rawElev: number) => {
      const entity = selectedEntityRef.current;
      if (!entity) return;
      const elevation = clampEntityElevation(rawElev);

      if (entity.kind === 'building') {
        const target = modelsRef.current.find((m) => m.topology.roomId === entity.id);
        if (!target) return;
        const nextBuildings: Record<string, BuildingMeta> = {
          ...buildingsRef.current,
          [entity.id]: { ...target.meta, elevation },
        };
        commitAllState(wallsRef.current, nextBuildings, (prev) => prev);
      } else if (entity.kind === 'prop') {
        const nextProps = propsRef.current.map((p) =>
          p.id === entity.id ? { ...p, elevation } : p,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          undefined,
          undefined,
          undefined,
          nextProps,
        );
      } else if (entity.kind === 'tree') {
        const nextTrees = treesRef.current.map((t) =>
          t.id === entity.id ? { ...t, elevation } : t,
        );
        commitAllState(wallsRef.current, buildingsRef.current, (prev) => prev, nextTrees);
      } else if (entity.kind === 'city_wall') {
        const nextCityWalls = cityWallsRef.current.map((w) =>
          w.id === entity.id ? { ...w, elevation } : w,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          nextCityWalls,
        );
      } else if (entity.kind === 'city_gate') {
        const nextCityGates = cityGatesRef.current.map((g) =>
          g.id === entity.id ? { ...g, elevation } : g,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          undefined,
          nextCityGates,
        );
      } else if (entity.kind === 'city_tower') {
        const isExtra = extraCityTowersRef.current.some((t) => t.id === entity.id);
        if (isExtra) {
          const nextExtras = extraCityTowersRef.current.map((t) =>
            t.id === entity.id ? { ...t, elevation } : t,
          );
          commitAllState(
            wallsRef.current,
            buildingsRef.current,
            (prev) => prev,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            nextExtras,
          );
        } else {
          const prevOv = cityTowerOverridesRef.current[entity.id] ?? {};
          const nextOv: Record<string, CityTowerOverride> = {
            ...cityTowerOverridesRef.current,
            [entity.id]: { ...prevOv, elevation },
          };
          commitAllState(
            wallsRef.current,
            buildingsRef.current,
            (prev) => prev,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            nextOv,
          );
        }
      } else if (entity.kind === 'road_path') {
        const nextPaths = pathsRef.current.map((p) =>
          p.id === entity.id ? { ...p, elevation } : p,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          undefined,
          undefined,
          nextPaths,
        );
      } else if (entity.kind === 'terrain_stamp') {
        const nextStamps = terrainStampsRef.current.map((s) =>
          s.id === entity.id ? setTerrainStampStrengthFromElevation(s, elevation) : s,
        );
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          nextStamps,
        );
      }
      setHasSelectionEdits(true);
    },
    [commitAllState],
  );

  const handleDuplicateSelected = useCallback(() => {
    const entity = selectedEntityRef.current;
    if (!entity) return;
    const isFree = infiniteCoinsRef.current;
    const prof = getBuildProficiency();

    if (entity.kind === 'building') {
      const target = modelsRef.current.find((m) => m.topology.roomId === entity.id);
      if (!target) return;
      const cost = Math.max(20, Math.round(target.meta.investedCoins));
      if (!isFree && cost > countyRef.current.coins) {
        pushToast(`金币不足！复制建筑需 ${cost}🪙`, 'warn');
        return;
      }
      const offX = Math.max(3, Math.ceil((target.topology.bbox.width + 1.5) * 2) / 2);
      const res = cloneRoomWalls(target, wallsRef.current, offX, 1.5, cityWallsRef.current);
      if (!res.ok) {
        pushToast(res.reason ?? '复制位置受阻，请先移动或留出空地', 'warn');
        return;
      }
      pushHistory();
      const nextRooms = extractClosedRooms(res.nextWalls);
      const expectedCx = target.topology.bbox.centerX + res.dx;
      const expectedCz = target.topology.bbox.centerZ + res.dz;
      const clonedRoom = nextRooms.find(
        (r) => Math.hypot(r.bbox.centerX - expectedCx, r.bbox.centerZ - expectedCz) < 0.75,
      );
      const nextBuildings: Record<string, BuildingMeta> = { ...buildingsRef.current };
      if (clonedRoom) {
        nextBuildings[clonedRoom.roomId] = {
          ...target.meta,
          roomId: clonedRoom.roomId,
          createdAt: Date.now(),
        };
        setSelectedRoomId(clonedRoom.roomId);
        setSelectedEntity({ kind: 'building', id: clonedRoom.roomId });
      }
      commitAllState(res.nextWalls, nextBuildings, (prev) =>
        isFree ? prev : { ...prev, coins: Math.max(0, prev.coins - cost) },
      );
      const name = target.meta.customName || target.meta.plaque;
      pushToast(
        isFree
          ? `已复制「${name}」· 原价 ${cost}🪙（测试模式免扣）`
          : `已复制「${name}」(-${cost}🪙)`,
        'success',
      );
      return;
    }

    if (entity.kind === 'prop') {
      const target = propsRef.current.find((p) => p.id === entity.id);
      if (!target) return;
      const cost = computePropCost(target.kind, prof.costMultiplier);
      if (!isFree && cost > countyRef.current.coins) {
        pushToast(`金币不足！复制「${PROP_SPECS[target.kind].label}」需 ${cost}🪙`, 'warn');
        return;
      }
      pushHistory();
      const offset = Math.max(1.5, PROP_SPECS[target.kind].radius * clampEntityScale(target.scale) * 1.15);
      const cloned: DecorProp = {
        ...target,
        id: nextDecorPropId(),
        x: Math.round(clampWorld(target.x + offset) * 100) / 100,
        z: Math.round(clampWorld(target.z + 1.0) * 100) / 100,
        cost,
      };
      const nextProps = [...propsRef.current, cloned];
      setSelectedEntity({ kind: 'prop', id: cloned.id });
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => (isFree ? prev : { ...prev, coins: Math.max(0, prev.coins - cost) }),
        undefined,
        undefined,
        undefined,
        undefined,
        nextProps,
      );
      pushToast(
        isFree
          ? `已复制「${PROP_SPECS[target.kind].label}」· 原价 ${cost}🪙（测试模式免扣）`
          : `已复制「${PROP_SPECS[target.kind].label}」(-${cost}🪙)`,
        'success',
      );
      return;
    }

    if (entity.kind === 'tree') {
      const target = treesRef.current.find((t) => t.id === entity.id);
      if (!target) return;
      const cost = computeTreeCost(target.species, prof.costMultiplier);
      if (!isFree && cost > countyRef.current.coins) {
        pushToast(`金币不足！复制「${TREE_SPECIES_CONFIGS[target.species].label}」需 ${cost}🪙`, 'warn');
        return;
      }
      pushHistory();
      const cloned: TreeItem = {
        ...target,
        id: nextTreeId(),
        x: Math.round(clampWorld(target.x + 2.2) * 100) / 100,
        z: Math.round(clampWorld(target.z + 1.2) * 100) / 100,
        cost,
      };
      const nextTrees = [...treesRef.current, cloned];
      setSelectedEntity({ kind: 'tree', id: cloned.id });
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => (isFree ? prev : { ...prev, coins: Math.max(0, prev.coins - cost) }),
        nextTrees,
      );
      pushToast(
        isFree
          ? `已复制「${TREE_SPECIES_CONFIGS[target.species].label}」· 原价 ${cost}🪙（测试模式免扣）`
          : `已复制「${TREE_SPECIES_CONFIGS[target.species].label}」(-${cost}🪙)`,
        'success',
      );
      return;
    }

    if (entity.kind === 'city_wall') {
      const target = cityWallsRef.current.find((w) => w.id === entity.id);
      if (!target) return;
      const cost = Math.max(8, target.cost);
      if (!isFree && cost > countyRef.current.coins) {
        pushToast(`金币不足！复制城墙段需 ${cost}🪙`, 'warn');
        return;
      }
      const dx = target.x2 - target.x1;
      const dz = target.z2 - target.z1;
      const len = Math.max(0.1, Math.hypot(dx, dz));
      const nx = (-dz / len) * 4.0;
      const nz = (dx / len) * 4.0;
      pushHistory();
      const cloned: CityWallSegment = {
        ...target,
        id: nextCityWallId(),
        x1: Math.round(clampWorld(target.x1 + nx) * 100) / 100,
        z1: Math.round(clampWorld(target.z1 + nz) * 100) / 100,
        x2: Math.round(clampWorld(target.x2 + nx) * 100) / 100,
        z2: Math.round(clampWorld(target.z2 + nz) * 100) / 100,
      };
      const nextCityWalls = [...cityWallsRef.current, cloned];
      setSelectedEntity({ kind: 'city_wall', id: cloned.id });
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => (isFree ? prev : { ...prev, coins: Math.max(0, prev.coins - cost) }),
        undefined,
        nextCityWalls,
      );
      pushToast(
        isFree
          ? `已复制城墙段 · 原价 ${cost}🪙（测试模式免扣）`
          : `已复制城墙段 (-${cost}🪙)`,
        'success',
      );
      return;
    }

    if (entity.kind === 'city_gate') {
      const target = cityGatesRef.current.find((g) => g.id === entity.id);
      if (!target) return;
      const hostWall = cityWallsRef.current.find((w) => w.id === target.wallId);
      if (!hostWall) {
        pushToast('未找到所属城墙，无法复制城门', 'warn');
        return;
      }
      const len = cityWallLength(hostWall);
      const minGapT = (target.width + 2.5) / Math.max(len, 1);
      const candidates = [target.t + minGapT, target.t - minGapT, target.t + minGapT * 1.5, target.t - minGapT * 1.5];
      const existingOnWall = cityGatesRef.current.filter((g) => g.wallId === hostWall.id);
      const pickedT = candidates.find(
        (candT) =>
          candT >= 0.08 &&
          candT <= 0.92 &&
          existingOnWall.every((g) => Math.abs(g.t - candT) * len >= target.width + 1.5),
      );
      if (pickedT === undefined) {
        pushToast('当前城墙段已无空位可复制第二座城门', 'warn');
        return;
      }
      const cost = computeCityGateCost(target.mat, prof.costMultiplier);
      if (!isFree && cost > countyRef.current.coins) {
        pushToast(`金币不足！复制城门需 ${cost}🪙`, 'warn');
        return;
      }
      pushHistory();
      const newName = pickNextGateName(cityGatesRef.current);
      const cloned: CityGate = {
        ...target,
        id: nextCityGateId(),
        t: pickedT,
        x: Math.round((hostWall.x1 + (hostWall.x2 - hostWall.x1) * pickedT) * 100) / 100,
        z: Math.round((hostWall.z1 + (hostWall.z2 - hostWall.z1) * pickedT) * 100) / 100,
        name: newName,
        cost,
      };
      const nextCityGates = [...cityGatesRef.current, cloned];
      setSelectedGateId(cloned.id);
      setSelectedEntity({ kind: 'city_gate', id: cloned.id });
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => (isFree ? prev : { ...prev, coins: Math.max(0, prev.coins - cost) }),
        undefined,
        undefined,
        nextCityGates,
      );
      pushToast(
        isFree
          ? `已复制城门「${newName}」· 原价 ${cost}🪙（测试模式免扣）`
          : `已复制城门「${newName}」(-${cost}🪙)`,
        'success',
      );
      return;
    }

    if (entity.kind === 'city_tower') {
      const target = cityTowersRef.current.find((t) => t.id === entity.id);
      if (!target) return;
      const cost = 60;
      if (!isFree && cost > countyRef.current.coins) {
        pushToast(`金币不足！复制角楼/敌台需 ${cost}🪙`, 'warn');
        return;
      }
      pushHistory();
      const cloned: CityTowerNode = {
        ...target,
        id: `ct_dup_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        x: Math.round(clampWorld(target.x + 4.5) * 100) / 100,
        z: Math.round(clampWorld(target.z + 2.5) * 100) / 100,
      };
      const nextExtras = [...extraCityTowersRef.current, cloned];
      setSelectedEntity({ kind: 'city_tower', id: cloned.id });
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => (isFree ? prev : { ...prev, coins: Math.max(0, prev.coins - cost) }),
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        nextExtras,
      );
      pushToast(
        isFree
          ? `已复制「${target.kind === 'corner' ? '角楼' : '马面敌台'}」· 原价 ${cost}🪙（测试模式免扣）`
          : `已复制「${target.kind === 'corner' ? '角楼' : '马面敌台'}」(-${cost}🪙)`,
        'success',
      );
      return;
    }

    if (entity.kind === 'road_path') {
      const target = pathsRef.current.find((p) => p.id === entity.id);
      if (!target) return;
      const cost = Math.max(4, target.cost);
      if (!isFree && cost > countyRef.current.coins) {
        pushToast(`金币不足！复制道路需 ${cost}🪙`, 'warn');
        return;
      }
      pushHistory();
      const moved = translateRoadPath(target, 2.5, 1.5);
      const cloned: RoadPath = {
        ...moved,
        id: nextRoadPathId(),
        cost,
      };
      const nextPaths = [...pathsRef.current, cloned];
      setSelectedEntity({ kind: 'road_path', id: cloned.id });
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => (isFree ? prev : { ...prev, coins: Math.max(0, prev.coins - cost) }),
        undefined,
        undefined,
        undefined,
        nextPaths,
      );
      pushToast(
        isFree
          ? `已复制「${PATH_SPECS[target.style].label}」· 原价 ${cost}🪙（测试模式免扣）`
          : `已复制「${PATH_SPECS[target.style].label}」(-${cost}🪙)`,
        'success',
      );
      return;
    }

    if (entity.kind === 'terrain_stamp') {
      const target = terrainStampsRef.current.find((s) => s.id === entity.id);
      if (!target) return;
      pushHistory();
      const offset = Math.max(4.0, Math.round(target.radius * 0.65 * 10) / 10);
      const moved = translateTerrainStamp(target, offset, 2.5);
      const cloned: TerrainStamp = {
        ...moved,
        id: nextTerrainStampId(),
      };
      const nextStamps = [...terrainStampsRef.current, cloned];
      setSelectedEntity({ kind: 'terrain_stamp', id: cloned.id });
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => prev,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        nextStamps,
      );
      const label = target.kind === 'river' ? '水体湖泊' : target.kind === 'raise' ? '山体丘陵' : '平整台地';
      pushToast(`已复制「${label}」`, 'success');
    }
  }, [commitAllState, pushHistory, pushToast]);

  const handleDeleteSelected = useCallback(() => {
    const entity = selectedEntityRef.current;
    if (!entity) return;
    const isFree = infiniteCoinsRef.current;

    if (entity.kind === 'building') {
      handleDemolishRoom(entity.id);
      return;
    }
    if (entity.kind === 'city_wall') {
      handleEraseCityWall(entity.id);
      return;
    }
    if (entity.kind === 'city_gate') {
      handleDemolishGate(entity.id);
      return;
    }
    if (entity.kind === 'prop') {
      const target = propsRef.current.find((p) => p.id === entity.id);
      if (!target) return;
      handleErasePropOrPath({ x: target.x, z: target.z }, target.id);
      return;
    }
    if (entity.kind === 'tree') {
      const target = treesRef.current.find((t) => t.id === entity.id);
      if (!target) return;
      const refund = computeTreeRefund(target.cost);
      pushHistory();
      const nextTrees = treesRef.current.filter((t) => t.id !== target.id);
      setSelectedEntity(null);
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => (isFree ? prev : { ...prev, coins: prev.coins + refund }),
        nextTrees,
      );
      pushToast(
        isFree
          ? `已移除「${TREE_SPECIES_CONFIGS[target.species].label}」（原可退 ${refund}🪙 · 测试模式不变动余额）`
          : `已移除「${TREE_SPECIES_CONFIGS[target.species].label}」(+${refund}🪙)`,
        'info',
      );
      return;
    }
    if (entity.kind === 'city_tower') {
      const isExtra = extraCityTowersRef.current.some((t) => t.id === entity.id);
      pushHistory();
      setSelectedEntity(null);
      if (isExtra) {
        const refund = 42;
        const nextExtras = extraCityTowersRef.current.filter((t) => t.id !== entity.id);
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => (isFree ? prev : { ...prev, coins: prev.coins + refund }),
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          nextExtras,
        );
        pushToast(
          isFree ? `已拆除敌台/角楼（原可退 ${refund}🪙 · 测试模式）` : `已拆除敌台/角楼 (+${refund}🪙)`,
          'info',
        );
      } else {
        const prevOv = cityTowerOverridesRef.current[entity.id] ?? {};
        const nextOv: Record<string, CityTowerOverride> = {
          ...cityTowerOverridesRef.current,
          [entity.id]: { ...prevOv, hidden: true },
        };
        commitAllState(
          wallsRef.current,
          buildingsRef.current,
          (prev) => prev,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          nextOv,
        );
        pushToast('已拆除该转角敌台/角楼（可 Ctrl+Z 撤销）', 'info');
      }
      return;
    }
    if (entity.kind === 'road_path') {
      const target = pathsRef.current.find((p) => p.id === entity.id);
      if (!target) return;
      const refund = computeDecorRefund(target.cost);
      pushHistory();
      const nextPaths = pathsRef.current.filter((p) => p.id !== target.id);
      setSelectedEntity(null);
      selectionBaselineRef.current = null;
      setHasSelectionEdits(false);
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => (isFree ? prev : { ...prev, coins: prev.coins + refund }),
        undefined,
        undefined,
        undefined,
        nextPaths,
      );
      pushToast(
        isFree
          ? `已拆除「${PATH_SPECS[target.style].label}」（原可退 ${refund}🪙 · 可 Ctrl+Z 撤销）`
          : `已拆除「${PATH_SPECS[target.style].label}」(+${refund}🪙 · 可 Ctrl+Z 撤销)`,
        'info',
      );
      return;
    }
    if (entity.kind === 'terrain_stamp') {
      const target = terrainStampsRef.current.find((s) => s.id === entity.id);
      if (!target) return;
      pushHistory();
      const nextStamps = terrainStampsRef.current.filter((s) => s.id !== target.id);
      setSelectedEntity(null);
      selectionBaselineRef.current = null;
      setHasSelectionEdits(false);
      commitAllState(
        wallsRef.current,
        buildingsRef.current,
        (prev) => prev,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        nextStamps,
      );
      const label = target.kind === 'river' ? '水体湖泊' : target.kind === 'raise' ? '山体丘陵' : '平整台地';
      pushToast(`已删除「${label}」（可 Ctrl+Z 撤销）`, 'info');
    }
  }, [
    commitAllState,
    handleDemolishGate,
    handleDemolishRoom,
    handleEraseCityWall,
    handleErasePropOrPath,
    pushHistory,
    pushToast,
  ]);

  const handleDialogueComplete = useCallback(
    (choiceValue?: string) => {
      if (!activeDialogue) return;
      if (activeDialogue.kind === 'intro') {
        const chosen = choiceValue === 'build' ? 'build' : 'food';
        setCounty((prev) => {
          const next: CountySaveData = {
            ...prev,
            introDone: true,
            introChoice: chosen,
            food: chosen === 'food' ? prev.food + 20 : prev.food,
            wood: chosen === 'build' ? prev.wood + 10 : prev.wood,
            coins: chosen === 'build' ? prev.coins + 80 : prev.coins,
          };
          const saved = saveCountyState(next);
          countyRef.current = saved;
          if (chosen === 'build') {
            preTestCoinsRef.current = saved.coins;
            setPreTestCoins(saved.coins);
          }
          setSyncToken((t) => t + 1);
          return saved;
        });
        pushToast(
          chosen === 'food' ? '已领命「先稳粮仓」：粮食 +20' : '已领命「先聚人烟」：木材 +10 · 金币 +80',
          'success',
        );
      }
      setActiveDialogue(null);
    },
    [activeDialogue, pushToast],
  );

  const handleExternalStateSync = useCallback(() => {
    const { state: fresh } = loadCountyState();
    countyRef.current = fresh;
    preTestCoinsRef.current = fresh.coins;
    setPreTestCoins(fresh.coins);
    setCounty(fresh);
  }, []);

  // Dock tab switch selects a natural default tool immediately via unified activateTool
  const selectDockTab = (nextTab: DockTab) => {
    setDockCollapsed(false);
    setMovingGateId(null);
    if (nextTab === 'house') {
      activateTool('box', { openDock: true });
      maybeTriggerPreActionHint('drag_build');
    } else if (nextTab === 'path_prop') {
      activateTool('path_flagstone', { openDock: true });
    } else if (nextTab === 'paint') {
      activateTool('paint_wall', { openDock: true });
    } else if (nextTab === 'terrain') {
      activateTool('terrain_raise', { openDock: true });
      maybeTriggerPreActionHint('plant_tree');
    } else {
      activateTool('cw_polyline', { openDock: true });
      maybeTriggerPreActionHint('repair_wall');
    }
  };

  // 教学快捷切工具（不改变任何玩法数值，仅帮玩家快速切到对应标签/工具）
  const prepareToolForTutorialStep = useCallback(
    (stepId: TutorialStepId) => {
      setMode('workbench');
      setDockCollapsed(false);
      setMovingGateId(null);
      if (stepId === 'drag_panels') {
        updateUiHiddenPanels((prev) => ({ ...prev, bottom_dock: false, top_right_toolbar: false }));
        pushToast('试着按住底部营造坞/顶栏或本卡片的边缘热区或「⠿」手柄拖开，也可点左上角总控', 'info');
      } else if (stepId === 'anchor_orbit') {
        if (layoutMode === '2d_survey') setLayoutMode('3d_full');
        activateTool('select', { keepSelection: true, openDock: true });
      } else if (stepId === 'pinch_orbit') {
        if (layoutMode === '2d_survey') setLayoutMode('3d_full');
        activateTool('select', { keepSelection: true, openDock: true });
      } else if (stepId === 'drag_build') {
        activateTool('box', { openDock: true });
      } else if (stepId === 'long_press_move') {
        if (modelsRef.current.length === 0) {
          activateTool('box', { openDock: true });
        } else {
          activateTool('select', { keepSelection: true, openDock: true });
        }
      } else if (stepId === 'plant_tree') {
        activateTool('tree_single', { openDock: true });
      } else if (stepId === 'repair_wall') {
        const hasRuined = modelsRef.current.some(
          (m) => (m.meta.repairState ?? 'intact') !== 'intact',
        );
        if (hasRuined) {
          activateTool('select', { keepSelection: true, openDock: true });
        } else {
          activateTool('cw_polyline', { openDock: true });
        }
      } else if (stepId === 'undo_action') {
        if (history.length === 0) {
          activateTool('tree_single', { openDock: true });
        }
      }
    },
    [activateTool, history.length, layoutMode, pushToast, updateUiHiddenPanels],
  );

  const openTutorialStep = useCallback(
    (stepId: TutorialStepId, sequentialReplay = false) => {
      setMode('workbench');
      setActivePreActionHint(null);
      setTutorialReplaySequential(sequentialReplay);
      setTutorialStepId(stepId);
      setTutorialPhase('active');
      if (stepId === 'drag_panels') {
        setPanelDraggedDone(false);
      } else if (stepId === 'anchor_orbit') {
        camGestureAccRef.current = { zoom: 0, rotate: 0, anchorRotate: 0 };
        setAnchorOrbitDone(false);
        setAnchorOrbitUsedTouch(false);
      } else if (stepId === 'pinch_orbit') {
        camGestureAccRef.current = { zoom: 0, rotate: 0, anchorRotate: 0 };
        setPinchZoomDone(false);
        setPinchRotateDone(false);
      }
      updateTutorialState((prev) => ({ ...prev, welcomed: true }));
    },
    [updateTutorialState],
  );
  openTutorialStepRef.current = openTutorialStep;

  const handleStartTutorialFromWelcome = useCallback(() => {
    const startId = getFirstIncompleteStep(tutorialStateRef.current);
    openTutorialStep(startId, false);
  }, [openTutorialStep]);

  const handleSkipAllTutorial = useCallback(() => {
    if (tutorialAdvanceTimerRef.current !== null) {
      window.clearTimeout(tutorialAdvanceTimerRef.current);
    }
    setTutorialPhase('closed');
    setTutorialReplaySequential(false);
    updateTutorialState((prev) => ({ ...prev, dismissedAll: true, welcomed: true }));
    pushToast('已跳过新手教学，可随时在左上角「政务」抽屉重看', 'info');
  }, [pushToast, updateTutorialState]);

  const handleSkipCurrentTutorialStep = useCallback(() => {
    if (tutorialAdvanceTimerRef.current !== null) {
      window.clearTimeout(tutorialAdvanceTimerRef.current);
    }
    const cur = tutorialStepIdRef.current;
    const nextState = updateTutorialState((prev) => markTutorialStepSkipped(prev, cur));
    if (tutorialReplaySeqRef.current) {
      const idx = TUTORIAL_STEP_ORDER.indexOf(cur);
      if (idx >= 0 && idx + 1 < TUTORIAL_STEP_ORDER.length) {
        const nextId = TUTORIAL_STEP_ORDER[idx + 1];
        setTutorialStepId(nextId);
        if (nextId === 'drag_panels') {
          setPanelDraggedDone(false);
        } else if (nextId === 'anchor_orbit') {
          camGestureAccRef.current = { zoom: 0, rotate: 0, anchorRotate: 0 };
          setAnchorOrbitDone(false);
          setAnchorOrbitUsedTouch(false);
        } else if (nextId === 'pinch_orbit') {
          camGestureAccRef.current = { zoom: 0, rotate: 0, anchorRotate: 0 };
          setPinchZoomDone(false);
          setPinchRotateDone(false);
        }
      } else {
        setTutorialReplaySequential(false);
        setTutorialPhase('closed');
      }
      return;
    }

    const nextPending = getNextPendingStep(nextState, cur);
    if (nextPending) {
      setTutorialStepId(nextPending);
      if (nextPending === 'drag_panels') {
        setPanelDraggedDone(false);
      } else if (nextPending === 'anchor_orbit') {
        camGestureAccRef.current = { zoom: 0, rotate: 0, anchorRotate: 0 };
        setAnchorOrbitDone(false);
        setAnchorOrbitUsedTouch(false);
      } else if (nextPending === 'pinch_orbit') {
        camGestureAccRef.current = { zoom: 0, rotate: 0, anchorRotate: 0 };
        setPinchZoomDone(false);
        setPinchRotateDone(false);
      }
    } else if (isTutorialAllCompleted(nextState)) {
      setTutorialPhase('celebrate');
    } else {
      setTutorialPhase('closed');
      pushToast('已跳过剩余教学步骤，可随时在「政务」抽屉继续或重看', 'info');
    }
  }, [pushToast, updateTutorialState]);

  const handlePauseTutorialForLater = useCallback(() => {
    if (tutorialAdvanceTimerRef.current !== null) {
      window.clearTimeout(tutorialAdvanceTimerRef.current);
    }
    setTutorialPhase('closed');
    setTutorialReplaySequential(false);
    updateTutorialState((prev) => ({ ...prev, welcomed: true }));
    pushToast('已暂收教学并保留当前打勾进度，可随时在「政务」中继续', 'info');
  }, [pushToast, updateTutorialState]);

  const handleReplayTutorialFromStart = useCallback(() => {
    openTutorialStep('drag_panels', true);
  }, [openTutorialStep]);

  const handleReplayTutorialStep = useCallback(
    (stepId: TutorialStepId) => {
      openTutorialStep(stepId, false);
    },
    [openTutorialStep],
  );

  // 计算当前教学步骤指向真实 UI 控件的非阻挡高亮目标
  const tutorialSpotlight = useMemo((): { target: string | null; label: string | null } => {
    if (tutorialPhase !== 'active') return { target: null, label: null };
    const selectedIsRuined = Boolean(
      selectedModel && (selectedModel.meta.repairState ?? 'intact') !== 'intact',
    );
    const totalUnrepaired = ruinedBuildingCount + repairingBuildingCount;

    if (tutorialStepId === 'drag_panels') {
      return {
        target: 'dock-drag-handle',
        label: '按住此 ⠿ 手柄拖动移开工具栏 · 双击复位',
      };
    }
    if (tutorialStepId === 'anchor_orbit') {
      if (layoutMode === '2d_survey') {
        return { target: 'btn-layout-mode', label: '点此切回 3D 沙盘' };
      }
      return { target: null, label: null };
    }
    if (tutorialStepId === 'pinch_orbit') {
      if (layoutMode === '2d_survey') {
        return { target: 'btn-layout-mode', label: '点此切回 3D 沙盘' };
      }
      return { target: null, label: null };
    }
    if (tutorialStepId === 'drag_build') {
      if (dockTab !== 'house') return { target: 'dock-tab-house', label: '先点「起屋」' };
      if (tool !== 'box' && tool !== 'polyline') {
        return { target: 'tool-box', label: '点选「拖拉起屋」' };
      }
      return { target: 'tool-box', label: '在地面拖拽松手起屋' };
    }
    if (tutorialStepId === 'long_press_move') {
      if (models.length === 0) {
        return {
          target: dockTab === 'house' ? 'tool-box' : 'dock-tab-house',
          label: '先起 1 栋屋再移动',
        };
      }
      return {
        target: 'tool-select',
        label: tool === 'select' ? '长按已有屋顶 0.4s 拖动' : '点此切到独立「点选」工具',
      };
    }
    if (tutorialStepId === 'plant_tree') {
      if (dockTab !== 'terrain') return { target: 'dock-tab-terrain', label: '点此切到「山水」种树' };
      if (tool !== 'tree_single' && tool !== 'tree_brush' && tool !== 'tree_avenue') {
        return { target: 'tool-tree-single', label: '选「单植」或「林刷」' };
      }
      return {
        target: tool === 'tree_brush' ? 'tool-tree-brush' : 'tool-tree-single',
        label: '在空地点按或拖刷种树',
      };
    }
    if (tutorialStepId === 'repair_wall') {
      if (selectedIsRuined) {
        return { target: 'btn-repair-building', label: '查看原价并点此确认修缮' };
      }
      if (dockTab === 'citywall') {
        return { target: 'tool-cw-polyline', label: '拖点筑墙并点上方「完成城墙」' };
      }
      if (totalUnrepaired > 0) {
        if (tool !== 'select') {
          return { target: 'tool-select', label: '点独立「点选」后点击残破古衙' };
        }
        return { target: 'dock-tab-citywall', label: '点残破古衙修缮，或切「城垣」筑墙' };
      }
      return { target: 'dock-tab-citywall', label: '点此切「城垣」筑一段城墙' };
    }
    if (tutorialStepId === 'undo_action') {
      if (history.length > 0) {
        return { target: 'btn-undo', label: '点此撤销上一步（Ctrl+Z）' };
      }
      return { target: 'dock-tab-terrain', label: '先种 1 棵树再点撤销' };
    }
    return { target: null, label: null };
  }, [
    dockTab,
    history.length,
    layoutMode,
    models.length,
    repairingBuildingCount,
    ruinedBuildingCount,
    selectedModel,
    tool,
    tutorialPhase,
    tutorialStepId,
  ]);

  const cycleLayoutMode = () => {
    const isDesktop = window.innerWidth >= 1024;
    if (isDesktop) {
      setLayoutMode((prev) =>
        prev === '3d_full' ? 'split' : prev === 'split' ? '2d_survey' : '3d_full',
      );
    } else {
      setLayoutMode((prev) => (prev === '3d_full' ? '2d_survey' : '3d_full'));
    }
  };

  const formattedCoverage =
    greeningStats.worldCoveragePct >= 0.1
      ? `${greeningStats.worldCoveragePct.toFixed(2)}%`
      : greeningStats.worldCoveragePct > 0
        ? `${greeningStats.worldCoveragePct.toFixed(4)}%`
        : '0%';

  const activePropKind: DecorPropKind | null =
    tool.startsWith('prop_') && tool !== 'prop_erase'
      ? (tool.slice(5) as DecorPropKind)
      : null;
  const activePropPresetScale = activePropKind ? propPresetScales[activePropKind] ?? 1 : 1;
  const activeTreePresetScale = treePresetScales[brushConfig.species] ?? 1;

  const toolState = useMemo(
    () => ({
      tool,
      material,
      cityWallMaterial,
      wallPaint,
      roofPaint,
      treeBrush: brushConfig,
      terrainBrush,
      movingGateId,
      propPresetScale: activePropPresetScale,
      treePresetScale: activeTreePresetScale,
    }),
    [
      tool,
      material,
      cityWallMaterial,
      wallPaint,
      roofPaint,
      brushConfig,
      terrainBrush,
      movingGateId,
      activePropPresetScale,
      activeTreePresetScale,
    ],
  );

  // Build unified transform values descriptor for whichever entity is currently selected
  const selectedTransformValues = useMemo<EntityTransformValues | null>(() => {
    if (selectedModel) {
      return {
        entityKey: `building:${selectedModel.topology.roomId}`,
        x: selectedModel.topology.bbox.centerX,
        z: selectedModel.topology.bbox.centerZ,
        rotDeg: ((selectedModel.meta.rot ?? 0) * 180) / Math.PI,
        scale: clampEntityScale(selectedModel.meta.scale ?? 1),
        elevation: clampEntityElevation(selectedModel.meta.elevation ?? 0),
        duplicateCost: Math.max(20, Math.round(selectedModel.meta.investedCoins)),
        deleteRefund: selectedModel.demolishRefund,
        moveNote: '点选模式下按住已选中建筑直接拖动可微移；长按未选建筑 0.4s 可整栋搬迁',
      };
    }
    if (selectedGate) {
      const hostWall = cityWalls.find((w) => w.id === selectedGate.wallId);
      const len = hostWall ? cityWallLength(hostWall) : 0;
      const canDup = Boolean(hostWall && len >= selectedGate.width * 2 + 4);
      return {
        entityKey: `city_gate:${selectedGate.id}`,
        x: selectedGate.x,
        z: selectedGate.z,
        rotDeg: ((selectedGate.rotOffset ?? 0) * 180) / Math.PI,
        scale: clampEntityScale(selectedGate.scale ?? 1),
        elevation: clampEntityElevation(selectedGate.elevation ?? 0),
        duplicateCost: computeCityGateCost(selectedGate.mat, proficiency.costMultiplier),
        deleteRefund: computeCityGateRefund(selectedGate.cost),
        canDuplicate: canDup,
        duplicateDisabledReason: canDup ? undefined : '所属城墙段长度不足，无法再开第二门',
        moveNote: '拖动或步进将沿所属城墙段自动滑动对齐（跨墙迁移请切「城门政务→移动城门」）',
        rotateNote: '相对城墙走向微调门楼偏角（默认 0° 与城墙齐平）',
      };
    }
    if (selectedProp) {
      return {
        entityKey: `prop:${selectedProp.id}`,
        x: selectedProp.x,
        z: selectedProp.z,
        rotDeg: (selectedProp.rot * 180) / Math.PI,
        scale: clampEntityScale(selectedProp.scale),
        elevation: clampEntityElevation(selectedProp.elevation ?? 0),
        duplicateCost: computePropCost(selectedProp.kind, proficiency.costMultiplier),
        deleteRefund: computeDecorRefund(selectedProp.cost),
      };
    }
    if (selectedTree) {
      return {
        entityKey: `tree:${selectedTree.id}`,
        x: selectedTree.x,
        z: selectedTree.z,
        rotDeg: (selectedTree.rot * 180) / Math.PI,
        scale: clampEntityScale(selectedTree.scale),
        elevation: clampEntityElevation(selectedTree.elevation ?? 0),
        duplicateCost: computeTreeCost(selectedTree.species, proficiency.costMultiplier),
        deleteRefund: computeTreeRefund(selectedTree.cost),
      };
    }
    if (selectedCityWall) {
      const mx = (selectedCityWall.x1 + selectedCityWall.x2) * 0.5;
      const mz = (selectedCityWall.z1 + selectedCityWall.z2) * 0.5;
      const angle = Math.atan2(
        selectedCityWall.z2 - selectedCityWall.z1,
        selectedCityWall.x2 - selectedCityWall.x1,
      );
      return {
        entityKey: `city_wall:${selectedCityWall.id}`,
        x: mx,
        z: mz,
        rotDeg: (angle * 180) / Math.PI,
        scale: clampEntityScale(selectedCityWall.scale ?? 1),
        elevation: clampEntityElevation(selectedCityWall.elevation ?? 0),
        duplicateCost: Math.max(8, selectedCityWall.cost),
        deleteRefund: computeCityWallRefund(selectedCityWall.cost),
        scaleNote: '缩放城墙高度与厚度，两端保持与邻墙及角楼无缝衔接 · 不改原造价',
      };
    }
    if (selectedCityTower) {
      const isExtra = extraCityTowers.some((t) => t.id === selectedCityTower.id);
      return {
        entityKey: `city_tower:${selectedCityTower.id}`,
        x: selectedCityTower.x,
        z: selectedCityTower.z,
        rotDeg: (selectedCityTower.angle * 180) / Math.PI,
        scale: clampEntityScale(selectedCityTower.scale ?? 1),
        elevation: clampEntityElevation(selectedCityTower.elevation ?? 0),
        duplicateCost: 60,
        deleteRefund: isExtra ? 42 : 0,
      };
    }
    if (selectedRoadPath) {
      const centroid = getRoadPathCentroid(selectedRoadPath);
      return {
        entityKey: `road_path:${selectedRoadPath.id}`,
        x: centroid.x,
        z: centroid.z,
        rotDeg: ((selectedRoadPath.rot ?? 0) * 180) / Math.PI,
        scale: clampEntityScale(selectedRoadPath.scale ?? 1),
        scaleX: selectedRoadPath.scaleX ?? 1,
        scaleZ: selectedRoadPath.scaleZ ?? 1,
        supportsAxisScale: true,
        elevation: clampEntityElevation(selectedRoadPath.elevation ?? 0),
        duplicateCost: Math.max(4, selectedRoadPath.cost),
        deleteRefund: computeDecorRefund(selectedRoadPath.cost),
        moveNote: '按住道路直接拖动，或使用方向步进与坐标滑杆微调路径位置',
        scaleNote: '支持等比缩放，也可按东西/南北分轴拉伸路幅与长度',
      };
    }
    if (selectedTerrainStamp) {
      const isWater = selectedTerrainStamp.kind === 'river';
      const isMountain = selectedTerrainStamp.kind === 'raise';
      return {
        entityKey: `terrain_stamp:${selectedTerrainStamp.id}`,
        x: selectedTerrainStamp.x,
        z: selectedTerrainStamp.z,
        rotDeg: ((selectedTerrainStamp.rot ?? 0) * 180) / Math.PI,
        scale: clampEntityScale(selectedTerrainStamp.scale ?? 1),
        scaleX: selectedTerrainStamp.scaleX ?? 1,
        scaleZ: selectedTerrainStamp.scaleZ ?? 1,
        supportsAxisScale: true,
        elevation: clampEntityElevation(
          selectedTerrainStamp.kind === 'flatten'
            ? (selectedTerrainStamp.targetY ?? 0)
            : selectedTerrainStamp.strength,
        ),
        elevationLabel: isWater ? '水体深浅' : isMountain ? '山体起伏' : '台地微调',
        duplicateCost: 0,
        deleteRefund: 0,
        moveNote: isWater
          ? '按住水面或使用方向步进微调湖泊/河段位置，波纹与岸边自动重算'
          : '按住山体或使用方向步进微调山丘位置，周边地形与树屋自动贴合',
        scaleNote: isWater
          ? '等比放大水体面积，或按东西/南北分轴拉成长条河道/椭圆湖泊'
          : '等比缩放山体范围，或按东西/南北分轴塑形山脊走向',
      };
    }
    return null;
  }, [
    cityWalls,
    extraCityTowers,
    proficiency.costMultiplier,
    selectedCityTower,
    selectedCityWall,
    selectedGate,
    selectedModel,
    selectedProp,
    selectedRoadPath,
    selectedTerrainStamp,
    selectedTree,
  ]);

  const ActiveTimeIcon = TIME_OPTIONS.find((t) => t.id === timeOfDay)?.icon ?? Sun;
  const activeTimeLabel = TIME_OPTIONS.find((t) => t.id === timeOfDay)?.label ?? '晴昼';
  const activeSeasonLabel = SEASON_OPTIONS.find((s) => s.id === season)?.label ?? '春华';

  return (
    <div
      data-portrait-hud-root="true"
      className="relative h-full w-full overflow-hidden bg-[#f3e9d2] text-[#2c1d11]"
    >
      {mode === 'workbench' ? (
        <div className="relative h-full w-full">
          {/* Primary Canvas Stage: Fullscreen 3D Diorama by default; optional 2D Survey / Split */}
          <div
            className={`h-full w-full ${
              layoutMode === 'split' ? 'grid grid-cols-2 divide-x-2 divide-[#b98a3c]/70' : ''
            }`}
          >
            {layoutMode !== '3d_full' && (
              <section aria-label="2D 测绘蓝图" className="h-full w-full">
                <BlueprintCanvas2D
                  walls={walls}
                  models={models}
                  trees={trees}
                  cityWalls={cityWalls}
                  cityTowers={cityTowers}
                  cityGates={cityGates}
                  paths={paths}
                  props={props}
                  terrainStamps={terrainStamps}
                  terrainBrush={terrainBrush}
                  propPresetScales={propPresetScales}
                  enclosedPolygons={cityWallStats.enclosedPolygons}
                  tool={tool}
                  material={material}
                  cityWallMaterial={cityWallMaterial}
                  brushConfig={brushConfig}
                  selectedRoomId={selectedRoomId}
                  selectedGateId={selectedGateId}
                  selectedEntity={selectedEntity}
                  movingGateId={movingGateId}
                  onSelectRoom={(id) => {
                    handleSelectEntity(id ? { kind: 'building', id } : null);
                  }}
                  onSelectGate={(id) => {
                    handleSelectEntity(id ? { kind: 'city_gate', id } : null);
                  }}
                  onSelectEntity={handleSelectEntity}
                  onPaintRoom={(roomId, paintMode) => {
                    handlePaintRoom(roomId, paintMode === 'paint_wall' ? 'wall' : 'roof');
                  }}
                  onTerrainStamp={handleTerrainStamp}
                  onPlaceProp={handlePlaceProp}
                  onCommitPath={handleCommitPath}
                  onErasePropOrPath={(pos) => handleErasePropOrPath(pos)}
                  onCommitBox={handleCommitBox}
                  onCommitPolylineSegment={handleCommitPolylineSegment}
                  onEraseWall={handleEraseWall}
                  onCommitCityWallPolyline={handleCommitCityWallPolyline}
                  onCommitCityWallRect={handleCommitCityWallRect}
                  onEraseCityWall={handleEraseCityWall}
                  onPlaceOrMoveGate={handlePlaceOrMoveGate}
                  onCancelMoveGate={() => setMovingGateId(null)}
                  onPlantSingleTree={handlePlantSingleTree}
                  onPlantBrushStroke={handlePlantBrushStroke}
                  onPlantAvenue={handlePlantAvenue}
                  onEraseTrees={handleEraseTrees}
                  infiniteCoinsMode={infiniteCoinsMode}
                  hideControls={uiVisibility.hiddenPanels.blueprint_2d_controls}
                  enableKeyboardPan={mode === 'workbench' && !activeDialogue && layoutMode === '2d_survey'}
                  toolRailCollapsed={toolRailCollapsed}
                  dockCollapsed={dockCollapsed || uiVisibility.hiddenPanels.bottom_dock}
                  inspectorOpen={Boolean(selectedTransformValues && !uiVisibility.hiddenPanels.inspector)}
                  compactInspectorOpen={Boolean(
                    selectedModel && selectedTransformValues && !uiVisibility.hiddenPanels.inspector,
                  )}
                />
              </section>
            )}

            {layoutMode !== '2d_survey' && (
              <section
                aria-label="3D 县城微缩沙盘"
                className="h-full w-full"
                onPointerDownCapture={() => {
                  if (tool === 'box' || tool === 'polyline') {
                    maybeTriggerPreActionHint('drag_build');
                  } else {
                    maybeTriggerPreActionHint('pinch_orbit');
                  }
                }}
              >
                <Viewport3D
                  ref={viewportRef}
                  models={models}
                  walls={walls}
                  trees={trees}
                  cityWalls={cityWalls}
                  cityTowers={cityTowers}
                  cityGates={cityGates}
                  paths={paths}
                  props={props}
                  terrainStamps={terrainStamps}
                  selectedRoomId={selectedRoomId}
                  selectedGateId={selectedGateId}
                  selectedEntity={selectedEntity}
                  timeOfDay={timeOfDay}
                  season={season}
                  dioramaVignette={dioramaVignette}
                  qualityTier={qualityTier}
                  onSoftwareWebGLDetected={(isSw) => {
                    setIsSoftwareWebGL(isSw);
                    if (isSw && readSavedQualityTier() === null) {
                      setQualityTier('low');
                    }
                  }}
                  onAutoFallbackTo2D={(_reason, notice) => {
                    setLayoutMode('2d_survey');
                    pushToast(notice, 'warn');
                  }}
                  toolState={toolState}
                  onSelectRoom={(id) => {
                    handleSelectEntity(id ? { kind: 'building', id } : null);
                  }}
                  onSelectGate={(id) => {
                    handleSelectEntity(id ? { kind: 'city_gate', id } : null);
                  }}
                  onSelectEntity={handleSelectEntity}
                  onDragNudgeEntity={handleDragNudgeEntity}
                  onCommitBox={handleCommitBox}
                  onCommitPolylineSegment={handleCommitPolylineSegment}
                  onMoveRoom={handleMoveRoom}
                  onPaintRoom={handlePaintRoom}
                  onEraseRoom={handleDemolishRoom}
                  onEraseWall={handleEraseWall}
                  onCommitPath={handleCommitPath}
                  onPlaceProp={handlePlaceProp}
                  onErasePropOrPath={handleErasePropOrPath}
                  onTerrainStamp={handleTerrainStamp}
                  onPlantSingleTree={handlePlantSingleTree}
                  onPlantBrushStroke={handlePlantBrushStroke}
                  onPlantAvenue={handlePlantAvenue}
                  onEraseTrees={handleEraseTrees}
                  onCommitCityWallPolyline={handleCommitCityWallPolyline}
                  onCommitCityWallRect={handleCommitCityWallRect}
                  onEraseCityWall={handleEraseCityWall}
                  onPlaceOrMoveGate={handlePlaceOrMoveGate}
                  onLoadDemoCourtyard={handleLoadDemoCourtyard}
                  onCameraGesture={handleCameraGesture}
                  onCameraViewportChange={recomputeInspectorAvoid}
                  enableKeyboardPan={mode === 'workbench' && !activeDialogue}
                />
              </section>
            )}
          </div>

          {/* Fixed Non-Draggable Top-Left Master Control (44x44, z-index 48) */}
          <MasterUiMenu
            hiddenPanels={uiVisibility.hiddenPanels}
            is2DVisible={layoutMode !== '3d_full'}
            hasSelectedEntity={Boolean(selectedEntity)}
            atmosphereOpen={atmosphereOpen}
            dockCollapsed={dockCollapsed}
            tutorialActive={tutorialPhase === 'active'}
            undoResetToast={undoResetToastState}
            onResetAllPositions={handleResetUiLayout}
            onShowAllPanels={handleShowAllPanels}
            onHideAllPanels={handleHideAllPanels}
            onTogglePanel={handleToggleSinglePanel}
            onLocatePanel={handleLocateSinglePanel}
            onSummonFineTuneTab={handleSummonFineTuneTab}
          />

          {/* #1 [全局层 Global Layer] Draggable Translucent Top-Left Seal & Government Drawer Trigger (Narrow-safe compact sizing) */}
          {!uiVisibility.hiddenPanels.top_left_status && (
          <div
            ref={topLeftStatusRef}
            data-panel-id="top_left_status"
            data-menu-layer="global"
            data-dragging={topLeftDrag.isDragging ? 'true' : 'false'}
            onPointerDownCapture={topLeftDrag.bringToFront}
            style={{
              zIndex: topLeftDrag.zIndex,
              top: 'calc(var(--hud-top-gap) + var(--safe-top))',
              left: 'calc(52px + var(--hud-edge-gap) + var(--safe-left))',
              transform: `translate3d(${topLeftDrag.offset.x}px, ${topLeftDrag.offset.y}px, 0)`,
            }}
            className="xuan-glass pointer-events-auto fixed flex max-w-[min(144px,calc(100vw-246px))] items-center gap-0.5 rounded-2xl p-1 pr-1.5 max-[520px]:max-w-[min(126px,calc(100vw-218px))] max-[520px]:p-0.5 max-[520px]:pr-1 sm:max-w-none sm:gap-1 sm:pr-2.5"
          >
            <PanelEdgeHotzones dragHandleProps={topLeftDrag.dragHandleProps} roundedClass="rounded-2xl" />
            <DragGripHandle dragHandleProps={topLeftDrag.dragHandleProps} className="relative z-10 hidden h-8 w-4 sm:flex sm:w-5" />
            <button
              type="button"
              onClick={() => setDrawerOpen((o) => !o)}
              className="relative z-10 flex min-h-[34px] min-w-0 items-center gap-1.5 rounded-xl px-1 text-left transition-transform active:scale-95 sm:min-h-[36px] sm:gap-2"
              title="展开/收起政务簿（查看数值、6×6政务、第一幕挣钱与手势说明）"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#d4a64a] bg-[#8a1f2d] font-serif-cn text-xs font-black text-[#fff8ec]">
                县
              </span>
              <span className="flex min-w-0 flex-col leading-tight">
                <span className="flex items-center gap-1 whitespace-nowrap text-[11px] font-bold text-[#2c1d11] sm:gap-1.5 sm:text-xs">
                  <span className="hidden truncate font-serif-cn text-[#8a1f2d] sm:inline">{ratingInfo.title}</span>
                  <span className="hidden text-[#b98a3c] sm:inline">·</span>
                  {infiniteCoinsMode ? (
                    <span className="tabular-nums text-[#8a1f2d]">∞🪙</span>
                  ) : (
                    <span className="tabular-nums text-[#8a1f2d]">{county.coins}🪙</span>
                  )}
                </span>
                <span className="hidden text-[10px] text-[#6f5841] sm:inline">
                  {infiniteCoinsMode ? '免扣' : '政务簿'}
                  {' · '}
                  {saveSyncStatus.hasPendingLocalWrite
                    ? '待写入…'
                    : saveSyncStatus.dirty
                      ? '本地已保存/待同步'
                      : '已同步'}
                </span>
              </span>
              <ScrollText className="h-3.5 w-3.5 shrink-0 text-[#8a1f2d] sm:h-4 sm:w-4" />
            </button>
          </div>
          )}

          {/* #2 [全局层 Global Layer] Draggable Translucent Top-Right Global Action Bar (Clip-proof on narrow 375px & desktop) */}
          {!uiVisibility.hiddenPanels.top_right_toolbar && (
          <div
            ref={topRightToolbarRef}
            data-panel-id="top_right_toolbar"
            data-menu-layer="global"
            data-dragging={topRightDrag.isDragging ? 'true' : 'false'}
            onPointerDownCapture={topRightDrag.bringToFront}
            style={{
              zIndex: topRightDrag.zIndex,
              top: 'calc(var(--hud-top-gap) + var(--safe-top))',
              right: 'calc(var(--hud-edge-gap) + var(--safe-right))',
              transform: `translate3d(${topRightDrag.offset.x}px, ${topRightDrag.offset.y}px, 0)`,
            }}
            className="xuan-glass pointer-events-auto fixed flex max-w-[calc(100vw-16px-var(--safe-left)-var(--safe-right))] items-center gap-0.5 rounded-2xl p-1 max-[520px]:p-0.5 sm:gap-1"
          >
            <PanelEdgeHotzones dragHandleProps={topRightDrag.dragHandleProps} roundedClass="rounded-2xl" />
            <DragGripHandle dragHandleProps={topRightDrag.dragHandleProps} className="relative z-10 hidden h-8 w-4 sm:flex" />

            <div className="no-scrollbar relative z-10 flex max-w-full items-center gap-0.5 overflow-x-auto sm:gap-1">
              <div className="flex shrink-0 items-center">
                <button
                  type="button"
                  data-tutorial-target="btn-undo"
                  disabled={history.length === 0}
                  onClick={handleUndo}
                  aria-label="撤销"
                  title="撤销营造操作 (Ctrl+Z)"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[#2c1d11] transition-colors hover:bg-[#efe0be]/85 disabled:opacity-35 sm:h-9 sm:w-9"
                >
                  <Undo2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={future.length === 0}
                  onClick={handleRedo}
                  aria-label="重做"
                  title="重做 (Ctrl+Y)"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[#2c1d11] transition-colors hover:bg-[#efe0be]/85 disabled:opacity-35 sm:h-9 sm:w-9"
                >
                  <Redo2 className="h-4 w-4" />
                </button>
                {moveHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={handleUndoMove}
                    aria-label={`撤回移屋（剩余 ${moveHistory.length} 步）`}
                    title={`撤回最近一次长按移屋（独立移屋撤销栈 · 共 ${moveHistory.length} 步 · 不改面积）`}
                    className="ml-0.5 flex h-8 shrink-0 items-center gap-1 rounded-xl border border-[#3c6e58]/45 bg-[#eefaf2]/90 px-1.5 text-[11px] font-bold text-[#224d3b] transition-colors hover:bg-[#dff4e7] sm:h-9 sm:px-2"
                  >
                    <Move className="h-3.5 w-3.5" />
                    <span className="hidden whitespace-nowrap sm:inline">撤移</span>
                    <span className="tabular-nums rounded-full bg-[#224d3b]/15 px-1.5 py-0.2 text-[10px]">
                      {moveHistory.length}
                    </span>
                  </button>
                )}
              </div>

              <div className="h-5 w-px shrink-0 bg-[#b98a3c]/30" />

              {/* Shared Act 1/2 BGM Mute/Unmute Button (honest 3-state UI: playing / autoplay_blocked / muted) */}
              {(() => {
                const isPlaying = !bgmSnap.muted && !bgmSnap.loadError && bgmSnap.playing;
                const isBlocked = !bgmSnap.muted && !bgmSnap.loadError && !bgmSnap.playing;
                const bgmState = bgmSnap.loadError
                  ? 'error'
                  : bgmSnap.muted
                    ? 'muted'
                    : isPlaying
                      ? 'playing'
                      : 'autoplay_blocked';
                return (
                  <button
                    type="button"
                    data-bgm-toggle="true"
                    onClick={handleToggleBgmMute}
                    aria-label={
                      isBlocked
                        ? '背景音乐待点击开启（自动播放被浏览器拦截）'
                        : isPlaying
                          ? '背景音乐播放中，点击静音'
                          : '背景音乐已静音，点击开启'
                    }
                    aria-pressed={isPlaying}
                    data-bgm-state={bgmState}
                    title={
                      bgmSnap.loadError
                        ? '背景音乐暂未加载（静默降级）· 点击重试开启'
                        : bgmSnap.muted
                          ? '背景音乐已静音（与第一幕共享）· 点击开启'
                          : isBlocked
                            ? '浏览器拦截了自动播放（当前未出声）· 点击立即开启背景音乐'
                            : '背景音乐播放中（音量 45%）· 点击静音'
                    }
                    className={`relative flex h-8 shrink-0 items-center justify-center gap-1 rounded-xl transition-colors sm:h-9 ${
                      isBlocked
                        ? 'w-8 border border-amber-500/60 bg-amber-50/90 text-amber-800 hover:bg-amber-100/90 sm:w-auto sm:px-2'
                        : isPlaying
                          ? 'w-8 bg-[#8a1f2d]/12 text-[#8a1f2d] hover:bg-[#8a1f2d]/20 sm:w-9'
                          : 'w-8 text-[#7d6347] hover:bg-[#efe0be]/85 sm:w-9'
                    }`}
                  >
                    {bgmSnap.muted || bgmSnap.loadError ? (
                      <VolumeX className="h-4 w-4" />
                    ) : isBlocked ? (
                      <>
                        <Volume1 className="h-4 w-4" />
                        <span className="hidden whitespace-nowrap text-[10px] font-bold sm:inline">点开乐</span>
                        <span
                          aria-hidden="true"
                          className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-500"
                        />
                      </>
                    ) : (
                      <Volume2 className="h-4 w-4" />
                    )}
                  </button>
                );
              })()}

              {/* Global Save / Sync Status & Export-Import Quick Popover Trigger */}
              <button
                type="button"
                data-global-save-btn="true"
                aria-expanded={savePopoverOpen}
                onClick={() => {
                  setSavePopoverOpen((o) => {
                    const next = !o;
                    if (next) setAtmosphereOpen(false);
                    return next;
                  });
                }}
                title="存档同步状态 · 立即落盘 · 导出/导入存档"
                className={`relative flex h-8 shrink-0 items-center justify-center gap-1 rounded-xl px-1.5 text-xs font-bold transition-colors sm:h-9 sm:gap-1.5 sm:px-2 ${
                  savePopoverOpen
                    ? 'bg-[#8a1f2d]/12 text-[#8a1f2d]'
                    : 'text-[#2c1d11] hover:bg-[#efe0be]/85'
                }`}
              >
                <span className="relative flex items-center">
                  <Save className="h-4 w-4 text-[#224d3b]" />
                  <span
                    aria-hidden="true"
                    className={`absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full border border-[#fff8ec] ${
                      saveSyncStatus.hasPendingLocalWrite
                        ? 'bg-amber-500'
                        : saveSyncStatus.dirty
                          ? 'bg-[#2f6343]'
                          : 'bg-emerald-500'
                    }`}
                  />
                </span>
                <span className="hidden whitespace-nowrap md:inline">存档</span>
              </button>

              {/* Day/Night & 4 Seasons Popover Trigger */}
              <button
                type="button"
                onClick={() => {
                  setAtmosphereOpen((o) => {
                    const nextOpen = !o;
                    if (nextOpen) {
                      setSavePopoverOpen(false);
                      if (uiVisibilityRef.current.hiddenPanels.atmosphere_popover) {
                        updateUiHiddenPanels((prev) => ({ ...prev, atmosphere_popover: false }));
                      }
                    }
                    return nextOpen;
                  });
                }}
                title="切换昼夜与四季光影"
                className={`relative flex h-8 shrink-0 items-center justify-center gap-1 rounded-xl px-1.5 text-xs font-bold transition-colors sm:h-9 sm:gap-1.5 sm:px-2 ${
                  atmosphereOpen
                    ? 'bg-[#8a1f2d]/12 text-[#8a1f2d]'
                    : 'text-[#2c1d11] hover:bg-[#efe0be]/85'
                }`}
              >
                <ActiveTimeIcon className="h-4 w-4 text-[#c99a3b]" />
                <span className="hidden whitespace-nowrap md:inline">
                  {activeTimeLabel}·{activeSeasonLabel}
                </span>
              </button>

              {/* 2D Survey / Split Mode Switch */}
              <button
                type="button"
                data-tutorial-target="btn-layout-mode"
                onClick={cycleLayoutMode}
                title="切换 3D 沙盘 / 2D 测绘蓝图"
                className="relative flex h-8 shrink-0 items-center justify-center gap-1 rounded-xl px-1.5 text-xs font-bold text-[#2c1d11] hover:bg-[#efe0be]/85 sm:h-9 sm:px-2"
              >
                {layoutMode === '3d_full' ? (
                  <>
                    <MapIcon className="h-4 w-4 text-[#8a1f2d]" />
                    <span className="hidden whitespace-nowrap sm:inline">测绘</span>
                  </>
                ) : layoutMode === 'split' ? (
                  <>
                    <Layers className="h-4 w-4 text-[#8a1f2d]" />
                    <span className="hidden whitespace-nowrap sm:inline">分屏</span>
                  </>
                ) : (
                  <>
                    <Castle className="h-4 w-4 text-[#8a1f2d]" />
                    <span className="hidden whitespace-nowrap sm:inline">回3D</span>
                  </>
                )}
              </button>

              {/* Camera Recenter & 5km Overview */}
              {layoutMode !== '2d_survey' && (
                <>
                  <div className="h-5 w-px shrink-0 bg-[#b98a3c]/30" />
                  <div className="flex shrink-0 items-center">
                    <button
                      type="button"
                      onClick={() => viewportRef.current?.resetCamera()}
                      title="回到县城中心"
                      aria-label="回到县城中心"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[#8a1f2d] hover:bg-[#efe0be]/85 sm:h-9 sm:w-9"
                    >
                      <Compass className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => viewportRef.current?.setOverviewCamera()}
                      title="鸟瞰 5000m 县城全境"
                      aria-label="鸟瞰 5000m 县城全境"
                      className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#6f5841] hover:bg-[#efe0be]/85 sm:flex"
                    >
                      <Maximize2 className="h-4 w-4" />
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
          )}

          {/* [全局层 Global Layer] Quick Save / Sync / Export / Import Popover */}
          {savePopoverOpen && (
            <div
              data-panel-id="save_sync_popover"
              data-menu-layer="global"
              style={{ marginTop: 'var(--safe-top)' }}
              className={`xuan-glass pointer-events-auto fixed right-2 z-[42] w-[min(280px,calc(100vw-16px))] rounded-2xl p-3 text-[#2c1d11] sm:right-3 ${
                layoutMode !== '3d_full'
                  ? `${toolRailCollapsed ? 'top-[112px]' : 'top-[172px]'} sm:top-[120px]`
                  : `${toolRailCollapsed ? 'top-[108px]' : 'top-[122px]'} sm:top-[66px]`
              }`}
            >
              <div className="mb-2 flex items-center justify-between border-b border-[#b98a3c]/25 pb-1.5">
                <div className="flex items-center gap-1.5">
                  <HardDrive className="h-3.5 w-3.5 text-[#224d3b]" />
                  <span className="font-serif-cn text-xs font-black text-[#8a1f2d]">存档与同步中心</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSavePopoverOpen(false)}
                  aria-label="关闭存档浮层"
                  className="rounded-md px-1.5 py-0.5 text-[11px] font-bold text-[#6f5841] hover:bg-[#efe0be]"
                >
                  收起
                </button>
              </div>
              <div className="space-y-2 text-[11px]">
                <div className="flex items-center justify-between rounded-xl border border-[#b98a3c]/35 bg-[#f7ebd1]/80 px-2.5 py-1.5">
                  <span className="flex items-center gap-1 font-bold text-[#224d3b]">
                    <CloudOff className="h-3.5 w-3.5" />
                    {saveSyncStatus.hasPendingLocalWrite
                      ? '写入队列合并中…'
                      : saveSyncStatus.dirty
                        ? '本地已保存 / 待同步'
                        : '本地与同步状态一致'}
                  </span>
                  <span className="tabular-nums text-[10px] font-bold text-[#6f5841]">
                    v{saveSyncStatus.schemaVersion} · rev {saveSyncStatus.revision}
                  </span>
                </div>
                <div className="flex items-center justify-between px-0.5 text-[10px] text-[#6f5841]">
                  <span>
                    存储：{saveSyncStatus.backend === 'indexeddb' ? 'IndexedDB（主）' : 'localStorage（回退）'}
                  </span>
                  <span>{saveSyncStatus.endpointConfigured ? '同步端点已配置' : '纯离线零网络'}</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={handleFlushSaveNow}
                    className="flex min-h-[34px] items-center justify-center gap-1 rounded-xl border border-[#3c6e58]/50 bg-[#eefaf2] px-2 text-[11px] font-bold text-[#1d4a34] hover:bg-[#dff4e7]"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>立即落盘</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportSaveJson}
                    className="flex min-h-[34px] items-center justify-center gap-1 rounded-xl border border-[#b98a3c]/50 bg-[#fff8ec] px-2 text-[11px] font-bold text-[#2c1d11] hover:bg-[#efe0be]"
                  >
                    <Download className="h-3.5 w-3.5 text-[#8a1f2d]" />
                    <span>导出 JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => saveQuickImportRef.current?.click()}
                    className="flex min-h-[34px] items-center justify-center gap-1 rounded-xl border border-[#b98a3c]/50 bg-[#fff8ec] px-2 text-[11px] font-bold text-[#2c1d11] hover:bg-[#efe0be]"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#8a1f2d]" />
                    <span>导入 JSON</span>
                  </button>
                  <button
                    type="button"
                    disabled={restorableBackupCount === 0}
                    onClick={handleRestoreLatestBackup}
                    className="flex min-h-[34px] items-center justify-center gap-1 rounded-xl border border-[#b98a3c]/50 bg-[#fff8ec] px-2 text-[11px] font-bold text-[#6f5841] hover:bg-[#efe0be] disabled:opacity-45"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>恢复备份{restorableBackupCount > 0 ? `(${restorableBackupCount})` : ''}</span>
                  </button>
                </div>
                <input
                  ref={saveQuickImportRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    void file.text().then((txt) => {
                      handleImportSaveJson(txt);
                      setSavePopoverOpen(false);
                    });
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    setSavePopoverOpen(false);
                    setDrawerOpen(true);
                  }}
                  className="w-full rounded-xl border border-[#b98a3c]/35 bg-[#f7ebd1]/70 py-1.5 text-[10px] font-bold text-[#6f5841] hover:bg-[#efe0be]"
                >
                  打开政务簿查看完整存档详情 →
                </button>
              </div>
            </div>
          )}

          {/* #3 [全局层 Global Layer] Draggable Translucent Atmosphere (Day/Night & Seasons) Popover */}
          {atmosphereOpen && !uiVisibility.hiddenPanels.atmosphere_popover && (
            <div
              ref={atmospherePopoverRef}
              data-panel-id="atmosphere_popover"
              data-menu-layer="global"
              data-dragging={atmosphereDrag.isDragging ? 'true' : 'false'}
              onPointerDownCapture={atmosphereDrag.bringToFront}
              style={{
                zIndex: atmosphereDrag.zIndex,
                marginTop: 'var(--safe-top)',
                transform: `translate3d(${atmosphereDrag.offset.x}px, ${atmosphereDrag.offset.y}px, 0)`,
              }}
              className={`xuan-glass pointer-events-auto fixed right-2 w-[min(264px,calc(100vw-16px))] rounded-2xl p-3 sm:right-3 ${
                layoutMode !== '3d_full'
                  ? `${toolRailCollapsed ? 'top-[112px]' : 'top-[172px]'} sm:top-[120px]`
                  : `${toolRailCollapsed ? 'top-[108px]' : 'top-[122px]'} sm:top-[66px]`
              }`}
            >
              <PanelEdgeHotzones dragHandleProps={atmosphereDrag.dragHandleProps} roundedClass="rounded-2xl" />
              <div
                {...atmosphereDrag.dragHandleProps}
                title="按住拖动光影面板 · 双击复位"
                className="xuan-drag-handle relative z-10 mb-2 flex items-center justify-between border-b border-[#b98a3c]/25 pb-1.5"
              >
                <div className="flex items-center gap-1">
                  <DragGripHandle dragHandleProps={atmosphereDrag.dragHandleProps} className="h-6 w-4" />
                  <span className="font-serif-cn text-xs font-black text-[#8a1f2d]">天时与四季风物</span>
                </div>
                <button
                  type="button"
                  onClick={() => setAtmosphereOpen(false)}
                  aria-label="关闭昼夜四季浮层"
                  className="rounded-md px-1.5 py-0.5 text-[11px] font-bold text-[#6f5841] hover:bg-[#efe0be]"
                >
                  收起
                </button>
              </div>

              <div className="relative z-10">
                <div className="mb-1.5 text-[11px] font-bold text-[#6f5841]">天时昼夜</div>
                <div className="grid grid-cols-4 gap-1">
                  {TIME_OPTIONS.map(({ id, label, icon: Icon }) => {
                    const active = timeOfDay === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setTimeOfDay(id);
                          commitAllState(
                            wallsRef.current,
                            buildingsRef.current,
                            (p) => p,
                            undefined,
                            undefined,
                            undefined,
                            undefined,
                            undefined,
                            undefined,
                            id,
                            seasonRef.current,
                          );
                        }}
                        className={`flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-xl border text-[11px] font-bold ${
                          active
                            ? 'border-[#d4a64a] bg-[#8a1f2d] text-[#fff8ec]'
                            : 'border-[#b98a3c]/40 bg-[#f7ebd1]/90 text-[#2c1d11]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="mb-1.5 mt-3 text-[11px] font-bold text-[#6f5841]">四季风物</div>
                <div className="grid grid-cols-4 gap-1">
                  {SEASON_OPTIONS.map(({ id, label, icon: Icon }) => {
                    const active = season === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setSeason(id);
                          commitAllState(
                            wallsRef.current,
                            buildingsRef.current,
                            (p) => p,
                            undefined,
                            undefined,
                            undefined,
                            undefined,
                            undefined,
                            undefined,
                            timeRef.current,
                            id,
                          );
                        }}
                        className={`flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-xl border text-[11px] font-bold ${
                          active
                            ? 'border-[#5a9b6c] bg-[#2f6343] text-[#fff8ec]'
                            : 'border-[#b98a3c]/40 bg-[#f7ebd1]/90 text-[#2c1d11]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3 border-t border-[#b98a3c]/25 pt-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#6f5841]">画质与性能档位</span>
                    <span className="text-[10px] font-semibold text-[#8a6a43]">
                      {isSoftwareWebGL ? '软渲染保护' : QUALITY_PRESETS[qualityTier].textureSize + 'px'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['low', 'mid', 'high'] as const).map((tier) => {
                      const active = qualityTier === tier;
                      const cfg = QUALITY_PRESETS[tier];
                      return (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => {
                            setQualityTier(tier);
                            writeSavedQualityTier(tier);
                          }}
                          className={`flex min-h-[34px] items-center justify-center rounded-xl border text-[11px] font-bold transition-colors ${
                            active
                              ? 'border-[#d4a64a] bg-[#2c1d11] text-[#fff8ec]'
                              : 'border-[#b98a3c]/40 bg-[#f7ebd1]/90 text-[#2c1d11] hover:bg-[#efe0be]'
                          }`}
                        >
                          {tier === 'low' ? '低·' : tier === 'mid' ? '中·' : '高·'}
                          {cfg.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1 text-[10px] text-[#6f5841]">
                    {isSoftwareWebGL
                      ? '检测到软件 WebGL，已自动关闭阴影/Bloom/粒子以保障流畅'
                      : QUALITY_PRESETS[qualityTier].shortDesc}
                  </p>
                </div>

                <div className="mt-2.5 flex items-center justify-between border-t border-[#b98a3c]/25 pt-2.5">
                  <span className="text-[11px] font-semibold text-[#6f5841]">微缩景深氛围</span>
                  <button
                    type="button"
                    onClick={() => setDioramaVignette((v) => !v)}
                    className={`min-h-[30px] rounded-lg border px-2.5 text-[11px] font-bold ${
                      dioramaVignette
                        ? 'border-[#d4a64a] bg-[#2c1d11] text-[#fff8ec]'
                        : 'border-[#b98a3c]/50 bg-[#f7ebd1] text-[#6f5841]'
                    }`}
                  >
                    {dioramaVignette ? '已开启' : '已关闭'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Live Status Fallback Capsule when inspector is manually pinned over the selected entity (>12% overlap) */}
          {selectedTransformValues && !uiVisibility.hiddenPanels.inspector && showPinnedOverlapCapsule && (
            <div className="pointer-events-none fixed inset-x-0 top-[62px] z-[38] flex justify-center px-3">
              <div className="xuan-glass pointer-events-auto flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-bold tabular-nums text-[#2c1d11]">
                <span className="text-[#8a1f2d]">实时姿态</span>
                <span>X {selectedTransformValues.x.toFixed(1)}m</span>
                <span>Z {selectedTransformValues.z.toFixed(1)}m</span>
                <span>转 {Math.round(selectedTransformValues.rotDeg)}°</span>
                <span>缩 {selectedTransformValues.scale.toFixed(2)}×</span>
                <span>
                  高 {selectedTransformValues.elevation >= 0 ? '+' : ''}
                  {selectedTransformValues.elevation.toFixed(2)}m
                </span>
              </div>
            </div>
          )}

          {/* ① [工具层 Tool Layer] Collapsible Persistent Standalone Mode Bar OUTSIDE bottom_dock (Select / Build / Paint / Terrain / Erase) */}
          {(() => {
            const isSelectMode = tool === 'select';
            const isEraseMode =
              tool === 'erase' ||
              tool === 'prop_erase' ||
              tool === 'tree_erase' ||
              tool === 'cw_erase';
            const isPaintMode = tool === 'paint_wall' || tool === 'paint_roof';
            const isTerrainMode =
              tool === 'terrain_raise' ||
              tool === 'terrain_flatten' ||
              tool === 'terrain_river' ||
              tool === 'tree_single' ||
              tool === 'tree_brush' ||
              tool === 'tree_avenue';
            const isBuildMode =
              !isSelectMode && !isEraseMode && !isPaintMode && !isTerrainMode && tool !== 'pan';

            const activeModeMeta = resolveToolRailModeMeta(tool);
            const ActiveModeIcon =
              activeModeMeta.id === 'select'
                ? MousePointerClick
                : activeModeMeta.id === 'paint'
                  ? Palette
                  : activeModeMeta.id === 'terrain'
                    ? Mountain
                    : activeModeMeta.id === 'erase'
                      ? Eraser
                      : Hammer;

            const resolveEraseTool = (): DrawTool => {
              if (dockTab === 'path_prop') return 'prop_erase';
              if (dockTab === 'terrain') return 'tree_erase';
              if (dockTab === 'citywall') return 'cw_erase';
              return 'erase';
            };

            const resolveBuildResumeTool = (): DrawTool => {
              const prev = lastBuildToolRef.current;
              if (
                prev &&
                prev !== 'select' &&
                prev !== 'pan' &&
                prev !== 'paint_wall' &&
                prev !== 'paint_roof' &&
                prev !== 'erase' &&
                prev !== 'prop_erase' &&
                prev !== 'tree_erase' &&
                prev !== 'cw_erase' &&
                !prev.startsWith('terrain_') &&
                !prev.startsWith('tree_')
              ) {
                return prev;
              }
              return 'box';
            };

            return (
              <nav
                aria-label="工具层操作模式"
                data-menu-layer="tool"
                data-tool-rail-collapsed={toolRailCollapsed ? 'true' : 'false'}
                data-active-tool-mode={activeModeMeta.id}
                style={{
                  top: 'calc(54px + var(--hud-top-gap) + var(--safe-top))',
                  left: 'calc(var(--hud-edge-gap) + var(--safe-left))',
                }}
                className="pointer-events-none fixed z-[34] max-w-[calc(100vw-16px-var(--safe-left)-var(--safe-right))]"
              >
                {toolRailCollapsed ? (
                  <button
                    type="button"
                    data-tool-rail-toggle="true"
                    data-tool-rail-mini="true"
                    aria-expanded={false}
                    aria-controls="tool-layer-menu"
                    aria-label={`展开左侧工具菜单（当前：${activeModeMeta.label}）`}
                    title={`展开左侧工具菜单 · 当前：${activeModeMeta.label}${activeModeMeta.shortcut ? ` (${activeModeMeta.shortcut})` : ''}`}
                    onClick={toggleToolRailCollapsed}
                    className="xuan-glass pointer-events-auto relative flex min-h-[44px] min-w-[44px] items-center gap-1.5 rounded-2xl border border-[#b98a3c]/65 px-2 py-1 text-[#2c1d11] shadow-md transition-all duration-200 ease-out hover:border-[#d4a64a] hover:bg-[#fff8ec] active:scale-95"
                  >
                    <span
                      className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border ${activeModeMeta.borderColor} ${activeModeMeta.accentBg} text-[#fff8ec] shadow-sm`}
                    >
                      <ActiveModeIcon className="h-4 w-4" />
                      {selectedEntity && (
                        <span
                          aria-hidden="true"
                          className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#f5d88e] ring-1 ring-[#8a1f2d]"
                        />
                      )}
                    </span>
                    <span className="font-serif-cn text-xs font-black whitespace-nowrap text-[#2c1d11]">
                      {activeModeMeta.label}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#6f5841]" />
                  </button>
                ) : (
                  <div
                    id="tool-layer-menu"
                    className="xuan-glass pointer-events-auto flex max-w-[calc(100vw-16px)] items-center gap-1 overflow-x-auto rounded-2xl p-1 transition-all duration-200 ease-out no-scrollbar sm:flex-col sm:overflow-visible sm:p-1.5"
                  >
                    {/* Explicit Master Collapse Toggle (>=44px touch target) */}
                    <button
                      type="button"
                      data-tool-rail-toggle="true"
                      aria-expanded={true}
                      aria-controls="tool-layer-menu"
                      aria-label="收起左侧工具菜单"
                      title="收起左侧工具菜单（收起后快捷键仍生效）"
                      onClick={toggleToolRailCollapsed}
                      className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-0.5 rounded-xl border border-[#b98a3c]/45 bg-[#f7ebd1]/95 px-2 text-[11px] font-bold whitespace-nowrap text-[#6f5841] transition-colors hover:bg-[#efe0be] hover:text-[#2c1d11] active:scale-95 sm:min-h-[34px] sm:w-[58px] sm:px-1"
                    >
                      <ChevronLeft className="h-3.5 w-3.5 shrink-0" />
                      <span className="font-serif-cn text-[10px] font-black">收起</span>
                    </button>

                    <div className="h-5 w-px shrink-0 bg-[#b98a3c]/30 sm:h-px sm:w-8" />

                    {/* Standalone Persistent Select Tool (peer-level with Build tools, OUTSIDE bottom_dock) */}
                    <button
                      type="button"
                      data-tool-select-standalone="true"
                      data-tutorial-target="tool-select"
                      data-active={isSelectMode ? 'true' : 'false'}
                      aria-pressed={isSelectMode}
                      onClick={() => {
                        activateTool('select', { keepSelection: true });
                        maybeTriggerPreActionHint('long_press_move');
                      }}
                      title="独立点选工具 (快捷键 V)：点选房屋/山水/湖泊/城墙/树木/桥梁/道路微调，长按屋顶移屋"
                      className={`relative flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-xl border px-2.5 text-xs font-bold whitespace-nowrap transition-all sm:min-h-[44px] sm:w-[58px] sm:flex-col sm:gap-0.5 sm:px-1 ${
                        isSelectMode
                          ? 'border-[#d4a64a] bg-[#8a1f2d] text-[#fff8ec] shadow-md ring-2 ring-[#d4a64a]/80'
                          : 'border-[#b98a3c]/50 bg-[#fff8ec]/95 text-[#2c1d11] hover:bg-[#efe0be]'
                      }`}
                    >
                      <MousePointerClick className="h-4 w-4" />
                      <span className="text-[11px]">点选</span>
                      {selectedEntity && (
                        <span
                          aria-hidden="true"
                          className="absolute right-1 top-1 h-2 w-2 rounded-full bg-[#f5d88e] ring-1 ring-[#8a1f2d]"
                        />
                      )}
                    </button>

                    <div className="h-5 w-px shrink-0 bg-[#b98a3c]/30 sm:h-px sm:w-8" />

                    {/* Peer Mode: 建造 (Build Houses / Roads / Props / City Walls) */}
                    <button
                      type="button"
                      data-tool-mode="build"
                      data-active={isBuildMode ? 'true' : 'false'}
                      aria-pressed={isBuildMode}
                      onClick={() => activateTool(resolveBuildResumeTool(), { openDock: true })}
                      title="建造模式 (快捷键 B)：切回建造工具并展开素材层，保留已完成微调"
                      className={`flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-xl border px-2.5 text-xs font-bold whitespace-nowrap transition-all sm:min-h-[44px] sm:w-[58px] sm:flex-col sm:gap-0.5 sm:px-1 ${
                        isBuildMode
                          ? 'border-[#d4a64a] bg-[#2c1d11] text-[#fff8ec] shadow-sm ring-2 ring-[#d4a64a]/70'
                          : 'border-[#b98a3c]/40 bg-[#f7ebd1]/90 text-[#4a3525] hover:bg-[#efe0be]'
                      }`}
                    >
                      <Hammer className="h-4 w-4" />
                      <span className="text-[11px]">建造</span>
                    </button>

                    {/* Peer Mode: 粉刷 (Paint Walls & Roofs) */}
                    <button
                      type="button"
                      data-tool-mode="paint"
                      data-active={isPaintMode ? 'true' : 'false'}
                      aria-pressed={isPaintMode}
                      onClick={() => activateTool('paint_wall', { openDock: true })}
                      title="粉刷模式 (快捷键 C)：展开墙漆与瓦色色板"
                      className={`flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-xl border px-2.5 text-xs font-bold whitespace-nowrap transition-all sm:min-h-[44px] sm:w-[58px] sm:flex-col sm:gap-0.5 sm:px-1 ${
                        isPaintMode
                          ? 'border-[#d4a64a] bg-[#7c3e5a] text-[#fff8ec] shadow-sm ring-2 ring-[#d4a64a]/70'
                          : 'border-[#b98a3c]/40 bg-[#f7ebd1]/90 text-[#4a3525] hover:bg-[#efe0be]'
                      }`}
                    >
                      <Palette className="h-4 w-4" />
                      <span className="text-[11px]">粉刷</span>
                    </button>

                    {/* Peer Mode: 塑形 (Terrain Mountains / Rivers / Trees) */}
                    <button
                      type="button"
                      data-tool-mode="terrain"
                      data-active={isTerrainMode ? 'true' : 'false'}
                      aria-pressed={isTerrainMode}
                      onClick={() => activateTool('terrain_raise', { openDock: true })}
                      title="山水塑形模式：造山、挖河引水、植树造林"
                      className={`flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-xl border px-2.5 text-xs font-bold whitespace-nowrap transition-all sm:min-h-[44px] sm:w-[58px] sm:flex-col sm:gap-0.5 sm:px-1 ${
                        isTerrainMode
                          ? 'border-[#d4a64a] bg-[#2f6343] text-[#fff8ec] shadow-sm ring-2 ring-[#d4a64a]/70'
                          : 'border-[#b98a3c]/40 bg-[#f7ebd1]/90 text-[#4a3525] hover:bg-[#efe0be]'
                      }`}
                    >
                      <Mountain className="h-4 w-4" />
                      <span className="text-[11px]">塑形</span>
                    </button>

                    {/* Peer Mode: 拆改 (Context-aware Erase) */}
                    <button
                      type="button"
                      data-tool-mode="erase"
                      data-active={isEraseMode ? 'true' : 'false'}
                      aria-pressed={isEraseMode}
                      onClick={() => activateTool(resolveEraseTool(), { openDock: true })}
                      title="拆改模式 (快捷键 E)：拆除房屋/路饰/树木/城墙（自动退还造价并支持撤销）"
                      className={`flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-xl border px-2.5 text-xs font-bold whitespace-nowrap transition-all sm:min-h-[44px] sm:w-[58px] sm:flex-col sm:gap-0.5 sm:px-1 ${
                        isEraseMode
                          ? 'border-[#d4a64a] bg-[#b03a2e] text-[#fff8ec] shadow-sm ring-2 ring-[#d4a64a]/75'
                          : 'border-[#b98a3c]/40 bg-[#f7ebd1]/90 text-[#8a1f2d] hover:bg-[#fae2db]'
                      }`}
                    >
                      <Eraser className="h-4 w-4" />
                      <span className="text-[11px]">拆改</span>
                    </button>
                  </div>
                )}
              </nav>
            );
          })()}

          {/* #4 Unified Draggable, Translucent & Auto-Avoiding Inspector (Compact floating card for buildings on mobile & desktop, clear of bottom_dock and left tool mini-button) */}
          {selectedTransformValues && !uiVisibility.hiddenPanels.inspector && (() => {
            const isCompactBuildingCard = Boolean(selectedModel);
            const isDockVisuallyCollapsed = dockCollapsed || uiVisibility.hiddenPanels.bottom_dock;
            return (
            <div
              data-inspector-anchor="true"
              data-compact-building-anchor={isCompactBuildingCard ? 'true' : 'false'}
              style={
                isCompactBuildingCard
                  ? {
                      right: 'calc(var(--hud-edge-gap) + var(--safe-right))',
                    }
                  : {
                      paddingBottom: 'var(--safe-bottom)',
                    }
              }
              className={
                isCompactBuildingCard
                  ? `pointer-events-none fixed left-auto top-auto z-[45] flex w-[min(78vw,300px)] justify-end sm:bottom-auto sm:z-[35] sm:w-[min(308px,calc(100vw-24px))] ${
                      isDockVisuallyCollapsed
                        ? 'bottom-[calc(52px+var(--safe-bottom))]'
                        : 'bottom-[calc(154px+var(--safe-bottom))] max-[520px]:bottom-[calc(146px+var(--safe-bottom))]'
                    } ${
                      layoutMode === '2d_survey'
                        ? 'sm:top-[calc(124px+var(--safe-top))]'
                        : 'sm:top-[calc(68px+var(--safe-top))]'
                    }`
                  : `pointer-events-none fixed inset-x-0 bottom-0 top-auto z-[45] flex w-full justify-center sm:inset-x-auto sm:bottom-auto sm:right-[calc(12px+var(--safe-right))] sm:z-[35] sm:w-[min(344px,calc(100vw-24px))] sm:justify-end ${
                      layoutMode === '2d_survey'
                        ? 'sm:top-[calc(124px+var(--safe-top))]'
                        : 'sm:top-[calc(68px+var(--safe-top))]'
                    }`
              }
            >
              {selectedModel ? (
                <DraggableFloatingShell
                  compact
                  title={`${selectedModel.meta.customName || selectedModel.meta.plaque} · ${selectedModel.meta.floors}层`}
                  subtitle={`${ROOF_LABELS[selectedModel.roofType].name} · ${selectedModel.topology.area.toFixed(1)}㎡ · 纳民+${selectedModel.population}`}
                  badge={
                    (selectedModel.meta.repairState ?? 'intact') === 'ruined'
                      ? '待修'
                      : (selectedModel.meta.repairState ?? 'intact') === 'repairing'
                        ? `修${selectedModel.meta.repairProgress ?? 50}%`
                        : '完好'
                  }
                  badgeTone={selectedModel.meta.repairState ?? 'intact'}
                  iconText={selectedModel.meta.customName || selectedModel.meta.plaque}
                  iconBg={
                    (selectedModel.meta.repairState ?? 'intact') === 'ruined'
                      ? '#564c42'
                      : PLAQUE_CONFIGS[selectedModel.meta.plaque].plaqueBg
                  }
                  onClose={() => handleSelectEntity(null)}
                  autoAvoidOffset={autoAvoidOffset}
                  autoAvoidEnabled={autoAvoidEnabled}
                  isAvoided={isInspectorAvoided}
                  isEditing={isTransformEditing}
                  onToggleAutoAvoid={() => setAutoAvoidEnabled((v) => !v)}
                  onResetPosition={() => {
                    autoAvoidSlotRef.current = 'right_top';
                    setAutoAvoidOffset({ x: 0, y: 0 });
                    setIsInspectorAvoided(false);
                    setShowPinnedOverlapCapsule(false);
                    window.requestAnimationFrame(() => recomputeInspectorAvoid());
                  }}
                  onLayoutStateChange={handleInspectorLayoutStateChange}
                  panelElRef={(el) => {
                    inspectorElRef.current = el;
                  }}
                  tabs={{
                    primaryLabel: '政务装潢',
                    secondaryLabel: '姿态微调',
                    activeTab: inspectorTab,
                    onTabChange: setInspectorTab,
                  }}
                >
                  {inspectorTab === 'primary' ? (
                    <BuildingInspectorCard
                      embedded
                      model={selectedModel}
                      coins={county.coins}
                      infiniteCoinsMode={infiniteCoinsMode}
                      onClose={() => handleSelectEntity(null)}
                      onRepairBuilding={handleRepairBuilding}
                      onChangePlaque={handleChangePlaque}
                      onChangeFloors={handleChangeFloors}
                      onChangeWallPaint={handleChangeWallPaintDirect}
                      onChangeRoofPaint={handleChangeRoofPaintDirect}
                      onChangeRoofOverride={handleChangeRoofOverride}
                      onChangeStyleParams={handleChangeStyleParams}
                      onDemolish={handleDemolishRoom}
                    />
                  ) : (
                    <EntityTransformPanel
                      values={selectedTransformValues}
                      coins={county.coins}
                      infiniteCoinsMode={infiniteCoinsMode}
                      canRevert={hasSelectionEdits}
                      onBeginEdit={handleBeginTransformEdit}
                      onEndEdit={handleEndTransformEdit}
                      onNudge={handleNudgeSelected}
                      onSetPosition={handleSetSelectedPosition}
                      onSetRotationDeg={handleSetSelectedRotationDeg}
                      onSetScale={handleSetSelectedScale}
                      onSetElevation={handleSetSelectedElevation}
                      onDuplicate={handleDuplicateSelected}
                      onDelete={handleDeleteSelected}
                      onRevert={handleRevertSelectedTransform}
                      onConfirm={handleConfirmSelectedTransform}
                    />
                  )}
                </DraggableFloatingShell>
              ) : selectedGate ? (
                <DraggableFloatingShell
                  title={selectedGate.name}
                  subtitle={`${CITY_WALL_SPECS[selectedGate.mat].label} · 门洞 ${selectedGate.width.toFixed(1)}m · ${selectedGate.isOpen ? '敞开' : '闭守'}`}
                  badge="城门楼"
                  iconText="门"
                  iconBg="#5c3a21"
                  onClose={() => handleSelectEntity(null)}
                  autoAvoidOffset={autoAvoidOffset}
                  autoAvoidEnabled={autoAvoidEnabled}
                  isAvoided={isInspectorAvoided}
                  isEditing={isTransformEditing}
                  onToggleAutoAvoid={() => setAutoAvoidEnabled((v) => !v)}
                  onResetPosition={() => {
                    autoAvoidSlotRef.current = 'right_top';
                    setAutoAvoidOffset({ x: 0, y: 0 });
                    setIsInspectorAvoided(false);
                    setShowPinnedOverlapCapsule(false);
                    window.requestAnimationFrame(() => recomputeInspectorAvoid());
                  }}
                  onLayoutStateChange={handleInspectorLayoutStateChange}
                  panelElRef={(el) => {
                    inspectorElRef.current = el;
                  }}
                  tabs={{
                    primaryLabel: '城门政务',
                    secondaryLabel: '姿态微调',
                    activeTab: inspectorTab,
                    onTabChange: setInspectorTab,
                  }}
                >
                  {inspectorTab === 'primary' ? (
                    <CityGateInspectorCard
                      embedded
                      gate={selectedGate}
                      isMoving={movingGateId === selectedGate.id}
                      infiniteCoinsMode={infiniteCoinsMode}
                      onClose={() => handleSelectEntity(null)}
                      onRename={handleRenameGate}
                      onToggleOpen={handleToggleGateOpen}
                      onStartMove={(id) => {
                        setMovingGateId(id);
                        activateTool('cw_gate', { keepSelection: true, keepMovingGate: true, openDock: true });
                        pushToast('点击任意城墙段即可将城门迁至新位', 'info');
                      }}
                      onCancelMove={() => setMovingGateId(null)}
                      onDemolish={handleDemolishGate}
                    />
                  ) : (
                    <EntityTransformPanel
                      values={selectedTransformValues}
                      coins={county.coins}
                      infiniteCoinsMode={infiniteCoinsMode}
                      canRevert={hasSelectionEdits}
                      onBeginEdit={handleBeginTransformEdit}
                      onEndEdit={handleEndTransformEdit}
                      onNudge={handleNudgeSelected}
                      onSetPosition={handleSetSelectedPosition}
                      onSetRotationDeg={handleSetSelectedRotationDeg}
                      onSetScale={handleSetSelectedScale}
                      onSetElevation={handleSetSelectedElevation}
                      onDuplicate={handleDuplicateSelected}
                      onDelete={handleDeleteSelected}
                      onRevert={handleRevertSelectedTransform}
                      onConfirm={handleConfirmSelectedTransform}
                    />
                  )}
                </DraggableFloatingShell>
              ) : selectedProp ? (
                <DraggableFloatingShell
                  title={PROP_SPECS[selectedProp.kind].label}
                  subtitle={`饰品道具 · 当前 ${clampEntityScale(selectedProp.scale).toFixed(2)}× · 造价 ${selectedProp.cost}🪙`}
                  badge={selectedProp.kind === 'bridge' ? '桥梁微调' : '饰品微调'}
                  iconText={PROP_SPECS[selectedProp.kind].label}
                  iconBg="#945a28"
                  onClose={() => handleSelectEntity(null)}
                  autoAvoidOffset={autoAvoidOffset}
                  autoAvoidEnabled={autoAvoidEnabled}
                  isAvoided={isInspectorAvoided}
                  isEditing={isTransformEditing}
                  onToggleAutoAvoid={() => setAutoAvoidEnabled((v) => !v)}
                  onResetPosition={() => {
                    autoAvoidSlotRef.current = 'right_top';
                    setAutoAvoidOffset({ x: 0, y: 0 });
                    setIsInspectorAvoided(false);
                    setShowPinnedOverlapCapsule(false);
                    window.requestAnimationFrame(() => recomputeInspectorAvoid());
                  }}
                  onLayoutStateChange={handleInspectorLayoutStateChange}
                  panelElRef={(el) => {
                    inspectorElRef.current = el;
                  }}
                >
                  <EntityTransformPanel
                    values={selectedTransformValues}
                    coins={county.coins}
                    infiniteCoinsMode={infiniteCoinsMode}
                    canRevert={hasSelectionEdits}
                    onBeginEdit={handleBeginTransformEdit}
                    onEndEdit={handleEndTransformEdit}
                    onNudge={handleNudgeSelected}
                    onSetPosition={handleSetSelectedPosition}
                    onSetRotationDeg={handleSetSelectedRotationDeg}
                    onSetScale={handleSetSelectedScale}
                    onSetElevation={handleSetSelectedElevation}
                    onDuplicate={handleDuplicateSelected}
                    onDelete={handleDeleteSelected}
                    onRevert={handleRevertSelectedTransform}
                    onConfirm={handleConfirmSelectedTransform}
                  />
                </DraggableFloatingShell>
              ) : selectedTree ? (
                <DraggableFloatingShell
                  title={TREE_SPECIES_CONFIGS[selectedTree.species].label}
                  subtitle={`绿化树木 · 当前 ${clampEntityScale(selectedTree.scale).toFixed(2)}× · 造价 ${selectedTree.cost}🪙`}
                  badge="树木微调"
                  iconText="树"
                  iconBg="#2f6343"
                  onClose={() => handleSelectEntity(null)}
                  autoAvoidOffset={autoAvoidOffset}
                  autoAvoidEnabled={autoAvoidEnabled}
                  isAvoided={isInspectorAvoided}
                  isEditing={isTransformEditing}
                  onToggleAutoAvoid={() => setAutoAvoidEnabled((v) => !v)}
                  onResetPosition={() => {
                    autoAvoidSlotRef.current = 'right_top';
                    setAutoAvoidOffset({ x: 0, y: 0 });
                    setIsInspectorAvoided(false);
                    setShowPinnedOverlapCapsule(false);
                    window.requestAnimationFrame(() => recomputeInspectorAvoid());
                  }}
                  onLayoutStateChange={handleInspectorLayoutStateChange}
                  panelElRef={(el) => {
                    inspectorElRef.current = el;
                  }}
                >
                  <EntityTransformPanel
                    values={selectedTransformValues}
                    coins={county.coins}
                    infiniteCoinsMode={infiniteCoinsMode}
                    canRevert={hasSelectionEdits}
                    onBeginEdit={handleBeginTransformEdit}
                    onEndEdit={handleEndTransformEdit}
                    onNudge={handleNudgeSelected}
                    onSetPosition={handleSetSelectedPosition}
                    onSetRotationDeg={handleSetSelectedRotationDeg}
                    onSetScale={handleSetSelectedScale}
                    onSetElevation={handleSetSelectedElevation}
                    onDuplicate={handleDuplicateSelected}
                    onDelete={handleDeleteSelected}
                    onRevert={handleRevertSelectedTransform}
                    onConfirm={handleConfirmSelectedTransform}
                  />
                </DraggableFloatingShell>
              ) : selectedCityWall ? (
                <DraggableFloatingShell
                  title={CITY_WALL_SPECS[selectedCityWall.mat].label}
                  subtitle={`长 ${cityWallLength(selectedCityWall).toFixed(1)}m · 断面 ${clampEntityScale(selectedCityWall.scale ?? 1).toFixed(2)}×`}
                  badge="城墙段"
                  iconText="城"
                  iconBg="#5c3a21"
                  onClose={() => handleSelectEntity(null)}
                  autoAvoidOffset={autoAvoidOffset}
                  autoAvoidEnabled={autoAvoidEnabled}
                  isAvoided={isInspectorAvoided}
                  isEditing={isTransformEditing}
                  onToggleAutoAvoid={() => setAutoAvoidEnabled((v) => !v)}
                  onResetPosition={() => {
                    autoAvoidSlotRef.current = 'right_top';
                    setAutoAvoidOffset({ x: 0, y: 0 });
                    setIsInspectorAvoided(false);
                    setShowPinnedOverlapCapsule(false);
                    window.requestAnimationFrame(() => recomputeInspectorAvoid());
                  }}
                  onLayoutStateChange={handleInspectorLayoutStateChange}
                  panelElRef={(el) => {
                    inspectorElRef.current = el;
                  }}
                >
                  <EntityTransformPanel
                    values={selectedTransformValues}
                    coins={county.coins}
                    infiniteCoinsMode={infiniteCoinsMode}
                    canRevert={hasSelectionEdits}
                    onBeginEdit={handleBeginTransformEdit}
                    onEndEdit={handleEndTransformEdit}
                    onNudge={handleNudgeSelected}
                    onSetPosition={handleSetSelectedPosition}
                    onSetRotationDeg={handleSetSelectedRotationDeg}
                    onSetScale={handleSetSelectedScale}
                    onSetElevation={handleSetSelectedElevation}
                    onDuplicate={handleDuplicateSelected}
                    onDelete={handleDeleteSelected}
                    onRevert={handleRevertSelectedTransform}
                    onConfirm={handleConfirmSelectedTransform}
                  />
                </DraggableFloatingShell>
              ) : selectedCityTower ? (
                <DraggableFloatingShell
                  title={selectedCityTower.kind === 'corner' ? '城垣角楼' : '马面敌台'}
                  subtitle={`${CITY_WALL_SPECS[selectedCityTower.mat].label} · 缩放 ${clampEntityScale(selectedCityTower.scale ?? 1).toFixed(2)}×`}
                  badge="敌台微调"
                  iconText="楼"
                  iconBg="#4a3525"
                  onClose={() => handleSelectEntity(null)}
                  autoAvoidOffset={autoAvoidOffset}
                  autoAvoidEnabled={autoAvoidEnabled}
                  isAvoided={isInspectorAvoided}
                  isEditing={isTransformEditing}
                  onToggleAutoAvoid={() => setAutoAvoidEnabled((v) => !v)}
                  onResetPosition={() => {
                    autoAvoidSlotRef.current = 'right_top';
                    setAutoAvoidOffset({ x: 0, y: 0 });
                    setIsInspectorAvoided(false);
                    setShowPinnedOverlapCapsule(false);
                    window.requestAnimationFrame(() => recomputeInspectorAvoid());
                  }}
                  onLayoutStateChange={handleInspectorLayoutStateChange}
                  panelElRef={(el) => {
                    inspectorElRef.current = el;
                  }}
                >
                  <EntityTransformPanel
                    values={selectedTransformValues}
                    coins={county.coins}
                    infiniteCoinsMode={infiniteCoinsMode}
                    canRevert={hasSelectionEdits}
                    onBeginEdit={handleBeginTransformEdit}
                    onEndEdit={handleEndTransformEdit}
                    onNudge={handleNudgeSelected}
                    onSetPosition={handleSetSelectedPosition}
                    onSetRotationDeg={handleSetSelectedRotationDeg}
                    onSetScale={handleSetSelectedScale}
                    onSetElevation={handleSetSelectedElevation}
                    onDuplicate={handleDuplicateSelected}
                    onDelete={handleDeleteSelected}
                    onRevert={handleRevertSelectedTransform}
                    onConfirm={handleConfirmSelectedTransform}
                  />
                </DraggableFloatingShell>
              ) : selectedRoadPath ? (
                <DraggableFloatingShell
                  title={PATH_SPECS[selectedRoadPath.style].label}
                  subtitle={`路宽 ${selectedRoadPath.width.toFixed(1)}m · ${selectedRoadPath.points.length} 节点 · 造价 ${selectedRoadPath.cost}🪙`}
                  badge="道路微调"
                  iconText="路"
                  iconBg="#7c5a34"
                  onClose={() => handleSelectEntity(null)}
                  autoAvoidOffset={autoAvoidOffset}
                  autoAvoidEnabled={autoAvoidEnabled}
                  isAvoided={isInspectorAvoided}
                  isEditing={isTransformEditing}
                  onToggleAutoAvoid={() => setAutoAvoidEnabled((v) => !v)}
                  onResetPosition={() => {
                    autoAvoidSlotRef.current = 'right_top';
                    setAutoAvoidOffset({ x: 0, y: 0 });
                    setIsInspectorAvoided(false);
                    setShowPinnedOverlapCapsule(false);
                    window.requestAnimationFrame(() => recomputeInspectorAvoid());
                  }}
                  onLayoutStateChange={handleInspectorLayoutStateChange}
                  panelElRef={(el) => {
                    inspectorElRef.current = el;
                  }}
                >
                  <EntityTransformPanel
                    values={selectedTransformValues}
                    coins={county.coins}
                    infiniteCoinsMode={infiniteCoinsMode}
                    canRevert={hasSelectionEdits}
                    onBeginEdit={handleBeginTransformEdit}
                    onEndEdit={handleEndTransformEdit}
                    onNudge={handleNudgeSelected}
                    onSetPosition={handleSetSelectedPosition}
                    onSetRotationDeg={handleSetSelectedRotationDeg}
                    onSetScale={handleSetSelectedScale}
                    onSetAxisScale={handleSetSelectedAxisScale}
                    onSetElevation={handleSetSelectedElevation}
                    onDuplicate={handleDuplicateSelected}
                    onDelete={handleDeleteSelected}
                    onRevert={handleRevertSelectedTransform}
                    onConfirm={handleConfirmSelectedTransform}
                  />
                </DraggableFloatingShell>
              ) : selectedTerrainStamp ? (
                <DraggableFloatingShell
                  title={
                    selectedTerrainStamp.kind === 'river'
                      ? '水体 / 湖泊河段'
                      : selectedTerrainStamp.kind === 'raise'
                        ? '山体 / 丘陵'
                        : '平整台地'
                  }
                  subtitle={(() => {
                    const { rx, rz } = getTerrainStampRadii(selectedTerrainStamp);
                    return `范围 ${rx.toFixed(1)}m × ${rz.toFixed(1)}m · 强度 ${selectedTerrainStamp.strength.toFixed(2)}`;
                  })()}
                  badge={selectedTerrainStamp.kind === 'river' ? '水体微调' : '山体微调'}
                  iconText={selectedTerrainStamp.kind === 'river' ? '水' : '山'}
                  iconBg={selectedTerrainStamp.kind === 'river' ? '#1e6e7d' : '#2f6343'}
                  onClose={() => handleSelectEntity(null)}
                  autoAvoidOffset={autoAvoidOffset}
                  autoAvoidEnabled={autoAvoidEnabled}
                  isAvoided={isInspectorAvoided}
                  isEditing={isTransformEditing}
                  onToggleAutoAvoid={() => setAutoAvoidEnabled((v) => !v)}
                  onResetPosition={() => {
                    autoAvoidSlotRef.current = 'right_top';
                    setAutoAvoidOffset({ x: 0, y: 0 });
                    setIsInspectorAvoided(false);
                    setShowPinnedOverlapCapsule(false);
                    window.requestAnimationFrame(() => recomputeInspectorAvoid());
                  }}
                  onLayoutStateChange={handleInspectorLayoutStateChange}
                  panelElRef={(el) => {
                    inspectorElRef.current = el;
                  }}
                >
                  <EntityTransformPanel
                    values={selectedTransformValues}
                    coins={county.coins}
                    infiniteCoinsMode={infiniteCoinsMode}
                    canRevert={hasSelectionEdits}
                    onBeginEdit={handleBeginTransformEdit}
                    onEndEdit={handleEndTransformEdit}
                    onNudge={handleNudgeSelected}
                    onSetPosition={handleSetSelectedPosition}
                    onSetRotationDeg={handleSetSelectedRotationDeg}
                    onSetScale={handleSetSelectedScale}
                    onSetAxisScale={handleSetSelectedAxisScale}
                    onSetElevation={handleSetSelectedElevation}
                    onDuplicate={handleDuplicateSelected}
                    onDelete={handleDeleteSelected}
                    onRevert={handleRevertSelectedTransform}
                    onConfirm={handleConfirmSelectedTransform}
                  />
                </DraggableFloatingShell>
              ) : null}
            </div>
            );
          })()}

          {/* #5 ② [素材层 Asset Layer] Draggable Translucent Bottom Build & Material Dock (z-[40] stays clear & clickable above GovernmentDrawer) */}
          {!uiVisibility.hiddenPanels.bottom_dock && (() => {
            const isPaintModeDock = tool === 'paint_wall' || tool === 'paint_roof';
            const isEraseModeDock =
              tool === 'erase' ||
              tool === 'prop_erase' ||
              tool === 'tree_erase' ||
              tool === 'cw_erase';

            return (
          <div
            style={{
              bottom: 'calc(var(--hud-edge-gap) + var(--safe-bottom))',
              paddingLeft: 'calc(var(--hud-edge-gap) + var(--safe-left))',
              paddingRight: 'calc(var(--hud-edge-gap) + var(--safe-right))',
            }}
            className="pointer-events-none fixed inset-x-0 z-[40] flex flex-col items-center"
          >
            <div
              ref={bottomDockRef}
              data-panel-id="bottom_dock"
              data-menu-layer="asset"
              data-dragging={bottomDockDrag.isDragging ? 'true' : 'false'}
              onPointerDownCapture={bottomDockDrag.bringToFront}
              style={{
                zIndex: bottomDockDrag.zIndex,
                transform: `translate3d(${bottomDockDrag.offset.x}px, ${bottomDockDrag.offset.y}px, 0)`,
              }}
              className="pointer-events-none flex w-full max-w-[680px] flex-col items-center"
            >
              {/* Collapse / Expand Cinema Toggle + Blueprint + Test Mode Notice */}
              <div className="pointer-events-auto mb-1.5 flex max-w-full flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDockCollapsed((c) => !c)}
                  className="xuan-glass flex min-h-[30px] items-center gap-1 rounded-full px-3 text-[11px] font-bold text-[#6f5841] hover:text-[#2c1d11]"
                >
                  {dockCollapsed ? (
                    <>
                      <ChevronUp className="h-3.5 w-3.5" /> 展开素材层
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-3.5 w-3.5" /> 收起素材层
                    </>
                  )}
                </button>
                {dockCollapsed && (
                  <div className="xuan-glass flex min-h-[30px] items-center rounded-full px-1.5">
                    <DragGripHandle
                      dragHandleProps={bottomDockDrag.dragHandleProps}
                      orientation="horizontal"
                      tutorialTargetId="dock-drag-handle"
                      title="按住拖动营造坞 · 双击复位"
                    />
                  </div>
                )}
                {!dockCollapsed && (
                  <button
                    type="button"
                    onClick={() => setBlueprintModalOpen(true)}
                    className="seal-btn flex min-h-[30px] items-center gap-1 rounded-full px-3 text-[11px] font-bold"
                    title="一键布置《梦境沙盘·微型故宫》图纸"
                  >
                    <Crown className="h-3.5 w-3.5 text-[#f8df97]" />
                    <span>图纸</span>
                  </button>
                )}
                {infiniteCoinsMode && !dockCollapsed && (
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(true)}
                    className="xuan-glass flex min-h-[30px] shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold whitespace-nowrap text-[#8a1f2d]"
                    title="点击前往政务抽屉切换正常经济模式"
                  >
                    <span className="sm:hidden">测试免扣</span>
                    <span className="hidden sm:inline">测试模式免扣 · 造价照常预览</span>
                  </button>
                )}
              </div>

              {!dockCollapsed && (
                <div
                  data-dragging={bottomDockDrag.isDragging ? 'true' : 'false'}
                  className="xuan-glass pointer-events-auto relative w-full rounded-3xl p-2 pt-1.5 max-[520px]:rounded-2xl max-[520px]:p-1.5 max-[520px]:pt-1"
                >
                  <PanelEdgeHotzones dragHandleProps={bottomDockDrag.dragHandleProps} roundedClass="rounded-3xl" />
                  <div
                    {...bottomDockDrag.dragHandleProps}
                    title="按住顶部手柄或边缘拖动营造坞 · 双击复位"
                    className="xuan-drag-handle relative z-10 mb-1 flex justify-center"
                  >
                    <DragGripHandle
                      dragHandleProps={bottomDockDrag.dragHandleProps}
                      orientation="horizontal"
                      tutorialTargetId="dock-drag-handle"
                      title="按住拖动营造坞 · 双击复位"
                    />
                  </div>
                  {/* Contextual Sub-Tools & Swatch Row:
                      - When Tool Layer is in authoritative 粉刷 mode -> shows Paint Swatches (multi-line, no duplicate 粉刷 tab)
                      - Otherwise uses HorizontalMaterialStrip with scroll-snap, edge fade masks, scroll buttons & trailing spacer so right edge never clips half-cards */}
                  {isPaintModeDock ? (
                    <div className="relative z-10 mb-2 flex flex-col gap-2 px-0.5 pb-0.5">
                      {/* Row 1: Paint Surface Toggle (synced with authoritative Tool Layer 粉刷 mode) */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-pressed={tool === 'paint_wall'}
                            data-active={tool === 'paint_wall' ? 'true' : 'false'}
                            data-select-tier="2"
                            onClick={() => activateTool('paint_wall')}
                            className={`flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-2xl border px-3 text-xs font-bold whitespace-nowrap transition-all ${
                              tool === 'paint_wall'
                                ? 'border-[#d4a64a] bg-[#7c3e5a] text-[#fff8ec] shadow-md ring-2 ring-[#d4a64a]/75'
                                : 'border-[#b98a3c]/45 bg-[#f7ebd1] text-[#2c1d11] hover:bg-[#efe0be]'
                            }`}
                          >
                            <Paintbrush className="h-3.5 w-3.5" />
                            <span>刷墙面</span>
                            {tool === 'paint_wall' && (
                              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#f5d88e]" />
                            )}
                          </button>
                          <button
                            type="button"
                            aria-pressed={tool === 'paint_roof'}
                            data-active={tool === 'paint_roof' ? 'true' : 'false'}
                            data-select-tier="2"
                            onClick={() => activateTool('paint_roof')}
                            className={`flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-2xl border px-3 text-xs font-bold whitespace-nowrap transition-all ${
                              tool === 'paint_roof'
                                ? 'border-[#d4a64a] bg-[#7c3e5a] text-[#fff8ec] shadow-md ring-2 ring-[#d4a64a]/75'
                                : 'border-[#b98a3c]/45 bg-[#f7ebd1] text-[#2c1d11] hover:bg-[#efe0be]'
                            }`}
                          >
                            <Palette className="h-3.5 w-3.5" />
                            <span>刷屋瓦</span>
                            {tool === 'paint_roof' && (
                              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#f5d88e]" />
                            )}
                          </button>
                        </div>
                        <span className="rounded-lg border border-[#b98a3c]/35 bg-[#fff8ec]/90 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-[#7c3e5a]">
                          当前：{tool === 'paint_wall' ? WALL_PAINT_PALETTE[wallPaint].label : ROOF_PAINT_PALETTE[roofPaint].label}
                        </span>
                      </div>
                      {/* Row 2: Dedicated Multi-Line Palette Row (色板分行 · Tier-3 Swatch Selection) */}
                      <div className="flex flex-wrap items-center gap-1.5 border-t border-[#b98a3c]/20 pt-1.5">
                        {tool === 'paint_wall'
                          ? WALL_PAINT_LIST.map((p) => {
                              const spec = WALL_PAINT_PALETTE[p];
                              const active = wallPaint === p;
                              return (
                                <button
                                  key={p}
                                  type="button"
                                  aria-pressed={active}
                                  data-select-tier="3"
                                  onClick={() => setWallPaint(p)}
                                  className={`flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold whitespace-nowrap transition-all ${
                                    active
                                      ? 'border-[#d4a64a] bg-[#2c1d11] text-[#fff8ec] shadow-sm ring-1 ring-[#d4a64a]/75'
                                      : 'border-[#b98a3c]/45 bg-[#fff8ec] text-[#2c1d11] hover:bg-[#f7ebd1]'
                                  }`}
                                >
                                  <span
                                    className="h-4 w-4 rounded-full border border-white/85 shadow-inner"
                                    style={{ backgroundColor: spec.swatchHex }}
                                  />
                                  <span>{spec.label}</span>
                                </button>
                              );
                            })
                          : ROOF_PAINT_LIST.map((p) => {
                              const spec = ROOF_PAINT_PALETTE[p];
                              const active = roofPaint === p;
                              return (
                                <button
                                  key={p}
                                  type="button"
                                  aria-pressed={active}
                                  data-select-tier="3"
                                  onClick={() => setRoofPaint(p)}
                                  className={`flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold whitespace-nowrap transition-all ${
                                    active
                                      ? 'border-[#d4a64a] bg-[#2c1d11] text-[#fff8ec] shadow-sm ring-1 ring-[#d4a64a]/75'
                                      : 'border-[#b98a3c]/45 bg-[#fff8ec] text-[#2c1d11] hover:bg-[#f7ebd1]'
                                  }`}
                                >
                                  <span
                                    className="h-4 w-4 rounded-full border border-white/85 shadow-inner"
                                    style={{ backgroundColor: spec.swatchHex }}
                                  />
                                  <span>{spec.label}</span>
                                </button>
                              );
                            })}
                      </div>
                    </div>
                  ) : (
                    <HorizontalMaterialStrip
                      measureKey={`${dockTab}:${tool}:${activePropKind ?? ''}:${isEraseModeDock ? 'erase' : 'build'}`}
                    >
                    {isEraseModeDock ? (
                    <>
                      <span className="shrink-0 whitespace-nowrap rounded-xl border border-[#b03a2e]/35 bg-[#fff2ee] px-2.5 py-1.5 text-[11px] font-bold text-[#8a1f2d]">
                        拆改对象
                      </span>
                      {(
                        [
                          { id: 'erase', label: '拆屋墙', icon: Eraser },
                          { id: 'prop_erase', label: '拆路饰', icon: Eraser },
                          { id: 'tree_erase', label: '铲树木', icon: Axe },
                          { id: 'cw_erase', label: '拆城墙', icon: Eraser },
                        ] as const
                      ).map(({ id, label, icon: Icon }) => {
                        const active = tool === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            aria-pressed={active}
                            data-active={active ? 'true' : 'false'}
                            data-select-tier="2"
                            data-erase-target={id}
                            onClick={() => activateTool(id)}
                            className={`flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-2xl border px-3 text-xs font-bold whitespace-nowrap transition-all ${
                              active
                                ? 'border-[#d4a64a] bg-[#b03a2e] text-[#fff8ec] shadow-md ring-2 ring-[#d4a64a]/75'
                                : 'border-[#b98a3c]/45 bg-[#f7ebd1] text-[#2c1d11] hover:border-[#b98a3c]/80 hover:bg-[#efe0be]'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            <span>{label}</span>
                            {active && (
                              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#f5d88e]" />
                            )}
                          </button>
                        );
                      })}
                      {tool === 'tree_erase' && (
                        <label className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#fff2ee] px-2 py-1 text-[11px] font-bold text-[#8a1f2d] tabular-nums">
                          <span>半径 {brushConfig.radius}m</span>
                          <input
                            type="range"
                            min={4}
                            max={36}
                            step={1}
                            value={brushConfig.radius}
                            onChange={(e) =>
                              setBrushConfig((prev) => ({ ...prev, radius: Number(e.target.value) }))
                            }
                            className="h-2 w-16 accent-[#b03a2e]"
                          />
                        </label>
                      )}
                    </>
                  ) : (
                    <>
                  {dockTab === 'house' && (
                    <>
                      {(
                        [
                          { id: 'box', label: '拖拉起屋', icon: Box },
                          { id: 'polyline', label: '折线画墙', icon: PenTool },
                        ] as const
                      ).map(({ id, label, icon: Icon }) => {
                        const active = tool === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            aria-pressed={active}
                            data-active={active ? 'true' : 'false'}
                            data-select-tier="2"
                            data-tutorial-target={id === 'box' ? 'tool-box' : undefined}
                            onClick={() => {
                              activateTool(id);
                              if (id === 'box' || id === 'polyline') {
                                maybeTriggerPreActionHint('drag_build');
                              }
                            }}
                            className={`flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-2xl border px-3 text-xs font-bold whitespace-nowrap transition-all ${
                              active
                                ? 'border-[#d4a64a] bg-[#8a1f2d] text-[#fff8ec] shadow-md ring-2 ring-[#d4a64a]/75'
                                : 'border-[#b98a3c]/45 bg-[#f7ebd1] text-[#2c1d11] hover:border-[#b98a3c]/80 hover:bg-[#efe0be]'
                            }`}
                          >
                            <Icon className="h-4 w-4" />
                            <span>{label}</span>
                            {active && (
                              <span
                                aria-hidden="true"
                                className="h-1.5 w-1.5 rounded-full bg-[#f5d88e]"
                              />
                            )}
                          </button>
                        );
                      })}
                      <div className="mx-0.5 h-6 w-px shrink-0 bg-[#b98a3c]/35" />
                      {(['brick', 'wood', 'modern'] as BuildingMaterial[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          aria-pressed={material === m}
                          data-select-tier="3"
                          onClick={() => setMaterial(m)}
                          className={`min-h-[36px] shrink-0 rounded-xl border px-2.5 text-[11px] font-bold whitespace-nowrap transition-colors ${
                            material === m
                              ? 'border-[#d4a64a] bg-[#2c1d11] text-[#fff8ec] shadow-sm ring-1 ring-[#d4a64a]/65'
                              : 'border-[#b98a3c]/40 bg-[#fff8ec] text-[#6f5841] hover:bg-[#f7ebd1]'
                          }`}
                        >
                          {MATERIAL_CONFIGS[m].label}
                        </button>
                      ))}
                    </>
                  )}

                  {dockTab === 'path_prop' && (
                    <>
                      {(
                        [
                          { id: 'path_flagstone', label: '石板路', cost: '3🪙/m', icon: Route },
                          { id: 'path_dirt', label: '土路', cost: '1🪙/m', icon: Waypoints },
                          { id: 'prop_fence', label: '木栅', cost: '8������', icon: Fence },
                          { id: 'prop_arch', label: '牌坊', cost: '42🪙', icon: Landmark },
                          { id: 'prop_bridge', label: '石桥', cost: '48🪙', icon: Waves },
                          { id: 'prop_lantern', label: '宫灯', cost: '12🪙', icon: Lamp },
                          { id: 'prop_lion', label: '石狮', cost: '26🪙', icon: Castle },
                        ] as const
                      ).map(({ id, label, cost, icon: Icon }) => {
                        const active = tool === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            aria-pressed={active}
                            data-active={active ? 'true' : 'false'}
                            data-select-tier="2"
                            onClick={() => activateTool(id)}
                            className={`flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-2xl border px-3 text-xs font-bold whitespace-nowrap transition-all ${
                              active
                                ? 'border-[#d4a64a] bg-[#945a28] text-[#fff8ec] shadow-md ring-2 ring-[#d4a64a]/75'
                                : 'border-[#b98a3c]/45 bg-[#f7ebd1] text-[#2c1d11] hover:border-[#b98a3c]/80 hover:bg-[#efe0be]'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5 shrink-0" />
                            <span className="shrink-0">{label}</span>
                            <span className={`tabular-nums text-[10px] ${active ? 'text-[#f5d88e]' : 'text-[#8a1f2d]'}`}>
                              {cost}
                            </span>
                            {active && (
                              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#f5d88e]" />
                            )}
                          </button>
                        );
                      })}
                      {activePropKind && (
                        <>
                          <div className="mx-0.5 h-6 w-px shrink-0 bg-[#b98a3c]/35" />
                          <div className="flex shrink-0 items-center gap-1.5 rounded-xl border border-[#b98a3c]/50 bg-[#fff8ec] px-2.5 py-1 text-[11px] font-bold text-[#2c1d11] tabular-nums">
                            <span className="text-[#6f5841]">预设大小</span>
                            <input
                              type="range"
                              min={0.5}
                              max={2.0}
                              step={0.05}
                              value={activePropPresetScale}
                              onChange={(e) => {
                                const nextVal = clampEntityScale(Number(e.target.value));
                                setPropPresetScales((prev) => ({
                                  ...prev,
                                  [activePropKind]: nextVal,
                                }));
                              }}
                              className="h-2 w-16 accent-[#8a1f2d]"
                            />
                            <span className="min-w-[34px] text-right text-[#8a1f2d]">
                              {activePropPresetScale.toFixed(2)}×
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setPropPresetScales((prev) => ({ ...prev, [activePropKind]: 1 }))
                              }
                              className="rounded-md border border-[#b98a3c]/45 bg-[#f7ebd1] px-1.5 py-0.5 text-[10px] font-bold text-[#6f5841] hover:bg-[#efe0be]"
                            >
                              1×
                            </button>
                          </div>
                        </>
                      )}
                    </>
                  )}

                  {dockTab === 'terrain' && (
                    <>
                      {(
                        [
                          { id: 'terrain_raise', label: '堆山', icon: Mountain },
                          { id: 'terrain_flatten', label: '压平', icon: Layers },
                          { id: 'terrain_river', label: '挖河', icon: Waves },
                          { id: 'tree_single', label: '单植', icon: TreePine },
                          { id: 'tree_brush', label: '林刷', icon: Paintbrush },
                          { id: 'tree_avenue', label: '行道树', icon: Route },
                        ] as const
                      ).map(({ id, label, icon: Icon }) => {
                        const active = tool === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            aria-pressed={active}
                            data-active={active ? 'true' : 'false'}
                            data-select-tier="2"
                            data-tutorial-target={
                              id === 'tree_single'
                                ? 'tool-tree-single'
                                : id === 'tree_brush'
                                  ? 'tool-tree-brush'
                                  : undefined
                            }
                            onClick={() => {
                              activateTool(id);
                              if (id === 'tree_single' || id === 'tree_brush' || id === 'tree_avenue') {
                                maybeTriggerPreActionHint('plant_tree');
                              }
                            }}
                            className={`flex min-h-[42px] shrink-0 items-center gap-1 rounded-2xl border px-3 text-xs font-bold whitespace-nowrap transition-all ${
                              active
                                ? id === 'terrain_river'
                                  ? 'border-[#88d4e8] bg-[#2b6f85] text-[#fff8ec] shadow-md ring-2 ring-[#88d4e8]/75'
                                  : 'border-[#d4a64a] bg-[#2f6343] text-[#fff8ec] shadow-md ring-2 ring-[#d4a64a]/75'
                                : 'border-[#b98a3c]/45 bg-[#f7ebd1] text-[#2c1d11] hover:border-[#b98a3c]/80 hover:bg-[#efe0be]'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            <span>{label}</span>
                            {active && (
                              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#f5d88e]" />
                            )}
                          </button>
                        );
                      })}
                      <div className="mx-0.5 h-6 w-px shrink-0 bg-[#b98a3c]/35" />
                      {tool.startsWith('terrain_') ? (
                        <label className="flex shrink-0 items-center gap-2 rounded-xl bg-[#f7ebd1] px-2.5 py-1.5 text-[11px] font-bold text-[#2c1d11] tabular-nums">
                          <span>笔刷 {terrainBrush.radius}m</span>
                          <input
                            type="range"
                            min={4}
                            max={28}
                            step={1}
                            value={terrainBrush.radius}
                            onChange={(e) =>
                              setTerrainBrush((prev) => ({ ...prev, radius: Number(e.target.value) }))
                            }
                            className="h-2 w-20 accent-[#2f6343]"
                          />
                        </label>
                      ) : (
                        <>
                          {TREE_SPECIES_LIST.map((sp) => {
                            const cfg = TREE_SPECIES_CONFIGS[sp];
                            const cost = computeTreeCost(sp, proficiency.costMultiplier);
                            const active = brushConfig.species === sp;
                            return (
                              <button
                                key={sp}
                                type="button"
                                aria-pressed={active}
                                data-select-tier="3"
                                onClick={() => setBrushConfig((prev) => ({ ...prev, species: sp }))}
                                className={`flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border px-2 text-[11px] font-bold whitespace-nowrap tabular-nums transition-colors ${
                                  active
                                    ? 'border-[#d4a64a] bg-[#224d3b] text-[#fff8ec] shadow-sm ring-1 ring-[#d4a64a]/65'
                                    : 'border-[#3c6e58]/40 bg-[#f2fbf5] text-[#224d3b] hover:bg-[#e1f4e8]'
                                }`}
                              >
                                <span
                                  className="h-2.5 w-2.5 rounded-full border border-white/70"
                                  style={{ backgroundColor: cfg.color2D }}
                                />
                                <span>{cfg.label}</span>
                                <span className={active ? 'text-[#f2d07a]' : 'text-[#8a1f2d]'}>
                                  {cost}🪙
                                </span>
                              </button>
                            );
                          })}
                          {tool === 'tree_brush' && (
                            <label className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#f2fbf5] px-2 py-1 text-[11px] font-bold text-[#224d3b] tabular-nums">
                              <span>{brushConfig.radius}m</span>
                              <input
                                type="range"
                                min={4}
                                max={36}
                                step={1}
                                value={brushConfig.radius}
                                onChange={(e) =>
                                  setBrushConfig((prev) => ({ ...prev, radius: Number(e.target.value) }))
                                }
                                className="h-2 w-16 accent-[#2f6343]"
                              />
                            </label>
                          )}
                          {(tool === 'tree_single' ||
                            tool === 'tree_brush' ||
                            tool === 'tree_avenue') && (
                            <div className="flex shrink-0 items-center gap-1.5 rounded-xl border border-[#3c6e58]/40 bg-[#f2fbf5] px-2 py-1 text-[11px] font-bold text-[#224d3b] tabular-nums">
                              <span>预设</span>
                              <input
                                type="range"
                                min={0.5}
                                max={2.0}
                                step={0.05}
                                value={activeTreePresetScale}
                                onChange={(e) => {
                                  const nextVal = clampEntityScale(Number(e.target.value));
                                  setTreePresetScales((prev) => ({
                                    ...prev,
                                    [brushConfig.species]: nextVal,
                                  }));
                                }}
                                className="h-2 w-16 accent-[#2f6343]"
                              />
                              <span className="min-w-[34px] text-right text-[#224d3b]">
                                {activeTreePresetScale.toFixed(2)}×
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setTreePresetScales((prev) => ({
                                    ...prev,
                                    [brushConfig.species]: 1,
                                  }))
                                }
                                className="rounded-md border border-[#3c6e58]/40 bg-white px-1.5 py-0.5 text-[10px] font-bold text-[#224d3b] hover:bg-[#e1f5e8]"
                              >
                                1×
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </>
                  )}

                  {dockTab === 'citywall' && (
                    <>
                      {(
                        [
                          { id: 'cw_polyline', label: '折线城墙', icon: Waypoints },
                          { id: 'cw_rect', label: '矩形围城', icon: SquareDashed },
                          { id: 'cw_gate', label: '开城门', icon: DoorOpen },
                        ] as const
                      ).map(({ id, label, icon: Icon }) => {
                        const active = tool === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            aria-pressed={active}
                            data-active={active ? 'true' : 'false'}
                            data-select-tier="2"
                            data-tutorial-target={id === 'cw_polyline' ? 'tool-cw-polyline' : undefined}
                            onClick={() => {
                              activateTool(id);
                              if (id === 'cw_polyline' || id === 'cw_rect') {
                                maybeTriggerPreActionHint('repair_wall');
                              }
                            }}
                            className={`flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-2xl border px-3 text-xs font-bold whitespace-nowrap transition-all ${
                              active
                                ? 'border-[#d4a64a] bg-[#5c3a21] text-[#fff8ec] shadow-md ring-2 ring-[#d4a64a]/75'
                                : 'border-[#b98a3c]/45 bg-[#f7ebd1] text-[#2c1d11] hover:border-[#b98a3c]/80 hover:bg-[#efe0be]'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            <span>{label}</span>
                            {active && (
                              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#f5d88e]" />
                            )}
                          </button>
                        );
                      })}
                      <div className="mx-0.5 h-6 w-px shrink-0 bg-[#b98a3c]/35" />
                      {CITY_WALL_MAT_LIST.map((mKey) => {
                        const spec = CITY_WALL_SPECS[mKey];
                        const unitCost = computeCityWallUnitCost(mKey, proficiency.costMultiplier);
                        const active = cityWallMaterial === mKey;
                        return (
                          <button
                            key={mKey}
                            type="button"
                            aria-pressed={active}
                            data-select-tier="3"
                            onClick={() => setCityWallMaterial(mKey)}
                            className={`flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-bold whitespace-nowrap tabular-nums transition-colors ${
                              active
                                ? 'border-[#d4a64a] bg-[#3d291a] text-[#fff8ec] shadow-sm ring-1 ring-[#d4a64a]/65'
                                : 'border-[#b98a3c]/45 bg-[#fff8ec] text-[#4a3525] hover:bg-[#f7ebd1]'
                            }`}
                          >
                            <span>{spec.label}</span>
                            <span className={active ? 'text-[#f2d07a]' : 'text-[#8a1f2d]'}>
                              {unitCost}🪙/m
                            </span>
                          </button>
                        );
                      })}
                    </>
                  )}
                    </>
                  )}
                    </HorizontalMaterialStrip>
                  )}

                {/* 4 Deduplicated Material/Asset Primary Dock Tabs (narrow-safe zero-clip labels; 粉刷 & 拆改 live uniquely in Tool Layer) */}
                <div
                  data-dock-tabs="true"
                  className="relative z-10 grid grid-cols-4 gap-1 border-t border-[#b98a3c]/25 pt-1.5 sm:gap-1.5"
                >
                  {(
                    [
                      { id: 'house', label: '起屋', icon: Hammer, activeBg: 'bg-[#8a1f2d]' },
                      { id: 'path_prop', label: '巷陌', icon: Landmark, activeBg: 'bg-[#945a28]' },
                      { id: 'terrain', label: '山水', icon: Mountain, activeBg: 'bg-[#2f6343]' },
                      { id: 'citywall', label: '城垣', icon: Castle, activeBg: 'bg-[#5c3a21]' },
                    ] as const
                  ).map(({ id, label, icon: Icon, activeBg }) => {
                    const active = !isPaintModeDock && !isEraseModeDock && dockTab === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={active}
                        data-dock-tab={id}
                        data-active={active ? 'true' : 'false'}
                        data-select-tier="1"
                        data-tutorial-target={`dock-tab-${id}`}
                        onClick={() => selectDockTab(id)}
                        className={`relative flex min-h-[48px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-2xl border px-1 font-serif-cn text-[11px] font-bold leading-tight whitespace-nowrap transition-all active:scale-95 sm:px-2 sm:text-xs ${
                          active
                            ? `${activeBg} -translate-y-0.5 border-[#d4a64a] text-[#fff8ec] shadow-md ring-2 ring-[#d4a64a]/75`
                            : 'border-transparent bg-[#f3e6ca]/70 text-[#5c4734] hover:border-[#b98a3c]/40 hover:bg-[#ead8b4]'
                        }`}
                      >
                        {active && (
                          <span
                            aria-hidden="true"
                            className="absolute top-1 h-0.5 w-6 rounded-full bg-[#f5d88e]"
                          />
                        )}
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="leading-none">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            </div>
          </div>
            );
          })()}
        </div>
      ) : (
        <div className="flex h-full w-full flex-col">
          <div className="flex shrink-0 items-center justify-between border-b-2 border-[#b98a3c] bg-[#fff8ec] px-4 py-2">
            <span className="font-serif-cn text-sm font-bold text-[#8a1f2d]">
              {mode === 'county_grid' ? '传统 6×6 政务模式' : '第一幕 · 守卫衙门挣钱'}
            </span>
            <button
              type="button"
              onClick={() => {
                handleExternalStateSync();
                setMode('workbench');
              }}
              className="seal-btn min-h-[38px] rounded-xl px-4 text-xs font-bold"
            >
              返回 3D 县城沙盘
            </button>
          </div>
          <div className="min-h-0 flex-1">
            <LegacyGameFrame
              mode={mode}
              syncToken={syncToken}
              onRequestWorkbench={() => {
                handleExternalStateSync();
                setMode('workbench');
              }}
              onExternalStateSync={handleExternalStateSync}
            />
          </div>
        </div>
      )}

      {/* Collapsible Government Drawer (政务抽屉) */}
      <GovernmentDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        county={county}
        ratingTitle={ratingInfo.title}
        nextThreshold={ratingInfo.nextThreshold}
        nextTitle={ratingInfo.nextTitle}
        proficiencyLv={proficiency.buildLv}
        discountPercent={proficiency.discountPercent}
        totalBuildings={totalBuildings}
        ruinedBuildingCount={ruinedBuildingCount}
        repairingBuildingCount={repairingBuildingCount}
        cityWallLengthM={cityWallStats.totalLengthM}
        cityGateCount={cityWallStats.gateCount}
        enclosedAreaSqm={cityWallStats.enclosedAreaSqm}
        treeCount={greeningStats.totalTrees}
        coverageText={formattedCoverage}
        pathCount={paths.length}
        propCount={props.length}
        confirmClearAll={confirmClearAll}
        confirmResetYamen={confirmResetYamen}
        onSwitchMode={(m) => setMode(m)}
        onResetRuinedYamen={handleResetRuinedYamen}
        onRepairAllBuildings={handleRepairAllBuildings}
        onOpenBlueprintModal={() => setBlueprintModalOpen(true)}
        forbiddenCityStatusText={forbiddenCityStatusText}
        onLoadDemoCourtyard={handleLoadDemoCourtyard}
        onClearWorkbench={handleClearWorkbench}
        onResetTerrain={handleResetTerrain}
        hasTerrainEdits={terrainStamps.length > 0}
        infiniteCoinsMode={infiniteCoinsMode}
        preTestCoins={preTestCoins}
        onToggleInfiniteCoinsMode={handleToggleInfiniteCoinsMode}
        tutorialCompletedSteps={tutorialState.completedSteps}
        onReplayTutorialFromStart={handleReplayTutorialFromStart}
        onReplayTutorialStep={handleReplayTutorialStep}
        onResetUiLayout={handleResetUiLayout}
        saveStatus={saveSyncStatus}
        restorableBackupCount={restorableBackupCount}
        onFlushSaveNow={handleFlushSaveNow}
        onExportSaveJson={handleExportSaveJson}
        onImportSaveJson={handleImportSaveJson}
        onRestoreLatestBackup={handleRestoreLatestBackup}
        dockCollapsed={dockCollapsed || uiVisibility.hiddenPanels.bottom_dock}
      />

      {/* One-Click Blueprint Modal: 梦境沙盘·微型故宫 */}
      <BlueprintModal
        open={blueprintModalOpen}
        blueprint={FORBIDDEN_CITY_BLUEPRINT}
        access={forbiddenCityAccess}
        coins={county.coins}
        infiniteCoinsMode={infiniteCoinsMode}
        hasExistingContent={
          walls.length > 0 ||
          cityWalls.length > 0 ||
          props.length > 0 ||
          trees.length > 0 ||
          paths.length > 0
        }
        isApplying={isApplyingBlueprint}
        onClose={() => setBlueprintModalOpen(false)}
        onConfirmApply={handleApplyForbiddenCityBlueprint}
        onInsufficientCoins={() =>
          pushToast(
            `金币不足（需 ${FORBIDDEN_CITY_BLUEPRINT.unlockPolicy.unlockCostCoins.toLocaleString()}🪙）`,
            'warn',
          )
        }
      />

      {/* 新手手势教学浮层（欢迎屏 / 6步真实检测引导 / 庆祝总结） */}
      {mode === 'workbench' && !activeDialogue && (
        <GestureTutorialOverlay
          phase={tutorialPhase}
          currentStepId={tutorialStepId}
          tutorialState={tutorialState}
          spotlightTarget={tutorialSpotlight.target}
          spotlightLabel={tutorialSpotlight.label}
          panelDraggedDone={panelDraggedDone}
          anchorOrbitUsedTouch={anchorOrbitUsedTouch}
          anchorOrbitDone={anchorOrbitDone}
          pinchZoomDone={pinchZoomDone}
          pinchRotateDone={pinchRotateDone}
          buildingCount={models.length}
          ruinedCount={ruinedBuildingCount + repairingBuildingCount}
          historyCount={history.length}
          selectedRoomIsRuined={Boolean(
            selectedModel && (selectedModel.meta.repairState ?? 'intact') !== 'intact',
          )}
          recentlyCompletedStep={recentlyCompletedStep}
          onStartFromWelcome={handleStartTutorialFromWelcome}
          onSkipAll={handleSkipAllTutorial}
          onSkipCurrentStep={handleSkipCurrentTutorialStep}
          onPauseForLater={handlePauseTutorialForLater}
          onJumpToStep={(id) => openTutorialStep(id, false)}
          onCloseCelebration={() => setTutorialPhase('closed')}
          onRestartFromStep1={handleReplayTutorialFromStart}
          onQuickPrepareStep={prepareToolForTutorialStep}
          hideCard={uiVisibility.hiddenPanels.tutorial_card}
          hideProgress={uiVisibility.hiddenPanels.tutorial_progress}
        />
      )}

      {/* 关键操作前一次性提醒气泡（与 Toast 栈、工具层、右侧属性卡统一避让，绝不重叠） */}
      {mode === 'workbench' && !activeDialogue && tutorialPhase === 'closed' && (
        <PreActionHintBubble
          stepId={activePreActionHint}
          hasActiveToast={toasts.length > 0}
          inspectorOpen={Boolean(selectedTransformValues && !uiVisibility.hiddenPanels.inspector)}
          rightOccupied={
            Boolean(selectedTransformValues && !uiVisibility.hiddenPanels.inspector) ||
            (atmosphereOpen && !uiVisibility.hiddenPanels.atmosphere_popover) ||
            savePopoverOpen
          }
          dockCollapsed={dockCollapsed || uiVisibility.hiddenPanels.bottom_dock}
          onDismiss={() => setActivePreActionHint(null)}
          onOpenTutorialStep={(id) => openTutorialStep(id, false)}
        />
      )}

      {/* Quiet Queued Floating Toast (1 active at a time, clear of Top Bar, Tool Layer, 2D Controls & Right Panels on 390x844 and desktop) */}
      {(() => {
        const hasRightPopover =
          savePopoverOpen || (atmosphereOpen && !uiVisibility.hiddenPanels.atmosphere_popover);
        const hasRightInspector = Boolean(
          selectedTransformValues && !uiVisibility.hiddenPanels.inspector,
        );
        const isDockHidden = dockCollapsed || uiVisibility.hiddenPanels.bottom_dock;
        const mobileTopClass = hasRightPopover
          ? isDockHidden
            ? 'top-auto bottom-[calc(94px+var(--safe-bottom))] sm:bottom-auto sm:top-[68px]'
            : 'top-auto bottom-[calc(198px+var(--safe-bottom))] sm:bottom-auto sm:top-[68px]'
          : layoutMode !== '3d_full'
            ? toolRailCollapsed
              ? 'top-[146px] sm:top-[68px]'
              : 'top-[206px] sm:top-[68px]'
            : toolRailCollapsed
              ? 'top-[108px] sm:top-[68px]'
              : 'top-[122px] sm:top-[68px]';
        return (
          <div
            role="status"
            aria-live="polite"
            data-toast-stack="true"
            data-toast-queue-mode="fifo-single"
            style={{
              marginTop: hasRightPopover ? undefined : 'var(--safe-top)',
              paddingLeft: 'calc(12px + var(--safe-left))',
              paddingRight: 'calc(12px + var(--safe-right))',
            }}
            className={`pointer-events-none fixed inset-x-0 z-[44] flex flex-col items-center gap-1.5 transition-[top,bottom,padding] duration-200 ${mobileTopClass} ${
              hasRightInspector || hasRightPopover ? 'sm:pr-[348px]' : ''
            }`}
          >
            {toasts.map((t) => (
              <div
                key={t.id}
                data-toast-tone={t.tone}
                className={`flex max-w-[min(calc(100vw-24px),420px)] items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-bold backdrop-blur-sm ${
                  t.tone === 'warn'
                    ? 'border-[#b03a2e]/80 bg-[#fff2ee]/95 text-[#8a1f2d] shadow-[0_6px_20px_rgba(176,58,46,0.2)]'
                    : t.tone === 'success'
                      ? 'border-[#2f6343]/75 bg-[#eefaf2]/95 text-[#1d4a34] shadow-[0_6px_20px_rgba(34,77,59,0.18)]'
                      : 'border-[#b98a3c]/80 bg-[#fff9ec]/95 text-[#2c1d11] shadow-[0_6px_20px_rgba(88,60,24,0.15)]'
                }`}
              >
                {t.tone === 'warn' ? (
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#b03a2e]" />
                ) : t.tone === 'success' ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#2f6343]" />
                ) : (
                  <Info className="h-3.5 w-3.5 shrink-0 text-[#b98a3c]" />
                )}
                <span className="leading-snug">{t.text}</span>
              </div>
            ))}
          </div>
        );
      })()}

      {/* Authoritative a2Dlg Intro & Town Upgrade Modal */}
      {activeDialogue && (
        <Act2DialogueModal lines={activeDialogue.lines} onComplete={handleDialogueComplete} />
      )}
    </div>
  );
}
