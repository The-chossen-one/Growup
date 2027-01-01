import { describe, expect, it } from 'vitest';
import {
  MAX_BONUS_FREEZES_PER_MONTH,
  MAX_FREEZES_PER_MONTH,
  getMonthlyFreezeUsage,
  type HabitScheduleStore,
} from '../src/lib/habitSchedules';
import {
  BOSS_MAX_HP,
  BOSS_VICTORY_BONUS_COINS,
  DEFAULT_RPG_REWARDS,
  SHIELD_COST_COINS,
  addCustomRpgReward,
  claimWeeklyBossReward,
  computeLifeRpgSnapshot,
  redeemRpgReward,
  redeemStreakShieldWithCoins,
  removeRpgReward,
  setCustomBossName,
  type LifeRpgStore,
} from '../src/lib/lifeRpg';

function makeEmptyStore(overrides: Partial<LifeRpgStore> = {}): LifeRpgStore {
  return {
    collapsed: false,
    customBossNamesByWeek: {},
    coinsSpent: 0,
    bonusCoinsEarned: 0,
    claimedBossWeeks: [],
    rewards: DEFAULT_RPG_REWARDS.map((r) => ({ ...r })),
    shieldRedemptions: 0,
    ...overrides,
  };
}

describe('Life RPG Character Stats, Level/Rank & Weekly Boss Raid', () => {
  it('computes clamped 5-stat radar values (10..100) and Level/Rank progression from real actions', () => {
    const baseline = computeLifeRpgSnapshot({
      tasks: [],
      habits: [],
      weekHabitCompletedCount: 0,
      transactions: [],
      savingsJarsTotal: 0,
      energyLogs: [],
      todayKey: '2026-12-16',
      store: makeEmptyStore(),
    });
    expect(baseline.level).toBe(1);
    expect(baseline.rank).toBe('E');
    expect(baseline.stats).toEqual({ str: 15, int: 15, dis: 15, wlh: 20, vit: 20 });

    const active = computeLifeRpgSnapshot({
      tasks: [
        { category: 'health', priority: 1, status: 'done', actual_focus_minutes: 45, scheduled_date: '2026-12-14' },
        { category: 'study', priority: 1, status: 'done', actual_focus_minutes: 120, scheduled_date: '2026-12-15' },
        { category: 'work', priority: 2, status: 'done', actual_focus_minutes: 90, scheduled_date: '2026-12-16' },
        { category: 'finance', priority: 2, status: 'done', actual_focus_minutes: 30, scheduled_date: '2026-12-16' },
      ],
      habits: [{ current_streak: 12, best_streak: 20 }, { current_streak: 8, best_streak: 10 }],
      weekHabitCompletedCount: 6,
      transactions: [
        { kind: 'income', amount: 20_000_000, occurred_at: '2026-12-05T09:00:00+07:00', note: 'Lương' },
        { kind: 'expense', amount: 6_000_000, occurred_at: '2026-12-10T12:00:00+07:00', note: 'Chi tiêu' },
        { kind: 'expense', amount: 15_000_000, occurred_at: '2026-12-11T12:00:00+07:00', note: '[TRANSFER:t1] Chuyển ví' },
      ],
      savingsJarsTotal: 10_000_000,
      energyLogs: [
        { dateKey: '2026-12-14', level: 'high', sleepHours: 8 },
        { dateKey: '2026-12-15', level: 'ok', sleepHours: 7.5 },
      ],
      todayKey: '2026-12-16',
      store: makeEmptyStore(),
    });

    expect(active.stats.str).toBeGreaterThan(baseline.stats.str);
    expect(active.stats.int).toBeGreaterThan(baseline.stats.int);
    expect(active.stats.dis).toBeGreaterThan(baseline.stats.dis);
    expect(active.stats.wlh).toBeGreaterThan(baseline.stats.wlh);
    expect(active.stats.vit).toBeGreaterThan(baseline.stats.vit);
    for (const v of Object.values(active.stats)) {
      expect(v).toBeGreaterThanOrEqual(10);
      expect(v).toBeLessThanOrEqual(100);
    }
    expect(active.level).toBeGreaterThanOrEqual(5);
    expect(['D', 'C', 'B', 'A', 'S']).toContain(active.rank);
    expect(active.availableCoins).toBeGreaterThan(0);
  });

  it('calculates Weekly Boss HP damage, missed-task healing, custom boss naming, and one-time victory claim', () => {
    const storeWithCustomBoss = setCustomBossName('u-1', makeEmptyStore(), '2026-12-14', 'Boss Lướt Điện Thoại');
    // Week 2026-12-14..2026-12-20: 2 P1 tasks (80) + 120 focus min (120) + 1 missed task (-20 heal) + 4 habits (80) = net 260 dmg
    const midWeek = computeLifeRpgSnapshot({
      tasks: [
        { category: 'work', priority: 1, status: 'done', actual_focus_minutes: 60, scheduled_date: '2026-12-14' },
        { category: 'work', priority: 1, status: 'done', actual_focus_minutes: 60, scheduled_date: '2026-12-15' },
        { category: 'work', priority: 2, status: 'missed', actual_focus_minutes: 0, scheduled_date: '2026-12-16' },
      ],
      habits: [],
      weekHabitCompletedCount: 4,
      transactions: [],
      savingsJarsTotal: 0,
      energyLogs: [],
      todayKey: '2026-12-16',
      store: storeWithCustomBoss,
    });
    expect(midWeek.boss.name).toBe('Boss Lướt Điện Thoại');
    expect(midWeek.boss.damageDealt).toBe(280);
    expect(midWeek.boss.healedPenalty).toBe(20);
    expect(midWeek.boss.remainingHp).toBe(BOSS_MAX_HP - 260);
    expect(midWeek.boss.defeated).toBe(false);
    expect(claimWeeklyBossReward('u-1', storeWithCustomBoss, midWeek.boss).ok).toBe(false);

    // Defeat the boss with high weekly focus & tasks
    const defeatedSnap = computeLifeRpgSnapshot({
      tasks: [
        { category: 'work', priority: 1, status: 'done', actual_focus_minutes: 300, scheduled_date: '2026-12-15' },
        { category: 'health', priority: 1, status: 'done', actual_focus_minutes: 120, scheduled_date: '2026-12-16' },
      ],
      habits: [],
      weekHabitCompletedCount: 5,
      transactions: [],
      savingsJarsTotal: 0,
      energyLogs: [],
      todayKey: '2026-12-16',
      store: storeWithCustomBoss,
    });
    expect(defeatedSnap.boss.defeated).toBe(true);
    expect(defeatedSnap.boss.remainingHp).toBe(0);

    const claim1 = claimWeeklyBossReward('u-1', storeWithCustomBoss, defeatedSnap.boss);
    expect(claim1.ok).toBe(true);
    expect(claim1.nextStore.bonusCoinsEarned).toBe(BOSS_VICTORY_BONUS_COINS);
    // Second claim for same week must be rejected
    expect(claimWeeklyBossReward('u-1', claim1.nextStore, defeatedSnap.boss).ok).toBe(false);
  });

  it('validates Reward Shop redemptions and links Bonus Streak Shield purchases to HabitScheduleStore', () => {
    let rpgStore = addCustomRpgReward('u-1', makeEmptyStore(), 'Đi ăn lẩu cuối tuần', 250);
    const customReward = rpgStore.rewards[rpgStore.rewards.length - 1];
    expect(customReward.title).toBe('Đi ăn lẩu cuối tuần');

    // Insufficient coins blocked
    const denied = redeemRpgReward('u-1', rpgStore, customReward.id, 100);
    expect(denied.ok).toBe(false);

    // Sufficient coins deducted and counted
    const okRedeem = redeemRpgReward('u-1', rpgStore, customReward.id, 300);
    expect(okRedeem.ok).toBe(true);
    expect(okRedeem.nextStore.coinsSpent).toBe(250);
    expect(okRedeem.nextStore.rewards.find((r) => r.id === customReward.id)?.redeemedCount).toBe(1);

    rpgStore = removeRpgReward('u-1', okRedeem.nextStore, customReward.id);
    expect(rpgStore.rewards.some((r) => r.id === customReward.id)).toBe(false);

    // Redeem +1 Bonus Streak Shield using RPG Coins
    let habitStore: HabitScheduleStore = { rules: {}, freezeDatesByHabit: {}, bonusFreezesByMonth: {} };
    expect(getMonthlyFreezeUsage(habitStore, '2026-12').limit).toBe(MAX_FREEZES_PER_MONTH);

    const shieldFail = redeemStreakShieldWithCoins('u-1', rpgStore, habitStore, '2026-12', SHIELD_COST_COINS - 1);
    expect(shieldFail.ok).toBe(false);

    const shieldOk = redeemStreakShieldWithCoins('u-1', rpgStore, habitStore, '2026-12', SHIELD_COST_COINS + 50);
    expect(shieldOk.ok).toBe(true);
    expect(shieldOk.nextRpgStore.shieldRedemptions).toBe(1);
    expect(getMonthlyFreezeUsage(shieldOk.nextHabitStore, '2026-12').limit).toBe(MAX_FREEZES_PER_MONTH + 1);

    // Enforces monthly bonus shield cap (MAX_BONUS_FREEZES_PER_MONTH = 4)
    habitStore = { ...habitStore, bonusFreezesByMonth: { '2026-12': MAX_BONUS_FREEZES_PER_MONTH } };
    const capped = redeemStreakShieldWithCoins('u-1', rpgStore, habitStore, '2026-12', 1000);
    expect(capped.ok).toBe(false);
  });
});
