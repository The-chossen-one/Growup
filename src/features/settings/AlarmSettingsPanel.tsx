import { useState } from 'react';
import { Bell, BellRing, Volume2 } from 'lucide-react';
import {
  loadAlarmPreferences,
  playAlarmTone,
  requestBrowserNotificationPermission,
  saveAlarmPreferences,
  showSystemNotification,
  triggerDeviceVibration,
  type AlarmPreferences,
  type AlarmTone,
} from '../../lib/scheduleAlarm';

export function AlarmSettingsPanel() {
  const [prefs, setPrefs] = useState<AlarmPreferences>(() => loadAlarmPreferences());
  const [permState, setPermState] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported',
  );
  const [notice, setNotice] = useState<string | null>(null);

  const update = (patch: Partial<AlarmPreferences>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveAlarmPreferences(next);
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

  const handleTestAlarm = () => {
    if (prefs.soundEnabled) playAlarmTone(prefs.tone);
    const vibrated = prefs.vibrateEnabled ? triggerDeviceVibration('reminder') : false;
    showSystemNotification('Thử chuông đồng hồ Ky Chu OS', 'Chuông báo thức và nhắc lịch đã sẵn sàng.');
    setNotice(
      `Đã phát chuông kiểu "${prefs.tone}"${vibrated ? ' + rung thiết bị' : ''}.`,
    );
  };

  return (
    <section className="glass-panel animate-fade-up max-w-2xl rounded-2xl p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
            <BellRing className="h-4 w-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />
            <span>Liên kết Đồng hồ, Rung chuông & Luật quá giờ</span>
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Báo thức theo đồng hồ thiết bị (chạy cả Offline) và tự tính Không hoàn thành khi nhiệm vụ quá hạn giờ.
          </p>
        </div>
        <button
          type="button"
          onClick={handleTestAlarm}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-amber-400 dark:text-slate-950"
        >
          <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Thử chuông & rung</span>
        </button>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-white/60 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
          <span className="font-medium">Bật báo thức lịch trình</span>
          <input
            type="checkbox"
            checked={prefs.enabled}
            onChange={(e) => update({ enabled: e.target.checked })}
            className="h-4 w-4 rounded"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-white/60 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
          <span className="font-medium">Tự đánh dấu "Không hoàn thành" khi quá giờ</span>
          <input
            type="checkbox"
            checked={prefs.autoMissEnabled}
            onChange={(e) => update({ autoMissEnabled: e.target.checked })}
            className="h-4 w-4 rounded"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-white/60 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
          <span className="font-medium">Phát chuông Web Audio</span>
          <input
            type="checkbox"
            checked={prefs.soundEnabled}
            onChange={(e) => update({ soundEnabled: e.target.checked })}
            className="h-4 w-4 rounded"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-white/60 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
          <span className="font-medium">Rung thiết bị (điện thoại hỗ trợ)</span>
          <input
            type="checkbox"
            checked={prefs.vibrateEnabled}
            onChange={(e) => update({ vibrateEnabled: e.target.checked })}
            className="h-4 w-4 rounded"
          />
        </label>

        <div>
          <label htmlFor="alarm-tone" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Kiểu chuông báo thức
          </label>
          <select
            id="alarm-tone"
            value={prefs.tone}
            onChange={(e) => update({ tone: e.target.value as AlarmTone })}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="soft">Nhẹ nhàng (2 nốt êm)</option>
            <option value="standard">Tiêu chuẩn (3 nốt rõ)</option>
            <option value="urgent">Báo thức mạnh (5 nhịp)</option>
          </select>
        </div>

        <div>
          <label htmlFor="alarm-lead" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Nhắc trước giờ bắt đầu
          </label>
          <select
            id="alarm-lead"
            value={prefs.remindBeforeMinutes}
            onChange={(e) => update({ remindBeforeMinutes: Number(e.target.value) as 0 | 5 | 10 })}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value={0}>Đúng giờ bắt đầu</option>
            <option value={5}>Trước 5 phút</option>
            <option value={10}>Trước 10 phút</option>
          </select>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-stone-50/70 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
        <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
          <Bell className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" aria-hidden="true" />
          Quyền thông báo máy: <strong>{permState === 'granted' ? 'Đã bật' : permState === 'denied' ? 'Đang chặn' : 'Chưa bật'}</strong>
        </span>
        {permState !== 'granted' && permState !== 'unsupported' && (
          <button
            type="button"
            onClick={() => void handleRequestPerm()}
            className="rounded-lg border border-amber-500/40 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-500/10 dark:text-amber-300"
          >
            Cấp quyền thông báo
          </button>
        )}
      </div>

      {notice && (
        <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
          {notice}
        </p>
      )}
    </section>
  );
}
