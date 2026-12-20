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
  verifyCurrentPin: (pin: string) => Promise<boolean>;
  setupPin: (pin: string) => Promise<void>;
  removePin: () => void;
  securityPrefs: PrivacySecurityPrefs;
  updateSecurityPrefs: (patch: Partial<PrivacySecurityPrefs>) => void;
}

const PIN_LOCK_STATE_PREFIX = 'novalife-pin-locked:';

function readPersistedLock(userId?: string): boolean {
  if (typeof window === 'undefined' || !userId) return false;
  try {
    return window.sessionStorage.getItem(`${PIN_LOCK_STATE_PREFIX}${userId}`) === '1';
  } catch {
    return false;
  }
}

function writePersistedLock(userId: string | undefined, locked: boolean): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const key = `${PIN_LOCK_STATE_PREFIX}${userId}`;
    if (locked) window.sessionStorage.setItem(key, '1');
    else window.sessionStorage.removeItem(key);
  } catch {
    // Ignore restricted storage errors
  }
}

const PrivacyContext = createContext<PrivacyContextValue | null>(null);

export function PrivacyProvider({ children }: { children: ReactNode }) {
  const { user, signOut } = useAuth();
  const [hideAmounts, setHideAmounts] = useState<boolean>(() => loadPrivacyMask());
  const [hasPin, setHasPin] = useState<boolean>(() => (user ? Boolean(loadPinRecord(user.id)) : false));
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    if (!user || !loadPinRecord(user.id)) return false;
    return readPersistedLock(user.id) || Date.now() < loadPinLockout(user.id).lockedUntilMs;
  });
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [securityPrefs, setSecurityPrefs] = useState<PrivacySecurityPrefs>(() =>
    user ? loadPrivacySecurityPrefs(user.id) : { autoLockMinutes: 5, maskOnTabHide: true },
  );

  const applyLockState = useCallback(
    (next: boolean) => {
      setIsLocked(next);
      writePersistedLock(user?.id, next);
    },
    [user?.id],
  );

  useEffect(() => {
    const pinExists = user ? Boolean(loadPinRecord(user.id)) : false;
    setHasPin(pinExists);
    setSecurityPrefs(
      user ? loadPrivacySecurityPrefs(user.id) : { autoLockMinutes: 5, maskOnTabHide: true },
    );
    const shouldLock =
      Boolean(user && pinExists) &&
      (readPersistedLock(user?.id) || Date.now() < loadPinLockout(user!.id).lockedUntilMs);
    setIsLocked(shouldLock);
    setPinInput('');
    setPinError(null);
    setVerifyingPin(false);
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
    applyLockState(true);
    setPinInput('');
    setPinError(null);
  }, [applyLockState, hasPin]);

  // Auto-lock after configured inactivity duration when PIN is set
  useEffect(() => {
    if (!hasPin || isLocked || securityPrefs.autoLockMinutes <= 0) return;
    const timeoutMs = securityPrefs.autoLockMinutes * 60_000;
    let timerId = window.setTimeout(() => applyLockState(true), timeoutMs);

    const resetTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => applyLockState(true), timeoutMs);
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
  }, [applyLockState, hasPin, isLocked, securityPrefs.autoLockMinutes]);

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

  const verifyCurrentPin = useCallback(
    async (pin: string): Promise<boolean> => {
      if (!user) return false;
      const rec = loadPinRecord(user.id);
      if (!rec) return true;
      return verifyPinRecord(pin, rec);
    },
    [user],
  );

  const setupPin = async (pin: string) => {
    if (!user) return;
    const rec = await createPinRecord(pin);
    savePinRecord(user.id, rec);
    clearPinLockout(user.id);
    appendSecurityAuditLog(user.id, 'pin_set', 'Đã bật/đổi mã PIN bảo vệ trên thiết bị này.');
    setHasPin(true);
  };

  const removePin = () => {
    if (!user) return;
    savePinRecord(user.id, null);
    clearPinLockout(user.id);
    appendSecurityAuditLog(user.id, 'pin_removed', 'Đã gỡ mã PIN khóa nhanh trên thiết bị này.');
    setHasPin(false);
    applyLockState(false);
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
    if (!user || verifyingPin) return;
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
      applyLockState(false);
      return;
    }
    setVerifyingPin(true);
    try {
      const ok = await verifyPinRecord(pinInput, rec);
      if (ok) {
        clearPinLockout(user.id);
        applyLockState(false);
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
        applyLockState(false);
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
    } finally {
      setVerifyingPin(false);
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
        verifyCurrentPin,
        setupPin,
        removePin,
        securityPrefs,
        updateSecurityPrefs,
      }}
    >
      <div aria-hidden={isLocked || undefined} className={isLocked ? 'pointer-events-none select-none' : undefined}>
        {children}
      </div>
      {isLocked && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Màn hình khóa PIN riêng tư"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-[#060911]/96 p-4 md:backdrop-blur-md"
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
                disabled={verifyingPin}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                placeholder="••••"
                className="num-tabular w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-center font-mono text-lg tracking-[0.4em] text-white outline-none focus:border-amber-400 disabled:opacity-50"
              />
              {pinError && <p role="alert" className="text-xs text-rose-400">{pinError}</p>}
              <button
                type="submit"
                disabled={verifyingPin || pinInput.length < 4}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-400 py-2.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>{verifyingPin ? 'Đang kiểm tra...' : 'Mở khóa'}</span>
              </button>
            </form>

            <button
              type="button"
              disabled={verifyingPin}
              onClick={() => {
                if (user) {
                  savePinRecord(user.id, null);
                  clearPinLockout(user.id);
                  appendSecurityAuditLog(user.id, 'pin_removed', 'Đã xóa mã PIN cục bộ qua thao tác Quên PIN & Đăng xuất.');
                }
                setHasPin(false);
                applyLockState(false);
                void signOut();
              }}
              className="mt-4 inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 disabled:opacity-50"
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
