import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface HorizontalMaterialStripProps {
  children: ReactNode;
  /** Change token (e.g. active dockTab / tool category) to re-measure scroll overflow immediately */
  measureKey: string;
  className?: string;
}

/**
 * Horizontal material/sub-tool strip for the bottom Asset Dock:
 * - Scroll-snap aligned items with generous end padding so the last item is 100% uncovered & clickable
 * - Dynamic Xuan-paper fade masks + tactile scroll cue buttons whenever overflow exists
 * - Smooth mouse-wheel horizontal gliding on desktop and native touch momentum on mobile
 */
export function HorizontalMaterialStrip({
  children,
  measureKey,
  className = '',
}: HorizontalMaterialStripProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollCue = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 4) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft < maxScroll - 4);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    updateScrollCue();
    const rafId = window.requestAnimationFrame(updateScrollCue);

    const onScroll = () => updateScrollCue();
    el.addEventListener('scroll', onScroll, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => updateScrollCue());
      ro.observe(el);
    }
    window.addEventListener('resize', updateScrollCue, { passive: true });

    return () => {
      window.cancelAnimationFrame(rafId);
      el.removeEventListener('scroll', onScroll);
      ro?.disconnect();
      window.removeEventListener('resize', updateScrollCue);
    };
  }, [measureKey, updateScrollCue]);

  const scrollByStep = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const step = Math.max(140, Math.round(el.clientWidth * 0.72));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  return (
    <div
      data-material-strip="true"
      data-can-scroll-left={canScrollLeft ? 'true' : 'false'}
      data-can-scroll-right={canScrollRight ? 'true' : 'false'}
      className={`relative z-10 mb-2 flex items-center gap-1 ${className}`}
    >
      {/* Left Interactive Scroll-Prev Button (external flex sibling so icons are never covered/clipped) */}
      {canScrollLeft && (
        <button
          type="button"
          data-material-strip-prev="true"
          aria-label="向左查看更多素材"
          title="向左滑动查看前面素材"
          onClick={() => scrollByStep(-1)}
          className="flex h-8 w-7 shrink-0 items-center justify-center rounded-xl border border-[#b98a3c]/55 bg-[#fff8ec]/95 text-[#6f5841] shadow-sm transition-colors hover:bg-[#efe0be] hover:text-[#2c1d11] active:scale-95"
        >
          <ChevronLeft className="h-4 w-4 shrink-0" />
        </button>
      )}

      <div className="relative min-w-0 flex-1 overflow-hidden">
        <div
          ref={scrollerRef}
          data-material-strip-scroll="true"
          onWheel={(e) => {
            const el = scrollerRef.current;
            if (!el || el.scrollWidth <= el.clientWidth + 4) return;
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              el.scrollLeft += e.deltaY;
            }
          }}
          className="material-strip-scroll no-scrollbar flex items-center gap-1.5 overflow-x-auto scroll-smooth px-0.5 py-0.5"
        >
          {children}
          {/* Safe trailing spacer so the last material card/button is always completely clear and tappable */}
          <span aria-hidden="true" className="w-3 shrink-0" />
        </div>

        {/* Subtle non-obstructing edge cue fades */}
        {canScrollLeft && (
          <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-2.5 bg-gradient-to-r from-[#fff8ec]/75 to-transparent" />
        )}
        {canScrollRight && (
          <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-2.5 bg-gradient-to-l from-[#fff8ec]/75 to-transparent" />
        )}
      </div>

      {/* Right Interactive Scroll-Next Button (external flex sibling so 宫灯 and edge icons stay 100% unclipped) */}
      {canScrollRight && (
        <button
          type="button"
          data-material-strip-next="true"
          aria-label="向右查看更多素材"
          title="向右滑动查看其余素材"
          onClick={() => scrollByStep(1)}
          className="flex h-8 w-7 shrink-0 items-center justify-center rounded-xl border border-[#b98a3c]/55 bg-[#fff8ec]/95 text-[#8a1f2d] shadow-sm transition-colors hover:bg-[#efe0be] active:scale-95"
        >
          <ChevronRight className="h-4 w-4 shrink-0" />
        </button>
      )}
    </div>
  );
}
