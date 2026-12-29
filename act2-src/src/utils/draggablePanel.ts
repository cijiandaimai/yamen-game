import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';

export const UI_LAYOUT_STORAGE_KEY = 'yamenAct2UiLayoutV1';
export const UI_LAYOUT_RESET_EVENT = 'yamen-act2-ui-layout-reset';
export const UI_LAYOUT_RESTORE_EVENT_NAME = 'yamen-act2-ui-layout-restore';
export const UI_PANEL_RESET_EVENT_NAME = 'yamen-act2-ui-panel-reset';
export const UI_PANEL_MOVED_EVENT = 'yamen-act2-ui-panel-moved';

export type UiPanelId =
  | 'top_left_status'
  | 'top_right_toolbar'
  | 'atmosphere_popover'
  | 'inspector'
  | 'bottom_dock'
  | 'tutorial_card'
  | 'tutorial_progress'
  | 'blueprint_2d_controls';

export interface PanelOffset {
  x: number;
  y: number;
}

export interface SavedPanelEntry {
  x: number;
  y: number;
  userPinned?: boolean;
}

export interface UiLayoutStorageData {
  version: 1;
  panels: Partial<Record<UiPanelId, SavedPanelEntry>>;
}

export interface PanelRectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

const MIN_VISIBLE_W = 48;
const MIN_VISIBLE_H = 36;
const DRAG_PIN_THRESHOLD_PX = 4;
const Z_INDEX_MIN = 31;
const Z_INDEX_MAX = 38;

let currentTopZ = Z_INDEX_MIN;

function allocatePanelZIndex(): number {
  currentTopZ += 1;
  if (currentTopZ > Z_INDEX_MAX) {
    currentTopZ = Z_INDEX_MIN + 1;
  }
  return currentTopZ;
}

export function loadUiLayout(
  storage?: Pick<Storage, 'getItem'> | null,
): UiLayoutStorageData {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return { version: 1, panels: {} };
  try {
    const raw = store.getItem(UI_LAYOUT_STORAGE_KEY);
    if (!raw) return { version: 1, panels: {} };
    const parsed = JSON.parse(raw) as Partial<UiLayoutStorageData> | null;
    if (!parsed || typeof parsed !== 'object' || !parsed.panels || typeof parsed.panels !== 'object') {
      return { version: 1, panels: {} };
    }
    const cleanPanels: Partial<Record<UiPanelId, SavedPanelEntry>> = {};
    for (const [key, entry] of Object.entries(parsed.panels)) {
      if (
        entry &&
        typeof entry === 'object' &&
        typeof (entry as SavedPanelEntry).x === 'number' &&
        Number.isFinite((entry as SavedPanelEntry).x) &&
        typeof (entry as SavedPanelEntry).y === 'number' &&
        Number.isFinite((entry as SavedPanelEntry).y)
      ) {
        cleanPanels[key as UiPanelId] = {
          x: Math.round((entry as SavedPanelEntry).x),
          y: Math.round((entry as SavedPanelEntry).y),
          ...(typeof (entry as SavedPanelEntry).userPinned === 'boolean'
            ? { userPinned: (entry as SavedPanelEntry).userPinned }
            : {}),
        };
      }
    }
    return { version: 1, panels: cleanPanels };
  } catch {
    return { version: 1, panels: {} };
  }
}

export function saveUiLayout(
  data: UiLayoutStorageData,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return;
  try {
    store.setItem(UI_LAYOUT_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function savePanelLayoutEntry(
  panelId: UiPanelId,
  entry: SavedPanelEntry | null,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
): void {
  const layout = loadUiLayout(storage);
  if (!entry || (entry.x === 0 && entry.y === 0 && !entry.userPinned)) {
    delete layout.panels[panelId];
  } else {
    layout.panels[panelId] = {
      x: Math.round(entry.x),
      y: Math.round(entry.y),
      ...(entry.userPinned ? { userPinned: true } : {}),
    };
  }
  saveUiLayout(layout, storage);
}

export function resetAllUiLayout(
  storage?: Pick<Storage, 'removeItem'> | null,
): void {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (store) {
    try {
      store.removeItem(UI_LAYOUT_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(UI_LAYOUT_RESET_EVENT));
  }
}

/**
 * Clamp a panel's translation offset so at least `minVisibleW` x `minVisibleH`
 * remains reachable inside the safe viewport.
 */
export function clampPanelOffset(
  offset: PanelOffset,
  baseRect: PanelRectLike,
  viewport: ViewportSize,
  minVisibleW = MIN_VISIBLE_W,
  minVisibleH = MIN_VISIBLE_H,
): PanelOffset {
  const safeW = Math.min(minVisibleW, Math.max(24, baseRect.width));
  const safeH = Math.min(minVisibleH, Math.max(24, baseRect.height));

  const minLeft = safeW - baseRect.width;
  const maxLeft = viewport.width - safeW;
  const minTop = Math.max(4, safeH - baseRect.height);
  const maxTop = viewport.height - safeH;

  const targetLeft = baseRect.left + offset.x;
  const targetTop = baseRect.top + offset.y;

  const clampedLeft = Math.max(minLeft, Math.min(maxLeft, targetLeft));
  const clampedTop = Math.max(minTop, Math.min(maxTop, targetTop));

  return {
    x: Math.round(clampedLeft - baseRect.left),
    y: Math.round(clampedTop - baseRect.top),
  };
}

export interface UseDraggablePanelOptions {
  panelRef: RefObject<HTMLElement | null>;
  trackPin?: boolean;
  defaultZIndex?: number;
  externalOffset?: PanelOffset;
  onUserDragStart?: () => void;
  onUserDragEnd?: (moved: boolean, nextOffset: PanelOffset, userPinned: boolean) => void;
  onReset?: () => void;
}

export interface UseDraggablePanelResult {
  offset: PanelOffset;
  isDragging: boolean;
  userPinned: boolean;
  zIndex: number;
  bringToFront: () => void;
  setUserPinned: (pinned: boolean) => void;
  resetPosition: () => void;
  dragHandleProps: {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
    onDoubleClick: (e: React.MouseEvent<HTMLElement>) => void;
  };
}

export function useDraggablePanel(
  panelId: UiPanelId,
  options: UseDraggablePanelOptions,
): UseDraggablePanelResult {
  const {
    panelRef,
    trackPin = false,
    defaultZIndex = Z_INDEX_MIN,
    externalOffset,
    onUserDragStart,
    onUserDragEnd,
    onReset,
  } = options;

  const initialEntry = loadUiLayout().panels[panelId];
  const [offset, setOffset] = useState<PanelOffset>(() =>
    initialEntry ? { x: initialEntry.x, y: initialEntry.y } : { x: 0, y: 0 },
  );
  const [userPinned, setUserPinnedState] = useState<boolean>(() =>
    Boolean(trackPin && initialEntry?.userPinned),
  );
  const [isDragging, setIsDragging] = useState(false);
  const [zIndex, setZIndex] = useState<number>(defaultZIndex);

  const offsetRef = useRef(offset);
  offsetRef.current = offset;

  const userPinnedRef = useRef(userPinned);
  userPinnedRef.current = userPinned;

  const externalOffsetRef = useRef<PanelOffset>(externalOffset ?? { x: 0, y: 0 });
  externalOffsetRef.current = externalOffset ?? { x: 0, y: 0 };

  const dragSessionRef = useRef<{
    pointerId: number;
    targetEl: HTMLElement;
    startClientX: number;
    startClientY: number;
    originOffsetX: number;
    originOffsetY: number;
    baseRect: PanelRectLike;
    moved: boolean;
  } | null>(null);

  const callbacksRef = useRef({ onUserDragStart, onUserDragEnd, onReset });
  callbacksRef.current = { onUserDragStart, onUserDragEnd, onReset };

  const bringToFront = useCallback(() => {
    setZIndex(allocatePanelZIndex());
  }, []);

  const setUserPinned = useCallback(
    (pinned: boolean) => {
      setUserPinnedState(pinned);
      userPinnedRef.current = pinned;
      savePanelLayoutEntry(panelId, {
        x: offsetRef.current.x,
        y: offsetRef.current.y,
        userPinned: trackPin ? pinned : undefined,
      });
    },
    [panelId, trackPin],
  );

  const resetPosition = useCallback(() => {
    const zero = { x: 0, y: 0 };
    offsetRef.current = zero;
    userPinnedRef.current = false;
    setOffset(zero);
    setUserPinnedState(false);
    savePanelLayoutEntry(panelId, null);
    callbacksRef.current.onReset?.();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(UI_PANEL_MOVED_EVENT, { detail: { panelId, action: 'reset' } }),
      );
    }
  }, [panelId]);

  // Listen to global layout reset, undo-restore, and selective single-panel reset events
  useEffect(() => {
    const handleGlobalReset = () => {
      const zero = { x: 0, y: 0 };
      offsetRef.current = zero;
      userPinnedRef.current = false;
      setOffset(zero);
      setUserPinnedState(false);
      callbacksRef.current.onReset?.();
    };

    const handleLayoutRestore = (ev: Event) => {
      const customEv = ev as CustomEvent<UiLayoutStorageData | undefined>;
      const entry = customEv.detail?.panels?.[panelId];
      const nextOffset = entry ? { x: entry.x, y: entry.y } : { x: 0, y: 0 };
      const nextPinned = Boolean(trackPin && entry?.userPinned);
      offsetRef.current = nextOffset;
      userPinnedRef.current = nextPinned;
      setOffset(nextOffset);
      setUserPinnedState(nextPinned);
    };

    const handleSinglePanelReset = (ev: Event) => {
      const customEv = ev as CustomEvent<{ panelId?: UiPanelId } | undefined>;
      if (customEv.detail?.panelId !== panelId) return;
      const zero = { x: 0, y: 0 };
      offsetRef.current = zero;
      userPinnedRef.current = false;
      setOffset(zero);
      setUserPinnedState(false);
      bringToFront();
      callbacksRef.current.onReset?.();
    };

    window.addEventListener(UI_LAYOUT_RESET_EVENT, handleGlobalReset);
    window.addEventListener(UI_LAYOUT_RESTORE_EVENT_NAME, handleLayoutRestore);
    window.addEventListener(UI_PANEL_RESET_EVENT_NAME, handleSinglePanelReset);
    return () => {
      window.removeEventListener(UI_LAYOUT_RESET_EVENT, handleGlobalReset);
      window.removeEventListener(UI_LAYOUT_RESTORE_EVENT_NAME, handleLayoutRestore);
      window.removeEventListener(UI_PANEL_RESET_EVENT_NAME, handleSinglePanelReset);
    };
  }, [bringToFront, panelId, trackPin]);

  // Clamp saved offset on mount and window resize
  useEffect(() => {
    const clampCurrent = () => {
      const el = panelRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const cur = offsetRef.current;
      const ext = externalOffsetRef.current;
      const baseRect: PanelRectLike = {
        left: rect.left - (cur.x + ext.x),
        top: rect.top - (cur.y + ext.y),
        width: rect.width,
        height: rect.height,
      };
      const clamped = clampPanelOffset(cur, baseRect, {
        width: window.innerWidth,
        height: window.innerHeight,
      });
      if (clamped.x !== cur.x || clamped.y !== cur.y) {
        offsetRef.current = clamped;
        setOffset(clamped);
        savePanelLayoutEntry(panelId, {
          x: clamped.x,
          y: clamped.y,
          userPinned: trackPin ? userPinnedRef.current : undefined,
        });
      }
    };

    const rafId = window.requestAnimationFrame(clampCurrent);
    window.addEventListener('resize', clampCurrent);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', clampCurrent);
    };
  }, [panelId, panelRef, trackPin]);

  const finishDrag = useCallback(
    (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session || e.pointerId !== session.pointerId) return;
      dragSessionRef.current = null;
      setIsDragging(false);

      try {
        if (session.targetEl.hasPointerCapture(e.pointerId)) {
          session.targetEl.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore capture release error
      }

      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);

      const finalOffset = offsetRef.current;
      let nextPinned = userPinnedRef.current;
      if (session.moved) {
        if (trackPin) {
          nextPinned = true;
          userPinnedRef.current = true;
          setUserPinnedState(true);
        }
        savePanelLayoutEntry(panelId, {
          x: finalOffset.x,
          y: finalOffset.y,
          userPinned: trackPin ? nextPinned : undefined,
        });
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent(UI_PANEL_MOVED_EVENT, {
              detail: { panelId, action: 'drag', offset: finalOffset },
            }),
          );
        }
      }

      callbacksRef.current.onUserDragEnd?.(session.moved, finalOffset, nextPinned);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [panelId, trackPin],
  );

  const handleWindowPointerMove = useCallback((e: PointerEvent) => {
    const session = dragSessionRef.current;
    if (!session || e.pointerId !== session.pointerId) return;
    e.stopPropagation();

    const dx = e.clientX - session.startClientX;
    const dy = e.clientY - session.startClientY;
    if (!session.moved && Math.hypot(dx, dy) > DRAG_PIN_THRESHOLD_PX) {
      session.moved = true;
    }

    const rawNext: PanelOffset = {
      x: session.originOffsetX + dx,
      y: session.originOffsetY + dy,
    };
    const clamped = clampPanelOffset(rawNext, session.baseRect, {
      width: window.innerWidth,
      height: window.innerHeight,
    });
    offsetRef.current = clamped;
    setOffset(clamped);
  }, []);

  useEffect(() => {
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
    };
  }, [finishDrag, handleWindowPointerMove]);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;

      // Never hijack clicks on interactive buttons/inputs inside a header bar unless clicked directly on a drag zone
      const target = e.target as HTMLElement | null;
      const isExplicitDragZone = Boolean(target?.closest('[data-drag-zone="true"]'));
      if (
        !isExplicitDragZone &&
        target?.closest('button, input, select, textarea, a, [role="slider"]')
      ) {
        return;
      }

      const panelEl = panelRef.current;
      if (!panelEl) return;

      e.stopPropagation();
      e.preventDefault();

      bringToFront();

      const rect = panelEl.getBoundingClientRect();
      const cur = offsetRef.current;
      const ext = externalOffsetRef.current;
      // Seamless handoff if panel is currently auto-avoid shifted: absorb current visual offset into manual offset
      const startOriginX = cur.x + ext.x;
      const startOriginY = cur.y + ext.y;
      const baseRect: PanelRectLike = {
        left: rect.left - startOriginX,
        top: rect.top - startOriginY,
        width: rect.width,
        height: rect.height,
      };

      const targetEl = e.currentTarget;
      try {
        targetEl.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointer events in tests may not support capture
      }

      if (ext.x !== 0 || ext.y !== 0) {
        offsetRef.current = { x: startOriginX, y: startOriginY };
        setOffset({ x: startOriginX, y: startOriginY });
      }

      dragSessionRef.current = {
        pointerId: e.pointerId,
        targetEl,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originOffsetX: startOriginX,
        originOffsetY: startOriginY,
        baseRect,
        moved: false,
      };

      setIsDragging(true);
      callbacksRef.current.onUserDragStart?.();

      window.addEventListener('pointermove', handleWindowPointerMove);
      window.addEventListener('pointerup', finishDrag);
      window.addEventListener('pointercancel', finishDrag);
    },
    [bringToFront, finishDrag, handleWindowPointerMove, panelRef],
  );

  const onDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      e.stopPropagation();
      resetPosition();
    },
    [resetPosition],
  );

  return {
    offset,
    isDragging,
    userPinned,
    zIndex,
    bringToFront,
    setUserPinned,
    resetPosition,
    dragHandleProps: {
      onPointerDown,
      onDoubleClick,
    },
  };
}
