import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  FastForward,
  Hand,
  Lightbulb,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  TUTORIAL_STEPS,
  TUTORIAL_STEP_MAP,
  type TutorialPersistState,
  type TutorialStepId,
} from '../engine/Act2TutorialState';
import { useDraggablePanel } from '../utils/draggablePanel';
import { DragGripHandle, PanelEdgeHotzones } from './DraggableEdgeChrome';

export type TutorialPhase = 'closed' | 'welcome' | 'active' | 'celebrate';

/**
 * 轻量内联 SVG + CSS 合成层手势示意动画。
 * 在 `@media (prefers-reduced-motion: reduce)` 下自动静止为清晰静态图解。
 */
export function GestureAnimationSvg({
  stepId,
  compact = false,
}: {
  stepId: TutorialStepId;
  compact?: boolean;
}) {
  const sizeClass = compact ? 'h-12 w-16 shrink-0' : 'h-16 w-24 shrink-0';

  return (
    <div
      aria-hidden="true"
      className={`${sizeClass} flex items-center justify-center rounded-xl border border-[#b98a3c]/50 bg-[#f6ead0]`}
    >
      <svg viewBox="0 0 80 60" className="h-full w-full overflow-visible">
        {stepId === 'drag_panels' && (
          <>
            {/* 背景古建筑剪影（移开面板后清晰露出） */}
            <polygon points="24,33 34,21 44,33" fill="#8a1f2d" fillOpacity="0.82" />
            <rect x="27" y="33" width="14" height="11" fill="#d9c6a3" stroke="#6f5841" strokeWidth="1.1" />
            {/* 左上角总控小图标示意 */}
            <rect x="6" y="6" width="10" height="10" rx="2.5" fill="#fff8ec" stroke="#d4a64a" strokeWidth="1.3" />
            <rect x="8.3" y="8.3" width="2.2" height="2.2" fill="#8a1f2d" />
            <rect x="11.5" y="8.3" width="2.2" height="2.2" fill="#8a1f2d" />
            <rect x="8.3" y="11.5" width="2.2" height="2.2" fill="#8a1f2d" />
            <rect x="11.5" y="11.5" width="2.2" height="2.2" fill="#8a1f2d" />
            {/* 拖动轨迹箭头 */}
            <path d="M36 47 L60 47" stroke="#b98a3c" strokeWidth="1.4" strokeDasharray="2.5 2" />
            <polygon points="62,47 57,44.5 57,49.5" fill="#b98a3c" />
            {/* 可拖动半透明浮层 + ⠿ 手柄 */}
            <g className="tut-panel-slide">
              <rect
                x="18"
                y="24"
                width="26"
                height="16"
                rx="3"
                fill="#fff8ec"
                fillOpacity="0.86"
                stroke="#8a1f2d"
                strokeWidth="1.4"
                strokeDasharray="3 1.5"
              />
              {/* ⠿ 6点手柄 */}
              <circle cx="22.5" cy="29" r="0.95" fill="#8a1f2d" />
              <circle cx="25.2" cy="29" r="0.95" fill="#8a1f2d" />
              <circle cx="22.5" cy="32" r="0.95" fill="#8a1f2d" />
              <circle cx="25.2" cy="32" r="0.95" fill="#8a1f2d" />
              <circle cx="22.5" cy="35" r="0.95" fill="#8a1f2d" />
              <circle cx="25.2" cy="35" r="0.95" fill="#8a1f2d" />
              <line x1="29" y1="30" x2="40" y2="30" stroke="#6f5841" strokeWidth="1.5" strokeLinecap="round" />
              <line x1="29" y1="34" x2="37" y2="34" stroke="#b98a3c" strokeWidth="1.3" strokeLinecap="round" />
            </g>
          </>
        )}

        {stepId === 'anchor_orbit' && (
          <>
            {/* 相机球面轨迹与中心楼阁 */}
            <ellipse
              cx="42"
              cy="31"
              rx="25"
              ry="13"
              fill="none"
              stroke="#b98a3c"
              strokeWidth="1.4"
              strokeDasharray="3 2.5"
            />
            <polygon points="36,34 42,24 48,34" fill="#8a1f2d" fillOpacity="0.85" />
            <rect x="37.5" y="34" width="9" height="7" fill="#d9c6a3" stroke="#6f5841" strokeWidth="1" />
            {/* 左侧锚点指（稳稳按住不放） */}
            <g className="tut-anchor-hold">
              <circle cx="17" cy="36" r="8" fill="#8a1f2d" fillOpacity="0.14" stroke="#8a1f2d" strokeWidth="1.3" strokeDasharray="2 2" />
              <circle cx="17" cy="36" r="3.8" fill="#8a1f2d" stroke="#fff8ec" strokeWidth="1.3" />
            </g>
            {/* 右侧滑动指（自由滑动画弧驱动方位/俯仰） */}
            <path d="M46 43 Q60 36 62 20" fill="none" stroke="#224d3b" strokeWidth="1.5" strokeDasharray="2.5 2" />
            <polygon points="62,18 59,22.5 64.5,22.5" fill="#224d3b" />
            <g className="tut-anchor-slider">
              <circle cx="48" cy="41" r="6" fill="#224d3b" fillOpacity="0.2" />
              <circle cx="48" cy="41" r="3.6" fill="#224d3b" stroke="#fff8ec" strokeWidth="1.3" />
            </g>
          </>
        )}

        {stepId === 'drag_build' && (
          <>
            <path
              d="M12 46 L68 46 M18 14 L18 50 M40 14 L40 50 M62 14 L62 50"
              stroke="#b98a3c"
              strokeOpacity="0.28"
              strokeWidth="1"
            />
            <rect
              x="18"
              y="18"
              width="34"
              height="22"
              rx="2"
              fill="#8a1f2d"
              fillOpacity="0.18"
              stroke="#8a1f2d"
              strokeWidth="1.8"
              strokeDasharray="3 2"
              className="tut-drag-box"
            />
            <line
              x1="20"
              y1="20"
              x2="52"
              y2="38"
              stroke="#b98a3c"
              strokeWidth="1.5"
              strokeDasharray="2.5 2.5"
            />
            <g className="tut-drag-finger">
              <circle cx="18" cy="18" r="6" fill="#8a1f2d" fillOpacity="0.22" />
              <circle cx="18" cy="18" r="3.8" fill="#8a1f2d" stroke="#fff8ec" strokeWidth="1.4" />
            </g>
          </>
        )}

        {stepId === 'pinch_orbit' && (
          <>
            <ellipse
              cx="40"
              cy="32"
              rx="24"
              ry="13"
              fill="none"
              stroke="#b98a3c"
              strokeWidth="1.4"
              strokeDasharray="3 2.5"
            />
            <polygon points="34,35 40,26 46,35" fill="#8a1f2d" fillOpacity="0.82" />
            <rect x="35" y="35" width="10" height="7" fill="#d9c6a3" stroke="#6f5841" strokeWidth="1" />
            <g className="tut-pinch-a">
              <circle cx="29" cy="24" r="5.5" fill="#8a1f2d" fillOpacity="0.18" />
              <circle cx="29" cy="24" r="3.4" fill="#8a1f2d" stroke="#fff8ec" strokeWidth="1.2" />
            </g>
            <g className="tut-pinch-b">
              <circle cx="51" cy="39" r="5.5" fill="#224d3b" fillOpacity="0.18" />
              <circle cx="51" cy="39" r="3.4" fill="#224d3b" stroke="#fff8ec" strokeWidth="1.2" />
            </g>
          </>
        )}

        {stepId === 'long_press_move' && (
          <>
            <path
              d="M28 34 L54 28"
              stroke="#b98a3c"
              strokeWidth="1.6"
              strokeDasharray="3 2"
            />
            <polygon points="55,28 50,25 51,31" fill="#b98a3c" />
            <g className="tut-hold-house">
              <polygon points="16,32 24,23 32,32" fill="#8a1f2d" />
              <rect x="18" y="32" width="12" height="10" fill="#fff8ec" stroke="#6f5841" strokeWidth="1.2" />
            </g>
            <circle
              cx="24"
              cy="32"
              r="9"
              fill="none"
              stroke="#d4a64a"
              strokeWidth="2.2"
              className="tut-hold-ring"
            />
          </>
        )}

        {stepId === 'plant_tree' && (
          <>
            <ellipse cx="40" cy="46" rx="26" ry="7" fill="#3c6e58" fillOpacity="0.18" />
            <circle
              cx="48"
              cy="44"
              r="7"
              fill="none"
              stroke="#3c6e58"
              strokeWidth="1.8"
              className="tut-tap-ripple"
            />
            <g>
              <rect x="25" y="34" width="3" height="10" fill="#6f4e37" />
              <circle cx="26.5" cy="30" r="7" fill="#3c6e58" />
            </g>
            <g className="tut-tree-pop">
              <rect x="46.5" y="32" width="3.2" height="12" fill="#6f4e37" />
              <polygon points="40,34 48,18 56,34" fill="#224d3b" />
              <polygon points="42,27 48,15 54,27" fill="#3c6e58" />
            </g>
          </>
        )}

        {stepId === 'repair_wall' && (
          <>
            <rect x="14" y="28" width="24" height="18" fill="#8b7d6b" stroke="#5c4734" strokeWidth="1.2" />
            <path d="M21 28 L25 36 L22 46" stroke="#fff8ec" strokeWidth="1.4" fill="none" />
            <rect x="38" y="26" width="26" height="20" fill="#d9c6a3" stroke="#8a1f2d" strokeWidth="1.4" />
            <rect x="38" y="22" width="6" height="4" fill="#d9c6a3" stroke="#8a1f2d" strokeWidth="1" />
            <rect x="48" y="22" width="6" height="4" fill="#d9c6a3" stroke="#8a1f2d" strokeWidth="1" />
            <rect x="58" y="22" width="6" height="4" fill="#d9c6a3" stroke="#8a1f2d" strokeWidth="1" />
            <g className="tut-repair-pulse">
              <line x1="48" y1="30" x2="58" y2="18" stroke="#8a1f2d" strokeWidth="2.4" strokeLinecap="round" />
              <rect x="54" y="14" width="9" height="4.5" rx="1" fill="#d4a64a" stroke="#6f5841" strokeWidth="1" />
            </g>
          </>
        )}

        {stepId === 'undo_action' && (
          <>
            <circle cx="40" cy="30" r="18" fill="#fff8ec" stroke="#b98a3c" strokeWidth="1.4" />
            <g className="tut-undo-arc">
              <path
                d="M49 34 A 11 11 0 1 0 31 24"
                fill="none"
                stroke="#8a1f2d"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
              <polygon points="27,26 32,18 36,26" fill="#8a1f2d" />
            </g>
          </>
        )}
      </svg>
    </div>
  );
}

export interface SpotlightRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

function rectOverlapArea(a: SpotlightRect, b: SpotlightRect): number {
  const x0 = Math.max(a.left, b.left);
  const y0 = Math.max(a.top, b.top);
  const x1 = Math.min(a.left + a.width, b.left + b.width);
  const y1 = Math.min(a.top + a.height, b.top + b.height);
  if (x1 <= x0 || y1 <= y0) return 0;
  return (x1 - x0) * (y1 - y0);
}

/**
 * Pure collision-avoiding spotlight tooltip placement solver.
 * Evaluates above / below / right / left / corner-shifted candidates around `spotRect`,
 * strictly clamped inside the viewport and minimizing overlap with `obstacles`
 * (tutorial card, progress list, Master Control trigger/popover, bubbles).
 */
export function computeSafeSpotlightTooltipPosition(
  spotRect: SpotlightRect,
  tooltipW: number,
  tooltipH: number,
  viewportW: number,
  viewportH: number,
  obstacles: SpotlightRect[],
): { left: number; top: number; placement: 'above' | 'below' | 'right' | 'left' } {
  const pad = 10;
  const gap = 12;
  const clampX = (x: number) => Math.max(pad, Math.min(viewportW - tooltipW - pad, x));
  const clampY = (y: number) => Math.max(pad, Math.min(viewportH - tooltipH - pad, y));

  const cx = spotRect.left + spotRect.width * 0.5;
  const cy = spotRect.top + spotRect.height * 0.5;
  const preferAbove = spotRect.top > viewportH * 0.52;

  const candidates: Array<{ left: number; top: number; placement: 'above' | 'below' | 'right' | 'left'; order: number }> = [
    {
      left: clampX(cx - tooltipW * 0.5),
      top: clampY(spotRect.top - tooltipH - gap),
      placement: 'above',
      order: preferAbove ? 0 : 2,
    },
    {
      left: clampX(cx - tooltipW * 0.5),
      top: clampY(spotRect.top + spotRect.height + gap),
      placement: 'below',
      order: preferAbove ? 2 : 0,
    },
    {
      left: clampX(spotRect.left + spotRect.width + gap),
      top: clampY(cy - tooltipH * 0.5),
      placement: 'right',
      order: 1,
    },
    {
      left: clampX(spotRect.left - tooltipW - gap),
      top: clampY(cy - tooltipH * 0.5),
      placement: 'left',
      order: 1,
    },
    // Offset fallback slots along above/below edges if center is blocked
    {
      left: clampX(spotRect.left),
      top: clampY(spotRect.top - tooltipH - gap - 6),
      placement: 'above',
      order: 3,
    },
    {
      left: clampX(spotRect.left + spotRect.width - tooltipW),
      top: clampY(spotRect.top - tooltipH - gap - 6),
      placement: 'above',
      order: 3,
    },
    {
      left: clampX(spotRect.left + spotRect.width + gap),
      top: clampY(spotRect.top - tooltipH - 6),
      placement: 'right',
      order: 4,
    },
  ];

  // Add obstacle-clearing fallback slots (e.g. stacked above a wide hint bubble or shifted past its left/right edges)
  for (let i = 0; i < obstacles.length; i++) {
    const ob = obstacles[i];
    candidates.push(
      {
        left: clampX(cx - tooltipW * 0.5),
        top: clampY(ob.top - tooltipH - gap),
        placement: 'above',
        order: 5,
      },
      {
        left: clampX(cx - tooltipW * 0.5),
        top: clampY(ob.top + ob.height + gap),
        placement: 'below',
        order: 5,
      },
      {
        left: clampX(ob.left + ob.width + gap),
        top: clampY(cy - tooltipH * 0.5),
        placement: 'right',
        order: 6,
      },
      {
        left: clampX(ob.left - tooltipW - gap),
        top: clampY(cy - tooltipH * 0.5),
        placement: 'left',
        order: 6,
      },
    );
  }

  // Expand spotRect slightly as a forbidden overlap zone so tooltip never covers the highlighted handle itself
  const spotGuard: SpotlightRect = {
    left: spotRect.left - 4,
    top: spotRect.top - 4,
    width: spotRect.width + 8,
    height: spotRect.height + 8,
  };

  let best = candidates[0];
  let bestScore = Number.POSITIVE_INFINITY;

  for (const cand of candidates) {
    const box: SpotlightRect = {
      left: cand.left,
      top: cand.top,
      width: tooltipW,
      height: tooltipH,
    };
    let overlap = rectOverlapArea(box, spotGuard) * 8;
    for (let i = 0; i < obstacles.length; i++) {
      overlap += rectOverlapArea(box, obstacles[i]) * 4;
    }
    const distBias = Math.hypot(
      cand.left + tooltipW * 0.5 - cx,
      cand.top + tooltipH * 0.5 - cy,
    ) * 0.04;
    const score = overlap + cand.order * 12 + distBias;
    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  return { left: best.left, top: best.top, placement: best.placement };
}

interface GestureTutorialOverlayProps {
  phase: TutorialPhase;
  currentStepId: TutorialStepId;
  tutorialState: TutorialPersistState;
  spotlightTarget: string | null;
  spotlightLabel: string | null;
  panelDraggedDone: boolean;
  anchorOrbitUsedTouch: boolean;
  anchorOrbitDone: boolean;
  pinchZoomDone: boolean;
  pinchRotateDone: boolean;
  buildingCount: number;
  ruinedCount: number;
  historyCount: number;
  selectedRoomIsRuined: boolean;
  recentlyCompletedStep: TutorialStepId | null;
  onStartFromWelcome: () => void;
  onSkipAll: () => void;
  onSkipCurrentStep: () => void;
  onPauseForLater: () => void;
  onJumpToStep: (stepId: TutorialStepId) => void;
  onCloseCelebration: () => void;
  onRestartFromStep1: () => void;
  onQuickPrepareStep: (stepId: TutorialStepId) => void;
  hideCard?: boolean;
  hideProgress?: boolean;
}

export function GestureTutorialOverlay({
  phase,
  currentStepId,
  tutorialState,
  spotlightTarget,
  spotlightLabel,
  panelDraggedDone,
  anchorOrbitUsedTouch,
  anchorOrbitDone,
  pinchZoomDone,
  pinchRotateDone,
  buildingCount,
  ruinedCount,
  historyCount,
  selectedRoomIsRuined,
  recentlyCompletedStep,
  onStartFromWelcome,
  onSkipAll,
  onSkipCurrentStep,
  onPauseForLater,
  onJumpToStep,
  onCloseCelebration,
  onRestartFromStep1,
  onQuickPrepareStep,
  hideCard = false,
  hideProgress = false,
}: GestureTutorialOverlayProps) {
  const [checklistExpanded, setChecklistExpanded] = useState(false);
  const [spotRect, setSpotRect] = useState<SpotlightRect | null>(null);
  const [resolvedSpotLabel, setResolvedSpotLabel] = useState<string | null>(spotlightLabel);
  const [obstacleRects, setObstacleRects] = useState<SpotlightRect[]>([]);

  const tutorialCardRef = useRef<HTMLDivElement>(null);
  const tutorialProgressRef = useRef<HTMLDivElement>(null);
  const tutorialCardDrag = useDraggablePanel('tutorial_card', {
    panelRef: tutorialCardRef,
    defaultZIndex: 62,
  });
  const tutorialProgressDrag = useDraggablePanel('tutorial_progress', {
    panelRef: tutorialProgressRef,
    defaultZIndex: 61,
  });

  // 实时追踪真实 UI 控件与障碍物位置，绘制不阻挡点击的非遮罩聚焦光框与碰撞避让提示
  useEffect(() => {
    if (phase !== 'active' || !spotlightTarget) {
      setSpotRect(null);
      setResolvedSpotLabel(null);
      setObstacleRects([]);
      return;
    }

    const updateRect = () => {
      let targetKey = spotlightTarget;
      let labelText = spotlightLabel;
      if (currentStepId === 'repair_wall') {
        const commitBtn = document.querySelector<HTMLElement>(
          '[data-tutorial-target="btn-commit-citywall"]',
        );
        if (commitBtn) {
          targetKey = 'btn-commit-citywall';
          labelText = '点此确认筑成城墙';
        }
      }
      let el = document.querySelector<HTMLElement>(`[data-tutorial-target="${targetKey}"]`);
      // Step 1 (drag_panels): strictly highlight ONLY a visible ⠿ drag grip handle
      if ((!el || el.getBoundingClientRect().width <= 0) && currentStepId === 'drag_panels') {
        const grips = Array.from(document.querySelectorAll<HTMLElement>('[data-tutorial-grip="true"]'));
        el =
          grips.find((g) => {
            if (g.closest('[data-panel-id="tutorial_card"]') || g.closest('[data-panel-id="tutorial_progress"]')) {
              return false;
            }
            const gr = g.getBoundingClientRect();
            return gr.width > 0 && gr.height > 0;
          }) ??
          grips.find((g) => {
            const gr = g.getBoundingClientRect();
            return gr.width > 0 && gr.height > 0;
          }) ??
          null;
      }
      if (!el) {
        setSpotRect(null);
        setResolvedSpotLabel(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        setSpotRect(null);
        setResolvedSpotLabel(null);
        return;
      }
      setSpotRect({
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
      });
      setResolvedSpotLabel(labelText);

      // Collect live DOM obstacle rects (tutorial card, progress card, Master Control trigger & popover, hint bubbles)
      const nextObstacles: SpotlightRect[] = [];
      const pushRect = (node: HTMLElement | null) => {
        if (!node || node === el) return;
        const nr = node.getBoundingClientRect();
        if (nr.width > 0 && nr.height > 0) {
          nextObstacles.push({ left: nr.left, top: nr.top, width: nr.width, height: nr.height });
        }
      };
      pushRect(tutorialCardRef.current);
      pushRect(tutorialProgressRef.current);
      pushRect(document.querySelector<HTMLElement>('[data-tutorial-target="master-ui-trigger"]'));
      pushRect(document.querySelector<HTMLElement>('[data-fixed-master-menu="true"]'));
      pushRect(document.querySelector<HTMLElement>('[data-pre-action-bubble="true"]'));
      setObstacleRects(nextObstacles);
    };

    updateRect();
    const timer = window.setInterval(updateRect, 220);
    window.addEventListener('resize', updateRect);
    window.addEventListener('scroll', updateRect, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('resize', updateRect);
      window.removeEventListener('scroll', updateRect, true);
    };
  }, [phase, spotlightTarget, spotlightLabel, currentStepId, selectedRoomIsRuined, ruinedCount, historyCount]);

  if (phase === 'closed') return null;

  const totalSteps = TUTORIAL_STEPS.length;
  const completedCount = tutorialState.completedSteps.length;
  const stepMeta = TUTORIAL_STEP_MAP[currentStepId];
  const isCurrentDone = tutorialState.completedSteps.includes(currentStepId);

  // 1. 首次进入欢迎引导屏（最高层级 z-[70]，不被总控/气泡遮挡）
  if (phase === 'welcome') {
    return (
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#1e140c]/45 p-4">
        <div className="xuan-card w-full max-w-md rounded-2xl p-5 text-[#2c1d11]">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#d4a64a] bg-[#8a1f2d] text-[#fff8ec]">
                <Hand className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-serif-cn text-lg font-black text-[#8a1f2d]">
                  县城营造 · 新手手势教学
                </h2>
                <p className="text-xs text-[#6f5841]">
                  {totalSteps} 步掌握浮层避让、双指锚点旋转与自由营造（随时可跳过或重看）
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            {TUTORIAL_STEPS.map((s) => {
              const done = tutorialState.completedSteps.includes(s.id);
              return (
                <div
                  key={s.id}
                  className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-xs ${
                    done
                      ? 'border-[#3c6e58]/45 bg-[#ebf5ef] text-[#224d3b]'
                      : 'border-[#b98a3c]/35 bg-[#fff8ec]/90 text-[#2c1d11]'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                      done ? 'bg-[#224d3b] text-[#fff8ec]' : 'bg-[#8a1f2d]/12 text-[#8a1f2d]'
                    }`}
                  >
                    {done ? <Check className="h-3 w-3" /> : s.index}
                  </span>
                  <span className="truncate font-bold">{s.title}</span>
                </div>
              );
            })}
          </div>

          <p className="mt-3 text-xs leading-relaxed text-[#5c4734]">
            教学将在真实 3D 沙盘上进行，先教您随手拖开遮挡面板与「一指按住+另一指滑动」双指锚点旋转，再体验起屋、修缮与撤销；跳过不会锁定任何功能，也不影响存档。
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onSkipAll}
              className="min-h-[42px] rounded-xl border border-[#b98a3c]/60 bg-[#f7ebd1] px-3.5 text-xs font-bold text-[#6f5841] hover:bg-[#efe0be]"
            >
              跳过全部教学
            </button>
            <button
              type="button"
              onClick={onStartFromWelcome}
              className="seal-btn flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 text-xs font-bold"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>
                {completedCount > 0
                  ? `继续教学（已完成 ${completedCount}/${totalSteps}）`
                  : `开始 ${totalSteps} 步手势教学`}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 2. 全部完成庆祝总结卡（最高层级 z-[70]）
  if (phase === 'celebrate') {
    return (
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#1e140c]/40 p-4">
        <div className="xuan-card w-full max-w-md rounded-2xl p-5 text-[#2c1d11]">
          <div className="flex items-center gap-3">
            <div className="tut-check-pop flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-[#d4a64a] bg-[#224d3b] text-[#fff8ec]">
              <Award className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-serif-cn text-lg font-black text-[#8a1f2d]">
                营造礼成 · {totalSteps} 项手势已全部掌握
              </h2>
              <p className="text-xs text-[#6f5841]">
                浮层避让、双指锚点旋转与古风营造皆已熟练，此后不再弹出操作提醒。
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            {TUTORIAL_STEPS.map((s) => (
              <div
                key={s.id}
                className="flex items-center gap-2 rounded-xl border border-[#3c6e58]/40 bg-[#edf6f0] px-2.5 py-2 text-xs font-bold text-[#224d3b]"
              >
                <span className="tut-check-pop flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#224d3b] text-[#fff8ec]">
                  <Check className="h-3 w-3" />
                </span>
                <span>
                  {s.index}. {s.title}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onRestartFromStep1}
              className="flex min-h-[42px] items-center gap-1 rounded-xl border border-[#b98a3c]/60 bg-[#f7ebd1] px-3.5 text-xs font-bold text-[#6f5841] hover:bg-[#efe0be]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              再练一遍
            </button>
            <button
              type="button"
              onClick={onCloseCelebration}
              className="seal-btn flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 text-xs font-bold"
            >
              <span>回到县城自由营造</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. 进行中（完全不阻塞 3D 沙盘与底部工具坞操作，且教学卡保持最高层级 z-[60]）
  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 720;
  const spotMaxLabelW = Math.min(248, Math.max(156, viewportW - 24));
  const estTooltipH = resolvedSpotLabel && resolvedSpotLabel.length > 16 ? 44 : 30;
  const safeTooltipPos = spotRect
    ? computeSafeSpotlightTooltipPosition(
        spotRect,
        spotMaxLabelW,
        estTooltipH,
        viewportW,
        viewportH,
        obstacleRects,
      )
    : { left: 10, top: 10, placement: 'above' as const };
  const isGripOnlyHighlight = currentStepId === 'drag_panels';
  const ringPad = isGripOnlyHighlight ? 3 : 5;
  const cardTopZ = Math.max(62, tutorialCardDrag.zIndex + 28);
  const progressTopZ = Math.max(60, tutorialProgressDrag.zIndex + 26);

  return (
    <>
      {/* 真实 UI 控件非阻挡聚焦光框（第一步仅高亮 ⠿ 拖拽手柄） */}
      {spotRect && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none fixed z-[56]"
            style={{
              left: Math.max(2, spotRect.left - ringPad),
              top: Math.max(2, spotRect.top - ringPad),
              width: spotRect.width + ringPad * 2,
              height: spotRect.height + ringPad * 2,
            }}
          >
            <div
              className={`tut-spotlight-pulse h-full w-full border-[2.5px] border-[#d4a64a] shadow-[0_0_0_3px_rgba(138,31,45,0.32)] ${
                isGripOnlyHighlight ? 'rounded-xl' : 'rounded-2xl'
              }`}
            />
          </div>
          {resolvedSpotLabel && (
            <div
              aria-hidden="true"
              className="pointer-events-none fixed z-[58] flex justify-center transition-[left,top] duration-150"
              style={{
                left: safeTooltipPos.left,
                top: safeTooltipPos.top,
                width: spotMaxLabelW,
              }}
            >
              <div className="max-w-full rounded-lg border border-[#d4a64a] bg-[#8a1f2d] px-2.5 py-1 text-center text-[11px] font-bold leading-snug text-[#fff8ec] shadow-md break-words">
                {resolvedSpotLabel}
              </div>
            </div>
          )}
        </>
      )}

      {/* 顶栏下方轻量浮层容器（整体 pointer-events-none，仅卡片本身可点；z-[60] 高于左上角总控 z-[48] 与气泡 z-[44]，且默认避让左上角总控按钮） */}
      {(!hideCard || !hideProgress) && (
      <div className="pointer-events-none fixed inset-x-0 top-[64px] z-[60] flex flex-col items-start gap-2 pl-[62px] pr-2.5 sm:top-[68px] sm:flex-row sm:items-start sm:justify-between sm:pl-[66px] sm:pr-3.5">
        {/* 主引导卡片（最高层级 + 可拖动 + 半透明毛玻璃 + 10px 边缘热区 + ⠿ 手柄双击复位） */}
        {!hideCard && (
        <div
          ref={tutorialCardRef}
          data-panel-id="tutorial_card"
          data-dragging={tutorialCardDrag.isDragging ? 'true' : 'false'}
          onPointerDownCapture={tutorialCardDrag.bringToFront}
          style={{
            zIndex: cardTopZ,
            transform: `translate3d(${tutorialCardDrag.offset.x}px, ${tutorialCardDrag.offset.y}px, 0)`,
          }}
          className="xuan-glass pointer-events-auto relative w-full max-w-[356px] rounded-2xl p-3 text-[#2c1d11] shadow-xl sm:max-w-[390px]"
        >
          <PanelEdgeHotzones dragHandleProps={tutorialCardDrag.dragHandleProps} roundedClass="rounded-2xl" />
          <div className="relative z-10 flex items-start gap-2.5">
            <GestureAnimationSvg stepId={currentStepId} />

            <div className="min-w-0 flex-1">
              <div
                {...tutorialCardDrag.dragHandleProps}
                title="按住拖动教学卡片 · 双击复位"
                className="xuan-drag-handle flex items-center justify-between gap-1.5"
              >
                <div className="flex items-center gap-1.5">
                  <DragGripHandle dragHandleProps={tutorialCardDrag.dragHandleProps} className="h-6 w-4" />
                  <span className="rounded-md bg-[#8a1f2d] px-1.5 py-0.5 text-[10px] font-bold text-[#fff8ec] tabular-nums">
                    第 {stepMeta.index}/{totalSteps} 步
                  </span>
                  <h3 className="font-serif-cn text-sm font-black text-[#8a1f2d]">
                    {stepMeta.title}
                  </h3>
                  {(isCurrentDone || recentlyCompletedStep === currentStepId) && (
                    <span className="tut-check-pop inline-flex items-center gap-0.5 rounded-md bg-[#224d3b] px-1.5 py-0.5 text-[10px] font-bold text-[#fff8ec]">
                      <Check className="h-3 w-3" />
                      已达标
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onPauseForLater}
                  title="暂收教学（保留当前进度）"
                  aria-label="暂收教学"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#6f5841] hover:bg-[#efe0be]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mt-1 text-xs font-semibold leading-snug text-[#2c1d11]">
                {stepMeta.touchHint}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-[#6f5841]">
                {stepMeta.desktopHint}
              </p>
            </div>
          </div>

          {/* 动态状态判定条 / 场景缺条件时的可执行引导 */}
          <div className="mt-2 rounded-xl border border-[#b98a3c]/35 bg-[#f7ebd1]/80 px-2.5 py-1.5 text-[11px] text-[#5c4734]">
            {currentStepId === 'drag_panels' && (
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 font-bold">
                  <span className={panelDraggedDone ? 'text-[#224d3b]' : 'text-[#8a1f2d]'}>
                    {panelDraggedDone
                      ? '✓ 已完成浮层拖拽/总控操作'
                      : '○ 待体验：按住任意浮层边缘或「⠿」手柄拖动（或点左上角总控）'}
                  </span>
                </div>
                <p className="text-[10.5px] leading-snug text-[#6f5841]">
                  双击手柄可复位单个面板；左上角「界面总控」可逐个开关浮层与一键重置全部位置，调整会自动持久化保存。
                </p>
              </div>
            )}

            {currentStepId === 'anchor_orbit' && (
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 font-bold">
                  <span className={anchorOrbitDone ? 'text-[#224d3b]' : 'text-[#8a1f2d]'}>
                    {anchorOrbitDone
                      ? anchorOrbitUsedTouch
                        ? '✓ 双指锚点旋转已触发！'
                        : '✓ 视角旋转已达标（触屏可用双指锚点滑动）'
                      : '○ 待体验：一指按住 3D 画布不放，另一指自由滑动转视角（桌面端切点选左键拖）'}
                  </span>
                </div>
                <p className="text-[10.5px] leading-snug text-[#6f5841]">
                  {stepMeta.detailNote}
                </p>
              </div>
            )}

            {currentStepId === 'pinch_orbit' && (
              <div className="flex flex-wrap items-center gap-3 font-bold">
                <span className={pinchZoomDone ? 'text-[#224d3b]' : 'text-[#8a1f2d]'}>
                  {pinchZoomDone ? '✓ 缩放已完成' : '○ 待缩放（双指捏合 / 滚轮）'}
                </span>
                <span className={pinchRotateDone ? 'text-[#224d3b]' : 'text-[#8a1f2d]'}>
                  {pinchRotateDone ? '✓ 旋转已完成' : '○ 待旋转（双指锚点 / 点选单指 / 左键）'}
                </span>
              </div>
            )}

            {currentStepId === 'long_press_move' && buildingCount === 0 && (
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#8a1f2d]">
                  当前场景暂无房屋可移动，请先拖拉起一栋房。
                </span>
                <button
                  type="button"
                  onClick={() => onQuickPrepareStep('drag_build')}
                  className="shrink-0 rounded-lg border border-[#8a1f2d]/40 bg-[#fff8ec] px-2 py-1 text-[11px] font-bold text-[#8a1f2d]"
                >
                  切到起屋
                </button>
              </div>
            )}

            {currentStepId === 'long_press_move' && buildingCount > 0 && (
              <span>已检测到 {buildingCount} 栋建筑：长按任意屋顶约 0.4 秒，出现抬升提示后拖动松手。</span>
            )}

            {currentStepId === 'repair_wall' && (
              <div className="space-y-1">
                {ruinedCount > 0 ? (
                  <p>
                    当前有 <strong className="text-[#8a1f2d]">{ruinedCount}</strong> 栋待修古衙：
                    {selectedRoomIsRuined
                      ? '已选中残破建筑！请看右侧信息卡内的造价提示并点「动工修缮」。'
                      : '点选任意残破古衙后在右侧信息卡查看花费并确认修缮；亦可直接切「城垣」筑一段城墙。'}
                  </p>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <span>
                      所有古衙已修缮完好！请改用底部<strong>「城垣 → 折线城墙 / 矩形围城」</strong>筑一段城墙（单价见底栏、确认见顶栏）即可通过。
                    </span>
                    <button
                      type="button"
                      onClick={() => onQuickPrepareStep('repair_wall')}
                      className="shrink-0 rounded-lg border border-[#8a1f2d]/40 bg-[#fff8ec] px-2 py-1 text-[11px] font-bold text-[#8a1f2d]"
                    >
                      切城垣
                    </button>
                  </div>
                )}
              </div>
            )}

            {currentStepId === 'undo_action' && (
              <div className="flex items-center justify-between gap-2">
                {historyCount > 0 ? (
                  <span>
                    当前有 <strong className="text-[#8a1f2d]">{historyCount}</strong> 步可撤销记录（覆盖起屋/移屋/种树/修墙等，最多 30 步），请点右上角「撤销」或按 Ctrl+Z。
                  </span>
                ) : (
                  <>
                    <span className="font-semibold text-[#8a1f2d]">
                      当前暂无撤销记录，请先随手种 1 棵树或起 1 栋屋，再点「撤销」。
                    </span>
                    <button
                      type="button"
                      onClick={() => onQuickPrepareStep('plant_tree')}
                      className="shrink-0 rounded-lg border border-[#3c6e58]/50 bg-[#fff8ec] px-2 py-1 text-[11px] font-bold text-[#224d3b]"
                    >
                      去种1棵树
                    </button>
                  </>
                )}
              </div>
            )}

            {(currentStepId === 'drag_build' || currentStepId === 'plant_tree') && (
              <span>{stepMeta.detailNote}</span>
            )}
          </div>

          {/* 底部控制行：跳过本步 / 跳过全部 / 自动切工具快捷按钮 */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={() => onQuickPrepareStep(currentStepId)}
              className="flex min-h-[34px] items-center gap-1 rounded-xl border border-[#b98a3c]/55 bg-[#fff8ec] px-2.5 text-[11px] font-bold text-[#8a1f2d] hover:bg-[#f6ead0]"
            >
              <Compass className="h-3.5 w-3.5" />
              帮我切到对应工具
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onSkipCurrentStep}
                className="flex min-h-[34px] items-center gap-1 rounded-xl border border-[#b98a3c]/55 bg-[#f7ebd1] px-2.5 text-[11px] font-bold text-[#6f5841] hover:bg-[#efe0be]"
              >
                <FastForward className="h-3 w-3" />
                跳过本步
              </button>
              <button
                type="button"
                onClick={onSkipAll}
                className="min-h-[34px] rounded-xl px-2 text-[11px] font-semibold text-[#6f5841] underline decoration-[#b98a3c]/60 underline-offset-2 hover:text-[#8a1f2d]"
              >
                跳过全部
              </button>
            </div>
          </div>
        </div>
        )}

        {/* 6 步实时打勾进度清单（可拖动 + 半透明毛玻璃 + 10px 边缘热区 + ⠿ 手柄双击复位） */}
        {!hideProgress && (
        <div
          ref={tutorialProgressRef}
          data-panel-id="tutorial_progress"
          data-dragging={tutorialProgressDrag.isDragging ? 'true' : 'false'}
          onPointerDownCapture={tutorialProgressDrag.bringToFront}
          style={{
            zIndex: progressTopZ,
            transform: `translate3d(${tutorialProgressDrag.offset.x}px, ${tutorialProgressDrag.offset.y}px, 0)`,
          }}
          className="xuan-glass pointer-events-auto relative rounded-2xl px-2.5 py-2 text-[#2c1d11] sm:ml-auto sm:w-[196px]"
        >
          <PanelEdgeHotzones dragHandleProps={tutorialProgressDrag.dragHandleProps} roundedClass="rounded-2xl" />
          <div className="relative z-10 flex w-full items-center justify-between gap-1.5">
            <DragGripHandle dragHandleProps={tutorialProgressDrag.dragHandleProps} className="h-6 w-4" />
            <button
              type="button"
              onClick={() => setChecklistExpanded((v) => !v)}
              className="flex flex-1 items-center justify-between gap-2 text-left"
            >
              <div className="flex items-center gap-1.5">
                <span className="font-serif-cn text-xs font-black text-[#8a1f2d]">教学进度</span>
                <span className="tabular-nums text-[11px] font-bold text-[#224d3b]">
                  {completedCount}/{totalSteps}
                </span>
              </div>
              <span className="text-[#6f5841] sm:hidden">
                {checklistExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </span>
            </button>
          </div>

          <ul
            className={`mt-1.5 space-y-1 ${checklistExpanded ? 'block' : 'hidden sm:block'}`}
          >
            {TUTORIAL_STEPS.map((s) => {
              const done = tutorialState.completedSteps.includes(s.id);
              const skipped = tutorialState.skippedSteps.includes(s.id);
              const active = s.id === currentStepId;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => onJumpToStep(s.id)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[11px] transition-colors ${
                      active
                        ? 'bg-[#8a1f2d] font-bold text-[#fff8ec]'
                        : done
                          ? 'bg-[#edf6f0] font-semibold text-[#224d3b] hover:bg-[#e1f0e6]'
                          : 'text-[#5c4734] hover:bg-[#f7ebd1]'
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                        done
                          ? 'tut-check-pop bg-[#224d3b] text-[#fff8ec]'
                          : active
                            ? 'bg-[#fff8ec] text-[#8a1f2d]'
                            : 'bg-[#e8d8b7] text-[#6f5841]'
                      }`}
                    >
                      {done ? <Check className="h-2.5 w-2.5" /> : s.index}
                    </span>
                    <span className="flex-1 truncate">{s.shortTitle}</span>
                    {!done && skipped && (
                      <span className="text-[9px] opacity-75">已跳</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        )}
      </div>
      )}
    </>
  );
}

interface PreActionHintBubbleProps {
  stepId: TutorialStepId | null;
  rightOccupied?: boolean;
  dockCollapsed?: boolean;
  hasActiveToast?: boolean;
  inspectorOpen?: boolean;
  onDismiss: () => void;
  onOpenTutorialStep: (stepId: TutorialStepId) => void;
}

/**
 * 关键操作前一次性提醒气泡（不阻断当前工具与画布交互，每种操作最多弹出一次）。
 * 与顶部工具层、Toast 栈、右侧微调属性卡统一避让排布，确保同屏绝不重叠且不遮挡操作按钮。
 */
export function PreActionHintBubble({
  stepId,
  rightOccupied = false,
  hasActiveToast = false,
  inspectorOpen = false,
  onDismiss,
  onOpenTutorialStep,
}: PreActionHintBubbleProps) {
  if (!stepId) return null;
  const meta = TUTORIAL_STEP_MAP[stepId];

  // Unified non-overlapping vertical slot:
  // - Mobile (<640px): Tool Layer occupies top-[62px..104px]; Toast occupies top-[112px..154px].
  //   PreActionHint sits at top-[112px] normally, or yields cleanly to top-[166px] while Toast is active.
  // - Desktop (sm+): Global bar ends at ~58px; Toast occupies top-[68px..110px].
  //   PreActionHint sits at top-[70px] normally, or yields cleanly to top-[120px] while Toast is active.
  const topSlotClass = hasActiveToast
    ? 'top-[166px] sm:top-[122px]'
    : 'top-[112px] sm:top-[70px]';

  return (
    <div
      data-pre-action-slot={hasActiveToast ? 'below_toast' : 'primary'}
      data-inspector-open={inspectorOpen ? 'true' : 'false'}
      style={{
        marginTop: 'var(--safe-top)',
      }}
      className={`pointer-events-none fixed inset-x-0 z-[41] flex px-[calc(10px+var(--safe-left))] pr-[calc(10px+var(--safe-right))] transition-[top,padding] duration-200 sm:pl-[calc(78px+var(--safe-left))] sm:pr-[calc(12px+var(--safe-right))] ${topSlotClass} ${
        rightOccupied
          ? 'justify-center lg:pr-[340px]'
          : 'justify-center sm:px-20'
      }`}
    >
      <div
        data-pre-action-bubble="true"
        data-pre-action-step={stepId}
        className="xuan-glass pointer-events-auto relative flex w-full max-w-[min(410px,calc(100vw-20px))] flex-wrap items-center gap-2 rounded-2xl py-2 pl-2.5 pr-8 text-[#2c1d11] shadow-lg sm:flex-nowrap sm:py-2.5 sm:pl-3 sm:pr-9"
      >
        <button
          type="button"
          onClick={onDismiss}
          aria-label="关闭提示条"
          title="关闭提示"
          className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-lg text-[#6f5841] transition-colors hover:bg-[#efe0be] hover:text-[#2c1d11]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
        <div className="shrink-0">
          <GestureAnimationSvg stepId={stepId} compact />
        </div>
        <div className="min-w-[130px] flex-1">
          <div className="flex items-start gap-1 text-xs font-black leading-snug text-[#8a1f2d]">
            <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#b98a3c]" />
            <span className="font-serif-cn break-words">{meta.preActionTitle}</span>
          </div>
          <p className="mt-0.5 text-[11px] leading-snug text-[#5c4734] break-words">
            {meta.preActionText}
          </p>
        </div>
        <div className="ml-auto flex shrink-0 flex-row gap-1.5 sm:flex-col sm:gap-1">
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[28px] whitespace-nowrap rounded-lg border border-[#b98a3c]/60 bg-[#f7ebd1] px-2.5 text-[11px] font-bold text-[#6f5841] hover:bg-[#efe0be]"
          >
            知道了
          </button>
          <button
            type="button"
            onClick={() => onOpenTutorialStep(stepId)}
            className="seal-btn min-h-[28px] whitespace-nowrap rounded-lg px-2.5 text-[11px] font-bold"
          >
            去教学
          </button>
        </div>
      </div>
    </div>
  );
}
