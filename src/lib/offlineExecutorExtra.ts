import type { SupabaseClient } from '@supabase/supabase-js';
import { encodeGoalTier } from './calendar';
import { DEFAULT_FINANCE_CATEGORIES } from './finance';
import type { OfflineAction } from './offlineSync';
import { buildIsoWithOffset, parseTimeToMinutes } from './schedule';

export async function executeExtraOfflineAction(
  client: SupabaseClient,
  action: OfflineAction,
): Promise<boolean | string> {
  switch (action.type) {
    case 'mark_task_missed': {
      const { task } = action.payload;
      if (task.id.startsWith('offline-')) return true;
      const { error } = await client
        .from('tasks')
        .update({ status: 'missed', missed_count: task.missed_count + 1 })
        .eq('id', task.id)
        .neq('status', 'done');
      if (error) throw error;
      return true;
    }

    case 'apply_placements': {
      for (const item of action.payload.placements) {
        if (item.taskId.startsWith('offline-')) continue;
        const { error } = await client
          .from('tasks')
          .update({
            scheduled_date: item.scheduledDate,
            scheduled_start: item.scheduledStart,
            scheduled_end: item.scheduledEnd,
            status: 'scheduled',
          })
          .eq('id', item.taskId);
        if (error) throw error;
      }
      return true;
    }

    case 'bulk_create_tasks': {
      const { userId, dateKeys, payload } = action.payload;
      const estimated = Math.max(5, Math.min(360, Math.round(payload.estimatedMinutes || 30)));
      const rows = dateKeys.map((dateKey) => {
        let scheduledStart: string | null = null;
        let scheduledEnd: string | null = null;
        if (payload.startTimeHm?.trim()) {
          const startMin = parseTimeToMinutes(payload.startTimeHm, 8 * 60);
          const endMin = Math.min(23 * 60 + 55, startMin + estimated);
          scheduledStart = buildIsoWithOffset(dateKey, startMin);
          scheduledEnd = buildIsoWithOffset(dateKey, endMin);
        }
        return {
          user_id: userId,
          title: payload.title.trim(),
          description: '',
          category: payload.category,
          priority: payload.priority,
          estimated_minutes: estimated,
          scheduled_date: dateKey,
          scheduled_start: scheduledStart,
          scheduled_end: scheduledEnd,
          status: 'scheduled',
        };
      });
      const { error } = await client.from('tasks').insert(rows);
      if (error) throw error;
      return true;
    }

    case 'bulk_create_goals': {
      const { userId, dateKeys, title, tier, description } = action.payload;
      const rows = dateKeys.map((dateKey) => ({
        user_id: userId,
        title: title.trim(),
        description: encodeGoalTier(tier, description),
        target_date: dateKey,
        status: 'active',
      }));
      const { error } = await client.from('goals').insert(rows);
      if (error) throw error;
      return true;
    }

    case 'bulk_edit_week': {
      const { taskIds, goalIds, status, priority, targetDate, titleOverride } = action.payload;
      const realTaskIds = taskIds.filter((id) => !id.startsWith('offline-'));
      const realGoalIds = goalIds.filter((id) => !id.startsWith('offline-'));
      const cleanTitle = titleOverride?.trim();
      if (realTaskIds.length) {
        const patch: Record<string, unknown> = {};
        if (status === 'done') { patch.status = 'done'; patch.completed_at = new Date().toISOString(); }
        else if (status === 'active') { patch.status = 'scheduled'; patch.completed_at = null; }
        if (priority) patch.priority = priority;
        if (targetDate) { patch.scheduled_date = targetDate; patch.scheduled_start = null; patch.scheduled_end = null; }
        if (cleanTitle) patch.title = cleanTitle;
        if (Object.keys(patch).length) {
          const { error } = await client.from('tasks').update(patch).in('id', realTaskIds);
          if (error) throw error;
        }
      }
      if (realGoalIds.length) {
        const patch: Record<string, unknown> = {};
        if (status === 'done') patch.status = 'completed';
        else if (status === 'active') patch.status = 'active';
        if (targetDate) patch.target_date = targetDate;
        if (cleanTitle) patch.title = cleanTitle;
        if (Object.keys(patch).length) {
          const { error } = await client.from('goals').update(patch).in('id', realGoalIds);
          if (error) throw error;
        }
      }
      return true;
    }

    case 'bulk_delete_week': {
      const realTaskIds = action.payload.taskIds.filter((id) => !id.startsWith('offline-'));
      const realGoalIds = action.payload.goalIds.filter((id) => !id.startsWith('offline-'));
      if (realTaskIds.length) {
        const { error } = await client.from('tasks').delete().in('id', realTaskIds);
        if (error) throw error;
      }
      if (realGoalIds.length) {
        const { error } = await client.from('goals').delete().in('id', realGoalIds);
        if (error) throw error;
      }
      return true;
    }

    case 'create_wallet': {
      const { userId, name, walletType, initialBalance } = action.payload;
      const { data, error } = await client.from('wallets').insert({
        user_id: userId, name: name.trim(), wallet_type: walletType,
        balance: Number.isFinite(initialBalance) ? initialBalance : 0,
      }).select('id').single();
      if (error) throw error;
      return data?.id ? String(data.id) : true;
    }

    case 'upsert_budget': {
      const { userId, categoryId, monthKey, limitAmount } = action.payload;
      if (categoryId.startsWith('offline-')) return true;
      const { error } = await client.from('budgets').upsert(
        { user_id: userId, category_id: categoryId, month_key: monthKey, limit_amount: limitAmount },
        { onConflict: 'user_id,category_id,month_key' },
      );
      if (error) throw error;
      return true;
    }

    case 'create_category': {
      const { userId, name, kind } = action.payload;
      const { data, error } = await client
        .from('expense_categories')
        .insert({ user_id: userId, name: name.trim(), kind })
        .select('id')
        .single();
      if (error) throw error;
      return data?.id ? String(data.id) : true;
    }

    case 'seed_categories': {
      const rows = DEFAULT_FINANCE_CATEGORIES.map((c) => ({ user_id: action.payload.userId, ...c }));
      const { error } = await client
        .from('expense_categories')
        .upsert(rows, { onConflict: 'user_id,name,kind', ignoreDuplicates: true });
      if (error) throw error;
      return true;
    }

    case 'save_daily_review': {
      const p = action.payload;
      const { error } = await client.from('daily_reviews').upsert(
        {
          user_id: p.userId,
          review_date: p.reviewDate,
          tasks_planned: p.tasksPlanned,
          tasks_completed: p.tasksCompleted,
          tasks_missed: p.tasksMissed,
          focus_minutes_total: p.focusMinutesTotal,
          habits_completed: p.habitsCompleted,
          habits_total: p.habitsTotal,
          day_expense_total: p.dayExpenseTotal,
          discipline_pct: p.disciplinePct,
          streak_preserved: p.streakPreserved,
          reflection_note: p.reflectionNote.trim(),
        },
        { onConflict: 'user_id,review_date' },
      );
      if (error) throw error;
      return true;
    }

    case 'save_settings': {
      const { error } = await client
        .from('user_settings')
        .upsert(action.payload, { onConflict: 'user_id' });
      if (error) throw error;
      return true;
    }

    case 'archive_habit': {
      if (action.payload.habitId.startsWith('offline-')) return true;
      const { error } = await client
        .from('habits')
        .update({ is_active: false })
        .eq('id', action.payload.habitId);
      if (error) throw error;
      return true;
    }

    case 'create_goal': {
      const { userId, title, description, targetDate } = action.payload;
      const { data, error } = await client.from('goals').insert({
        user_id: userId,
        title: title.trim(),
        description: description.trim(),
        target_date: targetDate || null,
        status: 'active',
      }).select('id').single();
      if (error) throw error;
      return data?.id ? String(data.id) : true;
    }

    case 'update_goal_status': {
      if (action.payload.goalId.startsWith('offline-')) return true;
      const { error } = await client
        .from('goals')
        .update({ status: action.payload.status })
        .eq('id', action.payload.goalId);
      if (error) throw error;
      return true;
    }

    default:
      return false;
  }
}
