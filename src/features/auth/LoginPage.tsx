import { useEffect, useState, type FormEvent } from 'react';
import { CalendarClock, Eye, EyeOff, KeyRound, Lock, ShieldCheck, Sparkles, UserPlus, Wallet } from 'lucide-react';
import { WallpaperBackdrop } from '../../components/WallpaperBackdrop';
import { DEFAULT_TIMEZONE } from '../../lib/timezone';
import { useAuth } from './AuthContext';

type AuthMode = 'login' | 'signup' | 'reset';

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
  const {
    signIn,
    signUp,
    resetPassword,
    updatePassword,
    cancelPasswordRecovery,
    signOut,
    verifyMfaCode,
    mfaRequired,
    passwordRecoveryRequired,
    configured,
  } = useAuth();
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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
      if (mode === 'reset') {
        const err = await resetPassword(email);
        if (err) {
          setErrorMessage(err);
        } else {
          setSuccessMessage('Đã gửi liên kết đặt lại mật khẩu vào hộp thư email của bạn (kiểm tra cả mục Spam).');
          setMode('login');
        }
      } else if (mode === 'login') {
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
    } catch {
      setErrorMessage('Đã xảy ra sự cố kết nối. Vui lòng thử lại.');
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
    } catch {
      setErrorMessage('Không xác minh được mã 2FA do lỗi mạng. Vui lòng thử lại.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdatePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    if (password.length < 6) {
      setErrorMessage('Mật khẩu mới cần có tối thiểu 6 ký tự.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Mật khẩu nhập lại không khớp.');
      return;
    }
    setSubmitting(true);
    try {
      const err = await updatePassword(password);
      if (err) {
        setErrorMessage(err);
      } else {
        setPassword('');
        setConfirmPassword('');
      }
    } catch {
      setErrorMessage('Không thể cập nhật mật khẩu lúc này. Vui lòng thử lại.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="bg-cockpit-grid relative flex min-h-screen items-center justify-center px-4 py-8">
      <WallpaperBackdrop />
      <div className="animate-fade-up relative z-10 grid w-full max-w-4xl grid-cols-1 overflow-hidden rounded-2xl border border-stone-200/90 bg-white/90 shadow-sm backdrop-blur-md lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900/90">
        {/* Left Brand & Momentum Showcase (placed below login form on mobile for faster sign-in) */}
        <section className="bg-hero-surface order-last flex flex-col justify-between p-6 text-slate-900 sm:p-8 lg:order-first lg:col-span-6 dark:text-slate-100">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="theme-accent-pill inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-semibold">
                <img src="/icon.svg" alt="NovaLife" className="h-5 w-5 shrink-0 rounded-md" />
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
        <section className="order-first flex flex-col justify-center p-6 sm:p-8 lg:order-last lg:col-span-6">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:bg-amber-400/15 dark:text-amber-300">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {mfaRequired
                  ? 'Xác thực 2 lớp (2FA)'
                  : passwordRecoveryRequired
                    ? 'Đặt mật khẩu mới'
                    : mode === 'reset'
                      ? 'Khôi phục mật khẩu'
                      : mode === 'login'
                        ? 'Đăng nhập phiên làm việc'
                        : 'Tạo tài khoản cá nhân mới'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Dữ liệu cá nhân tách biệt &amp; bảo vệ riêng tư
              </p>
            </div>
          </div>

          {!mfaRequired && !passwordRecoveryRequired && (
            <div
              role="tablist"
              aria-label="Chế độ xác thực"
              className="mb-5 grid grid-cols-2 rounded-xl border border-stone-200 bg-stone-100/80 p-1 dark:border-slate-800 dark:bg-slate-950"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login' || mode === 'reset'}
                onClick={() => switchMode('login')}
                className={`rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                  mode === 'login' || mode === 'reset'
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
                className={`rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                  mode === 'signup'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-amber-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Tạo tài khoản
              </button>
            </div>
          )}

          {!configured && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
            >
              <p className="font-semibold">Chưa sẵn sàng kết nối máy chủ</p>
              <p className="mt-1">
                Ứng dụng chưa được cấu hình máy chủ dữ liệu. Vui lòng liên hệ quản trị hoặc kiểm tra thiết lập kết nối.
              </p>
            </div>
          )}

          {mfaRequired ? (
            <form onSubmit={handleVerifyMfa} className="space-y-4">
              <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-3.5 text-xs text-emerald-800 dark:text-emerald-200">
                <p className="font-semibold">Xác thực 2 lớp (Authenticator)</p>
                <p className="mt-1">
                  Tài khoản đang bật bảo vệ 2 lớp. Mở Google Authenticator / Authy và nhập mã 6 chữ số để hoàn tất đăng nhập.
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
          ) : passwordRecoveryRequired ? (
            <form onSubmit={handleUpdatePassword} className="space-y-4">
              <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3.5 text-xs text-amber-900 dark:text-amber-200">
                <p className="font-semibold">Đặt mật khẩu mới cho tài khoản</p>
                <p className="mt-1">
                  Bạn vừa mở liên kết khôi phục từ email. Hãy nhập mật khẩu mới (tối thiểu 6 ký tự) để hoàn tất.
                </p>
              </div>
              <div>
                <label htmlFor="recovery-new-password" className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Mật khẩu mới
                </label>
                <div className="relative">
                  <input
                    id="recovery-new-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={6}
                    autoFocus
                    disabled={submitting}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Tối thiểu 6 ký tự"
                    className={`${INPUT_CLASS} pr-10`}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="recovery-confirm-password" className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nhập lại mật khẩu mới
                </label>
                <input
                  id="recovery-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  disabled={submitting}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu mới"
                  className={INPUT_CLASS}
                />
              </div>
              {errorMessage && (
                <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
                  {errorMessage}
                </p>
              )}
              <button
                type="submit"
                disabled={submitting || password.length < 6}
                className="theme-accent-btn flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50"
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                <span>{submitting ? 'Đang cập nhật...' : 'Lưu mật khẩu mới'}</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setPassword('');
                  setConfirmPassword('');
                  setErrorMessage(null);
                  cancelPasswordRecovery();
                }}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Bỏ qua, vào ứng dụng ngay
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

            {mode !== 'reset' && (
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor="login-password" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {mode === 'signup' ? 'Mật khẩu (tối thiểu 6 ký tự)' : 'Mật khẩu'}
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="text-[11px] font-medium text-amber-700 hover:underline dark:text-amber-300"
                    >
                      Quên mật khẩu?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    required
                    minLength={mode === 'signup' ? 6 : undefined}
                    disabled={!configured || submitting}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'Tạo mật khẩu từ 6 ký tự trở lên' : 'Nhập mật khẩu'}
                    className={`${INPUT_CLASS} pr-10`}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'signup' && (
              <div>
                <label htmlFor="signup-confirm" className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nhập lại mật khẩu
                </label>
                <input
                  id="signup-confirm"
                  type={showPassword ? 'text' : 'password'}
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
              className="theme-accent-btn flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50"
            >
              {mode === 'reset' ? (
                <KeyRound className="h-4 w-4" aria-hidden="true" />
              ) : mode === 'login' ? (
                <Lock className="h-4 w-4" aria-hidden="true" />
              ) : (
                <UserPlus className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {submitting
                  ? 'Đang xử lý...'
                  : mode === 'reset'
                    ? 'Gửi liên kết đặt lại mật khẩu'
                    : mode === 'login'
                      ? 'Vào trung tâm điều hành'
                      : 'Tạo tài khoản mới'}
              </span>
            </button>
            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Quay lại đăng nhập
              </button>
            )}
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
