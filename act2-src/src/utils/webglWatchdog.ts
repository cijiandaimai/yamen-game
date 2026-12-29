export const WEBGL_FIRST_FRAME_TIMEOUT_MS = 1500;
export const WEBGL_CONTEXT_RECOVERY_TIMEOUT_MS = 900;
export const PORTRAIT_COMPACT_MAX_WIDTH = 520;
export const COMPACT_BUILDING_CARD_VW_RATIO = 0.78;
export const COMPACT_BUILDING_CARD_MAX_PX = 300;
export const COMPACT_BUILDING_CARD_DESKTOP_MAX_PX = 308;

export type WebglFallbackReason =
  | 'init_error'
  | 'first_frame_timeout'
  | 'context_lost_unrecovered';

export interface WebglWatchdogOptions {
  timeoutMs?: number;
  recoveryTimeoutMs?: number;
  onFallback: (reason: WebglFallbackReason, detail?: string) => void;
  setTimer?: (fn: () => void, ms: number) => number;
  clearTimer?: (id: number) => void;
}

export interface WebglWatchdogController {
  markFirstFrameRendered: () => void;
  reportInitFailure: (detail?: string) => void;
  reportContextLost: () => void;
  reportContextRestored: () => void;
  hasRenderedFirstFrame: () => boolean;
  hasTriggeredFallback: () => boolean;
  dispose: () => void;
}

export function computeClampedDpr(
  rawDpr: number | undefined,
  isSoftwareGl: boolean,
  cap = 2,
): number {
  if (isSoftwareGl) return 1;
  const safeCap = Number.isFinite(cap) && cap >= 1 ? cap : 2;
  const validRaw = Number.isFinite(rawDpr) && (rawDpr as number) > 0 ? (rawDpr as number) : 1;
  return Math.max(1, Math.min(safeCap, validRaw));
}

export function isPortraitCompactViewport(width: number): boolean {
  return Number.isFinite(width) && width <= PORTRAIT_COMPACT_MAX_WIDTH;
}

export function getWebglFallbackNotice(reason: WebglFallbackReason): string {
  switch (reason) {
    case 'init_error':
      return '3D 渲染初始化受限，已自动切至 2D 蓝图模式（可正常建造与存档）';
    case 'first_frame_timeout':
      return '3D 首帧渲染超时，已自动切至 2D 蓝图模式以避免黑屏（可正常建造与存档）';
    case 'context_lost_unrecovered':
      return '3D 图形上下文中断未恢复，已自动切至 2D 蓝图模式继续营造';
  }
}

export function createWebglWatchdog(options: WebglWatchdogOptions): WebglWatchdogController {
  const timeoutMs = options.timeoutMs ?? WEBGL_FIRST_FRAME_TIMEOUT_MS;
  const recoveryTimeoutMs = options.recoveryTimeoutMs ?? WEBGL_CONTEXT_RECOVERY_TIMEOUT_MS;
  const setTimer =
    options.setTimer ??
    ((fn: () => void, ms: number) => globalThis.setTimeout(fn, ms) as unknown as number);
  const clearTimer =
    options.clearTimer ??
    ((id: number) => {
      globalThis.clearTimeout(id);
    });

  let disposed = false;
  let firstFrameRendered = false;
  let fallbackTriggered = false;
  let firstFrameTimerId: number | null = null;
  let recoveryTimerId: number | null = null;

  const clearFirstFrameTimer = () => {
    if (firstFrameTimerId !== null) {
      clearTimer(firstFrameTimerId);
      firstFrameTimerId = null;
    }
  };

  const clearRecoveryTimer = () => {
    if (recoveryTimerId !== null) {
      clearTimer(recoveryTimerId);
      recoveryTimerId = null;
    }
  };

  const triggerFallbackOnce = (reason: WebglFallbackReason, detail?: string) => {
    if (disposed || fallbackTriggered) return;
    fallbackTriggered = true;
    clearFirstFrameTimer();
    clearRecoveryTimer();
    options.onFallback(reason, detail);
  };

  firstFrameTimerId = setTimer(() => {
    firstFrameTimerId = null;
    if (!firstFrameRendered) {
      triggerFallbackOnce('first_frame_timeout');
    }
  }, timeoutMs);

  return {
    markFirstFrameRendered() {
      if (disposed) return;
      firstFrameRendered = true;
      clearFirstFrameTimer();
    },
    reportInitFailure(detail?: string) {
      triggerFallbackOnce('init_error', detail);
    },
    reportContextLost() {
      if (disposed || fallbackTriggered) return;
      clearRecoveryTimer();
      recoveryTimerId = setTimer(() => {
        recoveryTimerId = null;
        triggerFallbackOnce('context_lost_unrecovered');
      }, recoveryTimeoutMs);
    },
    reportContextRestored() {
      if (disposed) return;
      clearRecoveryTimer();
    },
    hasRenderedFirstFrame() {
      return firstFrameRendered;
    },
    hasTriggeredFallback() {
      return fallbackTriggered;
    },
    dispose() {
      disposed = true;
      clearFirstFrameTimer();
      clearRecoveryTimer();
    },
  };
}

export interface SafeAreaInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface RectBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface PortraitHudMetrics {
  viewport: { width: number; height: number };
  isPortraitCompact: boolean;
  canvasRect: RectBox;
  topBarRect: RectBox;
  toolRailMiniRect: RectBox;
  bottomDockRect: RectBox;
  buildingCardRect: RectBox;
  zeroLetterbox: boolean;
  hudInsideSafeArea: boolean;
  cardClearsDock: boolean;
  cardClearsToolMini: boolean;
}

export function computePortraitHudMetrics(
  vw: number,
  vh: number,
  safeInsets: Partial<SafeAreaInsets> = {},
  options: { dockCollapsed?: boolean } = {},
): PortraitHudMetrics {
  const safe: SafeAreaInsets = {
    top: safeInsets.top ?? 0,
    right: safeInsets.right ?? 0,
    bottom: safeInsets.bottom ?? 0,
    left: safeInsets.left ?? 0,
  };
  const isPortraitCompact = isPortraitCompactViewport(vw);
  const edgeGap = isPortraitCompact ? 8 : 12;
  const dockCollapsed = Boolean(options.dockCollapsed);

  const canvasRect: RectBox = {
    left: 0,
    top: 0,
    right: vw,
    bottom: vh,
    width: vw,
    height: vh,
  };

  const topBarHeight = isPortraitCompact ? 44 : 48;
  const topBarTop = safe.top + (isPortraitCompact ? 8 : 12);
  const topBarRect: RectBox = {
    left: safe.left + edgeGap,
    top: topBarTop,
    right: vw - safe.right - edgeGap,
    bottom: topBarTop + topBarHeight,
    width: Math.max(0, vw - safe.left - safe.right - edgeGap * 2),
    height: topBarHeight,
  };

  const toolMiniTop = topBarRect.bottom + 8;
  const toolMiniWidth = 86;
  const toolMiniHeight = 44;
  const toolRailMiniRect: RectBox = {
    left: safe.left + edgeGap,
    top: toolMiniTop,
    right: safe.left + edgeGap + toolMiniWidth,
    bottom: toolMiniTop + toolMiniHeight,
    width: toolMiniWidth,
    height: toolMiniHeight,
  };

  const dockHeight = dockCollapsed ? 42 : isPortraitCompact ? 136 : 148;
  const dockBottom = vh - safe.bottom - edgeGap;
  const bottomDockRect: RectBox = {
    left: safe.left + edgeGap,
    top: dockBottom - dockHeight,
    right: vw - safe.right - edgeGap,
    bottom: dockBottom,
    width: Math.max(0, vw - safe.left - safe.right - edgeGap * 2),
    height: dockHeight,
  };

  // Compact building info card sits right-aligned above bottom_dock on narrow portrait screens,
  // capped at min(78vw, 300px) and bounded cleanly within safe area.
  const cardWidth = isPortraitCompact
    ? Math.min(
        Math.floor(vw * COMPACT_BUILDING_CARD_VW_RATIO),
        COMPACT_BUILDING_CARD_MAX_PX,
        Math.max(0, vw - safe.left - safe.right - edgeGap * 2),
      )
    : COMPACT_BUILDING_CARD_DESKTOP_MAX_PX;
  const cardHeight = 208;
  const cardBottom = bottomDockRect.top - 8;
  const cardRight = vw - safe.right - edgeGap;
  const buildingCardRect: RectBox = {
    left: cardRight - cardWidth,
    top: Math.max(toolRailMiniRect.bottom + 8, cardBottom - cardHeight),
    right: cardRight,
    bottom: cardBottom,
    width: cardWidth,
    height: Math.min(cardHeight, Math.max(0, cardBottom - (toolRailMiniRect.bottom + 8))),
  };

  const hudInsideSafeArea =
    topBarRect.top >= safe.top &&
    topBarRect.left >= safe.left &&
    topBarRect.right <= vw - safe.right &&
    bottomDockRect.bottom <= vh - safe.bottom &&
    bottomDockRect.left >= safe.left &&
    bottomDockRect.right <= vw - safe.right &&
    buildingCardRect.right <= vw - safe.right &&
    buildingCardRect.left >= safe.left;

  const cardClearsDock = buildingCardRect.bottom <= bottomDockRect.top;
  const cardClearsToolMini =
    buildingCardRect.top >= toolRailMiniRect.bottom ||
    buildingCardRect.left >= toolRailMiniRect.right;

  return {
    viewport: { width: vw, height: vh },
    isPortraitCompact,
    canvasRect,
    topBarRect,
    toolRailMiniRect,
    bottomDockRect,
    buildingCardRect,
    zeroLetterbox: canvasRect.width === vw && canvasRect.height === vh,
    hudInsideSafeArea,
    cardClearsDock,
    cardClearsToolMini,
  };
}
