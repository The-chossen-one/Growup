import { useEffect, useState, type FormEvent } from 'react';
import { CalendarClock, Flame, Lock, ShieldCheck, Sparkles, Wallet } from 'lucide-react';
import { DEFAULT_TIMEZONE } from '../../lib/timezone';
import { useAuth } from './AuthContext';

function formatLiveTime(now: Date): string {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: DEFAULT_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
}

export function LoginPage() {
  const { signIn, configured } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [clockText, setClockText] = useState(() => formatLiveTime(new Date()));

  useEffect(() => {
    const id = window.setInterval(() => setClockText(formatLiveTime(new Date())), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);
    try {
      const err = await signIn(email, password);
      if (err) {
        setErrorMessage(err);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="bg-cockpit-grid flex min-h-screen items-center justify-center bg-[#F6F5F0] px-4 py-8 dark:bg-[#090D16]">
      <div className="animate-fade-up grid w-full max-w-4xl grid-cols-1 overflow-hidden rounded-2xl border border-stone-200/90 bg-white shadow-sm lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
        {/* Left Brand & Momentum Showcase */}
        <section className="bg-hero-surface flex flex-col justify-between p-6 text-slate-900 sm:p-8 lg:col-span-6 dark:text-slate-100">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/80 bg-white/80 px-3 py-1 text-[11px] font-semibold text-amber-800 dark:border-white/15 dark:bg-white/5 dark:text-amber-300">
                <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                <span>KY CHU OS • CÁ NHÂN HÓA</span>
              </div>
              <span className="num-tabular font-mono text-xs text-slate-600 dark:text-slate-300">{clockText} ICT</span>
            </div>

            <h1 className="mt-6 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              Làm chủ từng giờ.
              <span className="block text-amber-700 dark:text-amber-300">Nhìn rõ từng bước tăng trưởng.</span>
            </h1>

            <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Không gian điều hành riêng cho 1 tài khoản duy nhất — kết hợp lịch tự động, đồng hồ
              tập trung thời gian thực, quản lý chi tiêu và trợ lý Gemini Pro.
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

        {/* Right Sign-in Panel */}
        <section className="flex flex-col justify-center p-6 sm:p-8 lg:col-span-6">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:bg-amber-400/15 dark:text-amber-300">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Đăng nhập phiên làm việc
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Xác thực riêng tư • Supabase RLS
              </p>
            </div>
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

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Email tài khoản cá nhân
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
                className="w-full rounded-xl border border-stone-300 bg-stone-50/70 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-amber-500 focus:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-amber-400"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Mật khẩu
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                disabled={!configured || submitting}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Nhập mật khẩu"
                className="w-full rounded-xl border border-stone-300 bg-stone-50/70 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-amber-500 focus:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-amber-400"
              />
            </div>

            {errorMessage && (
              <p
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
              >
                {errorMessage}
              </p>
            )}

            <button
              type="submit"
              disabled={!configured || submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950 dark:hover:bg-amber-300"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? 'Đang xác thực...' : 'Vào trung tâm điều hành'}</span>
            </button>
          </form>

          <p className="mt-6 text-center text-[11px] text-slate-500 dark:text-slate-400">
            Chế độ 1 tài khoản duy nhất. Không hỗ trợ đăng ký công khai.
          </p>
        </section>
      </div>
    </main>
  );
}
