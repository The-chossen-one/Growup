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
  clearOfflineUserSnapshot,
  clearUserOfflineCache,
  hydrateQueryCache,
  loadOfflineUserSnapshot,
  saveOfflineUserSnapshot,
  subscribeQueryCachePersistence,
} from '../../lib/offlineCache';
import { clearOfflineQueue, isNavigatorOnline } from '../../lib/offlineSync';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

function buildOfflineStubUser(id: string, email: string): User {
  return {
    id,
    email,
    app_metadata: {},
    user_metadata: {},
    aud: 'authenticated',
    created_at: '',
  } as User;
}

export interface SignUpResult {
  error: string | null;
  needsEmailConfirmation: boolean;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  loading: boolean;
  configured: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (email: string, password: string) => Promise<SignUpResult>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  // Instant-boot: hydrate returning user snapshot immediately (both online & offline)
  // so mobile/PWA renders the cached dashboard on Frame 1 while getSession() revalidates silently.
  const [offlineUser, setOfflineUser] = useState<User | null>(() => {
    const snap = loadOfflineUserSnapshot();
    if (!snap) return null;
    return buildOfflineStubUser(snap.id, snap.email);
  });
  const [loading, setLoading] = useState<boolean>(() => {
    if (!isSupabaseConfigured) return false;
    if (loadOfflineUserSnapshot()) return false;
    return true;
  });

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;
    const fallbackTimer = window.setTimeout(() => {
      if (!active) return;
      const snap = loadOfflineUserSnapshot();
      if (!isNavigatorOnline() && snap) {
        hydrateQueryCache(queryClient, snap.id);
        setOfflineUser((prev) => prev ?? buildOfflineStubUser(snap.id, snap.email));
        setLoading(false);
      }
    }, 2500);

    supabase.auth
      .getSession()
      .then(({ data }) => {
        window.clearTimeout(fallbackTimer);
        if (!active) return;
        const nextSession = data.session ?? null;
        if (nextSession?.user?.id) {
          saveOfflineUserSnapshot({
            id: nextSession.user.id,
            email: nextSession.user.email ?? '',
          });
          hydrateQueryCache(queryClient, nextSession.user.id);
          setSession(nextSession);
          setOfflineUser(null);
        } else if (!isNavigatorOnline()) {
          const snap = loadOfflineUserSnapshot();
          if (snap) {
            hydrateQueryCache(queryClient, snap.id);
            setOfflineUser(buildOfflineStubUser(snap.id, snap.email));
          }
          setSession(null);
        } else {
          clearOfflineUserSnapshot();
          setSession(null);
          setOfflineUser(null);
        }
        setLoading(false);
      })
      .catch(() => {
        window.clearTimeout(fallbackTimer);
        if (!active) return;
        const snap = loadOfflineUserSnapshot();
        if (snap && !isNavigatorOnline()) {
          hydrateQueryCache(queryClient, snap.id);
          setOfflineUser(buildOfflineStubUser(snap.id, snap.email));
        }
        setSession(null);
        setLoading(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      if (event === 'SIGNED_OUT') {
        clearOfflineUserSnapshot();
        setSession(null);
        setOfflineUser(null);
        setLoading(false);
        return;
      }
      if (nextSession?.user?.id) {
        saveOfflineUserSnapshot({
          id: nextSession.user.id,
          email: nextSession.user.email ?? '',
        });
        hydrateQueryCache(queryClient, nextSession.user.id);
        setSession(nextSession);
        setOfflineUser(null);
      } else if (isNavigatorOnline()) {
        setSession(null);
        setOfflineUser(null);
      }
      setLoading(false);
    });

    const handleBackOnline = () => {
      void supabase?.auth.getSession().then(({ data }) => {
        if (!active) return;
        if (data.session?.user?.id) {
          saveOfflineUserSnapshot({
            id: data.session.user.id,
            email: data.session.user.email ?? '',
          });
          setSession(data.session);
          setOfflineUser(null);
        }
      });
    };

    window.addEventListener('online', handleBackOnline);

    return () => {
      active = false;
      window.clearTimeout(fallbackTimer);
      window.removeEventListener('online', handleBackOnline);
      listener.subscription.unsubscribe();
    };
  }, [queryClient]);

  const activeUser = session?.user ?? offlineUser;

  useEffect(() => {
    const userId = activeUser?.id;
    if (!userId) return;
    hydrateQueryCache(queryClient, userId);
    return subscribeQueryCachePersistence(queryClient, userId);
  }, [queryClient, activeUser?.id]);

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

  const signUp = async (email: string, password: string): Promise<SignUpResult> => {
    if (!supabase) {
      return { error: 'Chưa cấu hình kết nối Supabase trong tệp .env.', needsEmailConfirmation: false };
    }
    if (!isNavigatorOnline()) {
      return { error: 'Đang ngoại tuyến. Cần kết nối Internet để tạo tài khoản mới.', needsEmailConfirmation: false };
    }
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return { error: 'Vui lòng nhập địa chỉ email hợp lệ.', needsEmailConfirmation: false };
    }
    if (password.length < 6) {
      return { error: 'Mật khẩu cần có tối thiểu 6 ký tự.', needsEmailConfirmation: false };
    }

    const { data, error } = await supabase.auth.signUp({
      email: trimmedEmail,
      password,
    });

    if (error) {
      const msg = error.message || '';
      if (/already registered|already exists/i.test(msg)) {
        return { error: 'Email này đã được đăng ký. Hãy chuyển sang mục Đăng nhập.', needsEmailConfirmation: false };
      }
      if (/signups not allowed|signup.*disabled/i.test(msg)) {
        return {
          error: 'Supabase đang tắt tự đăng ký. Hãy bật "Allow new users to sign up" trong Supabase Authentication.',
          needsEmailConfirmation: false,
        };
      }
      return {
        error: 'Không thể tạo tài khoản lúc này. Kiểm tra lại email, mật khẩu hoặc cấu hình Supabase Auth.',
        needsEmailConfirmation: false,
      };
    }

    return { error: null, needsEmailConfirmation: !data.session };
  };

  const signOut = async (): Promise<void> => {
    const userId = activeUser?.id;
    clearUserOfflineCache(userId);
    clearOfflineQueue(userId);
    clearOfflineUserSnapshot();
    queryClient.clear();
    setOfflineUser(null);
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
        user: activeUser,
        loading,
        configured: isSupabaseConfigured,
        signIn,
        signUp,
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
