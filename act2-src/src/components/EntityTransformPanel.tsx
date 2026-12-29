import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Lock,
  Magnet,
  Maximize2,
  Move,
  MoveVertical,
  RotateCcw,
  RotateCw,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useDraggablePanel, type PanelOffset } from '../utils/draggablePanel';
import { DragGripHandle, PanelEdgeHotzones } from './DraggableEdgeChrome';

export interface DraggableFloatingShellTabs {
  primaryLabel: string;
  secondaryLabel: string;
  activeTab: 'primary' | 'transform';
  onTabChange: (tab: 'primary' | 'transform') => void;
}

interface DraggableFloatingShellProps {
  title: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: 'ruined' | 'repairing' | 'intact' | 'neutral';
  iconText: string;
  iconBg?: string;
  onClose: () => void;
  tabs?: DraggableFloatingShellTabs;
  children: ReactNode;
  compact?: boolean;
  autoAvoidOffset?: PanelOffset;
  autoAvoidEnabled?: boolean;
  isAvoided?: boolean;
  isEditing?: boolean;
  onToggleAutoAvoid?: () => void;
  onResetPosition?: () => void;
  onLayoutStateChange?: (state: {
    userPinned: boolean;
    isDragging: boolean;
    offset: PanelOffset;
  }) => void;
  panelElRef?: (el: HTMLDivElement | null) => void;
}

export function DraggableFloatingShell({
  title,
  subtitle,
  badge,
  badgeTone = 'neutral',
  iconText,
  iconBg = '#8a1f2d',
  onClose,
  tabs,
  children,
  compact = false,
  autoAvoidOffset = { x: 0, y: 0 },
  autoAvoidEnabled = true,
  isAvoided = false,
  isEditing = false,
  onToggleAutoAvoid,
  onResetPosition,
  onLayoutStateChange,
  panelElRef,
}: DraggableFloatingShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [isNarrowViewport, setIsNarrowViewport] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 639px)').matches
      : false,
  );
  const shellRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const onChange = (e: MediaQueryListEvent) => setIsNarrowViewport(e.matches);
    setIsNarrowViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Allow Esc key to close inspector cleanly when not typing in an input
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const target = e.target as HTMLElement | null;
      const inInput =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable);
      if (inInput) return;
      onCloseRef.current();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const activeAutoAvoid = autoAvoidEnabled && !isNarrowViewport ? autoAvoidOffset : { x: 0, y: 0 };

  const {
    offset,
    isDragging,
    userPinned,
    zIndex,
    bringToFront,
    setUserPinned,
    resetPosition,
    dragHandleProps,
  } = useDraggablePanel('inspector', {
    panelRef: shellRef,
    trackPin: true,
    defaultZIndex: 35,
    externalOffset: activeAutoAvoid,
    onReset: () => {
      onResetPosition?.();
    },
  });

  // Notify parent whenever pin/drag/offset state changes so auto-avoidance & fallback capsule stay synced
  const stateCbRef = useRef(onLayoutStateChange);
  stateCbRef.current = onLayoutStateChange;
  useEffect(() => {
    stateCbRef.current?.({ userPinned, isDragging, offset });
  }, [userPinned, isDragging, offset]);

  const effectiveExternal =
    isNarrowViewport || userPinned || !autoAvoidEnabled ? { x: 0, y: 0 } : autoAvoidOffset;
  const totalX = isNarrowViewport ? 0 : offset.x + effectiveExternal.x;
  const totalY = isNarrowViewport ? 0 : offset.y + effectiveExternal.y;

  const badgeClass =
    badgeTone === 'ruined'
      ? 'bg-[#8a1f2d]/15 text-[#8a1f2d]'
      : badgeTone === 'repairing'
        ? 'bg-[#c98a2e]/20 text-[#8a5210]'
        : badgeTone === 'intact'
          ? 'bg-[#224d3b]/15 text-[#224d3b]'
          : 'border border-[#b98a3c]/50 bg-[#f7ebd1] text-[#6f5841]';

  const handleToggleAutoAvoidClick = () => {
    if (userPinned) {
      // Unpin and resume auto-avoidance cleanly
      resetPosition();
      if (!autoAvoidEnabled) {
        onToggleAutoAvoid?.();
      }
      return;
    }
    onToggleAutoAvoid?.();
  };

  const useCompactFloatingMobile = isNarrowViewport && compact;

  return (
    <div
      ref={(el) => {
        shellRef.current = el;
        panelElRef?.(el);
      }}
      data-panel-id="inspector"
      data-compact={compact ? 'true' : 'false'}
      data-dragging={isDragging ? 'true' : 'false'}
      data-editing={isEditing ? 'true' : 'false'}
      data-user-pinned={userPinned ? 'true' : 'false'}
      data-drawer-mode={
        useCompactFloatingMobile ? 'compact_floating' : isNarrowViewport ? 'bottom' : 'floating'
      }
      onPointerDownCapture={() => bringToFront()}
      className={
        useCompactFloatingMobile
          ? 'pointer-events-auto relative w-[min(78vw,300px)] max-w-[300px]'
          : isNarrowViewport
            ? 'pointer-events-auto relative w-full'
            : compact
              ? 'xuan-panel-avoid-anim pointer-events-auto relative w-full max-w-[308px]'
              : 'xuan-panel-avoid-anim pointer-events-auto relative w-full max-w-[344px]'
      }
      style={{
        zIndex,
        transform: isNarrowViewport ? undefined : `translate3d(${totalX}px, ${totalY}px, 0)`,
      }}
    >
      <div
        data-dragging={isDragging ? 'true' : 'false'}
        data-editing={isEditing ? 'true' : 'false'}
        className={`xuan-glass relative overflow-hidden text-[#2c1d11] ${
          useCompactFloatingMobile
            ? 'rounded-2xl shadow-xl'
            : isNarrowViewport
              ? 'rounded-t-3xl rounded-b-none border-b-0 shadow-2xl'
              : 'rounded-2xl'
        }`}
      >
        {!isNarrowViewport && (
          <PanelEdgeHotzones dragHandleProps={dragHandleProps} roundedClass="rounded-2xl" />
        )}

        {/* Narrow-screen Bottom Drawer Grab Bar (only for full-width non-compact bottom drawer) */}
        {isNarrowViewport && !useCompactFloatingMobile && (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? '展开底部属性抽屉' : '收起底部属性抽屉'}
            className="flex w-full items-center justify-center bg-[#f7ebd1]/70 pb-1 pt-2"
          >
            <span className="h-1 w-10 rounded-full bg-[#b98a3c]/65" />
          </button>
        )}

        {/* Draggable Header Bar */}
        <div
          {...(isNarrowViewport ? {} : dragHandleProps)}
          title={isNarrowViewport ? '点击右侧箭头展开/收起信息框' : '按住标题栏或边缘拖动 · 双击复位'}
          className={`relative z-10 flex items-center justify-between gap-1.5 border-b border-[#b98a3c]/35 bg-[#f7ebd1]/55 ${
            compact ? 'px-2 py-1.5' : 'px-2.5 py-2'
          } ${isNarrowViewport ? '' : 'xuan-drag-handle'}`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {!isNarrowViewport && (
              <DragGripHandle dragHandleProps={dragHandleProps} title="按住拖动 · 双击复位位置" />
            )}
            <div
              className={`flex shrink-0 items-center justify-center border border-[#d4a64a] font-serif-cn font-bold text-[#fff8ec] ${
                compact ? 'h-6 w-6 rounded-lg text-[11px]' : 'h-8 w-8 rounded-xl text-xs'
              }`}
              style={{ backgroundColor: iconBg }}
            >
              {iconText.slice(0, 1)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1">
                <h3
                  data-inspector-title="true"
                  title={title}
                  className={`min-w-0 flex-1 truncate font-serif-cn font-black leading-snug text-[#8a1f2d] ${
                    compact ? 'text-xs' : 'text-sm'
                  }`}
                >
                  {title}
                </h3>
                {badge && (
                  <span
                    className={`shrink-0 whitespace-nowrap rounded-md px-1 py-0.5 text-[10px] font-bold ${badgeClass}`}
                  >
                    {badge}
                  </span>
                )}
              </div>
              {subtitle && (
                <p
                  title={subtitle}
                  className="truncate tabular-nums text-[10px] leading-tight text-[#6f5841]"
                >
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {!isNarrowViewport && onToggleAutoAvoid && (
              <button
                type="button"
                onClick={handleToggleAutoAvoidClick}
                aria-label={
                  userPinned
                    ? '已手动固定位置，点击恢复自动避让'
                    : autoAvoidEnabled
                      ? '自动避让已开启，点击关闭'
                      : '自动避让已关闭，点击开启'
                }
                title={
                  userPinned
                    ? '手动定位中（已停用自动避让）· 点击恢复自动避让'
                    : autoAvoidEnabled
                      ? isAvoided
                        ? '自动避让生效中 · 点击切换'
                        : '自动避让已开启 · 点击关闭'
                      : '自动避让已关闭 · 点击开启'
                }
                className={`flex h-7 w-7 items-center justify-center rounded-lg border text-[11px] transition-colors ${
                  userPinned
                    ? 'border-[#8a1f2d]/50 bg-[#8a1f2d]/12 text-[#8a1f2d]'
                    : autoAvoidEnabled
                      ? 'border-[#3c6e58]/50 bg-[#224d3b]/12 text-[#224d3b]'
                      : 'border-[#b98a3c]/45 bg-[#fff8ec]/85 text-[#6f5841] hover:bg-[#efe0be]'
                }`}
              >
                {userPinned ? <Lock className="h-3.5 w-3.5" /> : <Magnet className="h-3.5 w-3.5" />}
              </button>
            )}
            {!isNarrowViewport && (
              <button
                type="button"
                onClick={() => {
                  setUserPinned(false);
                  resetPosition();
                }}
                aria-label="复位面板位置"
                title="复位面板到默认位置（亦可双击标题栏/手柄）"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#b98a3c]/45 bg-[#fff8ec]/85 text-[#6f5841] hover:bg-[#efe0be]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? '展开面板' : '收起面板'}
              title={collapsed ? '展开面板' : '收起面板'}
              className={`flex items-center justify-center rounded-lg border border-[#b98a3c]/45 bg-[#fff8ec]/85 text-[#6f5841] hover:bg-[#efe0be] ${
                isNarrowViewport ? 'h-10 w-10 min-h-[40px] min-w-[40px]' : 'h-7 w-7'
              }`}
            >
              {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭微调面板"
              title="关闭 (Esc)"
              className={`flex items-center justify-center rounded-lg border border-[#b98a3c]/45 bg-[#fff8ec]/85 text-[#6f5841] hover:bg-[#efe0be] ${
                isNarrowViewport ? 'h-10 w-10 min-h-[40px] min-w-[40px]' : 'h-7 w-7'
              }`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Optional 2-Tab Bar (e.g. 政务装潢 / 姿态微调) */}
        {!collapsed && tabs && (
          <div
            className={`relative z-10 grid grid-cols-2 gap-1 border-b border-[#b98a3c]/25 bg-[#fbf2dd]/70 ${
              compact ? 'px-2 py-1' : 'px-3 py-1.5'
            }`}
          >
            <button
              type="button"
              onClick={() => tabs.onTabChange('primary')}
              className={`rounded-xl border text-[11px] font-bold transition-colors ${
                compact ? 'min-h-[40px] sm:min-h-[32px]' : 'min-h-[34px]'
              } ${
                tabs.activeTab === 'primary'
                  ? 'border-[#d4a64a] bg-[#8a1f2d] text-[#fff8ec]'
                  : 'border-[#b98a3c]/45 bg-[#fff8ec]/90 text-[#6f5841] hover:bg-[#efe0be]'
              }`}
            >
              {tabs.primaryLabel}
            </button>
            <button
              type="button"
              onClick={() => tabs.onTabChange('transform')}
              className={`rounded-xl border text-[11px] font-bold transition-colors ${
                compact ? 'min-h-[40px] sm:min-h-[32px]' : 'min-h-[34px]'
              } ${
                tabs.activeTab === 'transform'
                  ? 'border-[#d4a64a] bg-[#2c1d11] text-[#fff8ec]'
                  : 'border-[#b98a3c]/45 bg-[#fff8ec]/90 text-[#6f5841] hover:bg-[#efe0be]'
              }`}
            >
              {tabs.secondaryLabel}
            </button>
          </div>
        )}

        {/* Body */}
        {!collapsed && (
          <div
            className={`relative z-10 overflow-y-auto ${
              compact
                ? isNarrowViewport
                  ? 'max-h-[36dvh] p-2'
                  : 'max-h-[48dvh] p-2'
                : isNarrowViewport
                  ? 'max-h-[44dvh] p-2.5 pb-4'
                  : 'max-h-[56dvh] p-3'
            }`}
          >
            {children}
          </div>
        )}
      </div>
    </div>
  );
}

export interface EntityTransformValues {
  entityKey: string;
  x: number;
  z: number;
  rotDeg: number; // normalized [0, 360)
  scale: number; // clamped [0.5, 2.0]
  scaleX?: number; // optional per-axis X scale [0.4, 2.5]
  scaleZ?: number; // optional per-axis Z scale [0.4, 2.5]
  supportsAxisScale?: boolean;
  elevation: number; // clamped [-1.0, 6.0]
  elevationLabel?: string;
  duplicateCost: number;
  deleteRefund: number;
  canDuplicate?: boolean;
  duplicateDisabledReason?: string;
  scaleNote?: string;
  rotateNote?: string;
  moveNote?: string;
  supportsDirectDrag?: boolean;
}

interface EntityTransformPanelProps {
  values: EntityTransformValues;
  coins: number;
  infiniteCoinsMode: boolean;
  canRevert?: boolean;
  onBeginEdit: () => void;
  onEndEdit: () => void;
  onNudge: (dx: number, dz: number) => void;
  onSetPosition: (x: number, z: number) => void;
  onSetRotationDeg: (deg: number) => void;
  onSetScale: (scale: number) => void;
  onSetAxisScale?: (scaleX: number, scaleZ: number) => void;
  onSetElevation: (elev: number) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onRevert?: () => void;
  onConfirm?: () => void;
}

const NUDGE_STEPS = [0.25, 0.5, 1] as const;

function normalizeDeg360(deg: number): number {
  let d = deg % 360;
  if (d < 0) d += 360;
  return Math.round(d * 10) / 10;
}

export function EntityTransformPanel({
  values,
  coins,
  infiniteCoinsMode,
  canRevert = false,
  onBeginEdit,
  onEndEdit,
  onNudge,
  onSetPosition,
  onSetRotationDeg,
  onSetScale,
  onSetAxisScale,
  onSetElevation,
  onDuplicate,
  onDelete,
  onRevert,
  onConfirm,
}: EntityTransformPanelProps) {
  const [nudgeStep, setNudgeStep] = useState<number>(0.5);
  const [snap15, setSnap15] = useState<boolean>(false);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const [angleDraft, setAngleDraft] = useState<string>(() => String(Math.round(normalizeDeg360(values.rotDeg))));
  const [anchorPos, setAnchorPos] = useState<{ x: number; z: number }>({
    x: values.x,
    z: values.z,
  });
  const slidingPosRef = useRef(false);

  useEffect(() => {
    setConfirmDelete(false);
    setAnchorPos({ x: values.x, z: values.z });
    slidingPosRef.current = false;
  }, [values.entityKey]);

  // Keep relative fine-slide anchor synced whenever entity moves externally (e.g. direct drag or nudge)
  useEffect(() => {
    if (!slidingPosRef.current) {
      setAnchorPos({ x: values.x, z: values.z });
    }
  }, [values.x, values.z]);

  const relDx = Math.max(-8, Math.min(8, Math.round((values.x - anchorPos.x) * 20) / 20));
  const relDz = Math.max(-8, Math.min(8, Math.round((values.z - anchorPos.z) * 20) / 20));

  const displayDeg = normalizeDeg360(values.rotDeg);
  useEffect(() => {
    setAngleDraft(String(Math.round(displayDeg)));
  }, [displayDeg]);

  const applyAngleDraft = (rawText: string) => {
    const parsed = Number(rawText);
    if (!Number.isFinite(parsed)) {
      setAngleDraft(String(Math.round(displayDeg)));
      return;
    }
    const normalized = normalizeDeg360(parsed);
    onBeginEdit();
    onSetRotationDeg(normalized);
    onEndEdit();
    setAngleDraft(String(Math.round(normalized)));
  };

  const canAffordDup = infiniteCoinsMode || coins >= values.duplicateCost;
  const dupEnabled = values.canDuplicate !== false && canAffordDup;
  const effectiveScaleX = values.scaleX ?? 1;
  const effectiveScaleZ = values.scaleZ ?? 1;

  return (
    <div className="space-y-2.5 text-[#2c1d11]">
      {/* 1. Move (4-way Nudge + Fine X/Z Sliders + Direct Drag hint) */}
      <div className="rounded-xl bg-[#f7ebd1]/75 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1 text-[11px] font-bold text-[#6f5841]">
            <Move className="h-3.5 w-3.5 text-[#8a1f2d]" />
            移动位置
          </span>
          <div className="flex items-center gap-1">
            {NUDGE_STEPS.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setNudgeStep(st)}
                className={`rounded-md border px-1.5 py-0.5 tabular-nums text-[10px] font-bold transition-colors ${
                  nudgeStep === st
                    ? 'border-[#8a1f2d] bg-[#8a1f2d] text-[#fff8ec]'
                    : 'border-[#b98a3c]/45 bg-[#fff8ec] text-[#6f5841]'
                }`}
              >
                {st}m
              </button>
            ))}
          </div>
        </div>

        {/* 4-Way Nudge Buttons */}
        <div className="mt-2 grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={() => onNudge(0, -nudgeStep)}
            className="flex min-h-[34px] items-center justify-center gap-0.5 rounded-lg border border-[#b98a3c]/55 bg-[#fff8ec] text-xs font-bold text-[#2c1d11] hover:bg-[#efe0be] active:scale-95"
            title={`向北移 ${nudgeStep}m (-Z)`}
          >
            <ArrowUp className="h-3.5 w-3.5 text-[#8a1f2d]" />
            <span>北</span>
          </button>
          <button
            type="button"
            onClick={() => onNudge(0, nudgeStep)}
            className="flex min-h-[34px] items-center justify-center gap-0.5 rounded-lg border border-[#b98a3c]/55 bg-[#fff8ec] text-xs font-bold text-[#2c1d11] hover:bg-[#efe0be] active:scale-95"
            title={`向南移 ${nudgeStep}m (+Z)`}
          >
            <ArrowDown className="h-3.5 w-3.5 text-[#8a1f2d]" />
            <span>南</span>
          </button>
          <button
            type="button"
            onClick={() => onNudge(-nudgeStep, 0)}
            className="flex min-h-[34px] items-center justify-center gap-0.5 rounded-lg border border-[#b98a3c]/55 bg-[#fff8ec] text-xs font-bold text-[#2c1d11] hover:bg-[#efe0be] active:scale-95"
            title={`向西移 ${nudgeStep}m (-X)`}
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[#8a1f2d]" />
            <span>西</span>
          </button>
          <button
            type="button"
            onClick={() => onNudge(nudgeStep, 0)}
            className="flex min-h-[34px] items-center justify-center gap-0.5 rounded-lg border border-[#b98a3c]/55 bg-[#fff8ec] text-xs font-bold text-[#2c1d11] hover:bg-[#efe0be] active:scale-95"
            title={`向东移 ${nudgeStep}m (+X)`}
          >
            <ArrowRight className="h-3.5 w-3.5 text-[#8a1f2d]" />
            <span>东</span>
          </button>
        </div>

        {/* Fine X / Z Numeric Sliders */}
        <div className="mt-2 grid grid-cols-2 gap-2">
          <div>
            <div className="flex items-center justify-between text-[10px] font-semibold text-[#6f5841]">
              <span>东西 X</span>
              <span className="tabular-nums font-bold text-[#2c1d11]">{values.x.toFixed(2)}m</span>
            </div>
            <input
              type="range"
              min={-8}
              max={8}
              step={0.1}
              value={relDx}
              onPointerDown={() => {
                slidingPosRef.current = true;
                onBeginEdit();
              }}
              onPointerUp={() => {
                slidingPosRef.current = false;
                setAnchorPos({ x: values.x, z: values.z });
                onEndEdit();
              }}
              onBlur={() => {
                slidingPosRef.current = false;
                setAnchorPos({ x: values.x, z: values.z });
                onEndEdit();
              }}
              onChange={(e) => {
                const nextX = Math.round((anchorPos.x + Number(e.target.value)) * 100) / 100;
                onSetPosition(nextX, values.z);
              }}
              className="mt-0.5 h-2 w-full accent-[#8a1f2d]"
            />
          </div>
          <div>
            <div className="flex items-center justify-between text-[10px] font-semibold text-[#6f5841]">
              <span>南北 Z</span>
              <span className="tabular-nums font-bold text-[#2c1d11]">{values.z.toFixed(2)}m</span>
            </div>
            <input
              type="range"
              min={-8}
              max={8}
              step={0.1}
              value={relDz}
              onPointerDown={() => {
                slidingPosRef.current = true;
                onBeginEdit();
              }}
              onPointerUp={() => {
                slidingPosRef.current = false;
                setAnchorPos({ x: values.x, z: values.z });
                onEndEdit();
              }}
              onBlur={() => {
                slidingPosRef.current = false;
                setAnchorPos({ x: values.x, z: values.z });
                onEndEdit();
              }}
              onChange={(e) => {
                const nextZ = Math.round((anchorPos.z + Number(e.target.value)) * 100) / 100;
                onSetPosition(values.x, nextZ);
              }}
              className="mt-0.5 h-2 w-full accent-[#8a1f2d]"
            />
          </div>
        </div>

        <p className="mt-1.5 text-[10px] leading-snug text-[#6f5841]">
          {values.moveNote ??
            (values.supportsDirectDrag !== false
              ? '点选模式下按住已选中实物直接拖动即可微移'
              : '使用上方步进按钮或滑杆精调坐标')}
        </p>
      </div>

      {/* 2. Rotate (0-360°, 15° snap toggle, -15°/+15°/0° quick buttons) */}
      <div className="rounded-xl bg-[#f7ebd1]/75 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1 text-[11px] font-bold text-[#6f5841]">
            <RotateCw className="h-3.5 w-3.5 text-[#8a1f2d]" />
            水平旋转
          </span>
          <div className="flex items-center gap-1.5">
            <label className="flex items-center gap-0.5 rounded-md border border-[#b98a3c]/55 bg-[#fff8ec] px-1.5 py-0.5 text-[11px] font-black text-[#8a1f2d]">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={360}
                step={1}
                aria-label="输入旋转角度"
                data-transform-angle-input="true"
                value={angleDraft}
                onChange={(e) => setAngleDraft(e.target.value)}
                onBlur={(e) => applyAngleDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    applyAngleDraft(angleDraft);
                    (e.currentTarget as HTMLInputElement).blur();
                  }
                }}
                className="w-11 bg-transparent text-right tabular-nums text-xs font-black text-[#8a1f2d] outline-none"
              />
              <span>°</span>
            </label>
            <button
              type="button"
              onClick={() => setSnap15((s) => !s)}
              className={`flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-bold transition-colors ${
                snap15
                  ? 'border-[#8a1f2d] bg-[#2c1d11] text-[#f5d47b]'
                  : 'border-[#b98a3c]/50 bg-[#fff8ec] text-[#6f5841]'
              }`}
              title="开启后旋转滑杆按 15° 吸附"
            >
              <Magnet className="h-2.5 w-2.5" />
              <span>15°吸附</span>
            </button>
          </div>
        </div>

        <input
          type="range"
          min={0}
          max={360}
          step={snap15 ? 15 : 1}
          value={Math.round(displayDeg)}
          onPointerDown={onBeginEdit}
          onPointerUp={onEndEdit}
          onBlur={onEndEdit}
          onChange={(e) => {
            const raw = Number(e.target.value);
            const val = snap15 ? Math.round(raw / 15) * 15 : raw;
            onSetRotationDeg(normalizeDeg360(val));
          }}
          className="mt-1.5 h-2 w-full accent-[#8a1f2d]"
        />

        <div className="mt-1.5 grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => {
              onBeginEdit();
              onSetRotationDeg(normalizeDeg360(displayDeg - 15));
              onEndEdit();
            }}
            className="flex min-h-[30px] items-center justify-center gap-1 rounded-lg border border-[#b98a3c]/50 bg-[#fff8ec] text-[11px] font-bold text-[#2c1d11] hover:bg-[#efe0be]"
          >
            <RotateCcw className="h-3 w-3" />
            <span>-15°</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onBeginEdit();
              onSetRotationDeg(0);
              onEndEdit();
            }}
            className="min-h-[30px] rounded-lg border border-[#b98a3c]/50 bg-[#fff8ec] text-[11px] font-bold text-[#6f5841] hover:bg-[#efe0be]"
          >
            重置 0°
          </button>
          <button
            type="button"
            onClick={() => {
              onBeginEdit();
              onSetRotationDeg(normalizeDeg360(displayDeg + 15));
              onEndEdit();
            }}
            className="flex min-h-[30px] items-center justify-center gap-1 rounded-lg border border-[#b98a3c]/50 bg-[#fff8ec] text-[11px] font-bold text-[#2c1d11] hover:bg-[#efe0be]"
          >
            <RotateCw className="h-3 w-3" />
            <span>+15°</span>
          </button>
        </div>
        {values.rotateNote && (
          <p className="mt-1 text-[10px] leading-snug text-[#6f5841]">{values.rotateNote}</p>
        )}
      </div>

      {/* 3. Scale (0.50x - 2.00x, bottom-center anchored, keeps cost unchanged) */}
      <div className="rounded-xl bg-[#f7ebd1]/75 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1 text-[11px] font-bold text-[#6f5841]">
            <Maximize2 className="h-3.5 w-3.5 text-[#8a1f2d]" />
            大小缩放
          </span>
          <div className="flex items-center gap-1.5">
            <span className="tabular-nums text-xs font-black text-[#8a1f2d]">
              {values.scale.toFixed(2)}×
            </span>
            <button
              type="button"
              onClick={() => {
                onBeginEdit();
                onSetScale(1);
                onEndEdit();
              }}
              className="rounded-md border border-[#b98a3c]/50 bg-[#fff8ec] px-1.5 py-0.5 text-[10px] font-bold text-[#6f5841] hover:bg-[#efe0be]"
            >
              重置 1×
            </button>
          </div>
        </div>
        <input
          type="range"
          min={0.5}
          max={2.0}
          step={0.05}
          value={values.scale}
          onPointerDown={onBeginEdit}
          onPointerUp={onEndEdit}
          onBlur={onEndEdit}
          onChange={(e) => onSetScale(Number(e.target.value))}
          className="mt-1.5 h-2 w-full accent-[#8a1f2d]"
        />
        <p className="mt-1 text-[10px] leading-snug text-[#6f5841]">
          {values.scaleNote ?? '底部中心贴地等比缩放（0.5×–2.0×），不改原造价'}
        </p>

        {/* Optional Per-Axis Scale (X / Z) for terrain mountains, lakes, and road paths */}
        {values.supportsAxisScale && onSetAxisScale && (
          <div className="mt-2 grid grid-cols-2 gap-2 border-t border-[#b98a3c]/25 pt-2">
            <div>
              <div className="flex items-center justify-between text-[10px] font-semibold text-[#6f5841]">
                <span>东西宽 X</span>
                <span className="tabular-nums font-bold text-[#2c1d11]">
                  {effectiveScaleX.toFixed(2)}×
                </span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.5}
                step={0.05}
                value={effectiveScaleX}
                onPointerDown={onBeginEdit}
                onPointerUp={onEndEdit}
                onBlur={onEndEdit}
                onChange={(e) => onSetAxisScale(Number(e.target.value), effectiveScaleZ)}
                className="mt-0.5 h-2 w-full accent-[#2f6343]"
              />
            </div>
            <div>
              <div className="flex items-center justify-between text-[10px] font-semibold text-[#6f5841]">
                <span>南北长 Z</span>
                <span className="tabular-nums font-bold text-[#2c1d11]">
                  {effectiveScaleZ.toFixed(2)}×
                </span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.5}
                step={0.05}
                value={effectiveScaleZ}
                onPointerDown={onBeginEdit}
                onPointerUp={onEndEdit}
                onBlur={onEndEdit}
                onChange={(e) => onSetAxisScale(effectiveScaleX, Number(e.target.value))}
                className="mt-0.5 h-2 w-full accent-[#2f6343]"
              />
            </div>
          </div>
        )}
      </div>

      {/* 4. Elevation / Height (-1.0m to +6.0m) */}
      <div className="rounded-xl bg-[#f7ebd1]/75 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1 text-[11px] font-bold text-[#6f5841]">
            <MoveVertical className="h-3.5 w-3.5 text-[#8a1f2d]" />
            {values.elevationLabel ?? '离地高度'}
          </span>
          <div className="flex items-center gap-1.5">
            <span className="tabular-nums text-xs font-black text-[#8a1f2d]">
              {Math.abs(values.elevation) < 0.05
                ? '贴地 0.0m'
                : `${values.elevation > 0 ? '+' : ''}${values.elevation.toFixed(1)}m`}
            </span>
            <button
              type="button"
              onClick={() => {
                onBeginEdit();
                onSetElevation(0);
                onEndEdit();
              }}
              className="rounded-md border border-[#b98a3c]/50 bg-[#fff8ec] px-1.5 py-0.5 text-[10px] font-bold text-[#6f5841] hover:bg-[#efe0be]"
            >
              贴地 0m
            </button>
          </div>
        </div>
        <input
          type="range"
          min={-1.0}
          max={6.0}
          step={0.1}
          value={values.elevation}
          onPointerDown={onBeginEdit}
          onPointerUp={onEndEdit}
          onBlur={onEndEdit}
          onChange={(e) => onSetElevation(Number(e.target.value))}
          className="mt-1.5 h-2 w-full accent-[#8a1f2d]"
        />
      </div>

      {/* 5 & 6. Duplicate + Delete (2-step confirm, Undo supported) */}
      <div className="space-y-1.5 border-t border-[#b98a3c]/25 pt-2">
        <button
          type="button"
          disabled={!dupEnabled}
          onClick={onDuplicate}
          title={values.duplicateDisabledReason}
          className="seal-btn flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold disabled:opacity-45"
        >
          <Copy className="h-3.5 w-3.5" />
          <span className="tabular-nums">
            {values.canDuplicate === false
              ? values.duplicateDisabledReason ?? '当前位置无法复制'
              : infiniteCoinsMode
                ? `复制一份 · 原价 ${values.duplicateCost}🪙（测试模式免扣）`
                : `复制一份（-${values.duplicateCost}🪙）`}
          </span>
        </button>

        {!confirmDelete ? (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#b03a2e]/40 bg-[#fff3ef] px-3 text-xs font-bold text-[#8a1f2d] hover:bg-[#fae2db]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span className="tabular-nums">
              {infiniteCoinsMode
                ? `删除实物（原可退 ${values.deleteRefund}🪙 · 可 Ctrl+Z 撤销）`
                : `删除实物（退还 +${values.deleteRefund}🪙 · 可撤销）`}
            </span>
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onDelete}
              className="min-h-[38px] flex-1 rounded-xl bg-[#b03a2e] px-2 text-xs font-bold text-[#fff8ec]"
            >
              {infiniteCoinsMode
                ? '确认删除（测试模式）'
                : `确认删除 +${values.deleteRefund}🪙`}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="min-h-[38px] rounded-xl border border-[#b98a3c]/60 px-3 text-xs font-semibold text-[#6f5841]"
            >
              取消
            </button>
          </div>
        )}

        {(onRevert || onConfirm) && (
          <div className="grid grid-cols-2 gap-1.5 pt-1">
            {onRevert && (
              <button
                type="button"
                disabled={!canRevert}
                data-transform-revert="true"
                onClick={onRevert}
                className="flex min-h-[36px] items-center justify-center gap-1 rounded-xl border border-[#b98a3c]/60 bg-[#fff8ec] px-2.5 text-xs font-bold text-[#6f5841] hover:bg-[#efe0be] disabled:opacity-45"
                title="还原至本次选中前的状态"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>取消还原</span>
              </button>
            )}
            {onConfirm && (
              <button
                type="button"
                data-transform-confirm="true"
                onClick={onConfirm}
                className="flex min-h-[36px] items-center justify-center gap-1 rounded-xl border border-[#3c6e58] bg-[#224d3b] px-2.5 text-xs font-bold text-[#fff8ec] hover:bg-[#1a3d2e]"
                title="确认保留当前微调并退出选中"
              >
                <Check className="h-3.5 w-3.5" />
                <span>确认落盘</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
