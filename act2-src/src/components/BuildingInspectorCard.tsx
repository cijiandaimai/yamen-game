import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flame,
  Hammer,
  Palette,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  PlaqueType,
  RenderBuildingModel,
  RoofPaintStyle,
  RoofType,
  WallPaintStyle,
} from '../types/act2';
import {
  MAX_FLOORS,
  MIN_FLOORS,
  PLAQUE_CONFIGS,
  PLAQUE_LIST,
  ROOF_LABELS,
} from '../engine/Act2Step1';
import {
  resolveRoofPaint,
  resolveWallPaint,
  ROOF_PAINT_LIST,
  ROOF_PAINT_PALETTE,
  WALL_PAINT_LIST,
  WALL_PAINT_PALETTE,
} from '../engine/Act2DioramaData';

interface BuildingInspectorCardProps {
  model: RenderBuildingModel;
  coins: number;
  infiniteCoinsMode: boolean;
  onClose: () => void;
  onRepairBuilding: (roomId: string) => void;
  onChangePlaque: (roomId: string, plaque: PlaqueType) => void;
  onChangeFloors: (roomId: string, delta: 1 | -1) => void;
  onChangeWallPaint: (roomId: string, paint: WallPaintStyle) => void;
  onChangeRoofPaint: (roomId: string, paint: RoofPaintStyle) => void;
  onChangeRoofOverride: (roomId: string, roof: RoofType | null) => void;
  onChangeStyleParams: (
    roomId: string,
    patch: { wallHeightScale?: number; windowDensity?: number; hasChimney?: boolean },
  ) => void;
  onDemolish: (roomId: string) => void;
  embedded?: boolean;
}

const ROOF_OPTIONS: Array<{ value: RoofType | 'auto'; label: string }> = [
  { value: 'auto', label: '自动' },
  { value: 'gable', label: '双坡' },
  { value: 'hip_double', label: '重檐' },
  { value: 'pyramidal', label: '攒尖' },
  { value: 'l_intersect', label: 'L交汇' },
  { value: 'shed_lean_to', label: '披屋' },
  { value: 'modern_flat', label: '平顶' },
];

const WINDOW_LABELS = ['无窗', '疏窗', '雅窗', '满窗'];

export function BuildingInspectorCard({
  model,
  coins,
  infiniteCoinsMode,
  onClose,
  onRepairBuilding,
  onChangePlaque,
  onChangeFloors,
  onChangeWallPaint,
  onChangeRoofPaint,
  onChangeRoofOverride,
  onChangeStyleParams,
  onDemolish,
  embedded = false,
}: BuildingInspectorCardProps) {
  const [confirmDemolish, setConfirmDemolish] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);

  useEffect(() => {
    setConfirmDemolish(false);
    setAppearanceOpen(false);
  }, [model.topology.roomId]);

  const {
    topology,
    meta,
    roofType,
    population,
    floorUpCost,
    floorDownRefund,
    demolishRefund,
    repairStageCost,
  } = model;
  const repairState = meta.repairState ?? 'intact';
  const isIntact = repairState === 'intact';
  const repairProgress =
    meta.repairProgress ?? (repairState === 'intact' ? 100 : repairState === 'repairing' ? 50 : 0);
  const canAffordRepair = infiniteCoinsMode || coins >= repairStageCost;

  const canFloorUp = isIntact && meta.floors < MAX_FLOORS && (infiniteCoinsMode || coins >= floorUpCost);
  const canFloorDown = meta.floors > MIN_FLOORS;
  const plaqueInfo = PLAQUE_CONFIGS[meta.plaque];
  const displayName = meta.customName || meta.plaque;
  const fullTitle = `${displayName} · ${meta.floors}层`;

  const activeWallPaint = resolveWallPaint(meta.mat, meta.wallPaint);
  const activeRoofPaint = resolveRoofPaint(meta.mat, meta.roofPaint);
  const heightScale = meta.wallHeightScale ?? 1.0;
  const windowDensity = meta.windowDensity ?? 2;
  const hasChimney =
    meta.hasChimney !== undefined
      ? meta.hasChimney
      : roofType !== 'modern_flat' && (meta.plaque === '民房' || meta.plaque === '茶馆');

  const appearanceSummary = `${ROOF_LABELS[roofType].name}·${WALL_PAINT_PALETTE[activeWallPaint].label}·${ROOF_PAINT_PALETTE[activeRoofPaint].label}`;

  return (
    <div
      data-building-inspector-compact="true"
      className={
        embedded
          ? 'space-y-1.5 text-[#2c1d11]'
          : 'xuan-card max-h-[56vh] w-full max-w-[min(78vw,300px)] overflow-y-auto rounded-2xl p-2 text-[#2c1d11] sm:max-w-[308px]'
      }
    >
      {/* Compact Header (omitted when embedded inside DraggableFloatingShell) */}
      {!embedded && (
        <div className="flex items-center justify-between gap-1.5 border-b border-[#b98a3c]/30 pb-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <div
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#d4a64a] font-serif-cn text-xs font-bold text-[#fff8ec]"
              style={{ backgroundColor: repairState === 'ruined' ? '#564c42' : plaqueInfo.plaqueBg }}
            >
              {displayName.slice(0, 1)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1">
                <h3
                  title={fullTitle}
                  className="min-w-0 flex-1 truncate font-serif-cn text-xs font-black text-[#8a1f2d]"
                >
                  {fullTitle}
                </h3>
                <span
                  className={`shrink-0 whitespace-nowrap rounded px-1 py-0.5 text-[10px] font-bold ${
                    repairState === 'ruined'
                      ? 'bg-[#8a1f2d]/15 text-[#8a1f2d]'
                      : repairState === 'repairing'
                        ? 'bg-[#c98a2e]/20 text-[#8a5210]'
                        : 'bg-[#224d3b]/15 text-[#224d3b]'
                  }`}
                >
                  {repairState === 'ruined'
                    ? '待修'
                    : repairState === 'repairing'
                      ? `修${repairProgress}%`
                      : '完好'}
                </span>
              </div>
              <p
                title={`${ROOF_LABELS[roofType].name} · ${topology.area.toFixed(1)}㎡ · 纳民 +${population}`}
                className="truncate tabular-nums text-[10px] text-[#6f5841]"
              >
                {ROOF_LABELS[roofType].name} · {topology.area.toFixed(1)}㎡ · 纳民+{population}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭建筑信息框"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#6f5841] hover:bg-[#efe1c2]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Compact Restoration Card (only when ruined or repairing) */}
      {!isIntact && (
        <div className="rounded-xl border border-[#b98a3c]/60 bg-[#fff3dd] p-2">
          <div className="flex items-center justify-between gap-1 text-[11px] font-bold text-[#8a1f2d]">
            <span className="flex min-w-0 items-center gap-1 truncate">
              <Hammer className="h-3 w-3 shrink-0" />
              <span className="truncate">
                {repairState === 'ruined' ? '失修待修缮' : '脚手架修缮中'}
              </span>
            </span>
            <span className="shrink-0 tabular-nums text-[10px] text-[#6f5841]">
              {repairProgress}%
            </span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#e4d3b0]">
            <div
              className="h-full rounded-full bg-[#8a1f2d] transition-all duration-300"
              style={{ width: `${Math.max(8, repairProgress)}%` }}
            />
          </div>
          <button
            type="button"
            data-tutorial-target="btn-repair-building"
            disabled={!canAffordRepair}
            onClick={() => onRepairBuilding(topology.roomId)}
            className="seal-btn mt-1.5 flex min-h-[40px] w-full items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-bold"
          >
            {repairState === 'ruined' ? (
              <Hammer className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="truncate tabular-nums">
              {repairState === 'ruined' ? '动工修缮' : '竣工恢复完好'} · {repairStageCost}🪙
              {infiniteCoinsMode ? '免扣' : ''}
            </span>
          </button>
        </div>
      )}

      {/* Compact Plaque Selector Strip (5 columns, >=40px touch height) */}
      <div>
        <div className="mb-1 flex items-center justify-between gap-1 text-[10px] font-semibold text-[#6f5841]">
          <span className="shrink-0">悬匾</span>
          <span title={plaqueInfo.roleDesc} className="min-w-0 truncate font-normal text-[#7a6147]">
            {plaqueInfo.roleDesc}
          </span>
        </div>
        <div className="grid grid-cols-5 gap-1">
          {PLAQUE_LIST.map((p) => {
            const active = meta.plaque === p;
            return (
              <button
                key={p}
                type="button"
                title={`${p}：${PLAQUE_CONFIGS[p].roleDesc}`}
                onClick={() => onChangePlaque(topology.roomId, p)}
                className={`flex min-h-[40px] items-center justify-center rounded-lg border px-0.5 font-serif-cn text-[11px] font-bold transition-colors ${
                  active
                    ? 'border-[#d4a64a] bg-[#8a1f2d] text-[#fff8ec]'
                    : 'border-[#b98a3c]/50 bg-[#f7ebd1] text-[#2c1d11] hover:bg-[#efe0be]'
                }`}
              >
                {p}
              </button>
            );
          })}
        </div>
      </div>

      {/* Compact Primary Action Row: Floor Up / Floor Down / Demolish (all >=40px touch targets) */}
      {!confirmDemolish ? (
        <div className="grid grid-cols-[1fr_1fr_auto] gap-1">
          <button
            type="button"
            disabled={!canFloorUp}
            onClick={() => onChangeFloors(topology.roomId, 1)}
            title={
              !isIntact
                ? '修缮完好后可加层'
                : meta.floors >= MAX_FLOORS
                  ? '已达最高 3 层'
                  : `加一层（${infiniteCoinsMode ? '测试免扣' : `-${floorUpCost}🪙`}）`
            }
            className="seal-btn flex min-h-[40px] min-w-0 items-center justify-center gap-0.5 rounded-xl px-1.5 text-[11px] font-bold"
          >
            <ArrowUp className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate tabular-nums">
              {!isIntact
                ? '待修'
                : meta.floors >= MAX_FLOORS
                  ? '满3层'
                  : infiniteCoinsMode
                    ? `加层`
                    : `加-${floorUpCost}🪙`}
            </span>
          </button>
          <button
            type="button"
            disabled={!canFloorDown}
            onClick={() => onChangeFloors(topology.roomId, -1)}
            title={
              meta.floors <= MIN_FLOORS
                ? '已为最低 1 层'
                : `降一层（${infiniteCoinsMode ? `原退${floorDownRefund}🪙` : `+${floorDownRefund}🪙`}）`
            }
            className="flex min-h-[40px] min-w-0 items-center justify-center gap-0.5 rounded-xl border border-[#b98a3c] bg-[#f7ebd1] px-1.5 text-[11px] font-bold text-[#2c1d11] transition-colors hover:bg-[#efe0be] disabled:opacity-45"
          >
            <ArrowDown className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate tabular-nums">
              {meta.floors <= MIN_FLOORS
                ? '最低1层'
                : infiniteCoinsMode
                  ? '降层'
                  : `降+${floorDownRefund}🪙`}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setConfirmDemolish(true)}
            aria-label="拆除建筑"
            title={
              infiniteCoinsMode
                ? `拆除建筑（原退 ${demolishRefund}🪙 · 测试免扣）`
                : `拆除建筑（退还 +${demolishRefund}🪙）`
            }
            className="flex min-h-[40px] min-w-[44px] items-center justify-center gap-0.5 rounded-xl border border-[#b03a2e]/45 bg-[#fff3ef] px-2 text-[11px] font-bold text-[#8a1f2d] hover:bg-[#fae2db]"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
            <span>拆</span>
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onDemolish(topology.roomId)}
            className="min-h-[40px] flex-1 rounded-xl bg-[#b03a2e] px-2 text-[11px] font-bold text-[#fff8ec]"
          >
            {infiniteCoinsMode ? '确认拆除（免扣）' : `确认拆除 +${demolishRefund}🪙`}
          </button>
          <button
            type="button"
            onClick={() => setConfirmDemolish(false)}
            className="min-h-[40px] rounded-xl border border-[#b98a3c]/60 bg-[#fff8ec] px-3 text-[11px] font-semibold text-[#6f5841]"
          >
            取消
          </button>
        </div>
      )}

      {/* Collapsible Secondary Appearance Controls (Wall Height / Window / Chimney / Roof / Paint) */}
      <div className="rounded-xl border border-[#b98a3c]/35 bg-[#f7ebd1]/55">
        <button
          type="button"
          data-building-appearance-toggle="true"
          aria-expanded={appearanceOpen}
          onClick={() => setAppearanceOpen((v) => !v)}
          className="flex min-h-[40px] w-full items-center justify-between gap-1.5 px-2 py-1 text-left transition-colors hover:bg-[#efe0be]/60"
        >
          <span className="flex min-w-0 flex-1 items-center gap-1.5">
            <Palette className="h-3.5 w-3.5 shrink-0 text-[#8a1f2d]" />
            <span className="shrink-0 text-[11px] font-bold text-[#2c1d11]">装潢色板</span>
            <span
              title={appearanceSummary}
              className="min-w-0 flex-1 truncate text-[10px] text-[#6f5841]"
            >
              {appearanceSummary}
            </span>
          </span>
          {appearanceOpen ? (
            <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#6f5841]" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#6f5841]" />
          )}
        </button>

        {appearanceOpen && (
          <div
            data-building-appearance-body="true"
            className="space-y-2 border-t border-[#b98a3c]/25 px-2 pb-2 pt-1.5"
          >
            {/* Sliders: Wall Height, Window Density & Chimney */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-semibold text-[#6f5841]">
                <span className="flex items-center gap-1">
                  <SlidersHorizontal className="h-3 w-3 text-[#8a1f2d]" />
                  墙高
                </span>
                <span className="tabular-nums font-bold text-[#2c1d11]">
                  {Math.round(heightScale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.75}
                max={1.45}
                step={0.05}
                value={heightScale}
                onChange={(e) =>
                  onChangeStyleParams(topology.roomId, { wallHeightScale: Number(e.target.value) })
                }
                className="h-2 w-full accent-[#8a1f2d]"
              />

              <div className="flex items-center justify-between text-[10px] font-semibold text-[#6f5841]">
                <span>开窗密度</span>
                <span className="tabular-nums font-bold text-[#2c1d11]">
                  {WINDOW_LABELS[windowDensity]}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={3}
                step={1}
                value={windowDensity}
                onChange={(e) =>
                  onChangeStyleParams(topology.roomId, { windowDensity: Number(e.target.value) })
                }
                className="h-2 w-full accent-[#8a1f2d]"
              />

              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold text-[#6f5841]">炊烟烟囱</span>
                <button
                  type="button"
                  onClick={() => onChangeStyleParams(topology.roomId, { hasChimney: !hasChimney })}
                  className={`flex min-h-[36px] items-center gap-1 rounded-lg border px-2 text-[11px] font-bold transition-colors ${
                    hasChimney
                      ? 'border-[#d4a64a] bg-[#8a1f2d] text-[#fff8ec]'
                      : 'border-[#b98a3c]/50 bg-[#fff8ec] text-[#6f5841]'
                  }`}
                >
                  <Flame className="h-3 w-3" />
                  <span>{hasChimney ? '炊烟袅袅' : '已收起'}</span>
                </button>
              </div>
            </div>

            {/* Roof Shape Quick Pills */}
            <div className="border-t border-[#b98a3c]/20 pt-1.5">
              <div className="mb-1 text-[10px] font-semibold text-[#6f5841]">屋顶形制</div>
              <div className="grid grid-cols-4 gap-1">
                {ROOF_OPTIONS.map((opt) => {
                  const active = (meta.roofOverride ?? 'auto') === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        onChangeRoofOverride(topology.roomId, opt.value === 'auto' ? null : opt.value)
                      }
                      className={`min-h-[34px] rounded-lg border px-1 text-[10px] font-bold transition-colors ${
                        active
                          ? 'border-[#8a1f2d] bg-[#2c1d11] text-[#fff8ec]'
                          : 'border-[#b98a3c]/45 bg-[#fff8ec] text-[#6f5841] hover:bg-[#efe0be]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Wall & Roof Swatches */}
            <div className={`space-y-1.5 border-t border-[#b98a3c]/20 pt-1.5 ${!isIntact ? 'opacity-65' : ''}`}>
              <div>
                <div className="mb-1 flex items-center justify-between gap-1 text-[10px] font-semibold text-[#6f5841]">
                  <span>墙面{!isIntact ? '（待修）' : ''}</span>
                  <span className="rounded bg-[#fff8ec]/90 px-1 py-0.5 text-[10px] font-bold text-[#8a1f2d]">
                    {WALL_PAINT_PALETTE[activeWallPaint].label}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {WALL_PAINT_LIST.map((p) => {
                    const spec = WALL_PAINT_PALETTE[p];
                    const active = activeWallPaint === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        title={isIntact ? `墙面：${spec.label}` : '请先修缮至完好'}
                        aria-label={`墙面色板：${spec.label}`}
                        aria-pressed={active}
                        onClick={() => onChangeWallPaint(topology.roomId, p)}
                        className={`h-7 w-7 shrink-0 rounded-full border-2 transition-transform ${
                          active
                            ? 'scale-110 border-[#8a1f2d] ring-2 ring-[#d4a64a]'
                            : 'border-[#b98a3c]/60 hover:scale-105'
                        }`}
                        style={{ backgroundColor: spec.swatchHex }}
                      />
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-1 text-[10px] font-semibold text-[#6f5841]">
                  <span>屋瓦{!isIntact ? '（待修）' : ''}</span>
                  <span className="rounded bg-[#fff8ec]/90 px-1 py-0.5 text-[10px] font-bold text-[#8a1f2d]">
                    {ROOF_PAINT_PALETTE[activeRoofPaint].label}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {ROOF_PAINT_LIST.map((p) => {
                    const spec = ROOF_PAINT_PALETTE[p];
                    const active = activeRoofPaint === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        title={isIntact ? `屋瓦：${spec.label}` : '请先修缮至完好'}
                        aria-label={`屋瓦色板：${spec.label}`}
                        aria-pressed={active}
                        onClick={() => onChangeRoofPaint(topology.roomId, p)}
                        className={`h-7 w-7 shrink-0 rounded-full border-2 transition-transform ${
                          active
                            ? 'scale-110 border-[#8a1f2d] ring-2 ring-[#d4a64a]'
                            : 'border-[#b98a3c]/60 hover:scale-105'
                        }`}
                        style={{ backgroundColor: spec.swatchHex }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
