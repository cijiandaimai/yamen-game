import { useEffect, useRef, useState } from 'react';
import type { DialogueLine } from '../types/act2';

interface Act2DialogueModalProps {
  lines: DialogueLine[];
  onComplete: (choiceValue?: string) => void;
}

const PORTRAIT_MAP: Record<DialogueLine['speakerKey'], string> = {
  xianling: '/assets/portraits/xianling.webp',
  qibao: '/assets/portraits/qibao.webp',
  yanran: '/assets/portraits/yanran.webp',
  zhuang: '/assets/portraits/zhuang.webp',
};

/**
 * Authoritative a2Dlg portrait dialogue box per Plan Section 11:
 * - #fff8ec xuan paper + #b98a3c gilded border + #8a1f2d crimson speaker name
 * - 400ms anti-double-click cooldown
 * - Circular surname badge fallback if portrait fails to load
 * - Skip button + choice buttons
 */
export function Act2DialogueModal({ lines, onComplete }: Act2DialogueModalProps) {
  const [idx, setIdx] = useState(0);
  const [imgFailed, setImgFailed] = useState<Record<string, boolean>>({});
  const lastStepTimeRef = useRef<number>(Date.now());

  useEffect(() => {
    setIdx(0);
    lastStepTimeRef.current = Date.now();
  }, [lines]);

  const current = lines[idx];
  if (!current) return null;

  const portraitUrl = PORTRAIT_MAP[current.speakerKey];
  const showFallbackBadge = !portraitUrl || imgFailed[current.speakerKey];
  const surnameChar = current.speakerName.slice(0, 1);

  const handleNext = () => {
    const now = Date.now();
    if (now - lastStepTimeRef.current < 400) return;
    lastStepTimeRef.current = now;
    if (idx + 1 >= lines.length) {
      onComplete();
    } else {
      setIdx((v) => v + 1);
    }
  };

  const handleChoice = (value: string) => {
    const now = Date.now();
    if (now - lastStepTimeRef.current < 400) return;
    lastStepTimeRef.current = now;
    onComplete(value);
  };

  const handleSkip = () => {
    if (current.choices && current.choices.length > 0) {
      onComplete(current.choices[0].value);
    } else {
      onComplete();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-end p-4 sm:p-6"
      style={{ backgroundColor: 'rgba(26, 18, 37, 0.84)' }}
      role="dialog"
      aria-modal="true"
    >
      <div className="mb-3 flex flex-col items-center">
        {showFallbackBadge ? (
          <div className="flex h-24 w-24 items-center justify-center rounded-full border-2 border-[#b98a3c] bg-[#8a1f2d] font-serif-cn text-4xl font-bold text-[#fff8ec] shadow-xl">
            {surnameChar}
          </div>
        ) : (
          <img
            src={portraitUrl}
            alt={current.speakerName}
            onError={() => setImgFailed((prev) => ({ ...prev, [current.speakerKey]: true }))}
            className="max-h-[38vh] w-auto select-none object-contain drop-shadow-[0_12px_24px_rgba(0,0,0,0.6)]"
          />
        )}
      </div>

      <div className="w-full max-w-[490px] rounded-2xl border-[2.5px] border-[#b98a3c] bg-[#fff8ec] p-5 text-[#2c1d11] shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <div className="font-serif-cn text-lg font-bold tracking-wider text-[#8a1f2d]">
            {current.speakerName}
          </div>
          <span className="tabular-nums text-xs text-[#6f5841]">
            {idx + 1} / {lines.length}
          </span>
        </div>

        <p className="mt-2.5 min-h-[56px] text-[15px] leading-relaxed text-[#2c1d11]">
          {current.text}
        </p>

        {current.choices && current.choices.length > 0 ? (
          <div className="mt-4 flex flex-col gap-2.5">
            {current.choices.map((ch) => (
              <button
                key={ch.value}
                type="button"
                onClick={() => handleChoice(ch.value)}
                className="flex min-h-[46px] w-full items-center justify-between rounded-xl border-2 border-[#b98a3c] bg-[#f7ebd1] px-4 py-2.5 text-left transition-colors hover:bg-[#8a1f2d] hover:text-[#fff8ec]"
              >
                <span className="font-serif-cn text-[15px] font-bold">{ch.label}</span>
                {ch.sublabel && (
                  <span className="tabular-nums text-xs font-semibold opacity-85">{ch.sublabel}</span>
                )}
              </button>
            ))}
          </div>
        ) : (
          <div className="mt-4 flex items-center justify-between">
            <button
              type="button"
              onClick={handleSkip}
              className="min-h-[40px] rounded-lg border border-[#b98a3c]/60 px-3.5 py-1.5 text-xs font-semibold text-[#6f5841] hover:bg-[#efe1c2]"
            >
              跳过剧情
            </button>
            <button
              type="button"
              onClick={handleNext}
              className="seal-btn min-h-[42px] rounded-xl px-5 py-2 font-serif-cn text-sm font-bold tracking-wider"
            >
              {idx + 1 >= lines.length ? '领命动工' : '继续 ▶'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
