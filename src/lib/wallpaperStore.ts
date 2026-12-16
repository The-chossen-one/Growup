export type WallpaperMode = 'none' | 'scene' | 'custom';
export type LiveSceneId = 'aurora-flow' | 'starfield' | 'rain-glass' | 'cyber-matrix' | 'sunset-waves';
export type WallpaperFit = 'auto' | 'cover' | 'contain';
export type WallpaperSpeed = 0 | 0.5 | 1 | 1.5;

export interface LiveSceneMeta {
  id: LiveSceneId;
  name: string;
  tagline: string;
  previewGradient: string;
}

export interface WallpaperSettings {
  mode: WallpaperMode;
  sceneId: LiveSceneId;
  customId: string | null;
  blurPx: number;
  dimPct: number;
  cardOpacityPct: number;
  speed: WallpaperSpeed;
  fit: WallpaperFit;
  zoomPct: number;
  posX: number;
  posY: number;
}

export interface StoredWallpaperMeta {
  id: string;
  name: string;
  mimeType: string;
  kind: 'image' | 'video';
  sizeBytes: number;
  createdAt: string;
}

export interface StoredWallpaperRecord extends StoredWallpaperMeta {
  blob: Blob;
}

export const LIVE_SCENE_OPTIONS: readonly LiveSceneMeta[] = [
  { id: 'aurora-flow', name: 'Cực quang chuyển động', tagline: 'Dải sáng mượt kiểu Wallpaper Engine', previewGradient: 'linear-gradient(135deg, #061826 0%, #0f4c5c 45%, #38bdf8 100%)' },
  { id: 'starfield', name: 'Ngân hà sao băng', tagline: 'Bầu trời đêm sâu kèm sao băng lướt nhẹ', previewGradient: 'linear-gradient(135deg, #050816 0%, #1e1b4b 55%, #6366f1 100%)' },
  { id: 'rain-glass', name: 'Mưa đêm trên kính', tagline: 'Hạt mưa lo-fi + đèn bokeh ấm cho phiên Focus', previewGradient: 'linear-gradient(135deg, #0c1220 0%, #1e293b 55%, #f59e0b 100%)' },
  { id: 'cyber-matrix', name: 'Mạng lưới Cyber', tagline: 'Các hạt ánh sáng kết nối mượt mà', previewGradient: 'linear-gradient(135deg, #04101c 0%, #0d3b66 55%, #2dd4bf 100%)' },
  { id: 'sunset-waves', name: 'Sóng hoàng hôn', tagline: 'Lớp sóng màu ấm trôi êm dịu mắt', previewGradient: 'linear-gradient(135deg, #27131e 0%, #9a3412 52%, #fb923c 100%)' },
];

export const DEFAULT_WALLPAPER_SETTINGS: WallpaperSettings = {
  mode: 'none',
  sceneId: 'aurora-flow',
  customId: null,
  blurPx: 2,
  dimPct: 38,
  cardOpacityPct: 80,
  speed: 1,
  fit: 'auto',
  zoomPct: 100,
  posX: 50,
  posY: 50,
};

const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const VALID_SCENES = new Set<string>(LIVE_SCENE_OPTIONS.map((s) => s.id));
const SETTINGS_KEY = 'novalife-wallpaper-settings';
const DB_NAME = 'kychu-wallpapers-db';
const STORE_NAME = 'wallpapers';

export const WALLPAPER_CHANGE_EVENT = 'novalife-wallpaper-changed';
export const ACCEPTED_WALLPAPER_ATTR =
  'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime';

export function validateWallpaperFile(file: { name: string; type: string; size: number }): {
  ok: true;
  kind: 'image' | 'video';
} | { ok: false; error: string } {
  const mime = (file.type || '').toLowerCase().trim();
  if (IMAGE_MIMES.has(mime)) {
    if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
      return { ok: false, error: 'Ảnh hoặc GIF phải nhỏ hơn 15 MB.' };
    }
    return { ok: true, kind: 'image' };
  }
  if (VIDEO_MIMES.has(mime)) {
    if (file.size <= 0 || file.size > MAX_VIDEO_BYTES) {
      return { ok: false, error: 'Video nền động (MP4/WebM/MOV) phải nhỏ hơn 50 MB.' };
    }
    return { ok: true, kind: 'video' };
  }
  return {
    ok: false,
    error: 'Chỉ hỗ trợ ảnh JPG, PNG, WebP, GIF động và video MP4, WebM, MOV (không nhận SVG/HTML).',
  };
}

export function sanitizeWallpaperSettings(raw: unknown): WallpaperSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_WALLPAPER_SETTINGS };
  const obj = raw as Record<string, unknown>;
  const mode: WallpaperMode =
    obj.mode === 'scene' || obj.mode === 'custom' || obj.mode === 'none' ? obj.mode : 'none';
  const sceneId: LiveSceneId =
    typeof obj.sceneId === 'string' && VALID_SCENES.has(obj.sceneId)
      ? (obj.sceneId as LiveSceneId)
      : 'aurora-flow';
  const customId =
    typeof obj.customId === 'string' && /^[a-zA-Z0-9_-]{4,64}$/.test(obj.customId)
      ? obj.customId
      : null;
  const clamp = (val: unknown, min: number, max: number, def: number) => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
  };
  const speedRaw = Number(obj.speed);
  const speed: WallpaperSpeed =
    speedRaw === 0 || speedRaw === 0.5 || speedRaw === 1 || speedRaw === 1.5 ? speedRaw : 1;
  const fit: WallpaperFit =
    obj.fit === 'cover' || obj.fit === 'contain' || obj.fit === 'auto' ? obj.fit : 'auto';

  return {
    mode: mode === 'custom' && !customId ? 'none' : mode,
    sceneId,
    customId,
    blurPx: clamp(obj.blurPx, 0, 20, DEFAULT_WALLPAPER_SETTINGS.blurPx),
    dimPct: clamp(obj.dimPct, 0, 80, DEFAULT_WALLPAPER_SETTINGS.dimPct),
    cardOpacityPct: clamp(obj.cardOpacityPct, 35, 95, DEFAULT_WALLPAPER_SETTINGS.cardOpacityPct),
    speed,
    fit,
    zoomPct: clamp(obj.zoomPct, 100, 160, DEFAULT_WALLPAPER_SETTINGS.zoomPct),
    posX: clamp(obj.posX, 0, 100, DEFAULT_WALLPAPER_SETTINGS.posX),
    posY: clamp(obj.posY, 0, 100, DEFAULT_WALLPAPER_SETTINGS.posY),
  };
}

export interface SmartMediaFitResult {
  strategy: 'cover' | 'ambient-contain';
  ratioMismatch: number;
  isPortraitViewport: boolean;
}

export function computeSmartMediaFit(
  mediaWidth: number,
  mediaHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  fit: WallpaperFit,
): SmartMediaFitResult {
  const safeVw = Math.max(1, viewportWidth || 1);
  const safeVh = Math.max(1, viewportHeight || 1);
  const isPortraitViewport = safeVh >= safeVw;

  if (fit === 'cover') {
    return { strategy: 'cover', ratioMismatch: 1, isPortraitViewport };
  }
  if (fit === 'contain') {
    return { strategy: 'ambient-contain', ratioMismatch: 1, isPortraitViewport };
  }
  if (!Number.isFinite(mediaWidth) || !Number.isFinite(mediaHeight) || mediaWidth <= 0 || mediaHeight <= 0) {
    return { strategy: 'cover', ratioMismatch: 1, isPortraitViewport };
  }

  const mediaRatio = mediaWidth / mediaHeight;
  const viewportRatio = safeVw / safeVh;
  const ratioMismatch = Math.max(mediaRatio / viewportRatio, viewportRatio / mediaRatio);

  // If orientations align or ratio mismatch is moderate (<= 1.65, e.g. 9:16 TikTok on 9:20 phone),
  // edge-to-edge cover fills the screen cleanly with minimal crop.
  // If mismatch is extreme (e.g. 16:9 desktop clip on 9:16 portrait phone), use ambient-contain
  // so the entire subject stays visible with a soft matching glow fill instead of black bars.
  return {
    strategy: ratioMismatch > 1.65 ? 'ambient-contain' : 'cover',
    ratioMismatch: Number(ratioMismatch.toFixed(2)),
    isPortraitViewport,
  };
}

export function loadWallpaperSettings(): WallpaperSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_WALLPAPER_SETTINGS };
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    return raw ? sanitizeWallpaperSettings(JSON.parse(raw)) : { ...DEFAULT_WALLPAPER_SETTINGS };
  } catch {
    return { ...DEFAULT_WALLPAPER_SETTINGS };
  }
}

export function computeCanvasScale(
  viewportWidth: number,
  viewportHeight: number,
  maxDim = 960,
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(viewportWidth || 1));
  const safeH = Math.max(1, Math.round(viewportHeight || 1));
  const longest = Math.max(safeW, safeH);
  if (longest <= maxDim) return { width: safeW, height: safeH };
  const ratio = maxDim / longest;
  return {
    width: Math.max(1, Math.round(safeW * ratio)),
    height: Math.max(1, Math.round(safeH * ratio)),
  };
}

export function isMotionWallpaper(
  settings: WallpaperSettings,
  mediaKind?: 'image' | 'video' | null,
): boolean {
  if (settings.mode === 'none' || settings.speed === 0) return false;
  if (settings.mode === 'scene') return true;
  return mediaKind === 'video';
}

export function applyWallpaperCssVars(
  settings: WallpaperSettings,
  mediaKind?: 'image' | 'video' | null,
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const active = settings.mode !== 'none';
  root.dataset.wallpaperActive = active ? 'true' : 'false';
  root.dataset.wallpaperMotion = isMotionWallpaper(settings, mediaKind) ? 'true' : 'false';
  if (active) {
    root.style.setProperty('--wallpaper-card-alpha', (settings.cardOpacityPct / 100).toFixed(2));
  } else {
    root.style.removeProperty('--wallpaper-card-alpha');
  }
}

export function saveWallpaperSettings(patch: Partial<WallpaperSettings>): WallpaperSettings {
  const merged = sanitizeWallpaperSettings({ ...loadWallpaperSettings(), ...patch });
  applyWallpaperCssVars(merged);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
      window.dispatchEvent(new CustomEvent(WALLPAPER_CHANGE_EVENT));
    } catch { /* ignore storage quota */ }
  }
  return merged;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function openWallpaperDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Trình duyệt không hỗ trợ lưu hình nền cục bộ (IndexedDB).'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new Error('Không mở được kho lưu hình nền cục bộ.'));
  });
}

function makeWallpaperId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `wp_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `wp_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export async function addCustomWallpaperFile(file: File): Promise<StoredWallpaperMeta> {
  const check = validateWallpaperFile(file);
  if (!check.ok) throw new Error(check.error);

  const record: StoredWallpaperRecord = {
    id: makeWallpaperId(),
    name: file.name.trim().slice(0, 80) || 'Hình nền cá nhân',
    mimeType: file.type.toLowerCase(),
    kind: check.kind,
    sizeBytes: file.size,
    createdAt: new Date().toISOString(),
    blob: file,
  };

  const db = await openWallpaperDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new Error('Không lưu được tệp hình nền (bộ nhớ trình duyệt có thể đã đầy).'));
    });
  } finally {
    db.close();
  }

  return {
    id: record.id,
    name: record.name,
    mimeType: record.mimeType,
    kind: record.kind,
    sizeBytes: record.sizeBytes,
    createdAt: record.createdAt,
  };
}

export async function listCustomWallpapers(): Promise<StoredWallpaperRecord[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openWallpaperDb();
  try {
    return await new Promise<StoredWallpaperRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const rows = (req.result as StoredWallpaperRecord[]) ?? [];
        rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        resolve(rows);
      };
      req.onerror = () => reject(new Error('Không tải được thư viện hình nền.'));
    });
  } finally {
    db.close();
  }
}

export async function getCustomWallpaperById(id: string): Promise<StoredWallpaperRecord | null> {
  if (typeof indexedDB === 'undefined' || !id) return null;
  const db = await openWallpaperDb();
  try {
    return await new Promise<StoredWallpaperRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as StoredWallpaperRecord | undefined) ?? null);
      req.onerror = () => reject(new Error('Không đọc được tệp hình nền.'));
    });
  } finally {
    db.close();
  }
}

export async function deleteCustomWallpaper(id: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openWallpaperDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new Error('Không xóa được hình nền.'));
    });
  } finally {
    db.close();
  }
  const current = loadWallpaperSettings();
  if (current.customId === id) {
    saveWallpaperSettings({ mode: 'none', customId: null });
  }
}
