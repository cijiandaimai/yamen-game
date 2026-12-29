import { useEffect, useState } from 'react';
import { DoorClosed, DoorOpen, Move, Trash2, X } from 'lucide-react';
import type { CityGate } from '../types/act2';
import {
  CITY_WALL_SPECS,
  computeCityGateRefund,
  DEFAULT_GATE_NAMES,
} from '../engine/Act2CityWalls';

interface CityGateInspectorCardProps {
  gate: CityGate;
  isMoving: boolean;
  infiniteCoinsMode: boolean;
  onClose: () => void;
  onRename: (gateId: string, name: string) => void;
  onToggleOpen: (gateId: string) => void;
  onStartMove: (gateId: string) => void;
  onCancelMove: () => void;
  onDemolish: (gateId: string) => void;
  embedded?: boolean;
}

export function CityGateInspectorCard({
  gate,
  isMoving,
  infiniteCoinsMode,
  onClose,
  onRename,
  onToggleOpen,
  onStartMove,
  onCancelMove,
  onDemolish,
  embedded = false,
}: CityGateInspectorCardProps) {
  const [draftName, setDraftName] = useState(gate.name);
  const [confirmDemolish, setConfirmDemolish] = useState(false);

  useEffect(() => {
    setDraftName(gate.name);
    setConfirmDemolish(false);
  }, [gate.id, gate.name]);

  const spec = CITY_WALL_SPECS[gate.mat];
  const refund = computeCityGateRefund(gate.cost);

  const commitName = () => {
    const cleaned = draftName.trim().slice(0, 6);
    if (cleaned && cleaned !== gate.name) {
      onRename(gate.id, cleaned);
    }
  };

  return (
    <div className={embedded ? 'text-[#2c1d11]' : 'xuan-card rounded-2xl p-3.5 text-[#2c1d11] shadow-xl'}>
      {/* Header (omitted when embedded inside DraggableFloatingShell) */}
      {!embedded && (
        <div className="flex items-start justify-between gap-2 border-b border-[#b98a3c]/40 pb-2">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-serif-cn text-base font-black text-[#8a1f2d]">{gate.name}</span>
              <span className="rounded border border-[#b98a3c]/60 bg-[#f7ebd1] px-1.5 py-0.5 text-[10px] font-bold text-[#6f5841]">
                {spec.label} · 歇山门楼
              </span>
            </div>
            <p className="mt-0.5 tabular-nums text-[11px] text-[#6f5841]">
              门洞宽 {gate.width.toFixed(1)}m · 状态：
              <strong className={gate.isOpen ? 'text-[#224d3b]' : 'text-[#8a1f2d]'}>
                {gate.isOpen ? '双扇敞开' : '闭门固守'}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭城门面板"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#b98a3c]/50 text-[#6f5841] hover:bg-[#efe0be]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Plaque Rename Input + Presets */}
      <div className="mt-2.5">
        <label className="text-[11px] font-bold text-[#6f5841]">城门匾额题名</label>
        <div className="mt-1 flex items-center gap-1.5">
          <input
            type="text"
            maxLength={6}
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitName();
            }}
            placeholder="如：安定门"
            className="min-h-[36px] flex-1 rounded-lg border border-[#b98a3c]/70 bg-[#fffdf8] px-2.5 text-xs font-bold text-[#2c1d11] outline-none focus:border-[#8a1f2d]"
          />
          <button
            type="button"
            onClick={commitName}
            className="seal-btn min-h-[36px] rounded-lg px-3 text-xs font-bold"
          >
            题匾
          </button>
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1">
          {DEFAULT_GATE_NAMES.slice(0, 6).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setDraftName(preset);
                onRename(gate.id, preset);
              }}
              className={`rounded-md border px-2 py-0.5 font-serif-cn text-[11px] font-semibold transition-colors ${
                gate.name === preset
                  ? 'border-[#8a1f2d] bg-[#8a1f2d] text-[#fff8ec]'
                  : 'border-[#b98a3c]/50 bg-[#fbf2dd] text-[#6f5841] hover:bg-[#efe0be]'
              }`}
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      {/* Door Open/Close + Move + Demolish Actions */}
      <div className="mt-3 grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => onToggleOpen(gate.id)}
          className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
            gate.isOpen
              ? 'border-[#8a1f2d] bg-[#8a1f2d] text-[#fff8ec]'
              : 'border-[#3c6e58] bg-[#224d3b] text-[#fff8ec]'
          }`}
        >
          {gate.isOpen ? <DoorClosed className="h-4 w-4" /> : <DoorOpen className="h-4 w-4" />}
          <span>{gate.isOpen ? '关闭城门' : '开启城门'}</span>
        </button>

        <button
          type="button"
          onClick={() => (isMoving ? onCancelMove() : onStartMove(gate.id))}
          className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
            isMoving
              ? 'border-[#8a1f2d] bg-[#2c1d11] text-[#f5d47b]'
              : 'border-[#b98a3c]/70 bg-[#f7ebd1] text-[#2c1d11] hover:bg-[#efe0be]'
          }`}
        >
          <Move className="h-3.5 w-3.5" />
          <span>{isMoving ? '取消移动' : '移动城门'}</span>
        </button>
      </div>

      <button
        type="button"
        onClick={() => {
          if (!confirmDemolish) {
            setConfirmDemolish(true);
            return;
          }
          onDemolish(gate.id);
        }}
        className={`mt-2 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
          confirmDemolish
            ? 'border-[#8a1f2d] bg-[#b03a2e] text-[#fff8ec]'
            : 'border-[#b98a3c]/50 bg-[#fbf2dd] text-[#8a1f2d] hover:bg-[#f6e4dd]'
        }`}
      >
        <Trash2 className="h-3.5 w-3.5" />
        <span>
          {confirmDemolish
            ? infiniteCoinsMode
              ? `再次点击确认拆除（原可退 ${refund}🪙 · 测试模式免扣）`
              : `再次点击确认拆除（退 ${refund}🪙 并恢复城墙）`
            : infiniteCoinsMode
              ? `拆除城门（墙段复原 · 原退 ${refund}🪙，测试模式）`
              : `拆除城门（墙段复原 · 退 ${refund}🪙）`}
        </span>
      </button>
    </div>
  );
}
