import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Compass, Maximize2, Minus, Plus } from 'lucide-react';
import { useDraggablePanel } from '../utils/draggablePanel';
import { DragGripHandle, PanelEdgeHotzones } from './DraggableEdgeChrome';
import type {
  BuildingMaterial,
  CityGate,
  CityTowerNode,
  CityWallMaterial,
  CityWallSegment,
  DecorProp,
  DecorPropKind,
  DrawTool,
  PathStyle,
  Point2D,
  RenderBuildingModel,
  RoadPath,
  SelectedEntity,
  TerrainBrushConfig,
  TerrainStamp,
  TreeBrushConfig,
  TreeItem,
  WallSegment,
} from '../types/act2';
import {
  computeRoomBaseCost,
  MATERIAL_CONFIGS,
  PLAQUE_CONFIGS,
  ROOF_LABELS,
} from '../engine/Act2Step1';
import {
  clampWorld,
  constrainBoxFootprint,
  dist2D,
  findMagneticSnap,
  GRID_STEP,
  hitTestWall,
  MAX_BOX_ASPECT_RATIO,
  MIN_BOX_DEPTH,
  MIN_BOX_WIDTH,
  snapToGrid,
  type SnapResult,
  WORLD_HALF,
  WORLD_SIZE,
} from '../engine/Act2Step2';
import {
  computeAvenuePositions,
  computeTreeCost,
  isTreeBlockedByStructure,
  TREE_SPECIES_CONFIGS,
} from '../engine/Act2Trees';
import {
  checkCityWallCollision,
  CITY_WALL_SPECS,
  computeCityGateCost,
  computeCityWallCost,
  computeCityWallSpanSplits,
  DEFAULT_GATE_WIDTH,
  type GateSnapCandidate,
  hitTestCityGate,
  hitTestCityWall,
  projectGateOntoCityWalls,
} from '../engine/Act2CityWalls';
import {
  computePathCost,
  computePathLength,
  getTerrainStampRadii,
  nextTerrainStampId,
  PATH_SPECS,
  PROP_SPECS,
  simplifyPathPoints,
  TERRAIN_CORE_HALF,
  TerrainHeightField,
} from '../engine/Act2DioramaData';
import {
  clampRectToCanvas,
  formatBuildingTransformBadge,
  pickEntityIn2D,
  placeNonOverlappingLabel,
  transformPolygon2D,
  truncateLabelText,
  validatePropPlacement2D,
  validateTerrainStamp2D,
  type CanvasRect2D,
} from '../utils/blueprint2dHelpers';
import { attachKeyboardPanLoop, clampPanCoord } from '../utils/keyboardPan';

interface BlueprintCanvas2DProps {
  walls: WallSegment[];
  models: RenderBuildingModel[];
  trees: TreeItem[];
  cityWalls: CityWallSegment[];
  cityTowers: CityTowerNode[];
  cityGates: CityGate[];
  paths?: RoadPath[];
  props?: DecorProp[];
  terrainStamps?: TerrainStamp[];
  terrainBrush?: TerrainBrushConfig;
  propPresetScales?: Partial<Record<DecorPropKind, number>>;
  enclosedPolygons: Point2D[][];
  tool: DrawTool;
  material: BuildingMaterial;
  cityWallMaterial: CityWallMaterial;
  brushConfig: TreeBrushConfig;
  selectedRoomId: string | null;
  selectedGateId: string | null;
  selectedEntity?: SelectedEntity | null;
  movingGateId: string | null;
  onSelectRoom: (roomId: string | null) => void;
  onSelectGate: (gateId: string | null) => void;
  onSelectEntity?: (entity: SelectedEntity | null) => void;
  onPaintRoom?: (roomId: string, mode: 'paint_wall' | 'paint_roof') => void;
  onTerrainStamp?: (stamp: TerrainStamp, shouldPushUndo: boolean) => void;
  onPlaceProp?: (kind: DecorPropKind, pos: Point2D, rot: number) => void;
  onCommitPath?: (points: Point2D[], style: PathStyle) => void;
  onErasePropOrPath?: (pos: Point2D) => void;
  onCommitBox: (p1: Point2D, p2: Point2D) => void;
  onCommitPolylineSegment: (p1: Point2D, p2: Point2D) => boolean;
  onEraseWall: (wallId: string) => void;
  onCommitCityWallPolyline: (points: Point2D[]) => void;
  onCommitCityWallRect: (p1: Point2D, p2: Point2D) => void;
  onEraseCityWall: (wallId: string) => void;
  onPlaceOrMoveGate: (candidate: GateSnapCandidate) => void;
  onCancelMoveGate: () => void;
  onPlantSingleTree: (p: Point2D) => void;
  onPlantBrushStroke: (center: Point2D) => void;
  onPlantAvenue: (start: Point2D, end: Point2D) => void;
  onEraseTrees: (center: Point2D, radius: number) => void;
  onCenterRequested?: number;
  infiniteCoinsMode?: boolean;
  hideControls?: boolean;
  enableKeyboardPan?: boolean;
  toolRailCollapsed?: boolean;
  dockCollapsed?: boolean;
  inspectorOpen?: boolean;
  compactInspectorOpen?: boolean;
}

const ROOF_SHORT: Record<string, string> = {
  gable: '双坡',
  pyramidal: '攒尖',
  l_intersect: 'L型',
  shed_lean_to: '披屋',
  modern_flat: '平顶',
  hip_double: '重檐',
};

const MIN_PPM = 0.08;
const MAX_PPM = 64;
const DEFAULT_PPM = 24;

interface Camera2D {
  cx: number;
  cz: number;
  ppm: number;
}

function getGridTier(ppm: number): {
  minor: number;
  major: number;
  showHalfDots: boolean;
  label: string;
} {
  if (ppm >= 16) {
    return { minor: 1, major: 5, showHalfDots: true, label: '0.5m / 1m / 5m' };
  }
  if (ppm >= 5) {
    return { minor: 2, major: 10, showHalfDots: false, label: '2m / 10m' };
  }
  if (ppm >= 1.2) {
    return { minor: 10, major: 50, showHalfDots: false, label: '10m / 50m' };
  }
  if (ppm >= 0.35) {
    return { minor: 50, major: 100, showHalfDots: false, label: '50m / 100m' };
  }
  return { minor: 100, major: 500, showHalfDots: false, label: '100m / 500m' };
}

function getScaleBarSpec(ppm: number): { meters: number; px: number; text: string } {
  const candidates = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000];
  const targetPx = 88;
  let best = candidates[0];
  let bestDiff = Infinity;
  for (const m of candidates) {
    const px = m * ppm;
    const diff = Math.abs(px - targetPx);
    if (px >= 36 && px <= 140 && diff < bestDiff) {
      bestDiff = diff;
      best = m;
    }
  }
  const px = Math.max(32, Math.min(140, best * ppm));
  const text = best >= 1000 ? `${best / 1000} km` : `${best} m`;
  return { meters: best, px, text };
}

export function BlueprintCanvas2D({
  walls,
  models,
  trees,
  cityWalls,
  cityTowers,
  cityGates,
  paths = [],
  props = [],
  terrainStamps = [],
  terrainBrush = { radius: 11, strength: 0.72 },
  propPresetScales = {},
  enclosedPolygons,
  tool,
  material,
  cityWallMaterial,
  brushConfig,
  selectedRoomId,
  selectedGateId,
  selectedEntity = null,
  movingGateId,
  onSelectRoom,
  onSelectGate,
  onSelectEntity,
  onPaintRoom,
  onTerrainStamp,
  onPlaceProp,
  onCommitPath,
  onErasePropOrPath,
  onCommitBox,
  onCommitPolylineSegment,
  onEraseWall,
  onCommitCityWallPolyline,
  onCommitCityWallRect,
  onEraseCityWall,
  onPlaceOrMoveGate,
  onCancelMoveGate,
  onPlantSingleTree,
  onPlantBrushStroke,
  onPlantAvenue,
  onEraseTrees,
  onCenterRequested,
  infiniteCoinsMode = false,
  hideControls = false,
  enableKeyboardPan = true,
  toolRailCollapsed = false,
  dockCollapsed = false,
  inspectorOpen = false,
  compactInspectorOpen = false,
}: BlueprintCanvas2DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controlsBarRef = useRef<HTMLDivElement>(null);
  const controlsDrag = useDraggablePanel('blueprint_2d_controls', {
    panelRef: controlsBarRef,
    defaultZIndex: 28,
  });

  const [canvasSize, setCanvasSize] = useState({ w: 600, h: 600 });
  const [cam, setCam] = useState<Camera2D>({ cx: 0, cz: 0, ppm: DEFAULT_PPM });
  const [cursorWorld, setCursorWorld] = useState<Point2D | null>(null);
  const [hoverSnap, setHoverSnap] = useState<SnapResult | null>(null);
  const [hoverWallId, setHoverWallId] = useState<string | null>(null);
  const [hoverCityWallId, setHoverCityWallId] = useState<string | null>(null);
  const [hoverGateCandidate, setHoverGateCandidate] = useState<GateSnapCandidate | null>(null);
  const [boxStart, setBoxStart] = useState<Point2D | null>(null);
  const [boxCurrent, setBoxCurrent] = useState<Point2D | null>(null);
  const [polyPoints, setPolyPoints] = useState<Point2D[]>([]);
  const [cwPolyPoints, setCwPolyPoints] = useState<Point2D[]>([]);
  const [cwRectStart, setCwRectStart] = useState<Point2D | null>(null);
  const [cwRectCurrent, setCwRectCurrent] = useState<Point2D | null>(null);
  const [avenueStart, setAvenueStart] = useState<Point2D | null>(null);
  const [avenueEnd, setAvenueEnd] = useState<Point2D | null>(null);
  const [pathDraftPoints, setPathDraftPoints] = useState<Point2D[]>([]);
  const [propPreviewRot, setPropPreviewRot] = useState(0);

  const isPanningRef = useRef(false);
  const panOriginRef = useRef<{ sx: number; sy: number; cx: number; cz: number } | null>(null);
  const isBrushingRef = useRef(false);
  const isTerrainStampingRef = useRef(false);
  const isDrawingPathRef = useRef(false);
  const lastBrushPointRef = useRef<Point2D | null>(null);
  const spacePressedRef = useRef(false);
  const activeTouchPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{
    dist: number;
    midX: number;
    midY: number;
    cam: Camera2D;
  } | null>(null);

  // Synced 2D TerrainHeightField (exact match with 3D terrain water/elevation rules, incl. legacy saves!)
  const terrainField = useMemo(() => {
    const tf = new TerrainHeightField();
    tf.rebuildFromStamps(terrainStamps);
    return tf;
  }, [terrainStamps]);

  const activePropKind2D: DecorPropKind | null =
    tool === 'prop_fence'
      ? 'fence'
      : tool === 'prop_arch'
        ? 'arch'
        : tool === 'prop_bridge'
          ? 'bridge'
          : tool === 'prop_lantern'
            ? 'lantern'
            : tool === 'prop_lion'
              ? 'lion'
              : null;

  const activeTerrainKind2D: TerrainStamp['kind'] | null =
    tool === 'terrain_raise'
      ? 'raise'
      : tool === 'terrain_flatten'
        ? 'flatten'
        : tool === 'terrain_river'
          ? 'river'
          : null;

  // Arrow keys + WASD smooth continuous camera panning in 2D
  useEffect(() => {
    if (!enableKeyboardPan) return;
    return attachKeyboardPanLoop({
      isEnabled: () => enableKeyboardPan,
      onPanStep: (right, forward, dtSec) => {
        const pxPerSec = 420;
        setCam((prev) => {
          const stepWorld = (pxPerSec / Math.max(MIN_PPM, prev.ppm)) * dtSec;
          return {
            ...prev,
            cx: clampPanCoord(prev.cx + right * stepWorld, WORLD_HALF),
            cz: clampPanCoord(prev.cz - forward * stepWorld, WORLD_HALF),
          };
        });
      },
    });
  }, [enableKeyboardPan]);

  // External "return to county center" sync
  useEffect(() => {
    if (onCenterRequested && onCenterRequested > 0) {
      setCam({ cx: 0, cz: 0, ppm: DEFAULT_PPM });
    }
  }, [onCenterRequested]);

  // Clear drafts on tool switch
  useEffect(() => {
    setBoxStart(null);
    setBoxCurrent(null);
    setPolyPoints([]);
    setCwPolyPoints([]);
    setCwRectStart(null);
    setCwRectCurrent(null);
    setAvenueStart(null);
    setAvenueEnd(null);
    setPathDraftPoints([]);
    setHoverWallId(null);
    setHoverCityWallId(null);
    setHoverGateCandidate(null);
    isBrushingRef.current = false;
    isTerrainStampingRef.current = false;
    isDrawingPathRef.current = false;
    lastBrushPointRef.current = null;
  }, [tool]);

  const finishCityWallPolyline = useCallback(() => {
    if (cwPolyPoints.length >= 2) {
      onCommitCityWallPolyline(cwPolyPoints);
    }
    setCwPolyPoints([]);
  }, [cwPolyPoints, onCommitCityWallPolyline]);

  // Space-bar pan, R rotate prop preview, Enter commit city wall polyline, Escape cancel active drafts
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const target = document.activeElement as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        Boolean(target?.isContentEditable);
      if (inInput) return;

      if (e.code === 'Space') {
        spacePressedRef.current = true;
      } else if ((e.key === 'r' || e.key === 'R') && activePropKind2D && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setPropPreviewRot((prev) => prev + Math.PI / 4);
      } else if (e.key === 'Enter' && tool === 'cw_polyline' && cwPolyPoints.length >= 2) {
        e.preventDefault();
        finishCityWallPolyline();
      } else if (e.key === 'Escape') {
        setPolyPoints([]);
        setCwPolyPoints([]);
        setCwRectStart(null);
        setCwRectCurrent(null);
        setBoxStart(null);
        setBoxCurrent(null);
        setAvenueStart(null);
        setAvenueEnd(null);
        setPathDraftPoints([]);
        if (movingGateId) onCancelMoveGate();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spacePressedRef.current = false;
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [activePropKind2D, cwPolyPoints.length, finishCityWallPolyline, movingGateId, onCancelMoveGate, tool]);

  // Observe container resize + orientationchange + visualViewport resize for mobile WebViews
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let rafId = 0;
    const syncSize = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width || el.clientWidth));
      const h = Math.max(1, Math.floor(rect.height || el.clientHeight));
      setCanvasSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    const scheduleSync = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        syncSize();
      });
    };
    syncSize();
    const ro = new ResizeObserver(() => scheduleSync());
    ro.observe(el);
    window.addEventListener('resize', scheduleSync);
    window.addEventListener('orientationchange', scheduleSync);
    window.visualViewport?.addEventListener('resize', scheduleSync);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', scheduleSync);
      window.removeEventListener('orientationchange', scheduleSync);
      window.visualViewport?.removeEventListener('resize', scheduleSync);
    };
  }, []);

  const worldToScreen = useCallback(
    (p: Point2D, c: Camera2D = cam) => ({
      x: canvasSize.w / 2 + (p.x - c.cx) * c.ppm,
      y: canvasSize.h / 2 + (p.z - c.cz) * c.ppm,
    }),
    [cam, canvasSize.h, canvasSize.w],
  );

  const screenToWorld = useCallback(
    (clientX: number, clientY: number, c: Camera2D = cam): Point2D => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, z: 0 };
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      return {
        x: c.cx + (sx - canvasSize.w / 2) / c.ppm,
        z: c.cz + (sy - canvasSize.h / 2) / c.ppm,
      };
    },
    [cam, canvasSize.h, canvasSize.w],
  );

  const zoomAtScreenPoint = useCallback(
    (factor: number, sx: number, sy: number) => {
      setCam((prev) => {
        const nextPpm = Math.max(MIN_PPM, Math.min(MAX_PPM, prev.ppm * factor));
        const wx = prev.cx + (sx - canvasSize.w / 2) / prev.ppm;
        const wz = prev.cz + (sy - canvasSize.h / 2) / prev.ppm;
        const nextCx = clampWorld(wx - (sx - canvasSize.w / 2) / nextPpm);
        const nextCz = clampWorld(wz - (sy - canvasSize.h / 2) / nextPpm);
        return { cx: nextCx, cz: nextCz, ppm: nextPpm };
      });
    },
    [canvasSize.h, canvasSize.w],
  );

  const handleZoomStep = (factor: number) => {
    zoomAtScreenPoint(factor, canvasSize.w / 2, canvasSize.h / 2);
  };

  const handleFitFullFoundation = () => {
    const pad = 44;
    const minSide = Math.max(160, Math.min(canvasSize.w, canvasSize.h) - pad * 2);
    const fitPpm = Math.max(MIN_PPM, minSide / WORLD_SIZE);
    setCam({ cx: 0, cz: 0, ppm: fitPpm });
  };

  const handleCenterCounty = () => {
    setCam({ cx: 0, cz: 0, ppm: DEFAULT_PPM });
  };

  // Attach non-passive wheel listener for crisp cursor-centered zooming
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      zoomAtScreenPoint(factor, sx, sy);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [zoomAtScreenPoint]);

  // Main 2D Canvas Render Loop (viewport-culled for 5000m×5000m & 10,000+ trees)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(canvasSize.w * dpr);
    canvas.height = Math.floor(canvasSize.h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const { cx, cz, ppm } = cam;
    const halfWWorld = canvasSize.w / 2 / ppm;
    const halfHWorld = canvasSize.h / 2 / ppm;

    const visMinX = cx - halfWWorld;
    const visMaxX = cx + halfWWorld;
    const visMinZ = cz - halfHWorld;
    const visMaxZ = cz + halfHWorld;

    const clampedMinX = Math.max(-WORLD_HALF, visMinX);
    const clampedMaxX = Math.min(WORLD_HALF, visMaxX);
    const clampedMinZ = Math.max(-WORLD_HALF, visMinZ);
    const clampedMaxZ = Math.min(WORLD_HALF, visMaxZ);

    // 1) Outer margin background (outside 5000m foundation)
    ctx.fillStyle = '#e5d6b5';
    ctx.fillRect(0, 0, canvasSize.w, canvasSize.h);

    // 2) Buildable 5000m x 5000m foundation parchment rect
    const plotTL = worldToScreen({ x: -WORLD_HALF, z: -WORLD_HALF });
    const plotBR = worldToScreen({ x: WORLD_HALF, z: WORLD_HALF });
    const plotW = plotBR.x - plotTL.x;
    const plotH = plotBR.y - plotTL.y;

    ctx.fillStyle = '#fbf4e2';
    ctx.fillRect(plotTL.x, plotTL.y, plotW, plotH);

    // Subtle 100m x 100m County Core zone highlight
    const coreTL = worldToScreen({ x: -50, z: -50 });
    const coreBR = worldToScreen({ x: 50, z: 50 });
    ctx.fillStyle = 'rgba(212, 166, 74, 0.06)';
    ctx.fillRect(coreTL.x, coreTL.y, coreBR.x - coreTL.x, coreBR.y - coreTL.y);
    ctx.strokeStyle = 'rgba(185, 138, 60, 0.35)';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 5]);
    ctx.strokeRect(coreTL.x, coreTL.y, coreBR.x - coreTL.x, coreBR.y - coreTL.y);
    ctx.setLineDash([]);

    // 3) Multi-level LOD grid (ONLY iterates visible world bounds -> O(viewport pixels), zero lag)
    const tier = getGridTier(ppm);
    const startMinorX = Math.ceil(clampedMinX / tier.minor) * tier.minor;
    const startMinorZ = Math.ceil(clampedMinZ / tier.minor) * tier.minor;

    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(150, 118, 72, 0.13)';
    for (let x = startMinorX; x <= clampedMaxX; x += tier.minor) {
      if (Math.abs(x % tier.major) < 1e-4) continue;
      const sx = canvasSize.w / 2 + (x - cx) * ppm;
      ctx.moveTo(sx, Math.max(0, plotTL.y));
      ctx.lineTo(sx, Math.min(canvasSize.h, plotBR.y));
    }
    for (let z = startMinorZ; z <= clampedMaxZ; z += tier.minor) {
      if (Math.abs(z % tier.major) < 1e-4) continue;
      const sy = canvasSize.h / 2 + (z - cz) * ppm;
      ctx.moveTo(Math.max(0, plotTL.x), sy);
      ctx.lineTo(Math.min(canvasSize.w, plotBR.x), sy);
    }
    ctx.stroke();

    // Major lines + coordinate ticks
    const startMajorX = Math.ceil(clampedMinX / tier.major) * tier.major;
    const startMajorZ = Math.ceil(clampedMinZ / tier.major) * tier.major;
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(150, 118, 72, 0.30)';
    for (let x = startMajorX; x <= clampedMaxX; x += tier.major) {
      const sx = canvasSize.w / 2 + (x - cx) * ppm;
      ctx.moveTo(sx, Math.max(0, plotTL.y));
      ctx.lineTo(sx, Math.min(canvasSize.h, plotBR.y));
    }
    for (let z = startMajorZ; z <= clampedMaxZ; z += tier.major) {
      const sy = canvasSize.h / 2 + (z - cz) * ppm;
      ctx.moveTo(Math.max(0, plotTL.x), sy);
      ctx.lineTo(Math.min(canvasSize.w, plotBR.x), sy);
    }
    ctx.stroke();

    // Major coordinate labels along edges (clean, readable, non-overlapping)
    ctx.fillStyle = 'rgba(111, 88, 65, 0.72)';
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    let lastLabelX = -100;
    for (let x = startMajorX; x <= clampedMaxX; x += tier.major) {
      const sx = canvasSize.w / 2 + (x - cx) * ppm;
      if (sx - lastLabelX >= 60 && sx > 6 && sx < canvasSize.w - 40) {
        ctx.fillText(`${x}m`, sx + 3, Math.max(4, plotTL.y + 4));
        lastLabelX = sx;
      }
    }

    // 0.5m precision dots only when zoomed in close (ppm >= 16)
    if (tier.showHalfDots) {
      ctx.fillStyle = 'rgba(138, 107, 65, 0.28)';
      const dotStartX = Math.floor(clampedMinX) + GRID_STEP;
      const dotStartZ = Math.floor(clampedMinZ) + GRID_STEP;
      for (let gx = dotStartX; gx <= clampedMaxX; gx += 1) {
        if (gx < -WORLD_HALF || gx > WORLD_HALF) continue;
        const px = canvasSize.w / 2 + (gx - cx) * ppm;
        for (let gz = dotStartZ; gz <= clampedMaxZ; gz += 1) {
          if (gz < -WORLD_HALF || gz > WORLD_HALF) continue;
          const py = canvasSize.h / 2 + (gz - cz) * ppm;
          ctx.fillRect(px - 0.8, py - 0.8, 1.6, 1.6);
        }
      }
    }

    // Origin cross marker at County Center (0, 0)
    const originScr = worldToScreen({ x: 0, z: 0 });
    if (
      originScr.x >= -40 &&
      originScr.x <= canvasSize.w + 40 &&
      originScr.y >= -40 &&
      originScr.y <= canvasSize.h + 40
    ) {
      ctx.strokeStyle = 'rgba(138, 31, 45, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(originScr.x - 8, originScr.y);
      ctx.lineTo(originScr.x + 8, originScr.y);
      ctx.moveTo(originScr.x, originScr.y - 8);
      ctx.lineTo(originScr.x, originScr.y + 8);
      ctx.stroke();
    }

    // 4) Explicit 5000m x 5000m Outer Boundary Frame
    ctx.strokeStyle = '#8a1f2d';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(plotTL.x, plotTL.y, plotW, plotH);
    ctx.strokeStyle = '#d4a64a';
    ctx.lineWidth = 1;
    ctx.strokeRect(plotTL.x - 4, plotTL.y - 4, plotW + 8, plotH + 8);

    // Boundary cardinal labels when visible (clamped & truncated for narrow screens)
    const isNarrowCanvas = canvasSize.w < 520;
    const placedLabelRects: CanvasRect2D[] = [];
    ctx.fillStyle = '#8a1f2d';
    ctx.font = 'bold 11px "Noto Serif SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (plotTL.y > 18 && plotTL.y < canvasSize.h - 18) {
      const northText = isNarrowCanvas
        ? '北界 · 5000×5000m (Z=-2500m)'
        : '北界 · 5000m × 5000m 县域营造地基（Z = -2500m）';
      const nw = Math.min(ctx.measureText(northText).width + 12, canvasSize.w - 16);
      const nr = clampRectToCanvas(canvasSize.w / 2 - nw / 2, plotTL.y - 22, nw, 18, canvasSize.w, canvasSize.h, 8);
      ctx.fillText(northText, nr.x + nr.w / 2, nr.y + nr.h / 2, canvasSize.w - 20);
    }
    if (plotBR.y > 18 && plotBR.y < canvasSize.h - 18) {
      const southText = '南界（Z = +2500m）';
      ctx.fillText(southText, canvasSize.w / 2, Math.min(canvasSize.h - 14, plotBR.y + 14), canvasSize.w - 20);
    }

    // 4.5) Terrain Stamps (Mountains, Plateaus & Dug Rivers/Lakes with visible water + ripples)
    if (activeTerrainKind2D) {
      const coreTL = worldToScreen({ x: -TERRAIN_CORE_HALF, z: -TERRAIN_CORE_HALF });
      const coreBR = worldToScreen({ x: TERRAIN_CORE_HALF, z: TERRAIN_CORE_HALF });
      ctx.save();
      ctx.strokeStyle = 'rgba(47, 99, 67, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(coreTL.x, coreTL.y, coreBR.x - coreTL.x, coreBR.y - coreTL.y);
      ctx.setLineDash([]);
      ctx.restore();
    }

    for (const st of terrainStamps) {
      const { rx, rz, rot } = getTerrainStampRadii(st);
      if (
        st.x + rx < visMinX - 4 ||
        st.x - rx > visMaxX + 4 ||
        st.z + rz < visMinZ - 4 ||
        st.z - rz > visMaxZ + 4
      ) {
        continue;
      }
      const sp = worldToScreen({ x: st.x, z: st.z });
      const rxPx = Math.max(4, rx * ppm);
      const rzPx = Math.max(4, rz * ppm);
      const isSelectedStamp = selectedEntity?.kind === 'terrain_stamp' && selectedEntity.id === st.id;

      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(-rot);

      if (st.kind === 'river') {
        // Smooth radial shoreline gradient (shallow feather -> deep river body, no harsh outer border ring)
        ctx.save();
        ctx.scale(rxPx, rzPx);
        const waterGrad = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 1.0);
        waterGrad.addColorStop(0, 'rgba(38, 126, 158, 0.68)');
        waterGrad.addColorStop(0.56, 'rgba(44, 138, 168, 0.56)');
        waterGrad.addColorStop(0.82, 'rgba(98, 174, 190, 0.26)');
        waterGrad.addColorStop(1, 'rgba(130, 186, 198, 0)');
        ctx.beginPath();
        ctx.arc(0, 0, 1, 0, Math.PI * 2);
        ctx.fillStyle = waterGrad;
        ctx.fill();
        ctx.restore();

        // Subtle wave ripple strokes so dug rivers read unmistakably as water in 2D
        if (Math.min(rxPx, rzPx) >= 12) {
          ctx.strokeStyle = 'rgba(232, 250, 255, 0.52)';
          ctx.lineWidth = 1.15;
          const rippleCount = Math.min(3, Math.max(1, Math.floor(rzPx / 16)));
          for (let r = -rippleCount; r <= rippleCount; r++) {
            const ry = (r / (rippleCount + 1)) * rzPx * 0.48;
            const halfW = rxPx * 0.4 * (1 - Math.abs(r) * 0.18);
            ctx.beginPath();
            ctx.moveTo(-halfW, ry);
            ctx.quadraticCurveTo(-halfW * 0.35, ry - 2.5, 0, ry);
            ctx.quadraticCurveTo(halfW * 0.35, ry + 2.5, halfW, ry);
            ctx.stroke();
          }
        }
      } else if (st.kind === 'raise') {
        // Mountain hill with concentric topographic elevation rings
        ctx.beginPath();
        ctx.ellipse(0, 0, rxPx, rzPx, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(116, 152, 92, 0.28)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(72, 108, 60, 0.62)';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        for (const frac of [0.68, 0.38]) {
          ctx.beginPath();
          ctx.ellipse(0, 0, rxPx * frac, rzPx * frac, 0, 0, Math.PI * 2);
          ctx.fillStyle = frac < 0.5 ? 'rgba(148, 128, 92, 0.24)' : 'rgba(116, 152, 92, 0.22)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(92, 118, 68, 0.55)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      } else {
        // Flatten pad
        ctx.beginPath();
        ctx.ellipse(0, 0, rxPx, rzPx, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(216, 198, 162, 0.28)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(154, 126, 86, 0.55)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (isSelectedStamp) {
        ctx.strokeStyle = '#d4a64a';
        ctx.lineWidth = 2.8;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.ellipse(0, 0, rxPx + 3, rzPx + 3, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    // 4.6) Road Paths (石板路 / 土路)
    for (const path of paths) {
      if (path.points.length < 2) continue;
      const spec = PATH_SPECS[path.style];
      const isSelectedPath = selectedEntity?.kind === 'road_path' && selectedEntity.id === path.id;
      const widthPx = Math.max(3, Math.min(28, (path.width || spec.width) * ppm));

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      path.points.forEach((pt, idx) => {
        const sp = worldToScreen(pt);
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      if (isSelectedPath) {
        ctx.strokeStyle = '#d4a64a';
        ctx.lineWidth = widthPx + 6;
        ctx.stroke();
      }
      ctx.strokeStyle = path.style === 'flagstone' ? '#8c8376' : '#a8845c';
      ctx.lineWidth = widthPx + 1.5;
      ctx.stroke();
      ctx.strokeStyle = path.style === 'flagstone' ? '#cdc5b6' : '#d8bc93';
      ctx.lineWidth = Math.max(1.5, widthPx - 1.5);
      ctx.stroke();
      ctx.restore();
    }

    // 4.7) Decor Props (incl. Stone Bridges 石桥, Arches 牌坊, Lanterns, Lions, Fences)
    for (const pr of props) {
      if (pr.x < visMinX - 10 || pr.x > visMaxX + 10 || pr.z < visMinZ - 10 || pr.z > visMaxZ + 10) {
        continue;
      }
      const sp = worldToScreen({ x: pr.x, z: pr.z });
      const spec = PROP_SPECS[pr.kind];
      const sc = Math.max(0.5, Math.min(2.0, pr.scale || 1));
      const isSelectedProp = selectedEntity?.kind === 'prop' && selectedEntity.id === pr.id;

      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(-(pr.rot || 0));

      if (pr.kind === 'bridge') {
        const bwPx = Math.max(14, Math.min(84, 6.2 * sc * ppm));
        const bdPx = Math.max(8, Math.min(40, 2.6 * sc * ppm));
        // Bridge shadow + stone arch deck + balustrades
        ctx.fillStyle = 'rgba(26, 46, 56, 0.25)';
        ctx.fillRect(-bwPx / 2 + 2, -bdPx / 2 + 2, bwPx, bdPx);
        ctx.fillStyle = '#ddd3be';
        ctx.strokeStyle = isSelectedProp ? '#d4a64a' : '#6c5a44';
        ctx.lineWidth = isSelectedProp ? 2.5 : 1.5;
        ctx.fillRect(-bwPx / 2, -bdPx / 2, bwPx, bdPx);
        ctx.strokeRect(-bwPx / 2, -bdPx / 2, bwPx, bdPx);

        // Top & bottom stone parapets
        const railH = Math.max(2, bdPx * 0.2);
        ctx.fillStyle = '#9a8b74';
        ctx.fillRect(-bwPx / 2, -bdPx / 2, bwPx, railH);
        ctx.fillRect(-bwPx / 2, bdPx / 2 - railH, bwPx, railH);
        // Center arch ribs
        ctx.strokeStyle = 'rgba(108, 90, 68, 0.55)';
        ctx.lineWidth = 1;
        for (const frac of [-0.28, 0, 0.28]) {
          ctx.beginPath();
          ctx.moveTo(bwPx * frac, -bdPx / 2 + railH);
          ctx.lineTo(bwPx * frac, bdPx / 2 - railH);
          ctx.stroke();
        }
        if (isSelectedProp) {
          ctx.strokeStyle = '#d4a64a';
          ctx.lineWidth = 2.2;
          ctx.setLineDash([4, 3]);
          ctx.strokeRect(-bwPx / 2 - 4, -bdPx / 2 - 4, bwPx + 8, bdPx + 8);
          ctx.setLineDash([]);
        }
      } else {
        const radPx = Math.max(4.5, Math.min(26, (spec?.radius ?? 1.2) * sc * ppm));
        ctx.beginPath();
        ctx.arc(0, 0, radPx, 0, Math.PI * 2);
        ctx.fillStyle =
          pr.kind === 'lantern'
            ? 'rgba(232, 134, 46, 0.85)'
            : pr.kind === 'arch'
              ? 'rgba(138, 31, 45, 0.82)'
              : pr.kind === 'lion'
                ? 'rgba(176, 158, 128, 0.9)'
                : 'rgba(154, 108, 62, 0.82)';
        ctx.fill();
        ctx.strokeStyle = isSelectedProp ? '#d4a64a' : '#2c1d11';
        ctx.lineWidth = isSelectedProp ? 2.4 : 1.2;
        ctx.stroke();
        if (isSelectedProp) {
          ctx.beginPath();
          ctx.arc(0, 0, radPx + 4, 0, Math.PI * 2);
          ctx.strokeStyle = '#d4a64a';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 3]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      ctx.restore();

      // Label for bridges or selected props (clamped & overlap-safe)
      if ((pr.kind === 'bridge' && ppm >= 5) || isSelectedProp) {
        const pLabel = truncateLabelText(spec?.label ?? '摆件', 6);
        ctx.save();
        ctx.font = 'bold 10px "Noto Serif SC", sans-serif';
        const tw = ctx.measureText(pLabel).width + 10;
        const rect = placeNonOverlappingLabel(
          sp.x - tw / 2,
          sp.y - 20,
          tw,
          17,
          placedLabelRects,
          canvasSize.w,
          canvasSize.h,
          8,
          isSelectedProp,
        );
        if (rect) {
          ctx.fillStyle = isSelectedProp ? '#8a1f2d' : 'rgba(44, 29, 17, 0.84)';
          ctx.strokeStyle = '#d4a64a';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#fff8ec';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(pLabel, rect.x + rect.w / 2, rect.y + rect.h / 2);
        }
        ctx.restore();
      }
    }

    // 5) Trees (Frustum Culled + LOD + Selected Tree Highlight)
    const treePad = 4;
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      if (
        t.x < visMinX - treePad ||
        t.x > visMaxX + treePad ||
        t.z < visMinZ - treePad ||
        t.z > visMaxZ + treePad
      ) {
        continue;
      }
      const sp = worldToScreen({ x: t.x, z: t.z });
      const cfg = TREE_SPECIES_CONFIGS[t.species];
      const radPx = cfg.canopyRadius * t.scale * ppm;
      const isSelectedTree = selectedEntity?.kind === 'tree' && selectedEntity.id === t.id;

      if (radPx < 2.2 && !isSelectedTree) {
        // Ultra-fast LOD dot at macro zoom
        ctx.fillStyle = cfg.color2D;
        ctx.fillRect(sp.x - 1.5, sp.y - 1.5, 3, 3);
      } else {
        const drawRad = Math.max(3.5, radPx);
        // Soft canopy shadow + crown circle + trunk center
        ctx.beginPath();
        ctx.arc(sp.x + 1.5, sp.y + 1.5, drawRad, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(44, 29, 17, 0.14)';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(sp.x, sp.y, drawRad, 0, Math.PI * 2);
        ctx.fillStyle = cfg.color2D;
        ctx.globalAlpha = 0.86;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = isSelectedTree ? '#d4a64a' : cfg.stroke2D;
        ctx.lineWidth = isSelectedTree ? 2.5 : Math.min(1.6, Math.max(0.8, drawRad * 0.12));
        ctx.stroke();

        if (drawRad >= 8) {
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, Math.max(1.5, drawRad * 0.18), 0, Math.PI * 2);
          ctx.fillStyle = '#5c3c22';
          ctx.fill();
        }

        if (isSelectedTree) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, drawRad + 4.5, 0, Math.PI * 2);
          ctx.strokeStyle = '#d4a64a';
          ctx.lineWidth = 2.4;
          ctx.setLineDash([4, 3]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
      }
    }

    // 6) Closed Rooms Fill, Live Rotation/Scale Feedback & Clamped Non-Overlapping Labels
    for (const model of models) {
      const { topology, meta, roofType } = model;
      const rotRad = meta.rot ?? 0;
      const scaleVal = meta.scale ?? 1;
      const tp = transformPolygon2D(
        topology.polygon,
        topology.bbox.centerX,
        topology.bbox.centerZ,
        rotRad,
        scaleVal,
      );
      if (
        tp.maxX < visMinX - 2 ||
        tp.minX > visMaxX + 2 ||
        tp.maxZ < visMinZ - 2 ||
        tp.minZ > visMaxZ + 2
      ) {
        continue;
      }
      const isSel =
        topology.roomId === selectedRoomId ||
        (selectedEntity?.kind === 'building' && selectedEntity.id === topology.roomId);
      const matCfg = MATERIAL_CONFIGS[meta.mat];
      const plaqueCfg = PLAQUE_CONFIGS[meta.plaque];
      const isTransformed = Math.abs(rotRad) > 0.005 || Math.abs(scaleVal - 1) > 0.005;

      // Draw live transformed building footprint polygon cleanly (no stale unrotated/old-position ghost)
      ctx.beginPath();
      tp.points.forEach((pt, idx) => {
        const sp = worldToScreen(pt);
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.closePath();

      const repairState = meta.repairState ?? 'intact';
      ctx.fillStyle = isSel
        ? 'rgba(212, 166, 74, 0.40)'
        : repairState === 'ruined'
          ? 'rgba(130, 118, 98, 0.32)'
          : meta.mat === 'modern'
            ? 'rgba(130, 178, 204, 0.30)'
            : meta.mat === 'wood'
              ? 'rgba(200, 155, 98, 0.30)'
              : 'rgba(157, 124, 102, 0.28)';
      ctx.fill();

      ctx.strokeStyle = isSel ? '#c99a3b' : isTransformed ? '#8a1f2d' : 'rgba(61, 51, 44, 0.55)';
      ctx.lineWidth = isSel ? 3 : isTransformed ? 2.2 : 1.2;
      ctx.stroke();

      const spCenter = worldToScreen({ x: tp.centerX, z: tp.centerZ });

      // Live orientation arrow + dashed bounding box when selected or rotated/scaled
      if (isSel || isTransformed) {
        const bbTL = worldToScreen({ x: tp.minX, z: tp.minZ });
        const bbBR = worldToScreen({ x: tp.maxX, z: tp.maxZ });
        ctx.save();
        if (isSel) {
          ctx.strokeStyle = '#d4a64a';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([5, 4]);
          ctx.strokeRect(bbTL.x - 4, bbTL.y - 4, bbBR.x - bbTL.x + 8, bbBR.y - bbTL.y + 8);
          ctx.setLineDash([]);
        }
        // Orientation indicator arrow (facing south +Z rotated by rotRad)
        const arrowLen = Math.max(12, Math.min(30, Math.min(topology.bbox.width, topology.bbox.depth) * scaleVal * ppm * 0.42));
        const fx = Math.sin(rotRad);
        const fz = Math.cos(rotRad);
        const tipX = spCenter.x + fx * arrowLen;
        const tipY = spCenter.y + fz * arrowLen;
        ctx.strokeStyle = isSel ? '#8a1f2d' : 'rgba(138, 31, 45, 0.72)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(spCenter.x, spCenter.y);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(tipX, tipY, 3, 0, Math.PI * 2);
        ctx.fillStyle = '#d4a64a';
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      const minPx = Math.min(topology.bbox.width, topology.bbox.depth) * scaleVal * ppm;
      const rawDisplayName = meta.customName || meta.plaque;
      const displayName = truncateLabelText(rawDisplayName, isNarrowCanvas ? 6 : 10);
      const repairTag = repairState === 'ruined' ? '·残破' : repairState === 'repairing' ? '·修缮' : '';
      const transformBadge = formatBuildingTransformBadge(rotRad, scaleVal);

      ctx.save();
      if (minPx >= 34 || isSel) {
        const labelMain = `${displayName} · ${meta.floors}层`;
        const labelSub = transformBadge
          ? `${transformBadge} · ${topology.area.toFixed(0)}㎡`
          : `${topology.area.toFixed(0)}㎡ · ${ROOF_SHORT[roofType] || ROOF_LABELS[roofType].name}${repairTag}`;
        ctx.font = isNarrowCanvas ? 'bold 11px "Noto Serif SC", serif' : 'bold 12px "Noto Serif SC", serif';
        const maxPillW = Math.min(isNarrowCanvas ? 156 : 210, canvasSize.w - 20);
        const measuredW = Math.max(
          ctx.measureText(labelMain).width,
          ctx.measureText(labelSub).width * 0.88,
          68,
        );
        const tw = Math.min(maxPillW, measuredW + 16);
        const th = 32;
        const placed = placeNonOverlappingLabel(
          spCenter.x - tw / 2,
          spCenter.y - th / 2,
          tw,
          th,
          placedLabelRects,
          canvasSize.w,
          canvasSize.h,
          8,
          isSel,
        );
        if (placed) {
          ctx.fillStyle = isSel ? '#8a1f2d' : 'rgba(255, 248, 236, 0.94)';
          ctx.strokeStyle = isSel
            ? '#d4a64a'
            : repairState === 'ruined'
              ? '#8a6b52'
              : plaqueCfg.badgeColor;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(placed.x, placed.y, placed.w, placed.h, 6);
          ctx.fill();
          ctx.stroke();

          const cxLbl = placed.x + placed.w / 2;
          ctx.fillStyle = isSel ? '#fff8ec' : '#2c1d11';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(labelMain, cxLbl, placed.y + 11, placed.w - 10);

          ctx.font = '600 10px system-ui, sans-serif';
          ctx.fillStyle = isSel ? '#f8e3b0' : transformBadge ? '#8a1f2d' : repairState === 'ruined' ? '#8a1f2d' : '#6f5841';
          ctx.fillText(labelSub, cxLbl, placed.y + 23, placed.w - 10);
        }
      } else if (minPx >= 8) {
        ctx.fillStyle = matCfg.roofHex;
        ctx.font = 'bold 10px "Noto Serif SC", serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(displayName.slice(0, 1), spCenter.x, spCenter.y);
      }
      ctx.restore();
    }

    // 7) Wall Segments (frustum culled; skip raw walls of rotated/scaled rooms so no ghost outlines appear)
    const transformedRoomWallIds = new Set<string>();
    for (const m of models) {
      const rotRad = m.meta.rot ?? 0;
      const scaleVal = m.meta.scale ?? 1;
      if (Math.abs(rotRad) > 0.005 || Math.abs(scaleVal - 1) > 0.005) {
        for (const wid of m.topology.wallIds) {
          transformedRoomWallIds.add(wid);
        }
      }
    }
    for (const w of walls) {
      if (transformedRoomWallIds.has(w.id)) continue;
      if (
        Math.max(w.x1, w.x2) < visMinX ||
        Math.min(w.x1, w.x2) > visMaxX ||
        Math.max(w.z1, w.z2) < visMinZ ||
        Math.min(w.z1, w.z2) > visMaxZ
      ) {
        continue;
      }
      const p1 = worldToScreen({ x: w.x1, z: w.z1 });
      const p2 = worldToScreen({ x: w.x2, z: w.z2 });
      const isHoveredErase = tool === 'erase' && w.id === hoverWallId;

      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineCap = 'round';
      ctx.lineWidth = isHoveredErase ? 7 : Math.max(1.8, Math.min(4.8, ppm * 0.22));
      ctx.strokeStyle = isHoveredErase
        ? '#c0392b'
        : w.mat === 'modern'
          ? '#3b6480'
          : w.mat === 'wood'
            ? '#7c4c26'
            : '#3d332c';
      ctx.stroke();

      if (ppm >= 8) {
        ctx.fillStyle = '#fff8ec';
        ctx.strokeStyle = '#5c4128';
        ctx.lineWidth = 1.2;
        for (const ep of [p1, p2]) {
          ctx.beginPath();
          ctx.arc(ep.x, ep.y, 2.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    // 7.5) City Wall Enclosed Area Shading, City Walls (with gate gaps), Towers & Gates
    if (enclosedPolygons.length > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(185, 138, 60, 0.08)';
      for (const poly of enclosedPolygons) {
        if (poly.length < 3) continue;
        ctx.beginPath();
        const p0 = worldToScreen(poly[0]);
        ctx.moveTo(p0.x, p0.y);
        for (let i = 1; i < poly.length; i++) {
          const pi = worldToScreen(poly[i]);
          ctx.lineTo(pi.x, pi.y);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    for (const cw of cityWalls) {
      if (
        Math.max(cw.x1, cw.x2) < visMinX - 8 ||
        Math.min(cw.x1, cw.x2) > visMaxX + 8 ||
        Math.max(cw.z1, cw.z2) < visMinZ - 8 ||
        Math.min(cw.z1, cw.z2) > visMaxZ + 8
      ) {
        continue;
      }
      const spec = CITY_WALL_SPECS[cw.mat] ?? CITY_WALL_SPECS.brick;
      const isHoveredErase = tool === 'cw_erase' && cw.id === hoverCityWallId;
      const isSelectedCityWall = selectedEntity?.kind === 'city_wall' && selectedEntity.id === cw.id;
      const wallPx = Math.max(4, Math.min(28, spec.thickness * (cw.scale ?? 1) * ppm));
      const spans = computeCityWallSpanSplits(cw, cityGates);

      for (const span of spans) {
        const sx1 = cw.x1 + (cw.x2 - cw.x1) * span.startT;
        const sz1 = cw.z1 + (cw.z2 - cw.z1) * span.startT;
        const sx2 = cw.x1 + (cw.x2 - cw.x1) * span.endT;
        const sz2 = cw.z1 + (cw.z2 - cw.z1) * span.endT;
        const sp1 = worldToScreen({ x: sx1, z: sz1 });
        const sp2 = worldToScreen({ x: sx2, z: sz2 });

        ctx.save();
        ctx.lineCap = 'butt';
        if (isSelectedCityWall) {
          ctx.beginPath();
          ctx.moveTo(sp1.x, sp1.y);
          ctx.lineTo(sp2.x, sp2.y);
          ctx.lineWidth = wallPx + 8;
          ctx.strokeStyle = 'rgba(212, 166, 74, 0.85)';
          ctx.stroke();
        }
        // Outer stone/brick border
        ctx.beginPath();
        ctx.moveTo(sp1.x, sp1.y);
        ctx.lineTo(sp2.x, sp2.y);
        ctx.lineWidth = wallPx + 2.5;
        ctx.strokeStyle = isHoveredErase ? '#a92218' : isSelectedCityWall ? '#8a1f2d' : spec.stroke2D;
        ctx.stroke();

        // Main rampart fill
        ctx.beginPath();
        ctx.moveTo(sp1.x, sp1.y);
        ctx.lineTo(sp2.x, sp2.y);
        ctx.lineWidth = Math.max(2, wallPx - 1);
        ctx.strokeStyle = isHoveredErase ? '#e05a4d' : spec.fill2D;
        ctx.stroke();

        // Center walkway line
        if (wallPx >= 7) {
          ctx.beginPath();
          ctx.moveTo(sp1.x, sp1.y);
          ctx.lineTo(sp2.x, sp2.y);
          ctx.lineWidth = 1.2;
          ctx.strokeStyle = 'rgba(255, 248, 236, 0.45)';
          ctx.setLineDash([4, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      }
    }

    // Corner Towers (角楼) & Bastions (敌台)
    for (const tw of cityTowers) {
      if (tw.x < visMinX - 8 || tw.x > visMaxX + 8 || tw.z < visMinZ - 8 || tw.z > visMaxZ + 8) {
        continue;
      }
      const spec = CITY_WALL_SPECS[tw.mat];
      const sp = worldToScreen({ x: tw.x, z: tw.z });
      const sizeWorld = (tw.kind === 'corner' ? spec.thickness * 1.95 : spec.thickness * 1.45) * (tw.scale ?? 1);
      const sizePx = Math.max(tw.kind === 'corner' ? 8 : 6, Math.min(48, sizeWorld * ppm));
      const isSelectedTower = selectedEntity?.kind === 'city_tower' && selectedEntity.id === tw.id;

      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(tw.angle || 0);
      ctx.fillStyle = spec.towerFill2D;
      ctx.strokeStyle = isSelectedTower ? '#f5d88e' : '#d4a64a';
      ctx.lineWidth = isSelectedTower ? 2.6 : tw.kind === 'corner' ? 1.8 : 1.2;
      ctx.fillRect(-sizePx / 2, -sizePx / 2, sizePx, sizePx);
      ctx.strokeRect(-sizePx / 2, -sizePx / 2, sizePx, sizePx);

      if (tw.kind === 'corner' && sizePx >= 12) {
        // Diagonal pyramidal roof cross lines
        ctx.strokeStyle = 'rgba(255, 244, 214, 0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-sizePx / 2 + 2, -sizePx / 2 + 2);
        ctx.lineTo(sizePx / 2 - 2, sizePx / 2 - 2);
        ctx.moveTo(sizePx / 2 - 2, -sizePx / 2 + 2);
        ctx.lineTo(-sizePx / 2 + 2, sizePx / 2 - 2);
        ctx.stroke();
      }
      if (isSelectedTower) {
        ctx.strokeStyle = '#d4a64a';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(-sizePx / 2 - 4, -sizePx / 2 - 4, sizePx + 8, sizePx + 8);
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    // City Gates (城门) with open/closed wooden leaves & clamped name plaque
    for (const gate of cityGates) {
      if (
        gate.x < visMinX - 12 ||
        gate.x > visMaxX + 12 ||
        gate.z < visMinZ - 12 ||
        gate.z > visMaxZ + 12
      ) {
        continue;
      }
      const spec = CITY_WALL_SPECS[gate.mat];
      const sp = worldToScreen({ x: gate.x, z: gate.z });
      const gateWpx = Math.max(12, Math.min(64, gate.width * (gate.scale ?? 1) * ppm));
      const gateDpx = Math.max(8, Math.min(36, (spec.thickness + 1.8) * (gate.scale ?? 1) * ppm));
      const isSelected =
        gate.id === selectedGateId ||
        (selectedEntity?.kind === 'city_gate' && selectedEntity.id === gate.id);

      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(gate.angle);

      // Gatehouse platform & opening passage
      ctx.fillStyle = '#fff8ec';
      ctx.fillRect(-gateWpx / 2, -gateDpx / 2, gateWpx, gateDpx);

      // Flanking stone piers
      const pierW = Math.max(3, gateWpx * 0.2);
      ctx.fillStyle = spec.towerFill2D;
      ctx.strokeStyle = isSelected ? '#d4a64a' : '#8a1f2d';
      ctx.lineWidth = isSelected ? 2.5 : 1.5;
      ctx.fillRect(-gateWpx / 2 - pierW * 0.6, -gateDpx / 2, pierW, gateDpx);
      ctx.strokeRect(-gateWpx / 2 - pierW * 0.6, -gateDpx / 2, pierW, gateDpx);
      ctx.fillRect(gateWpx / 2 - pierW * 0.4, -gateDpx / 2, pierW, gateDpx);
      ctx.strokeRect(gateWpx / 2 - pierW * 0.4, -gateDpx / 2, pierW, gateDpx);

      // Double wooden door leaves (open = swung inward, closed = meeting at center)
      const leafLen = gateWpx * 0.46;
      ctx.strokeStyle = gate.isOpen ? '#3c6e58' : '#8a1f2d';
      ctx.lineWidth = Math.max(2, Math.min(4, ppm * 0.18));
      const openAngle = gate.isOpen ? 1.15 : 0;
      ctx.beginPath();
      // Left leaf
      ctx.moveTo(-gateWpx / 2 + pierW * 0.4, 0);
      ctx.lineTo(
        -gateWpx / 2 + pierW * 0.4 + Math.cos(openAngle) * leafLen,
        Math.sin(openAngle) * leafLen,
      );
      // Right leaf
      ctx.moveTo(gateWpx / 2 - pierW * 0.4, 0);
      ctx.lineTo(
        gateWpx / 2 - pierW * 0.4 - Math.cos(openAngle) * leafLen,
        Math.sin(openAngle) * leafLen,
      );
      ctx.stroke();

      if (isSelected) {
        ctx.strokeStyle = '#d4a64a';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(-gateWpx / 2 - pierW, -gateDpx / 2 - 4, gateWpx + pierW * 2, gateDpx + 8);
        ctx.setLineDash([]);
      }
      ctx.restore();

      // Upright gate name plaque badge (truncated, clamped & overlap-avoided)
      if (ppm >= 0.4) {
        ctx.save();
        const shortGate = truncateLabelText(gate.name, isNarrowCanvas ? 5 : 9);
        const label = `${shortGate}${gate.isOpen ? '·开' : '·闭'}`;
        ctx.font = 'bold 11px "Noto Serif SC", "Songti SC", serif';
        const tw = Math.min(canvasSize.w - 20, ctx.measureText(label).width + 12);
        const placed = placeNonOverlappingLabel(
          sp.x - tw / 2,
          sp.y - gateDpx / 2 - 24,
          tw,
          20,
          placedLabelRects,
          canvasSize.w,
          canvasSize.h,
          8,
          isSelected,
        );
        if (placed) {
          ctx.fillStyle = isSelected ? '#8a1f2d' : '#2c1d11';
          ctx.strokeStyle = '#d4a64a';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.roundRect(placed.x, placed.y, placed.w, placed.h, 5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#fff8ec';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, placed.x + placed.w / 2, placed.y + placed.h / 2, placed.w - 8);
        }
        ctx.restore();
      }
    }

    // 8) Active Box Drag Preview (拉框建屋 — uses shared constrainBoxFootprint so preview === commit)
    if (tool === 'box' && boxStart && boxCurrent) {
      const box = constrainBoxFootprint(boxStart, boxCurrent);
      const sp1 = worldToScreen({ x: box.minX, z: box.minZ });
      const sp2 = worldToScreen({ x: box.maxX, z: box.maxZ });
      const left = Math.min(sp1.x, sp2.x);
      const top = Math.min(sp1.y, sp2.y);
      const rw = Math.abs(sp2.x - sp1.x);
      const rh = Math.abs(sp2.y - sp1.y);

      const wm = box.width;
      const dm = box.depth;
      const valid = box.valid;
      const isClamped = box.clampedMin || box.clampedAspect;

      ctx.save();
      ctx.fillStyle = valid
        ? isClamped
          ? 'rgba(185, 138, 60, 0.18)'
          : 'rgba(138, 31, 45, 0.14)'
        : 'rgba(160, 120, 80, 0.12)';
      ctx.strokeStyle = valid ? (isClamped ? '#b98a3c' : '#8a1f2d') : '#9c7d5c';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.fillRect(left, top, rw, rh);
      ctx.strokeRect(left, top, rw, rh);
      ctx.setLineDash([]);

      const area = wm * dm;
      const perim = (wm + dm) * 2;
      const estCost = valid ? computeRoomBaseCost(perim, material) : 0;
      const freeSuffix = infiniteCoinsMode ? '（测试免扣）' : '';
      const clampNote = box.clampedAspect
        ? ` · 已限长宽比≤${MAX_BOX_ASPECT_RATIO}:1`
        : box.clampedMin
          ? ` · 已保最小${MIN_BOX_WIDTH}m`
          : '';
      const infoText = valid
        ? `${wm.toFixed(1)}m × ${dm.toFixed(1)}m · ${area.toFixed(1)}㎡ · 约 ${estCost}🪙${freeSuffix}${clampNote}`
        : `${wm.toFixed(1)}m × ${dm.toFixed(1)}m（最小 ${MIN_BOX_WIDTH}m × ${MIN_BOX_DEPTH}m）`;

      ctx.font = '600 11px system-ui, sans-serif';
      const bw = Math.min(canvasSize.w - 16, ctx.measureText(infoText).width + 18);
      const badgeRect = clampRectToCanvas(left + rw / 2 - bw / 2, top - 28, bw, 24, canvasSize.w, canvasSize.h, 8);
      ctx.fillStyle = '#2c1d11';
      ctx.beginPath();
      ctx.roundRect(badgeRect.x, badgeRect.y, badgeRect.w, badgeRect.h, 6);
      ctx.fill();
      ctx.fillStyle = '#fff8ec';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(infoText, badgeRect.x + badgeRect.w / 2, badgeRect.y + badgeRect.h / 2, badgeRect.w - 10);
      ctx.restore();
    }

    // 8.5) Active City Wall Rectangle Preview (矩形围城)
    if (tool === 'cw_rect' && cwRectStart && cwRectCurrent) {
      const sp1 = worldToScreen(cwRectStart);
      const sp2 = worldToScreen(cwRectCurrent);
      const left = Math.min(sp1.x, sp2.x);
      const top = Math.min(sp1.y, sp2.y);
      const rw = Math.abs(sp2.x - sp1.x);
      const rh = Math.abs(sp2.y - sp1.y);
      const wm = Math.abs(cwRectCurrent.x - cwRectStart.x);
      const dm = Math.abs(cwRectCurrent.z - cwRectStart.z);
      const validSize = wm >= 6 && dm >= 6;
      const spec = CITY_WALL_SPECS[cityWallMaterial];
      const perim = (wm + dm) * 2;
      const estCost = validSize ? computeCityWallCost(perim, cityWallMaterial) : 0;

      // Live collision preview on 4 edges
      let blocked = false;
      if (validSize) {
        const minX = Math.min(cwRectStart.x, cwRectCurrent.x);
        const maxX = Math.max(cwRectStart.x, cwRectCurrent.x);
        const minZ = Math.min(cwRectStart.z, cwRectCurrent.z);
        const maxZ = Math.max(cwRectStart.z, cwRectCurrent.z);
        const roomTopos = models.map((m) => m.topology);
        const testEdges = [
          { x1: minX, z1: minZ, x2: maxX, z2: minZ, mat: cityWallMaterial },
          { x1: maxX, z1: minZ, x2: maxX, z2: maxZ, mat: cityWallMaterial },
          { x1: maxX, z1: maxZ, x2: minX, z2: maxZ, mat: cityWallMaterial },
          { x1: minX, z1: maxZ, x2: minX, z2: minZ, mat: cityWallMaterial },
        ];
        blocked = testEdges.some((e) => checkCityWallCollision(e, roomTopos, walls, trees).blocked);
      }

      ctx.save();
      ctx.fillStyle = blocked
        ? 'rgba(192, 57, 43, 0.12)'
        : validSize
          ? 'rgba(185, 138, 60, 0.14)'
          : 'rgba(120, 100, 80, 0.1)';
      ctx.strokeStyle = blocked ? '#c0392b' : validSize ? spec.stroke2D : '#9c7d5c';
      ctx.lineWidth = Math.max(4, Math.min(18, spec.thickness * ppm));
      ctx.setLineDash([8, 5]);
      ctx.fillRect(left, top, rw, rh);
      ctx.strokeRect(left, top, rw, rh);
      ctx.setLineDash([]);

      const freeSuffix = infiniteCoinsMode ? '（测试模式免扣）' : '';
      const info = !validSize
        ? `${wm.toFixed(1)}m × ${dm.toFixed(1)}m（矩形围城至少 6m × 6m）`
        : blocked
          ? `${wm.toFixed(1)}m × ${dm.toFixed(1)}m · 墙线压到建筑或树木，请调整`
          : `${spec.label} ${wm.toFixed(1)}×${dm.toFixed(1)}m · 总长 ${perim.toFixed(1)}m · 围合 ${Math.round(wm * dm)}㎡ · 约 ${estCost}🪙${freeSuffix}`;

      const badgeX = left + rw / 2;
      const badgeY = Math.max(28, top - 18);
      ctx.font = '600 11px system-ui, sans-serif';
      const bw = ctx.measureText(info).width + 18;
      ctx.fillStyle = blocked ? '#8a1f2d' : '#2c1d11';
      ctx.beginPath();
      ctx.roundRect(badgeX - bw / 2, badgeY - 12, bw, 24, 6);
      ctx.fill();
      ctx.fillStyle = '#fff8ec';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(info, badgeX, badgeY);
      ctx.restore();
    }

    // 8.6) Active City Wall Polyline Preview (折线城墙)
    if (tool === 'cw_polyline' && cwPolyPoints.length > 0) {
      const spec = CITY_WALL_SPECS[cityWallMaterial];
      const roomTopos = models.map((m) => m.topology);
      const snappedCursor = cursorWorld
        ? { x: snapToGrid(clampWorld(cursorWorld.x)), z: snapToGrid(clampWorld(cursorWorld.z)) }
        : null;
      const previewPts = snappedCursor ? [...cwPolyPoints, snappedCursor] : cwPolyPoints;

      let totalLen = 0;
      let anyBlocked = false;
      ctx.save();
      for (let i = 0; i < previewPts.length - 1; i++) {
        const a = previewPts[i];
        const b = previewPts[i + 1];
        const segLen = dist2D(a, b);
        const isDraftTail = snappedCursor && i === previewPts.length - 2;
        if (segLen < 0.2) continue;
        totalLen += segLen;
        const hit = checkCityWallCollision(
          { x1: a.x, z1: a.z, x2: b.x, z2: b.z, mat: cityWallMaterial },
          roomTopos,
          walls,
          trees,
        );
        if (hit.blocked) anyBlocked = true;

        const spA = worldToScreen(a);
        const spB = worldToScreen(b);
        ctx.beginPath();
        ctx.moveTo(spA.x, spA.y);
        ctx.lineTo(spB.x, spB.y);
        ctx.lineWidth = Math.max(4, Math.min(20, spec.thickness * ppm));
        ctx.strokeStyle = hit.blocked
          ? 'rgba(192, 57, 43, 0.78)'
          : isDraftTail
            ? 'rgba(138, 31, 45, 0.72)'
            : spec.fill2D;
        if (isDraftTail) ctx.setLineDash([7, 5]);
        else ctx.setLineDash([]);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Draw corner nodes along polyline draft
      for (let i = 0; i < cwPolyPoints.length; i++) {
        const sp = worldToScreen(cwPolyPoints[i]);
        ctx.fillStyle = i === 0 ? '#d4a64a' : '#fff8ec';
        ctx.strokeStyle = '#8a1f2d';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, i === 0 ? 6 : 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      if (totalLen >= 1 && snappedCursor) {
        const estCost = computeCityWallCost(totalLen, cityWallMaterial);
        const spEnd = worldToScreen(snappedCursor);
        const freeSuffix = infiniteCoinsMode ? ' · 测试模式免扣' : '';
        const txt = anyBlocked
          ? `长 ${totalLen.toFixed(1)}m · 存在建筑/树木重叠`
          : `${spec.label} 总长 ${totalLen.toFixed(1)}m · 约 ${estCost}🪙${freeSuffix}（双击/回车完成）`;
        ctx.font = '600 11px system-ui, sans-serif';
        const tw = ctx.measureText(txt).width + 18;
        const bx = Math.max(tw / 2 + 12, Math.min(canvasSize.w - tw / 2 - 12, spEnd.x));
        const by = Math.max(28, spEnd.y - 24);
        ctx.fillStyle = anyBlocked ? '#8a1f2d' : '#2c1d11';
        ctx.beginPath();
        ctx.roundRect(bx - tw / 2, by - 12, tw, 24, 6);
        ctx.fill();
        ctx.fillStyle = '#fff8ec';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, bx, by);
      }
      ctx.restore();
    }

    // 8.7) Active City Gate Placement / Relocate Preview (设城门 / 移动城门)
    if ((tool === 'cw_gate' || movingGateId) && hoverGateCandidate) {
      const cand = hoverGateCandidate;
      const spec = CITY_WALL_SPECS[cand.mat];
      const sp = worldToScreen({ x: cand.x, z: cand.z });
      const gateWpx = Math.max(14, Math.min(64, DEFAULT_GATE_WIDTH * ppm));
      const gateDpx = Math.max(10, Math.min(36, (spec.thickness + 1.8) * ppm));

      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(cand.angle);
      ctx.fillStyle = cand.valid ? 'rgba(60, 110, 88, 0.35)' : 'rgba(192, 57, 43, 0.35)';
      ctx.strokeStyle = cand.valid ? '#2f6343' : '#c0392b';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([5, 3]);
      ctx.fillRect(-gateWpx / 2, -gateDpx / 2, gateWpx, gateDpx);
      ctx.strokeRect(-gateWpx / 2, -gateDpx / 2, gateWpx, gateDpx);
      ctx.setLineDash([]);
      ctx.restore();

      const gateCost = computeCityGateCost(cand.mat);
      const badge = !cand.valid
        ? cand.reason ?? '此处无法开设城门'
        : movingGateId
          ? '点击此处移动城门（免额外造价）'
          : `点击开设城门（${spec.label} · ${gateCost}🪙${infiniteCoinsMode ? ' · 测试模式免扣' : ''}）`;
      ctx.save();
      ctx.font = '600 11px system-ui, sans-serif';
      const bw = ctx.measureText(badge).width + 18;
      const by = Math.max(28, sp.y - gateDpx / 2 - 18);
      ctx.fillStyle = cand.valid ? '#224d3b' : '#8a1f2d';
      ctx.beginPath();
      ctx.roundRect(sp.x - bw / 2, by - 12, bw, 24, 6);
      ctx.fill();
      ctx.fillStyle = '#fff8ec';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge, sp.x, by);
      ctx.restore();
    }

    // 9) Active Polyline Preview (折线画墙)
    if (tool === 'polyline' && polyPoints.length > 0 && hoverSnap) {
      const last = polyPoints[polyPoints.length - 1];
      const spLast = worldToScreen(last);
      const spNext = worldToScreen(hoverSnap.point);
      const segLen = dist2D(last, hoverSnap.point);

      ctx.save();
      ctx.strokeStyle = '#8a1f2d';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(spLast.x, spLast.y);
      ctx.lineTo(spNext.x, spNext.y);
      ctx.stroke();
      ctx.setLineDash([]);

      const spFirst = worldToScreen(polyPoints[0]);
      ctx.fillStyle = '#d4a64a';
      ctx.beginPath();
      ctx.arc(spFirst.x, spFirst.y, 5.5, 0, Math.PI * 2);
      ctx.fill();

      if (segLen >= 0.45) {
        const midX = (spLast.x + spNext.x) / 2;
        const midY = (spLast.y + spNext.y) / 2 - 14;
        const txt = `${segLen.toFixed(1)}m`;
        ctx.font = 'bold 11px system-ui, sans-serif';
        const tw = ctx.measureText(txt).width + 12;
        ctx.fillStyle = '#8a1f2d';
        ctx.beginPath();
        ctx.roundRect(midX - tw / 2, midY - 10, tw, 20, 5);
        ctx.fill();
        ctx.fillStyle = '#fff8ec';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, midX, midY);
      }
      ctx.restore();
    }

    // 10) Magnetic Snap Reticle (Wall & City Wall tools)
    if ((tool === 'box' || tool === 'polyline') && hoverSnap) {
      const sp = worldToScreen(hoverSnap.point);
      const isEndpoint = hoverSnap.kind === 'endpoint';
      const isWallT = hoverSnap.kind === 'wall_t';
      ctx.save();
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, isEndpoint ? 7.5 : isWallT ? 7 : 4.5, 0, Math.PI * 2);
      ctx.fillStyle = isEndpoint
        ? 'rgba(212, 166, 74, 0.35)'
        : isWallT
          ? 'rgba(60, 110, 88, 0.35)'
          : 'rgba(138, 31, 45, 0.25)';
      ctx.fill();
      ctx.strokeStyle = isEndpoint ? '#b98a3c' : isWallT ? '#3c6e58' : '#8a1f2d';
      ctx.lineWidth = 2;
      ctx.stroke();

      if (isEndpoint || isWallT) {
        const tag = isEndpoint ? '端点磁吸' : 'T型切分';
        ctx.font = '600 10px system-ui, sans-serif';
        const tw = ctx.measureText(tag).width + 10;
        ctx.fillStyle = isEndpoint ? '#8a621c' : '#2d5846';
        ctx.beginPath();
        ctx.roundRect(sp.x + 10, sp.y - 18, tw, 18, 4);
        ctx.fill();
        ctx.fillStyle = '#fff8ec';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, sp.x + 15, sp.y - 9);
      }
      ctx.restore();
    }

    if ((tool === 'cw_polyline' || tool === 'cw_rect') && cursorWorld) {
      const snapped = { x: snapToGrid(clampWorld(cursorWorld.x)), z: snapToGrid(clampWorld(cursorWorld.z)) };
      const sp = worldToScreen(snapped);
      ctx.save();
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(212, 166, 74, 0.35)';
      ctx.fill();
      ctx.strokeStyle = '#8a1f2d';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // 11) Greening Tool Cursors & Avenue Preview
    if (cursorWorld && (tool === 'tree_single' || tool === 'tree_brush' || tool === 'tree_erase')) {
      const sp = worldToScreen(cursorWorld);
      const speciesCfg = TREE_SPECIES_CONFIGS[brushConfig.species];

      ctx.save();
      if (tool === 'tree_single') {
        const blocked = isTreeBlockedByStructure(
          cursorWorld,
          walls,
          models.map((m) => m.topology),
          cityWalls,
        );
        const rPx = Math.max(6, speciesCfg.canopyRadius * ppm);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2);
        ctx.fillStyle = blocked ? 'rgba(192, 57, 43, 0.25)' : 'rgba(60, 110, 88, 0.25)';
        ctx.fill();
        ctx.strokeStyle = blocked ? '#c0392b' : speciesCfg.stroke2D;
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        const rPx = Math.max(10, brushConfig.radius * ppm);
        const isErase = tool === 'tree_erase';
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2);
        ctx.fillStyle = isErase ? 'rgba(192, 57, 43, 0.14)' : 'rgba(60, 110, 88, 0.14)';
        ctx.fill();
        ctx.strokeStyle = isErase ? '#c0392b' : '#2f6e49';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    if (tool === 'tree_avenue' && avenueStart && avenueEnd) {
      const sp1 = worldToScreen(avenueStart);
      const sp2 = worldToScreen(avenueEnd);
      const pts = computeAvenuePositions(avenueStart, avenueEnd, brushConfig.avenueSpacing);
      const speciesCfg = TREE_SPECIES_CONFIGS[brushConfig.species];
      const unitCost = computeTreeCost(brushConfig.species);
      const roomTopos = models.map((m) => m.topology);

      ctx.save();
      ctx.strokeStyle = '#3c6e58';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(sp1.x, sp1.y);
      ctx.lineTo(sp2.x, sp2.y);
      ctx.stroke();
      ctx.setLineDash([]);

      let validCount = 0;
      const rPx = Math.max(4.5, Math.min(18, speciesCfg.canopyRadius * ppm));
      for (const pt of pts) {
        const blocked = isTreeBlockedByStructure(pt, walls, roomTopos, cityWalls);
        if (!blocked) validCount++;
        const sp = worldToScreen(pt);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2);
        ctx.fillStyle = blocked ? 'rgba(192,57,43,0.35)' : 'rgba(60,110,88,0.42)';
        ctx.fill();
        ctx.strokeStyle = blocked ? '#c0392b' : speciesCfg.stroke2D;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      const lenM = dist2D(avenueStart, avenueEnd);
      const badge = `行道树 ${validCount} 棵 · 长 ${lenM.toFixed(1)}m · 约 ${validCount * unitCost}🪙${infiniteCoinsMode ? '（免扣）' : ''}`;
      ctx.font = '600 11px system-ui, sans-serif';
      const bw = Math.min(canvasSize.w - 16, ctx.measureText(badge).width + 18);
      const bRect = clampRectToCanvas((sp1.x + sp2.x) / 2 - bw / 2, (sp1.y + sp2.y) / 2 - 32, bw, 24, canvasSize.w, canvasSize.h, 8);
      ctx.fillStyle = '#25452c';
      ctx.beginPath();
      ctx.roundRect(bRect.x, bRect.y, bRect.w, bRect.h, 6);
      ctx.fill();
      ctx.fillStyle = '#fff8ec';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge, bRect.x + bRect.w / 2, bRect.y + bRect.h / 2, bRect.w - 10);
      ctx.restore();
    }

    // 11) Live 2D Terrain Sculpting Preview (堆山 / 压平 / 挖河出水实时预览与深度状态反馈)
    if (activeTerrainKind2D && cursorWorld) {
      const check = validateTerrainStamp2D(activeTerrainKind2D, cursorWorld, terrainBrush.radius, terrainField);
      const sp = worldToScreen(cursorWorld);
      const rPx = Math.max(10, terrainBrush.radius * ppm);
      ctx.save();
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2);
      if (!check.valid) {
        ctx.fillStyle = 'rgba(192, 57, 43, 0.16)';
        ctx.strokeStyle = '#c0392b';
      } else if (activeTerrainKind2D === 'river') {
        ctx.fillStyle = 'rgba(42, 146, 178, 0.34)';
        ctx.strokeStyle = '#1f7a98';
      } else if (activeTerrainKind2D === 'raise') {
        ctx.fillStyle = 'rgba(60, 128, 76, 0.22)';
        ctx.strokeStyle = '#2f6343';
      } else {
        ctx.fillStyle = 'rgba(185, 138, 60, 0.20)';
        ctx.strokeStyle = '#9c7232';
      }
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      if (check.valid && activeTerrainKind2D === 'river') {
        // Inner water body preview + live wave glyphs
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, rPx * 0.78, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(56, 168, 204, 0.32)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(220, 248, 255, 0.9)';
        ctx.lineWidth = 1.4;
        for (const dy of [-rPx * 0.22, 0, rPx * 0.22]) {
          const hw = rPx * 0.36;
          ctx.beginPath();
          ctx.moveTo(sp.x - hw, sp.y + dy);
          ctx.quadraticCurveTo(sp.x - hw * 0.35, sp.y + dy - 3, sp.x, sp.y + dy);
          ctx.quadraticCurveTo(sp.x + hw * 0.35, sp.y + dy + 3, sp.x + hw, sp.y + dy);
          ctx.stroke();
        }
      }

      ctx.font = '600 11px system-ui, sans-serif';
      const bw = Math.min(canvasSize.w - 16, ctx.measureText(check.statusLabel).width + 18);
      const bRect = clampRectToCanvas(sp.x - bw / 2, sp.y - rPx - 30, bw, 24, canvasSize.w, canvasSize.h, 8);
      ctx.fillStyle = !check.valid ? '#8a1f2d' : activeTerrainKind2D === 'river' ? '#1c5a70' : '#25452c';
      ctx.beginPath();
      ctx.roundRect(bRect.x, bRect.y, bRect.w, bRect.h, 6);
      ctx.fill();
      ctx.fillStyle = '#fff8ec';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(check.statusLabel, bRect.x + bRect.w / 2, bRect.y + bRect.h / 2, bRect.w - 10);
      ctx.restore();
    }

    // 12) Live 2D Prop & Stone Bridge Placement Preview (with clear validation & hint)
    if (activePropKind2D && cursorWorld) {
      const check = validatePropPlacement2D(activePropKind2D, cursorWorld, terrainField, models, walls);
      const sp = worldToScreen(cursorWorld);
      const sc = Math.max(0.5, Math.min(2.0, propPresetScales[activePropKind2D] ?? 1));
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(-propPreviewRot);

      if (activePropKind2D === 'bridge') {
        const bwPx = Math.max(14, Math.min(64, 5.4 * sc * ppm));
        const bdPx = Math.max(8, Math.min(34, 2.7 * sc * ppm));
        ctx.fillStyle = check.valid
          ? check.overWater
            ? 'rgba(42, 166, 148, 0.38)'
            : 'rgba(212, 166, 74, 0.34)'
          : 'rgba(192, 57, 43, 0.35)';
        ctx.strokeStyle = check.valid ? (check.overWater ? '#1f7a6c' : '#8a5a18') : '#c0392b';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([5, 3]);
        ctx.fillRect(-bwPx / 2, -bdPx / 2, bwPx, bdPx);
        ctx.strokeRect(-bwPx / 2, -bdPx / 2, bwPx, bdPx);
        ctx.setLineDash([]);
      } else {
        const radPx = Math.max(8, Math.min(28, (PROP_SPECS[activePropKind2D]?.radius ?? 1.2) * sc * ppm));
        ctx.beginPath();
        ctx.arc(0, 0, radPx, 0, Math.PI * 2);
        ctx.fillStyle = check.valid ? 'rgba(60, 110, 88, 0.28)' : 'rgba(192, 57, 43, 0.30)';
        ctx.strokeStyle = check.valid ? '#2f6343' : '#c0392b';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 3]);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();

      ctx.save();
      ctx.font = '600 11px system-ui, sans-serif';
      const bw = Math.min(canvasSize.w - 16, ctx.measureText(check.hint).width + 18);
      const bRect = clampRectToCanvas(sp.x - bw / 2, sp.y - 38, bw, 24, canvasSize.w, canvasSize.h, 8);
      ctx.fillStyle = check.valid ? (check.overWater ? '#1c5a70' : '#2c1d11') : '#8a1f2d';
      ctx.beginPath();
      ctx.roundRect(bRect.x, bRect.y, bRect.w, bRect.h, 6);
      ctx.fill();
      ctx.fillStyle = '#fff8ec';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(check.hint, bRect.x + bRect.w / 2, bRect.y + bRect.h / 2, bRect.w - 10);
      ctx.restore();
    }

    // 13) Active 2D Road Path Drawing Preview (石板路 / 土路)
    if ((tool === 'path_flagstone' || tool === 'path_dirt') && pathDraftPoints.length >= 2) {
      const style: PathStyle = tool === 'path_flagstone' ? 'flagstone' : 'dirt';
      const spec = PATH_SPECS[style];
      const widthPx = Math.max(4, Math.min(24, spec.width * ppm));
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pathDraftPoints.forEach((pt, idx) => {
        const sp = worldToScreen(pt);
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.strokeStyle = style === 'flagstone' ? 'rgba(130, 122, 110, 0.72)' : 'rgba(168, 132, 92, 0.72)';
      ctx.lineWidth = widthPx;
      ctx.setLineDash([8, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      const lenM = computePathLength(pathDraftPoints);
      const estCost = computePathCost(pathDraftPoints, style);
      const lastSp = worldToScreen(pathDraftPoints[pathDraftPoints.length - 1]);
      const pBadge = `${spec.label} ${lenM.toFixed(1)}m · 约 ${estCost}🪙${infiniteCoinsMode ? '（免扣）' : ''}`;
      ctx.font = '600 11px system-ui, sans-serif';
      const bw = Math.min(canvasSize.w - 16, ctx.measureText(pBadge).width + 18);
      const bRect = clampRectToCanvas(lastSp.x - bw / 2, lastSp.y - 34, bw, 24, canvasSize.w, canvasSize.h, 8);
      ctx.fillStyle = '#5c3a21';
      ctx.beginPath();
      ctx.roundRect(bRect.x, bRect.y, bRect.w, bRect.h, 6);
      ctx.fill();
      ctx.fillStyle = '#fff8ec';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pBadge, bRect.x + bRect.w / 2, bRect.y + bRect.h / 2, bRect.w - 10);
      ctx.restore();
    }
  }, [
    activePropKind2D,
    activeTerrainKind2D,
    avenueEnd,
    avenueStart,
    boxCurrent,
    boxStart,
    brushConfig,
    cam,
    canvasSize,
    cityGates,
    cityTowers,
    cityWallMaterial,
    cityWalls,
    cursorWorld,
    cwPolyPoints,
    cwRectCurrent,
    cwRectStart,
    enclosedPolygons,
    hoverCityWallId,
    hoverGateCandidate,
    hoverSnap,
    hoverWallId,
    infiniteCoinsMode,
    material,
    models,
    movingGateId,
    pathDraftPoints,
    paths,
    polyPoints,
    propPresetScales,
    propPreviewRot,
    props,
    selectedEntity,
    selectedGateId,
    selectedRoomId,
    terrainBrush,
    terrainField,
    terrainStamps,
    tool,
    trees,
    walls,
    worldToScreen,
  ]);

  const computeSnapFromWorld = (raw: Point2D) => findMagneticSnap(raw, walls, polyPoints);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // Track touch pointers for pinch-to-zoom & 2-finger pan
    if (e.pointerType === 'touch') {
      activeTouchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchPointersRef.current.size === 2) {
        const pts = Array.from(activeTouchPointersRef.current.values());
        const d = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const rect = e.currentTarget.getBoundingClientRect();
        pinchStartRef.current = {
          dist: Math.max(10, d),
          midX: (pts[0].x + pts[1].x) / 2 - rect.left,
          midY: (pts[0].y + pts[1].y) / 2 - rect.top,
          cam: { ...cam },
        };
        setBoxStart(null);
        setBoxCurrent(null);
        setAvenueStart(null);
        setAvenueEnd(null);
        isBrushingRef.current = false;
        return;
      }
    }

    if (e.button === 2) {
      setPolyPoints([]);
      setCwPolyPoints([]);
      setCwRectStart(null);
      setCwRectCurrent(null);
      setBoxStart(null);
      setBoxCurrent(null);
      setAvenueStart(null);
      setAvenueEnd(null);
      if (movingGateId) onCancelMoveGate();
      return;
    }

    // Middle-click, Space+drag, or dedicated Pan tool
    if (e.button === 1 || spacePressedRef.current || tool === 'pan') {
      e.currentTarget.setPointerCapture(e.pointerId);
      isPanningRef.current = true;
      panOriginRef.current = { sx: e.clientX, sy: e.clientY, cx: cam.cx, cz: cam.cz };
      return;
    }

    const raw = screenToWorld(e.clientX, e.clientY);
    const clampedRaw = { x: clampWorld(raw.x), z: clampWorld(raw.z) };
    setCursorWorld(clampedRaw);

    // Gate move mode takes precedence over normal tool clicks
    if (movingGateId) {
      const cand = projectGateOntoCityWalls(
        clampedRaw,
        cityWalls,
        cityGates,
        Math.max(4, 24 / cam.ppm),
        DEFAULT_GATE_WIDTH,
        movingGateId,
      );
      if (cand) {
        onPlaceOrMoveGate(cand);
      }
      return;
    }

    if (tool === 'select') {
      const hit = pickEntityIn2D(
        clampedRaw,
        cam.ppm,
        {
          models,
          trees,
          cityWalls,
          cityTowers,
          cityGates,
          props,
          paths,
          terrainStamps,
        },
        { isTouch: e.pointerType === 'touch' },
      );
      if (onSelectEntity) {
        onSelectEntity(hit);
      } else if (hit?.kind === 'city_gate') {
        onSelectRoom(null);
        onSelectGate(hit.id);
      } else if (hit?.kind === 'building') {
        onSelectGate(null);
        onSelectRoom(hit.id);
      } else {
        onSelectGate(null);
        onSelectRoom(null);
      }
      return;
    }

    if (tool === 'paint_wall' || tool === 'paint_roof') {
      const hit = pickEntityIn2D(clampedRaw, cam.ppm, {
        models,
        trees: [],
        cityWalls: [],
        cityTowers: [],
        cityGates: [],
        props: [],
        paths: [],
        terrainStamps: [],
      });
      if (hit?.kind === 'building' && onPaintRoom) {
        onPaintRoom(hit.id, tool);
      }
      return;
    }

    if (activeTerrainKind2D && onTerrainStamp) {
      const check = validateTerrainStamp2D(activeTerrainKind2D, clampedRaw, terrainBrush.radius, terrainField);
      if (check.valid) {
        e.currentTarget.setPointerCapture(e.pointerId);
        isTerrainStampingRef.current = true;
        lastBrushPointRef.current = clampedRaw;
        const stamp: TerrainStamp = {
          id: nextTerrainStampId(),
          kind: activeTerrainKind2D,
          x: Math.round(clampedRaw.x * 100) / 100,
          z: Math.round(clampedRaw.z * 100) / 100,
          radius: terrainBrush.radius,
          strength: activeTerrainKind2D === 'river' ? Math.max(0.75, terrainBrush.strength) : terrainBrush.strength,
        };
        onTerrainStamp(stamp, true);
      }
      return;
    }

    if (activePropKind2D && onPlaceProp) {
      const check = validatePropPlacement2D(activePropKind2D, clampedRaw, terrainField, models, walls);
      if (check.valid) {
        onPlaceProp(activePropKind2D, clampedRaw, propPreviewRot);
      }
      return;
    }

    if ((tool === 'path_flagstone' || tool === 'path_dirt') && onCommitPath) {
      e.currentTarget.setPointerCapture(e.pointerId);
      isDrawingPathRef.current = true;
      setPathDraftPoints([clampedRaw]);
      return;
    }

    if (tool === 'prop_erase' && onErasePropOrPath) {
      onErasePropOrPath(clampedRaw);
      return;
    }

    if (tool === 'erase') {
      const hitW = hitTestWall(clampedRaw, walls, Math.max(0.45, 10 / cam.ppm));
      if (hitW) onEraseWall(hitW.id);
      return;
    }

    // City Wall & Gate Tools
    if (tool === 'cw_erase') {
      const hitCw = hitTestCityWall(clampedRaw, cityWalls, Math.max(1.5, 14 / cam.ppm));
      if (hitCw) onEraseCityWall(hitCw.id);
      return;
    }

    if (tool === 'cw_gate') {
      // Clicking an existing gate selects it for rename/open/move/delete
      const hitGate = hitTestCityGate(clampedRaw, cityGates, Math.max(2.5, 16 / cam.ppm));
      if (hitGate) {
        onSelectRoom(null);
        onSelectGate(hitGate.id);
        return;
      }
      const cand = projectGateOntoCityWalls(
        clampedRaw,
        cityWalls,
        cityGates,
        Math.max(4, 24 / cam.ppm),
      );
      if (cand) {
        onPlaceOrMoveGate(cand);
      }
      return;
    }

    if (tool === 'cw_rect') {
      const snapped = { x: snapToGrid(clampedRaw.x), z: snapToGrid(clampedRaw.z) };
      e.currentTarget.setPointerCapture(e.pointerId);
      setCwRectStart(snapped);
      setCwRectCurrent(snapped);
      return;
    }

    if (tool === 'cw_polyline') {
      // Snap to existing city wall endpoints if nearby, else 0.5m grid
      let pt: Point2D = { x: snapToGrid(clampedRaw.x), z: snapToGrid(clampedRaw.z) };
      const snapTol = Math.max(1.0, 12 / cam.ppm);
      for (const cw of cityWalls) {
        for (const ep of [
          { x: cw.x1, z: cw.z1 },
          { x: cw.x2, z: cw.z2 },
        ]) {
          if (dist2D(clampedRaw, ep) <= snapTol) {
            pt = ep;
          }
        }
      }
      if (cwPolyPoints.length >= 3 && dist2D(clampedRaw, cwPolyPoints[0]) <= snapTol) {
        // Snap-close loop cleanly and commit!
        const closedPts = [...cwPolyPoints, cwPolyPoints[0]];
        onCommitCityWallPolyline(closedPts);
        setCwPolyPoints([]);
        return;
      }
      if (cwPolyPoints.length > 0 && dist2D(cwPolyPoints[cwPolyPoints.length - 1], pt) < 0.5) {
        return;
      }
      setCwPolyPoints((prev) => [...prev, pt]);
      return;
    }

    // Greening tools
    if (tool === 'tree_single') {
      onPlantSingleTree(clampedRaw);
      return;
    }

    if (tool === 'tree_brush') {
      e.currentTarget.setPointerCapture(e.pointerId);
      isBrushingRef.current = true;
      lastBrushPointRef.current = clampedRaw;
      onPlantBrushStroke(clampedRaw);
      return;
    }

    if (tool === 'tree_erase') {
      e.currentTarget.setPointerCapture(e.pointerId);
      isBrushingRef.current = true;
      lastBrushPointRef.current = clampedRaw;
      onEraseTrees(clampedRaw, brushConfig.radius);
      return;
    }

    if (tool === 'tree_avenue') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setAvenueStart(clampedRaw);
      setAvenueEnd(clampedRaw);
      return;
    }

    // Wall drawing tools (box / polyline)
    const snap = computeSnapFromWorld(clampedRaw);
    setHoverSnap(snap);

    if (tool === 'box') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setBoxStart(snap.point);
      setBoxCurrent(snap.point);
      return;
    }

    if (tool === 'polyline') {
      if (polyPoints.length === 0) {
        setPolyPoints([snap.point]);
        return;
      }
      const prev = polyPoints[polyPoints.length - 1];
      if (dist2D(prev, snap.point) < 0.45) {
        setPolyPoints([]);
        return;
      }
      const closedLoop = onCommitPolylineSegment(prev, snap.point);
      const hitStart = dist2D(snap.point, polyPoints[0]) < 0.2;
      if (closedLoop || hitStart) {
        setPolyPoints([]);
      } else {
        setPolyPoints((pts) => [...pts, snap.point]);
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // Handle 2-finger pinch zoom & pan on mobile
    if (e.pointerType === 'touch' && activeTouchPointersRef.current.has(e.pointerId)) {
      activeTouchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchPointersRef.current.size === 2 && pinchStartRef.current) {
        const pts = Array.from(activeTouchPointersRef.current.values());
        const curDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const rect = e.currentTarget.getBoundingClientRect();
        const curMidX = (pts[0].x + pts[1].x) / 2 - rect.left;
        const curMidY = (pts[0].y + pts[1].y) / 2 - rect.top;

        const base = pinchStartRef.current;
        const nextPpm = Math.max(MIN_PPM, Math.min(MAX_PPM, base.cam.ppm * (curDist / base.dist)));
        const worldAtMidX = base.cam.cx + (base.midX - canvasSize.w / 2) / base.cam.ppm;
        const worldAtMidZ = base.cam.cz + (base.midY - canvasSize.h / 2) / base.cam.ppm;
        setCam({
          cx: clampWorld(worldAtMidX - (curMidX - canvasSize.w / 2) / nextPpm),
          cz: clampWorld(worldAtMidZ - (curMidY - canvasSize.h / 2) / nextPpm),
          ppm: nextPpm,
        });
        return;
      }
    }

    if (isPanningRef.current && panOriginRef.current) {
      const dx = e.clientX - panOriginRef.current.sx;
      const dy = e.clientY - panOriginRef.current.sy;
      setCam((prev) => ({
        ...prev,
        cx: clampWorld(panOriginRef.current!.cx - dx / prev.ppm),
        cz: clampWorld(panOriginRef.current!.cz - dy / prev.ppm),
      }));
      return;
    }

    const raw = screenToWorld(e.clientX, e.clientY);
    const clampedRaw = { x: clampWorld(raw.x), z: clampWorld(raw.z) };
    setCursorWorld(clampedRaw);

    if (tool === 'erase') {
      const hitW = hitTestWall(clampedRaw, walls, Math.max(0.45, 10 / cam.ppm));
      setHoverWallId(hitW ? hitW.id : null);
      return;
    }

    if (tool === 'cw_erase') {
      const hitCw = hitTestCityWall(clampedRaw, cityWalls, Math.max(1.5, 14 / cam.ppm));
      setHoverCityWallId(hitCw ? hitCw.id : null);
      return;
    }

    if (tool === 'cw_gate' || movingGateId) {
      const cand = projectGateOntoCityWalls(
        clampedRaw,
        cityWalls,
        cityGates,
        Math.max(4, 24 / cam.ppm),
        DEFAULT_GATE_WIDTH,
        movingGateId ?? undefined,
      );
      setHoverGateCandidate(cand);
      return;
    }

    if (tool === 'cw_rect' && cwRectStart) {
      setCwRectCurrent({ x: snapToGrid(clampedRaw.x), z: snapToGrid(clampedRaw.z) });
      return;
    }

    if (tool === 'tree_brush' && isBrushingRef.current) {
      const step = Math.max(1.8, brushConfig.radius * 0.55);
      if (!lastBrushPointRef.current || dist2D(lastBrushPointRef.current, clampedRaw) >= step) {
        lastBrushPointRef.current = clampedRaw;
        onPlantBrushStroke(clampedRaw);
      }
      return;
    }

    if (tool === 'tree_erase' && isBrushingRef.current) {
      const step = Math.max(1.2, brushConfig.radius * 0.45);
      if (!lastBrushPointRef.current || dist2D(lastBrushPointRef.current, clampedRaw) >= step) {
        lastBrushPointRef.current = clampedRaw;
        onEraseTrees(clampedRaw, brushConfig.radius);
      }
      return;
    }

    if (tool === 'tree_avenue' && avenueStart) {
      setAvenueEnd(clampedRaw);
      return;
    }

    if (activeTerrainKind2D && isTerrainStampingRef.current && onTerrainStamp) {
      const step = Math.max(2.0, terrainBrush.radius * 0.42);
      if (!lastBrushPointRef.current || dist2D(lastBrushPointRef.current, clampedRaw) >= step) {
        const check = validateTerrainStamp2D(activeTerrainKind2D, clampedRaw, terrainBrush.radius, terrainField);
        if (check.valid) {
          lastBrushPointRef.current = clampedRaw;
          onTerrainStamp(
            {
              id: nextTerrainStampId(),
              kind: activeTerrainKind2D,
              x: Math.round(clampedRaw.x * 100) / 100,
              z: Math.round(clampedRaw.z * 100) / 100,
              radius: terrainBrush.radius,
              strength: activeTerrainKind2D === 'river' ? Math.max(0.75, terrainBrush.strength) : terrainBrush.strength,
            },
            false,
          );
        }
      }
      return;
    }

    if ((tool === 'path_flagstone' || tool === 'path_dirt') && isDrawingPathRef.current) {
      setPathDraftPoints((prev) => {
        if (prev.length === 0) return [clampedRaw];
        const last = prev[prev.length - 1];
        if (dist2D(last, clampedRaw) < 1.1) return prev;
        return [...prev, clampedRaw];
      });
      return;
    }

    if (tool === 'box' || tool === 'polyline') {
      const snap = computeSnapFromWorld(clampedRaw);
      setHoverSnap(snap);
      if (tool === 'box' && boxStart) {
        setBoxCurrent(snap.point);
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') {
      activeTouchPointersRef.current.delete(e.pointerId);
      if (activeTouchPointersRef.current.size < 2) {
        pinchStartRef.current = null;
      }
    }

    if (isPanningRef.current) {
      isPanningRef.current = false;
      panOriginRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      return;
    }

    if (isTerrainStampingRef.current) {
      isTerrainStampingRef.current = false;
      lastBrushPointRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      return;
    }

    if (isDrawingPathRef.current) {
      isDrawingPathRef.current = false;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const rawPts = pathDraftPoints;
      setPathDraftPoints([]);
      if (rawPts.length >= 2 && onCommitPath && (tool === 'path_flagstone' || tool === 'path_dirt')) {
        const simplified = simplifyPathPoints(rawPts, 1.2);
        if (simplified.length >= 2) {
          onCommitPath(simplified, tool === 'path_flagstone' ? 'flagstone' : 'dirt');
        }
      }
      return;
    }

    if (isBrushingRef.current) {
      isBrushingRef.current = false;
      lastBrushPointRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      return;
    }

    if (tool === 'cw_rect' && cwRectStart && cwRectCurrent) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const s = cwRectStart;
      const end = cwRectCurrent;
      setCwRectStart(null);
      setCwRectCurrent(null);
      if (Math.abs(end.x - s.x) >= 6 && Math.abs(end.z - s.z) >= 6) {
        onCommitCityWallRect(s, end);
      }
      return;
    }

    if (tool === 'tree_avenue' && avenueStart && avenueEnd) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const s = avenueStart;
      const end = avenueEnd;
      setAvenueStart(null);
      setAvenueEnd(null);
      onPlantAvenue(s, end);
      return;
    }

    if (tool === 'box' && boxStart && boxCurrent) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const start = boxStart;
      const end = boxCurrent;
      setBoxStart(null);
      setBoxCurrent(null);
      const constrained = constrainBoxFootprint(start, end);
      if (constrained.valid) {
        onCommitBox(constrained.p1, constrained.p2);
      }
    }
  };

  const handleDoubleClick = () => {
    if (tool === 'cw_polyline' && cwPolyPoints.length >= 2) {
      finishCityWallPolyline();
    }
  };

  const tier = getGridTier(cam.ppm);
  const scaleBar = getScaleBarSpec(cam.ppm);
  const displayCoord = cursorWorld ?? { x: cam.cx, z: cam.cz };

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full select-none overflow-hidden bg-[#f3e9d2]"
      onContextMenu={(e) => {
        e.preventDefault();
        setPolyPoints([]);
        setCwPolyPoints([]);
        setCwRectStart(null);
        setCwRectCurrent(null);
        setAvenueStart(null);
        setAvenueEnd(null);
        if (movingGateId) onCancelMoveGate();
      }}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        onPointerLeave={() => {
          setHoverSnap(null);
          setHoverWallId(null);
          setHoverCityWallId(null);
          setHoverGateCandidate(null);
          setCursorWorld(null);
        }}
        className="block h-full w-full touch-none"
        style={{
          cursor:
            tool === 'pan'
              ? 'grab'
              : tool === 'select'
                ? 'pointer'
                : tool === 'erase' || tool === 'cw_erase' || tool === 'tree_erase'
                  ? 'not-allowed'
                  : 'crosshair',
        }}
      />

      {/* Top-left compact blueprint hint (safe-area aware, clear of Global Bar, Tool Layer & 2D Controls) */}
      <div
        data-panel-id="blueprint_2d_hint"
        style={{
          marginTop: 'var(--safe-top)',
          marginLeft: 'var(--safe-left)',
        }}
        className={`pointer-events-none absolute left-2 z-[20] max-w-[min(calc(100vw-16px-var(--safe-left)-var(--safe-right)),340px)] items-center gap-1.5 rounded-lg border border-[#b98a3c]/60 bg-[#fff8ec]/92 px-2.5 py-1 text-[11px] font-medium text-[#6f5841] shadow-sm transition-[left,top] duration-200 sm:flex sm:top-[68px] ${
          inspectorOpen ? 'hidden' : 'flex'
        } ${
          toolRailCollapsed
            ? 'top-[112px] sm:left-[114px]'
            : 'top-[172px] sm:left-[84px]'
        }`}
      >
        <span className="shrink-0 font-serif-cn font-bold text-[#8a1f2d]">2D蓝图</span>
        <span className="truncate tabular-nums">
          {movingGateId && '点击任意城墙段重新安放该城门（Esc 取消）'}
          {!movingGateId && tool === 'box' && '拖拽拉框建屋 · 方向键/WASD平移 · 滚轮缩放'}
          {!movingGateId &&
            tool === 'polyline' &&
            (polyPoints.length > 0 ? '继续点选闭合，右键结束' : '依次点选画墙，自动 T 型切分')}
          {!movingGateId && tool === 'select' && '点选任意房屋/树木/城墙/山水/石桥/道路微调，点空白取消'}
          {!movingGateId && tool === 'erase' && '点击房屋墙段拆除'}
          {!movingGateId && tool === 'pan' && '拖拽或方向键/WASD 平移县域地图'}
          {!movingGateId && tool === 'terrain_raise' && `点击或拖拽堆山造峰（半径 ${terrainBrush.radius}m）`}
          {!movingGateId && tool === 'terrain_flatten' && `点击或拖拽压平整地（半径 ${terrainBrush.radius}m）`}
          {!movingGateId && tool === 'terrain_river' && `点击或拖拽挖河引水（半径 ${terrainBrush.radius}m · 落笔即出水）`}
          {!movingGateId && activePropKind2D && `点击空地/河道安放「${PROP_SPECS[activePropKind2D].label}」（支持跨水架桥）`}
          {!movingGateId && (tool === 'path_flagstone' || tool === 'path_dirt') && '按住拖拽铺设道路'}
          {!movingGateId && tool === 'prop_erase' && '点击道路或路饰拆除（退 70%）'}
          {!movingGateId && (tool === 'paint_wall' || tool === 'paint_roof') && '点击已有房屋为其粉刷上色'}
          {!movingGateId &&
            tool === 'cw_polyline' &&
            (cwPolyPoints.length > 0
              ? '继续定点修城墙 · 双击/回车完成 · Esc 取消'
              : '点击定点折线修建城墙（自动生成角楼/敌台）')}
          {!movingGateId && tool === 'cw_rect' && '拖拽矩形一键围城（生成四面城墙与四角楼）'}
          {!movingGateId && tool === 'cw_gate' && '点击城墙段开设城门，或点已有城门改名/开闭'}
          {!movingGateId && tool === 'cw_erase' && '点击城墙段拆除（按 65% 退费）'}
          {!movingGateId &&
            tool === 'tree_single' &&
            `点选空地单棵种植「${TREE_SPECIES_CONFIGS[brushConfig.species].label}」`}
          {!movingGateId &&
            tool === 'tree_brush' &&
            `拖拽笔刷成片种植（半径 ${brushConfig.radius}m · 密度 ${brushConfig.density}）`}
          {!movingGateId &&
            tool === 'tree_avenue' &&
            `拖拽直线成排种植行道树（间距 ${brushConfig.avenueSpacing}m）`}
          {!movingGateId &&
            tool === 'tree_erase' &&
            `点击或拖拽铲除半径 ${brushConfig.radius}m 内树木（退 70%）`}
        </span>
      </div>

      {/* Top-right Zoom / Center / Overview + Active Polyline Finish Controls (positioned below Global Top Bar so never overlapped!) */}
      {!hideControls && (
      <div
        ref={controlsBarRef}
        data-panel-id="blueprint_2d_controls"
        data-dragging={controlsDrag.isDragging ? 'true' : 'false'}
        onPointerDownCapture={controlsDrag.bringToFront}
        style={{
          zIndex: controlsDrag.zIndex,
          marginTop: 'var(--safe-top)',
          marginRight: 'var(--safe-right)',
          transform: `translate3d(${controlsDrag.offset.x}px, ${controlsDrag.offset.y}px, 0)`,
        }}
        className={`xuan-glass absolute right-2 flex max-w-[calc(100vw-16px-var(--safe-left)-var(--safe-right))] items-center gap-1 rounded-xl p-1 transition-[top] duration-200 sm:right-3 sm:top-[68px] ${
          toolRailCollapsed ? 'top-[62px]' : 'top-[122px]'
        }`}
      >
        <PanelEdgeHotzones dragHandleProps={controlsDrag.dragHandleProps} roundedClass="rounded-xl" />
        <DragGripHandle dragHandleProps={controlsDrag.dragHandleProps} className="relative z-10 h-7 w-4" />
        {movingGateId && (
          <button
            type="button"
            onClick={onCancelMoveGate}
            className="seal-btn relative z-10 min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-bold"
          >
            取消移动
          </button>
        )}
        {tool === 'polyline' && polyPoints.length > 0 && (
          <button
            type="button"
            onClick={() => setPolyPoints([])}
            className="seal-btn relative z-10 min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-bold"
          >
            结束折线
          </button>
        )}
        {tool === 'cw_polyline' && cwPolyPoints.length > 0 && (
          <>
            {cwPolyPoints.length >= 2 && (
              <button
                type="button"
                onClick={finishCityWallPolyline}
                className="relative z-10 min-h-[34px] rounded-lg border border-[#3c6e58] bg-[#224d3b] px-2.5 py-1 text-xs font-bold text-[#fff8ec] shadow-sm"
              >
                完成城墙
              </button>
            )}
            <button
              type="button"
              onClick={() => setCwPolyPoints([])}
              className="seal-btn relative z-10 min-h-[34px] rounded-lg px-2 py-1 text-xs font-bold"
            >
              取消
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => handleZoomStep(1.4)}
          title="放大视图"
          className="relative z-10 flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-[#b98a3c]/40 bg-[#fff8ec]/85 text-[#2c1d11] hover:bg-[#f7ebd1]"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => handleZoomStep(1 / 1.4)}
          title="缩小视图"
          className="relative z-10 flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-[#b98a3c]/40 bg-[#fff8ec]/85 text-[#2c1d11] hover:bg-[#f7ebd1]"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleCenterCounty}
          title="回到县城中心 (0, 0)"
          className="relative z-10 flex h-[34px] items-center gap-1 rounded-lg border border-[#b98a3c]/40 bg-[#fff8ec]/85 px-2 text-[11px] font-bold text-[#8a1f2d] hover:bg-[#f7ebd1]"
        >
          <Compass className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">回中心</span>
        </button>
        <button
          type="button"
          onClick={handleFitFullFoundation}
          title="全览 5000×5000m 地基边界"
          className="relative z-10 flex h-[34px] items-center gap-1 rounded-lg border border-[#b98a3c]/40 bg-[#fff8ec]/85 px-2 text-[11px] font-semibold text-[#6f5841] hover:bg-[#f7ebd1]"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">5km全览</span>
        </button>
      </div>
      )}

      {/* Live Coordinates, LOD Grid Tier & Dynamic Scale Bar (always clear of bottom_dock & inspector on 390x844 and desktop) */}
      <div
        data-panel-id="blueprint_2d_scale_bar"
        data-compact-inspector={compactInspectorOpen ? 'true' : 'false'}
        style={{
          left: 'calc(8px + var(--safe-left))',
          marginTop: inspectorOpen ? 'var(--safe-top)' : undefined,
        }}
        className={`pointer-events-none absolute z-[24] flex max-w-[calc(100vw-16px-var(--safe-left)-var(--safe-right))] flex-wrap items-center gap-2 rounded-lg border border-[#b98a3c]/65 bg-[#fff8ec]/94 px-2 py-1 text-[10px] text-[#2c1d11] shadow-sm transition-[top,bottom] duration-200 sm:gap-2.5 sm:px-2.5 sm:py-1.5 sm:text-[11px] ${
          inspectorOpen
            ? `${
                toolRailCollapsed ? 'top-[112px]' : 'top-[172px]'
              } sm:top-auto ${
                dockCollapsed
                  ? 'sm:bottom-[calc(54px+var(--safe-bottom))] lg:bottom-[calc(10px+var(--safe-bottom))]'
                  : 'sm:bottom-[calc(154px+var(--safe-bottom))] lg:bottom-[calc(10px+var(--safe-bottom))]'
              }`
            : dockCollapsed
              ? 'bottom-[calc(54px+var(--safe-bottom))] lg:bottom-[calc(10px+var(--safe-bottom))]'
              : 'bottom-[calc(156px+var(--safe-bottom))] lg:bottom-[calc(10px+var(--safe-bottom))]'
        }`}
      >
        <div className="flex items-center gap-1.5">
          <div className="flex flex-col items-center">
            <span className="tabular-nums text-[10px] font-bold leading-none text-[#8a1f2d]">
              {scaleBar.text}
            </span>
            <div
              className="mt-0.5 h-1.5 border-x-2 border-b-2 border-[#8a1f2d]"
              style={{ width: `${Math.round(Math.min(scaleBar.px, 76))}px` }}
            />
          </div>
        </div>
        <div className="h-3.5 w-px bg-[#b98a3c]/40" />
        <span className="tabular-nums font-semibold text-[#6f5841]">
          {tier.label}
        </span>
        <div className="h-3.5 w-px bg-[#b98a3c]/40" />
        <span className="tabular-nums text-[#6f5841]">
          ({displayCoord.x >= 0 ? '+' : ''}
          {displayCoord.x.toFixed(0)}m, {displayCoord.z >= 0 ? '+' : ''}
          {displayCoord.z.toFixed(0)}m)
          <span className="hidden sm:inline"> · 5000×5000m</span>
        </span>
      </div>
    </div>
  );
}
