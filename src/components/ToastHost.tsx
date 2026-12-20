import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastTone = 'success' | 'info' | 'error';

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

const TOAST_EVENT = 'novalife-toast-push';

export function triggerHaptic(durationMs = 10): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(durationMs);
    } catch {
      // Ignore browser haptic restrictions
    }
  }
}

export function pushToast(message: string, tone: ToastTone = 'success', haptic = false): void {
  if (haptic) triggerHaptic(10);
  if (typeof window === 'undefined') return;
  const clean = message.trim();
  if (!clean) return;
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: { message: clean, tone } }));
}

export function ToastHost() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    const onPush = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string; tone?: ToastTone }>).detail;
      if (!detail?.message) return;
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const tone: ToastTone = detail.tone ?? 'success';
      setToasts((prev) => [...prev.slice(-2), { id, message: detail.message!, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, tone === 'error' ? 6000 : 3400);
    };

    window.addEventListener(TOAST_EVENT, onPush);
    return () => window.removeEventListener(TOAST_EVENT, onPush);
  }, []);

  if (toasts.length === 0 || typeof document === 'undefined') return null;

  return createPortal(
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-3 bottom-24 z-[95] flex w-[min(360px,calc(100vw-24px))] flex-col gap-2 md:right-5 md:bottom-5"
    >
      {toasts.map((item) => (
        <div
          key={item.id}
          role={item.tone === 'error' ? 'alert' : 'status'}
          className="glass-panel toast-slide-in pointer-events-auto flex items-center justify-between gap-2.5 rounded-2xl bg-white px-3.5 py-2.5 text-xs shadow-md md:shadow-xl dark:bg-slate-900"
        >
          <div className="flex min-w-0 items-center gap-2">
            {item.tone === 'success' && (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
            )}
            {item.tone === 'error' && (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" aria-hidden="true" />
            )}
            {item.tone === 'info' && (
              <Info className="h-4 w-4 shrink-0" style={{ color: 'var(--accent-ring)' }} aria-hidden="true" />
            )}
            <span className="line-clamp-2 break-words font-medium text-slate-900 dark:text-slate-100">{item.message}</span>
          </div>
          <button
            type="button"
            aria-label="Đóng thông báo"
            onClick={() => setToasts((prev) => prev.filter((t) => t.id !== item.id))}
            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-stone-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}
