import { useRef, useState, type ReactNode, type TouchEvent } from 'react';
import { CalendarArrowUp, CheckCircle2 } from 'lucide-react';

interface SwipeableTaskRowProps {
  children: ReactNode;
  rightLabel?: string;
  leftLabel?: string;
  onSwipeRight?: () => void;
  onSwipeLeft?: () => void;
}

const SWIPE_TRIGGER_PX = 64;
const MAX_OFFSET_PX = 92;

export function SwipeableTaskRow({
  children,
  rightLabel = 'Hoàn thành',
  leftLabel = 'Dời ngày mai',
  onSwipeRight,
  onSwipeLeft,
}: SwipeableTaskRowProps) {
  const startRef = useRef<{ x: number; y: number; locked: 'h' | 'v' | null } | null>(null);
  const [offsetX, setOffsetX] = useState(0);

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    if (!t) return;
    startRef.current = { x: t.clientX, y: t.clientY, locked: null };
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    const start = startRef.current;
    const t = e.touches[0];
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;

    if (!start.locked) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      start.locked = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'h' : 'v';
    }
    if (start.locked !== 'h') return;

    if (dx > 0 && !onSwipeRight) return;
    if (dx < 0 && !onSwipeLeft) return;

    const clamped = Math.max(-MAX_OFFSET_PX, Math.min(MAX_OFFSET_PX, dx));
    setOffsetX(clamped);
  };

  const handleTouchCancel = () => {
    startRef.current = null;
    setOffsetX(0);
  };

  const handleTouchEnd = () => {
    const finalOffset = offsetX;
    startRef.current = null;
    setOffsetX(0);

    if (finalOffset >= SWIPE_TRIGGER_PX && onSwipeRight) {
      onSwipeRight();
    } else if (finalOffset <= -SWIPE_TRIGGER_PX && onSwipeLeft) {
      onSwipeLeft();
    }
  };

  return (
    <div className="relative overflow-hidden rounded-xl">
      {offsetX > 8 && (
        <div
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-start bg-emerald-600 px-4 text-xs font-semibold text-white"
        >
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4" />
            <span>{rightLabel}</span>
          </span>
        </div>
      )}
      {offsetX < -8 && (
        <div
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-end bg-amber-500 px-4 text-xs font-semibold text-slate-950"
        >
          <span className="inline-flex items-center gap-1.5">
            <span>{leftLabel}</span>
            <CalendarArrowUp className="h-4 w-4" />
          </span>
        </div>
      )}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        style={{
          transform: offsetX !== 0 ? `translate3d(${offsetX}px, 0, 0)` : undefined,
          transition: offsetX === 0 ? 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none',
        }}
        className="relative z-10 touch-pan-y"
      >
        {children}
      </div>
    </div>
  );
}
