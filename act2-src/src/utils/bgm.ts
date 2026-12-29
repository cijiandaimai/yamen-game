export const BGM_MUTE_STORAGE_KEY = 'yamen_bgm_muted';
export const LEGACY_ACT2_MUTE_STORAGE_KEY = 'yamenAct2Muted';
export const LEGACY_BGM_MUTE_STORAGE_KEY = 'yamenAudioMuted';
export const BGM_TARGET_VOLUME = 0.45;
export const BGM_FADE_DURATION_MS = 600;

export interface BgmSnapshot {
  muted: boolean;
  playing: boolean;
  unlocked: boolean;
  /** True when user has not muted BGM, but browser autoplay policy blocked or deferred playback until an explicit gesture succeeds. */
  autoplayBlocked: boolean;
  loadError: boolean;
  src: string;
}

type BgmListener = (snapshot: BgmSnapshot) => void;

/**
 * Resolve the shared Act 1 BGM URL from the current page URL without adding a duplicate audio file.
 * Both `/act2/` and `/` resolve `../bgm.mp3` cleanly to `<origin>/bgm.mp3`.
 */
export function resolveBgmUrl(baseHref?: string): string {
  const href =
    baseHref ??
    (typeof window !== 'undefined' && window.location?.href
      ? window.location.href
      : 'http://localhost:3000/');
  try {
    return new URL('../bgm.mp3', href).href;
  } catch {
    return '../bgm.mp3';
  }
}

function parseMuteFlag(raw: string | null): boolean | null {
  if (raw === '1' || raw === 'true') return true;
  if (raw === '0' || raw === 'false') return false;
  return null;
}

export function readStoredBgmMuted(
  storage?: Pick<Storage, 'getItem'> | null,
): boolean {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return false;
  try {
    const primary = parseMuteFlag(store.getItem(BGM_MUTE_STORAGE_KEY));
    if (primary !== null) return primary;
    // Migration read-only from legacy Act 2 key (never written back)
    const legacyAct2 = parseMuteFlag(store.getItem(LEGACY_ACT2_MUTE_STORAGE_KEY));
    if (legacyAct2 !== null) return legacyAct2;
    const legacyAudio = parseMuteFlag(store.getItem(LEGACY_BGM_MUTE_STORAGE_KEY));
    if (legacyAudio !== null) return legacyAudio;
  } catch {
    // Ignore storage access restrictions
  }
  return false;
}

export function writeStoredBgmMuted(
  muted: boolean,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return;
  const val = muted ? '1' : '0';
  try {
    store.setItem(BGM_MUTE_STORAGE_KEY, val);
  } catch {
    // Ignore storage quota / privacy errors
  }
}

export class Act2BgmController {
  private audio: HTMLAudioElement | null = null;
  private listeners = new Set<BgmListener>();
  private muted: boolean;
  private playing = false;
  private unlocked = false;
  private autoplayBlocked = false;
  private loadError = false;
  private initialized = false;
  private src: string;
  private fadeTimerId: number | null = null;
  private gestureBound = false;

  constructor(baseHref?: string) {
    this.src = resolveBgmUrl(baseHref);
    this.muted = readStoredBgmMuted();
    this.autoplayBlocked = !this.muted;
  }

  public getSnapshot(): BgmSnapshot {
    return {
      muted: this.muted,
      playing: this.playing,
      unlocked: this.unlocked,
      autoplayBlocked: !this.muted && !this.loadError && !this.playing && this.autoplayBlocked,
      loadError: this.loadError,
      src: this.src,
    };
  }

  public subscribe(listener: BgmListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  private ensureAudio(): HTMLAudioElement | null {
    if (this.audio) return this.audio;
    if (typeof Audio === 'undefined') return null;

    const audio = new Audio();
    audio.src = this.src;
    audio.loop = true;
    audio.preload = 'none';
    audio.volume = 0;

    audio.addEventListener('error', this.handleAudioError);
    audio.addEventListener('playing', this.handleAudioPlaying);
    audio.addEventListener('pause', this.handleAudioPause);

    this.audio = audio;
    return audio;
  }

  private handleAudioError = (): void => {
    this.loadError = true;
    this.playing = false;
    this.autoplayBlocked = false;
    this.stopFade();
    console.warn(`[Act2BGM] 音频加载失败或暂不可用，已静默降级: ${this.src}`);
    this.emit();
  };

  private playInFlight = false;

  private handleAudioPlaying = (): void => {
    this.playInFlight = false;
    this.playing = true;
    this.unlocked = true;
    this.autoplayBlocked = false;
    this.loadError = false;
    this.unbindGestureUnlock();
    this.emit();
  };

  private handleAudioPause = (): void => {
    this.playing = false;
    this.emit();
  };

  private handleFirstGesture = (e?: Event): void => {
    // Let direct taps/clicks on the BGM toggle button go cleanly through toggleMute()
    // so capture pointerdown + button click never double-toggle and immediately mute!
    const target = e?.target;
    if (
      target &&
      typeof Element !== 'undefined' &&
      target instanceof Element &&
      target.closest('[data-bgm-toggle="true"]')
    ) {
      return;
    }
    if (this.muted) {
      this.unlocked = true;
      this.autoplayBlocked = false;
      this.unbindGestureUnlock();
      this.emit();
      return;
    }
    if (typeof document !== 'undefined' && document.hidden) return;
    if (this.playing || this.playInFlight) return;
    this.startPlaybackWithFade();
  };

  private handleVisibilityChange = (): void => {
    if (typeof document === 'undefined') return;
    if (document.hidden) {
      this.pauseInternal();
    } else if (!this.muted && this.unlocked && !this.loadError) {
      this.startPlaybackWithFade();
    }
  };

  private handleStorageSync = (e: StorageEvent): void => {
    if (e.key !== null && e.key !== BGM_MUTE_STORAGE_KEY) {
      return;
    }
    const nextMuted =
      e.key === BGM_MUTE_STORAGE_KEY
        ? (parseMuteFlag(e.newValue) ?? readStoredBgmMuted())
        : readStoredBgmMuted();
    if (nextMuted === this.muted) return;
    this.muted = nextMuted;
    if (this.muted) {
      this.autoplayBlocked = false;
      this.unbindGestureUnlock();
      this.pauseInternal();
    } else if (this.unlocked && !(typeof document !== 'undefined' && document.hidden)) {
      this.startPlaybackWithFade();
    } else {
      this.autoplayBlocked = true;
      this.bindGestureUnlock();
    }
    this.emit();
  };

  private bindGestureUnlock(): void {
    if (this.gestureBound || typeof window === 'undefined') return;
    this.gestureBound = true;
    // Include click & touchend alongside pointerdown/keydown so iOS Safari & Android WebView
    // reliably receive a valid media user-activation gesture.
    window.addEventListener('pointerdown', this.handleFirstGesture, {
      capture: true,
      passive: true,
    });
    window.addEventListener('touchend', this.handleFirstGesture, {
      capture: true,
      passive: true,
    });
    window.addEventListener('click', this.handleFirstGesture, {
      capture: true,
      passive: true,
    });
    window.addEventListener('keydown', this.handleFirstGesture, {
      capture: true,
      passive: true,
    });
  }

  private unbindGestureUnlock(): void {
    if (!this.gestureBound || typeof window === 'undefined') return;
    this.gestureBound = false;
    window.removeEventListener('pointerdown', this.handleFirstGesture, true);
    window.removeEventListener('touchend', this.handleFirstGesture, true);
    window.removeEventListener('click', this.handleFirstGesture, true);
    window.removeEventListener('keydown', this.handleFirstGesture, true);
  }

  private stopFade(): void {
    if (this.fadeTimerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.fadeTimerId);
    }
    this.fadeTimerId = null;
  }

  private startPlaybackWithFade(forceReload = false): void {
    if (this.muted || this.loadError) return;
    const audio = this.ensureAudio();
    if (!audio) {
      this.playing = false;
      this.autoplayBlocked = true;
      this.emit();
      return;
    }

    this.stopFade();
    if (forceReload) {
      try {
        audio.load();
      } catch {
        // Ignore load errors in constrained environments
      }
    }
    audio.muted = false;
    audio.volume = 0;
    this.playInFlight = true;

    let playResult: Promise<void> | undefined;
    try {
      playResult = audio.play();
    } catch (err) {
      this.playInFlight = false;
      console.warn('[Act2BGM] 自动播放受限，等待用户点击唤醒', err);
      this.playing = false;
      this.unlocked = false;
      this.autoplayBlocked = true;
      this.bindGestureUnlock();
      this.emit();
      return;
    }

    const beginFade = () => {
      this.playInFlight = false;
      if (this.muted || (typeof document !== 'undefined' && document.hidden)) {
        audio.pause();
        return;
      }
      this.playing = true;
      this.unlocked = true;
      this.autoplayBlocked = false;
      this.loadError = false;
      this.unbindGestureUnlock();
      this.emit();
      const startTime = Date.now();
      const stepMs = 30;
      if (typeof window === 'undefined') {
        audio.volume = BGM_TARGET_VOLUME;
        return;
      }
      this.fadeTimerId = window.setInterval(() => {
        if (!this.audio || this.muted || document.hidden) {
          this.stopFade();
          return;
        }
        const progress = Math.min(1, (Date.now() - startTime) / BGM_FADE_DURATION_MS);
        this.audio.volume = Number((BGM_TARGET_VOLUME * progress).toFixed(4));
        if (progress >= 1) {
          this.audio.volume = BGM_TARGET_VOLUME;
          this.stopFade();
        }
      }, stepMs);
    };

    if (playResult && typeof playResult.then === 'function') {
      playResult.then(beginFade).catch((err) => {
        this.playInFlight = false;
        const errName = (err as { name?: string } | null)?.name ?? '';
        if (errName === 'NotSupportedError' || errName === 'AbortError') {
          this.playing = false;
          this.autoplayBlocked = !this.muted && !this.loadError;
          if (!this.muted && !this.loadError) {
            this.bindGestureUnlock();
          }
          this.emit();
          return;
        }
        console.warn('[Act2BGM] 自动播放被浏览器拦截，已标记待点击开启:', err?.message ?? err);
        this.playing = false;
        this.unlocked = false;
        this.autoplayBlocked = !this.muted;
        if (!this.muted) {
          this.bindGestureUnlock();
        }
        this.emit();
      });
    } else {
      beginFade();
    }
  }

  private pauseInternal(): void {
    this.playInFlight = false;
    this.stopFade();
    if (this.audio) {
      this.audio.muted = this.muted;
      try {
        this.audio.pause();
      } catch {
        // Ignore pause error
      }
    }
    this.playing = false;
    this.emit();
  }

  public init(): void {
    if (this.initialized) return;
    this.initialized = true;
    // One-way migration read from legacy yamenAct2Muted into shared yamen_bgm_muted (never write legacy key)
    if (typeof window !== 'undefined') {
      try {
        if (window.localStorage.getItem(BGM_MUTE_STORAGE_KEY) === null) {
          const legacyVal = parseMuteFlag(window.localStorage.getItem(LEGACY_ACT2_MUTE_STORAGE_KEY));
          if (legacyVal !== null) {
            writeStoredBgmMuted(legacyVal);
          }
        }
      } catch {
        // Ignore storage restrictions
      }
    }
    this.muted = readStoredBgmMuted();
    this.autoplayBlocked = !this.muted && !this.playing;
    const audio = this.ensureAudio();
    if (audio) {
      audio.muted = this.muted;
    }
    if (!this.muted) {
      this.bindGestureUnlock();
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', this.handleStorageSync);
    }
    this.emit();
  }

  public setMuted(nextMuted: boolean): void {
    const hadLoadError = this.loadError;
    this.muted = nextMuted;
    writeStoredBgmMuted(nextMuted);

    if (nextMuted) {
      this.autoplayBlocked = false;
      this.unbindGestureUnlock();
      this.pauseInternal();
    } else {
      this.loadError = false;
      this.unlocked = true;
      this.autoplayBlocked = false;
      this.unbindGestureUnlock();
      if (!(typeof document !== 'undefined' && document.hidden)) {
        this.startPlaybackWithFade(hadLoadError);
      }
    }
    this.emit();
  }

  /**
   * Smart toggle: if unmuted but currently silent due to browser autoplay blocking or prior load error,
   * clicking the button immediately unlocks & starts playback instead of misleadingly muting it.
   */
  public toggleMute(): boolean {
    if (!this.muted && !this.playing && (this.autoplayBlocked || !this.unlocked || this.loadError)) {
      this.setMuted(false);
      return false;
    }
    const next = !this.muted;
    this.setMuted(next);
    return next;
  }

  public dispose(): void {
    if (!this.initialized) return;
    this.initialized = false;
    this.unbindGestureUnlock();
    this.stopFade();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', this.handleStorageSync);
    }
    if (this.audio) {
      this.audio.removeEventListener('error', this.handleAudioError);
      this.audio.removeEventListener('playing', this.handleAudioPlaying);
      this.audio.removeEventListener('pause', this.handleAudioPause);
      try {
        this.audio.pause();
      } catch {
        // Ignore
      }
      this.audio = null;
    }
    this.playing = false;
    this.autoplayBlocked = false;
  }
}

let singletonBgm: Act2BgmController | null = null;

export function getAct2BgmController(): Act2BgmController {
  if (!singletonBgm) {
    singletonBgm = new Act2BgmController();
  }
  return singletonBgm;
}
