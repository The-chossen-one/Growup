export type FocusAmbientPreset = 'off' | 'rain' | 'brown' | 'ocean' | 'fan';

export interface FocusAmbientOption {
  id: FocusAmbientPreset;
  label: string;
  description: string;
}

export const FOCUS_AMBIENT_OPTIONS: readonly FocusAmbientOption[] = [
  { id: 'off', label: 'Tắt', description: 'Im lặng hoàn toàn' },
  { id: 'rain', label: 'Mưa rơi', description: 'Tiếng mưa đều dịu mắt, chống ồn xung quanh' },
  { id: 'brown', label: 'Brown Noise', description: 'Nhiễu trầm sâu giúp tập trung cao độ' },
  { id: 'ocean', label: 'Sóng biển', description: 'Nhịp sóng êm dịu lặp nhẹ nhàng' },
  { id: 'fan', label: 'Quạt lo-fi', description: 'Âm nền gió tĩnh ấm cho Deep Work' },
];

const PREFS_KEY = 'novalife-focus-ambient:v1';

interface AmbientPrefs {
  preset: FocusAmbientPreset;
  volumePct: number;
}

interface ActiveNodes {
  ctx: AudioContext;
  masterGain: GainNode;
  sources: AudioScheduledSourceNode[];
}

let activeNodes: ActiveNodes | null = null;
let activePreset: FocusAmbientPreset = 'off';

export function loadFocusAmbientPrefs(): AmbientPrefs {
  if (typeof window === 'undefined') return { preset: 'off', volumePct: 45 };
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return { preset: 'off', volumePct: 45 };
    const parsed = JSON.parse(raw) as Partial<AmbientPrefs>;
    const validPreset = FOCUS_AMBIENT_OPTIONS.some((o) => o.id === parsed.preset)
      ? (parsed.preset as FocusAmbientPreset)
      : 'off';
    const vol = Number(parsed.volumePct);
    const volumePct = Number.isFinite(vol) ? Math.min(100, Math.max(5, Math.round(vol))) : 45;
    return { preset: validPreset, volumePct };
  } catch {
    return { preset: 'off', volumePct: 45 };
  }
}

export function saveFocusAmbientPrefs(preset: FocusAmbientPreset, volumePct: number): void {
  if (typeof window === 'undefined') return;
  try {
    const safeVol = Math.min(100, Math.max(5, Math.round(volumePct)));
    window.localStorage.setItem(PREFS_KEY, JSON.stringify({ preset, volumePct: safeVol }));
  } catch {
    // Ignore storage quota errors
  }
}

export const FOCUS_AMBIENT_CHANGE_EVENT = 'novalife-focus-ambient-change';

function notifyAmbientChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(FOCUS_AMBIENT_CHANGE_EVENT));
  }
}

export function getActiveFocusAmbient(): FocusAmbientPreset {
  return activePreset;
}

export function stopFocusAmbient(): void {
  const wasActive = activePreset !== 'off' || activeNodes !== null;
  if (activeNodes) {
    for (const src of activeNodes.sources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already stopped source
      }
    }
    void activeNodes.ctx.close().catch(() => undefined);
    activeNodes = null;
  }
  activePreset = 'off';
  if (wasActive) notifyAmbientChange();
}

export function setFocusAmbientVolume(volumePct: number): void {
  const safeVol = Math.min(100, Math.max(5, Math.round(volumePct)));
  if (activeNodes) {
    const gainVal = (safeVol / 100) * 0.28;
    activeNodes.masterGain.gain.setTargetAtTime(gainVal, activeNodes.ctx.currentTime, 0.08);
  }
  saveFocusAmbientPrefs(activePreset, safeVol);
  notifyAmbientChange();
}

function createNoiseBuffer(ctx: AudioContext, kind: 'white' | 'brown'): AudioBuffer {
  const seconds = 3;
  const length = ctx.sampleRate * seconds;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);

  let lastOut = 0;
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    if (kind === 'brown') {
      lastOut = (lastOut + 0.02 * white) / 1.02;
      channel[i] = Math.max(-1, Math.min(1, lastOut * 3.4));
    } else {
      channel[i] = white * 0.6;
    }
  }
  return buffer;
}

export function startFocusAmbient(preset: FocusAmbientPreset, volumePct: number): boolean {
  stopFocusAmbient();
  const safeVol = Math.min(100, Math.max(5, Math.round(volumePct)));
  saveFocusAmbientPrefs(preset, safeVol);
  if (preset === 'off' || typeof window === 'undefined') return false;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return false;

  try {
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime((safeVol / 100) * 0.28, ctx.currentTime);
    masterGain.connect(ctx.destination);

    const sources: AudioScheduledSourceNode[] = [];
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = createNoiseBuffer(ctx, preset === 'brown' || preset === 'fan' ? 'brown' : 'white');
    noiseSource.loop = true;

    const filter = ctx.createBiquadFilter();
    if (preset === 'rain') {
      filter.type = 'bandpass';
      filter.frequency.value = 1350;
      filter.Q.value = 0.6;
      noiseSource.connect(filter);
      filter.connect(masterGain);
    } else if (preset === 'brown') {
      filter.type = 'lowpass';
      filter.frequency.value = 340;
      noiseSource.connect(filter);
      filter.connect(masterGain);
    } else if (preset === 'fan') {
      filter.type = 'bandpass';
      filter.frequency.value = 210;
      filter.Q.value = 0.9;
      noiseSource.connect(filter);
      filter.connect(masterGain);
    } else {
      // ocean: low-pass noise modulated by a gentle 0.12 Hz wave LFO
      filter.type = 'lowpass';
      filter.frequency.value = 480;
      const waveGain = ctx.createGain();
      waveGain.gain.value = 0.65;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.12;
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 0.35;
      lfo.connect(lfoDepth);
      lfoDepth.connect(waveGain.gain);

      noiseSource.connect(filter);
      filter.connect(waveGain);
      waveGain.connect(masterGain);

      lfo.start();
      sources.push(lfo);
    }

    noiseSource.start();
    sources.push(noiseSource);
    activeNodes = { ctx, masterGain, sources };
    activePreset = preset;
    notifyAmbientChange();
    return true;
  } catch {
    stopFocusAmbient();
    return false;
  }
}
