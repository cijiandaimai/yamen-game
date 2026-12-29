/**
 * TouchOrbitGesture.ts
 *
 * Pure Pointer-Events two-finger gesture state machine for the Act 2 3D diorama:
 *  - Mode A (`anchor_orbit`): One finger holds on the 3D canvas as an anchor while
 *    the second finger slides freely to drive camera azimuth (horizontal) & polar
 *    elevation (vertical), matching single-finger OrbitControls direction & feel.
 *  - Mode B (`two_finger_pan`): Both fingers move in the same direction (high cosine
 *    alignment + stable inter-finger spacing) to pan the camera smoothly across the
 *    ground plane with zero zoom or rotation crosstalk.
 *  - Mode C (`pinch_zoom`): Both fingers spread apart or pinch together (clear
 *    inter-finger distance change) to zoom smoothly around the two-finger midpoint
 *    without pan drift or rotation crosstalk.
 *
 * Zero DOM globals required in the core state machine so every transition, threshold,
 * and boundary clamp can be verified deterministically in Node/tsx unit tests as well
 * as in the browser.
 */

export type TwoFingerGestureMode =
  | 'idle'
  | 'deciding'
  | 'anchor_orbit'
  | 'two_finger_pan'
  | 'pinch_zoom'
  | 'exited_wait_clear';

export interface CanvasBoundsLike {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface TrackedTouchPointer {
  pointerId: number;
  downX: number;
  downY: number;
  downTimeMs: number;
  pairStartX: number;
  pairStartY: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
}

export interface TwoFingerDelta {
  mode: TwoFingerGestureMode;
  /** Azimuth delta in radians (negative = orbit right when dragging right, matching OrbitControls) */
  dTheta: number;
  /** Polar delta in radians (negative = lower polar angle when dragging down, matching OrbitControls) */
  dPhi: number;
  /** Pinch dolly scale (> 1 zooms in, < 1 zooms out, 1 = no zoom) */
  dollyScale: number;
  /** Screen-space pan delta X in pixels */
  panDx: number;
  /** Screen-space pan delta Y in pixels */
  panDy: number;
  /** Two-finger screen midpoint X in client pixels (used as zoom anchor in pinch_zoom) */
  midpointX: number | null;
  /** Two-finger screen midpoint Y in client pixels (used as zoom anchor in pinch_zoom) */
  midpointY: number | null;
  /** Whether the gesture exited on this event (e.g., pointer slid out of canvas) */
  exited: boolean;
}

export interface TwoFingerConfig {
  rotateSpeed?: number;
  zoomSpeed?: number;
  panSpeed?: number;
  /** Hold duration (ms) of finger 1 before finger 2 lands to give anchor_orbit an extra-responsive prior */
  anchorPriorHoldMs?: number;
  /** Out-of-canvas margin in px before cleanly exiting active gesture */
  outOfBoundsMarginPx?: number;
}

/**
 * Tuned, deterministic thresholds for 3-way two-finger intent classification
 * (`two_finger_pan` vs `pinch_zoom` vs `anchor_orbit`).
 */
export const TWO_FINGER_THRESHOLDS = {
  /** Minimum travel (px) of the slower finger to consider both fingers actively moving */
  bothMoveMinPx: 6.5,
  /** Minimum midpoint travel (px) to lock two-finger same-direction pan */
  panMinMidpointPx: 8.5,
  /** Minimum cosine similarity (~49.5° max angle divergence) between finger vectors for pan */
  panMinDirectionCos: 0.65,
  /** Maximum inter-finger distance drift relative to midpoint travel allowed for pan */
  panMaxDistToMidRatio: 0.42,
  /** Minimum absolute spacing jitter tolerance (px) during pan initiation */
  panDistJitterFloorPx: 10,
  /** Maximum fractional spacing change (relative to max(startSpan, 75px)) allowed for pan */
  panMaxRelativeSpanDelta: 0.14,
  /** Minimum finger-distance change (px) to lock pinch-zoom when both fingers move */
  pinchMinDistDeltaPx: 11,
  /** Minimum ratio of |Δdist| / midpointTravel to prefer pinch-zoom over pan */
  pinchDistToMidRatio: 0.58,
  /** Maximum travel (px) allowed on the stationary anchor finger for anchor_orbit */
  anchorMaxDriftPx: 6.5,
  /** Minimum travel (px) on the sliding finger for anchor_orbit (with prior hold) */
  anchorPriorSliderMinPx: 9,
  /** Minimum travel (px) on the sliding finger for simultaneous anchor_orbit */
  anchorSimulSliderMinPx: 11,
  /** Minimum slider/anchor travel ratio for anchor_orbit */
  anchorTravelRatio: 2.5,
  /** Grace window (ms) for single-frame event ordering even with anchor prior */
  anchorPriorOrderGraceMs: 24,
  /** Grace window (ms) when two fingers land nearly simultaneously */
  simultaneousGraceMs: 44,
  /** Guaranteed decision travel cap (px) so deciding never stalls */
  fallbackMaxTravelPx: 26,
} as const;

const ZERO_DELTA: TwoFingerDelta = {
  mode: 'idle',
  dTheta: 0,
  dPhi: 0,
  dollyScale: 1,
  panDx: 0,
  panDy: 0,
  midpointX: null,
  midpointY: null,
  exited: false,
};

const MAX_SINGLE_EVENT_RAD = 0.45;
const MAX_SINGLE_EVENT_PAN_PX = 120;
const TWO_PI = Math.PI * 2;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export class TouchTwoFingerStateMachine {
  private pointers = new Map<number, TrackedTouchPointer>();
  private pointerOrder: number[] = [];
  private mode: TwoFingerGestureMode = 'idle';
  private anchorId: number | null = null;
  private sliderId: number | null = null;
  private firstFingerHoldMs = 0;
  private pairStartTimeMs = 0;
  private pairStartDist = 0;
  private movedInPair = new Set<number>();

  private readonly rotateSpeed: number;
  private readonly zoomSpeed: number;
  private readonly panSpeed: number;
  private readonly anchorPriorHoldMs: number;
  private readonly simultaneousGraceMs: number;
  private readonly outOfBoundsMarginPx: number;

  constructor(config: TwoFingerConfig = {}) {
    this.rotateSpeed = config.rotateSpeed ?? 1.0;
    this.zoomSpeed = config.zoomSpeed ?? 1.0;
    this.panSpeed = config.panSpeed ?? 1.0;
    this.anchorPriorHoldMs = config.anchorPriorHoldMs ?? 90;
    this.simultaneousGraceMs = TWO_FINGER_THRESHOLDS.simultaneousGraceMs;
    this.outOfBoundsMarginPx = config.outOfBoundsMarginPx ?? 2;
  }

  public getMode(): TwoFingerGestureMode {
    return this.mode;
  }

  public getAnchorPointerId(): number | null {
    return this.anchorId;
  }

  public getSliderPointerId(): number | null {
    return this.sliderId;
  }

  public getActiveCount(): number {
    return this.pointers.size;
  }

  public hasPointer(pointerId: number): boolean {
    return this.pointers.has(pointerId);
  }

  public getTrackedPointerIds(): number[] {
    return Array.from(this.pointers.keys());
  }

  /**
   * True whenever two-finger mode is active OR waiting for remaining fingers to lift
   * after a multi-touch gesture exited (prevents single-finger jumps / accidental clicks).
   */
  public isMultiTouchBlockingSingleFinger(): boolean {
    return this.mode !== 'idle';
  }

  /**
   * True when camera is actively being controlled by our 2-finger state machine.
   */
  public isControllingCamera(): boolean {
    return (
      this.mode === 'deciding' ||
      this.mode === 'anchor_orbit' ||
      this.mode === 'two_finger_pan' ||
      this.mode === 'pinch_zoom'
    );
  }

  public onPointerDown(
    pointerId: number,
    x: number,
    y: number,
    nowMs: number,
  ): { enteredTwoFinger: boolean; mode: TwoFingerGestureMode } {
    if (this.pointers.has(pointerId)) {
      return { enteredTwoFinger: false, mode: this.mode };
    }

    const tracked: TrackedTouchPointer = {
      pointerId,
      downX: x,
      downY: y,
      downTimeMs: nowMs,
      pairStartX: x,
      pairStartY: y,
      x,
      y,
      prevX: x,
      prevY: y,
    };
    this.pointers.set(pointerId, tracked);
    this.pointerOrder.push(pointerId);

    // 1st finger down: remain idle so single-finger orbit/tap/build works normally
    if (this.pointers.size === 1) {
      return { enteredTwoFinger: false, mode: this.mode };
    }

    // 2nd finger down from idle -> enter 'deciding' immediately
    if (this.pointers.size === 2 && this.mode === 'idle') {
      const firstId = this.pointerOrder[0];
      const first = this.pointers.get(firstId);
      if (first) {
        first.pairStartX = first.x;
        first.pairStartY = first.y;
        first.prevX = first.x;
        first.prevY = first.y;
        this.firstFingerHoldMs = Math.max(0, nowMs - first.downTimeMs);
        this.pairStartDist = Math.hypot(first.x - x, first.y - y);
      } else {
        this.firstFingerHoldMs = 0;
        this.pairStartDist = 0;
      }
      this.pairStartTimeMs = nowMs;
      this.movedInPair.clear();
      this.mode = 'deciding';
      this.anchorId = null;
      this.sliderId = null;
      return { enteredTwoFinger: true, mode: this.mode };
    }

    // 3rd+ finger or finger added while waiting for clear -> exit cleanly, wait for all up
    if (this.pointers.size >= 3 || this.mode === 'exited_wait_clear') {
      this.mode = 'exited_wait_clear';
      this.anchorId = null;
      this.sliderId = null;
    }

    return { enteredTwoFinger: false, mode: this.mode };
  }

  public onPointerMove(
    pointerId: number,
    x: number,
    y: number,
    bounds: CanvasBoundsLike,
    nowMs = Date.now(),
  ): TwoFingerDelta {
    const ptr = this.pointers.get(pointerId);
    if (!ptr) {
      return { ...ZERO_DELTA, mode: this.mode };
    }

    // Snapshot previous coordinates before updating this pointer
    const oldX = ptr.x;
    const oldY = ptr.y;
    ptr.prevX = oldX;
    ptr.prevY = oldY;
    ptr.x = x;
    ptr.y = y;

    if (!this.isControllingCamera()) {
      return { ...ZERO_DELTA, mode: this.mode };
    }

    // Finger slid outside 3D canvas bounds -> cleanly exit active gesture without jump
    const m = this.outOfBoundsMarginPx;
    if (
      x < bounds.left - m ||
      x > bounds.right + m ||
      y < bounds.top - m ||
      y > bounds.bottom + m
    ) {
      this.mode = 'exited_wait_clear';
      this.anchorId = null;
      this.sliderId = null;
      return { ...ZERO_DELTA, mode: this.mode, exited: true };
    }

    if (this.pointers.size !== 2) {
      this.mode = 'exited_wait_clear';
      this.anchorId = null;
      this.sliderId = null;
      return { ...ZERO_DELTA, mode: this.mode, exited: true };
    }

    const idA = this.pointerOrder[0];
    const idB = this.pointerOrder[1];
    const pA = this.pointers.get(idA);
    const pB = this.pointers.get(idB);
    if (!pA || !pB) {
      this.mode = 'exited_wait_clear';
      return { ...ZERO_DELTA, mode: this.mode, exited: true };
    }

    const viewportHeight = Math.max(bounds.height, 1);

    // --- 1. Classify intent while in 'deciding' (3-way: two_finger_pan vs pinch_zoom vs anchor_orbit) ---
    if (this.mode === 'deciding') {
      this.movedInPair.add(pointerId);
      const vxA = pA.x - pA.pairStartX;
      const vyA = pA.y - pA.pairStartY;
      const vxB = pB.x - pB.pairStartX;
      const vyB = pB.y - pB.pairStartY;
      const dA = Math.hypot(vxA, vyA);
      const dB = Math.hypot(vxB, vyB);
      const minD = Math.min(dA, dB);
      const maxD = Math.max(dA, dB);

      const midVx = 0.5 * (vxA + vxB);
      const midVy = 0.5 * (vyA + vyB);
      const dMid = Math.hypot(midVx, midVy);

      const currDist = Math.hypot(pA.x - pB.x, pA.y - pB.y);
      const deltaDist = Math.abs(currDist - this.pairStartDist);
      const spanDenom = Math.max(this.pairStartDist, 75);
      const distRatioDelta = deltaDist / spanDenom;

      // Cosine similarity between cumulative displacement vectors of finger A and finger B
      const hasBothVectors = dA > 1.5 && dB > 1.5;
      const cosSim = hasBothVectors ? (vxA * vxB + vyA * vyB) / (dA * dB) : 0;

      const elapsedPairMs = Math.max(0, nowMs - this.pairStartTimeMs);
      const bothReported = this.movedInPair.size >= 2;
      const hasAnchorPrior = this.firstFingerHoldMs >= this.anchorPriorHoldMs;
      const T = TWO_FINGER_THRESHOLDS;

      // 1A. Both fingers actively moving -> distinguish Same-Direction Pan vs Pinch-Zoom
      if (minD >= T.bothMoveMinPx) {
        const isStableSpanForPan =
          deltaDist <= Math.max(T.panDistJitterFloorPx, dMid * T.panMaxDistToMidRatio) &&
          distRatioDelta <= T.panMaxRelativeSpanDelta;
        const isSameDirectionPan =
          dMid >= T.panMinMidpointPx &&
          cosSim >= T.panMinDirectionCos &&
          isStableSpanForPan;

        const isClearPinch =
          deltaDist >= Math.max(T.pinchMinDistDeltaPx, dMid * T.pinchDistToMidRatio) ||
          (cosSim < 0.35 && deltaDist >= T.pinchMinDistDeltaPx - 1) ||
          (distRatioDelta >= T.panMaxRelativeSpanDelta && deltaDist >= dMid * 0.65);

        if (isSameDirectionPan && !isClearPinch) {
          this.mode = 'two_finger_pan';
          this.anchorId = null;
          this.sliderId = null;
        } else if (isClearPinch) {
          this.mode = 'pinch_zoom';
          this.anchorId = null;
          this.sliderId = null;
        } else if (dMid >= T.panMinMidpointPx + 4 && cosSim >= 0.58 && deltaDist < dMid * 0.52) {
          this.mode = 'two_finger_pan';
          this.anchorId = null;
          this.sliderId = null;
        } else if (maxD < T.fallbackMaxTravelPx) {
          return { ...ZERO_DELTA, mode: 'deciding' };
        }
      }

      // 1B. Asymmetric opposing-direction pinch (one finger moves slightly slower than the other)
      if (
        this.mode === 'deciding' &&
        minD >= (hasAnchorPrior ? 5.5 : 3.5) &&
        cosSim <= -0.35 &&
        deltaDist >= T.pinchMinDistDeltaPx &&
        deltaDist >= dMid * 1.15
      ) {
        this.mode = 'pinch_zoom';
        this.anchorId = null;
        this.sliderId = null;
      }

      // 1C. Anchor + Slide Orbit (finger 1 held as anchor before finger 2 landed, and finger 2 slides)
      // Wait a tiny 24ms (or bothReported / 20px) so single-frame sequential pointermove ordering never hijacks a fast pan!
      if (
        this.mode === 'deciding' &&
        hasAnchorPrior &&
        pointerId === idB &&
        (elapsedPairMs >= T.anchorPriorOrderGraceMs || bothReported || dB >= 20) &&
        dA <= T.anchorMaxDriftPx &&
        dB >= T.anchorPriorSliderMinPx &&
        dB >= Math.max(dA * T.anchorTravelRatio, T.anchorPriorSliderMinPx) &&
        !(dA >= 3.5 && cosSim >= T.panMinDirectionCos && dB < 16)
      ) {
        this.mode = 'anchor_orbit';
        this.anchorId = idA;
        this.sliderId = idB;
      }

      // 1D. Near-simultaneous Anchor + Slide Orbit (one finger clearly stationary, the other sliding)
      if (
        this.mode === 'deciding' &&
        (elapsedPairMs >= this.simultaneousGraceMs || bothReported || maxD >= 24) &&
        minD <= T.anchorMaxDriftPx &&
        maxD >= T.anchorSimulSliderMinPx &&
        maxD >= Math.max(minD * T.anchorTravelRatio, T.anchorSimulSliderMinPx) &&
        !(minD >= 3.5 && cosSim >= T.panMinDirectionCos && maxD < 22)
      ) {
        this.mode = 'anchor_orbit';
        if (dA <= dB) {
          this.anchorId = idA;
          this.sliderId = idB;
        } else {
          this.anchorId = idB;
          this.sliderId = idA;
        }
      }

      // 1E. Guaranteed fallback once travel is clearly decisive so the gesture never stalls in 'deciding'
      if (this.mode === 'deciding') {
        if (maxD >= T.fallbackMaxTravelPx || dMid >= 18 || deltaDist >= 20) {
          if (deltaDist >= 16 && deltaDist >= dMid * 0.72 && minD >= 4) {
            this.mode = 'pinch_zoom';
            this.anchorId = null;
            this.sliderId = null;
          } else if (minD >= 5.5 && cosSim >= 0.55 && dMid >= deltaDist * 1.15) {
            this.mode = 'two_finger_pan';
            this.anchorId = null;
            this.sliderId = null;
          } else if (minD <= T.anchorMaxDriftPx + 1.5 && maxD >= minD * 2.1) {
            this.mode = 'anchor_orbit';
            this.anchorId = dA <= dB ? idA : idB;
            this.sliderId = dA <= dB ? idB : idA;
          } else if (cosSim >= 0.5 && dMid > deltaDist) {
            this.mode = 'two_finger_pan';
            this.anchorId = null;
            this.sliderId = null;
          } else {
            // Opposing or ambiguous spacing change -> safer as pinch_zoom (zero pan jump)
            this.mode = 'pinch_zoom';
            this.anchorId = null;
            this.sliderId = null;
          }
        } else {
          return { ...ZERO_DELTA, mode: 'deciding' };
        }
      }
    }

    // --- 2. Anchor + Slide Orbit (anchor micro-movements completely ignored!) ---
    if (this.mode === 'anchor_orbit') {
      if (pointerId !== this.sliderId) {
        return { ...ZERO_DELTA, mode: 'anchor_orbit' };
      }
      const dx = ptr.x - oldX;
      const dy = ptr.y - oldY;
      const dTheta = clamp(
        (-TWO_PI * dx * this.rotateSpeed) / viewportHeight,
        -MAX_SINGLE_EVENT_RAD,
        MAX_SINGLE_EVENT_RAD,
      );
      const dPhi = clamp(
        (-TWO_PI * dy * this.rotateSpeed) / viewportHeight,
        -MAX_SINGLE_EVENT_RAD,
        MAX_SINGLE_EVENT_RAD,
      );
      return {
        mode: 'anchor_orbit',
        dTheta,
        dPhi,
        dollyScale: 1,
        panDx: 0,
        panDy: 0,
        midpointX: null,
        midpointY: null,
        exited: false,
      };
    }

    // --- 3. Two-Finger Same-Direction Pan (pure midpoint pan, zero accidental zoom/orbit!) ---
    if (this.mode === 'two_finger_pan') {
      const other = pointerId === idA ? pB : pA;
      const panDx = clamp(0.5 * (ptr.x - oldX) * this.panSpeed, -MAX_SINGLE_EVENT_PAN_PX, MAX_SINGLE_EVENT_PAN_PX);
      const panDy = clamp(0.5 * (ptr.y - oldY) * this.panSpeed, -MAX_SINGLE_EVENT_PAN_PX, MAX_SINGLE_EVENT_PAN_PX);
      return {
        mode: 'two_finger_pan',
        dTheta: 0,
        dPhi: 0,
        dollyScale: 1,
        panDx,
        panDy,
        midpointX: 0.5 * (ptr.x + other.x),
        midpointY: 0.5 * (ptr.y + other.y),
        exited: false,
      };
    }

    // --- 4. Two-Finger Pinch Zoom (pure midpoint-anchored dolly, zero pan drift/orbit!) ---
    if (this.mode === 'pinch_zoom') {
      const other = pointerId === idA ? pB : pA;
      const prevDist = Math.hypot(oldX - other.x, oldY - other.y);
      const currDist = Math.hypot(ptr.x - other.x, ptr.y - other.y);
      let dollyScale = 1;
      if (prevDist > 4 && currDist > 4) {
        dollyScale = clamp(Math.pow(currDist / prevDist, this.zoomSpeed), 0.72, 1.38);
      }
      return {
        mode: 'pinch_zoom',
        dTheta: 0,
        dPhi: 0,
        dollyScale,
        panDx: 0,
        panDy: 0,
        midpointX: 0.5 * (ptr.x + other.x),
        midpointY: 0.5 * (ptr.y + other.y),
        exited: false,
      };
    }

    return { ...ZERO_DELTA, mode: this.mode };
  }

  public onPointerUpOrCancel(
    pointerId: number,
  ): { exitedTwoFinger: boolean; allCleared: boolean; mode: TwoFingerGestureMode } {
    const hadPointer = this.pointers.delete(pointerId);
    this.pointerOrder = this.pointerOrder.filter((id) => id !== pointerId);

    const wasControlling = this.isControllingCamera();

    if (this.pointers.size === 0) {
      const wasBlocked = this.mode !== 'idle';
      this.mode = 'idle';
      this.anchorId = null;
      this.sliderId = null;
      this.firstFingerHoldMs = 0;
      this.pairStartDist = 0;
      return {
        exitedTwoFinger: wasControlling,
        allCleared: wasBlocked || hadPointer,
        mode: this.mode,
      };
    }

    // Still 1+ finger remaining after lifting one of the two fingers:
    // Exit active 2-finger mode cleanly and wait until ALL fingers lift so remaining finger never jumps camera or clicks!
    if (wasControlling || this.mode === 'exited_wait_clear') {
      this.mode = 'exited_wait_clear';
      this.anchorId = null;
      this.sliderId = null;
    }

    return {
      exitedTwoFinger: wasControlling,
      allCleared: false,
      mode: this.mode,
    };
  }

  /**
   * Hard reset for tab switch (`visibilitychange`), `blur`, `lostpointercapture`, or `dispose`.
   */
  public resetAll(): void {
    this.pointers.clear();
    this.pointerOrder = [];
    this.mode = 'idle';
    this.anchorId = null;
    this.sliderId = null;
    this.firstFingerHoldMs = 0;
    this.pairStartTimeMs = 0;
    this.pairStartDist = 0;
    this.movedInPair.clear();
  }
}

/**
 * Pure horizontal ground-plane pan step solver for two-finger same-direction pan.
 * Maps screen-pixel drag `(panDx, panDy)` into clamped world `(targetX, targetZ)`
 * along the camera's horizontal right & forward vectors with bounded pitch compensation
 * so the ground follows both fingers 1:1 across all 360° camera azimuths without Y drift.
 */
export function computeGroundPlanePanTarget(params: {
  baseTargetX: number;
  baseTargetZ: number;
  panDx: number;
  panDy: number;
  radius: number;
  fovDeg: number;
  clientHeight: number;
  camRightX: number;
  camRightZ: number;
  /** Camera elevation ratio `offset.y / radius` (= cos(polarAngle)), clamped safely */
  cosPolarAngle: number;
  worldHalf: number;
}): { targetX: number; targetZ: number } {
  const {
    baseTargetX,
    baseTargetZ,
    panDx,
    panDy,
    radius,
    fovDeg,
    clientHeight,
    camRightX,
    camRightZ,
    cosPolarAngle,
    worldHalf,
  } = params;

  const rightLen = Math.hypot(camRightX, camRightZ);
  if (rightLen < 1e-6 || clientHeight <= 0 || radius <= 1e-4) {
    return {
      targetX: clamp(baseTargetX, -worldHalf, worldHalf),
      targetZ: clamp(baseTargetZ, -worldHalf, worldHalf),
    };
  }

  const rx = camRightX / rightLen;
  const rz = camRightZ / rightLen;
  // Horizontal forward on XZ plane = up(0,1,0) × right(rx, 0, rz) = (rz, 0, -rx)
  const fx = rz;
  const fz = -rx;

  const targetDist = radius * Math.tan(((fovDeg / 2) * Math.PI) / 180);
  const worldPerPxX = (2 * targetDist) / Math.max(clientHeight, 1);
  // Gently compensate for perspective foreshortening along pitch while capping near horizon
  const pitchScale = 1 / clamp(cosPolarAngle, 0.44, 1.0);
  const worldPerPxY = worldPerPxX * pitchScale;

  // Dragging fingers RIGHT (+panDx) slides the map RIGHT -> camera target moves LEFT (-right)
  // Dragging fingers DOWN (+panDy) slides the map DOWN -> camera target moves UP/FORWARD (+forward)
  const nextX = baseTargetX - panDx * worldPerPxX * rx + panDy * worldPerPxY * fx;
  const nextZ = baseTargetZ - panDx * worldPerPxX * rz + panDy * worldPerPxY * fz;

  return {
    targetX: clamp(nextX, -worldHalf, worldHalf),
    targetZ: clamp(nextZ, -worldHalf, worldHalf),
  };
}

/**
 * Lightweight exponential-damping angular accumulator for `anchor_orbit`.
 * Gives responsive follow while sliding and a tiny, strictly-bounded settle cushion on lift
 * (zero runaway drift, strict polar angle clamping).
 */
export class AnchorOrbitDamper {
  private pendingTheta = 0;
  private pendingPhi = 0;

  public addDelta(dTheta: number, dPhi: number): void {
    this.pendingTheta = clamp(this.pendingTheta + dTheta, -0.65, 0.65);
    this.pendingPhi = clamp(this.pendingPhi + dPhi, -0.45, 0.45);
  }

  /** Bound residual momentum on clean finger lift so camera settles gently without drifting */
  public clampReleaseTail(): void {
    this.pendingTheta = clamp(this.pendingTheta, -0.055, 0.055);
    this.pendingPhi = clamp(this.pendingPhi, -0.035, 0.035);
  }

  public clear(): void {
    this.pendingTheta = 0;
    this.pendingPhi = 0;
  }

  public hasPending(): boolean {
    return Math.abs(this.pendingTheta) > 1e-5 || Math.abs(this.pendingPhi) > 1e-5;
  }

  /**
   * Advance damping by `dt` seconds and return the spherical delta to apply this frame.
   * When `instant` is true (e.g. software WebGL), consumes 100% immediately.
   */
  public step(
    dt: number,
    isActivelySliding: boolean,
    instant = false,
  ): { stepTheta: number; stepPhi: number } {
    if (!this.hasPending()) {
      this.pendingTheta = 0;
      this.pendingPhi = 0;
      return { stepTheta: 0, stepPhi: 0 };
    }
    if (instant) {
      const stepTheta = this.pendingTheta;
      const stepPhi = this.pendingPhi;
      this.pendingTheta = 0;
      this.pendingPhi = 0;
      return { stepTheta, stepPhi };
    }
    const rate = isActivelySliding ? 26 : 30;
    const alpha = 1 - Math.exp(-rate * Math.max(dt, 0.001));
    const stepTheta = this.pendingTheta * alpha;
    const stepPhi = this.pendingPhi * alpha;
    this.pendingTheta -= stepTheta;
    this.pendingPhi -= stepPhi;
    if (Math.abs(this.pendingTheta) < 1e-5) this.pendingTheta = 0;
    if (Math.abs(this.pendingPhi) < 1e-5) this.pendingPhi = 0;
    return { stepTheta, stepPhi };
  }
}

/**
 * Pure spherical camera step helper — enforces min/max polar angle & distance clamping.
 */
export function applySphericalOrbitStep(
  spherical: { radius: number; phi: number; theta: number },
  dTheta: number,
  dPhi: number,
  limits: { minPolarAngle: number; maxPolarAngle: number; minDistance: number; maxDistance: number },
): { radius: number; phi: number; theta: number; appliedRotate: number } {
  const prevTheta = spherical.theta;
  const prevPhi = spherical.phi;
  const nextTheta = prevTheta + dTheta;
  const nextPhi = clamp(prevPhi + dPhi, limits.minPolarAngle, limits.maxPolarAngle);
  const nextRadius = clamp(spherical.radius, limits.minDistance, limits.maxDistance);
  const appliedRotate = Math.hypot(nextTheta - prevTheta, nextPhi - prevPhi);
  return {
    radius: nextRadius,
    phi: nextPhi,
    theta: nextTheta,
    appliedRotate,
  };
}

export const WHEEL_ZOOM_STEP_BASE = 1.068; // ~6.8% per standard mouse-wheel notch (gentle & precise)
export const WHEEL_ZOOM_MAX_NOTCHES_PER_EVENT = 2.2;

/**
 * Normalizes browser WheelEvent deltaY across pixel / line / page modes
 * and clamps sudden trackpad or high-DPI spikes.
 */
export function normalizeWheelNotches(deltaY: number, deltaMode: number): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) return 0;
  let notches = deltaY / 100;
  if (deltaMode === 1) {
    // DOM_DELTA_LINE
    notches = deltaY / 3;
  } else if (deltaMode === 2) {
    // DOM_DELTA_PAGE
    notches = deltaY * 2;
  }
  return clamp(notches, -WHEEL_ZOOM_MAX_NOTCHES_PER_EVENT, WHEEL_ZOOM_MAX_NOTCHES_PER_EVENT);
}

/**
 * Computes the next clamped camera target distance for a wheel event.
 */
export function computeWheelZoomTargetRadius(
  baseRadius: number,
  deltaY: number,
  deltaMode: number,
  minDistance: number,
  maxDistance: number,
): number {
  const notches = normalizeWheelNotches(deltaY, deltaMode);
  if (notches === 0) return clamp(baseRadius, minDistance, maxDistance);
  const factor = Math.pow(WHEEL_ZOOM_STEP_BASE, notches);
  return clamp(baseRadius * factor, minDistance, maxDistance);
}

/**
 * Frame-rate independent exponential damping step toward the smooth wheel zoom target radius.
 */
export function stepSmoothWheelZoom(
  currentRadius: number,
  targetRadius: number,
  dt: number,
  minDistance: number,
  maxDistance: number,
  instant = false,
): { nextRadius: number; done: boolean } {
  const clampedTarget = clamp(targetRadius, minDistance, maxDistance);
  if (instant || Math.abs(clampedTarget - currentRadius) < 0.008) {
    return { nextRadius: clampedTarget, done: true };
  }
  const alpha = 1 - Math.exp(-13 * Math.max(dt, 0.001));
  const nextRadius = clamp(
    currentRadius + (clampedTarget - currentRadius) * alpha,
    minDistance,
    maxDistance,
  );
  const done = Math.abs(clampedTarget - nextRadius) < 0.008;
  return { nextRadius: done ? clampedTarget : nextRadius, done };
}

export interface AnchoredZoomGoal {
  radius: number;
  targetX: number;
  targetZ: number;
}

/**
 * Computes the next camera radius and horizontal target shift so that zooming around
 * a world anchor point `(anchorX, anchorZ)` (under the mouse cursor or two-finger midpoint)
 * keeps that world point fixed on screen with zero jump, safely clamped at grazing angles
 * and world boundaries.
 */
export function computeAnchoredZoomGoal(params: {
  baseRadius: number;
  nextRadius: number;
  targetX: number;
  targetZ: number;
  anchorX: number | null;
  anchorZ: number | null;
  minDistance: number;
  maxDistance: number;
  worldHalf: number;
}): AnchoredZoomGoal {
  const {
    baseRadius,
    targetX,
    targetZ,
    anchorX,
    anchorZ,
    minDistance,
    maxDistance,
    worldHalf,
  } = params;
  const clampedNext = clamp(params.nextRadius, minDistance, maxDistance);
  if (
    baseRadius < 1e-4 ||
    anchorX === null ||
    anchorZ === null ||
    !Number.isFinite(anchorX) ||
    !Number.isFinite(anchorZ)
  ) {
    return {
      radius: clampedNext,
      targetX: clamp(targetX, -worldHalf, worldHalf),
      targetZ: clamp(targetZ, -worldHalf, worldHalf),
    };
  }

  const ratio = clampedNext / baseRadius;
  const shiftFactor = 1 - ratio;
  if (Math.abs(shiftFactor) < 1e-6) {
    return {
      radius: clampedNext,
      targetX: clamp(targetX, -worldHalf, worldHalf),
      targetZ: clamp(targetZ, -worldHalf, worldHalf),
    };
  }

  let dx = anchorX - targetX;
  let dz = anchorZ - targetZ;
  const distToAnchor = Math.hypot(dx, dz);
  // Prevent extreme horizon ray hits from whipping the camera target far away
  const maxAnchorDist = Math.max(24, baseRadius * 2.1);
  if (distToAnchor > maxAnchorDist) {
    const k = maxAnchorDist / distToAnchor;
    dx *= k;
    dz *= k;
  }

  return {
    radius: clampedNext,
    targetX: clamp(targetX + dx * shiftFactor, -worldHalf, worldHalf),
    targetZ: clamp(targetZ + dz * shiftFactor, -worldHalf, worldHalf),
  };
}

/**
 * Simultaneously exponentially lerps camera radius and horizontal target `(targetX, targetZ)`
 * at the same damping alpha so the anchored cursor/midpoint stays locked smoothly without pop.
 */
export function stepAnchoredZoomLerp(
  current: AnchoredZoomGoal,
  goal: AnchoredZoomGoal,
  dt: number,
  limits: { minDistance: number; maxDistance: number; worldHalf: number },
  lambda = 14,
  instant = false,
): { next: AnchoredZoomGoal; done: boolean; radiusDelta: number } {
  const goalRadius = clamp(goal.radius, limits.minDistance, limits.maxDistance);
  const goalTx = clamp(goal.targetX, -limits.worldHalf, limits.worldHalf);
  const goalTz = clamp(goal.targetZ, -limits.worldHalf, limits.worldHalf);

  const dr = goalRadius - current.radius;
  const dtx = goalTx - current.targetX;
  const dtz = goalTz - current.targetZ;

  if (instant || (Math.abs(dr) < 0.008 && Math.hypot(dtx, dtz) < 0.006)) {
    return {
      next: { radius: goalRadius, targetX: goalTx, targetZ: goalTz },
      done: true,
      radiusDelta: Math.abs(goalRadius - current.radius),
    };
  }

  const alpha = 1 - Math.exp(-lambda * Math.max(dt, 0.001));
  const nextRadius = clamp(current.radius + dr * alpha, limits.minDistance, limits.maxDistance);
  const nextTx = clamp(current.targetX + dtx * alpha, -limits.worldHalf, limits.worldHalf);
  const nextTz = clamp(current.targetZ + dtz * alpha, -limits.worldHalf, limits.worldHalf);

  const done =
    Math.abs(goalRadius - nextRadius) < 0.008 &&
    Math.hypot(goalTx - nextTx, goalTz - nextTz) < 0.006;

  return {
    next: done
      ? { radius: goalRadius, targetX: goalTx, targetZ: goalTz }
      : { radius: nextRadius, targetX: nextTx, targetZ: nextTz },
    done,
    radiusDelta: Math.abs((done ? goalRadius : nextRadius) - current.radius),
  };
}
