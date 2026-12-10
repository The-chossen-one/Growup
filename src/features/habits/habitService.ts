import type {
  GoalRecord,
  GoalStatus,
  HabitLogRecord,
  HabitRecord,
} from '../../lib/domainTypes';
import { canCheckInHabitDate, computeHabitStreak } from '../../lib/habits';
import { shiftDateKey } from '../../lib/schedule';
import { supabase } from '../../lib/supabase';
import type { TaskRecord } from '../../lib/types';

function requireClient() {
  if (!supabase) throw new Error('Chưa cấu hình kết nối Supabase.');
  return supabase;
}

export async function listHabits(userId: string): Promise<HabitRecord[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('habits')
    .select('*')
    .eq('user_id', userId)
    .eq('is_active', true)
    .order('created_at', { ascending: true });
  if (error) throw new Error('Không tải được danh sách thói quen.');
  return (data ?? []) as HabitRecord[];
}

export async function listRecentHabitLogs(
  userId: string,
  todayKey: string,
  days: number = 60,
): Promise<HabitLogRecord[]> {
  const client = requireClient();
  const startDate = shiftDateKey(todayKey, -days);
  const { data, error } = await client
    .from('habit_logs')
    .select('*')
    .eq('user_id', userId)
    .gte('log_date', startDate)
    .order('log_date', { ascending: true });
  if (error) throw new Error('Không tải được nhật ký thói quen.');
  return (data ?? []) as HabitLogRecord[];
}

export async function createHabit(userId: string, title: string): Promise<void> {
  const client = requireClient();
  const cleanTitle = title.trim();
  if (!cleanTitle) throw new Error('Tên thói quen không được để trống.');
  const { error } = await client.from('habits').insert({
    user_id: userId,
    title: cleanTitle,
  });
  if (error) throw new Error('Không tạo được thói quen mới.');
}

export async function archiveHabit(habitId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('habits').update({ is_active: false }).eq('id', habitId);
  if (error) throw new Error('Không ẩn được thói quen.');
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

  const { data: existingLog } = await client
    .from('habit_logs')
    .select('completed')
    .eq('habit_id', habit.id)
    .eq('log_date', todayKey)
    .maybeSingle();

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
  if (error) throw new Error('Không ghi nhận được hoàn thành thói quen.');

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
  const client = requireClient();
  const { data, error } = await client
    .from('goals')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw new Error('Không tải được danh sách mục tiêu.');
  return (data ?? []) as GoalRecord[];
}

export async function listTasksLinkedToGoals(userId: string): Promise<Pick<TaskRecord, 'goal_id' | 'status'>[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('tasks')
    .select('goal_id, status')
    .eq('user_id', userId)
    .not('goal_id', 'is', null);
  if (error) throw new Error('Không tải được tiến độ nhiệm vụ mục tiêu.');
  return (data ?? []) as Pick<TaskRecord, 'goal_id' | 'status'>[];
}

export async function createGoal(
  userId: string,
  title: string,
  description: string,
  targetDate: string | null,
): Promise<void> {
  const client = requireClient();
  const cleanTitle = title.trim();
  if (!cleanTitle) throw new Error('Tên mục tiêu không được để trống.');
  const { error } = await client.from('goals').insert({
    user_id: userId,
    title: cleanTitle,
    description: description.trim(),
    target_date: targetDate || null,
  });
  if (error) throw new Error('Không tạo được mục tiêu mới.');
}

export async function updateGoalStatus(goalId: string, status: GoalStatus): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('goals').update({ status }).eq('id', goalId);
  if (error) throw new Error('Không cập nhật được trạng thái mục tiêu.');
}

export async function deleteGoal(goalId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('goals').delete().eq('id', goalId);
  if (error) throw new Error('Không xóa được mục tiêu.');
}
