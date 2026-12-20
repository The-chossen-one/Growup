import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, Shield, Trash2 } from 'lucide-react';
import { usePrivacy } from '../../components/PrivacyContext';
import type { AutoLockMinutes } from '../../lib/privacyLock';

export function PrivacyPinPanel() {
  const {
    hideAmounts,
    toggleHideAmounts,
    hasPin,
    lockNow,
    verifyCurrentPin,
    setupPin,
    removePin,
    securityPrefs,
    updateSecurityPrefs,
  } = usePrivacy();
  const [currentPin, setCurrentPin] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSavePin = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setStatus(null);
    setError(null);
    if (pin.length < 4 || pin.length > 6) {
      setError('Mã PIN mới phải gồm 4 đến 6 chữ số.');
      return;
    }
    if (pin !== confirmPin) {
      setError('Mã PIN nhập lại không khớp.');
      return;
    }
    setSaving(true);
    try {
      if (hasPin) {
        if (currentPin.length < 4) {
          setError('Vui lòng nhập mã PIN hiện tại để xác nhận đổi PIN.');
          return;
        }
        const ok = await verifyCurrentPin(currentPin);
        if (!ok) {
          setError('Mã PIN hiện tại không chính xác.');
          return;
        }
      }
      await setupPin(pin);
      setCurrentPin('');
      setPin('');
      setConfirmPin('');
      setStatus('Đã thiết lập mã PIN khóa nhanh cùng cơ chế tự khóa chống dò mã.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được mã PIN.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemovePin = async () => {
    setStatus(null);
    setError(null);
    if (currentPin.length < 4) {
      setError('Vui lòng nhập mã PIN hiện tại vào ô đầu tiên trước khi gỡ.');
      return;
    }
    setSaving(true);
    try {
      const ok = await verifyCurrentPin(currentPin);
      if (!ok) {
        setError('Mã PIN hiện tại không chính xác nên chưa thể gỡ.');
        return;
      }
      removePin();
      setCurrentPin('');
      setPin('');
      setConfirmPin('');
      setStatus('Đã gỡ mã PIN khóa nhanh.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="glass-panel animate-fade-up max-w-2xl rounded-2xl p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
            <Shield className="h-4 w-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />
            <span>Quyền riêng tư & Khóa PIN nhanh</span>
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Ẩn nhanh toàn bộ số tiền thành *** đ và khóa màn hình bằng mã PIN khi dùng ở nơi công cộng.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleHideAmounts}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {hideAmounts ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            <span>{hideAmounts ? 'Hiện số tiền' : 'Ẩn số tiền'}</span>
          </button>
          {hasPin && (
            <button
              type="button"
              onClick={lockNow}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-amber-400 dark:text-slate-950"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Khóa ngay</span>
            </button>
          )}
        </div>
      </div>

      <form onSubmit={handleSavePin} className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-12">
        {hasPin && (
          <input
            aria-label="Mã PIN hiện tại"
            type="password"
            inputMode="numeric"
            maxLength={6}
            disabled={saving}
            value={currentPin}
            onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
            placeholder="Mã PIN hiện tại"
            className="num-tabular rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs sm:col-span-3 dark:border-slate-700 dark:bg-slate-950"
          />
        )}
        <input
          aria-label="Mã PIN mới (4-6 số)"
          type="password"
          inputMode="numeric"
          maxLength={6}
          disabled={saving}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          placeholder={hasPin ? 'Mã PIN mới (4–6 số)' : 'Đặt mã PIN (4–6 chữ số)'}
          className={`num-tabular rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 ${hasPin ? 'sm:col-span-3' : 'sm:col-span-5'}`}
        />
        <input
          aria-label="Nhập lại mã PIN"
          type="password"
          inputMode="numeric"
          maxLength={6}
          disabled={saving}
          value={confirmPin}
          onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
          placeholder="Nhập lại mã PIN"
          className={`num-tabular rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 ${hasPin ? 'sm:col-span-3' : 'sm:col-span-5'}`}
        />
        <button
          type="submit"
          disabled={saving}
          className={`rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950 ${hasPin ? 'sm:col-span-2' : 'sm:col-span-2'}`}
        >
          {saving ? '...' : hasPin ? 'Đổi PIN' : 'Đặt PIN'}
        </button>
        {hasPin && (
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleRemovePin()}
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-rose-300 px-2.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50 sm:col-span-1 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/40"
            title="Nhập PIN hiện tại rồi bấm Gỡ"
            aria-label="Gỡ mã PIN"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </form>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200/80 bg-white/55 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/45">
        <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
          <span>Tự khóa khi rảnh:</span>
          <select
            aria-label="Thời gian tự khóa khi không thao tác"
            value={securityPrefs.autoLockMinutes}
            onChange={(e) =>
              updateSecurityPrefs({ autoLockMinutes: Number(e.target.value) as AutoLockMinutes })
            }
            className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value={0}>Tắt</option>
            <option value={2}>2 phút</option>
            <option value={5}>5 phút</option>
            <option value={15}>15 phút</option>
          </select>
        </label>

        <label className="inline-flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={securityPrefs.maskOnTabHide}
            onChange={(e) => updateSecurityPrefs({ maskOnTabHide: e.target.checked })}
            className="h-4 w-4 rounded border-stone-300"
          />
          <span>Tự ẩn số tiền khi chuyển tab / thu nhỏ app</span>
        </label>
      </div>

      {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">{error}</p>}
      {status && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">{status}</p>}
    </section>
  );
}
