/**
 * Shared Keyboard Panning Utilities (Arrow Keys + WASD) for 2D Blueprint & 3D Diorama
 *
 * Design guarantees:
 * - Hold-to-pan continuously using requestAnimationFrame delta time, stops immediately on keyup/blur.
 * - Normalizes diagonal input so W+D doesn't move faster than W alone.
 * - Never triggers while typing/focusing inside INPUT, TEXTAREA, SELECT, or contentEditable elements.
 * - Never triggers when Ctrl/Meta/Alt modifiers are held (preserves Ctrl+Z / Ctrl+Y / browser shortcuts).
 * - Zero conflict with existing build shortcuts (B / P / V / E / H / 1-4 / Esc).
 */

export type PanKeyCode =
  | 'ArrowUp'
  | 'ArrowDown'
  | 'ArrowLeft'
  | 'ArrowRight'
  | 'KeyW'
  | 'KeyA'
  | 'KeyS'
  | 'KeyD';

const PAN_KEY_CODES = new Set<string>([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
]);

/** Map KeyboardEvent.code or key fallback to canonical PanKeyCode, or null if not a pan key. */
export function normalizePanKeyCode(code?: string, key?: string): PanKeyCode | null {
  if (code && PAN_KEY_CODES.has(code)) {
    return code as PanKeyCode;
  }
  const lower = (key ?? '').toLowerCase();
  if (lower === 'arrowup') return 'ArrowUp';
  if (lower === 'arrowdown') return 'ArrowDown';
  if (lower === 'arrowleft') return 'ArrowLeft';
  if (lower === 'arrowright') return 'ArrowRight';
  if (lower === 'w') return 'KeyW';
  if (lower === 'a') return 'KeyA';
  if (lower === 's') return 'KeyS';
  if (lower === 'd') return 'KeyD';
  return null;
}

/**
 * Returns true if keyboard panning must be suppressed because the user is typing in an input/editor.
 */
export function isEditableKeyboardTarget(target: EventTarget | null | undefined): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
    closest?: (selector: string) => unknown;
  };
  const tag = (el.tagName ?? '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  if (typeof el.getAttribute === 'function') {
    const ce = el.getAttribute('contenteditable');
    if (ce !== null && ce !== 'false') return true;
    const role = el.getAttribute('role');
    if (role === 'textbox' || role === 'combobox' || role === 'searchbox') return true;
  }
  if (typeof el.closest === 'function') {
    if (el.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) {
      return true;
    }
  }
  return false;
}

/**
 * Computes normalized pan direction vector from held keys:
 * - right: -1 (Left / A) to +1 (Right / D)
 * - forward: +1 (Up / W) to -1 (Down / S)
 */
export function resolvePanAxes(heldKeys: ReadonlySet<PanKeyCode>): {
  right: number;
  forward: number;
} {
  let right = 0;
  let forward = 0;
  if (heldKeys.has('ArrowRight') || heldKeys.has('KeyD')) right += 1;
  if (heldKeys.has('ArrowLeft') || heldKeys.has('KeyA')) right -= 1;
  if (heldKeys.has('ArrowUp') || heldKeys.has('KeyW')) forward += 1;
  if (heldKeys.has('ArrowDown') || heldKeys.has('KeyS')) forward -= 1;

  if (right !== 0 && forward !== 0) {
    const inv = 1 / Math.SQRT2;
    right *= inv;
    forward *= inv;
  }
  return { right, forward };
}

/** Clamps a world coordinate cleanly inside [-halfExtent, +halfExtent]. */
export function clampPanCoord(val: number, halfExtent: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(-halfExtent, Math.min(halfExtent, val));
}

export interface KeyboardPanLoopOptions {
  /** Called each animation frame while at least one pan key is held. */
  onPanStep: (right: number, forward: number, dtSec: number) => void;
  /** Optional dynamic predicate; when false, panning pauses and clears held keys. */
  isEnabled?: () => boolean;
}

export const KEYBOARD_PAN_TAP_DT_SEC = 0.14;
const KEYBOARD_PAN_HOLD_GRACE_MS = 110;

/**
 * Attaches window keydown/keyup/blur/visibilitychange listeners and runs a smooth
 * requestAnimationFrame loop while Arrow/WASD keys are held, plus an immediate crisp
 * pan step on a single key tap so quick taps never get dropped before the first rAF.
 * Returns a cleanup disposer.
 */
export function attachKeyboardPanLoop(options: KeyboardPanLoopOptions): () => void {
  const held = new Set<PanKeyCode>();
  let rafId: number | null = null;
  let lastTs = 0;
  let holdResumeTs = 0;

  const stopLoop = () => {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastTs = 0;
    holdResumeTs = 0;
  };

  const clearHeld = () => {
    held.clear();
    stopLoop();
  };

  const tick = (now: number) => {
    if (options.isEnabled && !options.isEnabled()) {
      clearHeld();
      return;
    }
    if (held.size === 0) {
      stopLoop();
      return;
    }
    if (holdResumeTs > 0 && now < holdResumeTs) {
      lastTs = now;
      rafId = window.requestAnimationFrame(tick);
      return;
    }
    const dtSec = lastTs > 0 ? Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000)) : 1 / 60;
    lastTs = now;

    const { right, forward } = resolvePanAxes(held);
    if (right !== 0 || forward !== 0) {
      options.onPanStep(right, forward, dtSec);
    }
    rafId = window.requestAnimationFrame(tick);
  };

  const startLoopIfNeeded = () => {
    if (rafId === null && held.size > 0) {
      lastTs = 0;
      rafId = window.requestAnimationFrame(tick);
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (options.isEnabled && !options.isEnabled()) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isEditableKeyboardTarget(e.target) || isEditableKeyboardTarget(document.activeElement)) {
      return;
    }
    const panKey = normalizePanKeyCode(e.code, e.key);
    if (!panKey) return;

    // Prevent browser scrolling on Arrow keys
    if (panKey.startsWith('Arrow')) {
      e.preventDefault();
    }
    const isFreshTap = !e.repeat && !held.has(panKey);
    held.add(panKey);
    if (isFreshTap) {
      const { right, forward } = resolvePanAxes(held);
      if (right !== 0 || forward !== 0) {
        options.onPanStep(right, forward, KEYBOARD_PAN_TAP_DT_SEC);
      }
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      holdResumeTs = now + KEYBOARD_PAN_HOLD_GRACE_MS;
    }
    startLoopIfNeeded();
  };

  const onKeyUp = (e: KeyboardEvent) => {
    const panKey = normalizePanKeyCode(e.code, e.key);
    if (!panKey) return;
    held.delete(panKey);
    if (held.size === 0) {
      stopLoop();
    }
  };

  const onVisibilityChange = () => {
    if (document.hidden) clearHeld();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clearHeld);
  document.addEventListener('visibilitychange', onVisibilityChange);

  return () => {
    clearHeld();
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', clearHeld);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
}
