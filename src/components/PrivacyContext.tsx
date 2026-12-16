import { createContext, useCallback, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Lock, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../features/auth/AuthContext';
import {
  clearPinLockout,
  createPinRecord,
  evaluatePinFailure,
  loadPinLockout,
  loadPinRecord,
  loadPrivacyMask,
  loadPrivacySecurityPrefs,
  savePinLockout,
  savePinRecord,
  savePrivacyMask,
  savePrivacySecurityPrefs,
  verifyPinRecord,
  type PrivacySecurityPrefs,
} from '../lib/privacyLock';
import { appendSecurityAuditLog } from '../lib/securityVault';

interface PrivacyContextValue {
  hideAmounts: boolean;
  toggleHideAmounts: () => void;
  hasPin: boolean;
  isLocked: boolean;
  lockNow: () => void;
  setupPin: (pin: string) => Promise<void>;
  removePin: () => void;
  securityPrefs: PrivacySecurityPrefs;
  updateSecurityPrefs: (patch: Partial<PrivacySecurityPrefs>) => void;
}

const PrivacyContext = createContext<PrivacyContextValue | null>(null);

export function PrivacyProvider({ children }: { children: ReactNode }) {
  const { user, signOut } = useAuth();
  const [hideAmounts, setHideAmounts] = useState<boolean>(() => loadPrivacyMask());
  const [hasPin, setHasPin] = useState<boolean>(() => (user ? Boolean(loadPinRecord(user.id)) : false));
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [securityPrefs, setSecurityPrefs] = useState<PrivacySecurityPrefs>(() =>
    user ? loadPrivacySecurityPrefs(user.id) : { autoLockMinutes: 5, maskOnTabHide: true },
  );

  useEffect(() => {
    setHasPin(user ? Boolean(loadPinRecord(user.id)) : false);
    setSecurityPrefs(
      user ? loadPrivacySecurityPrefs(user.id) : { autoLockMinutes: 5, maskOnTabHide: true },
    );
    setIsLocked(false);
    setPinInput('');
    setPinError(null);
  }, [user?.id]);

  const toggleHideAmounts = useCallback(() => {
    setHideAmounts((prev) => {
      const next = !prev;
      savePrivacyMask(next);
      return next;
    });
  }, []);

  const lockNow = useCallback(() => {
    if (!hasPin) return;
    setIsLocked(true);
    setPinInput('');
    setPinError(null);
  }, [hasPin]);

  // Auto-lock after configured inactivity duration when PIN is set
  useEffect(() => {
    if (!hasPin || isLocked || securityPrefs.autoLockMinutes <= 0) return;
    const timeoutMs = securityPrefs.autoLockMinutes * 60_000;
    let timerId = window.setTimeout(() => setIsLocked(true), timeoutMs);

    const resetTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => setIsLocked(true), timeoutMs);
    };

    window.addEventListener('pointerdown', resetTimer, { passive: true });
    window.addEventListener('keydown', resetTimer, { passive: true });
    window.addEventListener('scroll', resetTimer, { passive: true });
    return () => {
      window.clearTimeout(timerId);
      window.removeEventListener('pointerdown', resetTimer);
      window.removeEventListener('keydown', resetTimer);
      window.removeEventListener('scroll', resetTimer);
    };
  }, [hasPin, isLocked, securityPrefs.autoLockMinutes]);

  // Auto-mask financial figures when user switches tabs or backgrounds the app
  useEffect(() => {
    if (!securityPrefs.maskOnTabHide) return;
    const onVisChange = () => {
      if (document.hidden) {
        setHideAmounts((prev) => {
          if (prev) return prev;
          savePrivacyMask(true);
          return true;
        });
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, [securityPrefs.maskOnTabHide]);

  const setupPin = async (pin: string) => {
    if (!user) return;
    const rec = await createPinRecord(pin);
    savePinRecord(user.id, rec);
    clearPinLockout(user.id);
    appendSecurityAuditLog(user.id, 'pin_set', 'Đã bật/đổi mã PIN chuẩn PBKDF2-SHA256 (150.000 vòng).');
    setHasPin(true);
  };

  const removePin = () => {
    if (!user) return;
    savePinRecord(user.id, null);
    clearPinLockout(user.id);
    appendSecurityAuditLog(user.id, 'pin_removed', 'Đã gỡ mã PIN khóa nhanh trên thiết bị này.');
    setHasPin(false);
    setIsLocked(false);
  };

  const updateSecurityPrefs = (patch: Partial<PrivacySecurityPrefs>) => {
    if (!user) return;
    setSecurityPrefs((prev) => {
      const next = { ...prev, ...patch };
      savePrivacySecurityPrefs(user.id, next);
      return next;
    });
  };

  const handleUnlock = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user) return;
    const now = Date.now();
    const lockout = loadPinLockout(user.id);
    if (now < lockout.lockedUntilMs) {
      const secs = Math.ceil((lockout.lockedUntilMs - now) / 1000);
      const mins = Math.floor(secs / 60);
      const rem = secs % 60;
      setPinError(
        mins > 0
          ? `Đang tạm khóa chống dò mã. Thử lại sau ${mins} phút ${rem} giây.`
          : `Đang tạm khóa chống dò mã. Thử lại sau ${secs} giây.`,
      );
      return;
    }
    const rec = loadPinRecord(user.id);
    if (!rec) {
      setIsLocked(false);
      return;
    }
    const ok = await verifyPinRecord(pinInput, rec);
    if (ok) {
      clearPinLockout(user.id);
      setIsLocked(false);
      setPinInput('');
      setPinError(null);
      return;
    }

    const outcome = evaluatePinFailure(lockout.failedAttempts + 1, now);
    setPinInput('');
    if (outcome.shouldWipe) {
      appendSecurityAuditLog(
        user.id,
        'pin_emergency_wipe',
        'Sai PIN 10 lần liên tiếp — kích hoạt đăng xuất và xóa sạch bộ nhớ đệm thiết bị.',
      );
      clearPinLockout(user.id);
      setIsLocked(false);
      await signOut();
      return;
    }

    savePinLockout(user.id, {
      failedAttempts: outcome.failedAttempts,
      lockedUntilMs: outcome.lockedUntilMs,
    });

    if (outcome.lockDurationMs > 0) {
      const mins = Math.round(outcome.lockDurationMs / 60_000);
      appendSecurityAuditLog(
        user.id,
        'pin_lockout',
        `Sai PIN ${outcome.failedAttempts}/10 lần — tạm khóa ${mins} phút.`,
      );
      setPinError(
        `Sai mã PIN ${outcome.failedAttempts}/10 lần. Tạm khóa ${mins} phút (sai 10 lần sẽ tự đăng xuất & xóa cache).`,
      );
    } else {
      setPinError(`Mã PIN không chính xác (${outcome.failedAttempts}/10).`);
    }
  };

  return (
    <PrivacyContext.Provider
      value={{
        hideAmounts,
        toggleHideAmounts,
        hasPin,
        isLocked,
        lockNow,
        setupPin,
        removePin,
        securityPrefs,
        updateSecurityPrefs,
      }}
    >
      {children}
      {isLocked && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Màn hình khóa PIN riêng tư"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#060911]/96 p-4 backdrop-blur-md"
        >
          <div className="w-full max-w-xs rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center text-slate-100 shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-300">
              <Lock className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-base font-semibold">Đã khóa riêng tư</h2>
            <p className="mt-1 text-xs text-slate-400">Nhập mã PIN 4–6 chữ số để tiếp tục.</p>

            <form onSubmit={handleUnlock} className="mt-5 space-y-3">
              <input
                aria-label="Nhập mã PIN mở khóa"
                type="password"
                inputMode="numeric"
                maxLength={6}
                autoFocus
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                placeholder="••••"
                className="num-tabular w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-center font-mono text-lg tracking-[0.4em] text-white outline-none focus:border-amber-400"
              />
              {pinError && <p role="alert" className="text-xs text-rose-400">{pinError}</p>}
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-400 py-2.5 text-xs font-semibold text-slate-950 hover:bg-amber-300"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>Mở khóa</span>
              </button>
            </form>

            <button
              type="button"
              onClick={() => void signOut()}
              className="mt-4 inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200"
            >
              <LogOut className="h-3 w-3" aria-hidden="true" />
              <span>Quên PIN? Đăng xuất tài khoản</span>
            </button>
          </div>
        </div>
      )}
    </PrivacyContext.Provider>
  );
}

export function usePrivacy(): PrivacyContextValue {
  const ctx = useContext(PrivacyContext);
  if (!ctx) throw new Error('usePrivacy must be used inside PrivacyProvider');
  return ctx;
}
