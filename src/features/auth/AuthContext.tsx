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
import { appendSecurityAuditLog } from '../../lib/securityVault';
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
  mfaRequired: boolean;
  passwordRecoveryRequired: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  verifyMfaCode: (code: string) => Promise<string | null>;
  signUp: (email: string, password: string) => Promise<SignUpResult>;
  resetPassword: (email: string) => Promise<string | null>;
  updatePassword: (newPassword: string) => Promise<string | null>;
  cancelPasswordRecovery: () => void;
  signOut: (options?: { preserveOfflineQueue?: boolean }) => Promise<void>;
  signOutAllDevices: () => Promise<void>;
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
  const [mfaRequired, setMfaRequired] = useState<boolean>(false);
  const [passwordRecoveryRequired, setPasswordRecoveryRequired] = useState<boolean>(false);

  const checkNeedsMfa = async (): Promise<boolean> => {
    if (!supabase || !isNavigatorOnline()) return false;
    try {
      const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (error || !data) return false;
      return data.currentLevel === 'aal1' && data.nextLevel === 'aal2';
    } catch {
      return false;
    }
  };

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
      }
      setLoading(false);
    }, 3500);

    supabase.auth
      .getSession()
      .then(({ data }) => {
        window.clearTimeout(fallbackTimer);
        if (!active) return;
        const nextSession = data.session ?? null;
        if (nextSession?.user?.id) {
          void checkNeedsMfa().then((needsMfa) => {
            if (!active) return;
            setMfaRequired(needsMfa);
            if (!needsMfa) {
              saveOfflineUserSnapshot({
                id: nextSession.user.id,
                email: nextSession.user.email ?? '',
              });
              hydrateQueryCache(queryClient, nextSession.user.id);
            }
            setSession(nextSession);
            setOfflineUser(null);
            setLoading(false);
          });
          return;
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
        setMfaRequired(false);
        setPasswordRecoveryRequired(false);
        setLoading(false);
        return;
      }
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecoveryRequired(true);
      }
      if (nextSession?.user?.id) {
        window.setTimeout(() => {
          if (!active) return;
          void checkNeedsMfa().then((needsMfa) => {
            if (!active) return;
            setMfaRequired(needsMfa);
            if (!needsMfa) {
              saveOfflineUserSnapshot({
                id: nextSession.user.id,
                email: nextSession.user.email ?? '',
              });
              hydrateQueryCache(queryClient, nextSession.user.id);
            }
            setSession(nextSession);
            setOfflineUser(null);
            setLoading(false);
          });
        }, 0);
        return;
      } else if (isNavigatorOnline()) {
        setSession(null);
        setOfflineUser(null);
        setMfaRequired(false);
      }
      setLoading(false);
    });

    const handleBackOnline = () => {
      void supabase?.auth.getSession().then(({ data }) => {
        if (!active) return;
        const nextSession = data.session ?? null;
        if (nextSession?.user?.id) {
          void checkNeedsMfa().then((needsMfa) => {
            if (!active) return;
            setMfaRequired(needsMfa);
            if (!needsMfa) {
              saveOfflineUserSnapshot({
                id: nextSession.user.id,
                email: nextSession.user.email ?? '',
              });
            }
            setSession(nextSession);
            setOfflineUser(null);
          });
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
      return 'Ứng dụng chưa được kết nối tới máy chủ dữ liệu.';
    }
    if (!isNavigatorOnline()) {
      return 'Đang ngoại tuyến. Cần kết nối Internet để đăng nhập lần đầu.';
    }
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      return 'Vui lòng nhập đầy đủ email và mật khẩu.';
    }

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        const msg = error.message || '';
        if (/invalid api key|apikey/i.test(msg)) {
          return 'Kết nối máy chủ xác thực đang gặp sự cố cấu hình. Vui lòng thử lại sau hoặc liên hệ quản trị.';
        }
        if (/failed to fetch|networkerror|load failed|fetch/i.test(msg) || error.status === 0) {
          return 'Không kết nối được tới máy chủ. Kiểm tra lại mạng Internet của bạn.';
        }
        if (/email not confirmed/i.test(msg)) {
          return 'Email tài khoản chưa được xác nhận. Hãy mở hộp thư để kích hoạt trước khi đăng nhập.';
        }
        if (error.code === 'invalid_credentials' || /invalid login credentials/i.test(msg)) {
          return 'Sai email hoặc mật khẩu. Vui lòng kiểm tra lại.';
        }
        return 'Đăng nhập thất bại. Vui lòng kiểm tra lại email và mật khẩu.';
      }
      const needsMfa = await checkNeedsMfa();
      setMfaRequired(needsMfa);
      return null;
    } catch {
      return 'Không kết nối được tới máy chủ. Kiểm tra lại mạng Internet của bạn.';
    }
  };

  const verifyMfaCode = async (code: string): Promise<string | null> => {
    if (!supabase) return 'Ứng dụng chưa được kết nối tới máy chủ dữ liệu.';
    const cleanCode = code.replace(/\D/g, '').trim();
    if (cleanCode.length !== 6) {
      return 'Vui lòng nhập đủ 6 chữ số từ ứng dụng Authenticator.';
    }
    try {
      const { data: factorsData, error: listErr } = await supabase.auth.mfa.listFactors();
      if (listErr || !factorsData) {
        return 'Không kiểm tra được khóa xác thực 2 lớp.';
      }
      const totpFactor = factorsData.totp.find((f) => f.status === 'verified');
      if (!totpFactor) {
        setMfaRequired(false);
        return null;
      }
      const { data: challengeData, error: challengeErr } = await supabase.auth.mfa.challenge({
        factorId: totpFactor.id,
      });
      if (challengeErr || !challengeData) {
        return 'Không tạo được phiên xác minh 2FA. Vui lòng thử lại.';
      }
      const { error: verifyErr } = await supabase.auth.mfa.verify({
        factorId: totpFactor.id,
        challengeId: challengeData.id,
        code: cleanCode,
      });
      if (verifyErr) {
        return 'Mã 6 số không đúng hoặc đã hết hạn. Hãy nhập mã mới nhất.';
      }
      const { data: refreshed } = await supabase.auth.getSession();
      const nextSession = refreshed.session ?? null;
      setSession(nextSession);
      setMfaRequired(false);
      if (nextSession?.user?.id) {
        saveOfflineUserSnapshot({
          id: nextSession.user.id,
          email: nextSession.user.email ?? '',
        });
        hydrateQueryCache(queryClient, nextSession.user.id);
        appendSecurityAuditLog(nextSession.user.id, 'mfa_verified', 'Xác minh 2FA TOTP (AAL2) thành công.');
      }
      return null;
    } catch {
      return 'Không kết nối được tới máy chủ xác thực. Kiểm tra lại mạng Internet rồi thử lại.';
    }
  };

  const signUp = async (email: string, password: string): Promise<SignUpResult> => {
    if (!supabase) {
      return { error: 'Ứng dụng chưa được kết nối tới máy chủ dữ liệu.', needsEmailConfirmation: false };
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

    try {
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
            error: 'Hệ thống hiện đang tạm khóa tạo tài khoản mới.',
            needsEmailConfirmation: false,
          };
        }
        return {
          error: 'Không thể tạo tài khoản lúc này. Vui lòng kiểm tra lại email và mật khẩu.',
          needsEmailConfirmation: false,
        };
      }

      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return {
          error: 'Email này đã được đăng ký trước đó. Hãy chuyển sang mục Đăng nhập hoặc chọn Quên mật khẩu.',
          needsEmailConfirmation: false,
        };
      }

      return { error: null, needsEmailConfirmation: !data.session };
    } catch {
      return {
        error: 'Không kết nối được tới máy chủ. Kiểm tra lại mạng Internet rồi thử lại.',
        needsEmailConfirmation: false,
      };
    }
  };

  const resetPassword = async (email: string): Promise<string | null> => {
    if (!supabase) return 'Ứng dụng chưa được kết nối tới máy chủ dữ liệu.';
    if (!isNavigatorOnline()) return 'Cần kết nối Internet để gửi liên kết đặt lại mật khẩu.';
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return 'Vui lòng nhập địa chỉ email hợp lệ để nhận liên kết đặt lại mật khẩu.';
    }
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
      });
      if (error) {
        return 'Không gửi được email đặt lại mật khẩu lúc này. Vui lòng thử lại sau ít phút.';
      }
      return null;
    } catch {
      return 'Không kết nối được tới máy chủ. Kiểm tra lại mạng Internet của bạn.';
    }
  };

  const updatePassword = async (newPassword: string): Promise<string | null> => {
    if (!supabase) return 'Ứng dụng chưa được kết nối tới máy chủ dữ liệu.';
    if (!isNavigatorOnline()) return 'Cần kết nối Internet để cập nhật mật khẩu mới.';
    if (newPassword.length < 6) return 'Mật khẩu mới cần có tối thiểu 6 ký tự.';
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        return 'Không cập nhật được mật khẩu mới. Liên kết khôi phục có thể đã hết hạn, vui lòng yêu cầu lại.';
      }
      setPasswordRecoveryRequired(false);
      return null;
    } catch {
      return 'Không kết nối được tới máy chủ. Kiểm tra lại mạng Internet rồi thử lại.';
    }
  };

  const cancelPasswordRecovery = () => {
    setPasswordRecoveryRequired(false);
  };

  const signOut = async (options?: { preserveOfflineQueue?: boolean }): Promise<void> => {
    const userId = activeUser?.id;
    clearUserOfflineCache(userId);
    if (!options?.preserveOfflineQueue) {
      clearOfflineQueue(userId);
    }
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
    setMfaRequired(false);
    setPasswordRecoveryRequired(false);
  };

  const signOutAllDevices = async (): Promise<void> => {
    const userId = activeUser?.id;
    if (userId) {
      appendSecurityAuditLog(userId, 'global_signout', 'Kích hoạt đăng xuất khẩn cấp trên tất cả thiết bị.');
    }
    clearUserOfflineCache(userId);
    clearOfflineQueue(userId);
    clearOfflineUserSnapshot();
    queryClient.clear();
    setOfflineUser(null);
    setMfaRequired(false);
    setPasswordRecoveryRequired(false);
    if (!supabase) return;
    try {
      await supabase.auth.signOut({ scope: 'global' });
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
        mfaRequired,
        passwordRecoveryRequired,
        signIn,
        verifyMfaCode,
        signUp,
        resetPassword,
        updatePassword,
        cancelPasswordRecovery,
        signOut,
        signOutAllDevices,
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
