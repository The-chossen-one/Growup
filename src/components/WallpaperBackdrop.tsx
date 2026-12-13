import { useEffect, useRef, useState } from 'react';
import {
  WALLPAPER_CHANGE_EVENT,
  applyWallpaperCssVars,
  computeSmartMediaFit,
  getCustomWallpaperById,
  loadWallpaperSettings,
  type LiveSceneId,
  type WallpaperSettings,
} from '../lib/wallpaperStore';

function CanvasSceneLayer({ sceneId, speed }: { sceneId: LiveSceneId; speed: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const effectiveSpeed = reducedMotion ? 0 : speed;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    const count = sceneId === 'starfield' ? 95 : sceneId === 'rain-glass' ? 110 : 52;
    const items = Array.from({ length: count }, (_, i) => ({
      x: ((i * 197.3) % 1000) / 1000,
      y: ((i * 353.7) % 1000) / 1000,
      vx: (((i * 73) % 100) / 100 - 0.5) * 0.0005,
      vy: 0.0004 + ((i * 41) % 100) / 100 * 0.0035,
      size: 1 + (i % 3) * 0.85,
      phase: (i * 0.7) % (Math.PI * 2),
    }));

    let rafId = 0;
    let lastTime = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(48, now - lastTime) / 16.67;
      lastTime = now;

      if (sceneId === 'starfield') {
        const grad = ctx.createLinearGradient(0, 0, width, height);
        grad.addColorStop(0, '#040714');
        grad.addColorStop(0.55, '#0e1330');
        grad.addColorStop(1, '#18133a');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);

        for (const p of items) {
          p.y = (p.y + p.vy * 0.14 * effectiveSpeed * dt) % 1;
          p.phase += 0.025 * effectiveSpeed * dt;
          const alpha = 0.35 + 0.65 * Math.abs(Math.sin(p.phase));
          ctx.fillStyle = `rgba(226, 232, 255, ${alpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(p.x * width, p.y * height, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (sceneId === 'rain-glass') {
        const grad = ctx.createLinearGradient(0, 0, 0, height);
        grad.addColorStop(0, '#09101d');
        grad.addColorStop(0.6, '#121d30');
        grad.addColorStop(1, '#1b1d2b');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);

        // Warm distant city bokeh orbs
        const bokeh = [
          { x: 0.18, y: 0.32, r: 90, col: 'rgba(245, 158, 11, 0.11)' },
          { x: 0.78, y: 0.25, r: 120, col: 'rgba(56, 189, 248, 0.10)' },
          { x: 0.55, y: 0.72, r: 110, col: 'rgba(251, 146, 60, 0.09)' },
        ];
        for (const b of bokeh) {
          const g = ctx.createRadialGradient(b.x * width, b.y * height, 4, b.x * width, b.y * height, b.r);
          g.addColorStop(0, b.col);
          g.addColorStop(1, 'transparent');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, width, height);
        }

        ctx.strokeStyle = 'rgba(186, 230, 253, 0.34)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        for (const p of items) {
          p.y = (p.y + p.vy * 4.2 * effectiveSpeed * dt) % 1;
          p.x = (p.x - p.vy * 0.45 * effectiveSpeed * dt + 1) % 1;
          const x = p.x * width;
          const y = p.y * height;
          ctx.moveTo(x, y);
          ctx.lineTo(x - 4, y + 16 + p.size * 6);
        }
        ctx.stroke();
      } else {
        const grad = ctx.createLinearGradient(0, 0, width, height);
        grad.addColorStop(0, '#040d18');
        grad.addColorStop(0.5, '#082032');
        grad.addColorStop(1, '#091a2a');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);

        for (const p of items) {
          p.x = (p.x + p.vx * 1.6 * effectiveSpeed * dt + 1) % 1;
          p.y = (p.y + (p.vy - 0.0018) * 0.25 * effectiveSpeed * dt + 1) % 1;
        }
        for (let i = 0; i < items.length; i++) {
          const a = items[i];
          const ax = a.x * width;
          const ay = a.y * height;
          ctx.fillStyle = 'rgba(45, 212, 191, 0.72)';
          ctx.beginPath();
          ctx.arc(ax, ay, a.size * 1.1, 0, Math.PI * 2);
          ctx.fill();
          for (let j = i + 1; j < items.length; j++) {
            const b = items[j];
            const dist = Math.hypot(ax - b.x * width, ay - b.y * height);
            if (dist < 130) {
              ctx.strokeStyle = `rgba(56, 189, 248, ${((1 - dist / 130) * 0.28).toFixed(2)})`;
              ctx.lineWidth = 0.8;
              ctx.beginPath();
              ctx.moveTo(ax, ay);
              ctx.lineTo(b.x * width, b.y * height);
              ctx.stroke();
            }
          }
        }
      }

      if (effectiveSpeed > 0 && !document.hidden) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    const onVisibility = () => {
      if (!document.hidden && effectiveSpeed > 0) {
        lastTime = performance.now();
        window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(draw);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [sceneId, speed]);

  return <canvas ref={canvasRef} className="h-full w-full" aria-hidden="true" />;
}

export function WallpaperBackdrop() {
  const [settings, setSettings] = useState<WallpaperSettings>(() => loadWallpaperSettings());
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaKind, setMediaKind] = useState<'image' | 'video' | null>(null);
  const [mediaSize, setMediaSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() =>
    typeof window !== 'undefined'
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 1280, h: 720 },
  );
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const ambientCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    applyWallpaperCssVars(settings);
    const sync = () => {
      const next = loadWallpaperSettings();
      setSettings(next);
      applyWallpaperCssVars(next);
    };
    const syncViewport = () => {
      const w = window.visualViewport?.width ?? window.innerWidth;
      const h = window.visualViewport?.height ?? window.innerHeight;
      setViewport({ w: Math.round(w), h: Math.round(h) });
    };
    window.addEventListener(WALLPAPER_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    return () => {
      window.removeEventListener(WALLPAPER_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
    };
  }, []);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    setMediaSize({ w: 0, h: 0 });

    if (settings.mode !== 'custom' || !settings.customId) {
      setMediaUrl(null);
      setMediaKind(null);
      return;
    }

    void getCustomWallpaperById(settings.customId)
      .then((rec) => {
        if (!active) return;
        if (!rec) {
          setMediaUrl(null);
          setMediaKind(null);
          return;
        }
        createdUrl = URL.createObjectURL(rec.blob);
        setMediaUrl(createdUrl);
        setMediaKind(rec.kind);
      })
      .catch(() => {
        if (active) {
          setMediaUrl(null);
          setMediaKind(null);
        }
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [settings.mode, settings.customId]);

  const smartFit = computeSmartMediaFit(
    mediaSize.w,
    mediaSize.h,
    viewport.w,
    viewport.h,
    settings.fit,
  );
  const useAmbientContain = settings.mode === 'custom' && smartFit.strategy === 'ambient-contain';

  useEffect(() => {
    const video = videoRef.current;
    if (!video || mediaKind !== 'video') return;
    if (settings.speed === 0) {
      video.pause();
    } else {
      video.playbackRate = settings.speed;
      void video.play().catch(() => { /* ignore autoplay restriction */ });
    }
    const onVisibility = () => {
      if (document.hidden) video.pause();
      else if (settings.speed > 0) void video.play().catch(() => {});
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [mediaUrl, mediaKind, settings.speed]);

  // Single-decoder low-FPS ambient mirror canvas for mismatched video ratios (zero black bars)
  useEffect(() => {
    if (!useAmbientContain || mediaKind !== 'video') return;
    const canvas = ambientCanvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const paintFrame = () => {
      if (document.hidden || video.readyState < 2) return;
      try {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      } catch { /* ignore transient draw frame error */ }
    };
    paintFrame();
    const timer = window.setInterval(paintFrame, 125);
    return () => window.clearInterval(timer);
  }, [useAmbientContain, mediaKind, mediaUrl]);

  if (settings.mode === 'none') return null;

  const zoomScale = (settings.zoomPct / 100) * (settings.blurPx > 0 ? 1.04 : 1);
  const mediaStyle = {
    objectPosition: `${settings.posX}% ${settings.posY}%`,
    transform: zoomScale !== 1 ? `scale(${zoomScale.toFixed(3)})` : undefined,
  };
  const filterStyle = settings.blurPx > 0 ? { filter: `blur(${settings.blurPx}px)` } : undefined;
  const fitClass = useAmbientContain ? 'object-contain' : 'object-cover';
  const durationSec = settings.speed === 0 ? 0 : Math.round(18 / settings.speed);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 h-[100dvh] w-[100dvw] overflow-hidden select-none">
      <div className="relative h-full w-full transition-[filter] duration-300" style={filterStyle}>
        {useAmbientContain && mediaUrl && mediaKind === 'image' && (
          <img
            src={mediaUrl}
            alt=""
            className="absolute inset-0 h-full w-full scale-115 object-cover opacity-80 blur-2xl brightness-75"
          />
        )}
        {useAmbientContain && mediaUrl && mediaKind === 'video' && (
          <canvas
            ref={ambientCanvasRef}
            width={96}
            height={96}
            className="absolute inset-0 h-full w-full scale-120 object-cover opacity-85 blur-2xl brightness-75"
          />
        )}

        {settings.mode === 'custom' && mediaUrl && mediaKind === 'image' && (
          <img
            src={mediaUrl}
            alt=""
            onLoad={(e) =>
              setMediaSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
            }
            style={mediaStyle}
            className={`relative z-10 h-full w-full transition-transform duration-200 ${fitClass}`}
          />
        )}
        {settings.mode === 'custom' && mediaUrl && mediaKind === 'video' && (
          <video
            ref={videoRef}
            src={mediaUrl}
            autoPlay
            loop
            muted
            playsInline
            onLoadedMetadata={(e) =>
              setMediaSize({ w: e.currentTarget.videoWidth, h: e.currentTarget.videoHeight })
            }
            style={mediaStyle}
            className={`relative z-10 h-full w-full transition-transform duration-200 ${fitClass}`}
          />
        )}
        {settings.mode === 'scene' &&
          (settings.sceneId === 'aurora-flow' || settings.sceneId === 'sunset-waves' ? (
            <div
              className={`h-full w-full ${settings.sceneId === 'aurora-flow' ? 'wallpaper-aurora' : 'wallpaper-sunset'}`}
              style={{ animationDuration: durationSec > 0 ? `${durationSec}s` : '0s' }}
            />
          ) : (
            <CanvasSceneLayer sceneId={settings.sceneId} speed={settings.speed} />
          ))}
      </div>
      <div
        className="absolute inset-0 z-20 transition-colors duration-200"
        style={{ backgroundColor: `rgba(6, 9, 17, ${(settings.dimPct / 100).toFixed(2)})` }}
      />
    </div>
  );
}
