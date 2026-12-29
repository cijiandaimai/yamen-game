export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface AutoAvoidOffset {
  x: number;
  y: number;
}

export type AvoidSlotId = 'right_top' | 'left_top' | 'bottom_left' | 'above_dock';

export interface ComputeAutoAvoidParams {
  /** Base un-translated bounding rect of the inspector panel (default slot). */
  basePanelRect: ScreenRect;
  /** Projected bounding rect of the selected 3D/2D entity in viewport pixels. */
  targetRect: ScreenRect | null;
  /** Current viewport width & height in CSS pixels. */
  viewport: { width: number; height: number };
  /** Static/floating forbidden regions (top bars, bottom dock) to avoid overlapping. */
  forbiddenRects?: ScreenRect[];
  /** Currently active slot from previous computation (for hysteresis). */
  currentSlot?: AvoidSlotId;
  /** Bottom dock height reserved above the bottom edge. */
  bottomDockHeight?: number;
  /** Top bar safe clearance below top edge. */
  topSafeClearance?: number;
  /** Safety margin expanded around targetRect (default 16px). */
  safetyMargin?: number;
  /** Trigger avoidance when overlap ratio > threshold (default 0.12 = 12%). */
  overlapThreshold?: number;
  /** Minimum extra clearance (px) required before returning to default slot (default 24px). */
  hysteresisPx?: number;
}

export interface ComputeAutoAvoidResult {
  offset: AutoAvoidOffset;
  slot: AvoidSlotId;
  avoided: boolean;
  overlapRatioAtDefault: number;
  overlapRatioAtChosen: number;
}

export function rectWidth(r: ScreenRect): number {
  return Math.max(0, r.right - r.left);
}

export function rectHeight(r: ScreenRect): number {
  return Math.max(0, r.bottom - r.top);
}

export function rectArea(r: ScreenRect): number {
  return rectWidth(r) * rectHeight(r);
}

export function expandRect(r: ScreenRect, margin: number): ScreenRect {
  return {
    left: r.left - margin,
    top: r.top - margin,
    right: r.right + margin,
    bottom: r.bottom + margin,
  };
}

export function translateRect(r: ScreenRect, dx: number, dy: number): ScreenRect {
  return {
    left: r.left + dx,
    top: r.top + dy,
    right: r.right + dx,
    bottom: r.bottom + dy,
  };
}

export function computeIntersectionArea(a: ScreenRect, b: ScreenRect): number {
  const xOverlap = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const yOverlap = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return xOverlap * yOverlap;
}

/**
 * Overlap ratio between panelRect and targetRect (expanded by safetyMargin):
 *   overlapArea / Math.max(1, Math.min(targetArea, panelArea))
 */
export function computeOverlapRatio(
  panelRect: ScreenRect,
  targetRect: ScreenRect | null,
  safetyMargin = 16,
): number {
  if (!targetRect) return 0;
  const expandedTarget = expandRect(targetRect, safetyMargin);
  const pArea = rectArea(panelRect);
  const tArea = rectArea(expandedTarget);
  if (pArea <= 0 || tArea <= 0) return 0;
  const inter = computeIntersectionArea(panelRect, expandedTarget);
  return inter / Math.max(1, Math.min(pArea, tArea));
}

function clampCandidateTopLeft(
  left: number,
  top: number,
  width: number,
  height: number,
  viewport: { width: number; height: number },
  edgePad = 12,
): { left: number; top: number } {
  const maxLeft = Math.max(edgePad, viewport.width - width - edgePad);
  const maxTop = Math.max(edgePad, viewport.height - height - edgePad);
  return {
    left: Math.round(Math.max(edgePad, Math.min(maxLeft, left))),
    top: Math.round(Math.max(edgePad, Math.min(maxTop, top))),
  };
}

/**
 * Compute optimal GPU translation offset for the inspector panel so it avoids
 * covering the selected 3D/2D entity whenever overlap > 12%, with 24px hysteresis.
 */
export function computeBestAvoidOffset(
  params: ComputeAutoAvoidParams,
): ComputeAutoAvoidResult {
  const {
    basePanelRect,
    targetRect,
    viewport,
    forbiddenRects = [],
    currentSlot = 'right_top',
    bottomDockHeight = 148,
    topSafeClearance = 68,
    safetyMargin = 16,
    overlapThreshold = 0.12,
    hysteresisPx = 24,
  } = params;

  if (!targetRect) {
    return {
      offset: { x: 0, y: 0 },
      slot: 'right_top',
      avoided: false,
      overlapRatioAtDefault: 0,
      overlapRatioAtChosen: 0,
    };
  }

  const panelW = Math.max(1, rectWidth(basePanelRect));
  const panelH = Math.max(1, rectHeight(basePanelRect));
  const edgePad = 12;

  const overlapAtDefault = computeOverlapRatio(basePanelRect, targetRect, safetyMargin);
  const hysteresisOverlapAtDefault = computeOverlapRatio(
    basePanelRect,
    targetRect,
    safetyMargin + hysteresisPx,
  );

  // Stay in default slot if overlap <= 12%, and (if already shifted) require >= 24px clearance before returning
  if (
    overlapAtDefault <= overlapThreshold &&
    (currentSlot === 'right_top' || hysteresisOverlapAtDefault <= 0.001)
  ) {
    return {
      offset: { x: 0, y: 0 },
      slot: 'right_top',
      avoided: false,
      overlapRatioAtDefault: overlapAtDefault,
      overlapRatioAtChosen: overlapAtDefault,
    };
  }

  // Build the 4 ordered candidate dock slots:
  // 1) right_top (default right edge)
  // 2) left_top (left edge below status capsule)
  // 3) bottom_left (lower-left above bottom dock)
  // 4) above_dock (centered above bottom dock — narrow mobile fallback)
  const rawCandidates: Array<{ slot: AvoidSlotId; left: number; top: number; orderPenalty: number }> = [
    {
      slot: 'right_top',
      left: viewport.width - panelW - edgePad,
      top: topSafeClearance,
      orderPenalty: 0,
    },
    {
      slot: 'left_top',
      left: edgePad,
      top: topSafeClearance,
      orderPenalty: 0.008,
    },
    {
      slot: 'bottom_left',
      left: edgePad,
      top: Math.max(topSafeClearance, viewport.height - bottomDockHeight - panelH - edgePad),
      orderPenalty: 0.016,
    },
    {
      slot: 'above_dock',
      left: Math.round((viewport.width - panelW) / 2),
      top: Math.max(topSafeClearance, viewport.height - bottomDockHeight - panelH - edgePad),
      orderPenalty: 0.024,
    },
  ];

  // If currently shifted to a non-default slot that is completely clear, bias slightly toward keeping it to prevent jitter
  let best: {
    slot: AvoidSlotId;
    offset: AutoAvoidOffset;
    overlap: number;
    score: number;
  } | null = null;

  for (const cand of rawCandidates) {
    const clamped = clampCandidateTopLeft(
      cand.left,
      cand.top,
      panelW,
      panelH,
      viewport,
      edgePad,
    );
    const candRect: ScreenRect = {
      left: clamped.left,
      top: clamped.top,
      right: clamped.left + panelW,
      bottom: clamped.top + panelH,
    };
    const targetOverlap = computeOverlapRatio(candRect, targetRect, safetyMargin);

    let forbiddenOverlap = 0;
    const pArea = Math.max(1, rectArea(candRect));
    for (const fRect of forbiddenRects) {
      forbiddenOverlap += computeIntersectionArea(candRect, fRect) / pArea;
    }

    const offset: AutoAvoidOffset = {
      x: Math.round(candRect.left - basePanelRect.left),
      y: Math.round(candRect.top - basePanelRect.top),
    };

    // Hysteresis bonus: slightly prefer keeping current non-default slot if it's already safe
    const stayBonus = cand.slot === currentSlot && targetOverlap <= overlapThreshold ? -0.02 : 0;

    // Score: target overlap is primary (weight 10), forbidden UI overlap secondary (weight 1.5), then slot priority
    const score = targetOverlap * 10 + forbiddenOverlap * 1.5 + cand.orderPenalty + stayBonus;

    if (!best || score < best.score) {
      best = {
        slot: cand.slot,
        offset,
        overlap: targetOverlap,
        score,
      };
    }
  }

  if (!best) {
    return {
      offset: { x: 0, y: 0 },
      slot: 'right_top',
      avoided: false,
      overlapRatioAtDefault: overlapAtDefault,
      overlapRatioAtChosen: overlapAtDefault,
    };
  }

  return {
    offset: best.slot === 'right_top' ? { x: 0, y: 0 } : best.offset,
    slot: best.slot,
    avoided: best.slot !== 'right_top',
    overlapRatioAtDefault: overlapAtDefault,
    overlapRatioAtChosen: best.overlap,
  };
}
