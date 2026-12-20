import { useState } from 'react';
import { Briefcase, GraduationCap, Laptop, Rocket, X } from 'lucide-react';
import { pushToast } from '../../components/ToastHost';
import type { WalletType } from '../../lib/domainTypes';
import type { TaskCategory } from '../../lib/types';
import { createWallet } from '../finance/financeService';
import { createHabit } from '../habits/habitService';
import { createTask } from '../schedule/taskService';

export interface OnboardingProfile {
  id: 'student' | 'office' | 'freelancer';
  name: string;
  tagline: string;
  wallet: { name: string; type: WalletType; initialBalance: number };
  habits: string[];
  tasks: { title: string; category: TaskCategory; priority: 1 | 2 | 3; minutes: number; startHm?: string }[];
}

export const ONBOARDING_PROFILES: OnboardingProfile[] = [
  {
    id: 'student',
    name: 'Sinh viên',
    tagline: 'Lịch học sâu, giữ chuỗi thói quen và quản lý tiền sinh hoạt gọn gàng.',
    wallet: { name: 'Ví sinh hoạt', type: 'cash', initialBalance: 2_000_000 },
    habits: ['Ôn bài / Đọc sách 30 phút', 'Uống đủ 2 lít nước', 'Tập thể dục 20 phút'],
    tasks: [
      { title: 'Học sâu môn trọng tâm (1 phiên Pomodoro)', category: 'study', priority: 1, minutes: 45, startHm: '09:00' },
      { title: 'Tổng hợp ghi chú & bài tập tuần', category: 'study', priority: 2, minutes: 30, startHm: '15:00' },
      { title: 'Rà lại chi tiêu ăn uống hôm nay', category: 'finance', priority: 3, minutes: 10 },
    ],
  },
  {
    id: 'office',
    name: 'Dân văn phòng',
    tagline: 'Tập trung đầu việc ưu tiên, cân bằng sức khỏe và theo dõi ngân sách tháng.',
    wallet: { name: 'Tài khoản lương', type: 'bank', initialBalance: 5_000_000 },
    habits: ['Đọc 15 trang sách trước khi ngủ', 'Tập luyện / Đi bộ 30 phút', 'Chốt chi tiêu cuối ngày'],
    tasks: [
      { title: 'Hoàn thành 1 việc quan trọng nhất trong ngày (P1)', category: 'work', priority: 1, minutes: 60, startHm: '09:00' },
      { title: 'Xử lý email & phản hồi đồng nghiệp', category: 'work', priority: 2, minutes: 30, startHm: '14:00' },
      { title: 'Tập luyện cuối giờ làm', category: 'health', priority: 2, minutes: 35, startHm: '18:00' },
    ],
  },
  {
    id: 'freelancer',
    name: 'Freelancer / Tự do',
    tagline: 'Giữ nhịp Deep Work tự chủ, quản lý nhiều nguồn thu và lịch dự án.',
    wallet: { name: 'Ngân hàng nhận dự án', type: 'bank', initialBalance: 5_000_000 },
    habits: ['Deep Work 60 phút mỗi sáng', 'Cập nhật sổ thu chi dự án', 'Vận động / Giãn cơ 20 phút'],
    tasks: [
      { title: 'Khối Deep Work dự án chính (không thông báo)', category: 'work', priority: 1, minutes: 90, startHm: '08:30' },
      { title: 'Cập nhật tiến độ khách hàng & hóa đơn', category: 'finance', priority: 2, minutes: 25, startHm: '14:30' },
      { title: 'Nâng cấp kỹ năng / Portfolio cá nhân', category: 'study', priority: 3, minutes: 45 },
    ],
  },
];

const DISMISS_PREFIX = 'novalife-onboarding-dismissed:v1:';

function isOnboardingDismissed(userId: string): boolean {
  if (typeof window === 'undefined' || !userId) return true;
  try {
    return window.localStorage.getItem(`${DISMISS_PREFIX}${userId}`) === '1';
  } catch {
    return false;
  }
}

function setOnboardingDismissed(userId: string): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(`${DISMISS_PREFIX}${userId}`, '1');
  } catch {
    // Ignore storage errors
  }
}

interface OnboardingStarterCardProps {
  userId: string;
  todayKey: string;
  hasAnyHabits: boolean;
  hasAnyTodayTasks: boolean;
  hasAnyWallets: boolean;
  onApplied: () => Promise<void>;
}

export function OnboardingStarterCard({
  userId,
  todayKey,
  hasAnyHabits,
  hasAnyTodayTasks,
  hasAnyWallets,
  onApplied,
}: OnboardingStarterCardProps) {
  const [dismissed, setDismissed] = useState(() => isOnboardingDismissed(userId));
  const [busyProfile, setBusyProfile] = useState<string | null>(null);

  if (dismissed || hasAnyHabits || hasAnyTodayTasks) return null;

  const handleDismiss = () => {
    setOnboardingDismissed(userId);
    setDismissed(true);
  };

  const handleApply = async (profile: OnboardingProfile) => {
    setBusyProfile(profile.id);
    try {
      if (!hasAnyWallets) {
        await createWallet(userId, profile.wallet.name, profile.wallet.type, profile.wallet.initialBalance);
      }
      for (const title of profile.habits) {
        await createHabit(userId, title);
      }
      for (const t of profile.tasks) {
        await createTask(userId, {
          title: t.title,
          category: t.category,
          priority: t.priority,
          estimated_minutes: t.minutes,
          scheduled_date: todayKey,
          start_time_hm: t.startHm,
        });
      }
      setOnboardingDismissed(userId);
      setDismissed(true);
      await onApplied();
      pushToast(`Đã khởi tạo nhanh bộ mẫu "${profile.name}" (3 thói quen + 3 việc mẫu).`, 'success', true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Không khởi tạo được bộ mẫu.', 'error');
    } finally {
      setBusyProfile(null);
    }
  };

  const iconOf = (id: OnboardingProfile['id']) => {
    if (id === 'student') return <GraduationCap className="h-4 w-4 text-sky-500" aria-hidden="true" />;
    if (id === 'office') return <Briefcase className="h-4 w-4 text-amber-500" aria-hidden="true" />;
    return <Laptop className="h-4 w-4 text-emerald-500" aria-hidden="true" />;
  };

  return (
    <section
      aria-label="Khởi động nhanh cho người mới"
      className="glass-panel rounded-2xl border border-emerald-400/45 bg-emerald-50/35 p-4 sm:p-5 dark:border-emerald-500/30 dark:bg-emerald-950/15"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Rocket className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>Khởi động nhanh trong 30 giây</span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
            Chọn hồ sơ gần với bạn nhất để NovaLife tạo sẵn 3 thói quen nền tảng, 3 nhiệm vụ mẫu hôm nay và ví cơ bản.
          </p>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Đóng khung khởi động nhanh"
          className="rounded-lg p-1 text-slate-400 hover:bg-stone-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {ONBOARDING_PROFILES.map((profile) => (
          <div
            key={profile.id}
            className="flex flex-col justify-between rounded-xl border border-stone-200/80 bg-white/80 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/60"
          >
            <div>
              <p className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                {iconOf(profile.id)}
                <span>{profile.name}</span>
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                {profile.tagline}
              </p>
            </div>
            <button
              type="button"
              disabled={busyProfile !== null}
              onClick={() => void handleApply(profile)}
              className="mt-3 w-full rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950"
            >
              {busyProfile === profile.id ? 'Đang khởi tạo...' : 'Áp dụng mẫu này'}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
