import { memo, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check, ChevronDown, ChevronUp, Coins, Pencil, Plus, Shield, Sparkles, Swords, Trash2, Trophy,
} from 'lucide-react';
import { pushToast } from '../../components/ToastHost';
import type { HabitLogRecord, HabitRecord, TransactionRecord } from '../../lib/domainTypes';
import { loadEnergyLogs } from '../../lib/energyAndBackup';
import { loadSavingsJars } from '../../lib/financeExtras';
import { getMonthlyFreezeUsage, loadHabitScheduleStore } from '../../lib/habitSchedules';
import {
  BOSS_VICTORY_BONUS_COINS, LIFE_RPG_CHANGE_EVENT, SHIELD_COST_COINS, addCustomRpgReward, claimWeeklyBossReward,
  computeLifeRpgSnapshot, getWeekBoundsFromDateKey, loadLifeRpgStore, redeemRpgReward,
  redeemStreakShieldWithCoins, removeRpgReward, saveLifeRpgStore, setCustomBossName,
  syncLifeRpgStore, type LifeRpgStore, type RpgRank, type RpgStats,
} from '../../lib/lifeRpg';
import { WORKOUT_CHANGE_EVENT, loadWorkoutStore, summarizeWorkoutStats } from '../../lib/workoutTracker';
import type { TaskRecord } from '../../lib/types';

interface LifeRpgStatusCardProps {
  userId: string; todayKey: string; tasks: TaskRecord[];
  habits: HabitRecord[]; habitLogs: HabitLogRecord[]; transactions: TransactionRecord[];
}

const STAT_META: { key: keyof RpgStats; label: string; hint: string }[] = [
  { key: 'str', label: 'STR', hint: 'Thể lực' }, { key: 'int', label: 'INT', hint: 'Trí tuệ' },
  { key: 'dis', label: 'DIS', hint: 'Kỷ luật' }, { key: 'wlh', label: 'WLH', hint: 'Tài chính' },
  { key: 'vit', label: 'VIT', hint: 'Sinh lực' },
];

const RANK_BADGE: Record<RpgRank, string> = {
  E: 'border-slate-400/50 bg-slate-500/15 text-slate-700 dark:text-slate-200',
  D: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  C: 'border-sky-400/50 bg-sky-500/15 text-sky-700 dark:text-sky-300',
  B: 'border-violet-400/50 bg-violet-500/15 text-violet-700 dark:text-violet-300',
  A: 'border-rose-400/60 bg-rose-500/15 text-rose-700 dark:text-rose-300',
  S: 'border-amber-400/70 bg-amber-400/20 text-amber-800 dark:text-amber-200',
};

function buildPentagonPoints(values: number[], radius: number, cx: number, cy: number): string {
  return values.map((val, idx) => {
    const angle = (-Math.PI / 2) + (idx * 2 * Math.PI) / 5;
    const r = (Math.max(0, Math.min(100, val)) / 100) * radius;
    return `${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`;
  }).join(' ');
}

export const LifeRpgStatusCard = memo(function LifeRpgStatusCard({
  userId, todayKey, tasks, habits, habitLogs, transactions,
}: LifeRpgStatusCardProps) {
  const [store, setStore] = useState<LifeRpgStore>(() => loadLifeRpgStore(userId));
  const [tab, setTab] = useState<'boss' | 'shop'>('boss');
  const [editingBoss, setEditingBoss] = useState(false);
  const [bossDraft, setBossDraft] = useState('');
  const [newRewardTitle, setNewRewardTitle] = useState('');
  const [newRewardCost, setNewRewardCost] = useState('150');
  const [syncTick, setSyncTick] = useState(0);

  useEffect(() => {
    let mounted = true;
    setStore(loadLifeRpgStore(userId));
    void syncLifeRpgStore(userId).then((merged) => { if (mounted) setStore(merged); });
    const onRpg = () => { if (mounted) setStore(loadLifeRpgStore(userId)); };
    const onWorkout = () => { if (mounted) setSyncTick((t) => t + 1); };
    window.addEventListener(LIFE_RPG_CHANGE_EVENT, onRpg);
    window.addEventListener(WORKOUT_CHANGE_EVENT, onWorkout);
    return () => { mounted = false; window.removeEventListener(LIFE_RPG_CHANGE_EVENT, onRpg); window.removeEventListener(WORKOUT_CHANGE_EVENT, onWorkout); };
  }, [userId]);

  const currentMonthKey = todayKey.slice(0, 7);
  const { weekKey, weekEndKey } = useMemo(() => getWeekBoundsFromDateKey(todayKey), [todayKey]);
  const weekHabitCompletedCount = useMemo(() => habitLogs.filter((l) => l.completed && l.log_date >= weekKey && l.log_date <= weekEndKey).length, [habitLogs, weekKey, weekEndKey]);

  const snapshot = useMemo(() => {
    const savingsJarsTotal = loadSavingsJars(userId).reduce((sum, j) => sum + (Number(j.savedAmount) || 0), 0);
    const workoutStats = summarizeWorkoutStats(loadWorkoutStore(userId));
    return computeLifeRpgSnapshot({
      tasks, habits, weekHabitCompletedCount, transactions, savingsJarsTotal,
      energyLogs: loadEnergyLogs(userId), todayKey, store,
      workoutSessionsCount: workoutStats.totalSessions, workoutPrCount: workoutStats.totalPrs,
    });
  }, [userId, tasks, habits, weekHabitCompletedCount, transactions, todayKey, store, syncTick]);

  const toggleCollapsed = () => {
    const next: LifeRpgStore = { ...store, collapsed: !store.collapsed };
    setStore(next);
    saveLifeRpgStore(userId, next);
  };

  const handleSaveBossName = (e: FormEvent) => {
    e.preventDefault();
    setStore(setCustomBossName(userId, store, snapshot.boss.weekKey, bossDraft));
    setEditingBoss(false);
  };

  const handleClaimBoss = () => {
    const res = claimWeeklyBossReward(userId, store, snapshot.boss);
    if (!res.ok) { pushToast(res.error ?? 'Chưa thể nhận thưởng Boss.', 'error'); return; }
    setStore(res.nextStore);
    pushToast(`Chúc mừng hạ gục "${snapshot.boss.name}"! Nhận +${BOSS_VICTORY_BONUS_COINS} Xu kỷ luật.`, 'success', true);
  };

  const handleRedeemShield = () => {
    const habitStore = loadHabitScheduleStore(userId);
    const res = redeemStreakShieldWithCoins(userId, store, habitStore, currentMonthKey, snapshot.availableCoins);
    if (!res.ok) { pushToast(res.error ?? 'Không đổi được Khiên.', 'error'); return; }
    setStore(res.nextRpgStore);
    const usage = getMonthlyFreezeUsage(res.nextHabitStore, currentMonthKey);
    pushToast(`Đã đổi +1 Khiên Giữ Streak! Hạn mức tháng ${currentMonthKey}: ${usage.remaining}/${usage.limit} lượt.`, 'success', true);
  };

  const handleRedeemReward = (rewardId: string, title: string) => {
    const res = redeemRpgReward(userId, store, rewardId, snapshot.availableCoins);
    if (!res.ok) { pushToast(res.error ?? 'Không đủ Xu kỷ luật.', 'error'); return; }
    setStore(res.nextStore);
    pushToast(`Đã đổi thưởng: "${title}". Tận hưởng thành quả kỷ luật của bạn!`, 'success', true);
  };

  const handleAddReward = (e: FormEvent) => {
    e.preventDefault();
    if (!newRewardTitle.trim()) return;
    setStore(addCustomRpgReward(userId, store, newRewardTitle, Number(newRewardCost) || 150));
    setNewRewardTitle('');
    setNewRewardCost('150');
  };

  const bossHpPct = Math.round((snapshot.boss.remainingHp / snapshot.boss.maxHp) * 100);
  const statValues = STAT_META.map((m) => snapshot.stats[m.key]);

  if (store.collapsed) {
    return (
      <section aria-label="Bảng Trạng Thái Nhân Vật (Thu gọn)" className="glass-panel flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-md border px-2 py-0.5 font-bold ${RANK_BADGE[snapshot.rank]}`}>RANK {snapshot.rank}</span>
          <span className="font-semibold text-slate-900 dark:text-slate-100">Lv.{snapshot.level} {snapshot.title}</span>
          <span className="num-tabular text-slate-500">• Boss: {snapshot.boss.remainingHp}/{snapshot.boss.maxHp} HP</span>
          <span className="num-tabular font-semibold text-amber-700 dark:text-amber-300">• {snapshot.availableCoins} Xu</span>
        </div>
        <button type="button" onClick={toggleCollapsed} className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Mở Bảng Trạng Thái</span>
        </button>
      </section>
    );
  }

  return (
    <section aria-label="Bảng Trạng Thái Nhân Vật và Đấu Boss Tuần" className="glass-panel rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/70 pb-3 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-lg border px-2.5 py-0.5 text-xs font-bold tracking-wide ${RANK_BADGE[snapshot.rank]}`}>RANK {snapshot.rank}</span>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Lv.{snapshot.level} — {snapshot.title}</h2>
          <span className="num-tabular inline-flex items-center gap-1 rounded-full border border-amber-400/45 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
            <Coins className="h-3 w-3" aria-hidden="true" />
            <span>{snapshot.availableCoins} Xu kỷ luật</span>
          </span>
        </div>
        <button type="button" onClick={toggleCollapsed} className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Thu gọn</span>
        </button>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Character Radar + XP */}
        <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-stone-200/80 bg-white/55 p-3.5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-950/45">
          <div className="w-full">
            <div className="num-tabular flex items-center justify-between text-[11px] text-slate-500">
              <span>Kinh nghiệm (Tổng {snapshot.totalXp} XP)</span>
              <span className="font-semibold text-amber-700 dark:text-amber-300">{snapshot.xpInLevel}/{snapshot.xpForNextLevel} XP</span>
            </div>
            <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-slate-800">
              <div className="h-full rounded-full bg-gradient-to-r from-amber-500 to-emerald-500 md:transition-[width]" style={{ width: `${snapshot.levelProgressPct}%` }} />
            </div>
          </div>

          <svg viewBox="0 0 180 165" className="h-40 w-44" role="img" aria-label="Biểu đồ 5 chỉ số nhân vật STR INT DIS WLH VIT">
            {[100, 66, 33].map((ring) => (
              <polygon key={ring} points={buildPentagonPoints([ring, ring, ring, ring, ring], 56, 90, 86)} fill="none" stroke="currentColor" strokeOpacity={0.18} strokeWidth={1} />
            ))}
            <polygon points={buildPentagonPoints(statValues, 56, 90, 86)} fill="rgba(245, 158, 11, 0.28)" stroke="#f59e0b" strokeWidth={2} />
            {STAT_META.map((m, idx) => {
              const angle = (-Math.PI / 2) + (idx * 2 * Math.PI) / 5;
              return (
                <text key={m.key} x={90 + 71 * Math.cos(angle)} y={86 + 71 * Math.sin(angle)} textAnchor="middle" dominantBaseline="middle" className="fill-slate-600 text-[9px] font-bold dark:fill-slate-300">
                  {m.label} {snapshot.stats[m.key]}
                </text>
              );
            })}
          </svg>

          <div className="grid w-full grid-cols-5 gap-1 text-center text-[10px]">
            {STAT_META.map((m) => (
              <div key={m.key} className="rounded-lg border border-stone-200/80 bg-white/70 py-1 dark:border-slate-800 dark:bg-slate-900/60">
                <p className="font-bold text-slate-800 dark:text-slate-100">{m.label}</p>
                <p className="text-[9px] text-slate-500">{m.hint}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Boss Raid / Reward Shop */}
        <div className="flex flex-col rounded-xl border border-stone-200/80 bg-white/55 p-3.5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-950/45">
          <div className="inline-flex self-start rounded-xl border border-stone-200 p-0.5 dark:border-slate-700">
            <button type="button" onClick={() => setTab('boss')} className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${tab === 'boss' ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950' : 'text-slate-600 dark:text-slate-300'}`}>
              <Swords className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Đấu Boss Tuần</span>
            </button>
            <button type="button" onClick={() => setTab('shop')} className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${tab === 'shop' ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950' : 'text-slate-600 dark:text-slate-300'}`}>
              <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cửa Hàng Tự Thưởng</span>
            </button>
          </div>

          {tab === 'boss' ? (
            <div className="mt-3 flex flex-1 flex-col justify-between space-y-3 text-xs">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {editingBoss ? (
                    <form onSubmit={handleSaveBossName} className="flex flex-1 items-center gap-1.5">
                      <input aria-label="Đặt tên Boss tuần" type="text" autoFocus maxLength={60} value={bossDraft} onChange={(e) => setBossDraft(e.target.value)} placeholder="VD: Boss Lướt Điện Thoại Đêm..." className="min-w-0 flex-1 rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-xs dark:bg-slate-950" />
                      <button type="submit" aria-label="Lưu tên Boss" className="rounded-lg bg-emerald-600 p-1.5 text-white"><Check className="h-3.5 w-3.5" /></button>
                    </form>
                  ) : (
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-rose-700 dark:text-rose-300">{snapshot.boss.name}</span>
                    <button type="button" aria-label="Đổi tên Boss tuần" onClick={() => { setBossDraft(snapshot.boss.name); setEditingBoss(true); }} className="rounded p-1 text-slate-400 hover:text-amber-500"><Pencil className="h-3 w-3" /></button>
                  </div>
                )}
                <span className="num-tabular font-mono text-[11px] font-bold text-rose-600 dark:text-rose-400">{snapshot.boss.remainingHp} / {snapshot.boss.maxHp} HP</span>
              </div>
              <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-slate-800">
                <div className={`h-full rounded-full md:transition-[width] ${snapshot.boss.defeated ? 'bg-emerald-500' : 'bg-gradient-to-r from-rose-600 to-amber-500'}`} style={{ width: `${bossHpPct}%` }} />
              </div>
              <div className="num-tabular mt-2.5 grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-lg bg-emerald-500/10 px-2.5 py-1.5 text-emerald-800 dark:text-emerald-300">Sát thương tuần này: <strong>-{snapshot.boss.damageDealt} HP</strong></div>
                <div className="rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-rose-800 dark:text-rose-300">Boss hồi máu (trễ việc): <strong>+{snapshot.boss.healedPenalty} HP</strong></div>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">Mỗi việc P1 (-40 HP), Focus 25p (-25 HP), đốt lửa Thói quen (-20 HP), giữ dòng tiền dương (-30 HP) tự động tấn công Boss tuần ({snapshot.boss.weekKey}).</p>
              </div>
              {snapshot.boss.defeated ? (
                snapshot.boss.rewardClaimed ? (
                  <div className="inline-flex items-center gap-1.5 self-start rounded-xl bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300"><Sparkles className="h-3.5 w-3.5" aria-hidden="true" /><span>Đã hạ gục Boss &amp; nhận +{BOSS_VICTORY_BONUS_COINS} Xu tuần này</span></div>
                ) : (
                  <button type="button" onClick={handleClaimBoss} className="theme-accent-btn inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-sm"><Trophy className="h-4 w-4" aria-hidden="true" /><span>Hạ gục thành công! Nhận thưởng +{BOSS_VICTORY_BONUS_COINS} Xu</span></button>
                )
              ) : (
                <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">Gây thêm {snapshot.boss.remainingHp} sát thương trong tuần để hạ gục Boss và nhận +{BOSS_VICTORY_BONUS_COINS} Xu kỷ luật.</p>
              )}
            </div>
          ) : (
            <div className="mt-3 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-400/45 bg-sky-500/10 px-3 py-2">
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-300" aria-hidden="true" />
                  <div>
                    <p className="font-semibold text-sky-900 dark:text-sky-100">Đổi +1 Khiên Giữ Streak (tháng {currentMonthKey})</p>
                    <p className="text-[10px] text-sky-700 dark:text-sky-300">Tăng thêm hạn mức bảo vệ chuỗi thói quen khi bận đột xuất</p>
                  </div>
                </div>
                <button type="button" disabled={snapshot.availableCoins < SHIELD_COST_COINS} onClick={handleRedeemShield} className="rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-700 disabled:opacity-45">
                  Đổi ({SHIELD_COST_COINS} Xu)
                </button>
              </div>

              <ul className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                {store.rewards.map((rw) => (
                  <li key={rw.id} className="flex items-center justify-between gap-2 rounded-lg border border-stone-200/80 bg-white/75 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-900/60">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900 dark:text-slate-100">{rw.title}</p>
                      {rw.redeemedCount > 0 && <p className="text-[10px] text-emerald-600 dark:text-emerald-400">Đã tự thưởng {rw.redeemedCount} lần</p>}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button type="button" disabled={snapshot.availableCoins < rw.costCoins} onClick={() => handleRedeemReward(rw.id, rw.title)} className="rounded-lg bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-amber-400 dark:text-slate-950">{rw.costCoins} Xu</button>
                      <button type="button" aria-label={`Xóa phần thưởng ${rw.title}`} onClick={() => setStore(removeRpgReward(userId, store, rw.id))} className="rounded p-1 text-slate-400 hover:text-rose-500"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </li>
                ))}
              </ul>

              <form onSubmit={handleAddReward} className="flex flex-wrap gap-1.5 pt-1">
                <input aria-label="Tên phần thưởng tự đặt" type="text" required value={newRewardTitle} onChange={(e) => setNewRewardTitle(e.target.value)} placeholder="Thêm phần thưởng đời thật..." className="min-w-[140px] flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950" />
                <input aria-label="Giá Xu" type="number" min={10} max={50000} value={newRewardCost} onChange={(e) => setNewRewardCost(e.target.value)} className="num-tabular w-20 rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950" />
                <button type="submit" className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-semibold hover:bg-stone-100 dark:border-slate-700 dark:hover:bg-slate-800">
                  <Plus className="h-3.5 w-3.5" /><span>Thêm</span>
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </section>
  );
});
