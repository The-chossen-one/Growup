import { useEffect, useState } from 'react';
import { Check, CloudRain, Minimize2, Volume2, VolumeX, Waves } from 'lucide-react';
import {
  setAmbientVolume,
  startAmbientSound,
  stopAmbientSound,
  type AmbientSoundMode,
} from '../../lib/ambientAudio';
import { formatClock } from '../../lib/focus';
import type { FocusSessionWithTask } from './focusService';
import { useFocusCountdown } from './useRealtimeFocus';

interface ZenFocusOverlayProps {
  session: FocusSessionWithTask;
  busy: boolean;
  onComplete: () => void;
  onClose: () => void;
}

export function ZenFocusOverlay({ session, busy, onComplete, onClose }: ZenFocusOverlayProps) {
  const remainingSeconds = useFocusCountdown(session);
  const [soundMode, setSoundMode] = useState<AmbientSoundMode>('off');
  const [volume, setVolume] = useState(0.4);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      stopAmbientSound();
    };
  }, [onClose]);

  const handleSoundChange = (next: AmbientSoundMode) => {
    setSoundMode(next);
    if (next === 'off') {
      stopAmbientSound();
    } else {
      startAmbientSound(next, volume);
    }
  };

  const handleVolumeChange = (nextVol: number) => {
    setVolume(nextVol);
    setAmbientVolume(nextVol);
  };

  const totalSec = Math.max(1, session.planned_minutes * 60);
  const pct = Math.min(100, Math.max(0, Math.round(((totalSec - remainingSeconds) / totalSec) * 100)));
  const radius = 104;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (pct / 100) * circumference;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chế độ Zen Focus toàn màn hình"
      className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-[#060911] p-6 text-slate-100"
    >
      <div className="flex w-full max-w-2xl items-center justify-between">
        <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-[11px] font-semibold text-amber-300">
          ZEN FOCUS • KHÔNG XAO NHÃNG
        </span>
        <button
          type="button"
          onClick={() => {
            stopAmbientSound();
            onClose();
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Thoát Zen</span>
        </button>
      </div>

      <div className="flex flex-col items-center text-center">
        <div className={`relative h-64 w-64 ${pct >= 100 ? 'ring-complete-glow' : ''}`}>
          <svg className="h-64 w-64 -rotate-90" viewBox="0 0 240 240" aria-hidden="true">
            <circle cx="120" cy="120" r={radius} fill="none" stroke="rgba(148,163,184,0.16)" strokeWidth="10" />
            <circle
              cx="120"
              cy="120"
              r={radius}
              fill="none"
              stroke={pct >= 100 ? '#10B981' : '#F59E0B'}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-all duration-700"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="num-tabular font-mono text-5xl font-bold tracking-tight text-white">
              {formatClock(remainingSeconds)}
            </span>
            <span className="num-tabular mt-1 text-xs text-slate-400">
              {pct}% • Mục tiêu {session.planned_minutes} phút
            </span>
          </div>
        </div>

        <h2 className="mt-6 max-w-lg text-lg font-semibold text-white">{session.task_title}</h2>
        <p className="mt-1 text-xs text-slate-400">
          Tập trung trọn vẹn vào đúng 1 việc duy nhất cho đến khi kết thúc đồng hồ.
        </p>

        <button
          type="button"
          disabled={busy}
          onClick={() => {
            stopAmbientSound();
            onComplete();
          }}
          className="mt-6 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-emerald-500 px-6 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
        >
          <Check className="h-4 w-4" aria-hidden="true" />
          <span>Hoàn tất phiên tập trung</span>
        </button>
      </div>

      <div className="flex w-full max-w-md flex-wrap items-center justify-center gap-2 rounded-2xl border border-slate-800 bg-slate-900/80 p-3">
        {[
          { key: 'off', label: 'Im lặng', icon: VolumeX },
          { key: 'brown', label: 'Tiếng ồn nâu', icon: Waves },
          { key: 'rain', label: 'Tiếng mưa dịu', icon: CloudRain },
        ].map((item) => {
          const Icon = item.icon;
          const active = soundMode === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleSoundChange(item.key as AmbientSoundMode)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}

        {soundMode !== 'off' && (
          <label className="flex items-center gap-2 pl-2 text-xs text-slate-400">
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            <input
              aria-label="Âm lượng nền Zen Focus"
              type="range"
              min={0.05}
              max={0.8}
              step={0.05}
              value={volume}
              onChange={(e) => handleVolumeChange(Number(e.target.value))}
              className="w-24 accent-amber-400"
            />
          </label>
        )}
      </div>
    </div>
  );
}
