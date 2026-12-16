import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useOnlineStatus } from '../../components/OfflineStatusBar';
import { computeRemainingSeconds } from '../../lib/focus';
import { getLocalOfflineFocusSession, OFFLINE_QUEUE_EVENT } from '../../lib/offlineSync';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import { getActiveFocusSession, type FocusSessionWithTask } from './focusService';

interface FocusContextValue {
  activeSession: FocusSessionWithTask | null;
  isLoading: boolean;
}

const FocusContext = createContext<FocusContextValue | null>(null);

export function useFocusCountdown(session: FocusSessionWithTask | null): number {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!session) return;
    setNowMs(Date.now());
    const timerId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [session?.id, session?.started_at]);

  return session
    ? computeRemainingSeconds(session.started_at, session.planned_minutes, nowMs)
    : 0;
}

export function FocusProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const isOnline = useOnlineStatus();
  const queryClient = useQueryClient();
  const [localSession, setLocalSession] = useState<FocusSessionWithTask | null>(() =>
    user ? getLocalOfflineFocusSession(user.id) : null,
  );

  useEffect(() => {
    const syncLocal = () => setLocalSession(user ? getLocalOfflineFocusSession(user.id) : null);
    syncLocal();
    window.addEventListener(OFFLINE_QUEUE_EVENT, syncLocal);
    return () => window.removeEventListener(OFFLINE_QUEUE_EVENT, syncLocal);
  }, [user]);

  const query = useQuery({
    queryKey: ['focus', 'active', user?.id],
    queryFn: () => {
      if (!user) return Promise.resolve(null);
      return getActiveFocusSession(user.id);
    },
    enabled: Boolean(user && supabase),
  });

  // Single shared Realtime channel with unique per-mount suffix (StrictMode-safe; paused when offline)
  useEffect(() => {
    if (!supabase || !user || !isOnline) return;
    const client = supabase;
    const suffix =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : String(Date.now());

    const channel = client
      .channel(`realtime-discipline-${user.id}-${suffix}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'focus_sessions',
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ['focus'] });
          void queryClient.invalidateQueries({ queryKey: ['tasks'] });
        },
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'tasks',
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ['tasks'] });
        },
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [isOnline, queryClient, user]);

  const activeSession = query.data ?? localSession;

  return (
    <FocusContext.Provider
      value={{
        activeSession,
        isLoading: query.isLoading,
      }}
    >
      {children}
    </FocusContext.Provider>
  );
}

export function useRealtimeFocus(): FocusContextValue {
  const ctx = useContext(FocusContext);
  if (!ctx) {
    throw new Error('useRealtimeFocus must be used inside FocusProvider');
  }
  return ctx;
}
