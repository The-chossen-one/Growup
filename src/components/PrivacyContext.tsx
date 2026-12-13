import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Lock, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../features/auth/AuthContext';
import {
  createPinRecord,
  loadPinRecord,
  loadPrivacyMask,
  savePinRecord,
  savePrivacyMask,
  verifyPinRecord,
} from '../lib/privacyLock';

interface PrivacyContextValue {
  hideAmounts: boolean;
  toggleHideAmounts: () => void;
  hasPin: boolean;
  isLocked: boolean;
  lockNow: () => void;
  setupPin: (pin: string) => Promise<void>;
  removePin: () => void;
}

const PrivacyContext = createContext<PrivacyContextValue | null>(null);

export function PrivacyProvider({ children }: { children: ReactNode }) {
  const { user, signOut } = useAuth();
  const [hideAmounts, setHideAmounts] = useState<boolean>(() => loadPrivacyMask());
  const [hasPin, setHasPin] = useState<boolean>(() => (user ? Boolean(loadPinRecord(user.id)) : false));
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [failCount, setFailCount] = useState(0);
  const [cooldownUntil, setCooldownUntil] = useState(0);

  useEffect(() => {
    setHasPin(user ? Boolean(loadPinRecord(user.id)) : false);
    setIsLocked(false);
    setPinInput('');
    setPinError(null);
  }, [user?.id]);

  const toggleHideAmounts = () => {
    setHideAmounts((prev) => {
      const next = !prev;
      savePrivacyMask(next);
      return next;
    });
  };

  const lockNow = () => {
    if (!hasPin) return;
    setIsLocked(true);
    setPinInput('');
    setPinError(null);
  };

  const setupPin = async (pin: string) => {
    if (!user) return;
    const rec = await createPinRecord(pin);
    savePinRecord(user.id, rec);
    setHasPin(true);
  };

  const removePin = () => {
    if (!user) return;
    savePinRecord(user.id, null);
    setHasPin(false);
    setIsLocked(false);
  };

  const handleUnlock = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user) return;
    const now = Date.now();
    if (now < cooldownUntil) {
      const secs = Math.ceil((cooldownUntil - now) / 1000);
      setPinError(`Nhập sai quá nhiều lần. Vui lòng thử lại sau ${secs} giây.`);
      return;
    }
    const rec = loadPinRecord(user.id);
    if (!rec) {
      setIsLocked(false);
      return;
    }
    const ok = await verifyPinRecord(pinInput, rec);
    if (ok) {
      setIsLocked(false);
      setPinInput('');
      setPinError(null);
      setFailCount(0);
    } else {
      const nextFails = failCount + 1;
      setFailCount(nextFails);
      if (nextFails >= 5) {
        setCooldownUntil(Date.now() + 30_000);
        setFailCount(0);
        setPinError('Sai mã PIN 5 lần. Tạm khóa 30 giây.');
      } else {
        setPinError(`Mã PIN không chính xác (${nextFails}/5).`);
      }
      setPinInput('');
    }
  };

  return (
    <PrivacyContext.Provider
      value={{ hideAmounts, toggleHideAmounts, hasPin, isLocked, lockNow, setupPin, removePin }}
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
