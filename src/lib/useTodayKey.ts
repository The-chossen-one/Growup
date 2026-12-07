import { useEffect, useState } from 'react';
import { DEFAULT_TIMEZONE, formatLocalDateKey } from './timezone';

/**
 * Keeps the active YYYY-MM-DD key accurate across midnight rollovers
 * when the PWA stays open overnight on mobile or desktop.
 */
export function useTodayKey(timeZone: string = DEFAULT_TIMEZONE): string {
  const [todayKey, setTodayKey] = useState(() => formatLocalDateKey(new Date(), timeZone));

  useEffect(() => {
    const syncDate = () => {
      const next = formatLocalDateKey(new Date(), timeZone);
      setTodayKey((prev) => (prev === next ? prev : next));
    };

    syncDate();
    const intervalId = window.setInterval(syncDate, 60_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncDate();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [timeZone]);

  return todayKey;
}
