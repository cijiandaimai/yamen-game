import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';

interface DragHandleProps {
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
  onDoubleClick: (e: ReactMouseEvent<HTMLElement>) => void;
}

/**
 * 10px transparent perimeter edge drag hotzones around a floating panel.
 * Captures Pointer Events via `data-drag-zone="true"` with `touch-action: none`
 * so dragging any border moves the panel cleanly without leaking to 3D OrbitControls.
 */
export function PanelEdgeHotzones({
  dragHandleProps,
  roundedClass = 'rounded-2xl',
}: {
  dragHandleProps: DragHandleProps;
  roundedClass?: string;
}) {
  return (
    <>
      {/* Top 10px edge */}
      <div
        data-drag-zone="true"
        aria-hidden="true"
        title="按住边缘拖动 · 双击复位"
        {...dragHandleProps}
        className={`xuan-drag-handle pointer-events-auto absolute inset-x-0 top-0 z-[5] h-[10px] ${roundedClass}`}
      />
      {/* Bottom 10px edge */}
      <div
        data-drag-zone="true"
        aria-hidden="true"
        title="按住边缘拖动 · 双击复位"
        {...dragHandleProps}
        className={`xuan-drag-handle pointer-events-auto absolute inset-x-0 bottom-0 z-[5] h-[10px] ${roundedClass}`}
      />
      {/* Left 10px edge */}
      <div
        data-drag-zone="true"
        aria-hidden="true"
        title="按住边缘拖动 · 双击复位"
        {...dragHandleProps}
        className={`xuan-drag-handle pointer-events-auto absolute inset-y-0 left-0 z-[5] w-[10px] ${roundedClass}`}
      />
      {/* Right 10px edge */}
      <div
        data-drag-zone="true"
        aria-hidden="true"
        title="按住边缘拖动 · 双击复位"
        {...dragHandleProps}
        className={`xuan-drag-handle pointer-events-auto absolute inset-y-0 right-0 z-[5] w-[10px] ${roundedClass}`}
      />
    </>
  );
}

/**
 * Compact ⠿ braille-dots grip handle for floating toolbars and cards.
 * Single drag moves the panel; double-click resets it back to its default dock position.
 */
export function DragGripHandle({
  dragHandleProps,
  className = '',
  title = '按住拖动 · 双击复位',
  orientation = 'vertical',
  tutorialTargetId,
}: {
  dragHandleProps: DragHandleProps;
  className?: string;
  title?: string;
  orientation?: 'vertical' | 'horizontal';
  tutorialTargetId?: string;
}) {
  return (
    <span
      role="button"
      tabIndex={0}
      data-drag-zone="true"
      data-tutorial-grip="true"
      data-tutorial-target={tutorialTargetId}
      aria-label={title}
      title={title}
      {...dragHandleProps}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          dragHandleProps.onDoubleClick(e as unknown as ReactMouseEvent<HTMLElement>);
        }
      }}
      className={`xuan-drag-handle inline-flex shrink-0 items-center justify-center rounded-md text-[#7d6347] hover:bg-[#efe0be]/70 hover:text-[#2c1d11] ${
        orientation === 'horizontal' ? 'h-4 px-2 text-[12px] tracking-[2px]' : 'h-7 w-5 text-[14px]'
      } ${className}`}
    >
      {orientation === 'horizontal' ? '⋯ ⠿ ⋯' : '⠿'}
    </span>
  );
}
