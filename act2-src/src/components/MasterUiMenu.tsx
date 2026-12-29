import { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Eye,
  EyeOff,
  LayoutGrid,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import type { UiPanelId } from '../utils/draggablePanel';
import { UI_PANEL_REGISTRY } from '../utils/uiLayoutRegistry';

export interface UndoResetToastState {
  remainingSec: number;
  onUndo: () => void;
  onDismiss: () => void;
}

interface MasterUiMenuProps {
  hiddenPanels: Record<UiPanelId, boolean>;
  is2DVisible: boolean;
  hasSelectedEntity: boolean;
  atmosphereOpen: boolean;
  dockCollapsed: boolean;
  tutorialActive: boolean;
  undoResetToast: UndoResetToastState | null;
  onResetAllPositions: () => void;
  onShowAllPanels: () => void;
  onHideAllPanels: () => void;
  onTogglePanel: (panelId: UiPanelId) => void;
  onLocatePanel: (panelId: UiPanelId) => void;
  onSummonFineTuneTab: () => void;
}

/**
 * Fixed, non-draggable top-left Master UI Control (44x44px, z-index 48).
 * Never registers with useDraggablePanel and is never displaced by layout persistence or Focus View.
 */
export function MasterUiMenu({
  hiddenPanels,
  is2DVisible,
  hasSelectedEntity,
  atmosphereOpen,
  dockCollapsed,
  tutorialActive,
  undoResetToast,
  onResetAllPositions,
  onShowAllPanels,
  onHideAllPanels,
  onTogglePanel,
  onLocatePanel,
  onSummonFineTuneTab,
}: MasterUiMenuProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);

  const anyPanelHidden = Object.values(hiddenPanels).some(Boolean);
  const hiddenCount = Object.values(hiddenPanels).filter(Boolean).length;

  // Close on click-outside
  useEffect(() => {
    if (!menuOpen) return;
    const handleOutsidePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    document.addEventListener('pointerdown', handleOutsidePointerDown, true);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown, true);
    };
  }, [menuOpen]);

  // Keyboard shortcuts: M toggles menu (when not typing), Escape closes menu
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable);

      if (e.key === 'Escape' && menuOpen) {
        e.stopPropagation();
        setMenuOpen(false);
        return;
      }

      if (inInput) return;
      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'm' || e.key === 'M')) {
        e.preventDefault();
        setMenuOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  // Cleanup pending long-press timer on unmount
  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const isRowVisuallyOn = (id: UiPanelId): boolean => {
    if (hiddenPanels[id]) return false;
    if (id === 'atmosphere_popover') return atmosphereOpen;
    if (id === 'bottom_dock') return !dockCollapsed;
    if (id === 'tutorial_card' || id === 'tutorial_progress') return tutorialActive;
    return true;
  };

  return (
    <>
      {/* Fixed, Non-Draggable 44x44 Top-Left Trigger Button (z-index 48) */}
      <button
        ref={triggerRef}
        type="button"
        data-fixed-master-control="true"
        data-tutorial-target="master-ui-trigger"
        aria-label="界面总控"
        aria-expanded={menuOpen}
        aria-controls="master-ui-menu-panel"
        title="界面总控（快捷键 M · 长按/右键快速重置全部工具框位置）"
        onPointerDown={(e) => {
          e.stopPropagation();
          longPressTriggeredRef.current = false;
          clearLongPress();
          if (e.pointerType !== 'mouse' || e.button === 0) {
            longPressTimerRef.current = window.setTimeout(() => {
              longPressTriggeredRef.current = true;
              onResetAllPositions();
            }, 550);
          }
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          clearLongPress();
        }}
        onPointerCancel={() => clearLongPress()}
        onPointerLeave={() => clearLongPress()}
        onClick={(e) => {
          e.stopPropagation();
          if (longPressTriggeredRef.current) {
            longPressTriggeredRef.current = false;
            return;
          }
          setMenuOpen((prev) => !prev);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          clearLongPress();
          onResetAllPositions();
        }}
        style={{
          top: 'calc(var(--hud-top-gap) + var(--safe-top))',
          left: 'calc(var(--hud-edge-gap) + var(--safe-left))',
          touchAction: 'none',
        }}
        className={`xuan-glass fixed z-[48] flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] select-none items-center justify-center rounded-2xl text-[#2c1d11] transition-transform active:scale-95 ${
          menuOpen ? 'border-[#d4a64a] bg-[#fff9ee]/95 text-[#8a1f2d] ring-2 ring-[#d4a64a]/60' : ''
        }`}
      >
        <LayoutGrid className={`h-5 w-5 ${menuOpen ? 'text-[#8a1f2d]' : 'text-[#8a1f2d]'}`} />
        {anyPanelHidden && (
          <span
            aria-hidden="true"
            title={`已有 ${hiddenCount} 个面板隐藏`}
            className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full border border-[#fff8ec] bg-[#8a1f2d]"
          />
        )}
      </button>

      {/* Expanded Popover Menu (z-index 48, anchored directly below trigger) */}
      {menuOpen && (
        <div
          ref={popoverRef}
          id="master-ui-menu-panel"
          role="dialog"
          aria-label="界面总控菜单"
          data-fixed-master-menu="true"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          style={{
            top: 'calc(52px + var(--hud-top-gap) + var(--safe-top))',
            left: 'calc(var(--hud-edge-gap) + var(--safe-left))',
            width: 'min(304px, calc(100vw - 24px - var(--safe-left) - var(--safe-right)))',
            maxHeight: 'calc(100dvh - 88px - var(--safe-top) - var(--safe-bottom))',
            touchAction: 'none',
          }}
          className="xuan-glass master-menu-popover-in fixed z-[48] flex flex-col overflow-hidden rounded-2xl border-[#d4a64a]/80 text-[#2c1d11]"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[#b98a3c]/35 bg-[#f7ebd1]/70 px-3 py-2">
            <div className="flex items-center gap-1.5">
              <LayoutGrid className="h-4 w-4 text-[#8a1f2d]" />
              <h2 className="font-serif-cn text-sm font-black text-[#8a1f2d]">界面总控</h2>
              <span className="rounded-md border border-[#b98a3c]/40 bg-[#fff8ec]/90 px-1.5 py-0.5 text-[10px] font-bold text-[#6f5841]">
                快捷键 M
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label="关闭界面总控菜单"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[#6f5841] hover:bg-[#efe0be] hover:text-[#2c1d11]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="overflow-y-auto p-2.5" style={{ touchAction: 'pan-y' }}>
            {/* Primary Action: One-Click Reset All Positions */}
            <button
              type="button"
              data-master-action="reset-all"
              onClick={() => {
                onResetAllPositions();
              }}
              className="seal-btn flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>一键重置所有工具框位置</span>
            </button>

            {/* Quick Global Actions: Show All / Hide All (Focus View) */}
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-master-action="show-all"
                onClick={onShowAllPanels}
                className="flex min-h-[34px] items-center justify-center gap-1 rounded-xl border border-[#3c6e58]/45 bg-[#eef7f1] px-2.5 text-xs font-bold text-[#224d3b] hover:bg-[#e1f1e7]"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>全部显示</span>
              </button>
              <button
                type="button"
                data-master-action="hide-all"
                onClick={onHideAllPanels}
                title="隐藏全部 8 个浮动面板（总控件始终保留）"
                className="flex min-h-[34px] items-center justify-center gap-1 rounded-xl border border-[#b98a3c]/55 bg-[#f7ebd1]/90 px-2.5 text-xs font-bold text-[#6f5841] hover:bg-[#efe0be] hover:text-[#2c1d11]"
              >
                <EyeOff className="h-3.5 w-3.5" />
                <span>全部隐藏</span>
              </button>
            </div>

            {/* Individual 8-Panel Visibility + Selective Reset List */}
            <div className="mt-2.5 border-t border-[#b98a3c]/25 pt-2">
              <div className="mb-1.5 flex items-center justify-between px-0.5 text-[11px] font-bold text-[#6f5841]">
                <span>8 个工具浮层显隐与单独归位</span>
                <span className="tabular-nums text-[10px]">
                  显示 {UI_PANEL_REGISTRY.length - hiddenCount}/{UI_PANEL_REGISTRY.length}
                </span>
              </div>

              <div className="space-y-1">
                {UI_PANEL_REGISTRY.map((panel) => {
                  const isHidden = Boolean(hiddenPanels[panel.id]);
                  const isVisuallyOn = isRowVisuallyOn(panel.id);
                  const disabledIn3D = Boolean(panel.requires2D && !is2DVisible);

                  return (
                    <div
                      key={panel.id}
                      data-master-panel-row={panel.id}
                      className={`flex items-center justify-between gap-1.5 rounded-xl border px-2 py-1.5 text-xs transition-colors ${
                        disabledIn3D
                          ? 'border-[#b98a3c]/20 bg-[#f7ebd1]/45 text-[#8c7860]'
                          : isHidden
                            ? 'border-[#b98a3c]/30 bg-[#f7ebd1]/65 text-[#6f5841]'
                            : 'border-[#b98a3c]/45 bg-[#fff8ec]/90 text-[#2c1d11]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onTogglePanel(panel.id)}
                        disabled={disabledIn3D}
                        aria-pressed={!isHidden}
                        title={
                          disabledIn3D
                            ? '当前处于 3D 全屏模式，切换至「测绘/分屏」后自动生效'
                            : isHidden
                              ? `点击唤出「${panel.label}」（保留原位置与拖动态）`
                              : `点击隐藏「${panel.label}」`
                        }
                        className="flex min-w-0 flex-1 items-center gap-2 text-left disabled:cursor-not-allowed"
                      >
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border ${
                            disabledIn3D
                              ? 'border-[#b98a3c]/25 bg-[#f2e6cc] text-[#9b8870]'
                              : !isHidden && isVisuallyOn
                                ? 'border-[#3c6e58]/45 bg-[#224d3b] text-[#fff8ec]'
                                : !isHidden
                                  ? 'border-[#b98a3c]/50 bg-[#f7ebd1] text-[#8a1f2d]'
                                  : 'border-[#b98a3c]/35 bg-[#f4e8ce] text-[#8a755c]'
                          }`}
                        >
                          {isHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-bold leading-tight">{panel.label}</span>
                          <span className="block truncate text-[10px] text-[#7c664e]">
                            {disabledIn3D
                              ? '2D/分屏测绘时可用'
                              : isHidden
                                ? '已隐藏（点此唤出）'
                                : panel.id === 'inspector' && !hasSelectedEntity
                                  ? '已开启 · 点选实体显示'
                                  : panel.id === 'atmosphere_popover' && !atmosphereOpen
                                    ? '已允许 · 点此展开'
                                    : panel.id === 'bottom_dock' && dockCollapsed
                                      ? '已收起 · 点此展开'
                                      : (panel.id === 'tutorial_card' || panel.id === 'tutorial_progress') &&
                                          !tutorialActive
                                        ? '教学未开启 · 点此唤出'
                                        : `显示中 · ${panel.defaultCorner}`}
                          </span>
                        </span>
                      </button>

                      <div className="flex shrink-0 items-center gap-1">
                        {panel.id === 'inspector' && (
                          <button
                            type="button"
                            onClick={onSummonFineTuneTab}
                            title="唤出选中微调并切至「姿态微调」页签"
                            className="flex h-7 items-center gap-0.5 rounded-lg border border-[#b98a3c]/50 bg-[#fff3dc] px-1.5 text-[10px] font-bold text-[#8a1f2d] hover:bg-[#f6e4be]"
                          >
                            <SlidersHorizontal className="h-3 w-3" />
                            <span>姿态</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={disabledIn3D}
                          onClick={() => onLocatePanel(panel.id)}
                          title={`仅将「${panel.label}」归位到默认角落并置顶`}
                          aria-label={`归位${panel.label}`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#b98a3c]/45 bg-[#fff8ec] text-[#6f5841] hover:bg-[#efe0be] hover:text-[#8a1f2d] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Crosshair className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <p className="mt-2 flex items-center gap-1 px-0.5 text-[10px] text-[#7c664e]">
              <Sparkles className="h-3 w-3 shrink-0 text-[#b98a3c]" />
              <span>显隐与位置分别持久化，刷新后自动恢复；总控件固定左上不可拖动。</span>
            </p>
          </div>
        </div>
      )}

      {/* 5-Second Undo Reset Toast (z-index 49, clickable above Master Menu) */}
      {undoResetToast && (
        <div
          role="status"
          aria-live="polite"
          data-undo-reset-toast="true"
          onPointerDown={(e) => e.stopPropagation()}
          style={{ top: 'calc(64px + env(safe-area-inset-top, 0px))', touchAction: 'none' }}
          className="pointer-events-none fixed inset-x-0 z-[49] flex justify-center px-3"
        >
          <div className="xuan-glass pointer-events-auto flex items-center gap-2 rounded-2xl border-[#d4a64a] bg-[#fff9ee]/95 px-3 py-2 text-xs font-bold text-[#2c1d11] shadow-xl">
            <span>已重置全部工具框位置并恢复自动避让</span>
            <button
              type="button"
              data-undo-reset-btn="true"
              onClick={undoResetToast.onUndo}
              className="seal-btn flex min-h-[30px] items-center gap-1 rounded-xl px-2.5 text-[11px] font-bold"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span className="tabular-nums">撤销 ({undoResetToast.remainingSec}s)</span>
            </button>
            <button
              type="button"
              onClick={undoResetToast.onDismiss}
              aria-label="关闭重置提示"
              className="flex h-6 w-6 items-center justify-center rounded-lg text-[#6f5841] hover:bg-[#efe0be]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
