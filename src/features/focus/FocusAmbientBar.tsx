import { useEffect, useState } from 'react';
import { CloudRain, Headphones, Volume2, VolumeX, Waves, Wind } from 'lucide-react';
import {
  FOCUS_AMBIENT_CHANGE_EVENT,
  FOCUS_AMBIENT_OPTIONS,
  getActiveFocusAmbient,
  loadFocusAmbientPrefs,
  setFocusAmbientVolume,
  startFocusAmbient,
  stopFocusAmbient,
  type FocusAmbientPreset,
} from '../../lib/focusAmbient';

const PRESET_ICON: Record<FocusAmbientPreset, typeof VolumeX> = {
  off: VolumeX,
  rain: CloudRain,
  brown: Headphones,
  ocean: Waves,
  fan: Wind,
};

interface FocusAmbientBarProps {
  darkSurface?: boolean;
  stopOnUnmount?: boolean;
}

export function FocusAmbientBar({
  darkSurface = false,
  stopOnUnmount = false,
}: FocusAmbientBarProps) {
  const [preset, setPreset] = useState<FocusAmbientPreset>(() => getActiveFocusAmbient());
  const [volumePct, setVolumePct] = useState<number>(() => loadFocusAmbientPrefs().volumePct);

  useEffect(() => {
    const syncState = () => {
      setPreset(getActiveFocusAmbient());
      setVolumePct(loadFocusAmbientPrefs().volumePct);
    };
    window.addEventListener(FOCUS_AMBIENT_CHANGE_EVENT, syncState);
    return () => {
      window.removeEventListener(FOCUS_AMBIENT_CHANGE_EVENT, syncState);
      if (stopOnUnmount) stopFocusAmbient();
    };
  }, [stopOnUnmount]);

  const handleSelect = (next: FocusAmbientPreset) => {
    if (next === 'off') {
      stopFocusAmbient();
      setPreset('off');
    } else {
      const ok = startFocusAmbient(next, volumePct);
      setPreset(ok ? next : 'off');
    }
  };

  const handleVolume = (nextVol: number) => {
    setVolumePct(nextVol);
    setFocusAmbientVolume(nextVol);
  };

  return (
    <div
      className={
        darkSurface
          ? 'flex w-full max-w-xl flex-wrap items-center justify-center gap-2 rounded-2xl border border-slate-800 bg-slate-900/85 p-3'
          : 'glass-panel flex flex-wrap items-center justify-between gap-2.5 rounded-2xl p-4'
      }
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {!darkSurface && (
          <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <Headphones className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" aria-hidden="true" />
            <span>Âm thanh tập trung (Offline):</span>
          </span>
        )}
        {FOCUS_AMBIENT_OPTIONS.map((opt) => {
          const Icon = PRESET_ICON[opt.id];
          const active = preset === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              title={opt.description}
              onClick={() => handleSelect(opt.id)}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors md:active:scale-95 ${
                active
                  ? darkSurface
                    ? 'bg-amber-400 text-slate-950'
                    : 'theme-accent-btn shadow-xs'
                  : darkSurface
                    ? 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
                    : 'border border-stone-200/80 bg-white/70 text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      {preset !== 'off' && (
        <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
          <input
            aria-label="Âm lượng âm thanh nền Focus"
            type="range"
            min={5}
            max={100}
            step={5}
            value={volumePct}
            onChange={(e) => handleVolume(Number(e.target.value))}
            className="w-24 accent-amber-500"
          />
          <span className="num-tabular w-8 font-mono text-[11px]">{volumePct}%</span>
        </label>
      )}
    </div>
  );
}
