import type { DrawTool } from '../types/act2';

export const TOOL_RAIL_STORAGE_KEY = 'yamenAct2ToolRailCollapsedV1';
export const TOOL_RAIL_NARROW_QUERY = '(max-width: 639px)';
export const TOOL_RAIL_NARROW_MAX_WIDTH = 639;

export type ToolRailViewportBucket = 'desktop' | 'narrow';

export interface ToolRailStoredPrefs {
  version: 1;
  desktop?: boolean;
  narrow?: boolean;
}

export type ToolRailModeId = 'select' | 'build' | 'paint' | 'terrain' | 'erase';

export interface ToolRailModeMeta {
  id: ToolRailModeId;
  label: string;
  accentBg: string;
  borderColor: string;
  shortcut: string;
}

export function isNarrowViewportWidth(width: number): boolean {
  return Number.isFinite(width) && width <= TOOL_RAIL_NARROW_MAX_WIDTH;
}

export function getViewportBucket(isNarrow: boolean): ToolRailViewportBucket {
  return isNarrow ? 'narrow' : 'desktop';
}

export function getDefaultToolRailCollapsed(isNarrow: boolean): boolean {
  // Desktop defaults to expanded for discoverability; narrow/mobile defaults to collapsed to keep the canvas unobstructed.
  return isNarrow;
}

export function readToolRailStoredPrefs(
  storage?: Pick<Storage, 'getItem'> | null,
): ToolRailStoredPrefs {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return { version: 1 };
  try {
    const raw = store.getItem(TOOL_RAIL_STORAGE_KEY);
    if (!raw) return { version: 1 };
    const parsed = JSON.parse(raw) as Partial<ToolRailStoredPrefs> | null;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) {
      return { version: 1 };
    }
    return {
      version: 1,
      ...(typeof parsed.desktop === 'boolean' ? { desktop: parsed.desktop } : {}),
      ...(typeof parsed.narrow === 'boolean' ? { narrow: parsed.narrow } : {}),
    };
  } catch {
    return { version: 1 };
  }
}

export function readToolRailCollapsed(
  isNarrow: boolean,
  storage?: Pick<Storage, 'getItem'> | null,
): boolean {
  const prefs = readToolRailStoredPrefs(storage);
  const bucket = getViewportBucket(isNarrow);
  if (typeof prefs[bucket] === 'boolean') {
    return prefs[bucket]!;
  }
  return getDefaultToolRailCollapsed(isNarrow);
}

export function writeToolRailCollapsed(
  isNarrow: boolean,
  collapsed: boolean,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
): ToolRailStoredPrefs {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  const existing = readToolRailStoredPrefs(store);
  const bucket = getViewportBucket(isNarrow);
  const next: ToolRailStoredPrefs = {
    ...existing,
    version: 1,
    [bucket]: Boolean(collapsed),
  };
  if (store) {
    try {
      store.setItem(TOOL_RAIL_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function resolveToolRailModeMeta(tool: DrawTool): ToolRailModeMeta {
  if (tool === 'select') {
    return {
      id: 'select',
      label: '点选',
      accentBg: 'bg-[#8a1f2d]',
      borderColor: 'border-[#d4a64a]',
      shortcut: 'V',
    };
  }
  if (
    tool === 'erase' ||
    tool === 'prop_erase' ||
    tool === 'tree_erase' ||
    tool === 'cw_erase'
  ) {
    return {
      id: 'erase',
      label: '拆改',
      accentBg: 'bg-[#b03a2e]',
      borderColor: 'border-[#d4a64a]',
      shortcut: 'E',
    };
  }
  if (tool === 'paint_wall' || tool === 'paint_roof') {
    return {
      id: 'paint',
      label: '粉刷',
      accentBg: 'bg-[#7c3e5a]',
      borderColor: 'border-[#d4a64a]',
      shortcut: 'C',
    };
  }
  if (
    tool === 'terrain_raise' ||
    tool === 'terrain_flatten' ||
    tool === 'terrain_river' ||
    tool === 'tree_single' ||
    tool === 'tree_brush' ||
    tool === 'tree_avenue'
  ) {
    return {
      id: 'terrain',
      label: '塑形',
      accentBg: 'bg-[#2f6343]',
      borderColor: 'border-[#d4a64a]',
      shortcut: '',
    };
  }
  return {
    id: 'build',
    label: '建造',
    accentBg: 'bg-[#2c1d11]',
    borderColor: 'border-[#d4a64a]',
    shortcut: 'B',
  };
}
