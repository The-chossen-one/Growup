import { memo, useEffect, useRef, useState } from 'react';
import {
  WALLPAPER_CHANGE_EVENT,
  applyWallpaperCssVars,
  computeCanvasScale,
  computeSmartMediaFit,
  getCustomWallpaperById,
  loadWallpaperSettings,
  type LiveSceneId,
  type WallpaperSettings,
} from '../lib/wallpaperStore';

const CANVAS_TARGET_FPS_MS = 33; // ~30 FPS ambient backdrop saves 50%+ CPU/GPU vs unthrottled 60-144 FPS

function buildStaticBackdrop(
  sceneId: LiveSceneId,
  width: number,
  height: number,
): HTMLCanvasElement {
  const bg = document.createElement('canvas');
  bg.width = width;
  bg.height = height;
  const bctx = bg.getContext('2d');
  if (!bctx) return bg;

  if (sceneId === 'starfield') {
    const grad = bctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#040714');
    grad.addColorStop(0.55, '#0e1330');
    grad.addColorStop(1, '#18133a');
    bctx.fillStyle = grad;
    bctx.fillRect(0, 0, width, height);
  } else if (sceneId === 'rain-glass') {
    const grad = bctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#09101d');
    grad.addColorStop(0.6, '#121d30');
    grad.addColorStop(1, '#1b1d2b');
    bctx.fillStyle = grad;
    bctx.fillRect(0, 0, width, height);

    const bokeh = [
      { x: 0.18, y: 0.32, r: Math.max(48, width * 0.09), col: 'rgba(245, 158, 11, 0.12)' },
      { x: 0.78, y: 0.25, r: Math.max(64, width * 0.12), col: 'rgba(56, 189, 248, 0.11)' },
      { x: 0.55, y: 0.72, r: Math.max(58, width * 0.11), col: 'rgba(251, 146, 60, 0.10)' },
    ];
    for (const b of bokeh) {
      const g = bctx.createRadialGradient(b.x * width, b.y * height, 4, b.x * width, b.y * height, b.r);
      g.addColorStop(0, b.col);
      g.addColorStop(1, 'transparent');
      bctx.fillStyle = g;
      bctx.fillRect(0, 0, width, height);
    }
  } else {
    const grad = bctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#040d18');
    grad.addColorStop(0.5, '#082032');
    grad.addColorStop(1, '#091a2a');
    bctx.fillStyle = grad;
    bctx.fillRect(0, 0, width, height);
  }
  return bg;
}

function CanvasSceneLayer({ sceneId, speed }: { sceneId: LiveSceneId; speed: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const effectiveSpeed = reducedMotion ? 0 : speed;

    let scaled = computeCanvasScale(window.innerWidth, window.innerHeight, 960);
    let width = (canvas.width = scaled.width);
    let height = (canvas.height = scaled.height);
    let bgCanvas = buildStaticBackdrop(sceneId, width, height);
    let resizeTimer = 0;

    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        scaled = computeCanvasScale(window.innerWidth, window.innerHeight, 960);
        width = canvas.width = scaled.width;
        height = canvas.height = scaled.height;
        bgCanvas = buildStaticBackdrop(sceneId, width, height);
      }, 150);
    };
    window.addEventListener('resize', onResize, { passive: true });

    const count = sceneId === 'starfield' ? 76 : sceneId === 'rain-glass' ? 86 : 42;
    const items = Array.from({ length: count }, (_, i) => ({
      x: ((i * 197.3) % 1000) / 1000,
      y: ((i * 353.7) % 1000) / 1000,
      vx: (((i * 73) % 100) / 100 - 0.5) * 0.0005,
      vy: 0.0004 + ((i * 41) % 100) / 100 * 0.0035,
      size: 1 + (i % 3) * 0.75,
      phase: (i * 0.7) % (Math.PI * 2),
    }));

    let rafId = 0;
    let lastDraw = 0;
    let lastTime = performance.now();

    const draw = (now: number) => {
      if (lastDraw !== 0 && now - lastDraw < CANVAS_TARGET_FPS_MS) {
        if (effectiveSpeed > 0 && !document.hidden) {
          rafId = window.requestAnimationFrame(draw);
        }
        return;
      }
      lastDraw = now;
      const dt = Math.min(64, now - lastTime) / 16.67;
      lastTime = now;

      ctx.drawImage(bgCanvas, 0, 0);

      if (sceneId === 'starfield') {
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
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.34)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        for (const p of items) {
          p.y = (p.y + p.vy * 4.2 * effectiveSpeed * dt) % 1;
          p.x = (p.x - p.vy * 0.45 * effectiveSpeed * dt + 1) % 1;
          const x = p.x * width;
          const y = p.y * height;
          ctx.moveTo(x, y);
          ctx.lineTo(x - 3.5, y + 14 + p.size * 5);
        }
        ctx.stroke();
      } else {
        const maxDist = Math.min(115, width * 0.13);
        const maxDistSq = maxDist * maxDist;
        for (const p of items) {
          p.x = (p.x + p.vx * 1.6 * effectiveSpeed * dt + 1) % 1;
          p.y = (p.y + (p.vy - 0.0018) * 0.25 * effectiveSpeed * dt + 1) % 1;
        }
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        for (let i = 0; i < items.length; i++) {
          const a = items[i];
          const ax = a.x * width;
          const ay = a.y * height;
          for (let j = i + 1; j < items.length; j++) {
            const b = items[j];
            const dx = ax - b.x * width;
            const dy = ay - b.y * height;
            if (dx * dx + dy * dy < maxDistSq) {
              ctx.moveTo(ax, ay);
              ctx.lineTo(b.x * width, b.y * height);
            }
          }
        }
        ctx.stroke();

        ctx.fillStyle = 'rgba(45, 212, 191, 0.75)';
        ctx.beginPath();
        for (const p of items) {
          const px = p.x * width;
          const py = p.y * height;
          ctx.moveTo(px + p.size, py);
          ctx.arc(px, py, p.size, 0, Math.PI * 2);
        }
        ctx.fill();
      }

      if (effectiveSpeed > 0 && !document.hidden) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    const onVisibility = () => {
      if (!document.hidden && effectiveSpeed > 0) {
        lastTime = performance.now();
        lastDraw = 0;
        window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(draw);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.clearTimeout(resizeTimer);
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [sceneId, speed]);

  return <canvas ref={canvasRef} className="h-full w-full" aria-hidden="true" />;
}

export const WallpaperBackdrop = memo(function WallpaperBackdrop() {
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
    let resizeTimer = 0;
    const sync = () => {
      setSettings(loadWallpaperSettings());
    };
    const syncViewport = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        const w = Math.round(window.visualViewport?.width ?? window.innerWidth);
        const h = Math.round(window.visualViewport?.height ?? window.innerHeight);
        setViewport((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }, 150);
    };
    window.addEventListener(WALLPAPER_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    window.addEventListener('resize', syncViewport, { passive: true });
    window.addEventListener('orientationchange', syncViewport, { passive: true });
    return () => {
      window.clearTimeout(resizeTimer);
      window.removeEventListener(WALLPAPER_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
    };
  }, []);

  useEffect(() => {
    applyWallpaperCssVars(settings, mediaKind);
  }, [settings, mediaKind]);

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

  // Single-decoder ultra-light 4 FPS ambient mirror canvas (48x48) for mismatched video ratios
  useEffect(() => {
    if (!useAmbientContain || mediaKind !== 'video') return;
    const canvas = ambientCanvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const paintFrame = () => {
      if (document.hidden || video.readyState < 2) return;
      try {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      } catch { /* ignore transient draw frame error */ }
    };
    paintFrame();
    const timer = window.setInterval(paintFrame, 250);
    return () => window.clearInterval(timer);
  }, [useAmbientContain, mediaKind, mediaUrl]);

  if (settings.mode === 'none') return null;

  const zoomScale = (settings.zoomPct / 100) * (settings.blurPx > 0 ? 1.04 : 1);
  const mediaStyle = {
    objectPosition: `${settings.posX}% ${settings.posY}%`,
    transform: zoomScale !== 1 ? `translate3d(0,0,0) scale(${zoomScale.toFixed(3)})` : 'translate3d(0,0,0)',
  };
  const filterStyle = settings.blurPx > 0 ? { filter: `blur(${settings.blurPx}px)` } : undefined;
  const fitClass = useAmbientContain ? 'object-contain' : 'object-cover';
  const durationSec = settings.speed === 0 ? 0 : Math.round(18 / settings.speed);

  return (
    <div
      aria-hidden="true"
      style={{ contain: 'strict', transform: 'translate3d(0, 0, 0)' }}
      className="pointer-events-none fixed inset-0 z-0 h-[100dvh] w-[100dvw] overflow-hidden select-none"
    >
      <div className="relative h-full w-full" style={filterStyle}>
        {useAmbientContain && mediaUrl && mediaKind === 'image' && (
          <img
            src={mediaUrl}
            alt=""
            decoding="async"
            className="transform-gpu absolute inset-0 h-full w-full scale-115 object-cover opacity-80 blur-xl brightness-75"
          />
        )}
        {useAmbientContain && mediaUrl && mediaKind === 'video' && (
          <canvas
            ref={ambientCanvasRef}
            width={48}
            height={48}
            className="transform-gpu absolute inset-0 h-full w-full scale-120 object-cover opacity-85 blur-xl brightness-75"
          />
        )}

        {settings.mode === 'custom' && mediaUrl && mediaKind === 'image' && (
          <img
            src={mediaUrl}
            alt=""
            decoding="async"
            onLoad={(e) =>
              setMediaSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
            }
            style={mediaStyle}
            className={`relative z-10 h-full w-full ${fitClass}`}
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
            disablePictureInPicture
            onLoadedMetadata={(e) =>
              setMediaSize({ w: e.currentTarget.videoWidth, h: e.currentTarget.videoHeight })
            }
            style={mediaStyle}
            className={`relative z-10 h-full w-full ${fitClass}`}
          />
        )}
        {settings.mode === 'scene' &&
          (settings.sceneId === 'aurora-flow' || settings.sceneId === 'sunset-waves' ? (
            <div
              className={`wallpaper-drift-layer ${settings.sceneId === 'aurora-flow' ? 'wallpaper-aurora' : 'wallpaper-sunset'}`}
              style={{ animationDuration: durationSec > 0 ? `${durationSec}s` : '0s' }}
            />
          ) : (
            <CanvasSceneLayer sceneId={settings.sceneId} speed={settings.speed} />
          ))}
      </div>
      <div
        className="absolute inset-0 z-20"
        style={{ backgroundColor: `rgba(6, 9, 17, ${(settings.dimPct / 100).toFixed(2)})` }}
      />
    </div>
  );
});
