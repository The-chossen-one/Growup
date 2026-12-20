import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Bell, BellRing, Check, Music, Play, Square, Trash2, Upload, Volume2 } from 'lucide-react';
import { pushToast } from '../../components/ToastHost';
import {
  ACCEPTED_ALARM_AUDIO_ATTR,
  BUILTIN_ALARM_TONES,
  addCustomAlarmSound,
  deleteCustomAlarmSound,
  listCustomAlarmSounds,
  loadAlarmPreferences,
  playAlarmTone,
  playConfiguredAlarm,
  previewCustomAlarmSound,
  requestBrowserNotificationPermission,
  saveAlarmPreferences,
  showSystemNotification,
  stopActiveAlarmAudio,
  triggerDeviceVibration,
  type AlarmPreferences,
  type BuiltinAlarmTone,
  type StoredAlarmSoundMeta,
} from '../../lib/scheduleAlarm';
import { formatFileSize } from '../../lib/wallpaperStore';

export function AlarmSettingsPanel() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [prefs, setPrefs] = useState<AlarmPreferences>(() => loadAlarmPreferences());
  const [customSounds, setCustomSounds] = useState<StoredAlarmSoundMeta[]>([]);
  const [uploading, setUploading] = useState(false);
  const [permState, setPermState] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported',
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    void listCustomAlarmSounds()
      .then((rows) => { if (mounted) setCustomSounds(rows); })
      .catch(() => { /* IndexedDB unavailable */ });
    return () => {
      mounted = false;
      stopActiveAlarmAudio();
    };
  }, []);

  const update = (patch: Partial<AlarmPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveAlarmPreferences(next);
      return next;
    });
  };

  const handleRequestPerm = async () => {
    const res = await requestBrowserNotificationPermission();
    setPermState(res);
    setNotice(
      res === 'granted'
        ? 'Đã bật quyền thông báo hệ điều hành thành công.'
        : 'Trình duyệt chưa cấp quyền thông báo. Bạn vẫn có thể dùng chuông & rung trong app.',
    );
  };

  const handleTestAlarm = async () => {
    setErrorMsg(null);
    if (prefs.soundEnabled) await playConfiguredAlarm(prefs);
    const vibrated = prefs.vibrateEnabled ? triggerDeviceVibration('reminder') : false;
    showSystemNotification('Thử chuông đồng hồ NovaLife', 'Chuông báo thức và nhắc lịch đã sẵn sàng.');
    const activeName =
      prefs.tone === 'custom'
        ? customSounds.find((s) => s.id === prefs.customSoundId)?.name ?? 'Âm thanh cá nhân'
        : BUILTIN_ALARM_TONES.find((t) => t.id === prefs.tone)?.name ?? prefs.tone;
    if (!prefs.soundEnabled) {
      setNotice(
        `Âm thanh chuông đang tắt — chỉ gửi thông báo${vibrated ? ' + rung thiết bị' : ''}. Hãy bật "Phát âm thanh chuông" để nghe thử.`,
      );
      return;
    }
    setNotice(`Đang phát chuông "${activeName}" (${prefs.volumePct}%)${vibrated ? ' + rung thiết bị' : ''}.`);
  };

  const handleSelectBuiltin = (toneId: BuiltinAlarmTone) => {
    update({ tone: toneId });
    if (prefs.soundEnabled) playAlarmTone(toneId, prefs.volumePct);
  };

  const handleUploadAudio = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setNotice(null);
    setUploading(true);
    try {
      const saved = await addCustomAlarmSound(file);
      setCustomSounds(await listCustomAlarmSounds());
      update({ tone: 'custom', customSoundId: saved.id });
      if (prefs.soundEnabled) await previewCustomAlarmSound(saved.id, prefs.volumePct);
      pushToast(`Đã thêm và chọn nhạc chuông "${saved.name}"`, 'success', true);
      setNotice(`Đã thêm "${saved.name}" vào kho nhạc chuông ngoại tuyến và đặt làm chuông mặc định.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thêm được tệp âm thanh.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteCustom = async (sound: StoredAlarmSoundMeta) => {
    setErrorMsg(null);
    try {
      stopActiveAlarmAudio();
      await deleteCustomAlarmSound(sound.id);
      setCustomSounds(await listCustomAlarmSounds());
      setPrefs(loadAlarmPreferences());
      pushToast(`Đã xóa nhạc chuông "${sound.name}"`, 'info');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không xóa được âm thanh.');
    }
  };

  return (
    <section className="glass-panel animate-fade-up max-w-3xl rounded-2xl p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
            <BellRing className="h-4 w-4" style={{ color: 'var(--accent-ring)' }} aria-hidden="true" />
            <span>Liên kết Đồng hồ, Rung chuông & Thư viện Âm thanh</span>
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            9 âm thanh báo thức có sẵn + tải nhạc chuông MP3/WAV/M4A từ máy (chạy 100% Offline) và tự tính Không hoàn thành khi quá giờ.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => void handleTestAlarm()} className="theme-accent-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold shadow-sm transition">
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Thử chuông</span>
          </button>
          <button type="button" onClick={stopActiveAlarmAudio} title="Dừng âm thanh đang phát" aria-label="Dừng chuông đang phát" className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
            <Square className="h-3 w-3" aria-hidden="true" />
            <span>Dừng</span>
          </button>
        </div>
      </div>

      {/* Core switches */}
      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-white/60 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
          <span className="font-medium">Bật báo thức lịch trình</span>
          <input type="checkbox" checked={prefs.enabled} onChange={(e) => update({ enabled: e.target.checked })} className="h-4 w-4 rounded" />
        </label>
        <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-white/60 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
          <span className="font-medium">Tự đánh dấu "Không hoàn thành" khi quá giờ</span>
          <input type="checkbox" checked={prefs.autoMissEnabled} onChange={(e) => update({ autoMissEnabled: e.target.checked })} className="h-4 w-4 rounded" />
        </label>
        <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-white/60 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
          <span className="font-medium">Phát âm thanh chuông</span>
          <input type="checkbox" checked={prefs.soundEnabled} onChange={(e) => update({ soundEnabled: e.target.checked })} className="h-4 w-4 rounded" />
        </label>
        <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-white/60 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
          <span className="font-medium">Rung thiết bị (điện thoại hỗ trợ)</span>
          <input type="checkbox" checked={prefs.vibrateEnabled} onChange={(e) => update({ vibrateEnabled: e.target.checked })} className="h-4 w-4 rounded" />
        </label>
      </div>

      {/* Volume + Lead time */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block rounded-xl border border-stone-200/80 bg-white/50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/50">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="font-medium text-slate-700 dark:text-slate-300">Âm lượng chuông</span>
            <span className="num-tabular font-mono text-[11px] font-semibold">{prefs.volumePct}%</span>
          </div>
          <input type="range" min={10} max={100} step={5} value={prefs.volumePct} onChange={(e) => update({ volumePct: Number(e.target.value) })} className="w-full accent-amber-500" />
        </label>

        <div className="rounded-xl border border-stone-200/80 bg-white/50 p-3 dark:border-slate-800 dark:bg-slate-950/50">
          <label htmlFor="alarm-lead" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Nhắc trước giờ bắt đầu
          </label>
          <select id="alarm-lead" value={prefs.remindBeforeMinutes} onChange={(e) => update({ remindBeforeMinutes: Number(e.target.value) as 0 | 5 | 10 })} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
            <option value={0}>Đúng giờ bắt đầu</option>
            <option value={5}>Trước 5 phút</option>
            <option value={10}>Trước 10 phút</option>
          </select>
        </div>
      </div>

      {/* 9 Built-in Tones */}
      <div className="mt-5 border-t border-stone-200/80 pt-4 dark:border-slate-800">
        <p className="mb-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
          9 âm thanh chuông dựng sẵn (bấm để chọn và nghe thử ngay)
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {BUILTIN_ALARM_TONES.map((tone) => {
            const active = prefs.tone === tone.id;
            return (
              <button
                key={tone.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectBuiltin(tone.id)}
                className={`motion-card flex items-start justify-between gap-2 rounded-xl border p-2.5 text-left transition ${
                  active
                    ? 'theme-accent-pill'
                    : 'border-stone-200/80 bg-white/50 text-slate-800 hover:border-stone-300 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-200'
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold">{tone.name}</p>
                  <p className="mt-0.5 line-clamp-2 text-[10px] opacity-75">{tone.description}</p>
                </div>
                {active ? (
                  <span className="theme-accent-btn mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full">
                    <Check className="h-2.5 w-2.5" aria-hidden="true" />
                  </span>
                ) : (
                  <Play className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-45" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* External Custom Audio Library */}
      <div className="mt-5 border-t border-stone-200/80 pt-4 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <Music className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Âm thanh bên ngoài của bạn ({customSounds.length})</span>
            </p>
            <p className="text-[10px] text-slate-500">Hỗ trợ MP3, WAV, M4A, OGG, AAC, WebM (≤ 10 MB) — lưu ngoại tuyến trên thiết bị.</p>
          </div>
          <div>
            <input ref={fileInputRef} type="file" accept={ACCEPTED_ALARM_AUDIO_ATTR} onChange={(e) => void handleUploadAudio(e)} className="hidden" />
            <button type="button" disabled={uploading} onClick={() => fileInputRef.current?.click()} className="theme-accent-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold shadow-sm transition disabled:opacity-50">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{uploading ? 'Đang lưu...' : 'Thêm âm thanh từ máy'}</span>
            </button>
          </div>
        </div>

        {customSounds.length === 0 ? (
          <div className="mt-2.5 rounded-xl border border-dashed border-stone-300 p-3.5 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
            Chưa có nhạc chuông cá nhân nào. Bấm <strong>Thêm âm thanh từ máy</strong> để tải bài nhạc hoặc tiếng chuông yêu thích.
          </div>
        ) : (
          <ul className="mt-2.5 space-y-2">
            {customSounds.map((sound) => {
              const active = prefs.tone === 'custom' && prefs.customSoundId === sound.id;
              return (
                <li key={sound.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition ${active ? 'theme-accent-pill' : 'border-stone-200/80 bg-white/50 dark:border-slate-800 dark:bg-slate-950/50'}`}>
                  <button
                    type="button"
                    onClick={() => {
                      update({ tone: 'custom', customSoundId: sound.id });
                      if (prefs.soundEnabled) void previewCustomAlarmSound(sound.id, prefs.volumePct);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <Music className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{sound.name}</p>
                      <p className="text-[10px] opacity-70">{formatFileSize(sound.sizeBytes)}{active ? ' • Đang chọn làm chuông' : ''}</p>
                    </div>
                  </button>
                  <div className="flex shrink-0 items-center gap-1">
                    <button type="button" onClick={() => void previewCustomAlarmSound(sound.id, prefs.volumePct)} aria-label={`Nghe thử ${sound.name}`} className="inline-flex items-center gap-1 rounded-lg border border-current/20 px-2 py-1 text-[11px] font-medium hover:opacity-80">
                      <Play className="h-3 w-3" aria-hidden="true" />
                      <span>Nghe</span>
                    </button>
                    <button type="button" onClick={() => void handleDeleteCustom(sound)} aria-label={`Xóa ${sound.name}`} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500">
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* System Notification Permission */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-stone-50/70 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
        <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
          <Bell className="h-3.5 w-3.5" style={{ color: 'var(--accent-ring)' }} aria-hidden="true" />
          Quyền thông báo máy: <strong>{permState === 'granted' ? 'Đã bật' : permState === 'denied' ? 'Đang chặn' : 'Chưa bật'}</strong>
        </span>
        {permState !== 'granted' && permState !== 'unsupported' && (
          <button type="button" onClick={() => void handleRequestPerm()} className="rounded-lg border border-amber-500/40 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-500/10 dark:text-amber-300">
            Cấp quyền thông báo
          </button>
        )}
      </div>

      {errorMsg && <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">{errorMsg}</p>}
      {notice && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">{notice}</p>}
    </section>
  );
}
