import type {
  GoalRecord,
  GoalStatus,
  HabitLogRecord,
  HabitRecord,
} from '../../lib/domainTypes';
import { canCheckInHabitDate, computeHabitStreak } from '../../lib/habits';
import { getCachedOfflineQuery, patchOfflineQueries } from '../../lib/offlineCache';
import {
  enqueueOfflineAction,
  isLikelyOfflineError,
  isNavigatorOnline,
} from '../../lib/offlineSync';
import { shiftDateKey } from '../../lib/schedule';
import { supabase } from '../../lib/supabase';
import type { TaskRecord } from '../../lib/types';

function requireClient() {
  if (!supabase) throw new Error('Chưa cấu hình kết nối Supabase.');
  return supabase;
}

export async function listHabits(userId: string): Promise<HabitRecord[]> {
  if (!isNavigatorOnline()) {
    return getCachedOfflineQuery<HabitRecord[]>(['habits', 'list', userId], []);
  }
  const client = requireClient();
  const { data, error } = await client
    .from('habits')
    .select('*')
    .eq('user_id', userId)
    .eq('is_active', true)
    .order('created_at', { ascending: true });
  if (error) {
    if (isLikelyOfflineError(error)) {
      return getCachedOfflineQuery<HabitRecord[]>(['habits', 'list', userId], []);
    }
    throw new Error('Không tải được danh sách thói quen.');
  }
  return (data ?? []) as HabitRecord[];
}

export async function listRecentHabitLogs(
  userId: string,
  todayKey: string,
  days: number = 60,
): Promise<HabitLogRecord[]> {
  if (!isNavigatorOnline()) {
    return getCachedOfflineQuery<HabitLogRecord[]>(['habits', 'logs', userId], []);
  }
  const client = requireClient();
  const startDate = shiftDateKey(todayKey, -days);
  const { data, error } = await client
    .from('habit_logs')
    .select('*')
    .eq('user_id', userId)
    .gte('log_date', startDate)
    .order('log_date', { ascending: true });
  if (error) {
    if (isLikelyOfflineError(error)) {
      return getCachedOfflineQuery<HabitLogRecord[]>(['habits', 'logs', userId], []);
    }
    throw new Error('Không tải được nhật ký thói quen.');
  }
  return (data ?? []) as HabitLogRecord[];
}

export async function createHabit(userId: string, title: string): Promise<string | undefined> {
  const client = requireClient();
  const cleanTitle = title.trim();
  if (!cleanTitle) throw new Error('Tên thói quen không được để trống.');
  const saveOffline = (): string => {
    const queued = enqueueOfflineAction(
      userId,
      { type: 'create_habit', payload: { userId, title: cleanTitle } },
      `Thêm thói quen: ${cleanTitle}`,
    );
    const nowIso = new Date().toISOString();
    const localHabit: HabitRecord = {
      id: queued.id,
      user_id: userId,
      title: cleanTitle,
      schedule_days: [1, 2, 3, 4, 5, 6, 7],
      current_streak: 0,
      best_streak: 0,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
    };
    patchOfflineQueries<HabitRecord[]>(['habits', 'list'], (old) => [...old, localHabit]);
    return queued.id;
  };
  if (!isNavigatorOnline()) {
    return saveOffline();
  }
  const { data, error } = await client
    .from('habits')
    .insert({
      user_id: userId,
      title: cleanTitle,
    })
    .select('id')
    .single();
  if (error) {
    if (isLikelyOfflineError(error)) {
      return saveOffline();
    }
    throw new Error('Không tạo được thói quen mới.');
  }
  return data?.id ? String(data.id) : undefined;
}

export async function archiveHabit(habitId: string, userId?: string): Promise<void> {
  const saveOffline = () => {
    if (userId && !habitId.startsWith('offline-')) {
      enqueueOfflineAction(userId, { type: 'archive_habit', payload: { habitId } }, 'Xóa thói quen');
    }
    patchOfflineQueries<HabitRecord[]>(['habits', 'list'], (old) =>
      Array.isArray(old) ? old.filter((h) => h.id !== habitId) : old,
    );
  };
  if (!isNavigatorOnline() || habitId.startsWith('offline-')) {
    saveOffline();
    return;
  }
  const client = requireClient();
  const { error } = await client.from('habits').update({ is_active: false }).eq('id', habitId);
  if (error) {
    if (isLikelyOfflineError(error) && userId) {
      saveOffline();
      return;
    }
    throw new Error('Không ẩn được thói quen.');
  }
}

export async function toggleHabitForDate(
  userId: string,
  habit: HabitRecord,
  dateKey: string,
  todayKey: string,
  currentlyCompleted: boolean,
): Promise<void> {
  if (dateKey !== todayKey) {
    throw new Error('Chỉ được đốt lửa Streak cho đúng ngày hôm nay (không tích bù ngày cũ).');
  }
  if (!canCheckInHabitDate(dateKey, todayKey, currentlyCompleted)) {
    throw new Error('Streak hôm nay đã đốt lửa và khóa, không thể chỉnh sửa.');
  }

  const client = requireClient();
  const saveOffline = () => {
    enqueueOfflineAction(
      userId,
      { type: 'checkin_habit', payload: { userId, habit, dateKey, todayKey } },
      `Đốt lửa Streak: ${habit.title}`,
    );
    const nowIso = new Date().toISOString();
    const nextLog: HabitLogRecord = {
      id: `offline-log-${habit.id}-${todayKey}`,
      user_id: userId,
      habit_id: habit.id,
      log_date: todayKey,
      completed: true,
      note: '',
      created_at: nowIso,
    };
    patchOfflineQueries<HabitLogRecord[]>(['habits', 'logs'], (old) => [
      ...old.filter((l) => !(l.habit_id === habit.id && l.log_date === todayKey)),
      nextLog,
    ]);
    const nextStreak = habit.current_streak + 1;
    patchOfflineQueries<HabitRecord[]>(['habits', 'list'], (old) =>
      old.map((h) =>
        h.id === habit.id
          ? { ...h, current_streak: nextStreak, best_streak: Math.max(h.best_streak, nextStreak) }
          : h,
      ),
    );
  };

  if (!isNavigatorOnline()) {
    saveOffline();
    return;
  }

  const { data: existingLog, error: lookupErr } = await client
    .from('habit_logs')
    .select('completed')
    .eq('habit_id', habit.id)
    .eq('log_date', todayKey)
    .maybeSingle();

  if (lookupErr && isLikelyOfflineError(lookupErr)) {
    saveOffline();
    return;
  }

  if (existingLog?.completed) {
    throw new Error('Streak hôm nay đã đốt lửa và khóa, không thể chỉnh sửa.');
  }

  const { error } = await client.from('habit_logs').upsert(
    {
      user_id: userId,
      habit_id: habit.id,
      log_date: todayKey,
      completed: true,
    },
    { onConflict: 'habit_id,log_date' },
  );
  if (error) {
    if (isLikelyOfflineError(error)) {
      saveOffline();
      return;
    }
    throw new Error('Không ghi nhận được hoàn thành thói quen.');
  }

  const { data: logs } = await client
    .from('habit_logs')
    .select('log_date')
    .eq('habit_id', habit.id)
    .eq('completed', true);

  const completedDates = (logs ?? []).map((l) => String(l.log_date));
  const { currentStreak, bestStreak } = computeHabitStreak(completedDates, todayKey);
  const { error: updateErr } = await client
    .from('habits')
    .update({
      current_streak: currentStreak,
      best_streak: bestStreak,
    })
    .eq('id', habit.id);
  if (updateErr) throw new Error('Không cập nhật được chuỗi Streak của thói quen.');
}

export async function listGoals(userId: string): Promise<GoalRecord[]> {
  if (!isNavigatorOnline()) {
    return getCachedOfflineQuery<GoalRecord[]>(['goals', 'list', userId], []);
  }
  const client = requireClient();
  const { data, error } = await client
    .from('goals')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) {
    if (isLikelyOfflineError(error)) {
      return getCachedOfflineQuery<GoalRecord[]>(['goals', 'list', userId], []);
    }
    throw new Error('Không tải được danh sách mục tiêu.');
  }
  return (data ?? []) as GoalRecord[];
}

export async function listTasksLinkedToGoals(userId: string): Promise<Pick<TaskRecord, 'goal_id' | 'status'>[]> {
  if (!isNavigatorOnline()) {
    return getCachedOfflineQuery<Pick<TaskRecord, 'goal_id' | 'status'>[]>(['goals', 'tasks', userId], []);
  }
  const client = requireClient();
  const { data, error } = await client
    .from('tasks')
    .select('goal_id, status')
    .eq('user_id', userId)
    .not('goal_id', 'is', null);
  if (error) {
    if (isLikelyOfflineError(error)) {
      return getCachedOfflineQuery<Pick<TaskRecord, 'goal_id' | 'status'>[]>(['goals', 'tasks', userId], []);
    }
    throw new Error('Không tải được tiến độ nhiệm vụ mục tiêu.');
  }
  return (data ?? []) as Pick<TaskRecord, 'goal_id' | 'status'>[];
}

export async function createGoal(
  userId: string,
  title: string,
  description: string,
  targetDate: string | null,
): Promise<string | undefined> {
  const cleanTitle = title.trim();
  if (!cleanTitle) throw new Error('Tên mục tiêu không được để trống.');
  const cleanDesc = description.trim();
  const saveOffline = (): string => {
    const queued = enqueueOfflineAction(
      userId,
      { type: 'create_goal', payload: { userId, title: cleanTitle, description: cleanDesc, targetDate } },
      `Thêm mục tiêu: ${cleanTitle}`,
    );
    const nowIso = new Date().toISOString();
    const localGoal: GoalRecord = {
      id: queued.id,
      user_id: userId,
      title: cleanTitle,
      description: cleanDesc,
      target_date: targetDate || null,
      status: 'active',
      created_at: nowIso,
      updated_at: nowIso,
    };
    patchOfflineQueries<GoalRecord[]>(['goals', 'list'], (old) => (Array.isArray(old) ? [localGoal, ...old] : old));
    patchOfflineQueries<GoalRecord[]>(['goals', 'range'], (old) => (Array.isArray(old) ? [localGoal, ...old] : old));
    return queued.id;
  };
  if (!isNavigatorOnline()) {
    return saveOffline();
  }
  const client = requireClient();
  const { data, error } = await client
    .from('goals')
    .insert({
      user_id: userId,
      title: cleanTitle,
      description: cleanDesc,
      target_date: targetDate || null,
    })
    .select('id')
    .single();
  if (error) {
    if (isLikelyOfflineError(error)) {
      return saveOffline();
    }
    throw new Error('Không tạo được mục tiêu mới.');
  }
  return data?.id ? String(data.id) : undefined;
}

export async function updateGoalStatus(goalId: string, status: GoalStatus, userId?: string): Promise<void> {
  const saveOffline = () => {
    if (userId && !goalId.startsWith('offline-')) {
      enqueueOfflineAction(
        userId,
        { type: 'update_goal_status', payload: { goalId, status } },
        'Cập nhật trạng thái mục tiêu',
      );
    }
    patchOfflineQueries<GoalRecord[]>(['goals'], (old) =>
      Array.isArray(old) ? old.map((g) => (g.id === goalId ? { ...g, status } : g)) : old,
    );
  };
  if (!isNavigatorOnline() || goalId.startsWith('offline-')) {
    saveOffline();
    return;
  }
  const client = requireClient();
  const { error } = await client.from('goals').update({ status }).eq('id', goalId);
  if (error) {
    if (isLikelyOfflineError(error) && userId) {
      saveOffline();
      return;
    }
    throw new Error('Không cập nhật được trạng thái mục tiêu.');
  }
}

export async function deleteGoal(goalId: string, userId?: string): Promise<void> {
  const client = requireClient();
  const saveOffline = () => {
    if (userId && !goalId.startsWith('offline-')) {
      enqueueOfflineAction(userId, { type: 'delete_goal', payload: { goalId } }, 'Xóa mục tiêu');
    }
    patchOfflineQueries<GoalRecord[]>(['goals'], (old) =>
      Array.isArray(old) ? old.filter((g) => g.id !== goalId) : old,
    );
  };
  if (!isNavigatorOnline() || goalId.startsWith('offline-')) {
    saveOffline();
    return;
  }
  const { error } = await client.from('goals').delete().eq('id', goalId);
  if (error) {
    if (isLikelyOfflineError(error) && userId) {
      saveOffline();
      return;
    }
    throw new Error('Không xóa được mục tiêu.');
  }
}
