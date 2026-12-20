import { useEffect, useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import { loadLocalSettings, saveLocalSettings } from '../../lib/offlineCache';
import { enqueueOfflineAction, isLikelyOfflineError, isNavigatorOnline } from '../../lib/offlineSync';
import { supabase } from '../../lib/supabase';
import { DEFAULT_TIMEZONE, resolveTimeZone } from '../../lib/timezone';
import type { UserSettings } from '../../lib/types';
import { DEFAULT_AI_MODEL, normalizeAiModelId } from '../ai/aiService';
import { useAuth } from '../auth/AuthContext';
import { ThemeStudioSettingsCard } from '../../components/ThemeStyleSwitcher';
import { WallpaperStudioCard } from '../../components/WallpaperStudioCard';
import { AlarmSettingsPanel } from './AlarmSettingsPanel';
import { DataBackupPanel } from './DataBackupPanel';
import { PrivacyPinPanel } from './PrivacyPinPanel';
import { SecurityCenterPanel } from './SecurityCenterPanel';

const DEFAULT_FORM: Omit<UserSettings, 'user_id'> = {
  timezone: DEFAULT_TIMEZONE,
  currency: 'VND',
  work_start_time: '08:00',
  work_end_time: '22:00',
  default_focus_minutes: 25,
  default_ai_model: DEFAULT_AI_MODEL,
  daily_discipline_target_pct: 70,
};

function mapSettingsToForm(data: Partial<UserSettings> | null | undefined): Omit<UserSettings, 'user_id'> {
  if (!data) return DEFAULT_FORM;
  return {
    timezone: data.timezone ?? DEFAULT_TIMEZONE,
    currency: data.currency ?? 'VND',
    work_start_time: String(data.work_start_time ?? '08:00').slice(0, 5),
    work_end_time: String(data.work_end_time ?? '22:00').slice(0, 5),
    default_focus_minutes: Number(data.default_focus_minutes ?? 25),
    default_ai_model: normalizeAiModelId(data.default_ai_model),
    daily_discipline_target_pct: Number(data.daily_discipline_target_pct ?? 70),
  };
}

export function SettingsPage() {
  const { user } = useAuth();
  const [form, setForm] = useState<Omit<UserSettings, 'user_id'>>(() =>
    user ? mapSettingsToForm(loadLocalSettings<UserSettings>(user.id)) : DEFAULT_FORM,
  );
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;

    const cached = loadLocalSettings<UserSettings>(user.id);
    if (cached) {
      setForm(mapSettingsToForm(cached));
    }

    if (!supabase || !isNavigatorOnline()) return;

    let active = true;
    supabase
      .from('user_settings')
      .select(
        'timezone, currency, work_start_time, work_end_time, default_focus_minutes, default_ai_model, daily_discipline_target_pct',
      )
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          if (!cached) {
            setErrorMsg('Không tải được cài đặt cá nhân. Vui lòng kiểm tra kết nối và thử lại.');
          }
        } else if (data) {
          const nextForm = mapSettingsToForm(data);
          setForm(nextForm);
          saveLocalSettings(user.id, { user_id: user.id, ...nextForm });
        }
      });

    return () => {
      active = false;
    };
  }, [user]);

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user) return;

    setStatusMsg(null);
    setErrorMsg(null);

    if (form.work_end_time <= form.work_start_time) {
      setErrorMsg('Giờ kết thúc làm việc phải lớn hơn giờ bắt đầu.');
      return;
    }

    setSaving(true);
    try {
      const payload: UserSettings = {
        user_id: user.id,
        timezone: resolveTimeZone(form.timezone),
        currency: form.currency.trim().toUpperCase() || 'VND',
        work_start_time: form.work_start_time,
        work_end_time: form.work_end_time,
        default_focus_minutes: Math.min(180, Math.max(5, Math.round(form.default_focus_minutes))),
        default_ai_model: normalizeAiModelId(form.default_ai_model),
        daily_discipline_target_pct: Math.min(
          100,
          Math.max(1, Number(form.daily_discipline_target_pct)),
        ),
      };

      if (!supabase || !isNavigatorOnline()) {
        saveLocalSettings(user.id, payload);
        setForm(mapSettingsToForm(payload));
        enqueueOfflineAction(user.id, { type: 'save_settings', payload }, 'Lưu cài đặt hệ thống');
        setStatusMsg('Đã lưu cài đặt cục bộ (tự đồng bộ khi có mạng).');
        return;
      }

      const { error } = await supabase
        .from('user_settings')
        .upsert(payload, { onConflict: 'user_id' });

      if (error) {
        if (isLikelyOfflineError(error)) {
          saveLocalSettings(user.id, payload);
          setForm(mapSettingsToForm(payload));
          enqueueOfflineAction(user.id, { type: 'save_settings', payload }, 'Lưu cài đặt hệ thống');
          setStatusMsg('Đã lưu cài đặt cục bộ (tự đồng bộ khi có mạng).');
        } else {
          setErrorMsg('Không lưu được cài đặt lên máy chủ. Vui lòng thử lại hoặc đăng nhập lại.');
        }
      } else {
        saveLocalSettings(user.id, payload);
        setForm(mapSettingsToForm(payload));
        setStatusMsg('Đã lưu cài đặt cá nhân thành công.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <ThemeStudioSettingsCard />
      <WallpaperStudioCard />
      <AlarmSettingsPanel />
      <section className="glass-panel animate-fade-up max-w-2xl rounded-2xl p-6">
      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
        Cài đặt hệ thống NovaLife
      </h2>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        Các thông số này dùng cho AI xếp lịch tự động, mốc tính Streak và tổng kết ngày/tháng.
      </p>

      <form onSubmit={handleSave} className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="cfg-tz" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Múi giờ chuẩn
          </label>
          <input
            id="cfg-tz"
            type="text"
            value={form.timezone}
            onChange={(e) => setForm({ ...form, timezone: e.target.value })}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div>
          <label htmlFor="cfg-currency" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Đơn vị tiền tệ
          </label>
          <input
            id="cfg-currency"
            type="text"
            maxLength={6}
            value={form.currency}
            onChange={(e) => setForm({ ...form, currency: e.target.value })}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div>
          <label htmlFor="cfg-start" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Giờ bắt đầu lịch trong ngày
          </label>
          <input
            id="cfg-start"
            type="time"
            value={form.work_start_time}
            onChange={(e) => setForm({ ...form, work_start_time: e.target.value })}
            className="num-tabular w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div>
          <label htmlFor="cfg-end" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Giờ kết thúc lịch trong ngày
          </label>
          <input
            id="cfg-end"
            type="time"
            value={form.work_end_time}
            onChange={(e) => setForm({ ...form, work_end_time: e.target.value })}
            className="num-tabular w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div>
          <label htmlFor="cfg-focus" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Phiên tập trung mặc định (phút)
          </label>
          <input
            id="cfg-focus"
            type="number"
            min={5}
            max={180}
            value={form.default_focus_minutes}
            onChange={(e) => setForm({ ...form, default_focus_minutes: Number(e.target.value) })}
            className="num-tabular w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div>
          <label htmlFor="cfg-target" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Ngưỡng giữ Streak ngày (%)
          </label>
          <input
            id="cfg-target"
            type="number"
            min={1}
            max={100}
            value={form.daily_discipline_target_pct}
            onChange={(e) => setForm({ ...form, daily_discipline_target_pct: Number(e.target.value) })}
            className="num-tabular w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="cfg-model" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Model AI mặc định (Gemini)
          </label>
          <select
            id="cfg-model"
            value={form.default_ai_model}
            onChange={(e) => setForm({ ...form, default_ai_model: e.target.value })}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="gemini-2.5-flash">Gemini 2.5 Flash (Nhanh &amp; ổn định)</option>
            <option value="gemini-2.5-pro">Gemini 2.5 Pro (Phân tích sâu)</option>
            <option value="gemini-3.1-pro-preview">Gemini 3.1 Pro Preview</option>
          </select>
        </div>

        {errorMsg && (
          <p role="alert" className="sm:col-span-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
            {errorMsg}
          </p>
        )}

        {statusMsg && (
          <p role="status" className="sm:col-span-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
            {statusMsg}
          </p>
        )}

        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={saving}
            className="theme-accent-btn inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>{saving ? 'Đang lưu...' : 'Lưu cài đặt'}</span>
          </button>
        </div>
      </form>
      </section>
      <DataBackupPanel />
      <PrivacyPinPanel />
      <SecurityCenterPanel />
    </div>
  );
}
