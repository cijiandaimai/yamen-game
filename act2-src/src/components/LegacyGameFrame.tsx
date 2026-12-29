import { useEffect, useRef } from 'react';

interface LegacyGameFrameProps {
  mode: 'act1' | 'county_grid';
  syncToken: number;
  onRequestWorkbench: () => void;
  onExternalStateSync: () => void;
}

/**
 * Preserves 100% of original index.html Act 1 tower defense & Act 2 6x6 county management,
 * synchronized in real time with the React S01-S03 workbench via shared localStorage & postMessage.
 */
export function LegacyGameFrame({
  mode,
  syncToken,
  onRequestWorkbench,
  onExternalStateSync,
}: LegacyGameFrameProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const initialQueryMode = useRef(mode === 'county_grid' ? 'act2' : 'act1');

  useEffect(() => {
    const handleMessage = (ev: MessageEvent) => {
      if (!ev.data || typeof ev.data.type !== 'string') return;
      if (ev.data.type === 'YAMEN_OPEN_WORKBENCH') {
        onRequestWorkbench();
      } else if (ev.data.type === 'YAMEN_STATE_SYNC') {
        onExternalStateSync();
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onExternalStateSync, onRequestWorkbench]);

  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      { type: mode === 'county_grid' ? 'YAMEN_SHOW_ACT2' : 'YAMEN_SHOW_ACT1' },
      '*',
    );
  }, [mode]);

  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage({ type: 'YAMEN_REFRESH_ACT2' }, '*');
  }, [syncToken]);

  return (
    <iframe
      ref={iframeRef}
      src={`/legacy-game.html?mode=${initialQueryMode.current}`}
      title={mode === 'county_grid' ? '第二幕 6×6 县城政务' : '第一幕 衙门守卫'}
      className="h-full w-full border-0 bg-[#f3e9d2]"
    />
  );
}
