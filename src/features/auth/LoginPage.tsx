import { useEffect, useState, type FormEvent } from 'react';
import { CalendarClock, Flame, Lock, ShieldCheck, Sparkles, UserPlus, Wallet } from 'lucide-react';
import { WallpaperBackdrop } from '../../components/WallpaperBackdrop';
import { DEFAULT_TIMEZONE } from '../../lib/timezone';
import { useAuth } from './AuthContext';

type AuthMode = 'login' | 'signup';

const INPUT_CLASS =
  'w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 caret-amber-600 outline-none transition focus:border-amber-500 focus:bg-white focus:ring-2 focus:ring-amber-500/20 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:caret-amber-300 dark:focus:border-amber-400 dark:focus:bg-slate-900 dark:focus:text-white dark:focus:ring-amber-400/20';

function formatLiveTime(now: Date): string {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: DEFAULT_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
}

export function LoginPage() {
  const { signIn, signUp, signOut, verifyMfaCode, mfaRequired, configured } = useAuth();
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [clockText, setClockText] = useState(() => formatLiveTime(new Date()));

  useEffect(() => {
    const id = window.setInterval(() => setClockText(formatLiveTime(new Date())), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setErrorMessage(null);
    setSuccessMessage(null);
    setConfirmPassword('');
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (mode === 'signup') {
      if (password.length < 6) {
        setErrorMessage('Mật khẩu cần có tối thiểu 6 ký tự.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage('Mật khẩu nhập lại không khớp.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const err = await signIn(email, password);
        if (err) setErrorMessage(err);
      } else {
        const res = await signUp(email, password);
        if (res.error) {
          setErrorMessage(res.error);
        } else if (res.needsEmailConfirmation) {
          setSuccessMessage(
            'Đã tạo tài khoản thành công. Vui lòng kiểm tra hộp thư email (kể cả Spam) để xác nhận rồi đăng nhập.',
          );
          setMode('login');
          setPassword('');
          setConfirmPassword('');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyMfa = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);
    try {
      const err = await verifyMfaCode(totpCode);
      if (err) {
        setErrorMessage(err);
        setTotpCode('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="bg-cockpit-grid relative flex min-h-screen items-center justify-center px-4 py-8">
      <WallpaperBackdrop />
      <div className="animate-fade-up relative z-10 grid w-full max-w-4xl grid-cols-1 overflow-hidden rounded-2xl border border-stone-200/90 bg-white/90 shadow-sm backdrop-blur-md lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900/90">
        {/* Left Brand & Momentum Showcase */}
        <section className="bg-hero-surface flex flex-col justify-between p-6 text-slate-900 sm:p-8 lg:col-span-6 dark:text-slate-100">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="theme-accent-pill inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-semibold">
                <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                <span>NOVALIFE • TRỢ LÝ CUỘC SỐNG AI</span>
              </div>
              <span className="num-tabular font-mono text-xs text-slate-600 dark:text-slate-300">{clockText} ICT</span>
            </div>

            <h1 className="mt-6 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              Làm chủ từng giờ.
              <span className="block text-amber-700 dark:text-amber-300">Nhìn rõ từng bước tăng trưởng.</span>
            </h1>

            <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Không gian điều hành cá nhân tách biệt hoàn toàn theo từng tài khoản — kết hợp lịch tự
              động, đồng hồ tập trung thời gian thực, quản lý chi tiêu và trợ lý Gemini Pro.
            </p>
          </div>

          <ul className="mt-8 space-y-3 text-xs">
            <li className="flex items-start gap-3 rounded-xl border border-stone-200/90 bg-white/75 p-3 dark:border-white/10 dark:bg-white/5">
              <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
              <div>
                <p className="font-medium text-slate-900 dark:text-white">Lịch tự động & Focus Realtime</p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Đồng bộ từng giây giữa điện thoại và desktop, đo thời gian làm thật.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3 rounded-xl border border-stone-200/90 bg-white/75 p-3 dark:border-white/10 dark:bg-white/5">
              <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
              <div>
                <p className="font-medium text-slate-900 dark:text-white">Chi tiêu thực dụng & Tăng trưởng tháng</p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Đối soát hoàn thành cuối ngày, theo dõi Streak và biến động tăng/giảm.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3 rounded-xl border border-stone-200/90 bg-white/75 p-3 dark:border-white/10 dark:bg-white/5">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-300" aria-hidden="true" />
              <div>
                <p className="font-medium text-slate-900 dark:text-white">Trợ lý Gemini Pro + Tra cứu Web</p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Lên lịch tập luyện, kế hoạch học tập có dẫn nguồn và đẩy 1 chạm vào Lịch.
                </p>
              </div>
            </li>
          </ul>
        </section>

        {/* Right Sign-in / Sign-up Panel */}
        <section className="flex flex-col justify-center p-6 sm:p-8 lg:col-span-6">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:bg-amber-400/15 dark:text-amber-300">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {mode === 'login' ? 'Đăng nhập phiên làm việc' : 'Tạo tài khoản cá nhân mới'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Dữ liệu tách biệt riêng tư • Supabase RLS
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Chế độ xác thực"
            className="mb-5 grid grid-cols-2 rounded-xl border border-stone-200 bg-stone-100/80 p-1 dark:border-slate-800 dark:bg-slate-950"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => switchMode('login')}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-amber-300'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => switchMode('signup')}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                mode === 'signup'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-amber-300'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Tạo tài khoản
            </button>
          </div>

          {!configured && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
            >
              <p className="font-semibold">Chưa cấu hình tệp .env cục bộ</p>
              <p className="mt-1">
                Sao chép <code>.env.example</code> thành <code>.env</code> và điền{' '}
                <code>VITE_SUPABASE_ANON_KEY</code> để kích hoạt đăng nhập.
              </p>
            </div>
          )}

          {mfaRequired ? (
            <form onSubmit={handleVerifyMfa} className="space-y-4">
              <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-3.5 text-xs text-emerald-800 dark:text-emerald-200">
                <p className="font-semibold">Xác thực 2 lớp (2FA Authenticator)</p>
                <p className="mt-1">
                  Tài khoản đang bật bảo vệ AAL2. Mở Google Authenticator / Authy và nhập mã 6 chữ số để hoàn tất đăng nhập.
                </p>
              </div>
              <div>
                <label htmlFor="mfa-totp-code" className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Mã xác thực 6 chữ số
                </label>
                <input
                  id="mfa-totp-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  autoFocus
                  disabled={submitting}
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="000000"
                  className={`${INPUT_CLASS} num-tabular text-center font-mono text-lg tracking-[0.45em]`}
                />
              </div>
              {errorMessage && (
                <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
                  {errorMessage}
                </p>
              )}
              <button
                type="submit"
                disabled={submitting || totpCode.length !== 6}
                className="theme-accent-btn flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>{submitting ? 'Đang xác minh...' : 'Xác minh & Đăng nhập'}</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setTotpCode('');
                  setErrorMessage(null);
                  void signOut();
                }}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Hủy và đăng xuất
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Email tài khoản
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                disabled={!configured || submitting}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label htmlFor="login-password" className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {mode === 'signup' ? 'Mật khẩu (tối thiểu 6 ký tự)' : 'Mật khẩu'}
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                required
                minLength={mode === 'signup' ? 6 : undefined}
                disabled={!configured || submitting}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'Tạo mật khẩu từ 6 ký tự trở lên' : 'Nhập mật khẩu'}
                className={INPUT_CLASS}
              />
            </div>

            {mode === 'signup' && (
              <div>
                <label htmlFor="signup-confirm" className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nhập lại mật khẩu
                </label>
                <input
                  id="signup-confirm"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={6}
                  disabled={!configured || submitting}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu để xác nhận"
                  className={INPUT_CLASS}
                />
              </div>
            )}

            {errorMessage && (
              <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
                {errorMessage}
              </p>
            )}
            {successMessage && (
              <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
                {successMessage}
              </p>
            )}

            <button
              type="submit"
              disabled={!configured || submitting}
              className="theme-accent-btn flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50"
            >
              {mode === 'login' ? (
                <Lock className="h-4 w-4" aria-hidden="true" />
              ) : (
                <UserPlus className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {submitting
                  ? 'Đang xử lý...'
                  : mode === 'login'
                    ? 'Vào trung tâm điều hành'
                    : 'Tạo tài khoản mới'}
              </span>
            </button>
          </form>
          )}

          <p className="mt-5 text-center text-[11px] text-slate-500 dark:text-slate-400">
            Mỗi tài khoản sở hữu không gian dữ liệu và bộ nhớ Offline riêng biệt 100%.
          </p>
        </section>
      </div>
    </main>
  );
}
