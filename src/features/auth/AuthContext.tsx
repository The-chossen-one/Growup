import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import {
  clearUserOfflineCache,
  hydrateQueryCache,
  subscribeQueryCachePersistence,
} from '../../lib/offlineCache';
import { clearOfflineQueue, isNavigatorOnline } from '../../lib/offlineSync';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  loading: boolean;
  configured: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        const nextSession = data.session ?? null;
        if (nextSession?.user?.id) {
          hydrateQueryCache(queryClient, nextSession.user.id);
        }
        setSession(nextSession);
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          setSession(null);
          setLoading(false);
        }
      });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      if (event === 'SIGNED_OUT') {
        setSession(null);
        setLoading(false);
        return;
      }
      if (nextSession?.user?.id) {
        hydrateQueryCache(queryClient, nextSession.user.id);
        setSession(nextSession);
      } else if (isNavigatorOnline()) {
        setSession(null);
      }
      setLoading(false);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [queryClient]);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return;
    hydrateQueryCache(queryClient, userId);
    return subscribeQueryCachePersistence(queryClient, userId);
  }, [queryClient, session?.user?.id]);

  const signIn = async (email: string, password: string): Promise<string | null> => {
    if (!supabase) {
      return 'Chưa cấu hình kết nối Supabase trong tệp .env.';
    }
    if (!isNavigatorOnline()) {
      return 'Đang ngoại tuyến. Cần kết nối Internet để đăng nhập lần đầu.';
    }
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      return 'Vui lòng nhập đầy đủ email và mật khẩu.';
    }

    const { error } = await supabase.auth.signInWithPassword({
      email: trimmedEmail,
      password,
    });

    if (error) {
      return 'Đăng nhập thất bại. Kiểm tra lại email, mật khẩu hoặc trạng thái tài khoản.';
    }
    return null;
  };

  const signOut = async (): Promise<void> => {
    const userId = session?.user?.id;
    clearUserOfflineCache(userId);
    clearOfflineQueue(userId);
    queryClient.clear();
    if (!supabase) {
      return;
    }
    try {
      if (!isNavigatorOnline()) {
        await supabase.auth.signOut({ scope: 'local' });
      } else {
        await supabase.auth.signOut();
      }
    } catch {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    }
    setSession(null);
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        loading,
        configured: isSupabaseConfigured,
        signIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
