import {
  loadUiLayout,
  resetAllUiLayout,
  savePanelLayoutEntry,
  saveUiLayout,
  UI_LAYOUT_RESET_EVENT,
  type UiLayoutStorageData,
  type UiPanelId,
} from './draggablePanel';

export const UI_VISIBILITY_STORAGE_KEY = 'yamenAct2UiVisibilityV1';
export const UI_LAYOUT_RESTORE_EVENT = 'yamen-act2-ui-layout-restore';
export const UI_PANEL_RESET_EVENT = 'yamen-act2-ui-panel-reset';

export { UI_LAYOUT_RESET_EVENT };

export interface UiPanelMeta {
  id: UiPanelId;
  label: string;
  defaultCorner: string;
  requires2D?: boolean;
}

export const UI_PANEL_REGISTRY: readonly UiPanelMeta[] = [
  { id: 'top_left_status', label: '政务状态栏', defaultCorner: '左上' },
  { id: 'top_right_toolbar', label: '快捷工具栏', defaultCorner: '右上' },
  { id: 'bottom_dock', label: '营造坞', defaultCorner: '底部中央' },
  { id: 'atmosphere_popover', label: '天时与四季', defaultCorner: '右上浮层' },
  { id: 'inspector', label: '选中微调', defaultCorner: '右侧微调' },
  { id: 'tutorial_card', label: '手势教学卡', defaultCorner: '中上左' },
  { id: 'tutorial_progress', label: '教学进度栏', defaultCorner: '中上右' },
  { id: 'blueprint_2d_controls', label: '2D 测绘缩放', defaultCorner: '测绘右上', requires2D: true },
] as const;

export const ALL_UI_PANEL_IDS: readonly UiPanelId[] = UI_PANEL_REGISTRY.map((p) => p.id);

export interface UiVisibilityStorageData {
  version: 1;
  hiddenPanels: Record<UiPanelId, boolean>;
}

export function createDefaultHiddenPanels(): Record<UiPanelId, boolean> {
  return {
    top_left_status: false,
    top_right_toolbar: false,
    atmosphere_popover: false,
    bottom_dock: false,
    inspector: false,
    tutorial_card: false,
    tutorial_progress: false,
    blueprint_2d_controls: false,
  };
}

export function createDefaultUiVisibility(): UiVisibilityStorageData {
  return {
    version: 1,
    hiddenPanels: createDefaultHiddenPanels(),
  };
}

export function readUiVisibility(
  storage?: Pick<Storage, 'getItem'> | null,
): UiVisibilityStorageData {
  const fallback = createDefaultUiVisibility();
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return fallback;
  try {
    const raw = store.getItem(UI_VISIBILITY_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<UiVisibilityStorageData> | null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.version !== 1 ||
      !parsed.hiddenPanels ||
      typeof parsed.hiddenPanels !== 'object'
    ) {
      return fallback;
    }
    const next = createDefaultHiddenPanels();
    for (const id of ALL_UI_PANEL_IDS) {
      const val = (parsed.hiddenPanels as Record<string, unknown>)[id];
      if (typeof val === 'boolean') {
        next[id] = val;
      }
    }
    return { version: 1, hiddenPanels: next };
  } catch {
    return fallback;
  }
}

export function writeUiVisibility(
  data: UiVisibilityStorageData,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return;
  try {
    const clean: UiVisibilityStorageData = {
      version: 1,
      hiddenPanels: createDefaultHiddenPanels(),
    };
    for (const id of ALL_UI_PANEL_IDS) {
      clean.hiddenPanels[id] = Boolean(data.hiddenPanels?.[id]);
    }
    store.setItem(UI_VISIBILITY_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
}

function cloneLayoutSnapshot(layout: UiLayoutStorageData): UiLayoutStorageData {
  const panels: UiLayoutStorageData['panels'] = {};
  for (const [id, entry] of Object.entries(layout.panels)) {
    if (!entry) continue;
    panels[id as UiPanelId] = {
      x: entry.x,
      y: entry.y,
      ...(entry.userPinned ? { userPinned: true } : {}),
    };
  }
  return { version: 1, panels };
}

/**
 * Snapshot current `yamenAct2UiLayoutV1`, clear it, and dispatch `yamen-act2-ui-layout-reset`
 * so all 8 panels return to their default positions (clearing `userPinned` and re-enabling auto-avoidance).
 */
export function resetAllPanelLayoutsWithSnapshot(
  storage?: Pick<Storage, 'getItem' | 'removeItem'> | null,
): UiLayoutStorageData {
  const prevSnapshot = cloneLayoutSnapshot(loadUiLayout(storage));
  resetAllUiLayout(storage);
  return prevSnapshot;
}

/**
 * Restore a previously captured layout snapshot back into `yamenAct2UiLayoutV1`
 * and notify all mounted `useDraggablePanel` hooks via `yamen-act2-ui-layout-restore`.
 */
export function restoreAllPanelLayouts(
  snapshot: UiLayoutStorageData,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  const clean = cloneLayoutSnapshot(snapshot);
  saveUiLayout(clean, storage);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<UiLayoutStorageData>(UI_LAYOUT_RESTORE_EVENT, { detail: clean }),
    );
  }
}

/**
 * Selectively reset ONLY a single panel's saved offset & `userPinned` flag to default,
 * leaving all other 7 panels untouched, and bring it to front.
 */
export function summonSinglePanel(
  panelId: UiPanelId,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
): void {
  savePanelLayoutEntry(panelId, null, storage);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<{ panelId: UiPanelId }>(UI_PANEL_RESET_EVENT, {
        detail: { panelId },
      }),
    );
  }
}
