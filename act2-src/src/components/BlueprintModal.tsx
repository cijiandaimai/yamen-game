import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Compass, Crown, Lock, RotateCcw, Sparkles, X } from 'lucide-react';
import type { BlueprintAccessInfo, BlueprintDefinition } from '../data/blueprints/forbiddenCity';

interface BlueprintModalProps {
  open: boolean;
  blueprint: BlueprintDefinition;
  access: BlueprintAccessInfo;
  coins: number;
  infiniteCoinsMode: boolean;
  hasExistingContent: boolean;
  isApplying: boolean;
  onClose: () => void;
  onConfirmApply: () => void;
  onInsufficientCoins: () => void;
}

export function BlueprintModal({
  open,
  blueprint,
  access,
  coins,
  infiniteCoinsMode,
  hasExistingContent,
  isApplying,
  onClose,
  onConfirmApply,
  onInsufficientCoins,
}: BlueprintModalProps) {
  const [confirmStep, setConfirmStep] = useState(false);

  useEffect(() => {
    if (!open) {
      setConfirmStep(false);
    }
  }, [open]);

  if (!open) return null;

  const buildingCount = blueprint.items.filter((i) => i.kind === 'building').length;
  const propCount = blueprint.items.filter((i) => i.kind === 'prop').length;
  const totalWallLength = Math.round(
    blueprint.cityWalls.reduce((sum, w) => sum + Math.hypot(w.x2 - w.x1, w.z2 - w.z1), 0),
  );

  const primaryActionLabel = (() => {
    if (isApplying) return '正在铺设图纸…';
    if (access.mode === 'unlocked_free') return '免费重建微型故宫（0🪙）';
    if (access.mode === 'trial_free') return '使用第一幕体验权铺设（0🪙）';
    if (infiniteCoinsMode) return `铺设图纸 · 原价 ${access.baseCostCoins.toLocaleString()}🪙（免扣）`;
    if (access.mode === 'unlock_paid') return `解锁并铺设（-${access.effectiveCostCoins.toLocaleString()}🪙）`;
    return `金币不足（需 ${access.baseCostCoins.toLocaleString()}🪙）`;
  })();

  const handlePrimaryClick = () => {
    if (isApplying) return;
    if (!access.canApplyNow) {
      onInsufficientCoins();
      return;
    }
    setConfirmStep(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1d140c]/65 p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="blueprint-modal-title"
      onClick={() => {
        if (!isApplying) onClose();
      }}
    >
      <div
        className="xuan-card max-h-[88vh] w-full max-w-[440px] overflow-y-auto rounded-2xl p-4 text-[#2c1d11] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-[#b98a3c]/35 pb-3">
          <div className="flex items-start gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#d4a64a] bg-[#8a1f2d] text-[#f8df97]">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="blueprint-modal-title"
                className="font-serif-cn text-base font-bold text-[#8a1f2d]"
              >
                {blueprint.name}
              </h2>
              <p className="mt-0.5 text-[11px] font-medium text-[#6f5841]">{blueprint.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={isApplying}
            onClick={onClose}
            aria-label="关闭图纸窗口"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#6f5841] hover:bg-[#efe1c2] disabled:opacity-45"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Description & Orientation */}
        <p className="mt-3 text-xs leading-relaxed text-[#4f3b2a]">{blueprint.description}</p>

        {/* Clean Architectural Specs Ledger */}
        <div className="mt-3 rounded-xl border border-[#b98a3c]/35 bg-[#f7ebd1]/75 p-3">
          <div className="mb-2 flex items-center justify-between text-[11px] font-bold text-[#8a1f2d]">
            <span className="flex items-center gap-1">
              <Compass className="h-3.5 w-3.5" />
              格局与构件清单
            </span>
            <span className="tabular-nums font-semibold text-[#6f5841]">
              {blueprint.bounds.width}m × {blueprint.bounds.depth}m · 坐北朝南
            </span>
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            <div className="flex items-baseline justify-between border-b border-[#b98a3c]/20 pb-1">
              <dt className="text-[#6f5841]">红墙黄瓦殿宇</dt>
              <dd className="tabular-nums font-bold text-[#2c1d11]">{buildingCount} 栋</dd>
            </div>
            <div className="flex items-baseline justify-between border-b border-[#b98a3c]/20 pb-1">
              <dt className="text-[#6f5841]">宫城墙 / 城门</dt>
              <dd className="tabular-nums font-bold text-[#2c1d11]">
                {totalWallLength}m · {blueprint.cityGates.length} 门
              </dd>
            </div>
            <div className="flex items-baseline justify-between border-b border-[#b98a3c]/20 pb-1">
              <dt className="text-[#6f5841]">宫廷与中轴饰品</dt>
              <dd className="tabular-nums font-bold text-[#2c1d11]">{propCount} 件</dd>
            </div>
            <div className="flex items-baseline justify-between border-b border-[#b98a3c]/20 pb-1">
              <dt className="text-[#6f5841]">御道 / 水系 / 古树</dt>
              <dd className="tabular-nums font-bold text-[#2c1d11]">
                {blueprint.paths.length} 路 · {blueprint.trees.length} 树
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-[11px] leading-snug text-[#6f5841]">
            含午门五凤楼、金水河三桥、太和门、三层汉白玉台基、重檐庑殿太和殿、中和殿、保和殿、体仁阁/弘义阁、东西回廊、神武门与四角重楼。
          </p>
        </div>

        {/* Unlock / Trial / Economy Status */}
        <div className="mt-3 rounded-xl border border-[#b98a3c]/40 bg-[#fff7e5] p-3 text-xs">
          {access.mode === 'unlocked_free' ? (
            <div className="flex items-start gap-2 text-[#224d3b]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-bold">已永久解锁 · 免费重建（0🪙）</div>
                <p className="mt-0.5 text-[11px] text-[#4f3b2a]">
                  {blueprint.unlockPolicy.materialDeltaNotice}
                </p>
              </div>
            </div>
          ) : access.mode === 'trial_free' ? (
            <div className="flex items-start gap-2 text-[#224d3b]">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#b87b1f]" />
              <div>
                <div className="font-bold">第一幕通关赠礼 · 免费体验 1 次（0🪙）</div>
                <p className="mt-0.5 text-[11px] text-[#4f3b2a]">
                  体验完成后如需再次重建，可花 {blueprint.unlockPolicy.unlockCostCoins.toLocaleString()}🪙 永久解锁。
                </p>
              </div>
            </div>
          ) : infiniteCoinsMode ? (
            <div className="flex items-start gap-2 text-[#8a1f2d]">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-bold">
                  永久解锁原价 {blueprint.unlockPolicy.unlockCostCoins.toLocaleString()}🪙（测试模式免扣）
                </div>
                <p className="mt-0.5 text-[11px] text-[#4f3b2a]">
                  当前处于测试模式·无限金币，直接铺设不扣减余额；切回正常经济模式后按规则计费。
                </p>
              </div>
            </div>
          ) : access.mode === 'unlock_paid' ? (
            <div className="flex items-start justify-between gap-2 text-[#2c1d11]">
              <div>
                <div className="font-bold text-[#8a1f2d]">
                  永久解锁图纸 · {blueprint.unlockPolicy.unlockCostCoins.toLocaleString()}🪙
                </div>
                <p className="mt-0.5 text-[11px] text-[#6f5841]">
                  一次解锁后永久拥有，日后可免费重建（当前余额 {coins.toLocaleString()}🪙）。
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2 text-[#8a1f2d]">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-bold">
                  金币不足（需 {blueprint.unlockPolicy.unlockCostCoins.toLocaleString()}🪙）
                </div>
                <p className="mt-0.5 text-[11px] text-[#6f5841]">
                  当前县库余额 {coins.toLocaleString()}🪙。{blueprint.unlockPolicy.trialNote}。
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Step 2: Explicit Replace Confirmation Warning */}
        {confirmStep ? (
          <div className="mt-3 rounded-xl border border-[#8a1f2d]/50 bg-[#fff1ec] p-3">
            <div className="flex items-start gap-2 text-xs font-bold text-[#8a1f2d]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div>二次确认：清空当前沙盘并铺设</div>
                <p className="mt-1 font-normal leading-relaxed text-[#4f3b2a]">
                  将清空当前沙盘{hasExistingContent ? '中已有建筑、城墙、树木与地形' : ''}并铺设《{blueprint.name}》，可通过右上角「撤销」或 Ctrl/Cmd+Z 一键恢复原状。
                </p>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                disabled={isApplying}
                onClick={() => setConfirmStep(false)}
                className="min-h-[42px] flex-1 rounded-xl border border-[#b98a3c]/60 bg-[#fff8ec] px-3 text-xs font-bold text-[#6f5841] hover:bg-[#f7ebd1] disabled:opacity-45"
              >
                取消
              </button>
              <button
                type="button"
                disabled={isApplying}
                onClick={onConfirmApply}
                className="seal-btn flex min-h-[42px] flex-[1.5] items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold disabled:opacity-55"
              >
                <Crown className="h-4 w-4" />
                <span>{isApplying ? '铺设中…' : '确认铺设'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-3.5 flex items-center gap-2">
            <button
              type="button"
              disabled={isApplying}
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-[#b98a3c]/60 bg-[#f7ebd1] px-4 text-xs font-bold text-[#6f5841] hover:bg-[#efe0be]"
            >
              稍后再看
            </button>
            <button
              type="button"
              disabled={isApplying}
              onClick={handlePrimaryClick}
              className={`flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold transition-colors ${
                access.canApplyNow
                  ? 'seal-btn'
                  : 'border border-[#b98a3c]/50 bg-[#efe0be] text-[#8a1f2d]'
              }`}
            >
              <Crown className="h-4 w-4" />
              <span>{primaryActionLabel}</span>
            </button>
          </div>
        )}

        {/* Footnote on editability & Undo */}
        <div className="mt-2.5 flex items-center justify-center gap-1.5 text-[11px] text-[#6f5841]">
          <RotateCcw className="h-3 w-3 shrink-0" />
          <span>铺设后每栋殿宇、城墙与饰品均可单独微调、拆除或一步撤销</span>
        </div>
      </div>
    </div>
  );
}
