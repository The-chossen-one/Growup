import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Check, Film, Image as ImageIcon, Pause, Play, Sparkles, Trash2, Upload } from 'lucide-react';
import {
  ACCEPTED_WALLPAPER_ATTR, DEFAULT_WALLPAPER_SETTINGS, LIVE_SCENE_OPTIONS,
  WALLPAPER_CHANGE_EVENT, addCustomWallpaperFile, deleteCustomWallpaper,
  formatFileSize, listCustomWallpapers, loadWallpaperSettings, saveWallpaperSettings,
  type StoredWallpaperRecord, type WallpaperFit, type WallpaperSettings, type WallpaperSpeed,
} from '../lib/wallpaperStore';

interface GalleryItem {
  id: string;
  name: string;
  kind: 'image' | 'video';
  sizeBytes: number;
  previewUrl: string;
}

const SPEED_OPTS: { value: WallpaperSpeed; label: string }[] = [
  { value: 0, label: 'Tạm dừng' }, { value: 0.5, label: '0.5x' },
  { value: 1, label: '1x' }, { value: 1.5, label: '1.5x' },
];
const FIT_OPTS: { value: WallpaperFit; label: string }[] = [
  { value: 'auto', label: 'Tự vừa khung (Auto)' },
  { value: 'cover', label: 'Phủ kín (Cover)' },
  { value: 'contain', label: 'Vừa khung (Contain)' },
];

export function WallpaperStudioCard() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeUrlsRef = useRef<string[]>([]);
  const pendingPatchRef = useRef<Partial<WallpaperSettings>>({});
  const sliderRafRef = useRef<number>(0);
  const [settings, setSettings] = useState<WallpaperSettings>(() => loadWallpaperSettings());
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const replaceGalleryFromRecords = (records: StoredWallpaperRecord[]) => {
    activeUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    const next = records.map((rec) => ({
      id: rec.id, name: rec.name, kind: rec.kind, sizeBytes: rec.sizeBytes,
      previewUrl: URL.createObjectURL(rec.blob),
    }));
    activeUrlsRef.current = next.map((i) => i.previewUrl);
    setGallery(next);
  };

  useEffect(() => {
    let mounted = true;
    void listCustomWallpapers()
      .then((records) => { if (mounted) replaceGalleryFromRecords(records); })
      .catch(() => { /* IndexedDB unavailable */ });

    const sync = () => setSettings(loadWallpaperSettings());
    window.addEventListener(WALLPAPER_CHANGE_EVENT, sync);
    return () => {
      mounted = false;
      window.cancelAnimationFrame(sliderRafRef.current);
      if (Object.keys(pendingPatchRef.current).length > 0) {
        const flushed = pendingPatchRef.current;
        pendingPatchRef.current = {};
        saveWallpaperSettings(flushed);
      }
      window.removeEventListener(WALLPAPER_CHANGE_EVENT, sync);
      activeUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      activeUrlsRef.current = [];
    };
  }, []);

  const update = (patch: Partial<WallpaperSettings>) => setSettings(saveWallpaperSettings(patch));

  const updateSmooth = (patch: Partial<WallpaperSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    pendingPatchRef.current = { ...pendingPatchRef.current, ...patch };
    if (sliderRafRef.current) return;
    sliderRafRef.current = window.requestAnimationFrame(() => {
      sliderRafRef.current = 0;
      const toCommit = pendingPatchRef.current;
      pendingPatchRef.current = {};
      saveWallpaperSettings(toCommit);
    });
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const saved = await addCustomWallpaperFile(file);
      replaceGalleryFromRecords(await listCustomWallpapers());
      update({ mode: 'custom', customId: saved.id, fit: 'auto', zoomPct: 100, posX: 50, posY: 50 });
      setStatusMsg(`Đã thêm và tự cân vừa khung ${saved.kind === 'video' ? 'video nền động' : 'ảnh nền'} "${saved.name}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thêm được tệp hình nền.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setErrorMsg(null);
    try {
      await deleteCustomWallpaper(id);
      replaceGalleryFromRecords(await listCustomWallpapers());
      setSettings(loadWallpaperSettings());
      setStatusMsg('Đã xóa hình nền khỏi thư viện.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không xóa được hình nền.');
    }
  };

  return (
    <section className="glass-panel animate-fade-up max-w-3xl rounded-2xl p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
            <Film className="h-4 w-4" style={{ color: 'var(--accent-ring)' }} aria-hidden="true" />
            <span>Wallpaper Engine & Live Video (giống TikTok)</span>
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Chọn cảnh động dựng sẵn hoặc tải ảnh (JPG/PNG/WebP/GIF) và video TikTok/MP4 lặp mượt từ máy. Lưu ngoại tuyến 100% trong thiết bị.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileInputRef} type="file" accept={ACCEPTED_WALLPAPER_ATTR} onChange={(e) => void handleFileChange(e)} className="hidden" />
          <button type="button" disabled={busy} onClick={() => fileInputRef.current?.click()} className="theme-accent-btn inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold shadow-sm transition disabled:opacity-50">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{busy ? 'Đang lưu...' : 'Thêm Ảnh / Video từ máy'}</span>
          </button>
          {settings.mode !== 'none' && (
            <button type="button" onClick={() => update({ mode: 'none' })} className="rounded-xl border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
              Tắt hình nền
            </button>
          )}
        </div>
      </div>

      {errorMsg && <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">{errorMsg}</p>}
      {statusMsg && <p role="status" className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">{statusMsg}</p>}

      <div className="mt-4">
        <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Cảnh động dựng sẵn (Chạy mượt không cần mạng)</span>
        </p>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => update({ mode: 'none' })}
            className={`rounded-xl border p-2.5 text-left transition ${settings.mode === 'none' ? 'theme-accent-pill' : 'border-stone-200/80 bg-white/50 text-slate-700 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300'}`}
          >
            <div className="mb-2 h-11 rounded-lg border border-dashed border-slate-300 bg-slate-100/70 dark:border-slate-700 dark:bg-slate-900" />
            <p className="text-xs font-semibold">Nền Theme mặc định</p>
            <p className="text-[10px] opacity-75">Không dùng ảnh/video nền</p>
          </button>

          {LIVE_SCENE_OPTIONS.map((scene) => {
            const active = settings.mode === 'scene' && settings.sceneId === scene.id;
            return (
              <button
                key={scene.id}
                type="button"
                onClick={() => update({ mode: 'scene', sceneId: scene.id })}
                className={`motion-card rounded-xl border p-2.5 text-left transition ${active ? 'theme-accent-pill' : 'border-stone-200/80 bg-white/50 text-slate-800 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-200'}`}
              >
                <div className="relative mb-2 h-11 rounded-lg border border-white/15" style={{ background: scene.previewGradient }}>
                  {active && (
                    <span className="theme-accent-btn absolute right-1.5 top-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full">
                      <Check className="h-2.5 w-2.5" aria-hidden="true" />
                    </span>
                  )}
                </div>
                <p className="truncate text-xs font-semibold">{scene.name}</p>
                <p className="truncate text-[10px] opacity-75">{scene.tagline}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-5 border-t border-stone-200/80 pt-4 dark:border-slate-800">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
            <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Thư viện Ảnh / Video của bạn ({gallery.length})</span>
          </span>
          <span className="text-[10px] text-slate-500">Ảnh ≤ 15MB • Video MP4/WebM/MOV ≤ 50MB</span>
        </div>

        {gallery.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-300 p-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
            Chưa có ảnh hoặc video cá nhân nào. Bấm <strong>Thêm Ảnh / Video từ máy</strong> để tải hình nền hoặc video TikTok bạn thích.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {gallery.map((item) => {
              const active = settings.mode === 'custom' && settings.customId === item.id;
              return (
                <div key={item.id} className={`group relative overflow-hidden rounded-xl border p-2 transition ${active ? 'theme-accent-pill' : 'border-stone-200/80 bg-white/50 dark:border-slate-800 dark:bg-slate-950/50'}`}>
                  <button type="button" onClick={() => update({ mode: 'custom', customId: item.id, fit: 'auto', zoomPct: 100, posX: 50, posY: 50 })} className="w-full text-left">
                    <div className="relative mb-2 h-20 overflow-hidden rounded-lg bg-slate-900">
                      {item.kind === 'video'
                        ? <video src={item.previewUrl} preload="metadata" muted playsInline className="h-full w-full object-cover" />
                        : <img src={item.previewUrl} alt={item.name} loading="lazy" decoding="async" className="h-full w-full object-cover" />}
                      <span className="absolute left-1.5 top-1.5 rounded bg-black/65 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-white">
                        {item.kind === 'video' ? 'LIVE VIDEO' : 'ẢNH / GIF'}
                      </span>
                      {active && (
                        <span className="theme-accent-btn absolute right-1.5 top-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full">
                          <Check className="h-2.5 w-2.5" aria-hidden="true" />
                        </span>
                      )}
                    </div>
                    <p className="truncate pr-6 text-[11px] font-semibold">{item.name}</p>
                    <p className="text-[10px] opacity-70">{formatFileSize(item.sizeBytes)}</p>
                  </button>
                  <button type="button" aria-label={`Xóa hình nền ${item.name}`} onClick={() => void handleDelete(item.id)} className="absolute bottom-2 right-2 rounded-lg p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500">
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {settings.mode !== 'none' && (
        <div className="mt-5 space-y-3 border-t border-stone-200/80 pt-4 dark:border-slate-800">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {(
              [
                { label: 'Độ mờ nền (Blur)', field: 'blurPx', value: settings.blurPx, min: 0, max: 20, unit: 'px' },
                { label: 'Lớp phủ dịu (Dim)', field: 'dimPct', value: settings.dimPct, min: 0, max: 80, unit: '%' },
                { label: 'Độ đục kính thẻ', field: 'cardOpacityPct', value: settings.cardOpacityPct, min: 35, max: 95, unit: '%' },
              ] as const
            ).map((s) => (
              <label key={s.field} className="block text-xs">
                <div className="mb-1 flex justify-between">
                  <span className="font-medium">{s.label}</span>
                  <span className="num-tabular font-mono text-[11px]">{s.value}{s.unit}</span>
                </div>
                <input type="range" min={s.min} max={s.max} value={s.value} onChange={(e) => updateSmooth({ [s.field]: Number(e.target.value) })} className="w-full accent-amber-500" />
              </label>
            ))}
          </div>

          {settings.mode === 'custom' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {(
                [
                  { label: 'Thu phóng khung (Zoom)', field: 'zoomPct', value: settings.zoomPct, min: 100, max: 160, unit: '%' },
                  { label: 'Canh ngang (Trái–Phải)', field: 'posX', value: settings.posX, min: 0, max: 100, unit: '%' },
                  { label: 'Canh dọc (Trên–Dưới)', field: 'posY', value: settings.posY, min: 0, max: 100, unit: '%' },
                ] as const
              ).map((s) => (
                <label key={s.field} className="block text-xs">
                  <div className="mb-1 flex justify-between">
                    <span className="font-medium">{s.label}</span>
                    <span className="num-tabular font-mono text-[11px]">{s.value}{s.unit}</span>
                  </div>
                  <input type="range" min={s.min} max={s.max} value={s.value} onChange={(e) => updateSmooth({ [s.field]: Number(e.target.value) })} className="w-full accent-amber-500" />
                </label>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-400">Tốc độ:</span>
              <div className="inline-flex rounded-xl border border-stone-200 p-0.5 dark:border-slate-700">
                {SPEED_OPTS.map((opt) => (
                  <button key={opt.value} type="button" onClick={() => update({ speed: opt.value })} className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium ${settings.speed === opt.value ? 'theme-accent-btn' : 'text-slate-600 dark:text-slate-300'}`}>
                    {opt.value === 0 ? <Pause className="h-3 w-3" /> : opt.value === 1 ? <Play className="h-3 w-3" /> : null}
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {settings.mode === 'custom' && (
              <div className="inline-flex flex-wrap rounded-xl border border-stone-200 p-0.5 text-xs dark:border-slate-700">
                {FIT_OPTS.map((opt) => (
                  <button key={opt.value} type="button" onClick={() => update({ fit: opt.value })} className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${settings.fit === opt.value ? 'theme-accent-btn' : 'text-slate-600 dark:text-slate-300'}`}>
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => update({
                blurPx: DEFAULT_WALLPAPER_SETTINGS.blurPx,
                dimPct: DEFAULT_WALLPAPER_SETTINGS.dimPct,
                cardOpacityPct: DEFAULT_WALLPAPER_SETTINGS.cardOpacityPct,
                speed: 1,
                fit: 'auto',
                zoomPct: 100,
                posX: 50,
                posY: 50,
              })}
              className="text-[11px] font-medium text-slate-500 underline hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              Đặt lại thông số
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
