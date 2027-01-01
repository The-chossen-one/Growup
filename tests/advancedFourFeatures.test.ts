import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildChallengeDaySlots,
  checkInChallengeToday,
  computeChallengeProgress,
  createChallengeSprint,
  type ChallengeStore,
} from '../src/lib/challengeSprints';
import {
  buildDayTimelineLayout,
  computeCurrentTimeMarker,
} from '../src/lib/dayTimeline';
import {
  IMPULSE_SKIP_REWARD_COINS,
  addImpulseItem,
  computeImpulseSafeSpendImpact,
  getImpulseCooldownStatus,
  markImpulseItemPurchased,
  skipImpulseItem,
  summarizeImpulseVault,
  type ImpulseVaultStore,
} from '../src/lib/impulseVault';
import {
  DEFAULT_RPG_REWARDS,
  computeLifeRpgSnapshot,
  loadLifeRpgStore,
  type LifeRpgStore,
} from '../src/lib/lifeRpg';
import type { TaskRecord } from '../src/lib/types';
import {
  computeExerciseIntensityScore,
  logWorkoutSet,
  setWorkoutDaySplit,
  summarizeWorkoutStats,
  type WorkoutStore,
} from '../src/lib/workoutTracker';

function installMockWindowStorage(): void {
  const map = new Map<string, string>();
  const mockWindow = {
    localStorage: {
      getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
      setItem: (k: string, v: string) => { map.set(k, v); },
      removeItem: (k: string) => { map.delete(k); },
      clear: () => { map.clear(); },
    },
    dispatchEvent: () => true,
  };
  Object.defineProperty(globalThis, 'window', {
    value: mockWindow,
    configurable: true,
    writable: true,
  });
}

function makeTask(partial: Partial<TaskRecord> & { id: string; title: string }): TaskRecord {
  return {
    user_id: 'u1',
    goal_id: null,
    source_note_id: null,
    description: '',
    category: 'work',
    priority: 2,
    status: 'scheduled',
    estimated_minutes: 60,
    actual_focus_minutes: 0,
    scheduled_date: '2026-12-19',
    scheduled_start: null,
    scheduled_end: null,
    missed_count: 0,
    ai_generated: false,
    completed_at: null,
    created_at: '2026-12-19T00:00:00Z',
    updated_at: '2026-12-19T00:00:00Z',
    ...partial,
  };
}

function makeEmptyRpgStore(): LifeRpgStore {
  return {
    collapsed: false,
    customBossNamesByWeek: {},
    coinsSpent: 0,
    bonusCoinsEarned: 0,
    claimedBossWeeks: [],
    rewards: DEFAULT_RPG_REWARDS.map((r) => ({ ...r })),
    shieldRedemptions: 0,
  };
}

describe('Feature 1: Workout & Calisthenics Tracker + Life RPG integration', () => {
  beforeEach(() => installMockWindowStorage());

  it('detects Personal Records (PR) only when beating previous best and excludes empty rest days', () => {
    expect(computeExerciseIntensityScore(10, 20, 0)).toBe(20);
    expect(computeExerciseIntensityScore(0, 10, 60)).toBe(90);

    let store: WorkoutStore = { sessionsByDate: {} };
    store = setWorkoutDaySplit('u1', store, '2026-12-18', 'rest');
    const first = logWorkoutSet('u1', store, '2026-12-19', {
      split: 'pull',
      exercise: 'Pull-up',
      sets: 4,
      reps: 8,
      weightKg: 0,
    });
    expect(first.isPr).toBe(false);

    const second = logWorkoutSet('u1', first.nextStore, '2026-12-21', {
      split: 'pull',
      exercise: ' pull-up ',
      sets: 4,
      reps: 10,
      weightKg: 5,
    });
    expect(second.isPr).toBe(true);

    const summary = summarizeWorkoutStats(second.nextStore);
    expect(summary.totalSessions).toBe(2);
    expect(summary.totalSets).toBe(8);
    expect(summary.totalPrs).toBe(1);
    expect(summary.activeDays).toEqual(['2026-12-19', '2026-12-21']);
  });

  it('feeds workout sessions and PRs into Life RPG STR, XP, and Weekly Boss damage', () => {
    const base = computeLifeRpgSnapshot({
      tasks: [],
      habits: [],
      weekHabitCompletedCount: 0,
      transactions: [],
      savingsJarsTotal: 0,
      energyLogs: [],
      todayKey: '2026-12-19',
      store: makeEmptyRpgStore(),
    });
    const boosted = computeLifeRpgSnapshot({
      tasks: [],
      habits: [],
      weekHabitCompletedCount: 0,
      transactions: [],
      savingsJarsTotal: 0,
      energyLogs: [],
      todayKey: '2026-12-19',
      store: makeEmptyRpgStore(),
      workoutSessionsCount: 3,
      workoutPrCount: 2,
    });
    expect(boosted.stats.str).toBe(base.stats.str + 31);
    expect(boosted.totalXp).toBe(base.totalXp + 205);
    expect(boosted.boss.damageDealt).toBe(base.boss.damageDealt + 60);
  });
});

describe('Feature 2: 24h/72h Impulse-Buy Cooling Vault', () => {
  beforeEach(() => installMockWindowStorage());

  it('locks purchase during cooldown, unlocks afterwards, and rewards RPG coins on skip', () => {
    const t0 = Date.parse('2026-12-19T08:00:00Z');
    let store: ImpulseVaultStore = { items: [] };

    const added = addImpulseItem('u1', store, {
      title: 'Tai nghe Bluetooth',
      price: 1_200_000,
      cooldownHours: 24,
    }, t0);
    store = added.nextStore;

    expect(computeImpulseSafeSpendImpact(1_200_000, 200_000).daysEquivalent).toBe(6);
    expect(getImpulseCooldownStatus(added.item, t0 + 3_600_000).isLocked).toBe(true);
    const blockedBuy = markImpulseItemPurchased('u1', store, added.item.id, t0 + 3_600_000);
    expect(blockedBuy.ok).toBe(false);

    const unlockedBuy = markImpulseItemPurchased('u1', store, added.item.id, t0 + 25 * 3_600_000);
    expect(unlockedBuy.ok).toBe(true);

    const added2 = addImpulseItem('u1', unlockedBuy.nextStore, {
      title: 'Bàn phím cơ',
      price: 1_500_000,
      cooldownHours: 72,
    }, t0);
    const skipped = skipImpulseItem('u1', added2.nextStore, added2.item.id, t0 + 1000);
    expect(skipped.ok).toBe(true);
    expect(skipped.savedAmount).toBe(1_500_000);
    expect(summarizeImpulseVault(skipped.nextStore).totalSavedAmount).toBe(1_500_000);
    expect(loadLifeRpgStore('u1').bonusCoinsEarned).toBe(IMPULSE_SKIP_REWARD_COINS);
  });
});

describe('Feature 3: 7 / 14 / 21 / 30-Day Challenge Sprints', () => {
  beforeEach(() => installMockWindowStorage());

  it('tracks numbered slots, prevents duplicate check-in, and awards one-time completion coins at >= 85%', () => {
    let store: ChallengeStore = { sprints: [] };
    const created = createChallengeSprint('u1', store, {
      title: '7 ngày không trà sữa',
      durationDays: 7,
      startDate: '2026-12-01',
    });
    store = created.nextStore;
    const sprintId = created.sprint.id;

    expect(buildChallengeDaySlots(created.sprint, '2026-12-01')).toHaveLength(7);

    // Out of range check-in rejected
    expect(checkInChallengeToday('u1', store, sprintId, '2026-11-30').ok).toBe(false);

    for (let day = 1; day <= 5; day += 1) {
      const dateKey = `2026-12-0${day}`;
      const res = checkInChallengeToday('u1', store, sprintId, dateKey);
      expect(res.ok).toBe(true);
      expect(res.justCompleted).toBe(false);
      store = res.nextStore;
    }
    // Duplicate same-day rejected
    expect(checkInChallengeToday('u1', store, sprintId, '2026-12-05').ok).toBe(false);

    // Day 6 reaches ceil(7 * 0.85) = 6 -> completes sprint & awards 7 * 5 = 35 coins once
    const sixth = checkInChallengeToday('u1', store, sprintId, '2026-12-06');
    expect(sixth.ok).toBe(true);
    expect(sixth.justCompleted).toBe(true);
    expect(sixth.rewardCoinsAwarded).toBe(35);
    expect(loadLifeRpgStore('u1').bonusCoinsEarned).toBe(35);

    // Day 7 check-in succeeds without double-awarding coins
    const seventh = checkInChallengeToday('u1', sixth.nextStore, sprintId, '2026-12-07');
    expect(seventh.ok).toBe(true);
    expect(seventh.justCompleted).toBe(false);
    expect(loadLifeRpgStore('u1').bonusCoinsEarned).toBe(35);
    expect(computeChallengeProgress(seventh.nextStore.sprints[0], '2026-12-07').pct).toBe(100);
  });
});

describe('Feature 4: Visual Day Timeline 06:00 -> 23:00', () => {
  it('lays out overlapping tasks side-by-side, detects >=30m free gaps, and computes time marker', () => {
    const tasks: TaskRecord[] = [
      makeTask({ id: 't1', title: 'Deep work', priority: 1, scheduled_start: '2026-12-19T09:00:00+07:00', scheduled_end: '2026-12-19T11:00:00+07:00' }),
      makeTask({ id: 't2', title: 'Sync call', priority: 2, scheduled_start: '2026-12-19T10:00:00+07:00', scheduled_end: '2026-12-19T10:45:00+07:00' }),
      makeTask({ id: 't3', title: 'Gym', priority: 2, scheduled_start: '2026-12-19T17:00:00+07:00', scheduled_end: '2026-12-19T18:00:00+07:00' }),
      makeTask({ id: 't4', title: 'Unscheduled chore', priority: 3, scheduled_start: null, scheduled_end: null }),
    ];

    const layout = buildDayTimelineLayout(tasks, '08:00', '20:00', 'Asia/Ho_Chi_Minh');
    expect(layout.unscheduledTasks.map((t) => t.id)).toEqual(['t4']);
    expect(layout.blocks).toHaveLength(3);

    const b1 = layout.blocks.find((b) => b.task.id === 't1')!;
    const b2 = layout.blocks.find((b) => b.task.id === 't2')!;
    const b3 = layout.blocks.find((b) => b.task.id === 't3')!;
    expect(b1.colCount).toBe(2);
    expect(b2.colCount).toBe(2);
    expect(b1.colIndex).not.toBe(b2.colIndex);
    expect(b3.colCount).toBe(1);

    expect(layout.freeGaps.map((g) => `${g.startHm}-${g.endHm}`)).toEqual([
      '08:00-09:00',
      '11:00-17:00',
      '18:00-20:00',
    ]);

    const noonMarker = computeCurrentTimeMarker(new Date('2026-12-19T14:30:00+07:00'), 'Asia/Ho_Chi_Minh');
    expect(noonMarker).not.toBeNull();
    expect(noonMarker?.timeHm).toBe('14:30');
    expect(noonMarker?.topPct).toBe(50);

    const lateNight = computeCurrentTimeMarker(new Date('2026-12-19T03:15:00+07:00'), 'Asia/Ho_Chi_Minh');
    expect(lateNight).toBeNull();
  });
});
