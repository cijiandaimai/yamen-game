import { useRef } from 'react';
import {
  Check,
  Crown,
  Download,
  GraduationCap,
  Grid2x2,
  Hammer,
  Hand,
  HardDrive,
  History,
  Infinity as InfinityIcon,
  Landmark,
  RotateCcw,
  Save,
  ScrollText,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AppMode, CountySaveData } from '../types/act2';
import { TUTORIAL_STEPS, type TutorialStepId } from '../engine/Act2TutorialState';
import type { SaveStatusSnapshot } from '../engine/saveSyncStore';

interface GovernmentDrawerProps {
  open: boolean;
  onClose: () => void;
  county: CountySaveData;
  ratingTitle: string;
  nextThreshold: number | null;
  nextTitle: string | null;
  proficiencyLv: number;
  discountPercent: number;
  totalBuildings: number;
  ruinedBuildingCount: number;
  repairingBuildingCount: number;
  cityWallLengthM: number;
  cityGateCount: number;
  enclosedAreaSqm: number;
  treeCount: number;
  coverageText: string;
  pathCount: number;
  propCount: number;
  confirmClearAll: boolean;
  confirmResetYamen: boolean;
  onSwitchMode: (mode: AppMode) => void;
  onResetRuinedYamen: () => void;
  onRepairAllBuildings: () => void;
  onOpenBlueprintModal: () => void;
  forbiddenCityStatusText: string;
  onLoadDemoCourtyard: () => void;
  onClearWorkbench: () => void;
  onResetTerrain: () => void;
  hasTerrainEdits: boolean;
  infiniteCoinsMode: boolean;
  preTestCoins: number;
  onToggleInfiniteCoinsMode: () => void;
  tutorialCompletedSteps: TutorialStepId[];
  onReplayTutorialFromStart: () => void;
  onReplayTutorialStep: (stepId: TutorialStepId) => void;
  onResetUiLayout: () => void;
  saveStatus?: SaveStatusSnapshot;
  restorableBackupCount?: number;
  onFlushSaveNow?: () => void;
  onExportSaveJson?: () => void;
  onImportSaveJson?: (jsonText: string) => void;
  onRestoreLatestBackup?: () => void;
  dockCollapsed?: boolean;
}

/**
 * Collapsible Xuan-paper Government Drawer (政务抽屉).
 * Keeps numerical tables, resource ledgers, legacy 6x6 & Act 1 modes, and touch tips
 * cleanly tucked away so the 3D county diorama stays calm and unobstructed.
 */
export function GovernmentDrawer({
  open,
  onClose,
  county,
  ratingTitle,
  nextThreshold,
  nextTitle,
  proficiencyLv,
  discountPercent,
  totalBuildings,
  ruinedBuildingCount,
  repairingBuildingCount,
  cityWallLengthM,
  cityGateCount,
  enclosedAreaSqm,
  treeCount,
  coverageText,
  pathCount,
  propCount,
  confirmClearAll,
  confirmResetYamen,
  onSwitchMode,
  onResetRuinedYamen,
  onRepairAllBuildings,
  onOpenBlueprintModal,
  forbiddenCityStatusText,
  onLoadDemoCourtyard,
  onClearWorkbench,
  onResetTerrain,
  hasTerrainEdits,
  infiniteCoinsMode,
  preTestCoins,
  onToggleInfiniteCoinsMode,
  tutorialCompletedSteps,
  onReplayTutorialFromStart,
  onReplayTutorialStep,
  onResetUiLayout,
  saveStatus,
  restorableBackupCount = 0,
  onFlushSaveNow,
  onExportSaveJson,
  onImportSaveJson,
  onRestoreLatestBackup,
  dockCollapsed = false,
}: GovernmentDrawerProps) {
  const importFileInputRef = useRef<HTMLInputElement | null>(null);
  if (!open) return null;
  const unrepairedTotal = ruinedBuildingCount + repairingBuildingCount;
  const formattedSaveTime =
    saveStatus && saveStatus.updatedAt > 0
      ? new Date(saveStatus.updatedAt).toLocaleTimeString('zh-CN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        })
      : '未记录';
  const backendLabel =
    saveStatus?.backend === 'indexeddb'
      ? 'IndexedDB'
      : saveStatus?.backend === 'localStorage'
        ? 'localStorage 回退'
        : '内存临时';
  const statusBadgeText = !saveStatus
    ? '本地已保存'
    : saveStatus.hasPendingLocalWrite
      ? '待写入（防抖合并中）'
      : saveStatus.dirty
        ? saveStatus.endpointConfigured
          ? `本地已保存 · 待同步(${saveStatus.pendingOps})`
          : '本地已保存 · 待同步'
        : '本地与云端已同步';

  // Reserve bottom clearance (safe-area aware) so bottom_dock stays 100% visible & clickable while GovernmentDrawer is open
  const bottomClearanceClass = dockCollapsed
    ? 'bottom-[calc(56px+var(--safe-bottom))] sm:bottom-[calc(58px+var(--safe-bottom))]'
    : 'bottom-[calc(166px+var(--safe-bottom))] sm:bottom-[calc(162px+var(--safe-bottom))]';
  const mobileMaxHClass = dockCollapsed
    ? 'max-h-[calc(100dvh-124px-var(--safe-top)-var(--safe-bottom))]'
    : 'max-h-[calc(100dvh-238px-var(--safe-top)-var(--safe-bottom))]';

  return (
    <div
      data-government-drawer="true"
      data-dock-clearance={dockCollapsed ? 'collapsed' : 'expanded'}
      style={{
        paddingTop: 'var(--safe-top)',
        paddingLeft: 'var(--safe-left)',
        paddingRight: 'var(--safe-right)',
      }}
      className={`pointer-events-none fixed inset-x-0 top-0 z-[38] flex items-end justify-start px-2 sm:items-stretch sm:px-0 ${bottomClearanceClass}`}
    >
      {/* Click-away backdrop restricted above bottom_dock so dock buttons remain directly clickable */}
      <button
        type="button"
        aria-label="关闭政务抽屉"
        onClick={onClose}
        className="pointer-events-auto absolute inset-0 cursor-default bg-[#1e140c]/32 backdrop-blur-[1px]"
      />

      {/* Drawer Panel (docked above bottom_dock on narrow & desktop screens; restores cleanly on close) */}
      <aside
        data-government-drawer-panel="true"
        className={`xuan-paper-bg pointer-events-auto relative z-10 flex w-full flex-col overflow-hidden rounded-2xl border-2 border-[#b98a3c] text-[#2c1d11] shadow-2xl sm:ml-3 sm:mt-[64px] sm:max-h-full sm:max-w-[364px] ${mobileMaxHClass}`}
      >
        {/* Grab handle on mobile */}
        <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-[#b98a3c]/45 sm:hidden" />

        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-[#b98a3c]/35 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#d4a64a] bg-[#8a1f2d] text-[#fff8ec]">
              <ScrollText className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-serif-cn text-base font-black text-[#8a1f2d]">县衙政务簿</h2>
              <p className="text-xs text-[#6f5841]">
                县格：{ratingTitle}
                {nextThreshold && nextTitle ? ` · 距「${nextTitle}」还需 ${Math.max(0, nextThreshold - totalBuildings)} 栋` : ' · 已臻极盛'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="收起政务簿"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#6f5841] hover:bg-[#e8d8b7]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Infinite Coins Test Mode Switch */}
          <section
            className={`rounded-2xl border p-3.5 transition-colors ${
              infiniteCoinsMode
                ? 'border-[#d4a64a] bg-[#fff5de]'
                : 'border-[#b98a3c]/40 bg-[#f7ebd1]/70'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 font-serif-cn text-sm font-black text-[#8a1f2d]">
                  <InfinityIcon className="h-4 w-4 shrink-0" />
                  <span>测试模式 · 无限金币</span>
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#6f5841]">
                  {infiniteCoinsMode
                    ? `造价照常预览并标注免扣；原余额 ${preTestCoins}🪙 已安全封存，切回正常模式立即恢复。`
                    : '当前为正常经济模式，扣费与退费实时生效；开启后可无门槛自由测试建造。'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={infiniteCoinsMode}
                aria-label="切换测试模式无限金币"
                onClick={onToggleInfiniteCoinsMode}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                  infiniteCoinsMode
                    ? 'border-[#d4a64a] bg-[#8a1f2d]'
                    : 'border-[#b98a3c]/60 bg-[#dfd0b3]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-[#fff8ec] shadow transition-transform ${
                    infiniteCoinsMode ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </section>

          {/* Treasury & Civil Stats */}
          <section>
            <h3 className="mb-2 font-serif-cn text-xs font-bold tracking-wider text-[#6f5841]">
              钱粮民籍（yamenAct2 共享存档）
            </h3>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-y border-[#b98a3c]/25 py-3 text-sm tabular-nums">
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-[#6f5841]">县库铜钱</span>
                {infiniteCoinsMode ? (
                  <span className="font-bold text-[#8a1f2d]" title={`封存原余额 ${preTestCoins}🪙`}>
                    ∞ 🪙
                  </span>
                ) : (
                  <span className="font-bold text-[#8a1f2d]">{county.coins} 🪙</span>
                )}
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-[#6f5841]">在籍百姓</span>
                <span className="font-bold">{county.pop} 人</span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-[#6f5841]">百姓民心</span>
                <span className="font-bold">{county.morale}</span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-[#6f5841]">营造熟练</span>
                <span className="font-bold">
                  Lv.{proficiencyLv}
                  {discountPercent > 0 ? ` (-${discountPercent}%)` : ''}
                </span>
              </div>
              <div className="col-span-2 flex items-center justify-between pt-1 text-xs text-[#6f5841]">
                <span>木材 {county.wood} · 石料 {county.stone} · 粮食 {county.food}</span>
                <span>第 {county.day} 日</span>
              </div>
            </div>
          </section>

          {/* County Scale Ledger */}
          <section>
            <h3 className="mb-2 font-serif-cn text-xs font-bold tracking-wider text-[#6f5841]">
              城建营缮总览（5000×5000m 地基）
            </h3>
            <div className="space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between py-1">
                <span className="text-[#6f5841]">营造房屋</span>
                <span className="font-bold">
                  {totalBuildings} 栋
                  {unrepairedTotal > 0 ? (
                    <span className="ml-1 text-[#8a1f2d]">
                      （残破 {ruinedBuildingCount} · 修缮中 {repairingBuildingCount}）
                    </span>
                  ) : (
                    totalBuildings > 0 && <span className="ml-1 text-[#224d3b]">（皆已完好）</span>
                  )}
                </span>
              </div>
              <div className="flex justify-between border-t border-[#b98a3c]/15 py-1">
                <span className="text-[#6f5841]">城垣城门</span>
                <span className="font-bold">
                  {cityWallLengthM}m · {cityGateCount} 座城门
                </span>
              </div>
              <div className="flex justify-between border-t border-[#b98a3c]/15 py-1">
                <span className="text-[#6f5841]">城墙围合面积</span>
                <span className="font-bold text-[#224d3b]">
                  {enclosedAreaSqm.toLocaleString()} ㎡
                </span>
              </div>
              <div className="flex justify-between border-t border-[#b98a3c]/15 py-1">
                <span className="text-[#6f5841]">园林树木</span>
                <span className="font-bold text-[#224d3b]">
                  {treeCount} 棵 · 绿化 {coverageText}
                </span>
              </div>
              <div className="flex justify-between border-t border-[#b98a3c]/15 py-1">
                <span className="text-[#6f5841]">石路与饰品</span>
                <span className="font-bold">
                  {pathCount} 条路 · {propCount} 件饰品
                </span>
              </div>
            </div>
          </section>

          {/* Touch Gesture Quick Guide + Replay Beginner Tutorial */}
          <section className="rounded-2xl border border-[#b98a3c]/40 bg-[#fff8ec]/90 p-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 font-serif-cn text-xs font-bold text-[#8a1f2d]">
                <GraduationCap className="h-4 w-4" />
                新手手势教学（已完成 {tutorialCompletedSteps.length}/{TUTORIAL_STEPS.length}）
              </h3>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onReplayTutorialFromStart();
                }}
                className="seal-btn min-h-[32px] rounded-lg px-2.5 text-[11px] font-bold"
              >
                重看新手教学
              </button>
            </div>
            <p className="mb-2 text-[11px] leading-relaxed text-[#6f5841]">
              可从第 1 步完整重温，或点下方任意单步体验，绝不重置县城建筑与存档进度。
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {TUTORIAL_STEPS.map((step) => {
                const done = tutorialCompletedSteps.includes(step.id);
                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onReplayTutorialStep(step.id);
                    }}
                    className={`flex min-h-[34px] items-center gap-1.5 rounded-xl border px-2 text-left text-[11px] font-bold transition-colors ${
                      done
                        ? 'border-[#3c6e58]/40 bg-[#edf6f0] text-[#224d3b] hover:bg-[#dfeee4]'
                        : 'border-[#b98a3c]/45 bg-[#f7ebd1] text-[#2c1d11] hover:bg-[#efe0be]'
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] ${
                        done ? 'bg-[#224d3b] text-[#fff8ec]' : 'bg-[#8a1f2d]/15 text-[#8a1f2d]'
                      }`}
                    >
                      {done ? <Check className="h-2.5 w-2.5" /> : step.index}
                    </span>
                    <span className="truncate">{step.title}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-3 border-t border-[#b98a3c]/25 pt-2.5">
              <h4 className="mb-1.5 flex items-center gap-1.5 font-serif-cn text-[11px] font-bold text-[#8a1f2d]">
                <Hand className="h-3.5 w-3.5" />
                常用手势速查
              </h4>
              <ul className="space-y-1 text-[11px] leading-relaxed text-[#5c4734]">
                <li>· <strong>双指锚点旋转（新）</strong>：一指按住 3D 画布不放作锚点，另一指自由滑动旋转视角（任意工具可用）</li>
                <li>· <strong>单指旋转与捏合缩放</strong>：点选态单指拖转视角；双指同时张合缩放、同向平移（桌面端左键旋转/滚轮缩放/右键平移）</li>
                <li>· <strong>工具栏拖拽与总控</strong>：按住半透明浮层边缘或「⠿」手柄拖开避让、双击复位；左上角总控可开关浮层与一键重置（位置自动持久化）</li>
                <li>· <strong>自由营造与长按移屋</strong>：单指拖地起屋/种树/画路；「点选」轻点改屋，长按房屋约 0.4 秒可整体挪位</li>
              </ul>
            </div>
          </section>

          {/* Legacy Modes & Quick County Actions */}
          <section className="space-y-2">
            <h3 className="font-serif-cn text-xs font-bold tracking-wider text-[#6f5841]">
              跨幕入口与营建工具
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSwitchMode('county_grid');
                }}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#b98a3c] bg-[#fff8ec] px-3 text-xs font-bold text-[#2c1d11] hover:bg-[#efe0be]"
              >
                <Grid2x2 className="h-4 w-4 text-[#8a1f2d]" />
                <span>6×6 传统政务</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSwitchMode('act1');
                }}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#b98a3c] bg-[#fff8ec] px-3 text-xs font-bold text-[#2c1d11] hover:bg-[#efe0be]"
              >
                <Shield className="h-4 w-4 text-[#8a1f2d]" />
                <span>第一幕挣钱</span>
              </button>
            </div>

            {unrepairedTotal > 0 && (
              <button
                type="button"
                onClick={() => {
                  onRepairAllBuildings();
                  onClose();
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#3c6e58] bg-[#224d3b] px-4 text-xs font-bold text-[#fff8ec] hover:bg-[#1a3e2f]"
              >
                <Hammer className="h-4 w-4" />
                <span>
                  一键修缮全部待修建筑（{unrepairedTotal} 栋
                  {infiniteCoinsMode ? ' · 测试模式免扣' : ''}）
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onResetRuinedYamen}
              className={`flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border px-4 text-xs font-bold transition-colors ${
                confirmResetYamen
                  ? 'border-[#8a1f2d] bg-[#8a1f2d] text-[#fff8ec]'
                  : 'border-[#b98a3c] bg-[#fff5de] text-[#8a1f2d] hover:bg-[#f7e7c2]'
              }`}
            >
              <Landmark className="h-4 w-4" />
              <span>
                {confirmResetYamen
                  ? '再点确认重置为残破县衙开局（将替换当前建筑）'
                  : '重置为残破县衙开局（坐北朝南 12 栋古衙）'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBlueprintModal();
              }}
              className="seal-btn flex min-h-[46px] w-full items-center justify-between gap-2 rounded-xl px-4 text-xs font-bold"
            >
              <span className="flex items-center gap-1.5">
                <Crown className="h-4 w-4 text-[#f8df97]" />
                <span>一键布置图纸：梦境沙盘·微型故宫</span>
              </span>
              <span className="shrink-0 rounded-md bg-[#2c1d11]/35 px-1.5 py-0.5 text-[10px] font-semibold text-[#f8df97]">
                {forbiddenCityStatusText}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onLoadDemoCourtyard();
                onClose();
              }}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#b98a3c] bg-[#fff5de] px-4 text-xs font-bold text-[#8a1f2d] hover:bg-[#f7e7c2]"
            >
              <Sparkles className="h-4 w-4" />
              <span>一键铺设示范古风县城（古建 + 城墙 + 园林 + 石路）</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onResetUiLayout();
                onClose();
              }}
              className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#b98a3c]/70 bg-[#fff8ec] px-4 text-xs font-bold text-[#6f5841] hover:bg-[#f5e7c9] hover:text-[#2c1d11]"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[#8a1f2d]" />
              <span>复位界面布局（全部浮层归位并恢复自动避让）</span>
            </button>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={!hasTerrainEdits}
                onClick={onResetTerrain}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#b98a3c]/60 bg-[#f7ebd1] px-3 text-xs font-bold text-[#6f5841] hover:bg-[#efe0be] disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>整平山水地形</span>
              </button>
              <button
                type="button"
                onClick={onClearWorkbench}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
                  confirmClearAll
                    ? 'border-[#8a1f2d] bg-[#b03a2e] text-[#fff8ec]'
                    : 'border-[#b03a2e]/40 bg-[#fff3ef] text-[#8a1f2d] hover:bg-[#fae2db]'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>
                  {confirmClearAll
                    ? '再点确认清空'
                    : infiniteCoinsMode
                      ? '清空全城（免退）'
                      : '清空全城退费'}
                </span>
              </button>
            </div>
          </section>

          {/* Local Save & Sync-Ready Fallback (pure client-side; zero server requests when endpoint empty) */}
          {saveStatus && (
            <section className="rounded-xl border border-[#b98a3c]/45 bg-[#fff8ec]/95 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <HardDrive className="h-3.5 w-3.5 text-[#8a1f2d]" />
                  <span className="text-[11px] font-bold tracking-wide text-[#6f5841]">
                    本地存档与同步就绪
                  </span>
                </div>
                <span
                  data-testid="save-sync-badge"
                  className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                    saveStatus.hasPendingLocalWrite
                      ? 'border-[#b98a3c] bg-[#fff1d0] text-[#8a5514]'
                      : saveStatus.dirty
                        ? 'border-[#3c6e58]/40 bg-[#eef7f2] text-[#224d3b]'
                        : 'border-[#3c6e58] bg-[#224d3b] text-[#fff8ec]'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      saveStatus.hasPendingLocalWrite
                        ? 'bg-[#d48a28]'
                        : saveStatus.dirty
                          ? 'bg-[#2c7a57]'
                          : 'bg-[#7ce0a8]'
                    }`}
                  />
                  <span>{statusBadgeText}</span>
                </span>
              </div>

              <div className="mb-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-[#6f5841]">
                <span>引擎：{backendLabel}</span>
                <span>版本：v{saveStatus.schemaVersion} · rev {saveStatus.revision}</span>
                <span>保存：{formattedSaveTime}</span>
                <span>队列：{saveStatus.pendingOps}</span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => onFlushSaveNow?.()}
                  className="flex min-h-[36px] items-center justify-center gap-1 rounded-lg border border-[#b98a3c]/70 bg-[#fbf0d9] px-2 text-[11px] font-bold text-[#2c1d11] hover:bg-[#f2e1bc]"
                >
                  <Save className="h-3.5 w-3.5 text-[#8a1f2d]" />
                  <span>立即保存</span>
                </button>
                <button
                  type="button"
                  onClick={() => onExportSaveJson?.()}
                  className="flex min-h-[36px] items-center justify-center gap-1 rounded-lg border border-[#b98a3c]/70 bg-[#fffdf7] px-2 text-[11px] font-bold text-[#2c1d11] hover:bg-[#f5e7c9]"
                >
                  <Download className="h-3.5 w-3.5 text-[#224d3b]" />
                  <span>导出存档</span>
                </button>
                <button
                  type="button"
                  onClick={() => importFileInputRef.current?.click()}
                  className="flex min-h-[36px] items-center justify-center gap-1 rounded-lg border border-[#b98a3c]/70 bg-[#fffdf7] px-2 text-[11px] font-bold text-[#2c1d11] hover:bg-[#f5e7c9]"
                >
                  <Upload className="h-3.5 w-3.5 text-[#8a1f2d]" />
                  <span>导入存档</span>
                </button>
                <input
                  ref={importFileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file || !onImportSaveJson) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === 'string') {
                        onImportSaveJson(reader.result);
                      }
                    };
                    reader.readAsText(file);
                  }}
                />
              </div>

              {restorableBackupCount > 0 && onRestoreLatestBackup && (
                <button
                  type="button"
                  onClick={onRestoreLatestBackup}
                  className="mt-2 flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#b98a3c]/50 bg-[#f7ebd1] px-3 text-[11px] font-semibold text-[#5b4430] hover:bg-[#efe0be]"
                >
                  <History className="h-3.5 w-3.5 text-[#8a1f2d]" />
                  <span>恢复最近备份快照（共 {restorableBackupCount} 份可恢复）</span>
                </button>
              )}

              <p className="mt-2 text-[10px] leading-relaxed text-[#7c654d]">
                当前纯本地离线运行（未连接云端服务器，不发网络请求）；切后台自动落盘，支持 JSON 导出导入兜底与旧存档无缝兼容。
              </p>
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}
