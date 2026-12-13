export type AmbientSoundMode = 'off' | 'brown' | 'rain';

interface AmbientNodes {
  ctx: AudioContext;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

let activeNodes: AmbientNodes | null = null;

function createNoiseBuffer(ctx: AudioContext, mode: 'brown' | 'rain'): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = sampleRate * 4;
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const output = buffer.getChannelData(0);

  let lastOut = 0;
  // Deterministic linear congruential noise source (audio synthesis only, not security)
  let seed = mode === 'brown' ? 1337 : 7331;
  const nextSample = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  if (mode === 'brown') {
    for (let i = 0; i < length; i += 1) {
      const white = nextSample();
      output[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = output[i];
      output[i] *= 3.2;
    }
  } else {
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = nextSample();
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      output[i] = (b0 + b1 + b2 + white * 0.08) * 1.4;
    }
  }

  return buffer;
}

export function stopAmbientSound(): void {
  if (!activeNodes) return;
  const { ctx, source, gain } = activeNodes;
  activeNodes = null;
  try {
    gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
    window.setTimeout(() => {
      try {
        source.stop();
      } catch {
        // Already stopped
      }
      void ctx.close().catch(() => undefined);
    }, 180);
  } catch {
    void ctx.close().catch(() => undefined);
  }
}

export function startAmbientSound(mode: AmbientSoundMode, volume: number = 0.35): boolean {
  stopAmbientSound();
  if (mode === 'off' || typeof window === 'undefined') return false;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return false;

  try {
    const ctx = new AudioCtx();
    const source = ctx.createBufferSource();
    source.buffer = createNoiseBuffer(ctx, mode);
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = mode === 'brown' ? 'lowpass' : 'bandpass';
    filter.frequency.value = mode === 'brown' ? 420 : 1250;
    filter.Q.value = mode === 'brown' ? 0.7 : 0.6;

    const gain = ctx.createGain();
    const safeVol = Math.max(0.02, Math.min(0.8, volume));
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.setTargetAtTime(safeVol * 0.35, ctx.currentTime, 0.15);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(0);

    activeNodes = { ctx, source, gain };
    return true;
  } catch {
    return false;
  }
}

export function setAmbientVolume(volume: number): void {
  if (!activeNodes) return;
  const safeVol = Math.max(0.02, Math.min(0.8, volume));
  try {
    activeNodes.gain.gain.setTargetAtTime(safeVol * 0.35, activeNodes.ctx.currentTime, 0.08);
  } catch {
    // Ignore closed audio context
  }
}
