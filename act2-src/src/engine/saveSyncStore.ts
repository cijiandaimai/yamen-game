import type {
  CountySaveData,
  GladeLegacyItem,
  GladeWorkspaceSave,
} from '../types/act2';
import {
  computeLegacySig,
  createDefaultCountyState,
  getAct2SigTuple,
  KEY_ACT2_SAVE,
  KEY_GLADE_LEGACY,
  KEY_GLADE_V2,
  loadCountyState,
  loadGladeWorkspace,
  sanitizeCountyPayload,
  sanitizeGladeWorkspacePayload,
  saveCountyState,
  saveGladeWorkspace,
  verifyCountySig,
} from './saveBridge';

export const SAVE_SCHEMA_VERSION = 1;
export const DEFAULT_SAVE_DEBOUNCE_MS = 6000;
export const MIN_SAVE_DEBOUNCE_MS = 5000;
export const MAX_SAVE_DEBOUNCE_MS = 15000;

export const IDB_DB_NAME = 'yamenAct2SaveDb';
export const IDB_DB_VERSION = 1;

export const KEY_UNIFIED_SAVE_LS = 'yamenAct2UnifiedSaveV1';
export const KEY_OP_QUEUE_LS = 'yamenAct2OpQueueV1';
export const KEY_BACKUPS_LS = 'yamenAct2BackupsV1';
export const KEY_META_LS = 'yamenAct2SaveMetaV1';
export const KEY_DEVICE_ID = 'yamenAct2DeviceIdV1';
export const KEY_SAVE_ID = 'yamenAct2SaveIdV1';
export const KEY_MIGRATED_FLAG = 'yamenAct2SaveMigratedV1';
export const KEY_LEGACY_RO_BACKUP = 'yamenAct2LegacyBackupRO_v1';

export const KEY_BLUEPRINTS_V1 = 'yamenAct2BlueprintsV1';
export const KEY_UI_VISIBILITY_V1 = 'yamenAct2UiVisibilityV1';
export const KEY_UI_LAYOUT_V1 = 'yamenAct2UiLayoutV1';
export const KEY_TUTORIAL_V1 = 'yamenAct2TutorialV1';
export const KEY_QUALITY_V1 = 'yamenAct2QualityV1';
export const KEY_BGM_MUTED = 'yamen_bgm_muted';
export const KEY_AUDIO_MUTED_LEGACY = 'yamenAudioMuted';
export const KEY_ACT2_MUTED_LEGACY = 'yamenAct2Muted';

export const LEGACY_MIGRATION_KEYS = [
  KEY_ACT2_SAVE,
  KEY_GLADE_V2,
  KEY_GLADE_LEGACY,
  KEY_BLUEPRINTS_V1,
  KEY_UI_VISIBILITY_V1,
  KEY_UI_LAYOUT_V1,
  KEY_TUTORIAL_V1,
  KEY_QUALITY_V1,
  KEY_BGM_MUTED,
  KEY_AUDIO_MUTED_LEGACY,
  KEY_ACT2_MUTED_LEGACY,
] as const;

export type SaveStorageBackend = 'indexeddb' | 'localStorage' | 'memory';

export interface Act2UnifiedSavePayload {
  county: CountySaveData;
  workspace: GladeWorkspaceSave;
  legacyGladeMirror: GladeLegacyItem[];
  blueprints: Record<string, unknown> | null;
  uiVisibility: Record<string, unknown> | null;
  uiLayout: Record<string, unknown> | null;
  tutorial: Record<string, unknown> | null;
  qualityTier: string | null;
  bgmMuted: boolean | null;
}

export interface Act2UnifiedSaveEnvelope {
  schemaVersion: number;
  saveId: string;
  deviceId: string;
  updatedAt: number;
  revision: number;
  dirty: boolean;
  etag?: string;
  payload: Act2UnifiedSavePayload;
}

export interface SaveOpQueueItem {
  opId: string;
  saveId: string;
  kind: 'upsert';
  revision: number;
  updatedAt: number;
  retries: number;
  nextRetryAt: number;
  lastError?: string;
}

export interface SaveBackupRecord {
  backupId: string;
  kind: 'legacy_migration_ro' | 'conflict_backup' | 'pre_import_backup';
  createdAt: number;
  readOnly: boolean;
  note: string;
  envelope?: Act2UnifiedSaveEnvelope;
  legacyKeys?: Record<string, string>;
}

export interface SaveStatusSnapshot {
  initialized: boolean;
  backend: SaveStorageBackend;
  schemaVersion: number;
  saveId: string;
  deviceId: string;
  revision: number;
  updatedAt: number;
  dirty: boolean;
  hasPendingLocalWrite: boolean;
  pendingOps: number;
  backupCount: number;
  endpointConfigured: boolean;
  syncState: 'idle' | 'local_only' | 'syncing' | 'synced' | 'conflict_merged' | 'retry_scheduled' | 'error';
  lastSyncAt: number | null;
  lastError: string | null;
  migratedLegacyKeysCount: number;
}

export interface SyncUploadResult {
  ok: boolean;
  status: number;
  etag?: string;
  conflict?: boolean;
  remoteEnvelope?: Act2UnifiedSaveEnvelope;
  retryable?: boolean;
  skipped?: boolean;
  error?: string;
}

export interface SyncDownloadResult {
  ok: boolean;
  status: number;
  envelope?: Act2UnifiedSaveEnvelope;
  etag?: string;
  skipped?: boolean;
  error?: string;
}

export interface SyncMergeResult {
  merged: Act2UnifiedSaveEnvelope;
  winner: 'local' | 'remote';
  conflictBackupEnvelope: Act2UnifiedSaveEnvelope;
  reason: string;
}

export interface SaveSyncAdapter {
  readonly endpoint: string;
  upload(
    envelope: Act2UnifiedSaveEnvelope,
    options: { expectedRevision?: number; etag?: string; signal?: AbortSignal },
  ): Promise<SyncUploadResult>;
  download(
    saveId: string,
    options?: { signal?: AbortSignal },
  ): Promise<SyncDownloadResult>;
  merge(
    local: Act2UnifiedSaveEnvelope,
    remote: Act2UnifiedSaveEnvelope,
  ): SyncMergeResult;
}

export interface SyncRunResult {
  status: 'local_only' | 'synced' | 'conflict_merged' | 'retry_scheduled' | 'noop' | 'error';
  synced: boolean;
  networkCalled: boolean;
  pendingOps: number;
  retryAfterMs?: number;
  mergedEnvelope?: Act2UnifiedSaveEnvelope;
  backupId?: string;
  reason: string;
}

export interface SaveExportBundle {
  format: 'yamen-act2-save-export';
  schemaVersion: number;
  exportedAt: number;
  envelope: Act2UnifiedSaveEnvelope;
}

export interface ImportSaveResult {
  ok: boolean;
  envelope?: Act2UnifiedSaveEnvelope;
  backupId?: string;
  migratedFromLegacy?: boolean;
  error?: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SaveStorageDriver {
  readonly backend: SaveStorageBackend;
  getEnvelope(saveId: string): Promise<Act2UnifiedSaveEnvelope | null>;
  putEnvelope(envelope: Act2UnifiedSaveEnvelope): Promise<void>;
  getAllEnvelopes(): Promise<Act2UnifiedSaveEnvelope[]>;
  getOpQueue(): Promise<SaveOpQueueItem[]>;
  replaceOpQueue(items: SaveOpQueueItem[]): Promise<void>;
  getBackups(): Promise<SaveBackupRecord[]>;
  putBackup(record: SaveBackupRecord): Promise<void>;
  getMeta<T = unknown>(key: string): Promise<T | null>;
  putMeta(key: string, value: unknown): Promise<void>;
}

const MAX_NON_RO_BACKUPS = 8;

function safeGetStorage(custom?: StorageLike): StorageLike {
  if (custom) return custom;
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      const probe = '__yamen_save_probe__';
      globalThis.localStorage.setItem(probe, '1');
      globalThis.localStorage.removeItem(probe);
      return globalThis.localStorage;
    }
  } catch {
    // Fall through to in-memory storage
  }
  const mem = new Map<string, string>();
  return {
    getItem: (k) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k, v) => {
      mem.set(k, v);
    },
    removeItem: (k) => {
      mem.delete(k);
    },
  };
}

function generateId(prefix: string): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    }
  } catch {
    // ignore
  }
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`;
}

export function getOrCreateDeviceId(storage?: StorageLike): string {
  const st = safeGetStorage(storage);
  try {
    const existing = st.getItem(KEY_DEVICE_ID);
    if (existing && existing.length >= 6) return existing;
    const created = generateId('dev');
    st.setItem(KEY_DEVICE_ID, created);
    return created;
  } catch {
    return generateId('dev');
  }
}

export function getOrCreateSaveId(storage?: StorageLike): string {
  const st = safeGetStorage(storage);
  try {
    const existing = st.getItem(KEY_SAVE_ID);
    if (existing && existing.length >= 6) return existing;
    const created = generateId('city');
    st.setItem(KEY_SAVE_ID, created);
    return created;
  } catch {
    return generateId('city');
  }
}

function safeJsonParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function parseBooleanFlag(raw: string | null): boolean | null {
  if (raw === null) return null;
  if (raw === '1' || raw === 'true') return true;
  if (raw === '0' || raw === 'false') return false;
  return null;
}

function createEmptyWorkspace(): GladeWorkspaceSave {
  return {
    version: 2,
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
    infiniteCoinsMode: false,
  };
}

function countWorkspaceEntities(ws: GladeWorkspaceSave | undefined | null): number {
  if (!ws) return 0;
  return (
    (ws.walls?.length ?? 0) +
    Object.keys(ws.buildings ?? {}).length * 4 +
    (ws.cityWalls?.length ?? 0) * 2 +
    (ws.trees?.length ?? 0) +
    (ws.props?.length ?? 0) +
    (ws.paths?.length ?? 0)
  );
}

/**
 * Unified serializer: builds a canonical, schema-versioned save envelope
 * covering buildings, county resources, progress, blueprints, UI state, and BGM preferences.
 * Strictly preserves yamenAct2's 7-field _s signature.
 */
export function serializeUnifiedSave(input: {
  saveId: string;
  deviceId: string;
  revision: number;
  dirty: boolean;
  updatedAt?: number;
  etag?: string;
  county: CountySaveData;
  workspace: GladeWorkspaceSave;
  legacyGladeMirror?: GladeLegacyItem[];
  storage?: StorageLike;
  preferencesOverride?: Partial<{
    blueprints: Record<string, unknown> | null;
    uiVisibility: Record<string, unknown> | null;
    uiLayout: Record<string, unknown> | null;
    tutorial: Record<string, unknown> | null;
    qualityTier: string | null;
    bgmMuted: boolean | null;
  }>;
}): Act2UnifiedSaveEnvelope {
  const st = safeGetStorage(input.storage);
  const sanitizedCounty = sanitizeCountyPayload(input.county) ?? createDefaultCountyState();
  const sanitizedWorkspace = sanitizeGladeWorkspacePayload(input.workspace) ?? createEmptyWorkspace();

  const blueprints =
    input.preferencesOverride && 'blueprints' in input.preferencesOverride
      ? input.preferencesOverride.blueprints ?? null
      : safeJsonParse<Record<string, unknown>>(st.getItem(KEY_BLUEPRINTS_V1));
  const uiVisibility =
    input.preferencesOverride && 'uiVisibility' in input.preferencesOverride
      ? input.preferencesOverride.uiVisibility ?? null
      : safeJsonParse<Record<string, unknown>>(st.getItem(KEY_UI_VISIBILITY_V1));
  const uiLayout =
    input.preferencesOverride && 'uiLayout' in input.preferencesOverride
      ? input.preferencesOverride.uiLayout ?? null
      : safeJsonParse<Record<string, unknown>>(st.getItem(KEY_UI_LAYOUT_V1));
  const tutorial =
    input.preferencesOverride && 'tutorial' in input.preferencesOverride
      ? input.preferencesOverride.tutorial ?? null
      : safeJsonParse<Record<string, unknown>>(st.getItem(KEY_TUTORIAL_V1));
  const qualityTier =
    input.preferencesOverride && 'qualityTier' in input.preferencesOverride
      ? input.preferencesOverride.qualityTier ?? null
      : st.getItem(KEY_QUALITY_V1);

  const bgmMuted =
    input.preferencesOverride && 'bgmMuted' in input.preferencesOverride
      ? input.preferencesOverride.bgmMuted ?? null
      : (parseBooleanFlag(st.getItem(KEY_BGM_MUTED)) ??
        parseBooleanFlag(st.getItem(KEY_ACT2_MUTED_LEGACY)) ??
        parseBooleanFlag(st.getItem(KEY_AUDIO_MUTED_LEGACY)));

  const legacyMirror = Array.isArray(input.legacyGladeMirror)
    ? input.legacyGladeMirror
    : (safeJsonParse<GladeLegacyItem[]>(st.getItem(KEY_GLADE_LEGACY)) ?? []);

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    saveId: input.saveId,
    deviceId: input.deviceId,
    updatedAt: typeof input.updatedAt === 'number' && Number.isFinite(input.updatedAt)
      ? input.updatedAt
      : Date.now(),
    revision: Math.max(1, Math.round(input.revision)),
    dirty: Boolean(input.dirty),
    ...(input.etag ? { etag: input.etag } : {}),
    payload: {
      county: sanitizedCounty,
      workspace: sanitizedWorkspace,
      legacyGladeMirror: legacyMirror,
      blueprints,
      uiVisibility,
      uiLayout,
      tutorial,
      qualityTier,
      bgmMuted,
    },
  };
}

export const MAX_IMPORT_JSON_BYTES = 15 * 1024 * 1024;

export interface UnifiedImportValidationResult {
  ok: boolean;
  envelope?: Act2UnifiedSaveEnvelope;
  migratedFromLegacy?: boolean;
  error?: string;
}

/**
 * Strictly validates an imported save JSON (ExportBundle, Act2UnifiedSaveEnvelope, or legacy yamenAct2 JSON)
 * to block corrupted, truncated, tampered, or unsupported-schema files before touching player state.
 */
export function validateUnifiedImportJson(
  raw: unknown,
  fallbackIds?: { saveId: string; deviceId: string },
): UnifiedImportValidationResult {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) {
      return { ok: false, error: '存档内容为空，请选择有效的 JSON 存档文件' };
    }
    if (trimmed.length > MAX_IMPORT_JSON_BYTES) {
      return { ok: false, error: '存档文件超过 15MB 上限，导入已取消' };
    }
    try {
      obj = JSON.parse(trimmed);
    } catch {
      return { ok: false, error: '存档 JSON 语法损坏或被截断，无法解析' };
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, error: '存档根节点格式无效（应为 JSON 对象）' };
  }

  const rec = obj as Record<string, unknown>;

  // Unwrap export bundle { format: 'yamen-act2-save-export', envelope }
  if (rec.format === 'yamen-act2-save-export') {
    if (!rec.envelope || typeof rec.envelope !== 'object' || Array.isArray(rec.envelope)) {
      return { ok: false, error: '导出存档包缺少有效的 envelope 数据' };
    }
    return validateUnifiedImportJson(rec.envelope, fallbackIds);
  }

  // Standard unified envelope
  if ('schemaVersion' in rec || 'payload' in rec) {
    const ver = rec.schemaVersion;
    if (typeof ver !== 'number' || !Number.isInteger(ver) || ver < 1 || ver > SAVE_SCHEMA_VERSION) {
      return {
        ok: false,
        error: `不支持的存档版本（schemaVersion=${String(ver)}），当前仅支持 v1`,
      };
    }
    if (!rec.payload || typeof rec.payload !== 'object' || Array.isArray(rec.payload)) {
      return { ok: false, error: '存档缺少核心 payload 数据块' };
    }
    const payload = rec.payload as Record<string, unknown>;

    // Strict county check before sanitization
    if (!payload.county || typeof payload.county !== 'object' || Array.isArray(payload.county)) {
      return { ok: false, error: '存档缺少县域经济数据（county）' };
    }
    const rawCounty = payload.county as Record<string, unknown>;
    if (
      typeof rawCounty.coins !== 'number' ||
      !Number.isFinite(rawCounty.coins) ||
      rawCounty.coins < 0 ||
      !Array.isArray(rawCounty.grid) ||
      rawCounty.grid.length !== 36
    ) {
      return { ok: false, error: '存档县域数据字段异常（金币或 6×6 网格损坏）' };
    }
    if (typeof rawCounty._s === 'string' && rawCounty._s.length > 0) {
      const countyObj = rawCounty as unknown as CountySaveData;
      if (!verifyCountySig(countyObj)) {
        return { ok: false, error: '存档县域校验签名不匹配，文件可能已损坏或被篡改' };
      }
    }

    // Strict workspace check before sanitization
    if (!payload.workspace || typeof payload.workspace !== 'object' || Array.isArray(payload.workspace)) {
      return { ok: false, error: '存档缺少沙盘营造数据（workspace）' };
    }
    const rawWs = payload.workspace as Record<string, unknown>;
    if (!Array.isArray(rawWs.walls)) {
      return { ok: false, error: '存档沙盘建筑墙体数据损坏（walls 非数组）' };
    }
    const optionalArrayKeys = [
      'trees',
      'cityWalls',
      'cityGates',
      'paths',
      'props',
      'terrainStamps',
      'extraCityTowers',
    ] as const;
    for (const k of optionalArrayKeys) {
      if (rawWs[k] !== undefined && !Array.isArray(rawWs[k])) {
        return { ok: false, error: `存档沙盘字段 ${k} 格式损坏，导入已阻止` };
      }
    }
    // Guard against corrupted/NaN wall coordinates
    if (rawWs.walls.length > 0) {
      let invalidWalls = 0;
      for (const w of rawWs.walls) {
        const wr = w as Record<string, unknown> | null;
        if (
          !wr ||
          typeof wr !== 'object' ||
          typeof wr.x1 !== 'number' ||
          !Number.isFinite(wr.x1) ||
          typeof wr.z1 !== 'number' ||
          !Number.isFinite(wr.z1) ||
          typeof wr.x2 !== 'number' ||
          !Number.isFinite(wr.x2) ||
          typeof wr.z2 !== 'number' ||
          !Number.isFinite(wr.z2)
        ) {
          invalidWalls++;
        }
      }
      if (invalidWalls > 0 && invalidWalls >= rawWs.walls.length / 2) {
        return { ok: false, error: '存档建筑坐标数据损坏，为保护当前城池已阻止导入' };
      }
    }

    const county = sanitizeCountyPayload(payload.county);
    const workspace = sanitizeGladeWorkspacePayload(payload.workspace);
    if (!county || !workspace) {
      return { ok: false, error: '存档内容校验未通过，无法恢复城池数据' };
    }

    const envelope: Act2UnifiedSaveEnvelope = {
      schemaVersion: SAVE_SCHEMA_VERSION,
      saveId:
        typeof rec.saveId === 'string' && rec.saveId.trim().length > 0
          ? rec.saveId.trim()
          : (fallbackIds?.saveId ?? generateId('city')),
      deviceId:
        typeof rec.deviceId === 'string' && rec.deviceId.trim().length > 0
          ? rec.deviceId.trim()
          : (fallbackIds?.deviceId ?? generateId('dev')),
      updatedAt:
        typeof rec.updatedAt === 'number' && Number.isFinite(rec.updatedAt) && rec.updatedAt > 0
          ? rec.updatedAt
          : Date.now(),
      revision:
        typeof rec.revision === 'number' && Number.isFinite(rec.revision) && rec.revision >= 1
          ? Math.round(rec.revision)
          : 1,
      dirty: typeof rec.dirty === 'boolean' ? rec.dirty : true,
      ...(typeof rec.etag === 'string' && rec.etag.length > 0 ? { etag: rec.etag } : {}),
      payload: {
        county,
        workspace,
        legacyGladeMirror: Array.isArray(payload.legacyGladeMirror)
          ? (payload.legacyGladeMirror as GladeLegacyItem[])
          : [],
        blueprints:
          payload.blueprints && typeof payload.blueprints === 'object'
            ? (payload.blueprints as Record<string, unknown>)
            : null,
        uiVisibility:
          payload.uiVisibility && typeof payload.uiVisibility === 'object'
            ? (payload.uiVisibility as Record<string, unknown>)
            : null,
        uiLayout:
          payload.uiLayout && typeof payload.uiLayout === 'object'
            ? (payload.uiLayout as Record<string, unknown>)
            : null,
        tutorial:
          payload.tutorial && typeof payload.tutorial === 'object'
            ? (payload.tutorial as Record<string, unknown>)
            : null,
        qualityTier: typeof payload.qualityTier === 'string' ? payload.qualityTier : null,
        bgmMuted: typeof payload.bgmMuted === 'boolean' ? payload.bgmMuted : null,
      },
    };
    return { ok: true, envelope, migratedFromLegacy: false };
  }

  // Backward-compatible legacy raw yamenAct2 JSON import
  if (
    typeof rec.coins === 'number' &&
    Number.isFinite(rec.coins) &&
    rec.coins >= 0 &&
    Array.isArray(rec.grid) &&
    rec.grid.length === 36
  ) {
    if (typeof rec._s === 'string' && rec._s.length > 0) {
      if (!verifyCountySig(rec as unknown as CountySaveData)) {
        return { ok: false, error: '旧版存档校验签名不匹配，导入已阻止' };
      }
    }
    const county = sanitizeCountyPayload(rec);
    if (!county) {
      return { ok: false, error: '旧版存档数据结构不完整，无法导入' };
    }
    const envelope: Act2UnifiedSaveEnvelope = {
      schemaVersion: SAVE_SCHEMA_VERSION,
      saveId: fallbackIds?.saveId ?? generateId('city'),
      deviceId: fallbackIds?.deviceId ?? generateId('dev'),
      updatedAt: Date.now(),
      revision: 1,
      dirty: true,
      payload: {
        county,
        workspace: createEmptyWorkspace(),
        legacyGladeMirror: [],
        blueprints: null,
        uiVisibility: null,
        uiLayout: null,
        tutorial: null,
        qualityTier: null,
        bgmMuted: null,
      },
    };
    return { ok: true, envelope, migratedFromLegacy: true };
  }

  return { ok: false, error: '未识别的存档格式（请导入第二幕导出的 JSON 存档或旧版 yamenAct2 存档）' };
}

/**
 * Unified deserializer: parses an Act2UnifiedSaveEnvelope, an exported SaveExportBundle,
 * or even a legacy raw yamenAct2 JSON object (auto-upgrading it cleanly).
 */
export function deserializeUnifiedSave(
  raw: unknown,
  fallbackIds?: { saveId: string; deviceId: string },
): { envelope: Act2UnifiedSaveEnvelope; migratedFromLegacy: boolean } | null {
  const checked = validateUnifiedImportJson(raw, fallbackIds);
  if (!checked.ok || !checked.envelope) return null;
  return {
    envelope: checked.envelope,
    migratedFromLegacy: Boolean(checked.migratedFromLegacy),
  };
}

/**
 * Deterministic conflict resolution by revision + updatedAt.
 * Always produces a full conflict backup of the non-winning envelope so no city is ever lost.
 */
export function resolveSaveConflict(
  local: Act2UnifiedSaveEnvelope,
  remote: Act2UnifiedSaveEnvelope,
): SyncMergeResult {
  let winner: 'local' | 'remote';
  let reason: string;

  if (remote.revision > local.revision) {
    winner = 'remote';
    reason = `远端版本较新 (rev ${remote.revision} > ${local.revision})`;
  } else if (local.revision > remote.revision) {
    winner = 'local';
    reason = `本地版本较新 (rev ${local.revision} > ${remote.revision})`;
  } else if (remote.updatedAt > local.updatedAt) {
    winner = 'remote';
    reason = `同版本号按更新时间采用远端 (${remote.updatedAt} > ${local.updatedAt})`;
  } else {
    winner = 'local';
    reason = `同版本号按更新时间保留本地 (${local.updatedAt} >= ${remote.updatedAt})`;
  }

  const chosen = winner === 'remote' ? remote : local;
  const backupSource = winner === 'remote' ? local : remote;

  // Guard: never let an empty workspace silently wipe a populated city on same-revision ties
  const chosenEntities = countWorkspaceEntities(chosen.payload.workspace);
  const backupEntities = countWorkspaceEntities(backupSource.payload.workspace);
  let finalPayload = chosen.payload;
  if (local.revision === remote.revision && chosenEntities === 0 && backupEntities > 0) {
    finalPayload = {
      ...chosen.payload,
      workspace: backupSource.payload.workspace,
      legacyGladeMirror: backupSource.payload.legacyGladeMirror,
    };
    reason += '（已自动保留非空城池沙盘防止清空）';
  }

  const mergedCounty = sanitizeCountyPayload(finalPayload.county) ?? createDefaultCountyState();
  const merged: Act2UnifiedSaveEnvelope = {
    schemaVersion: SAVE_SCHEMA_VERSION,
    saveId: local.saveId || remote.saveId,
    deviceId: local.deviceId,
    updatedAt: Math.max(Date.now(), local.updatedAt, remote.updatedAt),
    revision: Math.max(local.revision, remote.revision) + 1,
    dirty: true,
    etag: remote.etag ?? local.etag,
    payload: {
      ...finalPayload,
      county: mergedCounty,
    },
  };

  return {
    merged,
    winner,
    conflictBackupEnvelope: JSON.parse(JSON.stringify(backupSource)) as Act2UnifiedSaveEnvelope,
    reason,
  };
}

/**
 * Pluggable HTTP optimistic-lock SyncAdapter.
 * - When endpoint is empty (default): makes ZERO network requests and stays purely local.
 * - When endpoint is configured: sends X-Save-Revision + If-Match (ETag) optimistic locks.
 */
export class HttpOptimisticSyncAdapter implements SaveSyncAdapter {
  public readonly endpoint: string;
  private readonly fetchImpl?: typeof fetch;
  private readonly extraHeaders: Record<string, string>;

  constructor(options?: {
    endpoint?: string;
    fetchImpl?: typeof fetch;
    headers?: Record<string, string>;
  }) {
    this.endpoint = (options?.endpoint ?? '').trim().replace(/\/+$/, '');
    this.fetchImpl = options?.fetchImpl;
    this.extraHeaders = options?.headers ?? {};
  }

  private getFetch(): typeof fetch | null {
    if (this.fetchImpl) return this.fetchImpl;
    if (typeof globalThis !== 'undefined' && typeof globalThis.fetch === 'function') {
      return globalThis.fetch.bind(globalThis);
    }
    return null;
  }

  async upload(
    envelope: Act2UnifiedSaveEnvelope,
    options: { expectedRevision?: number; etag?: string; signal?: AbortSignal },
  ): Promise<SyncUploadResult> {
    if (!this.endpoint) {
      return { ok: false, status: 0, skipped: true, error: 'sync_endpoint_unconfigured' };
    }
    const fetcher = this.getFetch();
    if (!fetcher) {
      return { ok: false, status: 0, retryable: true, error: 'fetch_unavailable' };
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Save-Schema-Version': String(envelope.schemaVersion),
      'X-Save-Revision': String(options.expectedRevision ?? envelope.revision),
      ...this.extraHeaders,
    };
    if (options.etag) {
      headers['If-Match'] = options.etag;
    }

    try {
      const resp = await fetcher(`${this.endpoint}/saves/${encodeURIComponent(envelope.saveId)}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(envelope),
        signal: options.signal,
      });

      const respEtag = resp.headers?.get?.('ETag') ?? resp.headers?.get?.('etag') ?? undefined;

      if (resp.status === 409 || resp.status === 412) {
        let remoteEnvelope: Act2UnifiedSaveEnvelope | undefined;
        try {
          const json = await resp.json();
          const parsed = deserializeUnifiedSave(json?.remote ?? json, {
            saveId: envelope.saveId,
            deviceId: envelope.deviceId,
          });
          if (parsed) remoteEnvelope = parsed.envelope;
        } catch {
          // Will fall back to explicit download()
        }
        return {
          ok: false,
          status: resp.status,
          conflict: true,
          remoteEnvelope,
          etag: respEtag,
          error: 'optimistic_lock_conflict',
        };
      }

      if (resp.ok) {
        let bodyEtag = respEtag;
        try {
          const json = await resp.json();
          if (typeof json?.etag === 'string' && json.etag) {
            bodyEtag = json.etag;
          }
        } catch {
          // Empty 200/204 body is valid
        }
        return {
          ok: true,
          status: resp.status,
          etag: bodyEtag,
        };
      }

      return {
        ok: false,
        status: resp.status,
        retryable: resp.status >= 500 || resp.status === 429 || resp.status === 408,
        error: `http_${resp.status}`,
      };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        retryable: true,
        error: err instanceof Error ? err.message : 'network_error',
      };
    }
  }

  async download(
    saveId: string,
    options?: { signal?: AbortSignal },
  ): Promise<SyncDownloadResult> {
    if (!this.endpoint) {
      return { ok: false, status: 0, skipped: true, error: 'sync_endpoint_unconfigured' };
    }
    const fetcher = this.getFetch();
    if (!fetcher) {
      return { ok: false, status: 0, error: 'fetch_unavailable' };
    }

    try {
      const resp = await fetcher(`${this.endpoint}/saves/${encodeURIComponent(saveId)}`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...this.extraHeaders,
        },
        signal: options?.signal,
      });
      if (!resp.ok) {
        return { ok: false, status: resp.status, error: `http_${resp.status}` };
      }
      const etag = resp.headers?.get?.('ETag') ?? resp.headers?.get?.('etag') ?? undefined;
      const json = await resp.json();
      const parsed = deserializeUnifiedSave(json, { saveId, deviceId: 'remote' });
      if (!parsed) {
        return { ok: false, status: resp.status, error: 'invalid_remote_envelope' };
      }
      if (etag && !parsed.envelope.etag) {
        parsed.envelope.etag = etag;
      }
      return {
        ok: true,
        status: resp.status,
        envelope: parsed.envelope,
        etag,
      };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        error: err instanceof Error ? err.message : 'network_error',
      };
    }
  }

  merge(local: Act2UnifiedSaveEnvelope, remote: Act2UnifiedSaveEnvelope): SyncMergeResult {
    return resolveSaveConflict(local, remote);
  }
}

class LocalStorageSaveDriver implements SaveStorageDriver {
  public readonly backend: SaveStorageBackend;
  private readonly storage: StorageLike;

  constructor(storage: StorageLike, isMemory = false) {
    this.storage = storage;
    this.backend = isMemory ? 'memory' : 'localStorage';
  }

  async getEnvelope(saveId: string): Promise<Act2UnifiedSaveEnvelope | null> {
    const raw = safeJsonParse<Record<string, Act2UnifiedSaveEnvelope>>(
      this.storage.getItem(KEY_UNIFIED_SAVE_LS),
    );
    if (!raw) return null;
    if ('schemaVersion' in raw && typeof (raw as unknown as Act2UnifiedSaveEnvelope).saveId === 'string') {
      const env = raw as unknown as Act2UnifiedSaveEnvelope;
      return !saveId || env.saveId === saveId ? env : null;
    }
    return raw[saveId] ?? Object.values(raw)[0] ?? null;
  }

  async putEnvelope(envelope: Act2UnifiedSaveEnvelope): Promise<void> {
    try {
      const existing = safeJsonParse<Record<string, Act2UnifiedSaveEnvelope>>(
        this.storage.getItem(KEY_UNIFIED_SAVE_LS),
      );
      const map: Record<string, Act2UnifiedSaveEnvelope> =
        existing && !('schemaVersion' in existing) ? existing : {};
      map[envelope.saveId] = envelope;
      this.storage.setItem(KEY_UNIFIED_SAVE_LS, JSON.stringify(map));
    } catch {
      // Ignore quota errors cleanly
    }
  }

  async getAllEnvelopes(): Promise<Act2UnifiedSaveEnvelope[]> {
    const raw = safeJsonParse<Record<string, Act2UnifiedSaveEnvelope>>(
      this.storage.getItem(KEY_UNIFIED_SAVE_LS),
    );
    if (!raw) return [];
    if ('schemaVersion' in raw) return [raw as unknown as Act2UnifiedSaveEnvelope];
    return Object.values(raw);
  }

  async getOpQueue(): Promise<SaveOpQueueItem[]> {
    const arr = safeJsonParse<SaveOpQueueItem[]>(this.storage.getItem(KEY_OP_QUEUE_LS));
    return Array.isArray(arr) ? arr : [];
  }

  async replaceOpQueue(items: SaveOpQueueItem[]): Promise<void> {
    try {
      this.storage.setItem(KEY_OP_QUEUE_LS, JSON.stringify(items));
    } catch {
      // ignore
    }
  }

  async getBackups(): Promise<SaveBackupRecord[]> {
    const arr = safeJsonParse<SaveBackupRecord[]>(this.storage.getItem(KEY_BACKUPS_LS));
    return Array.isArray(arr) ? arr : [];
  }

  async putBackup(record: SaveBackupRecord): Promise<void> {
    const existing = await this.getBackups();
    // Never overwrite an existing read-only backup with the same id
    if (record.readOnly && existing.some((b) => b.backupId === record.backupId)) {
      return;
    }
    const filtered = existing.filter((b) => b.backupId !== record.backupId);
    const roBackups = filtered.filter((b) => b.readOnly);
    const mutableBackups = filtered
      .filter((b) => !b.readOnly)
      .sort((a, b) => b.createdAt - a.createdAt);
    const next = record.readOnly
      ? [...roBackups, record, ...mutableBackups.slice(0, MAX_NON_RO_BACKUPS)]
      : [...roBackups, record, ...mutableBackups.slice(0, MAX_NON_RO_BACKUPS - 1)];
    try {
      this.storage.setItem(KEY_BACKUPS_LS, JSON.stringify(next));
    } catch {
      // ignore
    }
  }

  async getMeta<T = unknown>(key: string): Promise<T | null> {
    const map = safeJsonParse<Record<string, unknown>>(this.storage.getItem(KEY_META_LS));
    if (!map || !(key in map)) return null;
    return map[key] as T;
  }

  async putMeta(key: string, value: unknown): Promise<void> {
    const map = safeJsonParse<Record<string, unknown>>(this.storage.getItem(KEY_META_LS)) ?? {};
    map[key] = value;
    try {
      this.storage.setItem(KEY_META_LS, JSON.stringify(map));
    } catch {
      // ignore
    }
  }
}

class IndexedDbSaveDriver implements SaveStorageDriver {
  public readonly backend: SaveStorageBackend = 'indexeddb';
  private readonly db: IDBDatabase;

  constructor(db: IDBDatabase) {
    this.db = db;
  }

  static open(dbName = IDB_DB_NAME): Promise<IndexedDbSaveDriver> {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined' || !indexedDB) {
        reject(new Error('indexedDB unavailable'));
        return;
      }
      let settled = false;
      const req = indexedDB.open(dbName, IDB_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('saves')) {
          db.createObjectStore('saves', { keyPath: 'saveId' });
        }
        if (!db.objectStoreNames.contains('op_queue')) {
          db.createObjectStore('op_queue', { keyPath: 'opId' });
        }
        if (!db.objectStoreNames.contains('backups')) {
          db.createObjectStore('backups', { keyPath: 'backupId' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      };
      req.onsuccess = () => {
        if (settled) return;
        settled = true;
        resolve(new IndexedDbSaveDriver(req.result));
      };
      req.onerror = () => {
        if (settled) return;
        settled = true;
        reject(req.error ?? new Error('indexedDB open failed'));
      };
      req.onblocked = () => {
        if (settled) return;
        settled = true;
        reject(new Error('indexedDB open blocked'));
      };
    });
  }

  private runTx<T>(
    storeName: string,
    mode: IDBTransactionMode,
    fn: (store: IDBObjectStore) => IDBRequest<T> | void,
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      try {
        const tx = this.db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = fn(store);
        let resultValue: T;
        if (req) {
          req.onsuccess = () => {
            resultValue = req.result;
          };
          req.onerror = () => reject(req.error);
        }
        tx.oncomplete = () => resolve(resultValue);
        tx.onerror = () => reject(tx.error ?? new Error('idb tx error'));
        tx.onabort = () => reject(tx.error ?? new Error('idb tx aborted'));
      } catch (err) {
        reject(err);
      }
    });
  }

  async getEnvelope(saveId: string): Promise<Act2UnifiedSaveEnvelope | null> {
    const res = await this.runTx<Act2UnifiedSaveEnvelope | undefined>('saves', 'readonly', (s) =>
      s.get(saveId),
    );
    return res ?? null;
  }

  async putEnvelope(envelope: Act2UnifiedSaveEnvelope): Promise<void> {
    await this.runTx('saves', 'readwrite', (s) => s.put(envelope));
  }

  async getAllEnvelopes(): Promise<Act2UnifiedSaveEnvelope[]> {
    const res = await this.runTx<Act2UnifiedSaveEnvelope[]>('saves', 'readonly', (s) => s.getAll());
    return Array.isArray(res) ? res : [];
  }

  async getOpQueue(): Promise<SaveOpQueueItem[]> {
    const res = await this.runTx<SaveOpQueueItem[]>('op_queue', 'readonly', (s) => s.getAll());
    return Array.isArray(res) ? res.sort((a, b) => a.updatedAt - b.updatedAt) : [];
  }

  async replaceOpQueue(items: SaveOpQueueItem[]): Promise<void> {
    await this.runTx('op_queue', 'readwrite', (s) => {
      s.clear();
      for (const item of items) {
        s.put(item);
      }
    });
  }

  async getBackups(): Promise<SaveBackupRecord[]> {
    const res = await this.runTx<SaveBackupRecord[]>('backups', 'readonly', (s) => s.getAll());
    return Array.isArray(res) ? res.sort((a, b) => b.createdAt - a.createdAt) : [];
  }

  async putBackup(record: SaveBackupRecord): Promise<void> {
    const existing = await this.getBackups();
    if (record.readOnly && existing.some((b) => b.backupId === record.backupId)) {
      return;
    }
    const mutable = existing.filter((b) => !b.readOnly && b.backupId !== record.backupId);
    const toDelete = mutable.slice(Math.max(0, MAX_NON_RO_BACKUPS - 1));
    await this.runTx('backups', 'readwrite', (s) => {
      for (const old of toDelete) {
        s.delete(old.backupId);
      }
      s.put(record);
    });
  }

  async getMeta<T = unknown>(key: string): Promise<T | null> {
    const res = await this.runTx<{ key: string; value: T } | undefined>('meta', 'readonly', (s) =>
      s.get(key),
    );
    return res ? res.value : null;
  }

  async putMeta(key: string, value: unknown): Promise<void> {
    await this.runTx('meta', 'readwrite', (s) => s.put({ key, value }));
  }
}

export interface SaveStoreOptions {
  debounceMs?: number;
  adapter?: SaveSyncAdapter;
  storage?: StorageLike;
  forceLocalStorage?: boolean;
  dbName?: string;
  autoAttachLifecycle?: boolean;
}

export interface SaveStoreInitResult {
  envelope: Act2UnifiedSaveEnvelope | null;
  migrated: boolean;
  migratedKeys: string[];
  backend: SaveStorageBackend;
  hasNewerIdbState: boolean;
}

/**
 * Pure frontend SaveStore abstraction (IndexedDB primary + automatic localStorage fallback).
 * - One-time idempotent startup migration with immutable read-only backup keys
 * - Debounced save coalescing (default 6000ms, 5-15s range) + immediate visibilitychange/pagehide flush
 * - Offline op_queue + pluggable SyncAdapter (zero network requests when endpoint is empty)
 * - Conflict resolution by revision + updatedAt with automatic conflict backup (never loses a city)
 * - JSON export / import fallback
 */
export class SaveStore {
  private driver: SaveStorageDriver;
  private readonly storage: StorageLike;
  private readonly forceLocalStorage: boolean;
  private readonly dbName: string;
  private readonly debounceMs: number;
  private adapter: SaveSyncAdapter;

  private initialized = false;
  private initPromise: Promise<SaveStoreInitResult> | null = null;
  private saveId: string;
  private deviceId: string;
  private currentEnvelope: Act2UnifiedSaveEnvelope | null = null;
  private opQueue: SaveOpQueueItem[] = [];
  private backupCount = 0;
  private migratedLegacyKeysCount = 0;

  private pendingBuilder: (() => Omit<Act2UnifiedSavePayload, 'blueprints' | 'uiVisibility' | 'uiLayout' | 'tutorial' | 'qualityTier' | 'bgmMuted'>) | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private hasPendingLocalWrite = false;

  private syncState: SaveStatusSnapshot['syncState'] = 'idle';
  private lastSyncAt: number | null = null;
  private lastError: string | null = null;
  private lifecycleAttached = false;
  private listeners = new Set<(status: SaveStatusSnapshot) => void>();

  private visibilityHandler = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      void this.flush();
    }
  };

  private pageHideHandler = (): void => {
    void this.flush();
  };

  constructor(options?: SaveStoreOptions) {
    this.storage = safeGetStorage(options?.storage);
    this.forceLocalStorage = Boolean(options?.forceLocalStorage);
    this.dbName = options?.dbName ?? IDB_DB_NAME;
    this.debounceMs =
      typeof options?.debounceMs === 'number' && Number.isFinite(options.debounceMs)
        ? Math.max(50, options.debounceMs)
        : DEFAULT_SAVE_DEBOUNCE_MS;
    this.adapter = options?.adapter ?? new HttpOptimisticSyncAdapter({ endpoint: '' });
    this.driver = new LocalStorageSaveDriver(this.storage, false);
    this.saveId = getOrCreateSaveId(this.storage);
    this.deviceId = getOrCreateDeviceId(this.storage);

    if (options?.autoAttachLifecycle !== false) {
      this.attachLifecycleListeners();
    }
  }

  public attachLifecycleListeners(): void {
    if (this.lifecycleAttached) return;
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', this.visibilityHandler);
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pagehide', this.pageHideHandler);
    }
    this.lifecycleAttached = true;
  }

  public dispose(): void {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.lifecycleAttached) {
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', this.visibilityHandler);
      }
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('pagehide', this.pageHideHandler);
      }
      this.lifecycleAttached = false;
    }
    this.listeners.clear();
  }

  public setSyncAdapter(adapter: SaveSyncAdapter): void {
    this.adapter = adapter;
    this.emitStatus();
  }

  public getStatus(): SaveStatusSnapshot {
    return {
      initialized: this.initialized,
      backend: this.driver.backend,
      schemaVersion: SAVE_SCHEMA_VERSION,
      saveId: this.saveId,
      deviceId: this.deviceId,
      revision: this.currentEnvelope?.revision ?? 0,
      updatedAt: this.currentEnvelope?.updatedAt ?? 0,
      dirty: Boolean(this.currentEnvelope?.dirty || this.hasPendingLocalWrite),
      hasPendingLocalWrite: this.hasPendingLocalWrite,
      pendingOps: this.opQueue.length,
      backupCount: this.backupCount,
      endpointConfigured: Boolean(this.adapter.endpoint.trim()),
      syncState: this.syncState,
      lastSyncAt: this.lastSyncAt,
      lastError: this.lastError,
      migratedLegacyKeysCount: this.migratedLegacyKeysCount,
    };
  }

  public subscribe(listener: (status: SaveStatusSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getStatus());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitStatus(): void {
    const snap = this.getStatus();
    for (const fn of this.listeners) {
      try {
        fn(snap);
      } catch {
        // ignore listener errors
      }
    }
  }

  /**
   * Initializes primary storage (IndexedDB with automatic localStorage fallback)
   * and executes one-time idempotent legacy migration preserving read-only backups.
   */
  public init(): Promise<SaveStoreInitResult> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.performInit();
    return this.initPromise;
  }

  private async performInit(): Promise<SaveStoreInitResult> {
    if (!this.forceLocalStorage) {
      try {
        this.driver = await IndexedDbSaveDriver.open(this.dbName);
      } catch {
        this.driver = new LocalStorageSaveDriver(this.storage, false);
      }
    } else {
      this.driver = new LocalStorageSaveDriver(this.storage, false);
    }

    const migration = await this.migrateLegacyStorageOnce();
    this.migratedLegacyKeysCount = migration.migratedKeys.length;

    let env = await this.driver.getEnvelope(this.saveId);
    if (!env) {
      const all = await this.driver.getAllEnvelopes();
      if (all.length > 0) {
        env = all.sort((a, b) => b.updatedAt - a.updatedAt)[0];
        this.saveId = env.saveId;
        try {
          this.storage.setItem(KEY_SAVE_ID, this.saveId);
        } catch {
          // ignore
        }
      }
    }

    // Reconcile with legacy localStorage if Act 1 / legacy 6x6 updated yamenAct2 externally
    let hasNewerIdbState = false;
    const rawLocalCounty = safeJsonParse<CountySaveData>(this.storage.getItem(KEY_ACT2_SAVE));
    const rawLocalGladeV2 = safeJsonParse<GladeWorkspaceSave>(this.storage.getItem(KEY_GLADE_V2));
    const lastMirroredSig = await this.driver.getMeta<string>('lastMirroredCountySig');

    if (env) {
      const localHasWorkspace = Boolean(rawLocalGladeV2 && Array.isArray(rawLocalGladeV2.walls));
      if (!localHasWorkspace && countWorkspaceEntities(env.payload.workspace) > 0) {
        // IndexedDB holds a city that localStorage no longer has -> hydrate from IDB & refresh legacy mirrors
        hasNewerIdbState = true;
        this.mirrorEnvelopeToLegacyStorage(env);
      } else if (
        rawLocalCounty &&
        verifyCountySig(rawLocalCounty) &&
        lastMirroredSig &&
        rawLocalCounty._s !== lastMirroredSig
      ) {
        // Legacy Act 1 or 6x6 modified yamenAct2 externally -> adopt updated county into unified envelope
        env = {
          ...env,
          revision: env.revision + 1,
          updatedAt: Date.now(),
          dirty: true,
          payload: {
            ...env.payload,
            county: rawLocalCounty,
          },
        };
        await this.driver.putEnvelope(env);
        await this.driver.putMeta('lastMirroredCountySig', rawLocalCounty._s ?? '');
      }
    }

    this.currentEnvelope = env;
    this.opQueue = await this.driver.getOpQueue();
    const backups = await this.driver.getBackups();
    this.backupCount = backups.length;
    this.initialized = true;
    this.syncState = this.adapter.endpoint.trim() ? 'idle' : 'local_only';
    this.emitStatus();

    return {
      envelope: env,
      migrated: migration.migrated,
      migratedKeys: migration.migratedKeys,
      backend: this.driver.backend,
      hasNewerIdbState,
    };
  }

  /**
   * One-time idempotent migration of legacy localStorage keys into SaveStore.
   * - Creates an immutable read-only backup key (`yamenAct2LegacyBackupRO_v1`) and IDB backup record
   * - NEVER deletes or corrupts original legacy keys so old saves always remain openable
   */
  private async migrateLegacyStorageOnce(): Promise<{ migrated: boolean; migratedKeys: string[] }> {
    const alreadyInDriver = await this.driver.getMeta<{ migratedAt: number; keys: string[] }>(
      'legacy_migration_v1',
    );
    const alreadyFlagged = this.storage.getItem(KEY_MIGRATED_FLAG);
    const existingEnvelope = await this.driver.getEnvelope(this.saveId);

    if (alreadyInDriver && alreadyFlagged && existingEnvelope) {
      return { migrated: false, migratedKeys: alreadyInDriver.keys ?? [] };
    }

    const legacySnapshot: Record<string, string> = {};
    const migratedKeys: string[] = [];
    for (const key of LEGACY_MIGRATION_KEYS) {
      const val = this.storage.getItem(key);
      if (val !== null) {
        legacySnapshot[key] = val;
        migratedKeys.push(key);
      }
    }

    // Write read-only backup ONCE (never overwrite if it already exists)
    if (migratedKeys.length > 0) {
      const roBackupPayload = {
        readOnly: true,
        schemaVersion: SAVE_SCHEMA_VERSION,
        createdAt: Date.now(),
        keys: legacySnapshot,
      };
      if (!this.storage.getItem(KEY_LEGACY_RO_BACKUP)) {
        try {
          this.storage.setItem(KEY_LEGACY_RO_BACKUP, JSON.stringify(roBackupPayload));
        } catch {
          // ignore quota error
        }
      }
      await this.driver.putBackup({
        backupId: 'legacy_migration_ro_v1',
        kind: 'legacy_migration_ro',
        createdAt: roBackupPayload.createdAt,
        readOnly: true,
        note: `一次性旧键只读备份（${migratedKeys.length} 项）`,
        legacyKeys: legacySnapshot,
      });

      // Normalize legacy yamenAct2Muted into shared yamen_bgm_muted if missing
      if (
        legacySnapshot[KEY_ACT2_MUTED_LEGACY] !== undefined &&
        legacySnapshot[KEY_BGM_MUTED] === undefined
      ) {
        const mutedFlag = parseBooleanFlag(legacySnapshot[KEY_ACT2_MUTED_LEGACY]);
        if (mutedFlag !== null) {
          try {
            this.storage.setItem(KEY_BGM_MUTED, mutedFlag ? '1' : '0');
          } catch {
            // ignore
          }
        }
      }
    }

    // Build initial unified envelope if none exists in primary store yet
    if (!existingEnvelope) {
      const rawAct2 = safeJsonParse<CountySaveData>(legacySnapshot[KEY_ACT2_SAVE] ?? null);
      const county =
        rawAct2 && verifyCountySig(rawAct2)
          ? rawAct2
          : (sanitizeCountyPayload(rawAct2) ?? loadCountyState().state);

      const rawV2 = safeJsonParse<GladeWorkspaceSave>(legacySnapshot[KEY_GLADE_V2] ?? null);
      const parsedWorkspace = sanitizeGladeWorkspacePayload(rawV2);
      const workspace = parsedWorkspace ?? (() => {
        const loaded = loadGladeWorkspace();
        return {
          version: 2 as const,
          walls: loaded.walls,
          buildings: loaded.buildings,
          trees: loaded.trees,
          cityWalls: loaded.cityWalls,
          cityTowers: loaded.cityTowers,
          cityGates: loaded.cityGates,
          paths: loaded.paths,
          props: loaded.props,
          terrainStamps: loaded.terrainStamps,
          timeOfDay: loaded.timeOfDay,
          season: loaded.season,
          infiniteCoinsMode: loaded.infiniteCoinsMode,
          preTestCoins: loaded.preTestCoins,
          cityTowerOverrides: loaded.cityTowerOverrides,
          extraCityTowers: loaded.extraCityTowers,
        };
      })();

      const legacyGladeMirror =
        safeJsonParse<GladeLegacyItem[]>(legacySnapshot[KEY_GLADE_LEGACY] ?? null) ?? [];

      const envelope = serializeUnifiedSave({
        saveId: this.saveId,
        deviceId: this.deviceId,
        revision: 1,
        dirty: migratedKeys.length > 0,
        county,
        workspace,
        legacyGladeMirror,
        storage: this.storage,
      });

      await this.driver.putEnvelope(envelope);
      await this.driver.putMeta('lastMirroredCountySig', county._s ?? '');

      if (migratedKeys.length > 0) {
        await this.enqueueUpsertOp(envelope);
      }
    }

    const migrationRecord = { migratedAt: Date.now(), keys: migratedKeys };
    await this.driver.putMeta('legacy_migration_v1', migrationRecord);
    if (!this.storage.getItem(KEY_MIGRATED_FLAG)) {
      try {
        this.storage.setItem(KEY_MIGRATED_FLAG, JSON.stringify(migrationRecord));
      } catch {
        // ignore
      }
    }

    return { migrated: true, migratedKeys };
  }

  public async load(): Promise<Act2UnifiedSaveEnvelope | null> {
    if (!this.initialized) {
      await this.init();
    }
    const env = await this.driver.getEnvelope(this.saveId);
    this.currentEnvelope = env;
    this.emitStatus();
    return env;
  }

  /**
   * Marks the save as dirty (pending sync / pending write) without forcing an immediate disk write.
   */
  public markDirty(): void {
    this.hasPendingLocalWrite = true;
    if (this.currentEnvelope) {
      this.currentEnvelope = {
        ...this.currentEnvelope,
        dirty: true,
      };
    }
    this.emitStatus();
  }

  /**
   * Coalesces ordinary frequent mutations over a 5–15s debounce window (default 6000ms).
   * Flushes immediately when the page enters background (`visibilitychange` / `pagehide`) or on `flush()`.
   */
  public scheduleDebouncedSave(
    builder: () => Omit<
      Act2UnifiedSavePayload,
      'blueprints' | 'uiVisibility' | 'uiLayout' | 'tutorial' | 'qualityTier' | 'bgmMuted'
    >,
    overrideDebounceMs?: number,
  ): void {
    this.pendingBuilder = builder;
    this.markDirty();

    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    const delay =
      typeof overrideDebounceMs === 'number' && Number.isFinite(overrideDebounceMs)
        ? Math.max(50, overrideDebounceMs)
        : this.debounceMs;

    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.flush();
    }, delay);
  }

  /**
   * Immediately persists a snapshot to primary storage (IndexedDB or localStorage fallback),
   * updates legacy mirrors (`yamenAct2`, `yamenGladeV2`, `yamenGlade`), and enqueues a coalesced op.
   */
  public async save(
    payloadInput: Omit<
      Act2UnifiedSavePayload,
      'blueprints' | 'uiVisibility' | 'uiLayout' | 'tutorial' | 'qualityTier' | 'bgmMuted'
    >,
    options?: { skipLegacyMirror?: boolean },
  ): Promise<Act2UnifiedSaveEnvelope> {
    if (!this.initialized) {
      await this.init();
    }
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.pendingBuilder = null;

    const nextRevision = (this.currentEnvelope?.revision ?? 0) + 1;
    const envelope = serializeUnifiedSave({
      saveId: this.saveId,
      deviceId: this.deviceId,
      revision: nextRevision,
      dirty: true,
      etag: this.currentEnvelope?.etag,
      county: payloadInput.county,
      workspace: payloadInput.workspace,
      legacyGladeMirror: payloadInput.legacyGladeMirror,
      storage: this.storage,
    });

    this.currentEnvelope = envelope;
    this.hasPendingLocalWrite = false;

    // Synchronous localStorage fallback & legacy mirror first (guards against sudden tab close)
    this.writeUnifiedLsMirror(envelope);
    if (!options?.skipLegacyMirror) {
      this.mirrorEnvelopeToLegacyStorage(envelope);
    }

    await this.driver.putEnvelope(envelope);
    await this.driver.putMeta('lastMirroredCountySig', envelope.payload.county._s ?? '');
    await this.enqueueUpsertOp(envelope);

    this.emitStatus();
    return envelope;
  }

  /**
   * Immediately flushes any pending debounced mutation (called on visibilitychange/pagehide or manual save).
   */
  public async flush(): Promise<Act2UnifiedSaveEnvelope | null> {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    const builder = this.pendingBuilder;
    this.pendingBuilder = null;

    if (!builder) {
      if (this.hasPendingLocalWrite && this.currentEnvelope) {
        this.hasPendingLocalWrite = false;
        await this.driver.putEnvelope(this.currentEnvelope);
        this.writeUnifiedLsMirror(this.currentEnvelope);
        await this.enqueueUpsertOp(this.currentEnvelope);
        this.emitStatus();
      }
      return this.currentEnvelope;
    }

    const built = builder();
    return this.save(built);
  }

  private writeUnifiedLsMirror(envelope: Act2UnifiedSaveEnvelope): void {
    try {
      const existing = safeJsonParse<Record<string, Act2UnifiedSaveEnvelope>>(
        this.storage.getItem(KEY_UNIFIED_SAVE_LS),
      );
      const map: Record<string, Act2UnifiedSaveEnvelope> =
        existing && !('schemaVersion' in existing) ? existing : {};
      map[envelope.saveId] = envelope;
      this.storage.setItem(KEY_UNIFIED_SAVE_LS, JSON.stringify(map));
    } catch {
      // ignore quota error
    }
  }

  private mirrorEnvelopeToLegacyStorage(envelope: Act2UnifiedSaveEnvelope): void {
    const { county, workspace, legacyGladeMirror, blueprints, uiVisibility, uiLayout, tutorial, qualityTier, bgmMuted } =
      envelope.payload;
    try {
      // If using default browser localStorage, also keep saveBridge mirrors & STATE_SYNC_EVENT in sync
      if (typeof localStorage !== 'undefined' && this.storage === localStorage) {
        saveCountyState(county);
        saveGladeWorkspace(
          workspace.walls,
          workspace.buildings,
          legacyGladeMirror,
          workspace.trees ?? [],
          workspace.cityWalls ?? [],
          workspace.cityTowers ?? [],
          workspace.cityGates ?? [],
          workspace.paths ?? [],
          workspace.props ?? [],
          workspace.terrainStamps ?? [],
          workspace.timeOfDay ?? 'day',
          workspace.season ?? 'spring',
          workspace.infiniteCoinsMode ?? false,
          workspace.preTestCoins,
          workspace.cityTowerOverrides,
          workspace.extraCityTowers,
        );
      } else {
        const signedCounty: CountySaveData = {
          ...county,
          _s: computeLegacySig(getAct2SigTuple(county)),
        };
        this.storage.setItem(KEY_ACT2_SAVE, JSON.stringify(signedCounty));
        this.storage.setItem(KEY_GLADE_V2, JSON.stringify(workspace));
        this.storage.setItem(KEY_GLADE_LEGACY, JSON.stringify(legacyGladeMirror));
      }

      if (blueprints) this.storage.setItem(KEY_BLUEPRINTS_V1, JSON.stringify(blueprints));
      if (uiVisibility) this.storage.setItem(KEY_UI_VISIBILITY_V1, JSON.stringify(uiVisibility));
      if (uiLayout) this.storage.setItem(KEY_UI_LAYOUT_V1, JSON.stringify(uiLayout));
      if (tutorial) this.storage.setItem(KEY_TUTORIAL_V1, JSON.stringify(tutorial));
      if (qualityTier) this.storage.setItem(KEY_QUALITY_V1, qualityTier);
      if (bgmMuted !== null) this.storage.setItem(KEY_BGM_MUTED, bgmMuted ? '1' : '0');
    } catch {
      // ignore storage quota errors
    }
  }

  private async enqueueUpsertOp(envelope: Act2UnifiedSaveEnvelope): Promise<void> {
    const existing = await this.driver.getOpQueue();
    // Coalesce pending upsert ops for the same saveId into a single latest op
    const others = existing.filter((op) => !(op.saveId === envelope.saveId && op.kind === 'upsert'));
    const nextOp: SaveOpQueueItem = {
      opId: `op_${envelope.saveId}_rev_${envelope.revision}`,
      saveId: envelope.saveId,
      kind: 'upsert',
      revision: envelope.revision,
      updatedAt: envelope.updatedAt,
      retries: 0,
      nextRetryAt: 0,
    };
    this.opQueue = [...others, nextOp];
    await this.driver.replaceOpQueue(this.opQueue);
  }

  public async getOpQueue(): Promise<SaveOpQueueItem[]> {
    if (!this.initialized) await this.init();
    this.opQueue = await this.driver.getOpQueue();
    return [...this.opQueue];
  }

  public async listBackups(): Promise<SaveBackupRecord[]> {
    if (!this.initialized) await this.init();
    const list = await this.driver.getBackups();
    this.backupCount = list.length;
    return list;
  }

  /**
   * Restores a city snapshot from a conflict or pre-import backup record.
   */
  public async restoreBackup(backupId: string): Promise<Act2UnifiedSaveEnvelope | null> {
    if (!this.initialized) await this.init();
    const backups = await this.driver.getBackups();
    const target = backups.find((b) => b.backupId === backupId);
    if (!target || !target.envelope) return null;

    const restored: Act2UnifiedSaveEnvelope = {
      ...target.envelope,
      saveId: this.saveId,
      deviceId: this.deviceId,
      revision: (this.currentEnvelope?.revision ?? target.envelope.revision) + 1,
      updatedAt: Date.now(),
      dirty: true,
    };
    this.currentEnvelope = restored;
    this.writeUnifiedLsMirror(restored);
    this.mirrorEnvelopeToLegacyStorage(restored);
    await this.driver.putEnvelope(restored);
    await this.enqueueUpsertOp(restored);
    this.emitStatus();
    return restored;
  }

  /**
   * Runs synchronization against the configured SaveSyncAdapter.
   * - When adapter.endpoint is empty (default): makes ZERO network requests and returns `local_only`.
   * - When adapter.endpoint is configured: pushes with revision/ETag optimistic lock,
   *   applies exponential backoff on transient failure, and merges conflicts with backup preservation.
   */
  public async sync(options?: { force?: boolean; signal?: AbortSignal }): Promise<SyncRunResult> {
    if (!this.initialized) {
      await this.init();
    }
    if (this.hasPendingLocalWrite) {
      await this.flush();
    }

    const endpoint = this.adapter.endpoint.trim();
    if (!endpoint) {
      this.syncState = 'local_only';
      this.lastError = null;
      this.emitStatus();
      return {
        status: 'local_only',
        synced: false,
        networkCalled: false,
        pendingOps: this.opQueue.length,
        reason: '未配置同步服务地址，当前纯本地离线运行',
      };
    }

    const envelope = this.currentEnvelope ?? (await this.driver.getEnvelope(this.saveId));
    if (!envelope) {
      return {
        status: 'noop',
        synced: true,
        networkCalled: false,
        pendingOps: 0,
        reason: '当前暂无可同步存档',
      };
    }

    const queue = await this.driver.getOpQueue();
    this.opQueue = queue;
    const op = queue.find((item) => item.saveId === envelope.saveId);
    if (!envelope.dirty && !op) {
      this.syncState = 'synced';
      this.emitStatus();
      return {
        status: 'noop',
        synced: true,
        networkCalled: false,
        pendingOps: 0,
        reason: '本地与远端版本一致，无需同步',
      };
    }

    const now = Date.now();
    if (!options?.force && op && op.nextRetryAt > now) {
      const waitMs = op.nextRetryAt - now;
      this.syncState = 'retry_scheduled';
      this.emitStatus();
      return {
        status: 'retry_scheduled',
        synced: false,
        networkCalled: false,
        pendingOps: queue.length,
        retryAfterMs: waitMs,
        reason: `处于退避重试窗口，${Math.ceil(waitMs / 1000)} 秒后重试`,
      };
    }

    this.syncState = 'syncing';
    this.lastError = null;
    this.emitStatus();

    const uploadRes = await this.adapter.upload(envelope, {
      expectedRevision: envelope.revision,
      etag: envelope.etag,
      signal: options?.signal,
    });

    if (uploadRes.ok) {
      const syncedEnv: Act2UnifiedSaveEnvelope = {
        ...envelope,
        dirty: false,
        etag: uploadRes.etag ?? envelope.etag,
      };
      this.currentEnvelope = syncedEnv;
      this.writeUnifiedLsMirror(syncedEnv);
      await this.driver.putEnvelope(syncedEnv);

      this.opQueue = queue.filter((item) => item.saveId !== envelope.saveId);
      await this.driver.replaceOpQueue(this.opQueue);

      this.syncState = 'synced';
      this.lastSyncAt = Date.now();
      this.lastError = null;
      this.emitStatus();

      return {
        status: 'synced',
        synced: true,
        networkCalled: true,
        pendingOps: this.opQueue.length,
        reason: `已同步至远端（rev ${syncedEnv.revision}）`,
      };
    }

    if (uploadRes.conflict) {
      let remoteEnv = uploadRes.remoteEnvelope;
      if (!remoteEnv) {
        const dl = await this.adapter.download(envelope.saveId, { signal: options?.signal });
        if (dl.ok && dl.envelope) {
          remoteEnv = dl.envelope;
        }
      }

      if (remoteEnv) {
        const mergeRes = this.adapter.merge(envelope, remoteEnv);
        const backupId = `conflict_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        await this.driver.putBackup({
          backupId,
          kind: 'conflict_backup',
          createdAt: Date.now(),
          readOnly: false,
          note: `同步冲突自动备份（${mergeRes.reason}）`,
          envelope: mergeRes.conflictBackupEnvelope,
        });
        const allBackups = await this.driver.getBackups();
        this.backupCount = allBackups.length;

        this.currentEnvelope = mergeRes.merged;
        this.writeUnifiedLsMirror(mergeRes.merged);
        this.mirrorEnvelopeToLegacyStorage(mergeRes.merged);
        await this.driver.putEnvelope(mergeRes.merged);
        await this.enqueueUpsertOp(mergeRes.merged);

        this.syncState = 'conflict_merged';
        this.lastError = null;
        this.emitStatus();

        return {
          status: 'conflict_merged',
          synced: false,
          networkCalled: true,
          pendingOps: this.opQueue.length,
          mergedEnvelope: mergeRes.merged,
          backupId,
          reason: `${mergeRes.reason}，已保留冲突备份`,
        };
      }
    }

    // Transient / network error -> exponential backoff retry
    const nextRetries = (op?.retries ?? 0) + 1;
    const retryAfterMs = Math.min(60_000, Math.round(1000 * Math.pow(2, nextRetries - 1)));
    const updatedOp: SaveOpQueueItem = {
      opId: op?.opId ?? `op_${envelope.saveId}_rev_${envelope.revision}`,
      saveId: envelope.saveId,
      kind: 'upsert',
      revision: envelope.revision,
      updatedAt: envelope.updatedAt,
      retries: nextRetries,
      nextRetryAt: Date.now() + retryAfterMs,
      lastError: uploadRes.error ?? 'sync_failed',
    };
    this.opQueue = [...queue.filter((item) => item.saveId !== envelope.saveId), updatedOp];
    await this.driver.replaceOpQueue(this.opQueue);

    this.syncState = 'retry_scheduled';
    this.lastError = uploadRes.error ?? 'sync_failed';
    this.emitStatus();

    return {
      status: 'retry_scheduled',
      synced: false,
      networkCalled: true,
      pendingOps: this.opQueue.length,
      retryAfterMs,
      reason: `同步失败（${this.lastError}），已安排指数退避重试（${Math.round(retryAfterMs / 1000)}s）`,
    };
  }

  /**
   * Exports the latest unified save envelope as formatted JSON for manual backup / transfer.
   */
  public async exportJson(): Promise<string> {
    if (!this.initialized) await this.init();
    if (this.hasPendingLocalWrite) {
      await this.flush();
    }
    const envelope =
      this.currentEnvelope ??
      (await this.driver.getEnvelope(this.saveId)) ??
      serializeUnifiedSave({
        saveId: this.saveId,
        deviceId: this.deviceId,
        revision: 1,
        dirty: true,
        county: loadCountyState().state,
        workspace: (() => {
          const w = loadGladeWorkspace();
          return {
            version: 2,
            walls: w.walls,
            buildings: w.buildings,
            trees: w.trees,
            cityWalls: w.cityWalls,
            cityTowers: w.cityTowers,
            cityGates: w.cityGates,
            paths: w.paths,
            props: w.props,
            terrainStamps: w.terrainStamps,
            timeOfDay: w.timeOfDay,
            season: w.season,
            infiniteCoinsMode: w.infiniteCoinsMode,
            preTestCoins: w.preTestCoins,
            cityTowerOverrides: w.cityTowerOverrides,
            extraCityTowers: w.extraCityTowers,
          };
        })(),
        storage: this.storage,
      });

    const bundle: SaveExportBundle = {
      format: 'yamen-act2-save-export',
      schemaVersion: SAVE_SCHEMA_VERSION,
      exportedAt: Date.now(),
      envelope,
    };
    return JSON.stringify(bundle, null, 2);
  }

  /**
   * Imports a save JSON (supports SaveExportBundle, raw Act2UnifiedSaveEnvelope, or legacy yamenAct2 JSON).
   * Automatically creates a pre-import backup of the current city before overwriting.
   */
  public async importJson(jsonText: string): Promise<ImportSaveResult> {
    if (!this.initialized) await this.init();
    if (this.hasPendingLocalWrite) {
      await this.flush();
    }

    const validated = validateUnifiedImportJson(jsonText, {
      saveId: this.saveId,
      deviceId: this.deviceId,
    });
    if (!validated.ok || !validated.envelope) {
      return { ok: false, error: validated.error ?? '存档文件格式无效或已损坏，无法解析' };
    }
    const parsed = {
      envelope: validated.envelope,
      migratedFromLegacy: Boolean(validated.migratedFromLegacy),
    };

    let backupId: string | undefined;
    if (this.currentEnvelope) {
      backupId = `pre_import_${Date.now()}`;
      await this.driver.putBackup({
        backupId,
        kind: 'pre_import_backup',
        createdAt: Date.now(),
        readOnly: false,
        note: '导入存档前自动保留的当前城池快照',
        envelope: JSON.parse(JSON.stringify(this.currentEnvelope)) as Act2UnifiedSaveEnvelope,
      });
    }

    const nextRevision = Math.max(
      (this.currentEnvelope?.revision ?? 0) + 1,
      parsed.envelope.revision + 1,
    );
    const importedEnvelope: Act2UnifiedSaveEnvelope = {
      ...parsed.envelope,
      saveId: this.saveId,
      deviceId: this.deviceId,
      revision: nextRevision,
      updatedAt: Date.now(),
      dirty: true,
    };

    this.currentEnvelope = importedEnvelope;
    this.hasPendingLocalWrite = false;
    this.writeUnifiedLsMirror(importedEnvelope);
    this.mirrorEnvelopeToLegacyStorage(importedEnvelope);
    await this.driver.putEnvelope(importedEnvelope);
    await this.driver.putMeta('lastMirroredCountySig', importedEnvelope.payload.county._s ?? '');
    await this.enqueueUpsertOp(importedEnvelope);

    const backups = await this.driver.getBackups();
    this.backupCount = backups.length;
    this.emitStatus();

    return {
      ok: true,
      envelope: importedEnvelope,
      backupId,
      migratedFromLegacy: parsed.migratedFromLegacy,
    };
  }
}

let singletonSaveStore: SaveStore | null = null;

export function getAct2SaveStore(): SaveStore {
  if (!singletonSaveStore) {
    singletonSaveStore = new SaveStore({
      debounceMs: DEFAULT_SAVE_DEBOUNCE_MS,
      adapter: new HttpOptimisticSyncAdapter({ endpoint: '' }),
      autoAttachLifecycle: true,
    });
  }
  return singletonSaveStore;
}
