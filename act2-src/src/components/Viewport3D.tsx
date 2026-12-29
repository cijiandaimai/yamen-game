import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Check, Sparkles, X } from 'lucide-react';
import type {
  CityGate,
  CityTowerNode,
  CityWallSegment,
  DecorProp,
  DecorPropKind,
  PathStyle,
  Point2D,
  RenderBuildingModel,
  RoadPath,
  SeasonPreset,
  SelectedEntity,
  TerrainStamp,
  TimeOfDayPreset,
  TreeItem,
  WallSegment,
} from '../types/act2';
import type { GateSnapCandidate } from '../engine/Act2CityWalls';
import {
  Act2Step3Engine,
  type LongPressFeedbackState,
  type Step3ToolState,
} from '../engine/Act2Step3';
import { applyQualityGlassClass, type QualityTier } from '../utils/qualityPreset';
import { attachKeyboardPanLoop } from '../utils/keyboardPan';
import {
  createWebglWatchdog,
  getWebglFallbackNotice,
  WEBGL_FIRST_FRAME_TIMEOUT_MS,
  type WebglFallbackReason,
} from '../utils/webglWatchdog';

export interface Viewport3DHandle {
  resetCamera: () => void;
  setOverviewCamera: () => void;
  focusPoint: (x: number, z: number) => void;
  focusCameraPose: (
    pos: { x: number; y: number; z: number },
    target: { x: number; y: number; z: number },
  ) => void;
  panCameraByLocalAxes: (right: number, forward: number, dtSec: number) => void;
  commitActivePolyline: () => void;
  cancelActiveDraft: () => void;
  getSelectedScreenRect: () => { left: number; top: number; right: number; bottom: number } | null;
  isSoftwareWebGLMode: () => boolean;
}

interface Viewport3DProps {
  models: RenderBuildingModel[];
  walls: WallSegment[];
  trees: TreeItem[];
  cityWalls: CityWallSegment[];
  cityTowers: CityTowerNode[];
  cityGates: CityGate[];
  paths: RoadPath[];
  props: DecorProp[];
  terrainStamps: TerrainStamp[];
  selectedRoomId: string | null;
  selectedGateId: string | null;
  selectedEntity: SelectedEntity | null;
  timeOfDay: TimeOfDayPreset;
  season: SeasonPreset;
  dioramaVignette: boolean;
  qualityTier: QualityTier;
  toolState: Step3ToolState;
  onSelectRoom: (roomId: string | null) => void;
  onSelectGate: (gateId: string | null) => void;
  onSelectEntity: (entity: SelectedEntity | null) => void;
  onDragNudgeEntity: (entity: SelectedEntity, dx: number, dz: number, phase: 'start' | 'move' | 'end') => void;
  onCommitBox: (p1: Point2D, p2: Point2D) => void;
  onCommitPolylineSegment: (p1: Point2D, p2: Point2D) => void;
  onMoveRoom: (roomId: string, dx: number, dz: number) => void;
  onPaintRoom: (roomId: string, target: 'wall' | 'roof') => void;
  onEraseRoom: (roomId: string) => void;
  onEraseWall: (wallId: string) => void;
  onCommitPath: (points: Point2D[], style: PathStyle) => void;
  onPlaceProp: (kind: DecorPropKind, pos: Point2D, rot: number) => void;
  onErasePropOrPath: (pos: Point2D, propId?: string, pathId?: string) => void;
  onTerrainStamp: (stamp: TerrainStamp, pushUndo: boolean) => void;
  onPlantSingleTree: (p: Point2D) => void;
  onPlantBrushStroke: (center: Point2D) => void;
  onPlantAvenue: (start: Point2D, end: Point2D) => void;
  onEraseTrees: (center: Point2D, radius: number) => void;
  onCommitCityWallPolyline: (pts: Point2D[]) => void;
  onCommitCityWallRect: (p1: Point2D, p2: Point2D) => void;
  onEraseCityWall: (wallId: string) => void;
  onPlaceOrMoveGate: (cand: GateSnapCandidate) => void;
  onLoadDemoCourtyard: () => void;
  onCameraGesture?: (info: {
    zoomDelta: number;
    rotateDelta: number;
    panDelta?: number;
    source?: 'anchor_orbit' | 'two_finger_pan' | 'pinch_zoom' | 'pinch_pan' | 'orbit_controls';
  }) => void;
  onCameraViewportChange?: () => void;
  onSoftwareWebGLDetected?: (isSoftwareGl: boolean) => void;
  onAutoFallbackTo2D?: (reason: WebglFallbackReason, notice: string) => void;
  enableKeyboardPan?: boolean;
}

export const Viewport3D = forwardRef<Viewport3DHandle, Viewport3DProps>(function Viewport3D(
  {
    models,
    walls,
    trees,
    cityWalls,
    cityTowers,
    cityGates,
    paths,
    props,
    terrainStamps,
    selectedRoomId,
    selectedGateId,
    selectedEntity,
    timeOfDay,
    season,
    dioramaVignette,
    qualityTier,
    toolState,
    onSelectRoom,
    onSelectGate,
    onSelectEntity,
    onDragNudgeEntity,
    onCommitBox,
    onCommitPolylineSegment,
    onMoveRoom,
    onPaintRoom,
    onEraseRoom,
    onEraseWall,
    onCommitPath,
    onPlaceProp,
    onErasePropOrPath,
    onTerrainStamp,
    onPlantSingleTree,
    onPlantBrushStroke,
    onPlantAvenue,
    onEraseTrees,
    onCommitCityWallPolyline,
    onCommitCityWallRect,
    onEraseCityWall,
    onPlaceOrMoveGate,
    onLoadDemoCourtyard,
    onCameraGesture,
    onCameraViewportChange,
    onSoftwareWebGLDetected,
    onAutoFallbackTo2D,
    enableKeyboardPan = true,
  },
  ref,
) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Act2Step3Engine | null>(null);
  const qualityTierRef = useRef<QualityTier>(qualityTier);
  qualityTierRef.current = qualityTier;
  const [webglError, setWebglError] = useState<string | null>(null);
  const [draftState, setDraftState] = useState<{
    active: boolean;
    kind: 'polyline' | 'cw_polyline' | null;
    count: number;
  }>({ active: false, kind: null, count: 0 });
  const [longPressFeedback, setLongPressFeedback] = useState<LongPressFeedbackState | null>(null);

  // Latest callbacks stored in ref so WebGL engine mounts ONCE and never resets camera
  const cbRef = useRef({
    onSelectRoom,
    onSelectGate,
    onSelectEntity,
    onDragNudgeEntity,
    onCommitBox,
    onCommitPolylineSegment,
    onMoveRoom,
    onPaintRoom,
    onEraseRoom,
    onEraseWall,
    onCommitPath,
    onPlaceProp,
    onErasePropOrPath,
    onTerrainStamp,
    onPlantSingleTree,
    onPlantBrushStroke,
    onPlantAvenue,
    onEraseTrees,
    onCommitCityWallPolyline,
    onCommitCityWallRect,
    onEraseCityWall,
    onPlaceOrMoveGate,
    onCameraGesture,
    onCameraViewportChange,
    onSoftwareWebGLDetected,
    onAutoFallbackTo2D,
  });
  cbRef.current = {
    onSelectRoom,
    onSelectGate,
    onSelectEntity,
    onDragNudgeEntity,
    onCommitBox,
    onCommitPolylineSegment,
    onMoveRoom,
    onPaintRoom,
    onEraseRoom,
    onEraseWall,
    onCommitPath,
    onPlaceProp,
    onErasePropOrPath,
    onTerrainStamp,
    onPlantSingleTree,
    onPlantBrushStroke,
    onPlantAvenue,
    onEraseTrees,
    onCommitCityWallPolyline,
    onCommitCityWallRect,
    onEraseCityWall,
    onPlaceOrMoveGate,
    onCameraGesture,
    onCameraViewportChange,
    onSoftwareWebGLDetected,
    onAutoFallbackTo2D,
  };

  useImperativeHandle(
    ref,
    () => ({
      resetCamera: () => engineRef.current?.resetCamera(),
      setOverviewCamera: () => engineRef.current?.setOverviewCamera(),
      focusPoint: (x, z) => engineRef.current?.focusPoint(x, z),
      focusCameraPose: (pos, target) => engineRef.current?.focusCameraPose(pos, target),
      panCameraByLocalAxes: (right, forward, dtSec) =>
        engineRef.current?.panCameraByLocalAxes(right, forward, dtSec),
      commitActivePolyline: () => engineRef.current?.commitActivePolyline(),
      cancelActiveDraft: () => engineRef.current?.cancelActiveDraft(),
      getSelectedScreenRect: () => engineRef.current?.getSelectedScreenRect() ?? null,
      isSoftwareWebGLMode: () => engineRef.current?.isSoftwareWebGLMode() ?? false,
    }),
    [],
  );

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    let unmounted = false;
    const watchdog = createWebglWatchdog({
      timeoutMs: WEBGL_FIRST_FRAME_TIMEOUT_MS,
      onFallback: (reason) => {
        if (unmounted) return;
        applyQualityGlassClass('low', true);
        if (engineRef.current) {
          engineRef.current.dispose();
          engineRef.current = null;
        }
        const notice = getWebglFallbackNotice(reason);
        setWebglError(notice);
        cbRef.current.onAutoFallbackTo2D?.(reason, notice);
      },
    });

    try {
      const engine = new Act2Step3Engine(el, {
        onSelectRoom: (id) => cbRef.current.onSelectRoom(id),
        onSelectGate: (id) => cbRef.current.onSelectGate(id),
        onSelectEntity: (entity) => cbRef.current.onSelectEntity(entity),
        onDragNudgeEntity: (entity, dx, dz, phase) =>
          cbRef.current.onDragNudgeEntity(entity, dx, dz, phase),
        onCommitBox: (p1, p2) => cbRef.current.onCommitBox(p1, p2),
        onCommitPolylineSegment: (p1, p2) => cbRef.current.onCommitPolylineSegment(p1, p2),
        onMoveRoom: (id, dx, dz) => cbRef.current.onMoveRoom(id, dx, dz),
        onPaintRoom: (id, target) => cbRef.current.onPaintRoom(id, target),
        onEraseRoom: (id) => cbRef.current.onEraseRoom(id),
        onEraseWall: (id) => cbRef.current.onEraseWall(id),
        onCommitPath: (pts, style) => cbRef.current.onCommitPath(pts, style),
        onPlaceProp: (kind, pos, rot) => cbRef.current.onPlaceProp(kind, pos, rot),
        onErasePropOrPath: (pos, propId, pathId) =>
          cbRef.current.onErasePropOrPath(pos, propId, pathId),
        onTerrainStamp: (stamp, pushUndo) => cbRef.current.onTerrainStamp(stamp, pushUndo),
        onPlantSingleTree: (p) => cbRef.current.onPlantSingleTree(p),
        onPlantBrushStroke: (c) => cbRef.current.onPlantBrushStroke(c),
        onPlantAvenue: (a, b) => cbRef.current.onPlantAvenue(a, b),
        onEraseTrees: (c, r) => cbRef.current.onEraseTrees(c, r),
        onCommitCityWallPolyline: (pts) => cbRef.current.onCommitCityWallPolyline(pts),
        onCommitCityWallRect: (p1, p2) => cbRef.current.onCommitCityWallRect(p1, p2),
        onEraseCityWall: (id) => cbRef.current.onEraseCityWall(id),
        onPlaceOrMoveGate: (cand) => cbRef.current.onPlaceOrMoveGate(cand),
        onDraftChange: (info) => setDraftState(info),
        onLongPressFeedback: (info) => setLongPressFeedback(info),
        onCameraGesture: (info) => cbRef.current.onCameraGesture?.(info),
        onCameraViewportChange: () => cbRef.current.onCameraViewportChange?.(),
        onFirstFrameRendered: () => watchdog.markFirstFrameRendered(),
        onWebglContextLost: () => watchdog.reportContextLost(),
        onWebglContextRestored: () => watchdog.reportContextRestored(),
      }, qualityTierRef.current);
      engineRef.current = engine;
      const isSw = engine.isSoftwareWebGLMode();
      applyQualityGlassClass(qualityTierRef.current, isSw);
      cbRef.current.onSoftwareWebGLDetected?.(isSw);
      setWebglError(null);
      return () => {
        unmounted = true;
        watchdog.dispose();
        if (typeof document !== 'undefined') {
          document.documentElement.classList.remove('low-fx-glass', 'mid-fx-glass');
        }
        engine.dispose();
        engineRef.current = null;
      };
    } catch (err) {
      watchdog.reportInitFailure(err instanceof Error ? err.message : String(err));
      return () => {
        unmounted = true;
        watchdog.dispose();
      };
    }
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setQualityTier(qualityTier);
    applyQualityGlassClass(qualityTier, engine.isSoftwareWebGLMode());
  }, [qualityTier]);

  useEffect(() => {
    engineRef.current?.setToolState(toolState);
  }, [toolState]);

  useEffect(() => {
    engineRef.current?.applyAtmosphere(timeOfDay, season);
  }, [timeOfDay, season]);

  useEffect(() => {
    engineRef.current?.syncTerrain(terrainStamps);
  }, [terrainStamps]);

  useEffect(() => {
    engineRef.current?.syncScene(models, walls, selectedRoomId);
  }, [models, walls, selectedRoomId]);

  useEffect(() => {
    engineRef.current?.syncPathsAndProps(paths, props);
  }, [paths, props]);

  useEffect(() => {
    engineRef.current?.syncTrees(trees);
  }, [trees]);

  useEffect(() => {
    engineRef.current?.syncCityWalls(
      cityWalls,
      cityTowers,
      cityGates,
      selectedGateId,
      selectedEntity?.kind === 'city_wall' ? selectedEntity.id : null,
      selectedEntity?.kind === 'city_tower' ? selectedEntity.id : null,
    );
  }, [cityWalls, cityTowers, cityGates, selectedGateId, selectedEntity]);

  useEffect(() => {
    engineRef.current?.setSelectedEntity(selectedEntity);
  }, [selectedEntity]);

  useEffect(() => {
    engineRef.current?.setSelectedRoom(selectedRoomId);
  }, [selectedRoomId]);

  // Arrow keys + WASD smooth continuous camera panning in 3D
  useEffect(() => {
    if (!enableKeyboardPan) return;
    return attachKeyboardPanLoop({
      isEnabled: () => enableKeyboardPan && !webglError,
      onPanStep: (right, forward, dtSec) => {
        engineRef.current?.panCameraByLocalAxes(right, forward, dtSec);
        cbRef.current.onCameraViewportChange?.();
      },
    });
  }, [enableKeyboardPan, webglError]);

  // Keyboard shortcuts for finishing/canceling active 3D polyline draft
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && draftState.active && draftState.kind === 'cw_polyline') {
        engineRef.current?.commitActivePolyline();
      } else if (e.key === 'Escape' && draftState.active) {
        engineRef.current?.cancelActiveDraft();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [draftState]);

  const isEmpty =
    models.length === 0 &&
    walls.length === 0 &&
    trees.length === 0 &&
    cityWalls.length === 0 &&
    paths.length === 0 &&
    props.length === 0;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#f3e9d2]">
      {/* Dedicated isolated WebGL canvas host */}
      <div ref={hostRef} className="absolute inset-0 h-full w-full" />

      {/* Subtle miniature diorama depth vignette */}
      {dioramaVignette && !webglError && (
        <div className="diorama-vignette pointer-events-none absolute inset-0" />
      )}

      {/* High-contrast circular long-press progress ring (0->100% radial sweep, cancels on release, triggers at full circle) */}
      {longPressFeedback && !webglError && (() => {
        const clampedProgress = Math.max(0, Math.min(1, longPressFeedback.progress));
        const pct = Math.round(clampedProgress * 100);
        const radius = 34;
        const circumference = 2 * Math.PI * radius;
        const containerW = hostRef.current?.clientWidth ?? 1024;
        const containerH = hostRef.current?.clientHeight ?? 768;
        const clampedX = Math.max(56, Math.min(Math.max(56, containerW - 56), longPressFeedback.x));
        const clampedY = Math.max(82, Math.min(Math.max(82, containerH - 56), longPressFeedback.y));
        return (
          <div
            aria-hidden="true"
            data-long-press-ring="true"
            data-progress={pct}
            data-triggered={longPressFeedback.triggered ? 'true' : 'false'}
            className="pointer-events-none absolute z-[75]"
            style={{
              left: `${clampedX}px`,
              top: `${clampedY}px`,
              transform: 'translate(-50%, -50%)',
            }}
          >
            <div className="relative flex flex-col items-center">
              {/* Pill label floats ABOVE the ring so fingertip never obscures either ring or label */}
              <span
                className={`mb-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-bold shadow-[0_4px_14px_rgba(28,19,12,0.42)] ${
                  longPressFeedback.triggered
                    ? 'border-[#6ee7b7] bg-[#1e5c42] text-[#fff8ec]'
                    : 'border-[#f5c451] bg-[#2c1d11]/92 text-[#fff8ec]'
                }`}
              >
                {longPressFeedback.triggered
                  ? `已满圈抬升「${longPressFeedback.label}」· 拖动移屋`
                  : `按住移屋 ${pct}% · ${longPressFeedback.label}`}
              </span>
              <svg
                width="86"
                height="86"
                viewBox="0 0 86 86"
                className="drop-shadow-[0_4px_14px_rgba(20,12,6,0.52)]"
              >
                {/* Dark high-contrast circular track */}
                <circle
                  cx="43"
                  cy="43"
                  r={radius}
                  fill="rgba(28, 19, 12, 0.32)"
                  stroke="rgba(28, 19, 12, 0.78)"
                  strokeWidth="8"
                />
                {/* Subtle inner guide rim */}
                <circle
                  cx="43"
                  cy="43"
                  r={radius}
                  fill="none"
                  stroke="rgba(255, 248, 236, 0.28)"
                  strokeWidth="6"
                />
                {/* Sweeping progress arc (fills 0% -> 100%) */}
                <circle
                  cx="43"
                  cy="43"
                  r={radius}
                  fill="none"
                  stroke={longPressFeedback.triggered ? '#36b37e' : '#f5be3b'}
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference * (1 - clampedProgress)}
                  transform="rotate(-90 43 43)"
                />
                {/* Center anchor dot */}
                <circle
                  cx="43"
                  cy="43"
                  r={longPressFeedback.triggered ? 7 : 5}
                  fill={longPressFeedback.triggered ? '#36b37e' : '#fff4d4'}
                  stroke={longPressFeedback.triggered ? '#164631' : '#8a1f2d'}
                  strokeWidth="2.5"
                />
              </svg>
            </div>
          </div>
        );
      })()}

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#f3e9d2]/95 p-6 text-center">
          <div className="xuan-card max-w-sm rounded-2xl p-5">
            <h3 className="font-serif-cn text-base font-bold text-[#8a1f2d]">3D 沙盘降级提示</h3>
            <p className="mt-2 text-sm text-[#6f5841]">{webglError}</p>
          </div>
        </div>
      )}

      {/* Touch-friendly active polyline finish/cancel bar */}
      {draftState.active && (
        <div className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center px-4">
          <div className="xuan-card pointer-events-auto flex items-center gap-2 rounded-2xl px-3.5 py-2 text-xs font-bold text-[#2c1d11]">
            <span className="tabular-nums text-[#6f5841]">
              {draftState.kind === 'cw_polyline'
                ? `城墙已定 ${draftState.count} 点`
                : `屋墙已定 ${draftState.count} 点（闭合自动起屋顶）`}
            </span>
            {draftState.kind === 'cw_polyline' && draftState.count >= 2 && (
              <button
                type="button"
                data-tutorial-target="btn-commit-citywall"
                onClick={() => engineRef.current?.commitActivePolyline()}
                className="seal-btn flex min-h-[36px] items-center gap-1 rounded-xl px-3 text-xs font-bold"
              >
                <Check className="h-3.5 w-3.5" />
                完成城墙
              </button>
            )}
            <button
              type="button"
              onClick={() => engineRef.current?.cancelActiveDraft()}
              className="flex min-h-[36px] items-center gap-1 rounded-xl border border-[#b98a3c]/60 bg-[#f7ebd1] px-2.5 text-xs font-bold text-[#6f5841]"
            >
              <X className="h-3.5 w-3.5" />
              取消
            </button>
          </div>
        </div>
      )}

      {/* Calm Empty-State Invitation (positioned clear of the bottom dock) */}
      {isEmpty && !webglError && (
        <div className="pointer-events-none absolute inset-x-0 top-20 z-10 flex justify-center px-4">
          <div className="xuan-card pointer-events-auto flex max-w-sm flex-col items-center gap-2 rounded-2xl px-5 py-3.5 text-center">
            <p className="font-serif-cn text-sm font-bold text-[#2c1d11]">
              单指在草地上直接拖拉，随手捏一座古风小城
            </p>
            <p className="text-xs text-[#6f5841]">
              一指按住+另一指滑动转视角 · 双指捏合缩放 · 亦可一键铺开示范古镇
            </p>
            <button
              type="button"
              onClick={onLoadDemoCourtyard}
              className="seal-btn mt-0.5 flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 py-1.5 font-serif-cn text-xs font-bold tracking-wider"
            >
              <Sparkles className="h-3.5 w-3.5" />
              铺设示范古风县城
            </button>
          </div>
        </div>
      )}
    </div>
  );
});
