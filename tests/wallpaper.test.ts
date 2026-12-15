import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WALLPAPER_SETTINGS,
  LIVE_SCENE_OPTIONS,
  computeCanvasScale,
  computeSmartMediaFit,
  formatFileSize,
  isMotionWallpaper,
  loadWallpaperSettings,
  sanitizeWallpaperSettings,
  saveWallpaperSettings,
  validateWallpaperFile,
} from '../src/lib/wallpaperStore';

describe('wallpaperStore (Wallpaper Engine & Live Video)', () => {
  it('exposes 5 built-in animated live scenes', () => {
    expect(LIVE_SCENE_OPTIONS.map((s) => s.id)).toEqual([
      'aurora-flow',
      'starfield',
      'rain-glass',
      'cyber-matrix',
      'sunset-waves',
    ]);
  });

  it('strictly allowlists image/GIF/video MIME types and rejects unsafe or oversized files', () => {
    expect(validateWallpaperFile({ name: 'bg.jpg', type: 'image/jpeg', size: 1_200_000 })).toEqual({
      ok: true,
      kind: 'image',
    });
    expect(validateWallpaperFile({ name: 'anim.gif', type: 'image/gif', size: 4_000_000 })).toEqual({
      ok: true,
      kind: 'image',
    });
    expect(
      validateWallpaperFile({ name: 'tiktok-loop.mp4', type: 'video/mp4', size: 12_000_000 }),
    ).toEqual({
      ok: true,
      kind: 'video',
    });

    // Reject XSS-capable SVG & HTML files
    expect(validateWallpaperFile({ name: 'evil.svg', type: 'image/svg+xml', size: 1024 }).ok).toBe(
      false,
    );
    expect(validateWallpaperFile({ name: 'evil.html', type: 'text/html', size: 512 }).ok).toBe(
      false,
    );

    // Reject oversized image (> 15 MB) & oversized video (> 50 MB)
    expect(
      validateWallpaperFile({ name: 'huge.png', type: 'image/png', size: 20 * 1024 * 1024 }).ok,
    ).toBe(false);
    expect(
      validateWallpaperFile({ name: 'huge.mp4', type: 'video/mp4', size: 60 * 1024 * 1024 }).ok,
    ).toBe(false);
  });

  it('sanitizes wallpaper settings, clamps sliders, and falls back safely in node env', () => {
    expect(sanitizeWallpaperSettings(null)).toEqual(DEFAULT_WALLPAPER_SETTINGS);

    const sanitized = sanitizeWallpaperSettings({
      mode: 'custom',
      sceneId: 'rain-glass',
      customId: 'wp_abc12345',
      blurPx: 99,
      dimPct: -10,
      cardOpacityPct: 10,
      speed: 1.5,
      fit: 'contain',
    });
    expect(sanitized).toEqual({
      mode: 'custom',
      sceneId: 'rain-glass',
      customId: 'wp_abc12345',
      blurPx: 20,
      dimPct: 0,
      cardOpacityPct: 35,
      speed: 1.5,
      fit: 'contain',
      zoomPct: 100,
      posX: 50,
      posY: 50,
    });

    // Rejects malicious customId and forces mode back to none
    const badCustom = sanitizeWallpaperSettings({
      mode: 'custom',
      customId: '../etc/passwd',
      speed: 999,
      zoomPct: 300,
      posX: -50,
      posY: 200,
    });
    expect(badCustom.mode).toBe('none');
    expect(badCustom.customId).toBeNull();
    expect(badCustom.speed).toBe(1);
    expect(badCustom.zoomPct).toBe(160);
    expect(badCustom.posX).toBe(0);
    expect(badCustom.posY).toBe(100);

    expect(formatFileSize(512 * 1024)).toBe('512 KB');
    expect(formatFileSize(3.5 * 1024 * 1024)).toBe('3.5 MB');
    expect(loadWallpaperSettings()).toEqual(DEFAULT_WALLPAPER_SETTINGS);
    expect(() => saveWallpaperSettings({ mode: 'scene', sceneId: 'starfield' })).not.toThrow();
  });

  it('auto-fits vertical TikTok videos and mismatched landscape videos cleanly for mobile viewports', () => {
    // 9:16 vertical TikTok video on 9:19.5 portrait phone -> edge-to-edge cover (zero bars)
    const verticalOnPhone = computeSmartMediaFit(1080, 1920, 390, 844, 'auto');
    expect(verticalOnPhone.strategy).toBe('cover');
    expect(verticalOnPhone.isPortraitViewport).toBe(true);

    // 16:9 wide desktop video on 9:19.5 portrait phone -> ambient-contain (full subject + glow fill, zero black bars)
    const landscapeOnPhone = computeSmartMediaFit(1920, 1080, 390, 844, 'auto');
    expect(landscapeOnPhone.strategy).toBe('ambient-contain');
    expect(landscapeOnPhone.ratioMismatch).toBeGreaterThan(3);

    // 9:16 vertical TikTok video on 16:9 desktop -> ambient-contain (full video + blurred glow sides)
    const verticalOnDesktop = computeSmartMediaFit(1080, 1920, 1920, 1080, 'auto');
    expect(verticalOnDesktop.strategy).toBe('ambient-contain');
    expect(verticalOnDesktop.isPortraitViewport).toBe(false);

    // Explicit cover / contain overrides
    expect(computeSmartMediaFit(1920, 1080, 390, 844, 'cover').strategy).toBe('cover');
    expect(computeSmartMediaFit(1080, 1920, 390, 844, 'contain').strategy).toBe('ambient-contain');
  });

  it('caps live canvas resolution to reduce GPU/CPU fill cost and classifies motion wallpapers accurately', () => {
    // 4K desktop downscales proportionally to max 960px longest edge
    expect(computeCanvasScale(3840, 2160, 960)).toEqual({ width: 960, height: 540 });
    // Portrait phone under 960px stays crisp without upscaling
    expect(computeCanvasScale(390, 844, 960)).toEqual({ width: 390, height: 844 });

    // Motion classification drives GPU backdrop-filter bypass on live video / scenes
    expect(isMotionWallpaper({ ...DEFAULT_WALLPAPER_SETTINGS, mode: 'none' }, null)).toBe(false);
    expect(isMotionWallpaper({ ...DEFAULT_WALLPAPER_SETTINGS, mode: 'scene', speed: 1 }, null)).toBe(true);
    expect(isMotionWallpaper({ ...DEFAULT_WALLPAPER_SETTINGS, mode: 'scene', speed: 0 }, null)).toBe(false);
    expect(isMotionWallpaper({ ...DEFAULT_WALLPAPER_SETTINGS, mode: 'custom', customId: 'wp_1234', speed: 1 }, 'video')).toBe(true);
    expect(isMotionWallpaper({ ...DEFAULT_WALLPAPER_SETTINGS, mode: 'custom', customId: 'wp_1234', speed: 1 }, 'image')).toBe(false);
    expect(isMotionWallpaper({ ...DEFAULT_WALLPAPER_SETTINGS, mode: 'custom', customId: 'wp_1234', speed: 0 }, 'video')).toBe(false);
  });
});
